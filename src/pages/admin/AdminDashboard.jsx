import { Link } from 'react-router-dom';
import {
  FileWarning, CalendarClock, Eye, BellRing, Send, CheckCircle2, ShieldCheck, Building2, Archive, AlertTriangle, Mail, MessageSquare, Monitor,
} from 'lucide-react';
import { ACCIDENT_TYPES, labelFor, statusMeta, INCIDENT_STATUSES } from '@shared/constants.js';
import { useApi } from '../../hooks/useApi.js';
import { useSocketEvents } from '../../hooks/useSocket.js';
import { BarChartCard } from '../../components/charts.jsx';
import { Alert, Badge, PageHeader, SeverityBadge, SimulatedBadge, Spinner, StatCard, StatusBadge } from '../../components/ui.jsx';
import { formatDateTime, timeAgo } from '../../utils/format.js';

const shortDay = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-UG', { day: '2-digit', month: 'short', timeZone: 'UTC' });

export default function AdminDashboard() {
  const { data, error, loading, reload } = useApi('/admin/dashboard');
  useSocketEvents({ 'incident:new': () => reload({ silent: true }), 'incident:updated': () => reload({ silent: true }), 'notifications:updated': () => reload({ silent: true }) });

  if (loading && !data) return <Spinner />;
  if (error) return <Alert type="error">{error}</Alert>;
  const s = data.stats;
  const statusRows = INCIDENT_STATUSES.map((st) => ({ status: st.label, count: data.byStatus.find((b) => b.status === st.value)?.count || 0 }));

  const Channel = ({ on, icon: Icon, label }) => (
    <Badge tone={on ? 'green' : 'slate'} icon={Icon}>{label}: {on ? 'configured' : 'not configured'}</Badge>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Administrator dashboard" subtitle="Overview of accident reports, notifications and acknowledgements." />

      <div className="flex flex-wrap gap-2">
        <Channel on={data.channels.inApp} icon={Monitor} label="In-app" />
        <Channel on={data.channels.email} icon={Mail} label="Email" />
        <Channel on={data.channels.sms} icon={MessageSquare} label={`SMS${data.channels.smsProvider ? ` (${data.channels.smsProvider})` : ''}`} />
      </div>
      {s.unrouted > 0 && (
        <Alert type="warning" title={`${s.unrouted} incident(s) have no notified response contact`}>
          <Link to="/admin/incidents?status=submitted" className="font-semibold underline">Review submitted incidents</Link> and notify or assign a contact.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Total reports" value={s.total_incidents} icon={FileWarning} tone="red" />
        <StatCard label="Reports today" value={s.today} icon={CalendarClock} hint="Uganda time" />
        <StatCard label="Under review" value={s.under_review} icon={Eye} tone="amber" hint={`${s.awaiting_action} awaiting action`} />
        <StatCard label="Closed incidents" value={s.closed} icon={Archive} tone="slate" hint={`${s.resolved} resolved`} />
        <StatCard label="Notifications created" value={s.notifications_created} icon={BellRing} />
        <StatCard label="Accepted by a channel" value={s.notifications_sent} icon={Send} hint={`${s.attempts_failed} failed attempt(s)`} />
        <StatCard label="Confirmed delivered" value={s.notifications_delivered} icon={CheckCircle2} tone="green" hint="Viewed in-app or provider-confirmed" />
        <StatCard label="Acknowledged" value={s.notifications_acknowledged} icon={ShieldCheck} tone="green" />
        <StatCard label="Active contacts" value={s.active_contacts} icon={Building2} hint={`${s.active_responder_users} active responder user(s)`} />
        <StatCard label="Active incidents" value={s.active} icon={AlertTriangle} tone="amber" hint="Acknowledged, assigned or in progress" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <BarChartCard title="Reports per day, last 14 days" data={data.byDay} xKey="day" formatX={shortDay} valueLabel="Reports" />
        <BarChartCard title="Incidents by status" data={statusRows} xKey="status" horizontal />
        <BarChartCard title="Incidents by accident type" data={data.byType} xKey="type" formatX={(v) => labelFor(ACCIDENT_TYPES, v)} horizontal />
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-navy-900">Latest reports</h2>
            <Link to="/admin/incidents" className="text-sm font-semibold text-navy-700 hover:underline">View all →</Link>
          </div>
          <ul className="divide-y divide-slate-100">
            {data.recent.map((i) => (
              <li key={i.id}>
                <Link to={`/admin/incidents/${i.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50">
                  <div>
                    <p className="font-mono text-sm font-semibold text-navy-900">{i.reference}</p>
                    <p className="text-xs text-slate-600">{labelFor(ACCIDENT_TYPES, i.accident_type)} · {i.district || 'district not given'} · <span title={formatDateTime(i.submitted_at)}>{timeAgo(i.submitted_at)}</span></p>
                  </div>
                  <div className="flex flex-wrap gap-1.5"><SeverityBadge severity={i.injury_severity} /><StatusBadge status={i.status} /><SimulatedBadge show={!!i.is_simulated} /></div>
                </Link>
              </li>
            ))}
            {!data.recent.length && <li className="px-4 py-8 text-center text-sm text-slate-500">No reports yet.</li>}
          </ul>
        </section>
      </div>
      <p className="text-xs text-slate-500">Figures are computed from recorded data. "{statusMeta('acknowledged').label}" means a contact confirmed receipt; it is not evidence that assistance was dispatched.</p>
    </div>
  );
}
