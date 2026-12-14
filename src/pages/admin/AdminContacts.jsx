import { useState } from 'react';
import { Building2, Plus, Pencil, Trash2, Search, Globe, Mail, MessageSquare, Monitor } from 'lucide-react';
import { CONTACT_TYPES, UGANDA_DISTRICTS, labelFor } from '@shared/constants.js';
import { useApi } from '../../hooks/useApi.js';
import { useDebounced } from '../../hooks/useDebounced.js';
import { api, errorMessage, fieldErrors } from '../../services/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Alert, Badge, EmptyState, Field, Modal, PageHeader, Spinner, Toggle } from '../../components/ui.jsx';

const blank = {
  organisation: '', contactType: 'hospital', contactPerson: '', phone: '', email: '', district: '', address: '',
  coverageScope: 'districts', coverageDistricts: [], notifyInApp: true, notifyEmail: false, notifySms: false, isActive: true, notes: '',
};

export default function AdminContacts() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const dq = useDebounced(q);
  const { data, error, loading, reload } = useApi('/admin/contacts', { q: dq || undefined, type: type || undefined });
  const settings = useApi('/admin/settings');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blank);
  const [districtInput, setDistrictInput] = useState('');
  const [errs, setErrs] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const channels = settings.data?.channels;

  const openNew = () => { setForm(blank); setErrs({}); setFormError(''); setDistrictInput(''); setEditing('new'); };
  const openEdit = (c) => {
    setForm({
      organisation: c.organisation, contactType: c.contact_type, contactPerson: c.contact_person || '', phone: c.phone || '', email: c.email || '',
      district: c.district || '', address: c.address || '', coverageScope: c.coverage_scope, coverageDistricts: c.coverage_districts || [],
      notifyInApp: !!c.notify_in_app, notifyEmail: !!c.notify_email, notifySms: !!c.notify_sms, isActive: !!c.is_active, notes: c.notes || '',
    });
    setErrs({}); setFormError(''); setDistrictInput(''); setEditing(c);
  };

  const addDistrict = () => {
    const d = districtInput.trim();
    if (d && !form.coverageDistricts.some((x) => x.toLowerCase() === d.toLowerCase())) setForm({ ...form, coverageDistricts: [...form.coverageDistricts, d] });
    setDistrictInput('');
  };

  const save = async () => {
    setBusy(true); setErrs({}); setFormError('');
    try {
      if (editing === 'new') await api.post('/admin/contacts', form);
      else await api.put(`/admin/contacts/${editing.id}`, form);
      toast(editing === 'new' ? 'Response contact created.' : 'Response contact updated.', 'success');
      setEditing(null);
      reload({ silent: true });
    } catch (err) {
      setErrs(fieldErrors(err));
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api.delete(`/admin/contacts/${toDelete.id}`);
      toast('Contact deleted.', 'success');
      setToDelete(null);
      reload({ silent: true });
    } catch (err) {
      toast(errorMessage(err), 'error', 8000);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="Response contacts" subtitle="Designated organisations that receive incident notifications, and the districts they cover."
        actions={<button type="button" className="btn-primary" onClick={openNew}><Plus className="h-4 w-4" /> New contact</button>} />

      {channels && (!channels.email || !channels.sms) && (
        <Alert type="info" className="mb-4">
          {!channels.email && 'Email is not configured on the server (EMAIL_HOST). '}{!channels.sms && 'SMS is not configured (SMS_PROVIDER). '}
          Attempts on unconfigured channels are recorded as "skipped", never as sent.
        </Alert>
      )}

      <div className="card mb-4 grid gap-2 p-3 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input className="input pl-9" placeholder="Search organisation, person or district" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search contacts" />
        </div>
        <select className="input" value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by type">
          <option value="">All types</option>
          {CONTACT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </div>

      {error && <Alert type="error" className="mb-4">{error}</Alert>}
      {loading && !data ? <Spinner /> : !data?.data.length ? <div className="card"><EmptyState icon={Building2} title="No response contacts">Add the hospitals, police desks and ambulance contacts taking part in the pilot.</EmptyState></div> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.data.map((c) => (
            <div key={c.id} className={`card card-pad flex flex-col ${c.is_active ? '' : 'opacity-70'}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-navy-900">{c.organisation}</p>
                  <p className="text-xs text-slate-500">{labelFor(CONTACT_TYPES, c.contact_type)}{c.contact_person ? ` · ${c.contact_person}` : ''}</p>
                </div>
                {c.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Inactive</Badge>}
              </div>
              <div className="mt-3 space-y-1 text-sm text-slate-700">
                {c.phone && <p>{c.phone}</p>}
                {c.email && <p className="break-all">{c.email}</p>}
                <p className="flex items-start gap-1 text-xs">
                  {c.coverage_scope === 'all' ? <><Globe className="h-3.5 w-3.5" /> Nationwide coverage</> : <>Covers: {c.coverage_districts.join(', ') || c.district || 'none'}</>}
                </p>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {!!c.notify_in_app && <Badge icon={Monitor}>In-app</Badge>}
                {!!c.notify_email && <Badge icon={Mail}>Email</Badge>}
                {!!c.notify_sms && <Badge icon={MessageSquare}>SMS</Badge>}
              </div>
              <p className="mt-3 text-xs text-slate-500">{c.user_count} user account(s) · {c.notification_count} notification(s) · {c.acknowledged_count} acknowledged</p>
              <div className="mt-auto flex gap-2 pt-4">
                <button type="button" className="btn-secondary btn-sm" onClick={() => openEdit(c)}><Pencil className="h-4 w-4" /> Edit</button>
                <button type="button" className="btn-ghost btn-sm text-alert-700" onClick={() => setToDelete(c)}><Trash2 className="h-4 w-4" /> Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'New response contact' : 'Edit response contact'} size="lg"
        footer={<><button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button><button type="button" className="btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></>}>
        <div className="space-y-4">
          {formError && <Alert type="error">{formError}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Organisation / desk name" htmlFor="c-org" required error={errs.organisation} className="sm:col-span-2"><input id="c-org" className="input" value={form.organisation} onChange={(e) => setForm({ ...form, organisation: e.target.value })} /></Field>
            <Field label="Type" htmlFor="c-type" required>
              <select id="c-type" className="input" value={form.contactType} onChange={(e) => setForm({ ...form, contactType: e.target.value })}>
                {CONTACT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </Field>
            <Field label="Contact person" htmlFor="c-person"><input id="c-person" className="input" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} /></Field>
            <Field label="Phone" htmlFor="c-phone" error={errs.phone} hint="Required for SMS"><input id="c-phone" type="tel" className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Email" htmlFor="c-email" error={errs.email} hint="Required for email notifications"><input id="c-email" type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Home district" htmlFor="c-district"><input id="c-district" list="c-districts" className="input" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} /></Field>
            <Field label="Address" htmlFor="c-addr"><input id="c-addr" className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          </div>
          <datalist id="c-districts">{UGANDA_DISTRICTS.map((d) => <option key={d} value={d} />)}</datalist>

          <fieldset className="rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-800">Coverage (which incidents notify this contact)</legend>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm"><input type="radio" checked={form.coverageScope === 'districts'} onChange={() => setForm({ ...form, coverageScope: 'districts' })} /> Specific districts</label>
              <label className="flex items-center gap-2 text-sm"><input type="radio" checked={form.coverageScope === 'all'} onChange={() => setForm({ ...form, coverageScope: 'all' })} /> Nationwide (every incident)</label>
            </div>
            {form.coverageScope === 'districts' && (
              <div className="mt-3">
                <div className="flex gap-2">
                  <input list="c-districts" className="input" placeholder="Add a district" value={districtInput} onChange={(e) => setDistrictInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addDistrict(); } }} aria-label="Add covered district" />
                  <button type="button" className="btn-secondary" onClick={addDistrict}>Add</button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {form.coverageDistricts.map((d) => (
                    <button key={d} type="button" className="rounded-full bg-navy-50 px-2.5 py-1 text-xs font-medium text-navy-800 hover:bg-navy-100" onClick={() => setForm({ ...form, coverageDistricts: form.coverageDistricts.filter((x) => x !== d) })} aria-label={`Remove ${d}`}>{d} ✕</button>
                  ))}
                  {!form.coverageDistricts.length && <p className="text-xs text-slate-500">The home district is always included.</p>}
                </div>
              </div>
            )}
          </fieldset>

          <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-800">Notification channels</legend>
            <Toggle id="c-inapp" checked={form.notifyInApp} onChange={(v) => setForm({ ...form, notifyInApp: v })} label="In-app (dashboard)" description="Requires a linked user account to view and acknowledge" />
            <Toggle id="c-mail" checked={form.notifyEmail} onChange={(v) => setForm({ ...form, notifyEmail: v })} label="Email" description={channels && !channels.email ? 'Server email is not configured: attempts will be recorded as skipped' : undefined} />
            <Toggle id="c-sms" checked={form.notifySms} onChange={(v) => setForm({ ...form, notifySms: v })} label="SMS" description={channels && !channels.sms ? 'Server SMS is not configured: attempts will be recorded as skipped' : undefined} />
          </fieldset>
          <Field label="Notes" htmlFor="c-notes"><textarea id="c-notes" className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <Toggle id="c-active" checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} label="Active (receives notifications)" />
        </div>
      </Modal>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title="Delete response contact" size="sm"
        footer={<><button type="button" className="btn-secondary" onClick={() => setToDelete(null)}>Cancel</button><button type="button" className="btn-danger" disabled={busy} onClick={remove}>Delete</button></>}>
        <p className="text-sm text-slate-700">Delete <strong>{toDelete?.organisation}</strong>? Contacts with notification history cannot be deleted; deactivate them instead.</p>
      </Modal>
    </div>
  );
}
