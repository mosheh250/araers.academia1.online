// Incident endpoints shared by response contacts and administrators.
// Access control is enforced per incident in the service layer.
import fs from 'node:fs';
import path from 'node:path';
import { query, queryOne, queryRaw } from '../config/database.js';
import { ROLES } from '../../shared/constants.js';
import {
  acknowledgeNotification, addNote, assertIncidentAccess, buildIncidentFilters, changeStatus, getIncidentDetail,
} from '../services/incidentService.js';
import { markInAppViewed } from '../services/notificationService.js';
import { audit } from '../services/auditService.js';
import { ackSchema, noteSchema, statusUpdateSchema } from '../validators/index.js';
import { forbidden, notFound, parsePagination } from '../utils/http.js';
import { INCIDENT_UPLOAD_DIR } from '../middleware/upload.js';

const id = (req) => {
  const n = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(n) || n <= 0) throw notFound('Incident not found');
  return n;
};

const SORTS = {
  newest: 'i.submitted_at DESC, i.id DESC',
  oldest: 'i.submitted_at ASC, i.id ASC',
  severity: "FIELD(i.injury_severity,'fatal','critical','serious','minor','unknown','none'), i.submitted_at DESC",
  status: "FIELD(i.status,'submitted','under_review','notification_sent','acknowledged','assigned','in_progress','resolved','closed'), i.submitted_at DESC",
};

function requireContact(user) {
  if (user.role === ROLES.RESPONDER && (!user.contact_id || !user.contact_active)) {
    throw forbidden('Your account is not linked to an active response contact. Ask the administrator to link it.');
  }
}

