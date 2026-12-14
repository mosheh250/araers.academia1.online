import { Link } from 'react-router-dom';
import {
  Siren, MapPin, BellRing, ShieldCheck, ListChecks, Search, ClipboardList, Users, Lock, Smartphone, ArrowRight,
} from 'lucide-react';
import { EmergencyDisclaimer } from '../components/Disclaimer.jsx';

const STEPS = [
  { icon: ClipboardList, title: 'Report', text: 'A victim or witness submits essential accident details from any phone or computer. Only a few fields are required.' },
  { icon: MapPin, title: 'Locate', text: 'The location is captured with device GPS or entered manually (district, road, landmark), then confirmed on a map.' },
  { icon: BellRing, title: 'Notify', text: 'RAERS creates notification records for the designated response contacts covering that area and attempts delivery through configured channels.' },
  { icon: ShieldCheck, title: 'Acknowledge & track', text: 'Authorised contacts acknowledge and update the status. Every change is recorded in the incident timeline.' },
];

const FEATURES = [
  { icon: Smartphone, title: 'Mobile-first reporting', text: 'A simple form designed for smartphones and low-bandwidth connections, with offline draft saving.' },
  { icon: MapPin, title: 'GPS or manual location', text: 'Works when GPS is unavailable or inaccurate. Reporters can correct the pin on the map.' },
  { icon: BellRing, title: 'Honest notification records', text: 'Each channel attempt is logged as sent, delivered, failed or skipped. Nothing is reported as delivered unless confirmed.' },
  { icon: ListChecks, title: 'Status history', text: 'A chronological timeline records who changed what, and when.' },
  { icon: Users, title: 'Role-based access', text: 'Response contacts only see incidents they were notified about. Administrators manage users and contacts.' },
  { icon: Lock, title: 'Privacy by design', text: 'Public tracking shows status only. Reporter details and precise locations are restricted to authorised users.' },
];

export default function Home() {
  return (
    <>
      <section className="bg-gradient-to-b from-navy-950 to-navy-800 text-white">
        <div className="container-page grid gap-10 py-14 sm:py-20 lg:grid-cols-5 lg:items-center">
          <div className="lg:col-span-3">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-navy-100">
              Uganda · Controlled academic pilot
            </p>
            <h1 className="mt-4 text-3xl font-extrabold leading-tight sm:text-5xl">
              Report road accidents. <span className="text-red-300">Coordinate the response.</span>
            </h1>
            <p className="mt-4 max-w-2xl text-base text-navy-100 sm:text-lg">
              RAERS (Road Accident Emergency Response System) captures essential accident information and its location, then notifies
              designated response contacts so they can acknowledge it and track its status in one place.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to="/report" className="btn-danger btn-lg text-lg shadow-lg shadow-black/20">
                <Siren className="h-6 w-6" aria-hidden /> Report an Accident
              </Link>
              <Link to="/track" className="btn btn-lg border border-white/30 bg-white/10 text-white hover:bg-white/20">
                <Search className="h-5 w-5" aria-hidden /> Track a report
              </Link>
            </div>
          </div>
          <div className="lg:col-span-2">
            <div className="rounded-2xl bg-white p-1 text-slate-900 shadow-2xl">
              <EmergencyDisclaimer />
            </div>
          </div>
        </div>
      </section>

      <section className="container-page py-14" aria-labelledby="how">
        <h2 id="how" className="text-2xl font-bold text-navy-900 sm:text-3xl">How RAERS works</h2>
        <p className="mt-2 max-w-2xl text-slate-600">Four steps from report to recorded follow-up.</p>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="card card-pad">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-navy-900 text-sm font-bold text-white">{i + 1}</span>
                <s.icon className="h-6 w-6 text-alert-600" aria-hidden />
              </div>
              <h3 className="mt-4 font-semibold text-navy-900">{s.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-white py-14" aria-labelledby="features">
        <div className="container-page">
          <h2 id="features" className="text-2xl font-bold text-navy-900 sm:text-3xl">Key features</h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="flex gap-4">
                <div className="h-fit rounded-lg bg-navy-50 p-2.5 text-navy-800"><f.icon className="h-5 w-5" aria-hidden /></div>
                <div>
                  <h3 className="font-semibold text-navy-900">{f.title}</h3>
                  <p className="mt-1 text-sm text-slate-600">{f.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page py-14" aria-labelledby="scope">
        <div className="card card-pad grid gap-6 lg:grid-cols-2">
          <div>
            <h2 id="scope" className="text-xl font-bold text-navy-900">What RAERS is - and is not</h2>
            <ul className="mt-4 space-y-2 text-sm text-slate-700">
              <li>✔ A structured reporting and coordination tool for a controlled pilot.</li>
              <li>✔ A record of notifications, acknowledgements and status updates.</li>
              <li>✘ Not a replacement for official emergency services or numbers.</li>
              <li>✘ No automatic ambulance dispatch or integration with national emergency systems.</li>
              <li>✘ No guaranteed response, attendance or arrival time.</li>
            </ul>
          </div>
          <div className="flex flex-col justify-center gap-3 rounded-xl bg-navy-50 p-6">
            <p className="font-semibold text-navy-900">Witnessed or involved in an accident?</p>
            <p className="text-sm text-slate-700">Make sure everyone is safe and call the official emergency numbers if life is in danger, then report it on RAERS.</p>
            <Link to="/report" className="btn-danger w-fit">Start a report <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>
      </section>
    </>
  );
}
