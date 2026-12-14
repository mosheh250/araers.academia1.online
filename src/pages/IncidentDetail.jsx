import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, ShieldCheck, Phone, Mail, User, MapPin, Clock, MessageSquarePlus, RefreshCw, UserPlus, BellPlus, Trash2,
  History, Image as ImageIcon, BellRing, StickyNote, FlaskConical, RotateCcw,
} from 'lucide-react';
import {
  ACCIDENT_TYPES, CONTACT_TYPES, INCIDENT_STATUSES, LOCATION_SOURCES, NOTIFICATION_CHANNELS, REPORTER_TYPES,
  RESPONDER_SETTABLE_STATUSES, STATUS_TRANSITIONS, STATUSES_REQUIRING_COMMENT, labelFor, statusMeta,
} from '@shared/constants.js';
import { useApi } from '../hooks/useApi.js';
import { useSocketEvents } from '../hooks/useSocket.js';
import { api, API_BASE, errorMessage } from '../services/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { IncidentLocationMap } from '../components/maps.jsx';
import {
  Alert, AttemptBadge, Badge, EmptyState, Field, Modal, SeverityBadge, SimulatedBadge, Spinner, StatusBadge,
} from '../components/ui.jsx';
import { formatDate, formatDateTime, formatDuration, timeAgo } from '../utils/format.js';

