import { useState } from 'react';
import { Inbox } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { useSocketEvents } from '../../hooks/useSocket.js';
import NotificationList from '../../components/NotificationList.jsx';
import { Alert, EmptyState, PageHeader, Pagination, Spinner } from '../../components/ui.jsx';

const TABS = [
  { value: 'pending', label: 'Pending' },
  { value: 'acknowledged', label: 'Acknowledged' },
  { value: 'all', label: 'All' },
];

export default function ResponderNotifications() {
  const [filter, setFilter] = useState('pending');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi('/responder/notifications', { filter, page });
  useSocketEvents({ 'notification:new': () => reload({ silent: true }), 'incident:updated': () => reload({ silent: true }) });

  return (
    <div>
      <PageHeader title="Notifications" subtitle="Incident notifications sent to your organisation." />
      <div className="mb-4 inline-flex rounded-lg border border-slate-200 bg-white p-1" role="tablist">
        {TABS.map((t) => (
          <button key={t.value} type="button" role="tab" aria-selected={filter === t.value}
            className={`rounded-md px-4 py-1.5 text-sm font-medium ${filter === t.value ? 'bg-navy-800 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
            onClick={() => { setFilter(t.value); setPage(1); }}>
            {t.label}
          </button>
        ))}
      </div>
      {error && <Alert type="error" className="mb-4">{error}</Alert>}
      <div className="card overflow-hidden">
        {loading && !data ? <Spinner /> : data?.data.length ? (
          <>
            <NotificationList items={data.data} onChanged={() => reload({ silent: true })} />
            <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />
          </>
        ) : <EmptyState icon={Inbox} title="Nothing here">No {filter === 'all' ? '' : filter} notifications.</EmptyState>}
      </div>
    </div>
  );
}
