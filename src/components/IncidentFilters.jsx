import { Search, X } from 'lucide-react';
import { ACCIDENT_TYPES, INCIDENT_STATUSES, INJURY_SEVERITIES } from '@shared/constants.js';

export const EMPTY_FILTERS = { q: '', status: '', type: '', severity: '', dateFrom: '', dateTo: '', location: '', simulated: '' };

/** One row of filters above lists and maps. */
export default function IncidentFilters({ value, onChange, showSimulated = false, showSearch = true }) {
  const set = (k, v) => onChange({ ...value, [k]: v, page: 1 });
  const active = Object.entries(value).some(([k, v]) => k !== 'page' && k !== 'sort' && v);
  return (
    <div className="card mb-4 p-3">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
        {showSearch && (
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input className="input pl-9" placeholder="Search reference, road, landmark…" value={value.q} onChange={(e) => set('q', e.target.value)} aria-label="Search incidents" />
          </div>
        )}
        <select className="input" value={value.status} onChange={(e) => set('status', e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {INCIDENT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <select className="input" value={value.type} onChange={(e) => set('type', e.target.value)} aria-label="Filter by accident type">
          <option value="">All types</option>
          {ACCIDENT_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <select className="input" value={value.severity} onChange={(e) => set('severity', e.target.value)} aria-label="Filter by severity">
          <option value="">Any severity</option>
          {INJURY_SEVERITIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <input className="input" placeholder="District / road / landmark" value={value.location} onChange={(e) => set('location', e.target.value)} aria-label="Filter by location" />
        <input type="date" className="input" value={value.dateFrom} onChange={(e) => set('dateFrom', e.target.value)} aria-label="Submitted from date" title="Submitted from" />
        <input type="date" className="input" value={value.dateTo} onChange={(e) => set('dateTo', e.target.value)} aria-label="Submitted to date" title="Submitted to" />
        {showSimulated && (
          <select className="input" value={value.simulated} onChange={(e) => set('simulated', e.target.value)} aria-label="Filter simulated">
            <option value="">Simulated + real</option>
            <option value="true">Simulated only</option>
            <option value="false">Not simulated</option>
          </select>
        )}
      </div>
      {active && (
        <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => onChange({ ...EMPTY_FILTERS, page: 1 })}><X className="h-4 w-4" /> Clear filters</button>
      )}
    </div>
  );
}
