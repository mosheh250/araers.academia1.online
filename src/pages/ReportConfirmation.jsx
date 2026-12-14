import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { CheckCircle2, Copy, Search, Crosshair, Loader2, FlaskConical } from 'lucide-react';
import { api, errorMessage } from '../services/api.js';
import { useGeolocation } from '../hooks/useGeolocation.js';
import { Alert } from '../components/ui.jsx';
import { EmergencyDisclaimer } from '../components/Disclaimer.jsx';
import FeedbackForm from '../components/FeedbackForm.jsx';
import { formatDateTime } from '../utils/format.js';

function readStored() {
  try {
    return JSON.parse(sessionStorage.getItem('raers_last_report') || 'null');
  } catch {
    return null;
  }
}

export default function ReportConfirmation() {
  const { state } = useLocation();
  const data = state || readStored();
  const geo = useGeolocation();
  const [copied, setCopied] = useState(false);
  const [locState, setLocState] = useState({ busy: false, done: !!data?.hasCoordinates, error: '' });

  if (!data?.reference) return <Navigate to="/report" replace />;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(data.reference);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* clipboard not available */ }
  };

  const addGps = async () => {
    const pos = await geo.request();
    if (!pos) return;
    setLocState({ busy: true, done: false, error: '' });
    try {
      await api.post(`/incidents/${data.reference}/location`, {
        location: { source: 'gps', latitude: pos.latitude, longitude: pos.longitude, accuracy: pos.accuracy, confirmed: true },
      }, { headers: { 'X-Report-Token': data.updateToken } });
      setLocState({ busy: false, done: true, error: '' });
      try { sessionStorage.setItem('raers_last_report', JSON.stringify({ ...data, hasCoordinates: true })); } catch { /* ignore */ }
    } catch (err) {
      setLocState({ busy: false, done: false, error: errorMessage(err) });
    }
  };

  return (
    <div className="container-page max-w-2xl py-8 sm:py-12">
      <div className="card card-pad text-center">
        <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" aria-hidden />
        <h1 className="mt-3 text-2xl font-bold text-navy-900">Report submitted</h1>
        <p className="mt-1 text-sm text-slate-600">Recorded on {formatDateTime(data.submittedAt)} (Uganda time).</p>

        <div className="mx-auto mt-6 max-w-sm rounded-xl border-2 border-dashed border-navy-300 bg-navy-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">Your incident reference</p>
          <p className="mt-1 select-all font-mono text-2xl font-bold tracking-wide text-navy-900 sm:text-3xl">{data.reference}</p>
          <button type="button" className="btn-secondary btn-sm mt-3" onClick={copy}><Copy className="h-4 w-4" /> {copied ? 'Copied' : 'Copy reference'}</button>
        </div>
        <p className="mt-4 text-sm text-slate-700">
          Write this reference down. To track the report you will need it and the last 4 digits of the phone number you gave
          {data.phoneLast4 ? <> (<strong>…{data.phoneLast4}</strong>)</> : null}.
        </p>
        {data.isSimulated && (
          <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-300">
            <FlaskConical className="h-3.5 w-3.5" aria-hidden /> Recorded as a simulated (pilot) report
          </p>
        )}

        <div className="mt-6 text-left">
          {data.notificationsCreated > 0 ? (
            <Alert type="info">
              {data.notificationsCreated} designated response contact{data.notificationsCreated === 1 ? ' is' : 's are'} being notified. A notification does not mean that help has been dispatched.
            </Alert>
          ) : (
            <Alert type="warning">
              No designated response contact is configured for this location yet. An administrator will review the report. Contact the official emergency services if you need help.
            </Alert>
          )}
        </div>

        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to={`/track/${data.reference}`} className="btn-primary"><Search className="h-4 w-4" /> Track this report</Link>
          <Link to="/report" className="btn-secondary">Report another accident</Link>
        </div>
      </div>

      {!locState.done && (
        <div className="card card-pad mt-6">
          <h2 className="font-semibold text-navy-900">Add your GPS location</h2>
          <p className="mt-1 text-sm text-slate-600">Your report has no coordinates. If you are still at the scene, adding GPS helps responders find it. This is available for a limited time after submitting.</p>
          {geo.error && <Alert type="warning" className="mt-3">{geo.error}</Alert>}
          {locState.error && <Alert type="error" className="mt-3">{locState.error}</Alert>}
          <button type="button" className="btn-primary mt-3" onClick={addGps} disabled={geo.loading || locState.busy}>
            {geo.loading || locState.busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />} Add my current location
          </button>
        </div>
      )}
      {locState.done && !data.hasCoordinates && <Alert type="success" className="mt-6">GPS location added to your report.</Alert>}

      <div className="mt-6"><EmergencyDisclaimer compact /></div>
      <div className="card card-pad mt-6"><FeedbackForm reference={data.reference} /></div>
    </div>
  );
}
