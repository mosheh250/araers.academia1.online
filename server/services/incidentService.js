import { pool, query, queryOne, withTransaction } from '../config/database.js';
import {
  STATUS_TRANSITIONS, RESPONDER_SETTABLE_STATUSES, STATUSES_REQUIRING_COMMENT, statusMeta, ROLES,
} from '../../shared/constants.js';
import { badRequest, forbidden, notFound } from '../utils/http.js';
import { phoneLast4, randomToken, sha256 } from '../utils/format.js';
import { audit } from './auditService.js';
import { getSetting } from './settingsService.js';
import {
  createNotifications, dispatchNotifications, findContactsForDistrict, summariseOutcomes,
} from './notificationService.js';
import { emitIncidentUpdated, emitToAdmins } from './socket.js';

// Track background dispatches so tests (and graceful shutdown) can wait for them.
const pending = new Set();
export function trackBackground(promise) {
  pending.add(promise);
  promise.finally(() => pending.delete(promise));
  return promise;
}
export const flushBackground = () => Promise.allSettled([...pending]);

/** Uganda is UTC+3 all year; the reference year follows local time. */
const ugandaYear = () => new Date(Date.now() + 3 * 3600 * 1000).getUTCFullYear();

/**
 * Atomically allocate the next reference for the year. The row lock taken by
 * INSERT ... ON DUPLICATE KEY UPDATE serialises concurrent submissions, and the
 * UNIQUE index on incidents.reference is the final guarantee against duplicates.
 */
export async function nextReference(conn) {
  const year = ugandaYear();
  await conn.query(
    `INSERT INTO reference_sequences (seq_year, last_value) VALUES (?, LAST_INSERT_ID(1))
     ON DUPLICATE KEY UPDATE last_value = LAST_INSERT_ID(last_value + 1)`,
    [year],
  );
  const [[{ v }]] = await conn.query('SELECT LAST_INSERT_ID() AS v');
  return `RAERS-${year}-${String(v).padStart(6, '0')}`;
}

export async function addHistory(conn, { incidentId, from, to, user, actorLabel, comment }) {
  await query(
    `INSERT INTO incident_status_history (incident_id, from_status, to_status, changed_by, actor_label, comment)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [incidentId, from, to, user?.id ?? null, actorLabel || (user ? `${user.full_name} (${user.role})` : 'RAERS system'), comment ?? null],
    conn,
  );
}

const contactIdsForIncident = async (incidentId) =>
  (await query(
    `SELECT contact_id FROM notifications WHERE incident_id = ?
     UNION SELECT contact_id FROM incident_assignments WHERE incident_id = ?`,
    [incidentId, incidentId],
  )).map((r) => r.contact_id);

/** Create a new incident from a validated public report. */
export async function createIncident(data, files, req) {
  const today = new Date(Date.now() + 3 * 3600 * 1000).toISOString();
  const defaultSimulated = await getSetting('default_simulated', true);
  const isSimulated = data.isSimulated ?? defaultSimulated;
  const windowMin = await getSetting('location_update_window_minutes', 120);
  const updateToken = randomToken(24);

  const result = await withTransaction(async (conn) => {
    const reference = await nextReference(conn);
    const ins = await query(
      `INSERT INTO incidents
         (reference, accident_date, accident_time, accident_type, vehicles_involved, estimated_victims, injury_severity,
          description, additional_info, reporter_name, reporter_phone, reporter_phone_last4, reporter_email, reporter_type,
          status, is_simulated, update_token_hash, update_token_expires, submitted_ip)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE), ?)`,
      [
        reference,
        data.accidentDate || today.slice(0, 10),
        data.accidentTime || (data.accidentDate ? null : today.slice(11, 19)),
        data.accidentType,
        data.vehiclesInvolved ?? null,
        data.estimatedVictims ?? null,
        data.injurySeverity,
        data.description ?? null,
        data.additionalInfo ?? null,
        data.reporter.name,
        data.reporter.phone,
        phoneLast4(data.reporter.phone),
        data.reporter.email ?? null,
        data.reporter.type,
        isSimulated ? 1 : 0,
        sha256(updateToken),
        windowMin,
        (req.ip || '').slice(0, 45),
      ],
      conn,
    );
    const incidentId = ins.insertId;
    const loc = data.location;
    await query(
      `INSERT INTO incident_locations
         (incident_id, source, latitude, longitude, accuracy_m, district, city_town, road_name, landmark, directions, confirmed_by_reporter, captured_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
      [incidentId, loc.source, loc.latitude ?? null, loc.longitude ?? null, loc.accuracy ?? null, loc.district ?? null,
        loc.cityTown ?? null, loc.roadName ?? null, loc.landmark ?? null, loc.directions ?? null, loc.confirmed ? 1 : 0],
      conn,
    );
    for (const f of files) {
      await query(
        'INSERT INTO incident_attachments (incident_id, stored_name, original_name, mime_type, size_bytes) VALUES (?, ?, ?, ?, ?)',
        [incidentId, f.filename, f.originalname.slice(0, 255), f.mimetype, f.size],
        conn,
      );
    }
    await addHistory(conn, {
      incidentId, from: null, to: 'submitted', actorLabel: `Reporter (${data.reporter.type})`,
      comment: `Report submitted via public form. Location source: ${loc.source}.`,
    });

    const { contacts, routing } = await findContactsForDistrict(loc.district, conn);
    const created = await createNotifications(incidentId, contacts, 'new_incident', conn);
    if (!created.length) {
      await addHistory(conn, {
        incidentId, from: 'submitted', to: 'submitted', actorLabel: 'RAERS system',
        comment: 'No active designated response contact is configured for this location. Awaiting administrator review.',
      });
    } else if (routing === 'fallback_all') {
      await addHistory(conn, {
        incidentId, from: 'submitted', to: 'submitted', actorLabel: 'RAERS system',
        comment: `No contact covers district "${loc.district || 'not specified'}"; all ${created.length} active contact(s) were notified (fallback).`,
      });
    }
    return { incidentId, reference, notificationIds: created.map((c) => c.notificationId) };
  });

  await audit({ req, action: 'incident.create', entityType: 'incident', entityId: result.incidentId, details: { reference: result.reference, notifications: result.notificationIds.length, photos: files.length } });
  emitToAdmins('incident:new', { incidentId: result.incidentId, reference: result.reference });

  trackBackground(runDispatch(result.incidentId, result.notificationIds));
  return { ...result, updateToken, isSimulated };
}

