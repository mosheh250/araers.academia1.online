import { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import {
  LayoutDashboard, FileWarning, Map, Users, Building2, BellRing, ScrollText, BarChart3, Settings, LogOut, Menu, X,
  ClipboardCheck, KeyRound, Inbox, Globe,
} from 'lucide-react';
import { Brand } from '../components/Brand.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useSocketEvents } from '../hooks/useSocket.js';

const ADMIN_NAV = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/incidents', label: 'Incidents', icon: FileWarning },
  { to: '/admin/map', label: 'Incident map', icon: Map },
  { to: '/admin/notifications', label: 'Notifications', icon: BellRing },
  { to: '/admin/contacts', label: 'Response contacts', icon: Building2 },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
  { to: '/admin/evaluation', label: 'Evaluation', icon: ClipboardCheck },
  { to: '/admin/audit-logs', label: 'Audit logs', icon: ScrollText },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

const RESPONDER_NAV = [
  { to: '/responder', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/responder/notifications', label: 'Notifications', icon: Inbox },
  { to: '/responder/incidents', label: 'Incidents', icon: FileWarning },
  { to: '/responder/map', label: 'Incident map', icon: Map },
];

export default function StaffLayout() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [loc.pathname]);

  const isAdmin = user?.role === 'admin';
  const nav = isAdmin ? ADMIN_NAV : RESPONDER_NAV;

  useSocketEvents({
    'notification:new': (p) => !isAdmin && toast(`New incident notification: ${p.reference}`, 'alert', 10000),
    'incident:new': (p) => isAdmin && toast(`New accident report received: ${p.reference}`, 'alert', 10000),
  });

  const doLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const linkCls = ({ isActive }) =>
    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-navy-700 text-white' : 'text-navy-100 hover:bg-navy-800'}`;

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-4 py-5"><Brand light to={isAdmin ? '/admin' : '/responder'} /></div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Dashboard">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={linkCls}><Icon className="h-4 w-4" aria-hidden /> {label}</NavLink>
        ))}
        <div className="my-3 border-t border-navy-800" />
        <NavLink to={isAdmin ? '/admin/account' : '/responder/account'} className={linkCls}><KeyRound className="h-4 w-4" aria-hidden /> My account</NavLink>
        <Link to="/" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-navy-100 hover:bg-navy-800"><Globe className="h-4 w-4" aria-hidden /> Public site</Link>
      </nav>
      <div className="border-t border-navy-800 p-4">
        <p className="truncate text-sm font-semibold text-white">{user?.fullName}</p>
        <p className="truncate text-xs text-navy-300">{isAdmin ? 'Administrator' : user?.contactOrganisation || 'Response contact'}</p>
        <button type="button" onClick={doLogout} className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-navy-700 px-3 py-2 text-sm text-navy-100 hover:bg-navy-800">
          <LogOut className="h-4 w-4" aria-hidden /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-64 shrink-0 bg-navy-950 lg:fixed lg:inset-y-0 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-[1200] lg:hidden">
          <div className="absolute inset-0 bg-navy-950/60" onClick={() => setOpen(false)} aria-hidden />
          <aside className="absolute inset-y-0 left-0 w-72 bg-navy-950 shadow-xl">{sidebar}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-[1100] flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
          <button type="button" onClick={() => setOpen(true)} className="rounded-md p-2 hover:bg-slate-100" aria-label="Open menu"><Menu className="h-6 w-6" /></button>
          <span className="font-bold text-navy-900">RAERS {isAdmin ? 'Admin' : 'Responder'}</span>
          <button type="button" onClick={doLogout} className="rounded-md p-2 hover:bg-slate-100" aria-label="Sign out"><LogOut className="h-5 w-5" /></button>
        </header>
        {open && <button type="button" className="fixed right-4 top-4 z-[1300] rounded-full bg-white p-2 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>}
        <div className="border-b border-amber-300 bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-950">
          Controlled academic pilot. Treat incidents marked <strong>Simulated</strong> as exercises. Notifications are not proof that assistance was dispatched.
        </div>
        <main id="main" className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
