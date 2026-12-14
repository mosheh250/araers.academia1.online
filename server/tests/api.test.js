// End-to-end API tests (functional + security). Run with: npm test
// Requires a reachable MySQL/MariaDB server using the credentials in the root .env.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ADMIN, makeApp, resetDatabase, validReport } from './helpers.js';
import request from 'supertest';

const { pool, query, queryOne } = await import('../config/database.js');
const { flushBackground } = await import('../services/incidentService.js');

let app;
const agents = {};
const ids = {};

async function login(email, password) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `login failed for ${email}: ${JSON.stringify(res.body)}`);
  return agent;
}

async function submit(body = validReport()) {
  const res = await request(app).post('/api/incidents').send(body);
  await flushBackground();
  return res;
}

before(async () => {
  await resetDatabase();
  app = await makeApp();
  agents.admin = await login(ADMIN.email, ADMIN.password);

  // Two contacts in different districts, each with a responder account.
  const mk = async (organisation, district, email) => {
    const c = await agents.admin.post('/api/admin/contacts').send({
      organisation, contactType: 'hospital', district, coverageScope: 'districts', coverageDistricts: [district],
      notifyInApp: true, notifyEmail: true, email: `${district.toLowerCase()}.desk@example.com`, notifySms: true, phone: '0700000001', isActive: true,
    });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const u = await agents.admin.post('/api/admin/users').send({ fullName: `${organisation} Officer`, email, role: 'responder', contactId: c.body.contact.id, password: 'Responder-123' });
    assert.equal(u.status, 201, JSON.stringify(u.body));
    return { contactId: c.body.contact.id, userId: u.body.user.id };
  };
  ids.kampala = await mk('Kampala Test Hospital', 'Kampala', 'kla@test.raers');
  ids.gulu = await mk('Gulu Test Hospital', 'Gulu', 'gulu@test.raers');
  agents.kla = await login('kla@test.raers', 'Responder-123');
  agents.gulu = await login('gulu@test.raers', 'Responder-123');
});

after(async () => {
  await flushBackground();
  await pool.end();
});

describe('health & environment', () => {
  test('GET /api/health reports database ok and channel configuration', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.database, 'ok');
    assert.equal(res.body.channels.email, false);
    assert.equal(res.body.channels.sms, false);
  });
  test('unknown API routes return JSON 404', async () => {
    const res = await request(app).get('/api/does-not-exist');
    assert.equal(res.status, 404);
  });
  test('security headers are set', async () => {
    const res = await request(app).get('/api/health');
    assert.ok(res.headers['content-security-policy']);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-powered-by'], undefined);
  });
});