/** Send notifications, record outcomes, and move the incident to "notification_sent" if anything went out. */
export async function runDispatch(incidentId, notificationIds) {
  try {
    if (!notificationIds.length) return;
    const outcomes = await dispatchNotifications(notificationIds);
    await recordDispatchOutcome(incidentId, outcomes);
  } catch (err) {
    console.error('[dispatch] failed for incident', incidentId, err);
  }
}

/** Record dispatch outcomes in the timeline; promote to "notification_sent" when a channel accepted it. */
export async function recordDispatchOutcome(incidentId, outcomes, prefix = 'Notification attempts') {
  const anySent = outcomes.some((o) => o.status === 'sent' || o.status === 'delivered');
  await withTransaction(async (conn) => {
    const [[inc]] = await conn.query('SELECT status FROM incidents WHERE id = ? FOR UPDATE', [incidentId]);
    const summary = `${prefix}: ${summariseOutcomes(outcomes) || 'none'}.`;
    if (anySent && ['submitted', 'under_review'].includes(inc.status)) {
      await conn.query("UPDATE incidents SET status = 'notification_sent' WHERE id = ?", [incidentId]);
      await addHistory(conn, { incidentId, from: inc.status, to: 'notification_sent', actorLabel: 'RAERS system', comment: summary });
    } else {
      await addHistory(conn, {
        incidentId, from: inc.status, to: inc.status, actorLabel: 'RAERS system',
        comment: `${summary}${anySent ? '' : ' No channel accepted the notification.'}`,
      });
    }
  });
  emitIncidentUpdated(incidentId, await contactIdsForIncident(incidentId));
}

/** Notify additional contacts (admin action, e.g. after review). */
export async function notifyContacts(incidentId, contactIds, user, req) {
  const incident = await getIncidentOr404(incidentId);
  const contacts = contactIds.length
    ? await pool.query('SELECT * FROM response_contacts WHERE is_active = 1 AND id IN (?)', [contactIds]).then(([r]) => r)
    : [];
  if (!contacts.length) throw badRequest('Select at least one active response contact.');
  const created = await withTransaction((conn) => createNotifications(incident.id, contacts, 'admin_notify', conn));
  await audit({ req, user, action: 'notification.create', entityType: 'incident', entityId: incident.id, details: { contactIds, created: created.length } });
  if (created.length) await runDispatch(incident.id, created.map((c) => c.notificationId));
  return created.length;
}

export async function getIncidentOr404(id, conn) {
  const inc = await queryOne('SELECT * FROM incidents WHERE id = ?', [id], conn);
  if (!inc) throw notFound('Incident not found');
  return inc;
}

