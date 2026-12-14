import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, query, queryOne, queryRaw, withTransaction } from '../config/database.js';
import { ROLES } from '../../shared/constants.js';
import { audit } from '../services/auditService.js';
import { assignContact, notifyContacts, recordDispatchOutcome } from '../services/incidentService.js';
import { dispatchNotifications } from '../services/notificationService.js';
import { buildReport, dashboardStats, evaluationMetrics } from '../services/metricsService.js';
import { getAllSettings, updateSettings, getSetting } from '../services/settingsService.js';
import { disconnectUser } from '../services/socket.js';
import { isEmailConfigured } from '../services/emailService.js';
import { isSmsConfigured, smsProviderName } from '../services/smsService.js';
import { buildIncidentFilters } from '../services/incidentService.js';
import {
  assignSchema, contactSchema, evaluationResultSchema, evaluationTaskSchema, settingsSchema, userCreateSchema, userUpdateSchema,
} from '../validators/index.js';
import { badRequest, conflict, notFound, parsePagination } from '../utils/http.js';
import { toCsv } from '../utils/format.js';

const intParam = (v) => {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n) || n <= 0) throw notFound();
  return n;
};

// ---------------------------------------------------------------- dashboard
export async function dashboard(_req, res) {
  const data = await dashboardStats();
  res.json({
    ...data,
    channels: { inApp: true, email: isEmailConfigured(), sms: isSmsConfigured(), smsProvider: smsProviderName() },
  });
}

// ---------------------------------------------------------------- incidents
export async function assign(req, res) {
  const { contactId, note } = assignSchema.parse(req.body);
  await assignContact({ incidentId: intParam(req.params.id), contactId, note, user: req.user, req });
  res.json({ ok: true });
}

export async function notify(req, res) {
  const { contactIds } = z.object({ contactIds: z.array(z.coerce.number().int().positive()).min(1) }).parse(req.body);
  const created = await notifyContacts(intParam(req.params.id), contactIds, req.user, req);
  res.json({ ok: true, created });
}

export async function updateIncidentFlags(req, res) {
  const { isSimulated } = z.object({ isSimulated: z.boolean() }).parse(req.body);
  const incidentId = intParam(req.params.id);
  const r = await query('UPDATE incidents SET is_simulated = ? WHERE id = ?', [isSimulated ? 1 : 0, incidentId]);
  if (!r.affectedRows) throw notFound('Incident not found');
  await audit({ req, action: 'incident.flag_update', entityType: 'incident', entityId: incidentId, details: { isSimulated } });
  res.json({ ok: true });
}

export async function deleteIncident(req, res) {
  const incidentId = intParam(req.params.id);
  const inc = await queryOne('SELECT reference, status FROM incidents WHERE id = ?', [incidentId]);
  if (!inc) throw notFound('Incident not found');
  if (inc.status !== 'closed') throw badRequest('Only closed incidents can be deleted. Close the incident first.');
  const files = await query('SELECT stored_name FROM incident_attachments WHERE incident_id = ?', [incidentId]);
  await query('DELETE FROM incidents WHERE id = ?', [incidentId]);
  const { INCIDENT_UPLOAD_DIR } = await import('../middleware/upload.js');
  const fs = await import('node:fs');
  const path = await import('node:path');
  for (const f of files) await fs.promises.unlink(path.join(INCIDENT_UPLOAD_DIR, path.basename(f.stored_name))).catch(() => {});
  await audit({ req, action: 'incident.delete', entityType: 'incident', entityId: incidentId, details: { reference: inc.reference } });
  res.json({ ok: true });
}

