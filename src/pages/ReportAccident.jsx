import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Crosshair, MapPin, Car, Bike, Footprints, Truck, HelpCircle, ChevronRight, ChevronLeft, Send, Camera, Trash2, Loader2,
  CheckCircle2, AlertTriangle, Save, Bike as Motorbike,
} from 'lucide-react';
import { ACCIDENT_TYPES, INJURY_SEVERITIES, REPORTER_TYPES, UGANDA_DISTRICTS, labelFor } from '@shared/constants.js';
import { api, errorMessage, fieldErrors, isNetworkError } from '../services/api.js';
import { useGeolocation } from '../hooks/useGeolocation.js';
import { LocationPicker } from '../components/maps.jsx';
import { EmergencyDisclaimer } from '../components/Disclaimer.jsx';
import { Alert, Field, Toggle } from '../components/ui.jsx';
import { usePublicConfig } from '../context/ConfigContext.jsx';
import { ugandaNowTime, ugandaToday } from '../utils/format.js';

const DRAFT_KEY = 'raers_report_draft';
const MAX_PHOTOS = 3;
const MAX_MB = 5;

const TYPE_ICONS = { vehicle: Car, motorcycle: Motorbike, bicycle: Bike, pedestrian: Footprints, multiple_vehicle: Truck, other: HelpCircle };

const emptyForm = (simulated) => ({
  accidentDate: ugandaToday(),
  accidentTime: ugandaNowTime(),
  accidentType: '',
  vehiclesInvolved: '',
  estimatedVictims: '',
  injurySeverity: 'unknown',
  description: '',
  additionalInfo: '',
  reporter: { name: '', phone: '', email: '', type: 'witness' },
  location: { source: 'manual', latitude: '', longitude: '', accuracy: '', district: '', cityTown: '', roadName: '', landmark: '', directions: '', confirmed: false },
  isSimulated: simulated,
  website: '',
});

const STEPS = ['Location', 'What happened', 'Your details & submit'];

function stepOfField(key) {
  if (key.startsWith('location')) return 0;
  if (key.startsWith('reporter')) return 2;
  return 1;
}

/** Client-side checks mirror the server rules; the server remains the authority. */
function validateStep(step, f) {
  const e = {};
  if (step === 0) {
    const hasCoords = f.location.latitude !== '' && f.location.longitude !== '';
    const hasText = [f.location.roadName, f.location.landmark, f.location.cityTown, f.location.directions].some((v) => v.trim());
    if (!hasCoords && !hasText) e['location.roadName'] = 'Use GPS, tap the map, or enter at least a road, town, landmark or directions.';
    if (hasCoords) {
      const lat = Number(f.location.latitude);
      const lng = Number(f.location.longitude);
      if (!(lat >= -90 && lat <= 90)) e['location.latitude'] = 'Latitude must be between -90 and 90';
      if (!(lng >= -180 && lng <= 180)) e['location.longitude'] = 'Longitude must be between -180 and 180';
    }
  }
  if (step === 1) {
    if (!f.accidentType) e.accidentType = 'Select the type of accident';
    if (f.accidentDate && f.accidentDate > ugandaToday()) e.accidentDate = 'Accident date cannot be in the future';
  }
  if (step === 2) {
    if (f.reporter.name.trim().length < 2) e['reporter.name'] = 'Your name is required';
    const digits = f.reporter.phone.replace(/\D/g, '');
    if (digits.length < 9) e['reporter.phone'] = 'Enter a valid phone number, e.g. 0772 123456';
    if (f.reporter.email && !/^\S+@\S+\.\S+$/.test(f.reporter.email)) e['reporter.email'] = 'Enter a valid email address';
  }
  return e;
}

