import { query, queryOne } from '../config/database.js';
import { statusMeta, labelFor, ACCIDENT_TYPES } from '../../shared/constants.js';
import { createIncident } from '../services/incidentService.js';
import { audit } from '../services/auditService.js';
import { getPublicSettings, getSetting } from '../services/settingsService.js';
import { removeFiles, verifyUploadedImages } from '../middleware/upload.js';
import { feedbackSchema, incidentCreateSchema, locationSchema, trackSchema } from '../validators/index.js';
import { badRequest, forbidden, notFound } from '../utils/http.js';
import { sha256 } from '../utils/format.js';
import { emitIncidentUpdated } from '../services/socket.js';
import { addHistory } from '../services/incidentService.js';
import { withTransaction } from '../config/database.js';

export async function getPublicConfig(_req, res) {
  res.json({ settings: await getPublicSettings() });
}

/** POST /api/incidents - public accident report (JSON or multipart with photos). */
export async function submitIncident(req, res) {
  const files = req.files || [];
  try {
    let body = req.body;
    if (typeof body?.data === 'string') {
      try {
        body = JSON.parse(body.data);
      } catch {
        throw badRequest('Malformed report data');
      }
    }
    const data = incidentCreateSchema.parse(body);
    const photos = await verifyUploadedImages(files);
    const result = await createIncident(data, photos, req);
    res.status(201).json({
      reference: result.reference,
      incidentId: result.incidentId,
      updateToken: result.updateToken,
      isSimulated: result.isSimulated,
      notificationsCreated: result.notificationIds.length,
      submittedAt: new Date().toISOString(),
      message: 'Your report has been recorded. Keep your reference number to track its status.',
    });
  } catch (err) {
    await removeFiles(files);
    throw err;
  }
}

/** POST /api/incidents/:reference/location - reporter adds/refines location within a time window. */
export async function updateIncidentLocation(req, res) {
  const token = req.get('x-report-token') || req.body?.updateToken;
  if (!token) throw forbidden('Missing report token.');
  const loc = locationSchema.parse(req.body.location ?? req.body);
  const incident = await queryOne(
    'SELECT id, reference, status, update_token_hash, update_token_expires FROM incidents WHERE reference = ?',
    [String(req.params.reference).toUpperCase()],
  );
  if (!incident || !incident.update_token_hash || incident.update_token_hash !== sha256(token)) throw forbidden('Invalid report token.');
  if (new Date(incident.update_token_expires) < new Date()) throw forbidden('The time window for updating this report has passed. Contact the pilot team if the location is wrong.');

  await withTransaction(async (conn) => {
    await query(
      `UPDATE incident_locations SET source = ?, latitude = ?, longitude = ?, accuracy_m = ?, district = COALESCE(?, district),
              city_town = COALESCE(?, city_town), road_name = COALESCE(?, road_name), landmark = COALESCE(?, landmark),
              directions = COALESCE(?, directions), confirmed_by_reporter = ?, captured_at = UTC_TIMESTAMP()
        WHERE incident_id = ?`,
      [loc.source, loc.latitude ?? null, loc.longitude ?? null, loc.accuracy ?? null, loc.district ?? null, loc.cityTown ?? null,
        loc.roadName ?? null, loc.landmark ?? null, loc.directions ?? null, loc.confirmed ? 1 : 0, incident.id],
      conn,
    );
    await addHistory(conn, {
      incidentId: incident.id, from: incident.status, to: incident.status, actorLabel: 'Reporter',
      comment: `Reporter updated the accident location (source: ${loc.source}).`,
    });
  });
  await audit({ req, action: 'incident.location_update', entityType: 'incident', entityId: incident.id });
  const contacts = await query('SELECT contact_id FROM notifications WHERE incident_id = ?', [incident.id]);
  emitIncidentUpdated(incident.id, contacts.map((c) => c.contact_id));
  res.json({ ok: true });
}

/**
 * GET /api/incidents/track/:reference?phone4=1234
 * Limited public view: status, timeline labels and general area only. No personal data,
 * no precise coordinates, no comments or responder identities.
 */
export async function trackIncident(req, res) {
  if (!(await getSetting('public_tracking_enabled', true))) throw forbidden('Public tracking is currently disabled.');
  const { reference, phoneLast4 } = trackSchema.parse({ reference: req.params.reference, phoneLast4: req.query.phone4 });
  const incident = await queryOne(
    `SELECT i.id, i.reference, i.status, i.accident_type, i.submitted_at, i.updated_at, i.is_simulated, i.reporter_phone_last4, l.district
       FROM incidents i LEFT JOIN incident_locations l ON l.incident_id = i.id WHERE i.reference = ?`,
    [reference],
  );
  await audit({ req, action: 'incident.track', entityType: 'incident', entityId: incident?.id ?? reference, details: { found: !!incident } });
  // Same response for "no such reference" and "wrong digits" to prevent enumeration.
  if (!incident || incident.reporter_phone_last4 !== phoneLast4) throw notFound('No incident matches that reference and phone number.');

  const [history, notif] = await Promise.all([
    query(
      `SELECT to_status, MIN(created_at) AS at FROM incident_status_history
        WHERE incident_id = ? AND (from_status IS NULL OR from_status <> to_status)
        GROUP BY to_status ORDER BY at`,
      [incident.id],
    ),
    queryOne(
      'SELECT COUNT(*) AS notified, SUM(acknowledged_at IS NOT NULL) AS acknowledged FROM notifications WHERE incident_id = ?',
      [incident.id],
    ),
  ]);
  const meta = statusMeta(incident.status);
  res.json({
    reference: incident.reference,
    status: incident.status,
    statusLabel: meta.label,
    statusDescription: meta.description,
    accidentType: labelFor(ACCIDENT_TYPES, incident.accident_type),
    area: incident.district || 'Not specified',
    submittedAt: incident.submitted_at,
    lastUpdatedAt: incident.updated_at,
    isSimulated: !!incident.is_simulated,
    contactsNotified: Number(notif.notified || 0),
    contactsAcknowledged: Number(notif.acknowledged || 0),
    timeline: history.map((h) => ({ status: h.to_status, label: statusMeta(h.to_status).label, at: h.at })),
  });
}

export async function submitFeedback(req, res) {
  const data = feedbackSchema.parse(req.body);
  let incidentId = null;
  if (data.reference) incidentId = (await queryOne('SELECT id FROM incidents WHERE reference = ?', [data.reference]))?.id ?? null;
  const source = req.user ? req.user.role : 'reporter';
  await query(
    'INSERT INTO user_feedback (source, incident_id, user_id, ease_rating, clarity_rating, comment) VALUES (?, ?, ?, ?, ?, ?)',
    [source, incidentId, req.user?.id ?? null, data.easeRating, data.clarityRating ?? null, data.comment ?? null],
  );
  res.status(201).json({ ok: true });
}