export async function exportIncidentsCsv(req, res) {
  const { sql, params } = buildIncidentFilters(req.query, { user: req.user });
  const includePii = req.query.pii === 'true';
  const rows = await queryRaw(
    `SELECT i.*, l.source, l.latitude, l.longitude, l.district, l.city_town, l.road_name, l.landmark,
            (SELECT COUNT(*) FROM notifications n WHERE n.incident_id = i.id) AS notifications,
            (SELECT COUNT(*) FROM notifications n WHERE n.incident_id = i.id AND n.acknowledged_at IS NOT NULL) AS acknowledged,
            (SELECT MIN(n.acknowledged_at) FROM notifications n WHERE n.incident_id = i.id) AS first_ack_at
       FROM incidents i LEFT JOIN incident_locations l ON l.incident_id = i.id ${sql}
      ORDER BY i.submitted_at DESC LIMIT 10000`,
    params,
  );
  const cols = [
    { label: 'Reference', key: 'reference' }, { label: 'Submitted (UTC)', key: 'submitted_at' },
    { label: 'Accident date', value: (r) => (r.accident_date instanceof Date ? r.accident_date.toISOString().slice(0, 10) : r.accident_date) },
    { label: 'Accident time', key: 'accident_time' }, { label: 'Type', key: 'accident_type' }, { label: 'Severity', key: 'injury_severity' },
    { label: 'Vehicles', key: 'vehicles_involved' }, { label: 'Victims (est.)', key: 'estimated_victims' }, { label: 'Status', key: 'status' },
    { label: 'Simulated', value: (r) => (r.is_simulated ? 'yes' : 'no') }, { label: 'Location source', key: 'source' },
    { label: 'Latitude', key: 'latitude' }, { label: 'Longitude', key: 'longitude' }, { label: 'District', key: 'district' },
    { label: 'Town', key: 'city_town' }, { label: 'Road', key: 'road_name' }, { label: 'Landmark', key: 'landmark' },
    { label: 'Notifications', key: 'notifications' }, { label: 'Acknowledged', key: 'acknowledged' }, { label: 'First ack (UTC)', key: 'first_ack_at' },
    { label: 'Reporter type', key: 'reporter_type' },
    ...(includePii ? [{ label: 'Reporter name', key: 'reporter_name' }, { label: 'Reporter phone', key: 'reporter_phone' }, { label: 'Reporter email', key: 'reporter_email' }] : []),
  ];
  await audit({ req, action: 'report.export_csv', details: { rows: rows.length, includePii, filters: req.query } });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="raers-incidents-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(`﻿${toCsv(rows, cols)}`);
}

// ---------------------------------------------------------------- users
const userSelect = `SELECT u.id, u.full_name, u.email, u.phone, u.is_active, u.contact_id, u.last_login_at, u.created_at, u.locked_until,
                           r.name AS role, c.organisation AS contact_organisation
                      FROM users u JOIN roles r ON r.id = u.role_id LEFT JOIN response_contacts c ON c.id = u.contact_id`;

