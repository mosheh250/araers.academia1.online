import { Target, MapPin, BellRing, ListChecks, ClipboardCheck, AlertTriangle } from 'lucide-react';
import { EmergencyDisclaimer } from '../components/Disclaimer.jsx';

const OBJECTIVES = [
  { icon: Target, title: 'Objective 1', text: 'Capture and record essential road accident information.' },
  { icon: MapPin, title: 'Objective 2', text: 'Identify and record accident locations using GPS or manual location entry.' },
  { icon: BellRing, title: 'Objective 3', text: 'Notify designated emergency response contacts.' },
  { icon: ListChecks, title: 'Objective 4', text: 'Track incident status and maintain reporting history.' },
  { icon: ClipboardCheck, title: 'Objective 5', text: 'Evaluate system functionality and usability.' },
];

export default function About() {
  return (
    <div className="container-page py-10 sm:py-14">
      <div className="max-w-3xl">
        <h1 className="text-3xl font-bold text-navy-900">About RAERS</h1>
        <p className="mt-4 text-slate-700">
          The Road Accident Emergency Response System (RAERS) is a digital platform that brings road accident reporting and communication
          into one place. Members of the public can report an accident and its location; designated response contacts, such as hospital
          emergency desks, police traffic desks and ambulance contacts, are notified and can acknowledge the report and record follow-up.
          Administrators manage contacts, users, permissions and records.
        </p>
        <p className="mt-3 text-slate-700">
          RAERS is an <strong>academic prototype</strong> intended initially for a <strong>controlled pilot in Uganda</strong>, tested with simulated accident scenarios.
        </p>
      </div>

      <h2 className="mt-10 text-xl font-bold text-navy-900">Project objectives</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {OBJECTIVES.map((o) => (
          <div key={o.title} className="card card-pad">
            <o.icon className="h-6 w-6 text-navy-700" aria-hidden />
            <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{o.title}</p>
            <p className="mt-1 font-medium text-slate-900">{o.text}</p>
          </div>
        ))}
      </div>

      <h2 className="mt-10 text-xl font-bold text-navy-900">Scope and limitations</h2>
      <div className="card card-pad mt-4">
        <ul className="space-y-3 text-sm text-slate-700">
          {[
            'RAERS supports reporting and coordination. It does not guarantee ambulance dispatch, emergency response, responder attendance or arrival time.',
            'It does not replace official emergency services. In an emergency, call the official numbers first.',
            'Automatic ambulance dispatch and integration with national emergency systems are outside the scope of this prototype.',
            'It is not a nationwide operational emergency system. The pilot runs in a controlled setting with designated contacts.',
            'No claims are made about reducing deaths, injuries or response times. Such claims would require verified field data.',
            'Development and testing use simulated incidents. Real emergency incidents are not used for testing without appropriate approvals and safeguards.',
            'GPS may be unavailable or inaccurate; reporters can enter or correct the location manually.',
            'Email and SMS notifications are only sent when a provider is configured. Delivery outcomes are recorded as reported by the provider.',
          ].map((t) => (
            <li key={t} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />{t}</li>
          ))}
        </ul>
      </div>

      <h2 className="mt-10 text-xl font-bold text-navy-900">Privacy</h2>
      <p className="mt-2 max-w-3xl text-sm text-slate-700">
        Accident reports can contain personal information and precise locations. Reporter details are only visible to administrators and to
        the response contacts notified about that incident. Public tracking requires the reference number and the last four digits of the
        reporter's phone number, and shows only the status and the general area. Access to records is logged, and reporter details of closed
        incidents are anonymised after the configured retention period.
      </p>

      <div className="mt-10"><EmergencyDisclaimer /></div>
    </div>
  );
}
