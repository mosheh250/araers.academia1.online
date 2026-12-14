import { useState } from 'react';
import { useApi } from '../hooks/useApi.js';
import { useDebounced } from '../hooks/useDebounced.js';
import { useSocketEvents } from '../hooks/useSocket.js';
import IncidentFilters, { EMPTY_FILTERS } from '../components/IncidentFilters.jsx';
import { IncidentsMap } from '../components/maps.jsx';
import { Alert, PageHeader } from '../components/ui.jsx';

export default function IncidentMapPage({ scope }) {
  const base = scope === 'admin' ? '/admin' : '/responder';
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS });
  const debounced = useDebounced(filters);
  const params = Object.fromEntries(Object.entries(debounced).filter(([k, v]) => v !== '' && k !== 'page'));
  const { data, error, reload } = useApi(`${base}/incidents/map`, params);
  useSocketEvents({ 'incident:updated': () => reload({ silent: true }), 'incident:new': () => reload({ silent: true }), 'notification:new': () => reload({ silent: true }) });

  return (
    <div>
      <PageHeader title="Incident map" subtitle="Incidents with GPS or map coordinates. Reports with manual-only locations appear in the incident list." />
      <IncidentFilters value={filters} onChange={setFilters} showSimulated={scope === 'admin'} />
      {error && <Alert type="error" className="mb-4">{error}</Alert>}
      <p className="mb-2 text-sm text-slate-600">{data ? `${data.data.length} incident(s) shown${data.data.length === 500 ? ' (most recent 500)' : ''}` : 'Loading…'}</p>
      <IncidentsMap incidents={data?.data || []} linkBase={`${base}/incidents`} height={560} />
    </div>
  );
}