export async function listUsers(req, res) {
  const { page, pageSize, offset } = parsePagination(req.query);
  const where = [];
  const params = [];
  if (req.query.role) { where.push('r.name = ?'); params.push(req.query.role); }
  if (req.query.active === 'true' || req.query.active === 'false') { where.push('u.is_active = ?'); params.push(req.query.active === 'true' ? 1 : 0); }
  if (req.query.q) { where.push('(u.full_name LIKE ? OR u.email LIKE ? OR c.organisation LIKE ?)'); const l = `%${req.query.q}%`; params.push(l, l, l); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await queryRaw(`${userSelect} ${w} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
  const [{ total }] = await queryRaw(`SELECT COUNT(*) AS total FROM users u JOIN roles r ON r.id = u.role_id LEFT JOIN response_contacts c ON c.id = u.contact_id ${w}`, params);
  res.json({ data: rows, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
}

async function roleId(name) {
  const r = await queryOne('SELECT id FROM roles WHERE name = ?', [name]);
  if (!r) throw badRequest('Unknown role');
  return r.id;
}

async function assertContactExists(contactId) {
  if (!contactId) return;
  if (!(await queryOne('SELECT id FROM response_contacts WHERE id = ?', [contactId]))) throw badRequest('Linked response contact not found');
}

export async function createUser(req, res) {
  const d = userCreateSchema.parse(req.body);
  if (d.role === ROLES.RESPONDER && !d.contactId) throw badRequest('Response contact accounts must be linked to a response contact.', { contactId: 'required' });
  await assertContactExists(d.contactId);
  if (await queryOne('SELECT id FROM users WHERE email = ?', [d.email])) throw conflict('A user with this email already exists.');
  const hash = await bcrypt.hash(d.password, 12);
  const r = await query(
    'INSERT INTO users (role_id, contact_id, full_name, email, phone, password_hash, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [await roleId(d.role), d.role === ROLES.RESPONDER ? d.contactId : null, d.fullName, d.email, d.phone ?? null, hash, d.isActive === false ? 0 : 1],
  );
  await audit({ req, action: 'user.create', entityType: 'user', entityId: r.insertId, details: { email: d.email, role: d.role, contactId: d.contactId ?? null } });
  res.status(201).json({ user: await queryOne(`${userSelect} WHERE u.id = ?`, [r.insertId]) });
}

export async function updateUser(req, res) {
  const userId = intParam(req.params.id);
  const d = userUpdateSchema.parse(req.body);
  const existing = await queryOne(`${userSelect} WHERE u.id = ?`, [userId]);
  if (!existing) throw notFound('User not found');
  const isSelf = userId === req.user.id;
  if (isSelf && (d.isActive === false || (d.role && d.role !== existing.role))) throw badRequest('You cannot deactivate your own account or change your own role.');
  const nextRole = d.role ?? existing.role;
  const nextContact = d.contactId !== undefined ? d.contactId : existing.contact_id;
  if (nextRole === ROLES.RESPONDER && !nextContact) throw badRequest('Response contact accounts must be linked to a response contact.');
  await assertContactExists(nextContact);
  if (d.email && d.email !== existing.email && (await queryOne('SELECT id FROM users WHERE email = ? AND id <> ?', [d.email, userId]))) {
    throw conflict('A user with this email already exists.');
  }
  if (existing.role === ROLES.ADMIN && (d.isActive === false || (d.role && d.role !== ROLES.ADMIN))) {
    const { n } = await queryOne("SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'admin' AND u.is_active = 1 AND u.id <> ?", [userId]);
    if (!n) throw badRequest('At least one active administrator must remain.');
  }

  const sets = [];
  const params = [];
  const push = (col, v) => { sets.push(`${col} = ?`); params.push(v); };
  if (d.fullName) push('full_name', d.fullName);
  if (d.email) push('email', d.email);
  if (d.phone !== undefined) push('phone', d.phone ?? null);
  if (d.role) push('role_id', await roleId(d.role));
  push('contact_id', nextRole === ROLES.RESPONDER ? nextContact : null);
  if (d.isActive !== undefined) push('is_active', d.isActive ? 1 : 0);
  let revoke = false;
  if (d.password) { push('password_hash', await bcrypt.hash(d.password, 12)); revoke = true; }
  if (d.isActive === false || (d.role && d.role !== existing.role)) revoke = true;
  if (revoke) sets.push('token_version = token_version + 1');
  if (d.isActive === true) sets.push('failed_logins = 0, locked_until = NULL');
  await query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, userId]);
  if (revoke) disconnectUser(userId);
  const { password, ...logged } = d;
  await audit({ req, action: 'user.update', entityType: 'user', entityId: userId, details: { ...logged, passwordReset: !!password } });
  res.json({ user: await queryOne(`${userSelect} WHERE u.id = ?`, [userId]) });
}

export async function deleteUser(req, res) {
  const userId = intParam(req.params.id);
  if (userId === req.user.id) throw badRequest('You cannot delete your own account.');
  const u = await queryOne(`${userSelect} WHERE u.id = ?`, [userId]);
  if (!u) throw notFound('User not found');
  if (u.role === ROLES.ADMIN) {
    const { n } = await queryOne("SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'admin' AND u.is_active = 1 AND u.id <> ?", [userId]);
    if (!n) throw badRequest('At least one active administrator must remain.');
  }
  // History rows keep the actor label snapshot; foreign keys are set to NULL.
  await query('DELETE FROM users WHERE id = ?', [userId]);
  disconnectUser(userId);
  await audit({ req, action: 'user.delete', entityType: 'user', entityId: userId, details: { email: u.email, role: u.role } });
  res.json({ ok: true });
}

// ---------------------------------------------------------------- contacts
async function contactWithDistricts(id) {
  const c = await queryOne(
    `SELECT c.*, (SELECT COUNT(*) FROM users u WHERE u.contact_id = c.id) AS user_count,
            (SELECT COUNT(*) FROM notifications n WHERE n.contact_id = c.id) AS notification_count
       FROM response_contacts c WHERE c.id = ?`,
    [id],
  );
  if (!c) return null;
  c.coverage_districts = (await query('SELECT district FROM contact_districts WHERE contact_id = ? ORDER BY district', [id])).map((r) => r.district);
  return c;
}

export async function listContacts(req, res) {
  const where = [];
  const params = [];
  if (req.query.type) { where.push('c.contact_type = ?'); params.push(req.query.type); }
  if (req.query.active === 'true' || req.query.active === 'false') { where.push('c.is_active = ?'); params.push(req.query.active === 'true' ? 1 : 0); }
  if (req.query.q) { where.push('(c.organisation LIKE ? OR c.contact_person LIKE ? OR c.district LIKE ?)'); const l = `%${req.query.q}%`; params.push(l, l, l); }
  const rows = await query(
    `SELECT c.*, (SELECT COUNT(*) FROM users u WHERE u.contact_id = c.id) AS user_count,
            (SELECT COUNT(*) FROM notifications n WHERE n.contact_id = c.id) AS notification_count,
            (SELECT COUNT(*) FROM notifications n WHERE n.contact_id = c.id AND n.acknowledged_at IS NOT NULL) AS acknowledged_count,
            (SELECT GROUP_CONCAT(cd.district ORDER BY cd.district SEPARATOR ', ') FROM contact_districts cd WHERE cd.contact_id = c.id) AS coverage_list
       FROM response_contacts c ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY c.is_active DESC, c.organisation`,
    params,
  );
  res.json({ data: rows.map((r) => ({ ...r, coverage_districts: r.coverage_list ? r.coverage_list.split(', ') : [] })) });
}

async function saveContact(d, id = null) {
  return withTransaction(async (conn) => {
    const vals = [d.organisation, d.contactType, d.contactPerson ?? null, d.phone ?? null, d.email ?? null, d.district ?? null, d.address ?? null,
      d.coverageScope, d.notifyInApp ? 1 : 0, d.notifyEmail ? 1 : 0, d.notifySms ? 1 : 0, d.isActive ? 1 : 0, d.notes ?? null];
    let contactId = id;
    if (id) {
      await query(
        `UPDATE response_contacts SET organisation=?, contact_type=?, contact_person=?, phone=?, email=?, district=?, address=?,
                coverage_scope=?, notify_in_app=?, notify_email=?, notify_sms=?, is_active=?, notes=? WHERE id = ?`,
        [...vals, id], conn,
      );
    } else {
      const r = await query(
        `INSERT INTO response_contacts (organisation, contact_type, contact_person, phone, email, district, address, coverage_scope,
                notify_in_app, notify_email, notify_sms, is_active, notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        vals, conn,
      );
      contactId = r.insertId;
    }
    await query('DELETE FROM contact_districts WHERE contact_id = ?', [contactId], conn);
    const districts = [...new Set(d.coverageDistricts.map((s) => s.trim()).filter(Boolean))];
    if (d.coverageScope === 'districts') {
      if (d.district && !districts.some((x) => x.toLowerCase() === d.district.toLowerCase())) districts.push(d.district);
      for (const district of districts) await query('INSERT IGNORE INTO contact_districts (contact_id, district) VALUES (?, ?)', [contactId, district], conn);
    }
    return contactId;
  });
}

