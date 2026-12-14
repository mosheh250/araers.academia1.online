import { query, queryOne, queryRaw } from '../config/database.js';
import { config } from '../config/env.js';
import { labelFor, ACCIDENT_TYPES, INJURY_SEVERITIES } from '../../shared/constants.js';
import { getSetting } from './settingsService.js';
import { sendEmail } from './emailService.js';
import { sendSms } from './smsService.js';
import { emitToAdmins, emitToContact } from './socket.js';

/**
 * Identify the designated contacts for an incident:
 *  1. Active contacts with nationwide coverage ('all').
 *  2. Active contacts whose coverage list (or home district) includes the incident district.
 *  3. Fallback (setting): if nobody matched, every active contact.
 */
export async function findContactsForDistrict(district, conn) {
  const d = (district || '').trim();
  const matched = await query(
    `SELECT DISTINCT c.* FROM response_contacts c
       LEFT JOIN contact_districts cd ON cd.contact_id = c.id
      WHERE c.is_active = 1
        AND (c.coverage_scope = 'all'
             OR (? <> '' AND (LOWER(cd.district) = LOWER(?) OR LOWER(c.district) = LOWER(?))))
      ORDER BY c.id`,
    [d, d, d],
    conn,
  );
  if (matched.length) return { contacts: matched, routing: 'matched' };
  if (await getSetting('fallback_notify_all', true)) {
    const all = await query('SELECT * FROM response_contacts WHERE is_active = 1 ORDER BY id', [], conn);
    return { contacts: all, routing: all.length ? 'fallback_all' : 'none' };
  }
  return { contacts: [], routing: 'none' };
}

/** Create notification + pending attempt rows (inside the caller's transaction). */
export async function createNotifications(incidentId, contacts, reason, conn) {
  const created = [];
  for (const c of contacts) {
    const res = await query(
      'INSERT IGNORE INTO notifications (incident_id, contact_id, reason) VALUES (?, ?, ?)',
      [incidentId, c.id, reason],
      conn,
    );
    if (!res.affectedRows) continue; // already notified
    const notificationId = res.insertId;
    const channels = [];
    if (c.notify_in_app) channels.push(['in_app', 'dashboard']);
    if (c.notify_email) channels.push(['email', c.email || null]);
    if (c.notify_sms) channels.push(['sms', c.phone || null]);
    for (const [channel, recipient] of channels) {
      await query(
        'INSERT INTO notification_attempts (notification_id, channel, recipient, status) VALUES (?, ?, ?, ?)',
        [notificationId, channel, recipient, 'pending'],
        conn,
      );
    }
    created.push({ notificationId, contactId: c.id });
  }
  return created;
}

function buildMessages(incident, location) {
  const type = labelFor(ACCIDENT_TYPES, incident.accident_type);
  const sev = labelFor(INJURY_SEVERITIES, incident.injury_severity);
  const where = [location?.landmark, location?.road_name, location?.city_town, location?.district].filter(Boolean).join(', ') || 'see dashboard';
  const coords = location?.latitude != null ? `${Number(location.latitude).toFixed(5)},${Number(location.longitude).toFixed(5)}` : null;
  const link = `${config.appBaseUrl.replace(/\/$/, '')}/responder/incidents/${incident.id}`;
  const sim = incident.is_simulated ? '[SIMULATED] ' : '';
  const subject = `${sim}RAERS ${incident.reference}: ${type} - ${where}`;
  const text = [
    `${sim}New road accident report on RAERS`,
    '',
    `Reference: ${incident.reference}`,
    `Type: ${type}`,
    `Injury severity (reported): ${sev}`,
    `Estimated victims: ${incident.estimated_victims ?? 'not stated'}`,
    `Location: ${where}`,
    coords ? `Coordinates: ${coords} (https://www.openstreetmap.org/?mlat=${location.latitude}&mlon=${location.longitude}#map=17/${location.latitude}/${location.longitude})` : null,
    '',
    `Please sign in to acknowledge: ${link}`,
    '',
    'This notification is not proof that emergency assistance has been dispatched.',
  ].filter((l) => l !== null).join('\n');
  const sms = `${sim}RAERS ${incident.reference}: ${type}, ${sev}. ${where}${coords ? ` (${coords})` : ''}. Sign in to acknowledge.`;
  return { subject, text, sms };
}

