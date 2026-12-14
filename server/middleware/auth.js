import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { queryOne } from '../config/database.js';
import { forbidden, unauthorized } from '../utils/http.js';

export const AUTH_COOKIE = 'raers_session';

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role, tv: user.token_version }, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
    issuer: 'raers',
  });
}

export function cookieOptions() {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: 1000 * 60 * 60 * 8,
  };
}

function extractToken(req) {
  const cookieToken = req.cookies?.[AUTH_COOKIE];
  if (cookieToken) return cookieToken;
  const header = req.get('authorization') || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  return null;
}

export async function loadUserFromToken(token) {
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, config.jwt.secret, { issuer: 'raers' });
  } catch {
    return null;
  }
  const user = await queryOne(
    `SELECT u.id, u.full_name, u.email, u.phone, u.is_active, u.token_version, u.contact_id, u.last_login_at,
            r.name AS role, c.organisation AS contact_organisation, c.is_active AS contact_active
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN response_contacts c ON c.id = u.contact_id
      WHERE u.id = ?`,
    [payload.sub],
  );
  // Deactivated accounts and revoked sessions (token_version bump) are rejected immediately.
  if (!user || !user.is_active || user.token_version !== payload.tv) return null;
  return user;
}

export async function authenticate(req, _res, next) {
  try {
    const user = await loadUserFromToken(extractToken(req));
    if (!user) return next(unauthorized());
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/** Attach req.user when a valid session exists, but never reject. */
export async function optionalAuth(req, _res, next) {
  try {
    req.user = (await loadUserFromToken(extractToken(req))) || undefined;
  } catch {
    req.user = undefined;
  }
  next();
}

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (!roles.includes(req.user.role)) return next(forbidden());
  next();
};