/** Paginated incident list with filters. Responders only see incidents their contact is linked to. */
export async function listIncidents(req, res) {
  requireContact(req.user);
  const { page, pageSize, offset } = parsePagination(req.query);
  const { sql, params } = buildIncidentFilters(req.query, { user: req.user });
  const order = SORTS[req.query.sort] || SORTS.newest;
  const isAdmin = req.user.role === ROLES.ADMIN;
  const contactCols = isAdmin
    ? ''
    : `, (SELECT n.id FROM notifications n WHERE n.incident_id = i.id AND n.contact_id = ${Number(req.user.contact_id)} LIMIT 1) AS my_notification_id,
         (SELECT n.acknowledged_at FROM notifications n WHERE n.incident_id = i.id AND n.contact_id = ${Number(req.user.contact_id)} LIMIT 1) AS my_acknowledged_at`;
  const rows = await queryRaw(
    `SELECT i.id, i.reference, i.accident_type, i.injury_severity, i.estimated_victims, i.vehicles_involved, i.status,
            i.is_simulated, i.submitted_at, i.updated_at, i.accident_date, i.accident_time,
            ${isAdmin ? 'i.reporter_name,' : ''}
            l.district, l.city_town, l.road_name, l.landmark, l.latitude, l.longitude, l.source AS location_source,
            (SELECT COUNT(*) FROM notifications n WHERE n.incident_id = i.id) AS notifications_count,
            (SELECT COUNT(*) FROM notifications n WHERE n.incident_id = i.id AND n.acknowledged_at IS NOT NULL) AS acknowledged_count
            ${contactCols}
       FROM incidents i LEFT JOIN incident_locations l ON l.incident_id = i.id
       ${sql}
      ORDER BY ${order}
      LIMIT ? OFFSET ?`,
    [...params, pageSize, offset],
  );
  const [{ total }] = await queryRaw(`SELECT COUNT(*) AS total FROM incidents i LEFT JOIN incident_locations l ON l.incident_id = i.id ${sql}`, params);
  res.json({ data: rows, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
}

/** Lightweight points for the map (most recent 500 matching incidents). */
export async function incidentMapPoints(req, res) {
  requireContact(req.user);
  const { sql, params } = buildIncidentFilters(req.query, { user: req.user });
  const rows = await queryRaw(
    `SELECT i.id, i.reference, i.status, i.accident_type, i.injury_severity, i.submitted_at, i.is_simulated,
            l.latitude, l.longitude, l.district, l.landmark, l.road_name
       FROM incidents i JOIN incident_locations l ON l.incident_id = i.id
       ${sql ? `${sql} AND` : 'WHERE'} l.latitude IS NOT NULL
      ORDER BY i.submitted_at DESC LIMIT 500`,
    params,
  );
  res.json({ data: rows });
}

export async function getIncident(req, res) {
  requireContact(req.user);
  const incidentId = id(req);
  await assertIncidentAccess(req.user, incidentId);
  if (req.user.role === ROLES.RESPONDER) await markInAppViewed(req.user.contact_id, incidentId);
  const detail = await getIncidentDetail(incidentId, req.user);
  await audit({ req, action: 'incident.view', entityType: 'incident', entityId: incidentId });
  res.json(detail);
}

export async function updateStatus(req, res) {
  requireContact(req.user);
  const incidentId = id(req);
  await assertIncidentAccess(req.user, incidentId);
  const { status, comment } = statusUpdateSchema.parse(req.body);
  const result = await changeStatus({ incidentId, toStatus: status, comment, user: req.user, req });
  res.json({ ok: true, ...result });
}

export async function createNote(req, res) {
  requireContact(req.user);
  const incidentId = id(req);
  await assertIncidentAccess(req.user, incidentId);
  const { note } = noteSchema.parse(req.body);
  const noteId = await addNote({ incidentId, user: req.user, note, req });
  res.status(201).json({ ok: true, id: noteId });
}

/** Responder inbox. filter=pending|acknowledged|all */
export async function listMyNotifications(req, res) {
  requireContact(req.user);
  const filter = req.query.filter || 'all';
  const cond = filter === 'pending' ? 'AND n.acknowledged_at IS NULL' : filter === 'acknowledged' ? 'AND n.acknowledged_at IS NOT NULL' : '';
  const { page, pageSize, offset } = parsePagination(req.query, { defaultSize: 25 });
  const rows = await queryRaw(
    `SELECT n.id, n.incident_id, n.reason, n.created_at, n.first_viewed_at, n.acknowledged_at, n.ack_note,
            u.full_name AS acknowledged_by_name,
            i.reference, i.accident_type, i.injury_severity, i.status, i.estimated_victims, i.is_simulated, i.submitted_at,
            l.district, l.landmark, l.road_name, l.city_town, l.latitude, l.longitude
       FROM notifications n
       JOIN incidents i ON i.id = n.incident_id
       LEFT JOIN incident_locations l ON l.incident_id = i.id
       LEFT JOIN users u ON u.id = n.acknowledged_by
      WHERE n.contact_id = ? ${cond}
      ORDER BY (n.acknowledged_at IS NULL) DESC, n.created_at DESC
      LIMIT ? OFFSET ?`,
    [req.user.contact_id, pageSize, offset],
  );
  const [{ total }] = await queryRaw(`SELECT COUNT(*) AS total FROM notifications n WHERE n.contact_id = ? ${cond}`, [req.user.contact_id]);
  // Listing the inbox counts as the in-app notification being displayed to the contact.
  await markInAppViewed(req.user.contact_id);
  res.json({ data: rows, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
}

export async function acknowledge(req, res) {
  requireContact(req.user);
  const notificationId = Number.parseInt(req.params.id, 10);
  const { note } = ackSchema.parse(req.body || {});
  const result = await acknowledgeNotification({ notificationId, user: req.user, note, req });
  res.json({ ok: true, ...result });
}

export async function responderSummary(req, res) {
  requireContact(req.user);
  const cid = req.user.contact_id;
  const row = await queryOne(
    `SELECT
       (SELECT COUNT(*) FROM notifications WHERE contact_id = ?) AS notifications_total,
       (SELECT COUNT(*) FROM notifications WHERE contact_id = ? AND acknowledged_at IS NULL) AS pending_ack,
       (SELECT COUNT(*) FROM notifications WHERE contact_id = ? AND acknowledged_at IS NOT NULL) AS acknowledged,
       (SELECT COUNT(*) FROM incident_assignments WHERE contact_id = ? AND status IN ('assigned','accepted')) AS assigned_active,
       (SELECT COUNT(*) FROM notifications n JOIN incidents i ON i.id = n.incident_id
          WHERE n.contact_id = ? AND i.status IN ('in_progress')) AS in_progress,
       (SELECT COUNT(*) FROM notifications n JOIN incidents i ON i.id = n.incident_id
          WHERE n.contact_id = ? AND i.status IN ('resolved','closed')) AS resolved_closed`,
    [cid, cid, cid, cid, cid, cid],
  );
  res.json(Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number(v)])));
}

/** GET /api/files/attachments/:id - photos are only served to users authorised for the incident. */
export async function downloadAttachment(req, res) {
  const att = await queryOne('SELECT * FROM incident_attachments WHERE id = ?', [Number.parseInt(req.params.id, 10) || 0]);
  if (!att) throw notFound('File not found');
  requireContact(req.user);
  await assertIncidentAccess(req.user, att.incident_id);
  const filePath = path.join(INCIDENT_UPLOAD_DIR, path.basename(att.stored_name));
  if (!fs.existsSync(filePath)) throw notFound('File missing from storage');
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.type(att.mime_type);
  res.sendFile(filePath);
}

export async function listActiveContactsBasic(_req, res) {
  const rows = await query('SELECT id, organisation, contact_type, district, coverage_scope FROM response_contacts WHERE is_active = 1 ORDER BY organisation');
  res.json({ data: rows });
}