async function recordAttemptResult(attemptId, result, providerFallback) {
  await query(
    `UPDATE notification_attempts
        SET status = ?, provider = ?, provider_message_id = ?, error_message = ?, attempted_at = UTC_TIMESTAMP(3)
      WHERE id = ?`,
    [result.status, result.provider || providerFallback || null, result.providerMessageId || null, result.error || null, attemptId],
  );
}

/** Attempt every pending/failed channel for the given notification ids. Updates attempt rows with real outcomes. */
export async function dispatchNotifications(notificationIds, { attemptIds = null } = {}) {
  if (!notificationIds.length) return [];
  const rows = await queryRaw(
    `SELECT a.id AS attempt_id, a.channel, a.recipient, n.id AS notification_id, n.contact_id, n.incident_id
       FROM notification_attempts a JOIN notifications n ON n.id = a.notification_id
      WHERE a.notification_id IN (?) AND a.status IN ('pending','failed','skipped') ${attemptIds ? 'AND a.id IN (?)' : ''}`,
    attemptIds ? [notificationIds, attemptIds] : [notificationIds],
  );
  const cache = new Map();
  const outcomes = [];
  for (const row of rows) {
    if (!cache.has(row.incident_id)) {
      const incident = await queryOne('SELECT * FROM incidents WHERE id = ?', [row.incident_id]);
      const location = await queryOne('SELECT * FROM incident_locations WHERE incident_id = ?', [row.incident_id]);
      cache.set(row.incident_id, { incident, msgs: buildMessages(incident, location) });
    }
    const { incident, msgs } = cache.get(row.incident_id);
    let result;
    if (row.channel === 'in_app') {
      // Stored in the contact's dashboard inbox and pushed to connected sessions.
      // It becomes "delivered" only when a user of that contact actually views it.
      emitToContact(row.contact_id, 'notification:new', { notificationId: row.notification_id, incidentId: incident.id, reference: incident.reference });
      result = { status: 'sent', provider: 'raers' };
    } else if (row.channel === 'email') {
      result = await sendEmail({ to: row.recipient, subject: msgs.subject, text: msgs.text });
      result.provider = 'smtp';
    } else {
      result = await sendSms({ to: row.recipient, message: msgs.sms });
    }
    await recordAttemptResult(row.attempt_id, result);
    outcomes.push({ ...row, ...result });
  }
  emitToAdmins('notifications:updated', { notificationIds });
  return outcomes;
}

/** Mark in-app notifications as delivered (viewed) for a contact. */
export async function markInAppViewed(contactId, incidentId = null) {
  const params = [contactId];
  let extra = '';
  if (incidentId) {
    extra = ' AND n.incident_id = ?';
    params.push(incidentId);
  }
  await query(
    `UPDATE notification_attempts a JOIN notifications n ON n.id = a.notification_id
        SET a.status = 'delivered', a.delivered_at = UTC_TIMESTAMP(3)
      WHERE n.contact_id = ? AND a.channel = 'in_app' AND a.status = 'sent'${extra}`,
    params,
  );
  await query(
    `UPDATE notifications n SET n.first_viewed_at = UTC_TIMESTAMP(3)
      WHERE n.contact_id = ? AND n.first_viewed_at IS NULL${extra}`,
    params,
  );
}

/** Apply an SMS delivery report (Africa's Talking callback). */
export async function applySmsDeliveryReport({ id, status, failureReason }) {
  if (!id) return 0;
  const delivered = status === 'Success';
  const failed = ['Failed', 'Rejected', 'AbsentSubscriber', 'Expired'].includes(status);
  if (!delivered && !failed) return 0; // intermediate states (Sent, Submitted, Buffered) leave the record as 'sent'
  const res = await query(
    `UPDATE notification_attempts
        SET status = ?, delivered_at = ${delivered ? 'UTC_TIMESTAMP(3)' : 'delivered_at'}, error_message = ?
      WHERE channel = 'sms' AND provider_message_id = ?`,
    [delivered ? 'delivered' : 'failed', delivered ? null : `Delivery report: ${status}${failureReason ? ` (${failureReason})` : ''}`, id],
  );
  return res.affectedRows;
}

/** Summarise attempt outcomes for history comments. */
export function summariseOutcomes(outcomes) {
  const counts = {};
  for (const o of outcomes) {
    const k = `${o.channel}:${o.status}`;
    counts[k] = (counts[k] || 0) + 1;
  }
  return Object.entries(counts).map(([k, v]) => `${k.replace(':', ' ')} x${v}`).join(', ');
}
