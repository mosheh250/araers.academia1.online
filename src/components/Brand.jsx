import { Link } from 'react-router-dom';

export function Logo({ className = 'h-9 w-9' }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="14" fill="#0f1d38" />
      <path d="M32 12 52 48H12Z" fill="#c8102e" />
      <rect x="29.5" y="24" width="5" height="13" rx="2" fill="#fff" />
      <circle cx="32" cy="42" r="2.8" fill="#fff" />
    </svg>
  );
}

export function Brand({ to = '/', light = false }) {
  return (
    <Link to={to} className="flex items-center gap-2.5" aria-label="RAERS home">
      <Logo />
      <span className="leading-tight">
        <span className={`block text-lg font-extrabold tracking-tight ${light ? 'text-white' : 'text-navy-900'}`}>RAERS</span>
        <span className={`block text-[10px] font-medium uppercase tracking-wider ${light ? 'text-navy-200' : 'text-slate-500'}`}>Road Accident Emergency Response</span>
      </span>
    </Link>
  );
}
