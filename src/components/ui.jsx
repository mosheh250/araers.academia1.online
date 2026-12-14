import { useEffect, useRef } from 'react';
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, CircleDot, Clock, Info, Loader2, Send, ShieldCheck, UserCheck,
  Activity, Archive, Eye, FlaskConical, X, XCircle, MinusCircle,
} from 'lucide-react';
import { statusMeta, labelFor, INJURY_SEVERITIES, ATTEMPT_STATUSES } from '@shared/constants.js';

const TONES = {
  slate: 'bg-slate-100 text-slate-800 ring-slate-300',
  amber: 'bg-amber-50 text-amber-900 ring-amber-300',
  green: 'bg-emerald-50 text-emerald-900 ring-emerald-300',
  blue: 'bg-sky-50 text-sky-900 ring-sky-300',
  red: 'bg-alert-50 text-alert-800 ring-alert-500/30',
};

const STATUS_ICONS = {
  submitted: CircleDot,
  under_review: Eye,
  notification_sent: Send,
  acknowledged: ShieldCheck,
  assigned: UserCheck,
  in_progress: Activity,
  resolved: CheckCircle2,
  closed: Archive,
};

export function Badge({ tone = 'slate', icon: Icon, children, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${TONES[tone]} ${className}`}>
      {Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}
      {children}
    </span>
  );
}

/** Status badge: icon + text label so status is never conveyed by colour alone. */
export function StatusBadge({ status }) {
  const meta = statusMeta(status);
  return <Badge tone={meta.tone} icon={STATUS_ICONS[status] || CircleDot}>{meta.label}</Badge>;
}

const SEVERITY_TONE = { unknown: 'slate', none: 'slate', minor: 'amber', serious: 'red', critical: 'red', fatal: 'red' };
export function SeverityBadge({ severity }) {
  const tone = SEVERITY_TONE[severity] || 'slate';
  return <Badge tone={tone} icon={tone === 'red' ? AlertTriangle : undefined}>{labelFor(INJURY_SEVERITIES, severity)}</Badge>;
}

const ATTEMPT_TONE = { pending: ['slate', Clock], sent: ['blue', Send], delivered: ['green', CheckCircle2], failed: ['red', XCircle], skipped: ['slate', MinusCircle] };
export function AttemptBadge({ status }) {
  const [tone, Icon] = ATTEMPT_TONE[status] || ['slate', CircleDot];
  return <Badge tone={tone} icon={Icon}>{labelFor(ATTEMPT_STATUSES, status)}</Badge>;
}

export function SimulatedBadge({ show = true }) {
  if (!show) return null;
  return <Badge tone="amber" icon={FlaskConical}>Simulated</Badge>;
}

export function Spinner({ label = 'Loading…', className = '' }) {
  return (
    <div className={`flex items-center justify-center gap-2 py-10 text-sm text-slate-600 ${className}`} role="status">
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> {label}
    </div>
  );
}

const ALERT = {
  info: ['border-navy-200 bg-navy-50 text-navy-900', Info],
  warning: ['border-amber-300 bg-amber-50 text-amber-950', AlertTriangle],
  error: ['border-alert-500/40 bg-alert-50 text-alert-800', XCircle],
  success: ['border-emerald-300 bg-emerald-50 text-emerald-900', CheckCircle2],
};
export function Alert({ type = 'info', title, children, className = '' }) {
  const [cls, Icon] = ALERT[type];
  return (
    <div className={`flex gap-3 rounded-lg border p-3 sm:p-4 ${cls} ${className}`} role={type === 'error' ? 'alert' : undefined}>
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div className="text-sm">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon = Info, title, children, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
      <Icon className="h-10 w-10 text-slate-400" aria-hidden />
      <p className="mt-3 font-semibold text-slate-800">{title}</p>
      {children && <p className="mt-1 max-w-md text-sm text-slate-600">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Pagination({ page, totalPages, total, onChange }) {
  if (!total) return null;
  return (
    <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-3 py-3 text-sm text-slate-600">
      <span>{total} record{total === 1 ? '' : 's'} · page {page} of {totalPages}</span>
      <div className="flex gap-1">
        <button type="button" className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" /> Prev
        </button>
        <button type="button" className="btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)} aria-label="Next page">
          Next <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector('input,select,textarea,button')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  const width = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' }[size];
  return (
    <div className="fixed inset-0 z-[1500] flex items-end justify-center bg-navy-950/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={`max-h-[92vh] w-full ${width} overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl`}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
          <h2 className="text-lg font-semibold text-navy-900">{title}</h2>
          <button type="button" className="rounded p-1 hover:bg-slate-100" onClick={onClose} aria-label="Close dialog"><X className="h-5 w-5" /></button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function StatCard({ label, value, icon: Icon, tone = 'navy', hint }) {
  const tones = {
    navy: 'bg-navy-50 text-navy-800',
    red: 'bg-alert-50 text-alert-700',
    amber: 'bg-amber-50 text-amber-800',
    green: 'bg-emerald-50 text-emerald-800',
    slate: 'bg-slate-100 text-slate-700',
  };
  return (
    <div className="card flex items-start gap-3 p-4">
      {Icon && <div className={`rounded-lg p-2.5 ${tones[tone]}`}><Icon className="h-5 w-5" aria-hidden /></div>}
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        <p className="mt-0.5 text-2xl font-bold text-navy-900 tabular-nums">{value ?? '—'}</p>
        {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Field({ label, htmlFor, error, hint, required, children, className = '' }) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={htmlFor} className="label">
          {label} {required ? <span className="text-alert-700" aria-hidden>*</span> : <span className="font-normal text-slate-500">(optional)</span>}
        </label>
      )}
      {children}
      {hint && !error && <p className="hint">{hint}</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, id }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3">
      <input id={id} type="checkbox" className="mt-1 h-4 w-4 rounded border-slate-300 text-navy-700 focus:ring-navy-500" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="text-sm font-medium text-slate-800">{label}</span>
        {description && <span className="block text-xs text-slate-500">{description}</span>}
      </span>
    </label>
  );
}