function Section({ title, icon: Icon, children, actions }) {
  return (
    <section className="card">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
        <h2 className="flex items-center gap-2 font-semibold text-navy-900"><Icon className="h-4 w-4 text-slate-500" aria-hidden /> {title}</h2>
        {actions}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

const Item = ({ label, children }) => (
  <div><dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-0.5 text-sm text-slate-900">{children ?? '—'}</dd></div>
);

export default function IncidentDetail({ scope }) {
  const { id } = useParams();
  const isAdmin = scope === 'admin';
  const base = isAdmin ? '/admin' : '/responder';
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, loading, reload } = useApi(`${base}/incidents/${id}`);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});

  useSocketEvents({ 'incident:updated': (p) => String(p.incidentId) === String(id) && reload({ silent: true }) });
  const contacts = useApi('/admin/contacts/active', undefined, { enabled: isAdmin });

  const incident = data?.incident;
  const myNotification = !isAdmin ? data?.notifications?.[0] : null;

  const allowedTargets = useMemo(() => {
    if (!incident) return [];
    const t = STATUS_TRANSITIONS[incident.status] || [];
    return t.filter((s) => isAdmin || RESPONDER_SETTABLE_STATUSES.includes(s));
  }, [incident, isAdmin]);

  const timeline = useMemo(() => {
    if (!data) return [];
    return [
      ...data.history.map((h) => ({ ...h, kind: 'status', at: h.created_at })),
      ...data.notes.map((n) => ({ ...n, kind: 'note', at: n.created_at })),
    ].sort((a, b) => new Date(a.at) - new Date(b.at));
  }, [data]);

  if (loading && !data) return <Spinner />;
  if (error) {
    return (
      <div>
        <Link to={`${base}/incidents`} className="btn-ghost mb-4"><ArrowLeft className="h-4 w-4" /> Back</Link>
        <Alert type="error">{error}</Alert>
      </div>
    );
  }

  const run = async (fn, success) => {
    setBusy(true);
    try {
      await fn();
      if (success) toast(success, 'success');
      setModal(null);
      setForm({});
      await reload({ silent: true });
    } catch (err) {
      toast(errorMessage(err), 'error', 8000);
    } finally {
      setBusy(false);
    }
  };

  const acknowledge = () => run(() => api.post(`/responder/notifications/${myNotification.id}/acknowledge`, { note: form.note }), 'Notification acknowledged.');
  const updateStatus = () => run(() => api.put(`${base}/incidents/${id}/status`, { status: form.status, comment: form.comment }), 'Status updated.');
  const addNote = () => run(() => api.post(`${base}/incidents/${id}/notes`, { note: form.note }), 'Follow-up note recorded.');
  const assign = () => run(() => api.post(`/admin/incidents/${id}/assign`, { contactId: form.contactId, note: form.note }), 'Contact assigned and notified.');
  const notify = () => run(() => api.post(`/admin/incidents/${id}/notify`, { contactIds: form.contactIds || [] }), 'Notifications created.');
  const toggleSimulated = () => run(() => api.patch(`/admin/incidents/${id}`, { isSimulated: !incident.is_simulated }), 'Incident updated.');
  const retry = (attemptId) => run(async () => {
    const { data: r } = await api.post(`/admin/notifications/attempts/${attemptId}/retry`);
    toast(`Retry result: ${r.outcome?.status}${r.outcome?.error ? ` (${r.outcome.error})` : ''}`, r.outcome?.status === 'sent' ? 'success' : 'info', 8000);
  });
  const remove = () => run(async () => {
    await api.delete(`/admin/incidents/${id}`);
    navigate('/admin/incidents', { replace: true });
  }, 'Incident deleted.');

  const loc = data.location;
  const notifiedIds = new Set(data.notifications.map((n) => n.contact_id));
  const commentRequired = STATUSES_REQUIRING_COMMENT.includes(form.status);

  return (
    <div className="space-y-6">
      <div>
        <Link to={`${base}/incidents`} className="btn-ghost btn-sm mb-3 -ml-2"><ArrowLeft className="h-4 w-4" /> All incidents</Link>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-xl font-bold text-navy-900 sm:text-2xl">{incident.reference}</h1>
              <StatusBadge status={incident.status} />
              <SeverityBadge severity={incident.injury_severity} />
              <SimulatedBadge show={!!incident.is_simulated} />
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {labelFor(ACCIDENT_TYPES, incident.accident_type)} · submitted {formatDateTime(incident.submitted_at)} ({timeAgo(incident.submitted_at)})
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {myNotification && !myNotification.acknowledged_at && (
              <button type="button" className="btn-success btn-lg" onClick={() => { setForm({}); setModal('ack'); }}>
                <ShieldCheck className="h-5 w-5" /> Acknowledge notification
              </button>
            )}
            {allowedTargets.length > 0 && <button type="button" className="btn-primary" onClick={() => { setForm({ status: allowedTargets[0] }); setModal('status'); }}><RefreshCw className="h-4 w-4" /> Update status</button>}
            <button type="button" className="btn-secondary" onClick={() => { setForm({}); setModal('note'); }}><MessageSquarePlus className="h-4 w-4" /> Add follow-up</button>
            {isAdmin && <button type="button" className="btn-secondary" onClick={() => { setForm({}); setModal('assign'); }}><UserPlus className="h-4 w-4" /> Assign</button>}
            {isAdmin && <button type="button" className="btn-secondary" onClick={() => { setForm({ contactIds: [] }); setModal('notify'); }}><BellPlus className="h-4 w-4" /> Notify contacts</button>}
          </div>
        </div>
      </div>

      {myNotification?.acknowledged_at && (
        <Alert type="success">Your organisation acknowledged this notification {formatDateTime(myNotification.acknowledged_at)}{myNotification.acknowledged_by_name ? ` (${myNotification.acknowledged_by_name})` : ''}.</Alert>
      )}
      {!isAdmin && data.otherContactsAcknowledged > 0 && (
        <Alert type="info">{data.otherContactsAcknowledged} other designated contact(s) have also acknowledged this incident.</Alert>
      )}
      {isAdmin && data.notifications.length === 0 && (
        <Alert type="warning" title="No response contact has been notified">Use "Notify contacts" or "Assign" to route this incident to a designated contact.</Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Section title="Accident details" icon={Clock}>
            <dl className="grid gap-4 sm:grid-cols-3">
              <Item label="Type">{labelFor(ACCIDENT_TYPES, incident.accident_type)}</Item>
              <Item label="Date">{formatDate(incident.accident_date)}</Item>
              <Item label="Time">{incident.accident_time ? String(incident.accident_time).slice(0, 5) : 'Not stated'}</Item>
              <Item label="Vehicles involved">{incident.vehicles_involved ?? 'Not stated'}</Item>
              <Item label="Estimated victims">{incident.estimated_victims ?? 'Not stated'}</Item>
              <Item label="Injury severity (reported)"><SeverityBadge severity={incident.injury_severity} /></Item>
            </dl>
            <div className="mt-4 space-y-3">
              <Item label="Description"><p className="whitespace-pre-wrap">{incident.description || 'No description provided.'}</p></Item>
              {incident.additional_info && <Item label="Additional information"><p className="whitespace-pre-wrap">{incident.additional_info}</p></Item>}
            </div>
          </Section>

          <Section title="Location" icon={MapPin}>
            <dl className="grid gap-4 sm:grid-cols-3">
              <Item label="District">{loc?.district}</Item>
              <Item label="City / town">{loc?.city_town}</Item>
              <Item label="Road">{loc?.road_name}</Item>
              <Item label="Landmark">{loc?.landmark}</Item>
              <Item label="Source">{labelFor(LOCATION_SOURCES, loc?.source)}</Item>
              <Item label="Confirmed by reporter">{loc?.confirmed_by_reporter ? 'Yes' : 'No'}</Item>
              {loc?.latitude != null && <Item label="Coordinates"><span className="font-mono">{Number(loc.latitude).toFixed(6)}, {Number(loc.longitude).toFixed(6)}</span></Item>}
              {loc?.accuracy_m && <Item label="GPS accuracy">≈ {Math.round(loc.accuracy_m)} m</Item>}
            </dl>
            {loc?.directions && <div className="mt-4"><Item label="Directions">{loc.directions}</Item></div>}
            <div className="mt-4">
              {loc?.latitude != null
                ? <IncidentLocationMap location={loc} />
                : <Alert type="warning">No coordinates were provided. Use the description above to locate the accident.</Alert>}
            </div>
          </Section>

          {data.attachments.length > 0 && (
            <Section title={`Photos (${data.attachments.length})`} icon={ImageIcon}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {data.attachments.map((a) => (
                  <a key={a.id} href={`${API_BASE}/files/attachments/${a.id}`} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-slate-200">
                    <img src={`${API_BASE}/files/attachments/${a.id}`} alt={a.original_name || 'Accident photo'} className="aspect-square w-full object-cover" loading="lazy" />
                  </a>
                ))}
              </div>
            </Section>
          )}

          <Section title="Timeline & follow-up" icon={History}>
            {timeline.length === 0 ? <EmptyState title="No history" /> : (
              <ol className="relative space-y-5 border-l-2 border-slate-200 pl-5">
                {timeline.map((t) => (
                  <li key={`${t.kind}-${t.id}`} className="relative">
                    <span className={`absolute -left-[29px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full ring-4 ring-white ${t.kind === 'note' ? 'bg-sky-600' : t.from_status !== t.to_status ? 'bg-navy-700' : 'bg-slate-400'}`} aria-hidden />
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      {t.kind === 'note' ? (
                        <Badge tone="blue" icon={StickyNote}>Follow-up note</Badge>
                      ) : t.from_status !== t.to_status ? (
                        <>
                          {t.from_status && <><StatusBadge status={t.from_status} /><span className="text-slate-400">→</span></>}
                          <StatusBadge status={t.to_status} />
                        </>
                      ) : <Badge>Event</Badge>}
                      <span className="text-xs text-slate-500">{formatDateTime(t.at, { second: '2-digit' })}</span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-600">{t.kind === 'note' ? t.author_label : t.actor_label}</p>
                    {(t.comment || t.note) && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{t.comment || t.note}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>

        <div className="space-y-6">
          <Section title="Reporter" icon={User}>
            {incident.reporter_anonymised_at ? (
              <Alert type="info">Reporter personal data was anonymised on {formatDateTime(incident.reporter_anonymised_at)} under the retention policy.</Alert>
            ) : (
              <dl className="space-y-3">
                <Item label="Name">{incident.reporter_name}</Item>
                <Item label="Reporter type">{labelFor(REPORTER_TYPES, incident.reporter_type)}</Item>
                <Item label="Phone">{incident.reporter_phone ? <a href={`tel:${incident.reporter_phone}`} className="inline-flex items-center gap-1 font-semibold text-navy-800 underline"><Phone className="h-4 w-4" /> {incident.reporter_phone}</a> : null}</Item>
                {incident.reporter_email && <Item label="Email"><a href={`mailto:${incident.reporter_email}`} className="inline-flex items-center gap-1 text-navy-800 underline"><Mail className="h-4 w-4" /> {incident.reporter_email}</a></Item>}
              </dl>
            )}
            <p className="mt-3 text-xs text-slate-500">Confidential. Use only to coordinate this incident.</p>
          </Section>

          <Section title={isAdmin ? `Notifications (${data.notifications.length})` : 'Our notification'} icon={BellRing}>
            {data.notifications.length === 0 ? <p className="text-sm text-slate-600">{isAdmin ? 'No notifications created.' : 'Your organisation was assigned this incident directly.'}</p> : (
              <ul className="space-y-4">
                {data.notifications.map((n) => (
                  <li key={n.id} className="rounded-lg border border-slate-200 p-3">
                    <p className="text-sm font-semibold text-navy-900">{n.organisation}</p>
                    <p className="text-xs text-slate-500">{labelFor(CONTACT_TYPES, n.contact_type)} · created {formatDateTime(n.created_at)}</p>
                    <div className="mt-2">
                      {n.acknowledged_at
                        ? <Badge tone="green" icon={ShieldCheck}>Acknowledged {formatDateTime(n.acknowledged_at)}</Badge>
                        : <Badge tone="amber" icon={Clock}>Not acknowledged</Badge>}
                      {n.acknowledged_at && <p className="mt-1 text-xs text-slate-600">By {n.acknowledged_by_name || 'deleted user'} · {formatDuration((new Date(n.acknowledged_at) - new Date(incident.submitted_at)) / 60000)} after submission{n.ack_note ? ` · "${n.ack_note}"` : ''}</p>}
                    </div>
                    <ul className="mt-2 space-y-1.5">
                      {(n.attempts || []).map((a) => (
                        <li key={a.id} className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="w-14 font-medium text-slate-700">{labelFor(NOTIFICATION_CHANNELS, a.channel)}</span>
                          <AttemptBadge status={a.status} />
                          {a.error_message && <span className="text-slate-500">{a.error_message}</span>}
                          {isAdmin && ['failed', 'skipped'].includes(a.status) && a.channel !== 'in_app' && (
                            <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => retry(a.id)}><RotateCcw className="h-3.5 w-3.5" /> Retry</button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {data.assignments.length > 0 && (
            <Section title="Assignments" icon={UserPlus}>
              <ul className="space-y-2 text-sm">
                {data.assignments.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{a.organisation}</span>
                    <Badge tone={a.status === 'accepted' || a.status === 'completed' ? 'green' : 'blue'}>{a.status}</Badge>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {isAdmin && (
            <Section title="Record management" icon={FlaskConical}>
              <div className="space-y-3">
                <button type="button" className="btn-secondary w-full" onClick={toggleSimulated} disabled={busy}>
                  <FlaskConical className="h-4 w-4" /> {incident.is_simulated ? 'Mark as NOT simulated' : 'Mark as simulated'}
                </button>
                {incident.status === 'closed' && (
                  <button type="button" className="btn-danger w-full" onClick={() => setModal('delete')}><Trash2 className="h-4 w-4" /> Delete incident permanently</button>
                )}
                {incident.submitted_ip && <p className="text-xs text-slate-500">Submitted from IP {incident.submitted_ip}</p>}
              </div>
            </Section>
          )}
        </div>
      </div>

      {/* ---------------- modals ---------------- */}
      <Modal open={modal === 'ack'} onClose={() => setModal(null)} title="Acknowledge notification"
        footer={<><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="button" className="btn-success" disabled={busy} onClick={acknowledge}><ShieldCheck className="h-4 w-4" /> Acknowledge</button></>}>
        <p className="text-sm text-slate-700">Acknowledging records that <strong>your organisation has received and seen</strong> this notification. It is recorded with your name and the time.</p>
        <Field label="Note" htmlFor="ack-note" className="mt-4">
          <textarea id="ack-note" className="input" rows={3} maxLength={500} value={form.note || ''} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g. Received, contacting the reporter" />
        </Field>
      </Modal>

      <Modal open={modal === 'status'} onClose={() => setModal(null)} title="Update incident status"
        footer={<><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="button" className="btn-primary" disabled={busy || (commentRequired && !form.comment?.trim())} onClick={updateStatus}>Save status</button></>}>
        <p className="mb-3 text-sm text-slate-600">Current status: <StatusBadge status={incident.status} /></p>
        <Field label="New status" htmlFor="new-status" required>
          <select id="new-status" className="input" value={form.status || ''} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            {allowedTargets.map((s) => <option key={s} value={s}>{statusMeta(s).label}</option>)}
          </select>
        </Field>
        {form.status && <p className="hint">{INCIDENT_STATUSES.find((s) => s.value === form.status)?.description}</p>}
        <Field label="Comment" htmlFor="status-comment" required={commentRequired} className="mt-4">
          <textarea id="status-comment" className="input" rows={3} maxLength={1000} value={form.comment || ''} onChange={(e) => setForm({ ...form, comment: e.target.value })} placeholder={commentRequired ? 'Required: describe the outcome' : 'Optional'} />
        </Field>
        <p className="mt-3 text-xs text-slate-500">Only record what has actually happened. Status changes are recorded permanently in the incident history.</p>
      </Modal>

      <Modal open={modal === 'note'} onClose={() => setModal(null)} title="Record follow-up information"
        footer={<><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="button" className="btn-primary" disabled={busy || !(form.note?.trim().length > 1)} onClick={addNote}>Save note</button></>}>
        <Field label="Follow-up note" htmlFor="note" required>
          <textarea id="note" className="input" rows={4} maxLength={2000} value={form.note || ''} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="e.g. Called the reporter; casualties taken to hospital by bystanders." />
        </Field>
      </Modal>

      <Modal open={modal === 'assign'} onClose={() => setModal(null)} title="Assign to a response contact"
        footer={<><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="button" className="btn-primary" disabled={busy || !form.contactId} onClick={assign}>Assign & notify</button></>}>
        <Field label="Response contact" htmlFor="assign-contact" required>
          <select id="assign-contact" className="input" value={form.contactId || ''} onChange={(e) => setForm({ ...form, contactId: Number(e.target.value) })}>
            <option value="">Select…</option>
            {contacts.data?.data.map((c) => <option key={c.id} value={c.id}>{c.organisation} ({labelFor(CONTACT_TYPES, c.contact_type)}{c.district ? `, ${c.district}` : ''})</option>)}
          </select>
        </Field>
        <Field label="Note" htmlFor="assign-note" className="mt-4">
          <textarea id="assign-note" className="input" rows={2} value={form.note || ''} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </Field>
      </Modal>

      <Modal open={modal === 'notify'} onClose={() => setModal(null)} title="Notify additional contacts"
        footer={<><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="button" className="btn-primary" disabled={busy || !form.contactIds?.length} onClick={notify}>Create notifications</button></>}>
        <p className="mb-3 text-sm text-slate-600">Select contacts to notify. Contacts already notified are disabled.</p>
        <ul className="max-h-72 space-y-2 overflow-y-auto">
          {contacts.data?.data.map((c) => (
            <li key={c.id}>
              <label className={`flex items-center gap-3 rounded-lg border p-2 text-sm ${notifiedIds.has(c.id) ? 'opacity-50' : ''}`}>
                <input type="checkbox" disabled={notifiedIds.has(c.id)} checked={form.contactIds?.includes(c.id) || notifiedIds.has(c.id)}
                  onChange={(e) => setForm({ ...form, contactIds: e.target.checked ? [...(form.contactIds || []), c.id] : form.contactIds.filter((x) => x !== c.id) })} />
                <span>{c.organisation} <span className="text-slate-500">({labelFor(CONTACT_TYPES, c.contact_type)}{c.district ? `, ${c.district}` : ''})</span>{notifiedIds.has(c.id) && ' · already notified'}</span>
              </label>
            </li>
          ))}
        </ul>
      </Modal>

      <Modal open={modal === 'delete'} onClose={() => setModal(null)} title="Delete incident" size="sm"
        footer={<><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="button" className="btn-danger" disabled={busy} onClick={remove}>Delete permanently</button></>}>
        <p className="text-sm text-slate-700">This permanently deletes {incident.reference}, its location, photos, notifications and history. The audit log keeps a record of the deletion. This cannot be undone.</p>
      </Modal>
    </div>
  );
}
