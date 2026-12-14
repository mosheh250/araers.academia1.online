import { query } from '../config/database.js';
import { clientIp } from '../utils/http.js';

/**
 * Record an audit log entry. Never throws - auditing failures are logged but
 * must not break the user's request.
 */
export async function audit({ req, user, action, entityType = null, entityId = null, details = null, conn }) {
  const actor = user || req?.user || null;
  const actorLabel = actor ? `${actor.full_name} <${actor.email}>` : 'Public / anonymous';
  try {
    await query(
      `INSERT INTO audit_logs (user_id, actor_label, action, entity_type, entity_id, details, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        actor?.id ?? null,
        actorLabel.slice(0, 160),
        action,
        entityType,
        entityId === null ? null : String(entityId),
        details ? JSON.stringify(details).slice(0, 60000) : null,
        req ? clientIp(req) : null,
        req ? String(req.get?.('user-agent') || '').slice(0, 255) : null,
      ],
      conn,
    );
  } catch (err) {
    console.error('[audit] failed to write audit log:', err.message);
  }
}