/** Can this user see this incident? Admins: all. Responders: only incidents their contact was notified of or assigned. */
export async function canAccessIncident(user, incidentId) {
  if (user.role === ROLES.ADMIN) return true;
  if (user.role !== ROLES.RESPONDER || !user.contact_id || !user.contact_active) return false;
  const row = await queryOne(
    `SELECT 1 AS ok FROM notifications WHERE incident_id = ? AND contact_id = ?
     UNION SELECT 1 FROM incident_assignments WHERE incident_id = ? AND contact_id = ? LIMIT 1`,
    [incidentId, user.contact_id, incidentId, user.contact_id],
  );
  return !!row;
}

export async function assertIncidentAccess(user, incidentId) {
  await getIncidentOr404(incidentId);
  if (!(await canAccessIncident(user, incidentId))) throw forbidden('You are not authorised to view this incident.');
}

/**
 * Change an incident's status, enforcing the workflow and role permissions,
 * and record the change in the history table.
 */
export async function changeStatus({ incidentId, toStatus, comment, user, req }) {
  const result = await withTransaction(async (conn) => {
    const [[inc]] = await conn.query('SELECT id, reference, status FROM incidents WHERE id = ? FOR UPDATE', [incidentId]);
    if (!inc) throw notFound('Incident not found');
    if (inc.status === toStatus) throw badRequest(`Incident is already "${statusMeta(toStatus).label}".`);
    const allowed = STATUS_TRANSITIONS[inc.status] || [];
    if (!allowed.includes(toStatus)) {
      throw badRequest(`Cannot change status from "${statusMeta(inc.status).label}" to "${statusMeta(toStatus).label}".`);
    }
    if (user.role !== ROLES.ADMIN && !RESPONDER_SETTABLE_STATUSES.includes(toStatus)) {
      throw forbidden(`Only administrators can set the status "${statusMeta(toStatus).label}".`);
    }
    if (STATUSES_REQUIRING_COMMENT.includes(toStatus) && !comment) {
      throw badRequest(`A comment is required when marking an incident as "${statusMeta(toStatus).label}".`);
    }
    // A responder accepting an incident creates/updates their contact's assignment.
    if (toStatus === 'assigned' && user.role === ROLES.RESPONDER) {
      await conn.query(
        `INSERT INTO incident_assignments (incident_id, contact_id, status, responded_by, responded_at, note)
         VALUES (?, ?, 'accepted', ?, UTC_TIMESTAMP(), ?)
         ON DUPLICATE KEY UPDATE status = 'accepted', responded_by = VALUES(responded_by), responded_at = UTC_TIMESTAMP(), note = VALUES(note)`,
        [inc.id, user.contact_id, user.id, comment ?? null],
      );
    }
    if (toStatus === 'resolved' && user.role === ROLES.RESPONDER) {
      await conn.query(
        "UPDATE incident_assignments SET status = 'completed', responded_at = UTC_TIMESTAMP() WHERE incident_id = ? AND contact_id = ?",
        [inc.id, user.contact_id],
      );
    }
    await conn.query(
      `UPDATE incidents SET status = ?, closed_at = ${toStatus === 'closed' ? 'UTC_TIMESTAMP()' : 'NULL'} WHERE id = ?`,
      [toStatus, inc.id],
    );
    await addHistory(conn, {
      incidentId: inc.id, from: inc.status, to: toStatus, user,
      actorLabel: `${user.full_name} (${user.role === ROLES.ADMIN ? 'Administrator' : user.contact_organisation || 'Response contact'})`,
      comment,
    });
    return { from: inc.status, to: toStatus, reference: inc.reference };
  });
  await audit({ req, user, action: 'incident.status_change', entityType: 'incident', entityId: incidentId, details: result });
  emitIncidentUpdated(incidentId, await contactIdsForIncident(incidentId), { status: toStatus });
  return result;
}

