// Test bootstrap: isolated database, fresh schema, seeded admin.
// Must be imported before anything that reads config.
process.env.NODE_ENV = 'test';
process.env.DB_NAME = process.env.TEST_DB_NAME || 'raers_test_db';
process.env.SEED_ADMIN_EMAIL = 'admin@test.raers';
process.env.SEED_ADMIN_PASSWORD = 'AdminTest-12345';
process.env.EMAIL_HOST = '';
process.env.SMS_PROVIDER = '';
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256-signing-000';

const { default: mysql } = await import('mysql2/promise');
const { config } = await import('../config/env.js');

export async function resetDatabase() {
  const conn = await mysql.createConnection({ host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.password });
  await conn.query(`DROP DATABASE IF EXISTS \`${config.db.name}\``);
  await conn.end();
  const { initDatabase } = await import('../database/init.js');
  await initDatabase({ log: () => {} });
  const bcrypt = (await import('bcryptjs')).default;
  const { query } = await import('../config/database.js');
  await query("INSERT INTO users (role_id, full_name, email, password_hash) SELECT id, 'Test Admin', ?, ? FROM roles WHERE name = 'admin'", [
    process.env.SEED_ADMIN_EMAIL, await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD, 4),
  ]);
}

export async function makeApp() {
  const { createApp } = await import('../app.js');
  return createApp();
}

export const ADMIN = { email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD };

export const validReport = (overrides = {}) => ({
  accidentType: 'motorcycle',
  injurySeverity: 'serious',
  estimatedVictims: 2,
  vehiclesInvolved: 2,
  description: 'SIMULATED test: boda boda and car collision',
  reporter: { name: 'Test Witness', phone: '0772123456', type: 'witness' },
  location: { source: 'gps', latitude: 0.3136, longitude: 32.5811, accuracy: 12, district: 'Kampala', roadName: 'Jinja Road', confirmed: true },
  isSimulated: true,
  ...overrides,
});
