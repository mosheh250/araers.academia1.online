import { useState } from 'react';
import { UserPlus, Pencil, Trash2, Users, Search, Lock } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { useDebounced } from '../../hooks/useDebounced.js';
import { api, errorMessage, fieldErrors } from '../../services/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { Alert, Badge, EmptyState, Field, Modal, PageHeader, Pagination, Spinner, Toggle } from '../../components/ui.jsx';
import { formatDateTime } from '../../utils/format.js';

const blank = { fullName: '', email: '', phone: '', role: 'responder', contactId: '', password: '', isActive: true };

export default function AdminUsers() {
  const toast = useToast();
  const { user: me } = useAuth();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, error, loading, reload } = useApi('/admin/users', { q: dq || undefined, role: role || undefined, page });
  const contacts = useApi('/admin/contacts');
  const [editing, setEditing] = useState(null); // null | 'new' | user
  const [form, setForm] = useState(blank);
  const [errs, setErrs] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState(null);

  const openNew = () => { setForm(blank); setErrs({}); setFormError(''); setEditing('new'); };
  const openEdit = (u) => {
    setForm({ fullName: u.full_name, email: u.email, phone: u.phone || '', role: u.role, contactId: u.contact_id || '', password: '', isActive: !!u.is_active });
    setErrs({}); setFormError(''); setEditing(u);
  };

  const save = async () => {
    setBusy(true); setErrs({}); setFormError('');
    try {
      const body = { ...form, contactId: form.role === 'responder' ? form.contactId : '' };
      if (editing === 'new') await api.post('/admin/users', body);
      else await api.put(`/admin/users/${editing.id}`, body);
      toast(editing === 'new' ? 'User created.' : 'User updated.', 'success');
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
      await api.delete(`/admin/users/${toDelete.id}`);
      toast('User deleted.', 'success');
      setToDelete(null);
      reload({ silent: true });
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (u) => {
    try {
      await api.put(`/admin/users/${u.id}`, { isActive: !u.is_active });
      toast(u.is_active ? 'Account deactivated and signed out.' : 'Account activated.', 'success');
      reload({ silent: true });
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  return (
    <div>
      <PageHeader title="Users" subtitle="Administrator and response-contact accounts. There is no public registration."
        actions={<button type="button" className="btn-primary" onClick={openNew}><UserPlus className="h-4 w-4" /> New user</button>} />

      <div className="card mb-4 grid gap-2 p-3 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input className="input pl-9" placeholder="Search name, email or organisation" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search users" />
        </div>
        <select className="input" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} aria-label="Filter by role">
          <option value="">All roles</option><option value="admin">Administrators</option><option value="responder">Response contacts</option>
        </select>
      </div>

      {error && <Alert type="error" className="mb-4">{error}</Alert>}
      <div className="card overflow-hidden">
        {loading && !data ? <Spinner /> : !data?.data.length ? <EmptyState icon={Users} title="No users found" /> : (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Name</th><th>Role</th><th>Organisation</th><th>Status</th><th>Last sign-in</th><th className="text-right">Actions</th></tr></thead>
                <tbody>
                  {data.data.map((u) => (
                    <tr key={u.id}>
                      <td><p className="font-medium">{u.full_name}{u.id === me.id && <span className="text-xs text-slate-500"> (you)</span>}</p><p className="text-xs text-slate-500">{u.email}</p></td>
                      <td><Badge tone={u.role === 'admin' ? 'blue' : 'slate'}>{u.role === 'admin' ? 'Administrator' : 'Response contact'}</Badge></td>
                      <td>{u.contact_organisation || '—'}</td>
                      <td>
                        {u.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Deactivated</Badge>}
                        {u.locked_until && new Date(u.locked_until) > new Date() && <Badge tone="amber" icon={Lock} className="ml-1">Locked</Badge>}
                      </td>
                      <td className="whitespace-nowrap">{formatDateTime(u.last_login_at)}</td>
                      <td className="whitespace-nowrap text-right">
                        <button type="button" className="btn-ghost btn-sm" onClick={() => openEdit(u)}><Pencil className="h-4 w-4" /> Edit</button>
                        {u.id !== me.id && <button type="button" className="btn-ghost btn-sm" onClick={() => toggleActive(u)}>{u.is_active ? 'Deactivate' : 'Activate'}</button>}
                        {u.id !== me.id && <button type="button" className="btn-ghost btn-sm text-alert-700" onClick={() => setToDelete(u)} aria-label={`Delete ${u.full_name}`}><Trash2 className="h-4 w-4" /></button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onChange={setPage} />
          </>
        )}
      </div>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Create user' : 'Edit user'}
        footer={<><button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button><button type="button" className="btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></>}>
        <div className="space-y-4">
          {formError && <Alert type="error">{formError}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="u-name" required error={errs.fullName}><input id="u-name" className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
            <Field label="Email" htmlFor="u-email" required error={errs.email}><input id="u-email" type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Phone" htmlFor="u-phone" error={errs.phone}><input id="u-phone" type="tel" className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Role" htmlFor="u-role" required>
              <select id="u-role" className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} disabled={editing !== 'new' && editing?.id === me.id}>
                <option value="responder">Response contact</option><option value="admin">Administrator</option>
              </select>
            </Field>
            {form.role === 'responder' && (
              <Field label="Linked response contact" htmlFor="u-contact" required error={errs.contactId} className="sm:col-span-2" hint="The user will see incidents notified to this contact">
                <select id="u-contact" className="input" value={form.contactId} onChange={(e) => setForm({ ...form, contactId: e.target.value })}>
                  <option value="">Select…</option>
                  {contacts.data?.data.map((c) => <option key={c.id} value={c.id}>{c.organisation}{c.is_active ? '' : ' (inactive)'}</option>)}
                </select>
              </Field>
            )}
            <Field label={editing === 'new' ? 'Password' : 'New password'} htmlFor="u-pass" required={editing === 'new'} error={errs.password} className="sm:col-span-2"
              hint={editing === 'new' ? 'At least 10 characters with upper- and lowercase letters and a number. Share it securely.' : 'Leave empty to keep the current password. Setting one signs the user out everywhere.'}>
              <input id="u-pass" type="password" autoComplete="new-password" className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
          </div>
          {!(editing !== 'new' && editing?.id === me.id) && <Toggle id="u-active" checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} label="Account active" />}
        </div>
      </Modal>

      <Modal open={!!toDelete} onClose={() => setToDelete(null)} title="Delete user" size="sm"
        footer={<><button type="button" className="btn-secondary" onClick={() => setToDelete(null)}>Cancel</button><button type="button" className="btn-danger" disabled={busy} onClick={remove}>Delete</button></>}>
        <p className="text-sm text-slate-700">Delete <strong>{toDelete?.full_name}</strong>? Incident history keeps their name as recorded. Consider deactivating instead if they may return.</p>
      </Modal>
    </div>
  );
}
