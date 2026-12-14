import { useState } from 'react';
import { ScrollText } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { useDebounced } from '../../hooks/useDebounced.js';
import { Alert, EmptyState, PageHeader, Pagination, Spinner } from '../../components/ui.jsx';
import { formatDateTime } from '../../utils/format.js';

function Details({ value }) {
  if (!value) return <span className="text-slate-400">—</span>;
  let text = value;
  try { text = JSON.stringify(JSON.parse(value), null, 1); } catch { /* keep raw */ }
  return <code className="block max-w-md whitespace-pre-wrap break-all text-[11px] text-slate-600">{text.slice(0, 400)}</code>;
}

export default function AdminAuditLogs() {
  const [f, setF] = useState({ q: '', action: '', entityType: '', dateFrom: '', dateTo: '', page: 1 });
  const df = useDebounced(f);
  const params = Object.fromEntries(Object.entries(df).filter(([, v]) => v !== ''));
  const { data, error, loading } = useApi('/admin/audit-logs', params);
  const set = (k, v) => setF({ ...f, [k]: v, page: 1 });

  return (
    <div>
      <PageHeader title="Audit logs" subtitle="Security-relevant actions: sign-ins, record access, changes and exports." />
      <div className="card mb-4 grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-5">
        <input className="input" placeholder="Search actor or details" value={f.q} onChange={(e) => set('q', e.target.value)} aria-label="Search" />
        <select className="input" value={f.action} onChange={(e) => set('action', e.target.value)} aria-label="Action">
          <option value="">All actions</option>
          {data?.actions?.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select className="input" value={f.entityType} onChange={(e) => set('entityType', e.target.value)} aria-label="Entity">
          <option value="">All entities</option>
          {['incident', 'notification', 'notification_attempt', 'user', 'contact', 'evaluation_result', 'evaluation_task'].map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
        <input type="date" className="input" value={f.dateFrom} onChange={(e) => set('dateFrom', e.target.value)} aria-label="From date" />
        <input type="date" className="input" value={f.dateTo} onChange={(e) => set('dateTo', e.target.value)} aria-label="To date" />
      </div>
      {error && <Alert type="error" className="mb-4">{error}</Alert>}
      <div className="card overflow-hidden">
        {loading && !data ? <Spinner /> : !data?.data.length ? <EmptyState icon={ScrollText} title="No audit entries" /> : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity</th><th>Details</th><th>IP</th></tr></thead>
                <tbody>
                  {data.data.map((r) => (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap">{formatDateTime(r.created_at, { second: '2-digit' })}</td>
                      <td className="max-w-[14rem] break-words">{r.actor_label}</td>
                      <td><code className="text-xs font-semibold">{r.action}</code></td>
                      <td className="whitespace-nowrap text-xs">{r.entity_type ? `${r.entity_type} #${r.entity_id}` : '—'}</td>
                      <td><Details value={r.details} /></td>
                      <td className="whitespace-nowrap text-xs text-slate-500">{r.ip_address || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onChange={(p) => setF({ ...f, page: p })} />
          </>
        )}
      </div>
    </div>
  );
}