function validateContactChannels(d) {
  if (!d.notifyInApp && !d.notifyEmail && !d.notifySms) throw badRequest('Enable at least one notification channel.');
  if (d.notifyEmail && !d.email) throw badRequest('An email address is required when email notifications are enabled.');
  if (d.notifySms && !d.phone) throw badRequest('A phone number is required when SMS notifications are enabled.');
  if (d.coverageScope === 'districts' && !d.district && !d.coverageDistricts.length) throw badRequest('Add at least one covered district, or choose nationwide coverage.');
}

export async function createContact(req, res) {
  const d = contactSchema.parse(req.body);
  validateContactChannels(d);
  const id = await saveContact(d);
  await audit({ req, action: 'contact.create', entityType: 'contact', entityId: id, details: { organisation: d.organisation } });
  res.status(201).json({ contact: await contactWithDistricts(id) });
}

export async function updateContact(req, res) {
  const id = intParam(req.params.id);
  if (!(await queryOne('SELECT id FROM response_contacts WHERE id = ?', [id]))) throw notFound('Contact not found');
  const d = contactSchema.parse(req.body);
  validateContactChannels(d);
  await saveContact(d, id);
  if (!d.isActive) {
    const users = await query('SELECT id FROM users WHERE contact_id = ?', [id]);
    for (const u of users) disconnectUser(u.id);
  }
  await audit({ req, action: 'contact.update', entityType: 'contact', entityId: id, details: { organisation: d.organisation, isActive: d.isActive } });
  res.json({ contact: await contactWithDistricts(id) });
}

