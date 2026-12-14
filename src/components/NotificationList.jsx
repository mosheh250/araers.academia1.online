import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Clock, MapPin, ChevronRight } from 'lucide-react';
import { ACCIDENT_TYPES, labelFor } from '@shared/constants.js';
import { api, errorMessage } from '../services/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { Badge, SeverityBadge, SimulatedBadge, StatusBadge } from './ui.jsx';
import { formatDateTime, locationText, timeAgo } from '../utils/format.js';

/** Responder inbox rows with one-tap acknowledgement. */
export default function NotificationList({ items, onChanged }) {
  const toast = useToast();
  const [busyId, setBusyId] = useState(null);

  const ack = async (n) => {
    setBusyId(n.id);
    try {
      await api.post(`/responder/notifications/${n.id}/acknowledge`, {});
      toast(`${n.reference} acknowledged.`, 'success');
      onChanged?.();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ul className="divide-y divide-slate-100">
      {items.map((n) => (
        <li key={n.id} className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center ${!n.acknowledged_at ? 'bg-amber-50/40' : ''}`}>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link to={`/responder/incidents/${n.incident_id}`} className="font-mono font-semibold text-navy-900 hover:underline">{n.reference}</Link>
              <StatusBadge status={n.status} />
              <SeverityBadge severity={n.injury_severity} />
              <SimulatedBadge show={!!n.is_simulated} />
            </div>
            <p className="mt-1 text-sm text-slate-800">{labelFor(ACCIDENT_TYPES, n.accident_type)}{n.estimated_victims != null ? ` · ${n.estimated_victims} victim(s) est.` : ''}</p>
            <p className="flex items-center gap-1 text-xs text-slate-600"><MapPin className="h-3.5 w-3.5" aria-hidden /> {locationText(n)}</p>
            <p className="mt-1 text-xs text-slate-500">Notified {formatDateTime(n.created_at)} ({timeAgo(n.created_at)}){n.reason === 'assignment' ? ' · assigned by admin' : ''}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {n.acknowledged_at ? (
              <Badge tone="green" icon={ShieldCheck}>Acknowledged {timeAgo(n.acknowledged_at)}</Badge>
            ) : (
              <>
                <Badge tone="amber" icon={Clock}>Pending</Badge>
                <button type="button" className="btn-success btn-sm" disabled={busyId === n.id} onClick={() => ack(n)}>
                  <ShieldCheck className="h-4 w-4" /> {busyId === n.id ? 'Saving…' : 'Acknowledge'}
                </button>
              </>
            )}
            <Link to={`/responder/incidents/${n.incident_id}`} className="btn-secondary btn-sm">Open <ChevronRight className="h-4 w-4" /></Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
