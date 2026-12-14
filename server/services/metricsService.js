import { query, queryOne } from '../config/database.js';

/** Start of "today" in Uganda (UTC+3), expressed in UTC. */
export function ugandaTodayStartUtc() {
  const local = new Date(Date.now() + 3 * 3600 * 1000);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 3 * 3600 * 1000;
  return new Date(start);
}

/** Build a date-range / simulated filter on incidents alias `i`. */
export function rangeFilter({ from, to, simulated } = {}) {
  const where = [];
  const params = [];
  if (from) { where.push('i.submitted_at >= ?'); params.push(`${from} 00:00:00`); }
  if (to) { where.push('i.submitted_at <= ?'); params.push(`${to} 23:59:59`); }
  if (simulated === 'true' || simulated === 'false') { where.push('i.is_simulated = ?'); params.push(simulated === 'true' ? 1 : 0); }
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', and: where.length ? `AND ${where.join(' AND ')}` : '', params };
}

const num = (v) => (v === null || v === undefined ? 0 : Number(v));
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

export async function dashboardStats() {
  const todayStart = ugandaTodayStartUtc();
  const row = await queryOne(
    `SELECT
      (SELECT COUNT(*) FROM incidents) AS total_incidents,
      (SELECT COUNT(*) FROM incidents WHERE submitted_at >= ?) AS today,
      (SELECT COUNT(*) FROM incidents WHERE status = 'under_review') AS under_review,
      (SELECT COUNT(*) FROM incidents WHERE status = 'submitted') AS awaiting_action,
      (SELECT COUNT(*) FROM incidents WHERE status IN ('acknowledged','assigned','in_progress')) AS active,
      (SELECT COUNT(*) FROM incidents WHERE status = 'resolved') AS resolved,
      (SELECT COUNT(*) FROM incidents WHERE status = 'closed') AS closed,
      (SELECT COUNT(*) FROM incidents i WHERE NOT EXISTS (SELECT 1 FROM notifications n WHERE n.incident_id = i.id)) AS unrouted,
      (SELECT COUNT(*) FROM notifications) AS notifications_created,
      (SELECT COUNT(DISTINCT notification_id) FROM notification_attempts WHERE status IN ('sent','delivered')) AS notifications_sent,
      (SELECT COUNT(DISTINCT notification_id) FROM notification_attempts WHERE status = 'delivered') AS notifications_delivered,
      (SELECT COUNT(*) FROM notifications WHERE acknowledged_at IS NOT NULL) AS notifications_acknowledged,
      (SELECT COUNT(*) FROM notification_attempts WHERE status = 'failed') AS attempts_failed,
      (SELECT COUNT(*) FROM response_contacts WHERE is_active = 1) AS active_contacts,
      (SELECT COUNT(*) FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'responder' AND u.is_active = 1) AS active_responder_users`,
    [todayStart],
  );
  const stats = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, num(v)]));

  const [byStatus, byType, byDay, recent] = await Promise.all([
    query('SELECT status, COUNT(*) AS count FROM incidents GROUP BY status'),
    query('SELECT accident_type, COUNT(*) AS count FROM incidents GROUP BY accident_type ORDER BY count DESC'),
    query(
      `SELECT DATE(DATE_ADD(submitted_at, INTERVAL 3 HOUR)) AS day, COUNT(*) AS count
         FROM incidents WHERE submitted_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 14 DAY)
        GROUP BY day ORDER BY day`,
    ),
    query(
      `SELECT i.id, i.reference, i.status, i.accident_type, i.injury_severity, i.submitted_at, i.is_simulated, l.district, l.landmark
         FROM incidents i LEFT JOIN incident_locations l ON l.incident_id = i.id ORDER BY i.submitted_at DESC LIMIT 8`,
    ),
  ]);
  return {
    stats,
    byStatus: byStatus.map((r) => ({ status: r.status, count: num(r.count) })),
    byType: byType.map((r) => ({ type: r.accident_type, count: num(r.count) })),
    byDay: fillDays(byDay, 14),
    recent,
  };
}

function fillDays(rows, days) {
  const map = new Map(rows.map((r) => [toDay(r.day), num(r.count)]));
  const out = [];
  const local = new Date(Date.now() + 3 * 3600 * 1000);
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - i));
    const key = d.toISOString().slice(0, 10);
    out.push({ day: key, count: map.get(key) || 0 });
  }
  return out;
}
const toDay = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