/** Acknowledge a notification on behalf of the user's contact. */
export async function acknowledgeNotification({ notificationId, user, note, req }) {
  const out = await withTransaction(async (conn) => {
    const [[n]] = await conn.query('SELECT * FROM notifications WHERE id = ? FOR UPDATE', [notificationId]);
    if (!n) throw notFound('Notification not found');
    if (user.role !== ROLES.ADMIN && n.contact_id !== user.contact_id) throw forbidden('This notification belongs to another contact.');
    if (user.role === ROLES.ADMIN) throw forbidden('Acknowledgements must be made by the notified response contact.');
    if (n.acknowledged_at) return { alreadyAcknowledged: true, incidentId: n.incident_id, acknowledgedAt: n.acknowledged_at };

    await conn.query(
      'UPDATE notifications SET acknowledged_at = UTC_TIMESTAMP(3), acknowledged_by = ?, ack_note = ?, first_viewed_at = COALESCE(first_viewed_at, UTC_TIMESTAMP(3)) WHERE id = ?',
      [user.id, note ?? null, n.id],
    );
    await conn.query(
      "UPDATE notification_attempts SET status = 'delivered', delivered_at = COALESCE(delivered_at, UTC_TIMESTAMP(3)) WHERE notification_id = ? AND channel = 'in_app' AND status IN ('sent','pending')",
      [n.id],
    );
    const [[inc]] = await conn.query('SELECT status FROM incidents WHERE id = ? FOR UPDATE', [n.incident_id]);
    const label = `${user.full_name} (${user.contact_organisation || 'Response contact'})`;
    if (['submitted', 'under_review', 'notification_sent'].includes(inc.status)) {
      await conn.query("UPDATE incidents SET status = 'acknowledged' WHERE id = ?", [n.incident_id]);
      await addHistory(conn, { incidentId: n.incident_id, from: inc.status, to: 'acknowledged', user, actorLabel: label, comment: note || 'Notification acknowledged.' });
    } else {
      await addHistory(conn, { incidentId: n.incident_id, from: inc.status, to: inc.status, user, actorLabel: label, comment: `Notification acknowledged${note ? `: ${note}` : '.'}` });
    }
    return { alreadyAcknowledged: false, incidentId: n.incident_id };
  });
  if (!out.alreadyAcknowledged) {
    await audit({ req, user, action: 'notification.acknowledge', entityType: 'notification', entityId: notificationId, details: { incidentId: out.incidentId } });
    emitIncidentUpdated(out.incidentId, await contactIdsForIncident(out.incidentId), { acknowledged: true });
  }
  return out;
}

export async function addNote({ incidentId, user, note, req }) {
  await getIncidentOr404(incidentId);
  const label = `${user.full_name} (${user.role === ROLES.ADMIN ? 'Administrator' : user.contact_organisation || 'Response contact'})`;
  const res = await query('INSERT INTO incident_notes (incident_id, user_id, author_label, note) VALUES (?, ?, ?, ?)', [incidentId, user.id, label, note]);
  await audit({ req, user, action: 'incident.note_add', entityType: 'incident', entityId: incidentId });
  emitIncidentUpdated(incidentId, await contactIdsForIncident(incidentId));
  return res.insertId;
}

export async function assignContact({ incidentId, contactId, note, user, req }) {
  const contact = await queryOne('SELECT * FROM response_contacts WHERE id = ? AND is_active = 1', [contactId]);
  if (!contact) throw badRequest('Response contact not found or inactive.');
  const out = await withTransaction(async (conn) => {
    const [[inc]] = await conn.query('SELECT id, status FROM incidents WHERE id = ? FOR UPDATE', [incidentId]);
    if (!inc) throw notFound('Incident not found');
    await conn.query(
      `INSERT INTO incident_assignments (incident_id, contact_id, status, assigned_by, note) VALUES (?, ?, 'assigned', ?, ?)
       ON DUPLICATE KEY UPDATE status = 'assigned', assigned_by = VALUES(assigned_by), note = VALUES(note)`,
      [inc.id, contact.id, user.id, note ?? null],
    );
    const created = await createNotifications(inc.id, [contact], 'assignment', conn);
    const canMove = (STATUS_TRANSITIONS[inc.status] || []).includes('assigned');
    if (canMove) await conn.query("UPDATE incidents SET status = 'assigned' WHERE id = ?", [inc.id]);
    await addHistory(conn, {
      incidentId: inc.id, from: inc.status, to: canMove ? 'assigned' : inc.status, user,
      actorLabel: `${user.full_name} (Administrator)`,
      comment: `Assigned to ${contact.organisation}${note ? `: ${note}` : ''}`,
    });
    return { created };
  });
  await audit({ req, user, action: 'incident.assign', entityType: 'incident', entityId: incidentId, details: { contactId } });
  if (out.created.length) await runDispatch(incidentId, out.created.map((c) => c.notificationId));
  emitIncidentUpdated(incidentId, await contactIdsForIncident(incidentId));
}

