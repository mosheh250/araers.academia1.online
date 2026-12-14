import { Server } from 'socket.io';
import { config } from '../config/env.js';
import { AUTH_COOKIE, loadUserFromToken } from '../middleware/auth.js';

let io = null;

function parseCookies(header = '') {
  return Object.fromEntries(
    header.split(';').map((p) => p.trim()).filter(Boolean).map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i), decodeURIComponent(p.slice(i + 1))];
    }),
  );
}

export function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: config.clientUrls, credentials: true },
    serveClient: false,
  });

  // Only authenticated staff can open a socket; each joins rooms for their role/contact.
  io.use(async (socket, next) => {
    try {
      const token = parseCookies(socket.handshake.headers.cookie)[AUTH_COOKIE] || socket.handshake.auth?.token;
      const user = await loadUserFromToken(token);
      if (!user) return next(new Error('unauthorized'));
      socket.data.user = user;
      next();
    } catch (err) {
      next(err);
    }
  });

  io.on('connection', (socket) => {
    const { user } = socket.data;
    if (user.role === 'admin') socket.join('admins');
    if (user.contact_id) socket.join(`contact:${user.contact_id}`);
    socket.join(`user:${user.id}`);
  });

  return io;
}

export function emitToAdmins(event, payload) {
  io?.to('admins').emit(event, payload);
}

export function emitToContact(contactId, event, payload) {
  io?.to(`contact:${contactId}`).emit(event, payload);
}

/** Notify admins and every contact linked to an incident that it changed. */
export function emitIncidentUpdated(incidentId, contactIds = [], extra = {}) {
  const payload = { incidentId, ...extra };
  emitToAdmins('incident:updated', payload);
  for (const cid of new Set(contactIds)) emitToContact(cid, 'incident:updated', payload);
}

/** Disconnect sockets for a user (e.g. when deactivated). */
export function disconnectUser(userId) {
  io?.in(`user:${userId}`).disconnectSockets(true);
}
