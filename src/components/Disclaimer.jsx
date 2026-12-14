import { Phone, ShieldAlert } from 'lucide-react';
import { usePublicConfig } from '../context/ConfigContext.jsx';

/** Emergency-use disclaimer. RAERS coordinates reporting; it does not dispatch help. */
export function EmergencyDisclaimer({ compact = false }) {
  const cfg = usePublicConfig();
  if (compact) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-alert-500/30 bg-alert-50 px-3 py-2.5 text-sm text-alert-800" role="note">
        <Phone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <p>
          <strong>Life in danger? Call {cfg.emergency_numbers} first.</strong> Submitting a RAERS report does not guarantee that an ambulance, police or other help will be sent.
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-alert-500/30 bg-alert-50 p-4 sm:p-5" role="note">
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-alert-700" aria-hidden />
        <div className="space-y-1.5 text-sm text-alert-800">
          <p className="text-base font-bold">RAERS is not an emergency service</p>
          <p>If anyone's life is in danger, <strong>call the official emergency numbers first: {cfg.emergency_numbers}</strong>.</p>
          <p>
            RAERS records accident reports and notifies designated response contacts. It does <strong>not</strong> dispatch ambulances
            and does not guarantee a response, attendance or arrival time. A notification is not proof that help is on the way.
          </p>
        </div>
      </div>
    </div>
  );
}

export function PilotNotice({ className = '' }) {
  const cfg = usePublicConfig();
  return (
    <div className={`border-b border-amber-300 bg-amber-50 text-amber-950 ${className}`}>
      <p className="container-page py-2 text-center text-xs sm:text-sm">
        <strong>Academic prototype · controlled pilot.</strong> {cfg.pilot_notice}
      </p>
    </div>
  );
}