/** Full incident detail for an authorised user. */
export async function getIncidentDetail(incidentId, user) {
  const incident = await getIncidentOr404(incidentId);
  const isAdmin = user.role === ROLES.ADMIN;
  const [location, attachments, history, notes, assignments] = await Promise.all([
    queryOne('SELECT * FROM incident_locations WHERE incident_id = ?', [incidentId]),
    query('SELECT id, original_name, mime_type, size_bytes, created_at FROM incident_attachments WHERE incident_id = ? ORDER BY id', [incidentId]),
    query('SELECT id, from_status, to_status, actor_label, comment, created_at FROM incident_status_history WHERE incident_id = ? ORDER BY created_at, id', [incidentId]),
    query('SELECT id, author_label, note, created_at FROM incident_notes WHERE incident_id = ? ORDER BY created_at, id', [incidentId]),
    query(
      `SELECT a.*, c.organisation, c.contact_type FROM incident_assignments a JOIN response_contacts c ON c.id = a.contact_id
        WHERE a.incident_id = ? ORDER BY a.created_at`,
      [incidentId],
    ),
  ]);
  const notifications = await query(
    `SELECT n.id, n.contact_id, n.reason, n.created_at, n.first_viewed_at, n.acknowledged_at, n.ack_note,
            c.organisation, c.contact_type, u.full_name AS acknowledged_by_name
       FROM notifications n
       JOIN response_contacts c ON c.id = n.contact_id
       LEFT JOIN users u ON u.id = n.acknowledged_by
      WHERE n.incident_id = ? ${isAdmin ? '' : 'AND n.contact_id = ?'}
      ORDER BY n.created_at`,
    isAdmin ? [incidentId] : [incidentId, user.contact_id],
  );
  if (notifications.length) {
    const [attempts] = await pool.query(
      `SELECT id, notification_id, channel, recipient, status, provider, error_message, attempted_at, delivered_at
         FROM notification_attempts WHERE notification_id IN (?) ORDER BY id`,
      [notifications.map((n) => n.id)],
    );
    for (const n of notifications) n.attempts = attempts.filter((a) => a.notification_id === n.id);
  }
  const { update_token_hash, update_token_expires, submitted_ip, ...safe } = incident;
  return {
    incident: isAdmin ? { ...safe, submitted_ip } : safe,
    location,
    attachments,
    history,
    notes,
    assignments,
    notifications,
    otherContactsAcknowledged: isAdmin
      ? undefined
      : (await queryOne('SELECT COUNT(*) AS n FROM notifications WHERE incident_id = ? AND acknowledged_at IS NOT NULL AND contact_id <> ?', [incidentId, user.contact_id])).n,
  };
}

/** Build WHERE clause for incident list filters. */
export function buildIncidentFilters(q, { user } = {}) {
  const where = [];
  const params = [];
  if (user?.role === ROLES.RESPONDER) {
    where.push(`(EXISTS (SELECT 1 FROM notifications n WHERE n.incident_id = i.id AND n.contact_id = ?)
              OR EXISTS (SELECT 1 FROM incident_assignments a WHERE a.incident_id = i.id AND a.contact_id = ?))`);
    params.push(user.contact_id, user.contact_id);
  }
  if (q.status) {
    const statuses = String(q.status).split(',').filter(Boolean);
    where.push(`i.status IN (${statuses.map(() => '?').join(',')})`);
    params.push(...statuses);
  }
  if (q.type) { where.push('i.accident_type = ?'); params.push(q.type); }
  if (q.severity) { where.push('i.injury_severity = ?'); params.push(q.severity); }
  if (q.dateFrom) { where.push('i.submitted_at >= ?'); params.push(`${q.dateFrom} 00:00:00`); }
  if (q.dateTo) { where.push('i.submitted_at <= ?'); params.push(`${q.dateTo} 23:59:59`); }
  if (q.district) { where.push('l.district = ?'); params.push(q.district); }
  if (q.simulated === 'true' || q.simulated === 'false') { where.push('i.is_simulated = ?'); params.push(q.simulated === 'true' ? 1 : 0); }
  if (q.location) {
    where.push('(l.district LIKE ? OR l.city_town LIKE ? OR l.road_name LIKE ? OR l.landmark LIKE ?)');
    const like = `%${q.location}%`;
    params.push(like, like, like, like);
  }
  if (q.q) {
    const like = `%${q.q}%`;
    if (user?.role === ROLES.ADMIN) {
      where.push('(i.reference LIKE ? OR i.reporter_name LIKE ? OR i.reporter_phone LIKE ? OR i.description LIKE ? OR l.road_name LIKE ? OR l.landmark LIKE ?)');
      params.push(like, like, like, like, like, like);
    } else {
      where.push('(i.reference LIKE ? OR i.description LIKE ? OR l.road_name LIKE ? OR l.landmark LIKE ?)');
      params.push(like, like, like, like);
    }
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}
