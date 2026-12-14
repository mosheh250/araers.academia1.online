// Creates the database (if permitted) and applies database.sql. Safe to run repeatedly.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function initDatabase({ log = console.log } = {}) {
  const base = { host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.password, multipleStatements: true };
  const name = config.db.name;
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`Invalid DB_NAME "${name}"`);

  // On shared hosting the database usually exists already and CREATE DATABASE is not permitted.
  const admin = await mysql.createConnection(base);
  try {
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    log(`[db:init] database "${name}" ready`);
  } catch (err) {
    log(`[db:init] could not create database (${err.code}); assuming it already exists`);
  } finally {
    await admin.end();
  }

  const conn = await mysql.createConnection({ ...base, database: name });
  try {
    const sql = fs.readFileSync(path.join(__dirname, 'database.sql'), 'utf8');
    await conn.query(sql);
    const [tables] = await conn.query('SHOW TABLES');
    log(`[db:init] schema applied (${tables.length} tables)`);
  } finally {
    await conn.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  initDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[db:init] failed:', err.message);
      process.exit(1);
    });
}
