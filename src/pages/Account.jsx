import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, errorMessage, fieldErrors } from '../services/api.js';
import { Alert, Field, PageHeader } from '../components/ui.jsx';
import { formatDateTime } from '../utils/format.js';

export default function Account() {
  const { user } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [state, setState] = useState({ busy: false, ok: false, error: '', fields: {} });

  const submit = async (e) => {
    e.preventDefault();
    if (form.newPassword !== form.confirm) { setState({ busy: false, ok: false, error: 'The new passwords do not match.', fields: {} }); return; }
    setState({ busy: true, ok: false, error: '', fields: {} });
    try {
      await api.put('/auth/password', { currentPassword: form.currentPassword, newPassword: form.newPassword });
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
      setState({ busy: false, ok: true, error: '', fields: {} });
    } catch (err) {
      setState({ busy: false, ok: false, error: errorMessage(err), fields: fieldErrors(err) });
    }
  };

  return (
    <div className="max-w-2xl">
      <PageHeader title="My account" />
      <div className="card card-pad">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-slate-500">Name</dt><dd className="font-medium">{user.fullName}</dd></div>
          <div><dt className="text-slate-500">Email</dt><dd className="font-medium">{user.email}</dd></div>
          <div><dt className="text-slate-500">Role</dt><dd className="font-medium">{user.role === 'admin' ? 'Administrator' : 'Response contact'}</dd></div>
          {user.contactOrganisation && <div><dt className="text-slate-500">Organisation</dt><dd className="font-medium">{user.contactOrganisation}</dd></div>}
          <div><dt className="text-slate-500">Last sign-in</dt><dd className="font-medium">{formatDateTime(user.lastLoginAt)}</dd></div>
        </dl>
      </div>
      <form onSubmit={submit} className="card card-pad mt-6 space-y-4">
        <h2 className="flex items-center gap-2 font-semibold text-navy-900"><KeyRound className="h-5 w-5" /> Change password</h2>
        {state.ok && <Alert type="success">Password changed. Other sessions have been signed out.</Alert>}
        {state.error && <Alert type="error">{state.error}</Alert>}
        <Field label="Current password" htmlFor="cp" required>
          <input id="cp" type="password" autoComplete="current-password" className="input" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} />
        </Field>
        <Field label="New password" htmlFor="np" required error={state.fields.newPassword} hint="At least 10 characters, with upper- and lowercase letters and a number">
          <input id="np" type="password" autoComplete="new-password" className="input" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} />
        </Field>
        <Field label="Confirm new password" htmlFor="np2" required>
          <input id="np2" type="password" autoComplete="new-password" className="input" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
        </Field>
        <button type="submit" className="btn-primary" disabled={state.busy || !form.currentPassword || !form.newPassword}>{state.busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </div>
  );
}
