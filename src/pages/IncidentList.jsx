import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileWarning, Download, RefreshCw, ShieldCheck, Clock } from 'lucide-react';
import { ACCIDENT_TYPES, labelFor } from '@shared/constants.js';
import { useApi } from '../hooks/useApi.js';
import { useDebounced } from '../hooks/useDebounced.js';
import { useSocketEvents } from '../hooks/useSocket.js';
import IncidentFilters, { EMPTY_FILTERS } from '../components/IncidentFilters.jsx';
import { Alert, Badge, EmptyState, PageHeader, Pagination, SeverityBadge, SimulatedBadge, Spinner, StatusBadge } from '../components/ui.jsx';
import { downloadFile, errorMessage } from '../services/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { formatDateTime, locationText, timeAgo } from '../utils/format.js';

export default function IncidentList({ scope }) {
  const isAdmin = scope === 'admin';
  const base = isAdmin ? '/admin' : '/responder';
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => {
    const init = { ...EMPTY_FILTERS, page: 1, sort: 'newest' };
    for (const k of Object.keys(EMPTY_FILTERS)) if (searchParams.get(k)) init[k] = searchParams.get(k);
    return init;
  });
  const debounced = useDebounced(filters);
  const params = Object.fromEntries(Object.entries(debounced).filter(([, v]) => v !== '' && v !== null));
  const { data, error, loading, reload } = useApi(`${base}/incidents`, params);
  useSocketEvents({ 'incident:updated': () => reload({ silent: true }), 'incident:new': () => reload({ silent: true }), 'notification:new': () => reload({ silent: true }) });

  const exportCsv = async (pii) => {
    try {
      await downloadFile('/admin/incidents/export.csv', { ...params, pii }, `raers-incidents-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title={isAdmin ? 'All incidents' : 'My incidents'}
        subtitle={isAdmin ? 'Every accident report received by RAERS.' : 'Incidents your organisation was notified about or assigned.'}
        actions={(
          <>
            <select className="input w-auto" value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value })} aria-label="Sort">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="severity">Most severe first</option>
              <option value="status">By status</option>
            </select>
            <button type="button" className="btn-secondary" onClick={() => reload()}><RefreshCw className="h-4 w-4" /> Refresh</button>
            {isAdmin && <button type="button" className="btn-secondary" onClick={() => exportCsv(false)}><Download className="h-4 w-4" /> Export CSV</button>}
            {isAdmin && <button type="button" className="btn-ghost" onClick={() => exportCsv(true)} title="Includes reporter personal data. Handle securely.">Export with reporter details</button>}
          </>
        )}
      />
      <IncidentFilters value={filters} onChange={setFilters} showSimulated={isAdmin} />
      {error && <Alert type="error" className="mb-4">{error}</Alert>}
      <div className="card overflow-hidden">
        {loading && !data ? <Spinner /> : !data?.data.length ? (
          <EmptyState icon={FileWarning} title="No incidents found">{isAdmin ? 'Try changing the filters.' : 'You will see incidents here when your organisation is notified.'}</EmptyState>
        ) : (
          <>
            {/* Mobile cards */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {data.data.map((i) => (
                <li key={i.id}>
                  <Link to={`${base}/incidents/${i.id}`} className="block p-4 hover:bg-slate-50">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-navy-900">{i.reference}</span>
                      <StatusBadge status={i.status} />
                    </div>
                    <p className="mt-1 text-sm text-slate-800">{labelFor(ACCIDENT_TYPES, i.accident_type)}</p>
                    <p className="text-xs text-slate-600">{locationText(i)}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5"><SeverityBadge severity={i.injury_severity} /><SimulatedBadge show={!!i.is_simulated} />
                      {!isAdmin && (i.my_acknowledged_at ? <Badge tone="green" icon={ShieldCheck}>Acknowledged</Badge> : <Badge tone="amber" icon={Clock}>Not acknowledged</Badge>)}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{timeAgo(i.submitted_at)}</p>
                  </Link>
                </li>
              ))}
            </ul>
            {/* Desktop table */}
            <div className="table-wrap hidden md:block">
              <table className="table">
                <thead>
                  <tr>
                    <th>Reference</th><th>Submitted</th><th>Type</th><th>Severity</th><th>Location</th><th>Status</th>
                    <th>{isAdmin ? 'Ack / notified' : 'Our acknowledgement'}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((i) => (
                    <tr key={i.id}>
                      <td>
                        <Link to={`${base}/incidents/${i.id}`} className="font-mono font-semibold text-navy-800 hover:underline">{i.reference}</Link>
                        <div className="mt-1"><SimulatedBadge show={!!i.is_simulated} /></div>
                      </td>
                      <td className="whitespace-nowrap">{formatDateTime(i.submitted_at)}<div className="text-xs text-slate-500">{timeAgo(i.submitted_at)}</div></td>
                      <td>{labelFor(ACCIDENT_TYPES, i.accident_type)}{i.estimated_victims != null && <div className="text-xs text-slate-500">{i.estimated_victims} victim(s) est.</div>}</td>
                      <td><SeverityBadge severity={i.injury_severity} /></td>
                      <td className="max-w-xs">{locationText(i)}{i.latitude != null && <div className="text-xs text-slate-500">GPS / map pin</div>}</td>
                      <td><StatusBadge status={i.status} /></td>
                      <td>
                        {isAdmin
                          ? <span className="tabular-nums">{i.acknowledged_count} / {i.notifications_count}{i.notifications_count === 0 && <Badge tone="red" className="ml-1">Unrouted</Badge>}</span>
                          : i.my_acknowledged_at ? <Badge tone="green" icon={ShieldCheck}>Acknowledged</Badge> : i.my_notification_id ? <Badge tone="amber" icon={Clock}>Pending</Badge> : <Badge>Assigned</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onChange={(p) => setFilters({ ...filters, page: p })} />
          </>
        )}
      </div>
    </div>
  );
}
