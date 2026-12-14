import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X, Siren, LogIn, LayoutDashboard, Mail, Phone } from 'lucide-react';
import { Brand } from '../components/Brand.jsx';
import { PilotNotice } from '../components/Disclaimer.jsx';
import { useAuth, homeForRole } from '../context/AuthContext.jsx';
import { usePublicConfig } from '../context/ConfigContext.jsx';
import { useEffect } from 'react';

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/track', label: 'Track Incident' },
  { to: '/about', label: 'About RAERS' },
];

export default function PublicLayout() {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const cfg = usePublicConfig();
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);

  const linkCls = ({ isActive }) => `rounded-md px-3 py-2 text-sm font-medium ${isActive ? 'bg-navy-50 text-navy-900' : 'text-slate-700 hover:bg-slate-100'}`;

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
      <PilotNotice />
      <header className="sticky top-0 z-[1000] border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <Brand />
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={linkCls}>{n.label}</NavLink>)}
            {user ? (
              <Link to={homeForRole(user.role)} className="btn-secondary btn-sm ml-2"><LayoutDashboard className="h-4 w-4" /> Dashboard</Link>
            ) : (
              <NavLink to="/login" className={linkCls}><span className="inline-flex items-center gap-1"><LogIn className="h-4 w-4" /> Staff login</span></NavLink>
            )}
            <Link to="/report" className="btn-danger ml-2"><Siren className="h-4 w-4" aria-hidden /> Report an Accident</Link>
          </nav>
          <div className="flex items-center gap-2 md:hidden">
            <Link to="/report" className="btn-danger btn-sm"><Siren className="h-4 w-4" aria-hidden /> Report</Link>
            <button type="button" className="rounded-md p-2 hover:bg-slate-100" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Toggle menu">
              {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>
        {open && (
          <nav className="border-t border-slate-200 bg-white md:hidden" aria-label="Mobile">
            <div className="container-page flex flex-col gap-1 py-3">
              {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={linkCls}>{n.label}</NavLink>)}
              {user
                ? <NavLink to={homeForRole(user.role)} className={linkCls}>Dashboard</NavLink>
                : <NavLink to="/login" className={linkCls}>Staff login</NavLink>}
            </div>
          </nav>
        )}
      </header>

      <main id="main" className="flex-1">
        <Outlet />
      </main>

      <footer className="mt-16 bg-navy-950 text-navy-100">
        <div className="container-page grid gap-8 py-10 sm:grid-cols-3">
          <div>
            <Brand light />
            <p className="mt-3 text-sm text-navy-200">
              A digital platform for structured road accident reporting and coordination with designated response contacts. Academic prototype - controlled pilot in Uganda.
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-white">Platform</h2>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/report" className="hover:text-white">Report an accident</Link></li>
              <li><Link to="/track" className="hover:text-white">Track an incident</Link></li>
              <li><Link to="/about" className="hover:text-white">About RAERS</Link></li>
              <li><Link to="/login" className="hover:text-white">Staff login</Link></li>
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-white">Contact the pilot team</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {cfg.contact_email && <li className="flex items-center gap-2"><Mail className="h-4 w-4" aria-hidden /><a href={`mailto:${cfg.contact_email}`} className="hover:text-white">{cfg.contact_email}</a></li>}
              {cfg.contact_phone && <li className="flex items-center gap-2"><Phone className="h-4 w-4" aria-hidden /><a href={`tel:${cfg.contact_phone}`} className="hover:text-white">{cfg.contact_phone}</a></li>}
              <li className="rounded-md bg-alert-700/30 px-3 py-2 text-white"><strong>Emergency:</strong> {cfg.emergency_numbers}</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-navy-800">
          <p className="container-page py-4 text-xs text-navy-300">
            © {new Date().getFullYear()} RAERS academic prototype. RAERS supports reporting and coordination only; it does not replace official emergency services
            and does not guarantee dispatch, attendance or arrival time.
          </p>
        </div>
      </footer>
    </div>
  );
}