export default function ReportAccident() {
  const cfg = usePublicConfig();
  const navigate = useNavigate();
  const geo = useGeolocation();
  const [form, setForm] = useState(() => emptyForm(true));
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState({});
  const [photos, setPhotos] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [offlineSaved, setOfflineSaved] = useState(false);
  const [draft, setDraft] = useState(null);

  useEffect(() => setForm((f) => ({ ...f, isSimulated: cfg.default_simulated !== false })), [cfg.default_simulated]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (saved?.form) setDraft(saved);
    } catch { /* storage unavailable */ }
  }, []);

  const set = (path, value) => setForm((f) => {
    const [a, b] = path.split('.');
    return b ? { ...f, [a]: { ...f[a], [b]: value } } : { ...f, [a]: value };
  });
  const setLoc = useCallback((patch) => setForm((f) => ({ ...f, location: { ...f.location, ...patch } })), []);

  const useGps = async () => {
    const pos = await geo.request();
    if (pos) setLoc({ source: 'gps', latitude: pos.latitude, longitude: pos.longitude, accuracy: pos.accuracy ?? '', confirmed: false });
  };

  const onMapPick = useCallback((lat, lng) => {
    setLoc({ source: 'map', latitude: Number(lat.toFixed(7)), longitude: Number(lng.toFixed(7)), accuracy: '', confirmed: false });
  }, [setLoc]);

  const clearCoords = () => setLoc({ source: 'manual', latitude: '', longitude: '', accuracy: '' });

  const addPhotos = (fileList) => {
    const incoming = [...fileList].filter((f) => ['image/jpeg', 'image/png', 'image/webp'].includes(f.type));
    const tooBig = incoming.find((f) => f.size > MAX_MB * 1024 * 1024);
    if (tooBig) setErrors((e) => ({ ...e, photos: `"${tooBig.name}" is larger than ${MAX_MB} MB.` }));
    const ok = incoming.filter((f) => f.size <= MAX_MB * 1024 * 1024);
    setPhotos((p) => [...p, ...ok.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, MAX_PHOTOS));
  };
  const removePhoto = (i) => setPhotos((p) => { URL.revokeObjectURL(p[i].url); return p.filter((_, j) => j !== i); });

  const next = () => {
    const e = validateStep(step, form);
    setErrors(e);
    if (Object.keys(e).length) return;
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const back = () => { setStep((s) => Math.max(0, s - 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const payload = useMemo(() => ({
    ...form,
    location: {
      ...form.location,
      source: form.location.latitude !== '' ? form.location.source : 'manual',
    },
  }), [form]);

  const submit = async (e) => {
    e?.preventDefault();
    const all = { ...validateStep(0, form), ...validateStep(1, form), ...validateStep(2, form) };
    setErrors(all);
    if (Object.keys(all).length) {
      setStep(stepOfField(Object.keys(all)[0]));
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    setOfflineSaved(false);
    try {
      const fd = new FormData();
      fd.append('data', JSON.stringify(payload));
      photos.forEach((p) => fd.append('photos', p.file));
      const { data } = await api.post('/incidents', fd, { timeout: 60000 });
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      const confirmation = {
        reference: data.reference,
        updateToken: data.updateToken,
        isSimulated: data.isSimulated,
        submittedAt: data.submittedAt,
        notificationsCreated: data.notificationsCreated,
        hasCoordinates: form.location.latitude !== '',
        phoneLast4: form.reporter.phone.replace(/\D/g, '').slice(-4),
      };
      try { sessionStorage.setItem('raers_last_report', JSON.stringify(confirmation)); } catch { /* ignore */ }
      photos.forEach((p) => URL.revokeObjectURL(p.url));
      navigate('/report/confirmation', { state: confirmation, replace: true });
    } catch (err) {
      if (isNetworkError(err)) {
        try {
          localStorage.setItem(DRAFT_KEY, JSON.stringify({ form: payload, savedAt: new Date().toISOString() }));
          setOfflineSaved(true);
        } catch { /* ignore */ }
      }
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) {
        setErrors(fe);
        setStep(stepOfField(Object.keys(fe)[0]));
      }
      setSubmitError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const restoreDraft = () => {
    setForm({ ...emptyForm(true), ...draft.form, location: { ...emptyForm(true).location, ...draft.form.location }, reporter: { ...emptyForm(true).reporter, ...draft.form.reporter } });
    setDraft(null);
  };
  const discardDraft = () => {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    setDraft(null);
  };

  const hasCoords = form.location.latitude !== '' && form.location.longitude !== '';
  const err = (k) => errors[k];

  return (
    <div className="container-page max-w-3xl py-6 sm:py-10">
      <h1 className="text-2xl font-bold text-navy-900 sm:text-3xl">Report a road accident</h1>
      <p className="mt-1 text-sm text-slate-600">Fields marked <span className="text-alert-700">*</span> are required. Everything else is optional; don't delay to fill it in.</p>

      <div className="mt-4"><EmergencyDisclaimer compact /></div>

      {draft && (
        <Alert type="info" className="mt-4" title="An unsent report was saved on this device">
          <p>Saved {new Date(draft.savedAt).toLocaleString()}. You can restore it and try sending again.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn-primary btn-sm" onClick={restoreDraft}>Restore draft</button>
            <button type="button" className="btn-secondary btn-sm" onClick={discardDraft}>Discard</button>
          </div>
        </Alert>
      )}

      {/* Stepper */}
      <ol className="mt-6 grid grid-cols-3 gap-2" aria-label="Report progress">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button
              type="button"
              onClick={() => i < step && setStep(i)}
              className={`w-full rounded-lg border px-2 py-2 text-left text-xs sm:text-sm ${i === step ? 'border-navy-700 bg-navy-50 font-semibold text-navy-900' : i < step ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-white text-slate-500'}`}
              aria-current={i === step ? 'step' : undefined}
              disabled={i > step}
            >
              <span className="block text-[11px] uppercase tracking-wide">Step {i + 1}{i < step ? ' ✓' : ''}</span>
              {label}
            </button>
          </li>
        ))}
      </ol>

      <form onSubmit={submit} noValidate className="mt-6 space-y-6">
        {/* honeypot */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" value={form.website} onChange={(e) => set('website', e.target.value)} aria-hidden />

        {step === 0 && (
          <section className="card card-pad space-y-5" aria-labelledby="loc-h">
            <div>
              <h2 id="loc-h" className="text-lg font-semibold text-navy-900">Where did the accident happen?</h2>
              <p className="text-sm text-slate-600">Use your phone's GPS if you are at the scene, or tap the map, or describe the location below.</p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <button type="button" className="btn-primary btn-lg flex-1" onClick={useGps} disabled={geo.loading}>
                {geo.loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Crosshair className="h-5 w-5" />}
                {geo.loading ? 'Getting your location…' : hasCoords && form.location.source === 'gps' ? 'Update GPS location' : 'Use my current location (GPS)'}
              </button>
              {hasCoords && <button type="button" className="btn-secondary" onClick={clearCoords}>Remove coordinates</button>}
            </div>
            {geo.error && <Alert type="warning">{geo.error}</Alert>}

            {hasCoords && (
              <Alert type={form.location.source === 'gps' && form.location.accuracy > 100 ? 'warning' : 'success'}>
                <p>
                  <strong>{form.location.source === 'gps' ? 'GPS position captured' : 'Position selected on the map'}:</strong>{' '}
                  {Number(form.location.latitude).toFixed(5)}, {Number(form.location.longitude).toFixed(5)}
                  {form.location.accuracy ? ` (accuracy about ${form.location.accuracy} m)` : ''}
                </p>
                <p className="mt-1">Check the pin. If it is wrong, drag it or tap the correct spot on the map.</p>
              </Alert>
            )}

            <div>
              <p className="label">Map <span className="font-normal text-slate-500">(tap to place or correct the pin)</span></p>
              <LocationPicker lat={hasCoords ? form.location.latitude : null} lng={hasCoords ? form.location.longitude : null} accuracy={form.location.source === 'gps' ? form.location.accuracy : null} onChange={onMapPick} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="District" htmlFor="district" hint="Used to notify the right response contacts">
                <input id="district" list="districts" className="input" value={form.location.district} onChange={(e) => setLoc({ district: e.target.value })} placeholder="e.g. Kampala" autoComplete="off" />
                <datalist id="districts">{UGANDA_DISTRICTS.map((d) => <option key={d} value={d} />)}</datalist>
              </Field>
              <Field label="City / town / village" htmlFor="town">
                <input id="town" className="input" value={form.location.cityTown} onChange={(e) => setLoc({ cityTown: e.target.value })} placeholder="e.g. Mukono" />
              </Field>
              <Field label="Road name" htmlFor="road" error={err('location.roadName')}>
                <input id="road" className={`input ${err('location.roadName') ? 'input-error' : ''}`} value={form.location.roadName} onChange={(e) => setLoc({ roadName: e.target.value })} placeholder="e.g. Jinja Road" />
              </Field>
              <Field label="Nearby landmark" htmlFor="landmark">
                <input id="landmark" className="input" value={form.location.landmark} onChange={(e) => setLoc({ landmark: e.target.value })} placeholder="e.g. Opposite Shell petrol station" />
              </Field>
              <Field label="Additional directions" htmlFor="directions" className="sm:col-span-2">
                <textarea id="directions" rows={2} className="input" value={form.location.directions} onChange={(e) => setLoc({ directions: e.target.value })} placeholder="e.g. 200 m after the roundabout heading to Mukono" />
              </Field>
            </div>

            <details className="rounded-lg border border-slate-200 p-3">
              <summary className="cursor-pointer text-sm font-medium text-slate-800">Enter coordinates manually (optional)</summary>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <Field label="Latitude" htmlFor="lat" error={err('location.latitude')}>
                  <input id="lat" inputMode="decimal" className="input" value={form.location.latitude} onChange={(e) => setLoc({ latitude: e.target.value, source: 'manual', accuracy: '' })} placeholder="0.3476" />
                </Field>
                <Field label="Longitude" htmlFor="lng" error={err('location.longitude')}>
                  <input id="lng" inputMode="decimal" className="input" value={form.location.longitude} onChange={(e) => setLoc({ longitude: e.target.value, source: 'manual', accuracy: '' })} placeholder="32.5825" />
                </Field>
              </div>
            </details>
          </section>
        )}

        {step === 1 && (
          <section className="card card-pad space-y-5" aria-labelledby="what-h">
            <h2 id="what-h" className="text-lg font-semibold text-navy-900">What happened?</h2>
            <fieldset>
              <legend className="label">Type of accident <span className="text-alert-700">*</span></legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {ACCIDENT_TYPES.map((t) => {
                  const Icon = TYPE_ICONS[t.value];
                  const active = form.accidentType === t.value;
                  return (
                    <label key={t.value} className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border-2 p-3 text-center text-sm font-medium transition ${active ? 'border-alert-600 bg-alert-50 text-alert-800' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'}`}>
                      <input type="radio" name="accidentType" value={t.value} checked={active} onChange={() => set('accidentType', t.value)} className="sr-only" />
                      <Icon className="h-6 w-6" aria-hidden />
                      {t.label}
                      {active && <CheckCircle2 className="h-4 w-4" aria-label="selected" />}
                    </label>
                  );
                })}
              </div>
              {err('accidentType') && <p className="field-error">{err('accidentType')}</p>}
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Injury severity, if known" htmlFor="severity">
                <select id="severity" className="input" value={form.injurySeverity} onChange={(e) => set('injurySeverity', e.target.value)}>
                  {INJURY_SEVERITIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </Field>
              <Field label="Estimated number of victims" htmlFor="victims" error={err('estimatedVictims')}>
                <input id="victims" type="number" min="0" max="1000" inputMode="numeric" className="input" value={form.estimatedVictims} onChange={(e) => set('estimatedVictims', e.target.value)} />
              </Field>
              <Field label="Number of vehicles involved" htmlFor="vehicles" error={err('vehiclesInvolved')}>
                <input id="vehicles" type="number" min="0" max="200" inputMode="numeric" className="input" value={form.vehiclesInvolved} onChange={(e) => set('vehiclesInvolved', e.target.value)} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Date" htmlFor="date" error={err('accidentDate')}>
                  <input id="date" type="date" max={ugandaToday()} className="input" value={form.accidentDate} onChange={(e) => set('accidentDate', e.target.value)} />
                </Field>
                <Field label="Time" htmlFor="time" error={err('accidentTime')}>
                  <input id="time" type="time" className="input" value={form.accidentTime} onChange={(e) => set('accidentTime', e.target.value)} />
                </Field>
              </div>
            </div>
            <Field label="Describe what happened" htmlFor="desc" hint="E.g. what collided, whether people are trapped, hazards like fire or fuel">
              <textarea id="desc" rows={4} maxLength={3000} className="input" value={form.description} onChange={(e) => set('description', e.target.value)} />
            </Field>
            <Field label="Additional relevant information" htmlFor="info">
              <textarea id="info" rows={2} maxLength={2000} className="input" value={form.additionalInfo} onChange={(e) => set('additionalInfo', e.target.value)} placeholder="E.g. vehicle number plates, road blocked, police already present" />
            </Field>

            <div>
              <p className="label">Photos <span className="font-normal text-slate-500">(optional, up to {MAX_PHOTOS}, {MAX_MB} MB each)</span></p>
              <p className="hint mb-2">Only take photos if it is safe. Photos are visible only to authorised staff.</p>
              <div className="flex flex-wrap gap-3">
                {photos.map((p, i) => (
                  <div key={p.url} className="relative h-24 w-24 overflow-hidden rounded-lg border border-slate-200">
                    <img src={p.url} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                    <button type="button" onClick={() => removePhoto(i)} className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-alert-700 shadow" aria-label={`Remove photo ${i + 1}`}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                {photos.length < MAX_PHOTOS && (
                  <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 text-xs text-slate-600 hover:border-navy-400">
                    <Camera className="h-6 w-6" aria-hidden /> Add photo
                    <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple className="sr-only" onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
                  </label>
                )}
              </div>
              {err('photos') && <p className="field-error">{err('photos')}</p>}
            </div>
          </section>
        )}

        {step === 2 && (
          <>
            <section className="card card-pad space-y-4" aria-labelledby="you-h">
              <h2 id="you-h" className="text-lg font-semibold text-navy-900">Your details</h2>
              <p className="text-sm text-slate-600">So that authorised responders can call you back if needed. Your details are never shown publicly.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" htmlFor="name" required error={err('reporter.name')}>
                  <input id="name" autoComplete="name" className={`input ${err('reporter.name') ? 'input-error' : ''}`} value={form.reporter.name} onChange={(e) => set('reporter.name', e.target.value)} />
                </Field>
                <Field label="Phone number" htmlFor="phone" required error={err('reporter.phone')} hint="You will need the last 4 digits to track your report">
                  <input id="phone" type="tel" inputMode="tel" autoComplete="tel" className={`input ${err('reporter.phone') ? 'input-error' : ''}`} value={form.reporter.phone} onChange={(e) => set('reporter.phone', e.target.value)} placeholder="0772 123456" />
                </Field>
                <Field label="Email" htmlFor="email" error={err('reporter.email')}>
                  <input id="email" type="email" autoComplete="email" className={`input ${err('reporter.email') ? 'input-error' : ''}`} value={form.reporter.email} onChange={(e) => set('reporter.email', e.target.value)} />
                </Field>
                <fieldset>
                  <legend className="label">I am a <span className="text-alert-700">*</span></legend>
                  <div className="flex gap-2">
                    {REPORTER_TYPES.map((t) => (
                      <label key={t.value} className={`flex-1 cursor-pointer rounded-lg border-2 px-3 py-2 text-center text-sm font-medium ${form.reporter.type === t.value ? 'border-navy-700 bg-navy-50 text-navy-900' : 'border-slate-200 text-slate-700'}`}>
                        <input type="radio" name="reporterType" className="sr-only" checked={form.reporter.type === t.value} onChange={() => set('reporter.type', t.value)} />
                        {t.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>
            </section>

            <section className="card card-pad space-y-4" aria-labelledby="review-h">
              <h2 id="review-h" className="text-lg font-semibold text-navy-900">Review and confirm</h2>
              <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                <div><dt className="text-slate-500">Accident type</dt><dd className="font-medium">{labelFor(ACCIDENT_TYPES, form.accidentType) || '—'}</dd></div>
                <div><dt className="text-slate-500">Injury severity</dt><dd className="font-medium">{labelFor(INJURY_SEVERITIES, form.injurySeverity)}</dd></div>
                <div><dt className="text-slate-500">When</dt><dd className="font-medium">{form.accidentDate} {form.accidentTime}</dd></div>
                <div><dt className="text-slate-500">Victims / vehicles</dt><dd className="font-medium">{form.estimatedVictims || '?'} / {form.vehiclesInvolved || '?'}</dd></div>
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">Location</dt>
                  <dd className="font-medium">
                    {[form.location.landmark, form.location.roadName, form.location.cityTown, form.location.district].filter(Boolean).join(', ') || 'No description'}
                    {hasCoords && <span className="block text-xs text-slate-600">Coordinates {Number(form.location.latitude).toFixed(5)}, {Number(form.location.longitude).toFixed(5)} ({form.location.source === 'gps' ? 'GPS' : form.location.source === 'map' ? 'selected on map' : 'entered manually'})</span>}
                  </dd>
                </div>
                <div><dt className="text-slate-500">Photos</dt><dd className="font-medium">{photos.length}</dd></div>
              </dl>
              <button type="button" className="btn-secondary btn-sm" onClick={() => setStep(0)}><MapPin className="h-4 w-4" /> Change location</button>

              <div className="space-y-3 rounded-lg bg-slate-50 p-3">
                <Toggle id="confirm-loc" checked={form.location.confirmed} onChange={(v) => setLoc({ confirmed: v })} label="I confirm the location above is correct, as far as I know" />
                <Toggle id="sim" checked={form.isSimulated} onChange={(v) => set('isSimulated', v)} label="This is a simulated / test report (pilot exercise)" description="Keep this ticked during the controlled pilot unless the pilot coordinators instruct otherwise." />
              </div>

              <Alert type="warning">
                Submitting this report does <strong>not</strong> guarantee that an ambulance, police or other assistance will be sent. If life is in danger, call {cfg.emergency_numbers}.
              </Alert>
            </section>
          </>
        )}

        {submitError && (
          <Alert type="error" title="The report was not sent">
            <p>{submitError}</p>
            {offlineSaved && <p className="mt-1 flex items-center gap-1"><Save className="h-4 w-4" /> Your report has been saved on this device (without photos). Press Submit again when you have a connection.</p>}
          </Alert>
        )}
        {Object.keys(errors).length > 0 && !submitError && (
          <Alert type="error"><span className="flex items-center gap-1"><AlertTriangle className="h-4 w-4" /> Please check the highlighted fields.</span></Alert>
        )}

        <div className="sticky bottom-0 -mx-4 flex gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
          {step > 0 && <button type="button" className="btn-secondary btn-lg" onClick={back}><ChevronLeft className="h-5 w-5" /> Back</button>}
          {step < STEPS.length - 1 ? (
            <button type="button" className="btn-primary btn-lg flex-1" onClick={next}>Continue <ChevronRight className="h-5 w-5" /></button>
          ) : (
            <button type="submit" className="btn-danger btn-lg flex-1" disabled={submitting}>
              {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
              {submitting ? 'Sending report…' : 'Submit accident report'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
