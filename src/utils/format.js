const TZ = 'Africa/Kampala';

export function formatDateTime(value, opts = {}) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-UG', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', ...opts });
}

export function formatDate(value) {
  if (!value) return '—';
  const s = typeof value === 'string' ? value.slice(0, 10) : new Date(value).toISOString().slice(0, 10);
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-UG', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' });
}

export function timeAgo(value) {
  if (!value) return '';
  const secs = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (secs < 60) return 'just now';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return `${Math.round(hrs / 24)} d ago`;
}

export function formatDuration(minutes) {
  if (minutes === null || minutes === undefined) return '—';
  if (minutes < 1) return `${Math.round(minutes * 60)} s`;
  if (minutes < 60) return `${Math.round(minutes * 10) / 10} min`;
  const h = Math.floor(minutes / 60);
  return `${h} h ${Math.round(minutes % 60)} min`;
}

export const fmtPct = (v) => (v === null || v === undefined ? 'No data' : `${v}%`);
export const fmtNum = (v) => (v === null || v === undefined ? 'No data' : String(v));

/** Today's date in Uganda as YYYY-MM-DD. */
export const ugandaToday = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
export const ugandaNowTime = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(11, 16);

export const locationText = (l) => [l?.landmark, l?.road_name, l?.city_town, l?.district].filter(Boolean).join(', ') || 'Location not described';

export const navigationLinks = (lat, lng) => ({
  google: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
  osm: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`,
  geo: `geo:${lat},${lng}?q=${lat},${lng}`,
});
