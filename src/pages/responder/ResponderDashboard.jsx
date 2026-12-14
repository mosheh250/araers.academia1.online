import { Link } from 'react-router-dom';
import { BellRing, Clock, ShieldCheck, UserCheck, Activity, CheckCircle2, Inbox } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { useSocketEvents } from '../../hooks/useSocket.js';
import { useAuth } from '../../context/AuthContext.jsx';
import NotificationList from '../../components/NotificationList.jsx';
import { IncidentsMap } from '../../components/maps.jsx';
import { Alert, EmptyState, PageHeader, Spinner, StatCard } from '../../components/ui.jsx';

export default function ResponderDashboard() {
  const { user } = useAuth();
  const summary = useApi('/responder/summary');
  const pending = useApi('/responder/notifications', { filter: 'pending', pageSize: 10 });
  const map = useApi('/responder/incidents/map', { status: 'submitted,under_review,notification_sent,acknowledged,assigned,in_progress' });
  const reloadAll = () => { summary.reload({ silent: true }); pending.reload({ silent: true }); map.reload({ silent: true }); };
  useSocketEvents({ 'notification:new': reloadAll, 'incident:updated': reloadAll });

  if (summary.error) return <Alert type="error">{summary.error}</Alert>;
  const s = summary.data;

  return (
    <div className="space-y-6">
      <PageHeader title={`Welcome, ${user.fullName.split(' ')[0]}`} subtitle={user.contactOrganisation} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <StatCard label="Pending ack." value={s?.pending_ack} icon={Clock} tone="amber" />
        <StatCard label="Notifications" value={s?.notifications_total} icon={BellRing} />
        <StatCard label="Acknowledged" value={s?.acknowledged} icon={ShieldCheck} tone="green" />
        <StatCard label="Assigned" value={s?.assigned_active} icon={UserCheck} />
        <StatCard label="In progress" value={s?.in_progress} icon={Activity} />
        <StatCard label="Resolved / closed" value={s?.resolved_closed} icon={CheckCircle2} tone="slate" />
      </div>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="font-semibold text-navy-900">Pending acknowledgements</h2>
          <Link to="/responder/notifications" className="text-sm font-semibold text-navy-700 hover:underline">All notifications →</Link>
        </div>
        {pending.loading && !pending.data ? <Spinner /> : pending.data?.data.length
          ? <NotificationList items={pending.data.data} onChanged={reloadAll} />
          : <EmptyState icon={Inbox} title="No pending notifications">New incident notifications for your organisation will appear here in real time.</EmptyState>}
      </section>

      <section>
        <h2 className="mb-2 font-semibold text-navy-900">Open incidents with coordinates</h2>
        <IncidentsMap incidents={map.data?.data || []} linkBase="/responder/incidents" height={380} />
      </section>
    </div>
  );
}
