import bcrypt from 'bcryptjs';
import { query, queryOne } from '../config/database.js';
import { AUTH_COOKIE, cookieOptions, signToken } from '../middleware/auth.js';
import { audit } from '../services/auditService.js';
import { changePasswordSchema, loginSchema } from '../validators/index.js';
import { badRequest, unauthorized } from '../utils/http.js';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
// Used to equalise timing when the email does not exist.
const DUMMY_HASH = bcrypt.hashSync('raers-dummy-password', 10);

export const publicUser = (u) => ({
  id: u.id,
  fullName: u.full_name,
  email: u.email,
  phone: u.phone,
  role: u.role,
  contactId: u.contact_id,
  contactOrganisation: u.contact_organisation ?? null,
  contactActive: u.contact_id ? !!u.contact_active : null,
  lastLoginAt: u.last_login_at,
});

export async function login(req, res) {
  const { email, password } = loginSchema.parse(req.body);
  const user = await queryOne(
    `SELECT u.*, r.name AS role, c.organisation AS contact_organisation, c.is_active AS contact_active
       FROM users u JOIN roles r ON r.id = u.role_id LEFT JOIN response_contacts c ON c.id = u.contact_id
      WHERE u.email = ?`,
    [email],
  );
  const generic = 'Invalid email or password.';
  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH);
    await audit({ req, action: 'auth.login_failed', details: { email, reason: 'unknown_email' } });
    throw unauthorized(generic);
  }
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    throw unauthorized(`Account temporarily locked after repeated failed attempts. Try again after ${LOCK_MINUTES} minutes.`);
  }
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    const failed = user.failed_logins + 1;
    await query(
      `UPDATE users SET failed_logins = ?, locked_until = ${failed >= MAX_FAILED ? `DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${LOCK_MINUTES} MINUTE)` : 'NULL'} WHERE id = ?`,
      [failed >= MAX_FAILED ? 0 : failed, user.id],
    );
    await audit({ req, user, action: 'auth.login_failed', entityType: 'user', entityId: user.id, details: { reason: 'bad_password' } });
    throw unauthorized(generic);
  }
  if (!user.is_active) {
    await audit({ req, user, action: 'auth.login_blocked', entityType: 'user', entityId: user.id, details: { reason: 'inactive' } });
    throw unauthorized('This account is deactivated. Contact the RAERS administrator.');
  }
  await query('UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = UTC_TIMESTAMP() WHERE id = ?', [user.id]);
  const token = signToken(user);
  res.cookie(AUTH_COOKIE, token, cookieOptions());
  await audit({ req, user, action: 'auth.login', entityType: 'user', entityId: user.id });
  res.json({ user: publicUser(user) });
}

export async function logout(req, res) {
  res.clearCookie(AUTH_COOKIE, { ...cookieOptions(), maxAge: undefined });
  if (req.user) await audit({ req, action: 'auth.logout', entityType: 'user', entityId: req.user.id });
  res.json({ ok: true });
}

export async function me(req, res) {
  res.json({ user: publicUser(req.user) });
}

export async function changePassword(req, res) {
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
  const row = await queryOne('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!(await bcrypt.compare(currentPassword, row.password_hash))) throw badRequest('Current password is incorrect.');
  const hash = await bcrypt.hash(newPassword, 12);
  // Bumping token_version revokes other sessions; issue a fresh cookie for this one.
  await query('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [hash, req.user.id]);
  const fresh = await queryOne('SELECT u.*, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?', [req.user.id]);
  res.cookie(AUTH_COOKIE, signToken(fresh), cookieOptions());
  await audit({ req, action: 'auth.password_change', entityType: 'user', entityId: req.user.id });
  res.json({ ok: true });
}