export async function deleteContact(req, res) {
  const id = intParam(req.params.id);
  const c = await contactWithDistricts(id);
  if (!c) throw notFound('Contact not found');
  if (Number(c.notification_count) > 0) {
    throw conflict('This contact has notification history and cannot be deleted. Deactivate it instead to preserve records.');
  }
  await query('DELETE FROM response_contacts WHERE id = ?', [id]);
  await audit({ req, action: 'contact.delete', entityType: 'contact', entityId: id, details: { organisation: c.organisation } });
  res.json({ ok: true });
}

// ---------------------------------------------------------------- notifications
export async function listNotifications(req, res) {
  const { page, pageSize, offset } = parsePagination(req.query, { defaultSize: 25 });
  const where = [];
  const params = [];
  if (req.query.contactId) { where.push('n.contact_id = ?'); params.push(Number(req.query.contactId)); }
  if (req.query.ack === 'pending') where.push('n.acknowledged_at IS NULL');
  if (req.query.ack === 'acknowledged') where.push('n.acknowledged_at IS NOT NULL');
  if (req.query.reference) { where.push('i.reference LIKE ?'); params.push(`%${req.query.reference}%`); }
  if (req.query.attemptStatus) {
    where.push('EXISTS (SELECT 1 FROM notification_attempts a WHERE a.notification_id = n.id AND a.status = ?)');
    params.push(req.query.attemptStatus);
  }
  if (req.query.channel) {
    where.push('EXISTS (SELECT 1 FROM notification_attempts a WHERE a.notification_id = n.id AND a.channel = ?)');
    params.push(req.query.channel);
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await queryRaw(
    `SELECT n.*, i.reference, i.status AS incident_status, i.submitted_at, i.is_simulated, c.organisation, c.contact_type,
            u.full_name AS acknowledged_by_name,
            TIMESTAMPDIFF(SECOND, i.submitted_at, n.acknowledged_at) AS seconds_to_ack
       FROM notifications n JOIN incidents i ON i.id = n.incident_id JOIN response_contacts c ON c.id = n.contact_id
       LEFT JOIN users u ON u.id = n.acknowledged_by
       ${w} ORDER BY n.created_at DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, offset],
  );
  if (rows.length) {
    const [attempts] = await pool.query('SELECT * FROM notification_attempts WHERE notification_id IN (?) ORDER BY id', [rows.map((r) => r.id)]);
    for (const r of rows) r.attempts = attempts.filter((a) => a.notification_id === r.id);
  }
  const [{ total }] = await queryRaw(`SELECT COUNT(*) AS total FROM notifications n JOIN incidents i ON i.id = n.incident_id ${w}`, params);
  const summary = await query('SELECT channel, status, COUNT(*) AS count FROM notification_attempts GROUP BY channel, status');
  res.json({ data: rows, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)), summary });
}

export async function retryAttempt(req, res) {
  const attemptId = intParam(req.params.id);
  const a = await queryOne(
    `SELECT a.*, c.email, c.phone, n.incident_id FROM notification_attempts a
       JOIN notifications n ON n.id = a.notification_id JOIN response_contacts c ON c.id = n.contact_id WHERE a.id = ?`,
    [attemptId],
  );
  if (!a) throw notFound('Attempt not found');
  if (!['failed', 'skipped'].includes(a.status)) throw badRequest('Only failed or skipped attempts can be retried.');
  // Refresh the recipient in case the contact details were corrected.
  const recipient = a.channel === 'email' ? a.email : a.channel === 'sms' ? a.phone : a.recipient;
  await query('UPDATE notification_attempts SET recipient = ?, status = ? WHERE id = ?', [recipient ?? null, 'pending', attemptId]);
  const [outcome] = await dispatchNotifications([a.notification_id], { attemptIds: [attemptId] });
  await audit({ req, action: 'notification.retry', entityType: 'notification_attempt', entityId: attemptId, details: { channel: a.channel, result: outcome?.status } });
  if (outcome) await recordDispatchOutcome(a.incident_id, [outcome], `Retry by ${req.user.full_name}`);
  res.json({ ok: true, outcome: outcome ? { status: outcome.status, error: outcome.error || null } : null });
}

// ---------------------------------------------------------------- audit logs
export async function listAuditLogs(req, res) {
  const { page, pageSize, offset } = parsePagination(req.query, { defaultSize: 50, maxSize: 200 });
  const where = [];
  const params = [];
  if (req.query.action) { where.push('a.action LIKE ?'); params.push(`${req.query.action}%`); }
  if (req.query.userId) { where.push('a.user_id = ?'); params.push(Number(req.query.userId)); }
  if (req.query.entityType) { where.push('a.entity_type = ?'); params.push(req.query.entityType); }
  if (req.query.entityId) { where.push('a.entity_id = ?'); params.push(String(req.query.entityId)); }
  if (req.query.dateFrom) { where.push('a.created_at >= ?'); params.push(`${req.query.dateFrom} 00:00:00`); }
  if (req.query.dateTo) { where.push('a.created_at <= ?'); params.push(`${req.query.dateTo} 23:59:59`); }
  if (req.query.q) { where.push('(a.actor_label LIKE ? OR a.details LIKE ?)'); const l = `%${req.query.q}%`; params.push(l, l); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await queryRaw(`SELECT a.* FROM audit_logs a ${w} ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
  const [{ total }] = await queryRaw(`SELECT COUNT(*) AS total FROM audit_logs a ${w}`, params);
  const actions = await query('SELECT DISTINCT action FROM audit_logs ORDER BY action');
  res.json({ data: rows, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)), actions: actions.map((a) => a.action) });
}

