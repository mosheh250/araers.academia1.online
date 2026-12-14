import { useEffect, useState } from 'react';
import { Save, ShieldOff, Mail, MessageSquare, Monitor } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { api, errorMessage } from '../../services/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Alert, Badge, Modal, PageHeader, Spinner, Toggle } from '../../components/ui.jsx';
import { formatDateTime } from '../../utils/format.js';

const LABELS = {
  site_name: 'Platform name',
  pilot_notice: 'Pilot / limitation notice',
  emergency_numbers: 'Official emergency numbers shown to reporters',
  contact_email: 'Public contact email',
  contact_phone: 'Public contact phone',
  default_simulated: 'Pre-mark new reports as simulated (pilot mode)',
  public_tracking_enabled: 'Allow public incident tracking',
  fallback_notify_all: 'Notify all active contacts when no contact covers the district',
  location_update_window_minutes: 'Minutes a reporter may add/refine the location after submitting',
  retention_days: 'Retention period (days) before reporter data on closed incidents is anonymised',
};

export default function AdminSettings() {
  const toast = useToast();
  const { data, error, loading, reload } = useApi('/admin/settings');
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [retention, setRetention] = useState(null);

  useEffect(() => {
    if (data) setValues(Object.fromEntries(data.settings.map((s) => [s.key, s.value])));
  }, [data]);

  if (loading && !data) return <Spinner />;
  if (error) return <Alert type="error">{error}</Alert>;

  const save = async () => {
    setBusy(true);
    try {
      const { data: r } = await api.put('/admin/settings', { settings: values });
      toast(r.changed.length ? `Saved: ${r.changed.length} setting(s) changed.` : 'No changes to save.', 'success');
      reload({ silent: true });
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const previewRetention = async () => {
    try {
      const { data: r } = await api.post('/admin/retention/run', null, { params: { dryRun: true } });
      setRetention(r);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };
  const runRetention = async () => {
    setBusy(true);
    try {
      const { data: r } = await api.post('/admin/retention/run');
      toast(`Anonymised reporter data on ${r.affected} incident(s).`, 'success');
      setRetention(null);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const ch = data.channels;
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="System settings" actions={<button type="button" className="btn-primary" disabled={busy} onClick={save}><Save className="h-4 w-4" /> Save settings</button>} />

      <section className="card card-pad">
        <h2 className="font-semibold text-navy-900">Notification channels</h2>
        <p className="mt-1 text-sm text-slate-600">Channels are configured with provider credentials in the server's root <code>.env</code> file and are never exposed to the browser.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Badge tone="green" icon={Monitor}>In-app: always on</Badge>
          <Badge tone={ch.email ? 'green' : 'slate'} icon={Mail}>Email (SMTP): {ch.email ? 'configured' : 'not configured'}</Badge>
          <Badge tone={ch.sms ? 'green' : 'slate'} icon={MessageSquare}>SMS: {ch.sms ? `configured (${ch.smsProvider})` : 'not configured'}</Badge>
        </div>
      </section>

      <section className="card card-pad space-y-5">
        <h2 className="font-semibold text-navy-900">Platform settings</h2>
        {data.settings.map((s) => (
          <div key={s.key}>
            {s.type === 'boolean' ? (
              <Toggle id={s.key} checked={values[s.key]} onChange={(v) => setValues({ ...values, [s.key]: v })} label={LABELS[s.key] || s.key} description={s.description} />
            ) : (
              <>
                <label htmlFor={s.key} className="label">{LABELS[s.key] || s.key}</label>
                {s.type === 'text' ? (
                  <textarea id={s.key} rows={3} className="input" value={values[s.key] ?? ''} onChange={(e) => setValues({ ...values, [s.key]: e.target.value })} />
                ) : (
                  <input id={s.key} type={s.type === 'number' ? 'number' : 'text'} min={s.type === 'number' ? 0 : undefined} className="input" value={values[s.key] ?? ''}
                    onChange={(e) => setValues({ ...values, [s.key]: s.type === 'number' ? e.target.value : e.target.value })} />
                )}
                <p className="hint">{s.description}{s.isPublic ? ' · shown publicly' : ''} · updated {formatDateTime(s.updatedAt)}</p>
              </>
            )}
          </div>
        ))}
      </section>

      <section className="card card-pad">
        <h2 className="font-semibold text-navy-900">Data retention</h2>
        <p className="mt-1 text-sm text-slate-600">
          Removes reporter name, phone, email and IP address from <strong>closed</strong> incidents older than the retention period. Incident facts, locations and history are kept for reporting. This cannot be undone.
        </p>
        <button type="button" className="btn-secondary mt-3" onClick={previewRetention}><ShieldOff className="h-4 w-4" /> Preview retention run</button>
      </section>

      <Modal open={!!retention} onClose={() => setRetention(null)} title="Run data retention" size="sm"
        footer={<><button type="button" className="btn-secondary" onClick={() => setRetention(null)}>Cancel</button><button type="button" className="btn-danger" disabled={busy || !retention?.affected} onClick={runRetention}>Anonymise {retention?.affected} incident(s)</button></>}>
        <p className="text-sm text-slate-700">{retention?.affected
          ? `${retention.affected} closed incident(s) older than ${retention.retentionDays} days will have reporter personal data removed.`
          : `No closed incidents are older than ${retention?.retentionDays} days. Nothing to anonymise.`}</p>
      </Modal>
    </div>
  );
}
