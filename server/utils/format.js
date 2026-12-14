import crypto from 'node:crypto';

/**
 * Normalise a Ugandan / international phone number to E.164 where possible.
 * Accepts 07XXXXXXXX, 7XXXXXXXX, 2567XXXXXXXX, +2567XXXXXXXX and other +country numbers.
 */
export function normalizePhone(input) {
  if (!input) return null;
  let p = String(input).replace(/[\s\-().]/g, '');
  if (p.startsWith('00')) p = `+${p.slice(2)}`;
  if (/^0\d{9}$/.test(p)) return `+256${p.slice(1)}`;
  if (/^7\d{8}$/.test(p)) return `+256${p}`;
  if (/^256\d{9}$/.test(p)) return `+${p}`;
  if (/^\+\d{9,15}$/.test(p)) return p;
  return null;
}

export const phoneLast4 = (phone) => (phone ? phone.replace(/\D/g, '').slice(-4) : null);

export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');

/** Escape a value for CSV output (also guards against spreadsheet formula injection). */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows, columns) {
  const header = columns.map((c) => csvCell(c.label)).join(',');
  const body = rows.map((r) => columns.map((c) => csvCell(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(','));
  return [header, ...body].join('\r\n');
}

/** Mask a phone number for display to users who should not see it in full. */
export const maskPhone = (p) => (p ? `${p.slice(0, 4)}•••••${p.slice(-3)}` : null);
