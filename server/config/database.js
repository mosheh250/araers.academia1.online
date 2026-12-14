import mysql from 'mysql2/promise';
import { config } from './env.js';

export const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.name,
  waitForConnections: true,
  connectionLimit: 10,
  maxIdle: 10,
  idleTimeout: 60000,
  enableKeepAlive: true,
  timezone: 'Z',
  dateStrings: false,
  charset: 'UTF8MB4_UNICODE_CI', // matches the table collation (avoids "illegal mix of collations")
  decimalNumbers: true,
});

// Every connection works in UTC so timestamps are consistent across hosts.
pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

/** Run a parameterised query and return rows. */
export async function query(sql, params = [], conn = pool) {
  const [rows] = await conn.execute(sql, params);
  return rows;
}

/** Like query() but uses client-side escaping (needed for IN (?) lists and LIMIT with some drivers). */
export async function queryRaw(sql, params = [], conn = pool) {
  const [rows] = await conn.query(sql, params);
  return rows;
}

export async function queryOne(sql, params = [], conn = pool) {
  const rows = await query(sql, params, conn);
  return rows[0] ?? null;
}

/** Execute fn inside a transaction, committing on success and rolling back on error. */
export async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

export async function pingDatabase() {
  const conn = await pool.getConnection();
  try {
    await conn.ping();
    return true;
  } finally {
    conn.release();
  }
}
