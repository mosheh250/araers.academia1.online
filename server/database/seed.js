// Seeds RAERS: applies the schema, creates the administrator from env vars,
// and (with --demo) adds demo response contacts plus clearly SIMULATED incidents.
//   npm run seed        -> schema + admin
//   npm run seed:demo   -> schema + admin + demo contacts/users + simulated incidents
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { initDatabase } from './init.js';

export async function seed({ demo = false, log = console.log } = {}) {
  await initDatabase({ log });
  // Import after init so the pool connects to an existing database.
  const { pool, query, queryOne, withTransaction } = await import('../config/database.js');
  const { nextReference, addHistory } = await import('../services/incidentService.js');

  const email = (process.env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD || '';
  const name = process.env.SEED_ADMIN_NAME || 'System Administrator';
  if (!email || !password) throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be set in the root .env file');
  if (password === 'change_this_secure_password' || password.length < 10) {
    throw new Error('Set a strong SEED_ADMIN_PASSWORD (at least 10 characters, not the example value) before seeding');
  }

  const adminRole = await queryOne("SELECT id FROM roles WHERE name = 'admin'");
  const responderRole = await queryOne("SELECT id FROM roles WHERE name = 'responder'");
  const existing = await queryOne('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) {
    log(`[seed] administrator ${email} already exists (password unchanged)`);
  } else {
    await query('INSERT INTO users (role_id, full_name, email, password_hash) VALUES (?, ?, ?, ?)', [adminRole.id, name, email, await bcrypt.hash(password, 12)]);
    log(`[seed] administrator created: ${email}`);
  }

  if (demo) {
    const demoPassword = process.env.SEED_DEMO_PASSWORD || `Demo-${crypto.randomBytes(6).toString('hex')}A1`;
    const contacts = [
      { organisation: 'Mulago National Referral Hospital - Emergency Desk (DEMO)', type: 'hospital', person: 'Emergency Desk Officer', district: 'Kampala', districts: ['Kampala', 'Wakiso'], scope: 'districts', email: 'mulago.demo@example.com', phone: '+256700000001', user: { name: 'Demo Hospital Officer', email: 'hospital.demo@raers.test' } },
      { organisation: 'Uganda Police - Traffic Desk Kampala (DEMO)', type: 'police', person: 'Traffic Duty Officer', district: 'Kampala', districts: ['Kampala', 'Mukono', 'Wakiso'], scope: 'districts', email: 'traffic.demo@example.com', phone: '+256700000002', user: { name: 'Demo Traffic Officer', email: 'police.demo@raers.test' } },
      { organisation: 'Jinja Regional Ambulance Contact (DEMO)', type: 'ambulance', person: 'Ambulance Coordinator', district: 'Jinja', districts: ['Jinja', 'Buikwe', 'Mayuge'], scope: 'districts', email: 'jinja.demo@example.com', phone: '+256700000003', user: { name: 'Demo Ambulance Coordinator', email: 'ambulance.demo@raers.test' } },
      { organisation: 'RAERS Pilot Coordination Desk (DEMO)', type: 'other', person: 'Pilot Coordinator', district: null, districts: [], scope: 'all', email: 'pilot.demo@example.com', phone: '+256700000004', user: { name: 'Demo Pilot Coordinator', email: 'pilot.demo@raers.test' } },
    ];
    const hash = await bcrypt.hash(demoPassword, 12);
    const contactIds = {};
    for (const c of contacts) {
      let row = await queryOne('SELECT id FROM response_contacts WHERE organisation = ?', [c.organisation]);
      if (!row) {
        const r = await query(
          `INSERT INTO response_contacts (organisation, contact_type, contact_person, phone, email, district, coverage_scope, notify_in_app, notify_email, notify_sms, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, 0, 'Demo contact for the controlled prototype. Not a real emergency channel.')`,
          [c.organisation, c.type, c.person, c.phone, c.email, c.district, c.scope],
        );
        row = { id: r.insertId };
        for (const d of c.districts) await query('INSERT IGNORE INTO contact_districts (contact_id, district) VALUES (?, ?)', [row.id, d]);
      }
      contactIds[c.type] = row.id;
      if (!(await queryOne('SELECT id FROM users WHERE email = ?', [c.user.email]))) {
        await query('INSERT INTO users (role_id, contact_id, full_name, email, password_hash) VALUES (?, ?, ?, ?, ?)', [responderRole.id, row.id, c.user.name, c.user.email, hash]);
        log(`[seed] demo responder: ${c.user.email}`);
      }
    }
    if (!process.env.SEED_DEMO_PASSWORD) log(`[seed] demo responder password (generated): ${demoPassword}`);

    const { n } = await queryOne('SELECT COUNT(*) AS n FROM incidents');
    if (n === 0) {
      const scenarios = [
        { type: 'motorcycle', sev: 'serious', victims: 2, vehicles: 2, desc: 'SIMULATED: Boda boda collided with a saloon car at the junction. Rider on the ground.', loc: { source: 'gps', lat: 0.3326, lng: 32.5686, district: 'Kampala', town: 'Kampala', road: 'Kampala Road', landmark: 'Near the Clock Tower' }, status: 'acknowledged', ackContact: 'police' },
        { type: 'pedestrian', sev: 'minor', victims: 1, vehicles: 1, desc: 'SIMULATED: Pedestrian knocked by a slow-moving taxi near the stage.', loc: { source: 'manual', lat: null, lng: null, district: 'Wakiso', town: 'Entebbe', road: 'Entebbe Road', landmark: 'Opposite Kitooro market' }, status: 'notification_sent' },
        { type: 'multiple_vehicle', sev: 'critical', victims: 5, vehicles: 3, desc: 'SIMULATED: Three-vehicle collision involving a truck. Road partially blocked.', loc: { source: 'map', lat: 0.4244, lng: 33.2041, district: 'Jinja', town: 'Jinja', road: 'Jinja-Kampala Highway', landmark: 'Near Owen Falls bridge' }, status: 'in_progress', ackContact: 'ambulance' },
        { type: 'vehicle', sev: 'none', victims: 0, vehicles: 1, desc: 'SIMULATED: Car veered off the road into a ditch. Driver out of the vehicle.', loc: { source: 'manual', lat: null, lng: null, district: 'Mbarara', town: 'Mbarara', road: 'Mbarara-Masaka Road', landmark: 'Kilometre marker 12' }, status: 'submitted' },
      ];
      for (const s of scenarios) {
        await withTransaction(async (conn) => {
          const ref = await nextReference(conn);
          const [ins] = await conn.query(
            `INSERT INTO incidents (reference, accident_date, accident_time, accident_type, vehicles_involved, estimated_victims, injury_severity,
               description, reporter_name, reporter_phone, reporter_phone_last4, reporter_type, status, is_simulated, submitted_at)
             VALUES (?, CURDATE(), CURTIME(), ?, ?, ?, ?, ?, 'Simulated Reporter', '+256700009999', '9999', 'witness', ?, 1,
                     DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE))`,
            [ref, s.type, s.vehicles, s.victims, s.sev, s.desc, s.status, Math.floor(Math.random() * 600) + 30],
          );
          const id = ins.insertId;
          await conn.query(
            `INSERT INTO incident_locations (incident_id, source, latitude, longitude, district, city_town, road_name, landmark, confirmed_by_reporter, captured_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, UTC_TIMESTAMP())`,
            [id, s.loc.source, s.loc.lat, s.loc.lng, s.loc.district, s.loc.town, s.loc.road, s.loc.landmark],
          );
          await addHistory(conn, { incidentId: id, from: null, to: 'submitted', actorLabel: 'Seed script (simulated scenario)', comment: 'Simulated incident created for demonstration.' });
          if (s.status !== 'submitted') {
            const targets = [contactIds.other, contactIds[s.ackContact] || contactIds.hospital].filter(Boolean);
            for (const cid of new Set(targets)) {
              const [n2] = await conn.query("INSERT INTO notifications (incident_id, contact_id, reason) VALUES (?, ?, 'new_incident')", [id, cid]);
              await conn.query("INSERT INTO notification_attempts (notification_id, channel, recipient, status, provider, attempted_at) VALUES (?, 'in_app', 'dashboard', 'sent', 'raers', UTC_TIMESTAMP(3))", [n2.insertId]);
              await conn.query("INSERT INTO notification_attempts (notification_id, channel, status, provider, error_message, attempted_at) VALUES (?, 'email', 'skipped', 'smtp', 'Seed data: email not sent', UTC_TIMESTAMP(3))", [n2.insertId]);
            }
            await addHistory(conn, { incidentId: id, from: 'submitted', to: 'notification_sent', actorLabel: 'Seed script (simulated scenario)', comment: 'Simulated notification records (in-app only).' });
            if (['acknowledged', 'in_progress'].includes(s.status)) {
              await conn.query('UPDATE notifications SET acknowledged_at = UTC_TIMESTAMP(3), ack_note = ? WHERE incident_id = ? AND contact_id = ?', ['Simulated acknowledgement', id, contactIds[s.ackContact]]);
              await addHistory(conn, { incidentId: id, from: 'notification_sent', to: 'acknowledged', actorLabel: 'Seed script (simulated scenario)', comment: 'Simulated acknowledgement.' });
            }
            if (s.status === 'in_progress') {
              await addHistory(conn, { incidentId: id, from: 'acknowledged', to: 'in_progress', actorLabel: 'Seed script (simulated scenario)', comment: 'Simulated follow-up in progress.' });
            }
          }
        });
      }
      log(`[seed] ${scenarios.length} simulated incidents created`);
    } else {
      log('[seed] incidents already exist - simulated scenarios skipped');
    }
  }
  await pool.end();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  seed({ demo: process.argv.includes('--demo') })
    .then(() => {
      console.log('[seed] done');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[seed] failed:', err.message);
      process.exit(1);
    });
}
