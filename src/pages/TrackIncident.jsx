import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Search, Loader2, Lock, CheckCircle2, Circle } from 'lucide-react';
import { INCIDENT_STATUSES } from '@shared/constants.js';
import { api, errorMessage } from '../services/api.js';
import { Alert, StatusBadge, SimulatedBadge, Field } from '../components/ui.jsx';
import { EmergencyDisclaimer } from '../components/Disclaimer.jsx';
import { formatDateTime } from '../utils/format.js';

const PROGRESS = INCIDENT_STATUSES.filter((s) => s.value !== 'under_review').map((s) => s.value);

export default function TrackIncident() {
  const params = useParams();
  const navigate = useNavigate();
  const [reference, setReference] = useState(params.reference || '');
  const [phone4, setPhone4] = useState(() => {
    try {
      const last = JSON.parse(sessionStorage.getItem('raers_last_report') || 'null');
      return last?.reference === params.reference ? last.phoneLast4 || '' : '';
    } catch { return ''; }
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const lookup = async (e) => {
    e?.preventDefault();
    const ref = reference.trim().toUpperCase();
    if (!/^RAERS-\d{4}-\d{6}$/.test(ref)) { setError('Enter the reference in the format RAERS-2026-000001.'); return; }
    if (!/^\d{4}$/.test(phone4)) { setError('Enter the last 4 digits of the phone number used when reporting.'); return; }
    setBusy(true);
    setError('');
    try {
      const { data } = await api.get(`/incidents/track/${encodeURIComponent(ref)}`, { params: { phone4 } });
      setResult(data);
      if (params.reference !== ref) navigate(`/track/${ref}`, { replace: true });
    } catch (err) {
      setResult(null);
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (params.reference && phone4) lookup();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const reached = new Set(result?.timeline.map((t) => t.status));
  const currentIdx = result ? PROGRESS.indexOf(result.status) : -1;

  return (
    <div className="container-page max-w-2xl py-8 sm:py-12">
      <h1 className="text-2xl font-bold text-navy-900 sm:text-3xl">Track an incident</h1>
      <p className="mt-1 text-sm text-slate-600">Check the status of a report you submitted.</p>

      <form onSubmit={lookup} className="card card-pad mt-6 space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Incident reference" htmlFor="ref" required className="sm:col-span-2">
            <input id="ref" className="input font-mono uppercase" placeholder="RAERS-2026-000001" value={reference} onChange={(e) => setReference(e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Last 4 digits of phone" htmlFor="p4" required>
            <input id="p4" className="input font-mono" inputMode="numeric" maxLength={4} placeholder="1234" value={phone4} onChange={(e) => setPhone4(e.target.value.replace(/\D/g, ''))} />
          </Field>
        </div>
        {error && <Alert type="error">{error}</Alert>}
        <button type="submit" className="btn-primary w-full sm:w-auto" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Check status
        </button>
        <p className="flex items-start gap-1.5 text-xs text-slate-500"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> For privacy, tracking shows only the status and general area. Personal details and exact locations are never shown here.</p>
      </form>

      {result && (
        <div className="card card-pad mt-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-lg font-bold text-navy-900">{result.reference}</p>
              <p className="text-sm text-slate-600">{result.accidentType} · {result.area}</p>
            </div>
            <div className="flex flex-wrap gap-2"><StatusBadge status={result.status} /><SimulatedBadge show={result.isSimulated} /></div>
          </div>
          <p className="mt-3 text-sm text-slate-700">{result.statusDescription}</p>

          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-slate-500">Submitted</dt><dd className="font-medium">{formatDateTime(result.submittedAt)}</dd></div>
            <div><dt className="text-slate-500">Last update</dt><dd className="font-medium">{formatDateTime(result.lastUpdatedAt)}</dd></div>
            <div><dt className="text-slate-500">Contacts notified</dt><dd className="font-medium">{result.contactsNotified}</dd></div>
            <div><dt className="text-slate-500">Acknowledged by</dt><dd className="font-medium">{result.contactsAcknowledged} contact{result.contactsAcknowledged === 1 ? '' : 's'}</dd></div>
          </dl>

          <h2 className="mt-6 text-sm font-semibold uppercase tracking-wide text-slate-600">Progress</h2>
          <ol className="mt-3 space-y-0">
            {PROGRESS.map((s, i) => {
              const meta = INCIDENT_STATUSES.find((x) => x.value === s);
              const entry = result.timeline.find((t) => t.status === s);
              const current = s === result.status;
              const done = reached.has(s) || current;
              const skipped = !done && i < currentIdx;
              return (
                <li key={s} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    {done ? <CheckCircle2 className={`h-5 w-5 ${current ? 'text-navy-800' : 'text-emerald-600'}`} aria-hidden /> : <Circle className="h-5 w-5 text-slate-300" aria-hidden />}
                    {i < PROGRESS.length - 1 && <div className={`w-0.5 flex-1 ${done ? 'bg-emerald-300' : 'bg-slate-200'}`} style={{ minHeight: 20 }} />}
                  </div>
                  <div className="pb-4">
                    <p className={`text-sm ${current ? 'font-bold text-navy-900' : done ? 'font-medium text-slate-800' : 'text-slate-400'}`}>
                      {meta.label}{current ? ' (current)' : ''}{skipped ? ' (skipped)' : !done ? ' (not reached)' : ''}
                    </p>
                    {entry && <p className="text-xs text-slate-500">{formatDateTime(entry.at)}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
          <Alert type="info">Status updates are recorded by authorised contacts. A status such as "Acknowledged" means a contact has seen the report. It does not confirm that help was dispatched.</Alert>
        </div>
      )}

      <div className="mt-6"><EmergencyDisclaimer compact /></div>
    </div>
  );
}