/** Aggregated report for a date range. */
export async function buildReport(filters) {
  const f = rangeFilter(filters);
  const [byStatus, byType, bySeverity, byDistrict, bySource, byDay, channels] = await Promise.all([
    query(`SELECT i.status AS k, COUNT(*) AS count FROM incidents i ${f.where} GROUP BY i.status`, f.params),
    query(`SELECT i.accident_type AS k, COUNT(*) AS count FROM incidents i ${f.where} GROUP BY i.accident_type ORDER BY count DESC`, f.params),
    query(`SELECT i.injury_severity AS k, COUNT(*) AS count FROM incidents i ${f.where} GROUP BY i.injury_severity ORDER BY count DESC`, f.params),
    query(
      `SELECT COALESCE(NULLIF(l.district,''),'Not specified') AS k, COUNT(*) AS count
         FROM incidents i LEFT JOIN incident_locations l ON l.incident_id = i.id ${f.where}
        GROUP BY k ORDER BY count DESC LIMIT 15`,
      f.params,
    ),
    query(`SELECT l.source AS k, COUNT(*) AS count FROM incidents i JOIN incident_locations l ON l.incident_id = i.id ${f.where} GROUP BY l.source`, f.params),
    query(
      `SELECT DATE(DATE_ADD(i.submitted_at, INTERVAL 3 HOUR)) AS k, COUNT(*) AS count FROM incidents i ${f.where} GROUP BY k ORDER BY k`,
      f.params,
    ),
    query(
      `SELECT a.channel, a.status, COUNT(*) AS count
         FROM notification_attempts a JOIN notifications n ON n.id = a.notification_id JOIN incidents i ON i.id = n.incident_id
        ${f.where} GROUP BY a.channel, a.status ORDER BY a.channel, a.status`,
      f.params,
    ),
  ]);
  const mapRows = (rows) => rows.map((r) => ({ key: r.k instanceof Date ? toDay(r.k) : r.k, count: num(r.count) }));
  return {
    filters,
    generatedAt: new Date().toISOString(),
    total: mapRows(byStatus).reduce((s, r) => s + r.count, 0),
    byStatus: mapRows(byStatus),
    byType: mapRows(byType),
    bySeverity: mapRows(bySeverity),
    byDistrict: mapRows(byDistrict),
    byLocationSource: mapRows(bySource),
    byDay: mapRows(byDay),
    channels: channels.map((r) => ({ channel: r.channel, status: r.status, count: num(r.count) })),
    evaluation: await evaluationMetrics(filters),
  };
}

const median = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round1 = (v) => (v === null ? null : Math.round(v * 10) / 10);

/**
 * Objective 5 evaluation metrics, computed only from recorded data.
 * Returns nulls (not zeros) where there is no data so nothing is fabricated.
 */
