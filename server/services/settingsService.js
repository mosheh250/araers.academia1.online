import { query } from '../config/database.js';

let cache = null;
let cacheAt = 0;
const TTL_MS = 30_000;

function cast(row) {
  const v = row.setting_value;
  if (row.value_type === 'boolean') return v === 'true' || v === '1';
  if (row.value_type === 'number') return Number(v);
  return v ?? '';
}

export async function loadSettings(force = false) {
  if (!force && cache && Date.now() - cacheAt < TTL_MS) return cache;
  const rows = await query('SELECT * FROM system_settings ORDER BY setting_key');
  cache = rows;
  cacheAt = Date.now();
  return rows;
}

export async function getSetting(key, fallback = null) {
  const rows = await loadSettings();
  const row = rows.find((r) => r.setting_key === key);
  return row ? cast(row) : fallback;
}

export async function getPublicSettings() {
  const rows = await loadSettings();
  return Object.fromEntries(rows.filter((r) => r.is_public).map((r) => [r.setting_key, cast(r)]));
}

export async function getAllSettings() {
  const rows = await loadSettings(true);
  return rows.map((r) => ({
    key: r.setting_key,
    value: cast(r),
    type: r.value_type,
    isPublic: !!r.is_public,
    description: r.description,
    updatedAt: r.updated_at,
  }));
}

export async function updateSettings(values, userId) {
  const rows = await loadSettings(true);
  const changed = [];
  for (const [key, raw] of Object.entries(values)) {
    const row = rows.find((r) => r.setting_key === key);
    if (!row) continue;
    let value;
    if (row.value_type === 'boolean') value = raw === true || raw === 'true' ? 'true' : 'false';
    else if (row.value_type === 'number') {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) throw Object.assign(new Error(`Setting ${key} must be a non-negative number`), { status: 400 });
      value = String(n);
    } else value = String(raw ?? '').slice(0, 2000);
    if (value !== row.setting_value) {
      await query('UPDATE system_settings SET setting_value = ?, updated_by = ? WHERE setting_key = ?', [value, userId, key]);
      changed.push(key);
    }
  }
  cache = null;
  return changed;
}