// ---------------------------------------------------------------- reports
const reportFilters = (q) => ({
  from: /^\d{4}-\d{2}-\d{2}$/.test(q.from || '') ? q.from : undefined,
  to: /^\d{4}-\d{2}-\d{2}$/.test(q.to || '') ? q.to : undefined,
  simulated: q.simulated,
});

export async function report(req, res) {
  const data = await buildReport(reportFilters(req.query));
  await audit({ req, action: 'report.generate', details: data.filters });
  res.json(data);
}

// ---------------------------------------------------------------- settings
export async function getSettings(_req, res) {
  res.json({
    settings: await getAllSettings(),
    channels: { inApp: true, email: isEmailConfigured(), sms: isSmsConfigured(), smsProvider: smsProviderName() },
  });
}

export async function putSettings(req, res) {
  const values = settingsSchema.parse(req.body.settings || req.body);
  const changed = await updateSettings(values, req.user.id);
  await audit({ req, action: 'settings.update', details: { changed } });
  res.json({ ok: true, changed, settings: await getAllSettings() });
}

/** Anonymise reporter personal data on closed incidents older than the retention period. */
export async function runRetention(req, res) {
  const days = await getSetting('retention_days', 365);
  const dryRun = req.query.dryRun === 'true';
  const { n } = await queryOne(
    `SELECT COUNT(*) AS n FROM incidents WHERE status = 'closed' AND reporter_anonymised_at IS NULL
        AND COALESCE(closed_at, updated_at) < DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY)`,
    [days],
  );
  if (!dryRun && n > 0) {
    await query(
      `UPDATE incidents SET reporter_name = NULL, reporter_phone = NULL, reporter_email = NULL, submitted_ip = NULL,
              reporter_anonymised_at = UTC_TIMESTAMP()
        WHERE status = 'closed' AND reporter_anonymised_at IS NULL
          AND COALESCE(closed_at, updated_at) < DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY)`,
      [days],
    );
    await audit({ req, action: 'retention.run', details: { days, anonymised: n } });
  }
  res.json({ ok: true, dryRun, retentionDays: days, affected: Number(n) });
}

