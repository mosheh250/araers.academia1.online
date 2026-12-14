import { Router } from 'express';
import { ROLES } from '../../shared/constants.js';
import { config } from '../config/env.js';
import { pingDatabase } from '../config/database.js';
import { asyncHandler as h, forbidden } from '../utils/http.js';
import { authenticate, optionalAuth, requireRole } from '../middleware/auth.js';
import { feedbackLimiter, loginLimiter, reportLimiter, trackLimiter } from '../middleware/rateLimiters.js';
import { incidentUpload } from '../middleware/upload.js';
import * as auth from '../controllers/authController.js';
import * as pub from '../controllers/publicController.js';
import * as staff from '../controllers/staffController.js';
import * as admin from '../controllers/adminController.js';
import { applySmsDeliveryReport } from '../services/notificationService.js';
import { isEmailConfigured } from '../services/emailService.js';
import { isSmsConfigured } from '../services/smsService.js';

const router = Router();

// ------------------------------------------------------------ health
router.get('/health', h(async (_req, res) => {
  let database = 'ok';
  try {
    await pingDatabase();
  } catch (err) {
    database = config.isProd ? 'unavailable' : `unavailable: ${err.message}`;
  }
  res.status(database === 'ok' ? 200 : 503).json({
    status: database === 'ok' ? 'ok' : 'degraded',
    database,
    channels: { inApp: true, email: isEmailConfigured(), sms: isSmsConfigured() },
    time: new Date().toISOString(),
  });
}));

// ------------------------------------------------------------ public
router.get('/public/config', h(pub.getPublicConfig));
router.post('/incidents', reportLimiter, incidentUpload.array('photos', 3), h(pub.submitIncident));
router.get('/incidents/track/:reference', trackLimiter, h(pub.trackIncident));
router.post('/incidents/:reference/location', trackLimiter, h(pub.updateIncidentLocation));
router.post('/feedback', feedbackLimiter, optionalAuth, h(pub.submitFeedback));

// SMS delivery reports (Africa's Talking). Protected by a shared token in the callback URL.
router.post('/webhooks/sms/africastalking', h(async (req, res) => {
  if (!config.sms.callbackToken || req.query.token !== config.sms.callbackToken) throw forbidden('Invalid callback token');
  const updated = await applySmsDeliveryReport(req.body || {});
  res.json({ ok: true, updated });
}));

// ------------------------------------------------------------ auth
router.post('/auth/login', loginLimiter, h(auth.login));
router.post('/auth/logout', optionalAuth, h(auth.logout));
router.get('/auth/me', authenticate, h(auth.me));
router.put('/auth/password', authenticate, h(auth.changePassword));

// ------------------------------------------------------------ files (authorised only)
router.get('/files/attachments/:id', authenticate, requireRole(ROLES.ADMIN, ROLES.RESPONDER), h(staff.downloadAttachment));

// ------------------------------------------------------------ responder
const responder = Router();
responder.use(authenticate, requireRole(ROLES.RESPONDER));
responder.get('/summary', h(staff.responderSummary));
responder.get('/incidents', h(staff.listIncidents));
responder.get('/incidents/map', h(staff.incidentMapPoints));
responder.get('/incidents/:id', h(staff.getIncident));
responder.put('/incidents/:id/status', h(staff.updateStatus));
responder.post('/incidents/:id/notes', h(staff.createNote));
responder.get('/notifications', h(staff.listMyNotifications));
responder.post('/notifications/:id/acknowledge', h(staff.acknowledge));
router.use('/responder', responder);

// ------------------------------------------------------------ admin
const adm = Router();
adm.use(authenticate, requireRole(ROLES.ADMIN));
adm.get('/dashboard', h(admin.dashboard));
adm.get('/incidents', h(staff.listIncidents));
adm.get('/incidents/map', h(staff.incidentMapPoints));
adm.get('/incidents/export.csv', h(admin.exportIncidentsCsv));
adm.get('/incidents/:id', h(staff.getIncident));
adm.put('/incidents/:id/status', h(staff.updateStatus));
adm.patch('/incidents/:id', h(admin.updateIncidentFlags));
adm.delete('/incidents/:id', h(admin.deleteIncident));
adm.post('/incidents/:id/notes', h(staff.createNote));
adm.post('/incidents/:id/assign', h(admin.assign));
adm.post('/incidents/:id/notify', h(admin.notify));
adm.get('/users', h(admin.listUsers));
adm.post('/users', h(admin.createUser));
adm.put('/users/:id', h(admin.updateUser));
adm.delete('/users/:id', h(admin.deleteUser));
adm.get('/contacts', h(admin.listContacts));
adm.get('/contacts/active', h(staff.listActiveContactsBasic));
adm.post('/contacts', h(admin.createContact));
adm.put('/contacts/:id', h(admin.updateContact));
adm.delete('/contacts/:id', h(admin.deleteContact));
adm.get('/notifications', h(admin.listNotifications));
adm.post('/notifications/attempts/:id/retry', h(admin.retryAttempt));
adm.get('/audit-logs', h(admin.listAuditLogs));
adm.get('/reports', h(admin.report));
adm.get('/settings', h(admin.getSettings));
adm.put('/settings', h(admin.putSettings));
adm.post('/retention/run', h(admin.runRetention));
adm.get('/evaluation', h(admin.getEvaluation));
adm.get('/evaluation/export.csv', h(admin.exportEvaluationCsv));
adm.post('/evaluation/results', h(admin.createEvaluationResult));
adm.delete('/evaluation/results/:id', h(admin.deleteEvaluationResult));
adm.post('/evaluation/tasks', h(admin.createEvaluationTask));
router.use('/admin', adm);

export default router;