export async function evaluationMetrics(filters = {}) {
  const f = rangeFilter(filters);
  const incidents = await query(
    `SELECT i.id, i.submitted_at, i.accident_time, i.vehicles_involved, i.estimated_victims, i.injury_severity, i.description,
            l.latitude, l.district, l.road_name, l.landmark, l.city_town, l.source, l.confirmed_by_reporter
       FROM incidents i LEFT JOIN incident_locations l ON l.incident_id = i.id ${f.where}`,
    f.params,
  );
  const n = incidents.length;

  // Report completeness: share of 8 key fields provided per report.
  const fields = (r) => [
    r.accident_time, r.vehicles_involved !== null ? 1 : null, r.estimated_victims !== null ? 1 : null,
    r.injury_severity && r.injury_severity !== 'unknown' ? 1 : null, r.description, r.latitude !== null ? 1 : null,
    r.district, r.road_name || r.landmark,
  ];
  const completeness = incidents.map((r) => fields(r).filter((v) => v !== null && v !== undefined && v !== '').length / 8);

  const withCoords = incidents.filter((r) => r.latitude !== null).length;
  const withDistrictAndDescriptor = incidents.filter((r) => r.district && (r.road_name || r.landmark)).length;
  const clearLocation = incidents.filter((r) => r.latitude !== null || (r.district && (r.road_name || r.landmark))).length;
  const confirmed = incidents.filter((r) => r.confirmed_by_reporter).length;
  const gps = incidents.filter((r) => r.source === 'gps').length;

  const notif = await queryOne(
    `SELECT COUNT(*) AS created,
            SUM(EXISTS (SELECT 1 FROM notification_attempts a WHERE a.notification_id = n.id AND a.status IN ('sent','delivered'))) AS accepted,
            SUM(EXISTS (SELECT 1 FROM notification_attempts a WHERE a.notification_id = n.id AND a.status = 'delivered')) AS delivered,
            SUM(n.acknowledged_at IS NOT NULL) AS acknowledged
       FROM notifications n JOIN incidents i ON i.id = n.incident_id ${f.where}`,
    f.params,
  );
  const ackTimes = await query(
    `SELECT TIMESTAMPDIFF(SECOND, i.submitted_at, MIN(n.acknowledged_at)) AS secs
       FROM incidents i JOIN notifications n ON n.incident_id = i.id
      WHERE n.acknowledged_at IS NOT NULL ${f.and}
      GROUP BY i.id`,
    f.params,
  );
  const ackMinutes = ackTimes.map((r) => num(r.secs) / 60);

  const tracked = await queryOne(
    `SELECT COUNT(*) AS lookups, COUNT(DISTINCT a.entity_id) AS incidents_tracked
       FROM audit_logs a JOIN incidents i ON CAST(i.id AS CHAR) = a.entity_id
      WHERE a.action = 'incident.track' AND a.details LIKE '%"found":true%' ${f.and}`,
    f.params,
  );

  const tasks = await query(
    `SELECT t.id, t.code, t.title, t.target_role, t.objective,
            COUNT(r.id) AS attempts, SUM(r.completed) AS completed, AVG(r.duration_seconds) AS avg_duration,
            AVG(r.error_count) AS avg_errors, AVG(r.ease_rating) AS avg_ease, SUM(r.assistance_needed) AS assisted
       FROM evaluation_tasks t LEFT JOIN evaluation_results r ON r.task_id = t.id
      WHERE t.is_active = 1
      GROUP BY t.id ORDER BY t.code`,
  );
  const feedback = await queryOne(
    'SELECT COUNT(*) AS count, AVG(ease_rating) AS ease, AVG(clarity_rating) AS clarity FROM user_feedback',
  );
  const totalTaskAttempts = tasks.reduce((s, t) => s + num(t.attempts), 0);
  const totalTaskCompleted = tasks.reduce((s, t) => s + num(t.completed), 0);

  return {
    sampleSize: n,
    reportCompleteness: { averagePct: n ? round1((completeness.reduce((a, b) => a + b, 0) / n) * 100) : null, fieldsMeasured: 8 },
    locationClarity: {
      clearPct: pct(clearLocation, n),
      withCoordinatesPct: pct(withCoords, n),
      districtPlusRoadOrLandmarkPct: pct(withDistrictAndDescriptor, n),
      confirmedByReporterPct: pct(confirmed, n),
      gpsSourcePct: pct(gps, n),
    },
    notifications: {
      created: num(notif.created),
      acceptedByChannel: num(notif.accepted),
      confirmedDelivered: num(notif.delivered),
      acknowledged: num(notif.acknowledged),
      acceptanceRatePct: pct(num(notif.accepted), num(notif.created)),
      deliveryRatePct: pct(num(notif.delivered), num(notif.created)),
      acknowledgementRatePct: pct(num(notif.acknowledged), num(notif.created)),
    },
    timeToFirstAck: {
      incidentsAcknowledged: ackMinutes.length,
      averageMinutes: ackMinutes.length ? round1(ackMinutes.reduce((a, b) => a + b, 0) / ackMinutes.length) : null,
      medianMinutes: round1(median(ackMinutes)),
      fastestMinutes: ackMinutes.length ? round1(Math.min(...ackMinutes)) : null,
      slowestMinutes: ackMinutes.length ? round1(Math.max(...ackMinutes)) : null,
    },
    statusVisibility: {
      trackingLookups: num(tracked.lookups),
      incidentsTracked: num(tracked.incidents_tracked),
      incidentsTrackedPct: pct(num(tracked.incidents_tracked), n),
    },
    taskCompletion: {
      attempts: totalTaskAttempts,
      completionRatePct: pct(totalTaskCompleted, totalTaskAttempts),
      tasks: tasks.map((t) => ({
        id: t.id, code: t.code, title: t.title, role: t.target_role, objective: t.objective,
        attempts: num(t.attempts), completed: num(t.completed),
        completionRatePct: pct(num(t.completed), num(t.attempts)),
        avgDurationSeconds: t.avg_duration === null ? null : Math.round(Number(t.avg_duration)),
        avgErrors: t.avg_errors === null ? null : round1(Number(t.avg_errors)),
        avgEase: t.avg_ease === null ? null : round1(Number(t.avg_ease)),
        assisted: num(t.assisted),
      })),
    },
    feedback: {
      responses: num(feedback.count),
      averageEase: feedback.ease === null ? null : round1(Number(feedback.ease)),
      averageClarity: feedback.clarity === null ? null : round1(Number(feedback.clarity)),
    },
  };
}
