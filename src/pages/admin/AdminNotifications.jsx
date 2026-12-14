import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, RotateCcw, ShieldCheck, Clock } from 'lucide-react';
import { ATTEMPT_STATUSES, NOTIFICATION_CHANNELS, labelFor } from '@shared/constants.js';
import { useApi } from '../../hooks/useApi.js';
import { useDebounced } from '../../hooks/useDebounced.js';
import { useSocketEvents } from '../../hooks/useSocket.js';
import { api, errorMessage } from '../../services/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Alert, AttemptBadge, Badge, EmptyState, PageHeader, Pagination, SimulatedBadge, Spinner } from '../../components/ui.jsx';
import { formatDateTime, formatDuration } from '../../utils/format.js';

export default function AdminNotifications() {
  const toast = useToast();
  const [f, setF] = useState({ reference: '', ack: '', channel: '', attemptStatus: '', contactId: '', page: 1 });
  const df = useDebounced(f);
  const params = Object.fromEntries(Object.entries(df).filter(([, v]) => v !== ''));
  const { data, error, loading, reload } = useApi('/admin/notifications', params);
  const contacts = useApi('/admin/contacts/active');
  useSocketEvents({ 'notifications:updated': () => reload({ silent: true }), 'incident:updated': () => reload({ silent: true }) });
  const [busy, setBusy] = useState(null);
  const set = (k, v) => setF({ ...f, [k]: v, page: 1 });

  const retry = async (a) => {
    setBusy(a.id);
    try {
      const { data: r } = await api.post(`/admin/notifications/attempts/${a.id}/retry`);
      toast(`Retry: ${labelFor(ATTEMPT_STATUSES, r.outcome?.status)}${r.outcome?.error ? ` (${r.outcome.error})` : ''}`, r.outcome?.status === 'sent' ? 'success' : 'info', 8000);
      reload({ silent: true });
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  const summary = data?.summary || [];
  return (
    <div>
      <PageHeader title="Notifications & acknowledgements" subtitle="Every notification record, each channel attempt and its recorded outcome." />

      <Alert type="info" className="mb-4">
        <strong>How to read outcomes:</strong> <em>Sent</em> = accepted by the channel/provider. <em>Delivered</em> = confirmed (in-app viewed by the contact, or an SMS delivery report).
        <em> Skipped</em> = channel not configured or no recipient. <em>Acknowledged</em> = the contact confirmed receipt. None of these prove that assistance was dispatched.
      </Alert>

      {summary.length > 0 && (
        <div className="card mb-4 overflow-x-auto p-3">
          <table className="table">
            <thead><tr><th>Channel</th>{ATTEMPT_STATUSES.map((s) => <th key={s.value} className="text-right">{s.label}</th>)}</tr></thead>
            <tbody>
              {NOTIFICATION_CHANNELS.map((c) => (
                <tr key={c.value}>
                  <td className="font-medium">{c.label}</td>
                  {ATTEMPT_STATUSES.map((s) => <td key={s.value} className="text-right tabular-nums">{summary.find((x) => x.channel === c.value && x.status === s.value)?.count || 0}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card mb-4 grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-5">
        <input className="input" placeholder="Incident reference" value={f.reference} onChange={(e) => set('reference', e.target.value)} aria-label="Filter by reference" />
        <select className="input" value={f.contactId} onChange={(e) => set('contactId', e.target.value)} aria-label="Filter by contact">
          <option value="">All contacts</option>
          {contacts.data?.data.map((c) => <option key={c.id} value={c.id}>{c.organisation}</option>)}
        </select>
        <select className="input" value={f.ack} onChange={(e) => set('ack', e.target.value)} aria-label="Acknowledgement">
          <option value="">Any acknowledgement</option><option value="pending">Not acknowledged</option><option value="acknowledged">Acknowledged</option>
        </select>
        <select className="input" value={f.channel} onChange={(e) => set('channel', e.target.value)} aria-label="Channel">
          <option value="">Any channel</option>{NOTIFICATION_CHANNELS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <select className="input" value={f.attemptStatus} onChange={(e) => set('attemptStatus', e.target.value)} aria-label="Attempt outcome">
          <option value="">Any outcome</option>{ATTEMPT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>

      {error && <Alert type="error" className="mb-4">{error}</Alert>}
      <div className="card overflow-hidden">
        {loading && !data ? <Spinner /> : !data?.data.length ? <EmptyState icon={BellRing} title="No notifications match" /> : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Incident</th><th>Contact</th><th>Created</th><th>Channel attempts</th><th>Acknowledgement</th></tr></thead>
                <tbody>
                  {data.data.map((n) => (
                    <tr key={n.id}>
                      <td><Link to={`/admin/incidents/${n.incident_id}`} className="font-mono font-semibold text-navy-800 hover:underline">{n.reference}</Link><div className="mt-1"><SimulatedBadge show={!!n.is_simulated} /></div></td>
                      <td><p className="font-medium">{n.organisation}</p><p className="text-xs text-slate-500">{n.reason.replace('_', ' ')}</p></td>
                      <td className="whitespace-nowrap">{formatDateTime(n.created_at)}{n.first_viewed_at && <p className="text-xs text-slate-500">Viewed {formatDateTime(n.first_viewed_at)}</p>}</td>
                      <td>
                        <ul className="space-y-1">
                          {n.attempts.map((a) => (
                            <li key={a.id} className="flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="w-12 font-medium">{labelFor(NOTIFICATION_CHANNELS, a.channel)}</span>
                              <AttemptBadge status={a.status} />
                              {a.recipient && a.channel !== 'in_app' && <span className="text-slate-500">{a.recipient}</span>}
                              {a.error_message && <span className="text-slate-500" title={a.error_message}>· {a.error_message.slice(0, 70)}</span>}
                              {['failed', 'skipped'].includes(a.status) && a.channel !== 'in_app' && (
                                <button type="button" className="btn-ghost btn-sm" disabled={busy === a.id} onClick={() => retry(a)}><RotateCcw className="h-3.5 w-3.5" /> Retry</button>
                              )}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td>
                        {n.acknowledged_at ? (
                          <>
                            <Badge tone="green" icon={ShieldCheck}>Acknowledged</Badge>
                            <p className="mt-1 text-xs text-slate-600">{formatDateTime(n.acknowledged_at)} by {n.acknowledged_by_name || 'deleted user'}</p>
                            <p className="text-xs text-slate-500">{formatDuration(n.seconds_to_ack / 60)} after submission</p>
                          </>
                        ) : <Badge tone="amber" icon={Clock}>Pending</Badge>}
                      </td>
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