describe('accident reporting (Objective 1 & 2)', () => {
  test('reporter can submit a report and receives a unique reference', async () => {
    const res = await submit();
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.match(res.body.reference, /^RAERS-\d{4}-\d{6}$/);
    ids.incident = res.body.incidentId;
    ids.reference = res.body.reference;
    ids.updateToken = res.body.updateToken;

    const inc = await queryOne('SELECT * FROM incidents WHERE id = ?', [ids.incident]);
    assert.equal(inc.accident_type, 'motorcycle');
    assert.equal(inc.reporter_phone, '+256772123456', 'phone normalised to E.164');
    assert.equal(inc.reporter_phone_last4, '3456');
    assert.equal(inc.is_simulated, 1);
    const loc = await queryOne('SELECT * FROM incident_locations WHERE incident_id = ?', [ids.incident]);
    assert.equal(loc.source, 'gps');
    assert.equal(Number(loc.latitude), 0.3136);
    assert.equal(loc.confirmed_by_reporter, 1);
  });

  test('manual location (no GPS) is accepted and recorded as manual', async () => {
    const res = await submit(validReport({ location: { source: 'manual', district: 'Gulu', roadName: 'Gulu-Kampala Road', landmark: 'Near the market' } }));
    assert.equal(res.status, 201);
    const loc = await queryOne('SELECT * FROM incident_locations WHERE incident_id = ?', [res.body.incidentId]);
    assert.equal(loc.source, 'manual');
    assert.equal(loc.latitude, null);
    ids.guluIncident = res.body.incidentId;
  });

  test('minimal report (only required fields) is accepted', async () => {
    const res = await submit({ accidentType: 'other', reporter: { name: 'Al', phone: '+256701234567' }, location: { landmark: 'Kasubi tombs' } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
  });

  test('invalid input is rejected with field errors', async () => {
    const res = await request(app).post('/api/incidents').send({ accidentType: 'spaceship', reporter: { name: '', phone: '12' }, location: {} });
    assert.equal(res.status, 400);
    assert.ok(res.body.fields.accidentType);
    assert.ok(res.body.fields['reporter.name']);
    assert.ok(res.body.fields['reporter.phone']);
    assert.ok(res.body.fields['location.roadName']);
  });

  test('future accident dates and out-of-range coordinates are rejected', async () => {
    const r1 = await request(app).post('/api/incidents').send(validReport({ accidentDate: '2999-01-01' }));
    assert.equal(r1.status, 400);
    const r2 = await request(app).post('/api/incidents').send(validReport({ location: { source: 'gps', latitude: 95, longitude: 32 } }));
    assert.equal(r2.status, 400);
  });

  test('honeypot field blocks bots', async () => {
    const res = await request(app).post('/api/incidents').send(validReport({ website: 'http://spam' }));
    assert.equal(res.status, 400);
  });

  test('concurrent submissions never produce duplicate references', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => request(app).post('/api/incidents').send(validReport({ location: { source: 'manual', district: 'Mbarara', landmark: 'Test' } }))));
    await flushBackground();
    results.forEach((r) => assert.equal(r.status, 201));
    const refs = results.map((r) => r.body.reference);
    assert.equal(new Set(refs).size, refs.length);
  });

  test('photo uploads: valid images stored; spoofed files discarded', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'raers-'));
    const png = path.join(dir, 'ok.png');
    fs.writeFileSync(png, Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c90000000049454e44ae426082', 'hex'));
    const fake = path.join(dir, 'fake.png');
    fs.writeFileSync(fake, 'not really a png');
    const res = await request(app).post('/api/incidents')
      .field('data', JSON.stringify(validReport()))
      .attach('photos', png, { contentType: 'image/png' })
      .attach('photos', fake, { contentType: 'image/png' });
    await flushBackground();
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const atts = await query('SELECT * FROM incident_attachments WHERE incident_id = ?', [res.body.incidentId]);
    assert.equal(atts.length, 1, 'spoofed file must be discarded');
    ids.attachment = atts[0].id;

    const anon = await request(app).get(`/api/files/attachments/${ids.attachment}`);
    assert.equal(anon.status, 401, 'photos are not public');
    const adm = await agents.admin.get(`/api/files/attachments/${ids.attachment}`);
    assert.equal(adm.status, 200);
    assert.match(adm.headers['content-type'], /image\/png/);
  });

  test('reporter can add a location within the window using the report token only', async () => {
    const bad = await request(app).post(`/api/incidents/${ids.reference}/location`).set('X-Report-Token', 'wrong').send({ location: { source: 'gps', latitude: 0.31, longitude: 32.58 } });
    assert.equal(bad.status, 403);
    const ok = await request(app).post(`/api/incidents/${ids.reference}/location`).set('X-Report-Token', ids.updateToken).send({ location: { source: 'gps', latitude: 0.3137, longitude: 32.5812, confirmed: true } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
  });
});