// ---------------------------------------------------------------- evaluation (Objective 5)
export async function getEvaluation(req, res) {
  const [metrics, tasks, results, feedback] = await Promise.all([
    evaluationMetrics(reportFilters(req.query)),
    query('SELECT * FROM evaluation_tasks ORDER BY code'),
    query(
      `SELECT r.*, t.code AS task_code, t.title AS task_title, u.full_name AS recorded_by_name
         FROM evaluation_results r JOIN evaluation_tasks t ON t.id = r.task_id LEFT JOIN users u ON u.id = r.recorded_by
        ORDER BY r.recorded_at DESC LIMIT 500`,
    ),
    query(
      `SELECT f.*, i.reference FROM user_feedback f LEFT JOIN incidents i ON i.id = f.incident_id ORDER BY f.created_at DESC LIMIT 200`,
    ),
  ]);
  res.json({ metrics, tasks, results, feedback });
}

export async function createEvaluationResult(req, res) {
  const d = evaluationResultSchema.parse(req.body);
  if (!(await queryOne('SELECT id FROM evaluation_tasks WHERE id = ?', [d.taskId]))) throw badRequest('Unknown evaluation task');
  const r = await query(
    `INSERT INTO evaluation_results (task_id, participant_code, participant_role, completed, duration_seconds, error_count,
            assistance_needed, ease_rating, notes, incident_reference, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [d.taskId, d.participantCode, d.participantRole, d.completed ? 1 : 0, d.durationSeconds ?? null, d.errorCount, d.assistanceNeeded ? 1 : 0,
      d.easeRating ?? null, d.notes ?? null, d.incidentReference ?? null, req.user.id],
  );
  await audit({ req, action: 'evaluation.result_create', entityType: 'evaluation_result', entityId: r.insertId });
  res.status(201).json({ ok: true, id: r.insertId });
}

export async function deleteEvaluationResult(req, res) {
  const id = intParam(req.params.id);
  const r = await query('DELETE FROM evaluation_results WHERE id = ?', [id]);
  if (!r.affectedRows) throw notFound();
  await audit({ req, action: 'evaluation.result_delete', entityType: 'evaluation_result', entityId: id });
  res.json({ ok: true });
}

export async function createEvaluationTask(req, res) {
  const d = evaluationTaskSchema.parse(req.body);
  const r = await query(
    'INSERT INTO evaluation_tasks (code, title, target_role, objective, success_criteria, is_active) VALUES (?, ?, ?, ?, ?, ?)',
    [d.code.toUpperCase(), d.title, d.targetRole, d.objective ?? null, d.successCriteria ?? null, d.isActive ? 1 : 0],
  );
  await audit({ req, action: 'evaluation.task_create', entityType: 'evaluation_task', entityId: r.insertId });
  res.status(201).json({ ok: true, id: r.insertId });
}

export async function exportEvaluationCsv(req, res) {
  const rows = await query(
    `SELECT r.*, t.code, t.title FROM evaluation_results r JOIN evaluation_tasks t ON t.id = r.task_id ORDER BY r.recorded_at`,
  );
  const csv = toCsv(rows, [
    { label: 'Task', key: 'code' }, { label: 'Task title', key: 'title' }, { label: 'Participant', key: 'participant_code' },
    { label: 'Role', key: 'participant_role' }, { label: 'Completed', value: (r) => (r.completed ? 'yes' : 'no') },
    { label: 'Duration (s)', key: 'duration_seconds' }, { label: 'Errors', key: 'error_count' },
    { label: 'Assistance needed', value: (r) => (r.assistance_needed ? 'yes' : 'no') }, { label: 'Ease (1-5)', key: 'ease_rating' },
    { label: 'Incident reference', key: 'incident_reference' }, { label: 'Notes', key: 'notes' }, { label: 'Recorded at (UTC)', key: 'recorded_at' },
  ]);
  await audit({ req, action: 'evaluation.export_csv', details: { rows: rows.length } });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="raers-evaluation-results.csv"');
  res.send(`﻿${csv}`);
}