describe('notifications (Objective 3)', () => {
  test('relevant district contact is notified and attempts record real outcomes', async () => {
    const notifs = await query('SELECT * FROM notifications WHERE incident_id = ?', [ids.incident]);
    assert.equal(notifs.length, 1, 'only the Kampala contact covers Kampala');
    assert.equal(notifs[0].contact_id, ids.kampala.contactId);
    const attempts = await query('SELECT channel, status, error_message FROM notification_attempts WHERE notification_id = ? ORDER BY channel', [notifs[0].id]);
    const by = Object.fromEntries(attempts.map((a) => [a.channel, a]));
    assert.equal(by.in_app.status, 'sent');
    assert.equal(by.email.status, 'skipped', 'email must not be reported as sent without a provider');
    assert.match(by.email.error_message, /not configured/);
    assert.equal(by.sms.status, 'skipped', 'SMS must not be reported as sent without a provider');
    const inc = await queryOne('SELECT status FROM incidents WHERE id = ?', [ids.incident]);
    assert.equal(inc.status, 'notification_sent');
  });

  test('district with no contact falls back to all active contacts and records it', async () => {
    const res = await submit(validReport({ location: { source: 'manual', district: 'Kisoro', landmark: 'Border' } }));
    const n = await query('SELECT contact_id FROM notifications WHERE incident_id = ?', [res.body.incidentId]);
    assert.equal(n.length, 2);
    const h = await query('SELECT comment FROM incident_status_history WHERE incident_id = ?', [res.body.incidentId]);
    assert.ok(h.some((x) => /fallback/.test(x.comment || '')));
  });

  test('responder inbox lists notification and marks in-app as delivered (viewed)', async () => {
    const res = await agents.kla.get('/api/responder/notifications?filter=pending');
    assert.equal(res.status, 200);
    assert.ok(res.body.data.some((n) => n.incident_id === ids.incident));
    const a = await queryOne(
      `SELECT a.status FROM notification_attempts a JOIN notifications n ON n.id = a.notification_id
        WHERE n.incident_id = ? AND a.channel = 'in_app'`,
      [ids.incident],
    );
    assert.equal(a.status, 'delivered');
  });

  test('a contact cannot acknowledge another contact\'s notification', async () => {
    const n = await queryOne('SELECT id FROM notifications WHERE incident_id = ? AND contact_id = ?', [ids.incident, ids.kampala.contactId]);
    ids.notification = n.id;
    const res = await agents.gulu.post(`/api/responder/notifications/${n.id}/acknowledge`).send({});
    assert.equal(res.status, 403);
  });

  test('authorised contact acknowledges; timestamp and history recorded', async () => {
    const res = await agents.kla.post(`/api/responder/notifications/${ids.notification}/acknowledge`).send({ note: 'Received' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const n = await queryOne('SELECT acknowledged_at, acknowledged_by FROM notifications WHERE id = ?', [ids.notification]);
    assert.ok(n.acknowledged_at);
    assert.equal(n.acknowledged_by, ids.kampala.userId);
    const inc = await queryOne('SELECT status FROM incidents WHERE id = ?', [ids.incident]);
    assert.equal(inc.status, 'acknowledged');
    const again = await agents.kla.post(`/api/responder/notifications/${ids.notification}/acknowledge`).send({});
    assert.equal(again.body.alreadyAcknowledged, true, 'acknowledging twice is idempotent');
  });
});

describe('status tracking (Objective 4)', () => {
  test('responder cannot close an incident (admin-only status)', async () => {
    const res = await agents.kla.put(`/api/responder/incidents/${ids.incident}/status`).send({ status: 'closed', comment: 'x' });
    assert.equal(res.status, 403);
  });
  test('invalid transitions are rejected', async () => {
    const res = await agents.admin.put(`/api/admin/incidents/${ids.incident}/status`).send({ status: 'submitted' });
    assert.equal(res.status, 400);
  });
  test('responder accepts, progresses and resolves (comment required)', async () => {
    let r = await agents.kla.put(`/api/responder/incidents/${ids.incident}/status`).send({ status: 'assigned' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    r = await agents.kla.put(`/api/responder/incidents/${ids.incident}/status`).send({ status: 'in_progress', comment: 'Calling reporter' });
    assert.equal(r.status, 200);
    r = await agents.kla.put(`/api/responder/incidents/${ids.incident}/status`).send({ status: 'resolved' });
    assert.equal(r.status, 400, 'resolved requires a comment');
    r = await agents.kla.put(`/api/responder/incidents/${ids.incident}/status`).send({ status: 'resolved', comment: 'Casualties taken to hospital (simulated)' });
    assert.equal(r.status, 200);
    const a = await queryOne('SELECT status FROM incident_assignments WHERE incident_id = ? AND contact_id = ?', [ids.incident, ids.kampala.contactId]);
    assert.equal(a.status, 'completed');
  });
  test('every change is in the chronological history with actor and timestamps', async () => {
    const res = await agents.admin.get(`/api/admin/incidents/${ids.incident}`);
    assert.equal(res.status, 200);
    const changes = res.body.history.filter((h) => h.from_status !== h.to_status).map((h) => h.to_status);
    assert.deepEqual(changes, ['submitted', 'notification_sent', 'acknowledged', 'assigned', 'in_progress', 'resolved']);
    const resolved = res.body.history.find((h) => h.to_status === 'resolved');
    assert.match(resolved.actor_label, /Kampala Test Hospital/);
    assert.ok(resolved.comment);
  });
  test('admin closes the incident with a comment', async () => {
    const r = await agents.admin.put(`/api/admin/incidents/${ids.incident}/status`).send({ status: 'closed', comment: 'Exercise complete' });
    assert.equal(r.status, 200);
  });
  test('follow-up notes are recorded', async () => {
    const r = await agents.kla.post(`/api/responder/incidents/${ids.incident}/notes`).send({ note: 'Reporter confirmed all safe' });
    assert.equal(r.status, 201);
  });
});

describe('public tracking privacy', () => {
  test('wrong phone digits returns the same 404 as an unknown reference', async () => {
    const a = await request(app).get(`/api/incidents/track/${ids.reference}?phone4=0000`);
    const b = await request(app).get('/api/incidents/track/RAERS-2026-999999?phone4=3456');
    assert.equal(a.status, 404);
    assert.equal(b.status, 404);
    assert.equal(a.body.error, b.body.error);
  });
  test('tracking shows status only, without personal data or coordinates', async () => {
    const res = await request(app).get(`/api/incidents/track/${ids.reference}?phone4=3456`);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'closed');
    const json = JSON.stringify(res.body);
    for (const leaked of ['Test Witness', '+256772123456', '0.3137', 'latitude', 'reporter', 'Jinja Road', 'Casualties']) {
      assert.ok(!json.includes(leaked), `tracking response must not include "${leaked}"`);
    }
  });
});

describe('authentication & authorisation', () => {
  test('unauthenticated users cannot access protected endpoints', async () => {
    for (const url of ['/api/admin/dashboard', '/api/admin/users', '/api/responder/incidents', '/api/auth/me']) {
      const r = await request(app).get(url);
      assert.equal(r.status, 401, url);
    }
  });
  test('responders cannot access administrator functions', async () => {
    for (const [m, url] of [['get', '/api/admin/dashboard'], ['get', '/api/admin/users'], ['post', '/api/admin/users'], ['get', '/api/admin/audit-logs']]) {
      const r = await agents.kla[m](url).send({});
      assert.equal(r.status, 403, url);
    }
  });
  test('responders cannot view incidents of other contacts', async () => {
    const r = await agents.kla.get(`/api/responder/incidents/${ids.guluIncident}`);
    assert.equal(r.status, 403);
    const list = await agents.kla.get('/api/responder/incidents');
    assert.ok(!list.body.data.some((i) => i.id === ids.guluIncident));
    const photo = await agents.gulu.get(`/api/files/attachments/${ids.attachment}`);
    assert.equal(photo.status, 403);
  });
  test('wrong password is rejected with a generic message', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'kla@test.raers', password: 'nope' });
    assert.equal(r.status, 401);
    assert.equal(r.body.error, 'Invalid email or password.');
  });
  test('passwords are stored as bcrypt hashes', async () => {
    const rows = await query('SELECT password_hash FROM users');
    rows.forEach((u) => assert.match(u.password_hash, /^\$2[aby]\$\d{2}\$/));
  });
  test('weak passwords are rejected when creating users', async () => {
    const r = await agents.admin.post('/api/admin/users').send({ fullName: 'Weak', email: 'weak@test.raers', role: 'admin', password: 'password' });
    assert.equal(r.status, 400);
  });
  test('deactivating a user revokes existing sessions immediately', async () => {
    const r = await agents.admin.put(`/api/admin/users/${ids.gulu.userId}`).send({ isActive: false });
    assert.equal(r.status, 200);
    const me = await agents.gulu.get('/api/auth/me');
    assert.equal(me.status, 401);
    const relog = await request(app).post('/api/auth/login').send({ email: 'gulu@test.raers', password: 'Responder-123' });
    assert.equal(relog.status, 401);
  });
  test('admin cannot deactivate their own account', async () => {
    const me = await agents.admin.get('/api/auth/me');
    const r = await agents.admin.put(`/api/admin/users/${me.body.user.id}`).send({ isActive: false });
    assert.equal(r.status, 400);
  });
  test('login is rate limited', async () => {
    let last;
    for (let i = 0; i < 12; i += 1) {
      last = await request(app).post('/api/auth/login').set('x-test-rate-limit', 'on').send({ email: 'nobody@test.raers', password: 'x' });
    }
    assert.equal(last.status, 429);
  });
  test('SQL injection attempts in filters are harmless', async () => {
    const r = await agents.admin.get('/api/admin/incidents').query({ q: "' OR 1=1; DROP TABLE incidents; --", sort: 'newest; DROP TABLE users' });
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 0);
    const still = await queryOne('SELECT COUNT(*) AS n FROM incidents');
    assert.ok(still.n > 0);
  });
});

describe('administration & evaluation', () => {
  test('dashboard statistics are computed', async () => {
    const r = await agents.admin.get('/api/admin/dashboard');
    assert.equal(r.status, 200);
    assert.ok(r.body.stats.total_incidents >= 17);
    assert.equal(r.body.stats.notifications_acknowledged, 1);
  });
  test('report includes evaluation metrics computed from data', async () => {
    const r = await agents.admin.get('/api/admin/reports');
    assert.equal(r.status, 200);
    const m = r.body.evaluation;
    assert.equal(m.notifications.acknowledged, 1);
    assert.ok(m.timeToFirstAck.medianMinutes !== null);
    assert.ok(m.statusVisibility.trackingLookups >= 1);
    assert.equal(m.taskCompletion.completionRatePct, null, 'no fabricated task results');
  });
  test('evaluation results can be recorded and exported', async () => {
    const ev = await agents.admin.get('/api/admin/evaluation');
    const task = ev.body.tasks[0];
    const r = await agents.admin.post('/api/admin/evaluation/results').send({ taskId: task.id, participantCode: 'P01', participantRole: 'reporter', completed: true, durationSeconds: 95, errorCount: 1, easeRating: 4 });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const csv = await agents.admin.get('/api/admin/evaluation/export.csv');
    assert.equal(csv.status, 200);
    assert.match(csv.text, /P01/);
  });
  test('CSV export escapes formula injection', async () => {
    await submit(validReport({ location: { source: 'manual', district: 'Kampala', landmark: '=HYPERLINK("http://evil")' } }));
    const csv = await agents.admin.get('/api/admin/incidents/export.csv');
    assert.equal(csv.status, 200);
    assert.ok(csv.text.includes("'=HYPERLINK"));
  });
  test('audit log records security events', async () => {
    const r = await agents.admin.get('/api/admin/audit-logs').query({ action: 'auth.login_failed' });
    assert.equal(r.status, 200);
    assert.ok(r.body.total >= 1);
  });
  test('contacts with history cannot be deleted (deactivate instead)', async () => {
    const r = await agents.admin.delete(`/api/admin/contacts/${ids.kampala.contactId}`);
    assert.equal(r.status, 409);
  });
  test('settings can be updated and public settings exposed', async () => {
    const r = await agents.admin.put('/api/admin/settings').send({ settings: { emergency_numbers: 'Test: 999' } });
    assert.equal(r.status, 200);
    const pub = await request(app).get('/api/public/config');
    assert.equal(pub.body.settings.emergency_numbers, 'Test: 999');
    assert.equal(pub.body.settings.retention_days, undefined, 'private settings are not exposed');
  });
  test('retention dry-run reports without changing data', async () => {
    const r = await agents.admin.post('/api/admin/retention/run?dryRun=true');
    assert.equal(r.status, 200);
    assert.equal(r.body.dryRun, true);
  });
});

describe('production serving', () => {
  test('SPA routes fall back to index.html when the client is built', { skip: !fs.existsSync(path.resolve('dist/index.html')) }, async () => {
    const r = await request(app).get('/admin/incidents/5');
    assert.equal(r.status, 200);
    assert.match(r.text, /<div id="root">/);
  });
});
