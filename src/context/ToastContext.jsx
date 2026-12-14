import { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, BellRing } from 'lucide-react';

const ToastContext = createContext(() => {});

const STYLES = {
  success: { cls: 'border-emerald-300 bg-emerald-50 text-emerald-900', Icon: CheckCircle2 },
  error: { cls: 'border-alert-500/40 bg-alert-50 text-alert-800', Icon: AlertTriangle },
  info: { cls: 'border-navy-200 bg-white text-navy-900', Icon: Info },
  alert: { cls: 'border-amber-300 bg-amber-50 text-amber-900', Icon: BellRing },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((message, type = 'info', timeout = 5000) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-3), { id, message, type }]);
    if (timeout) setTimeout(() => dismiss(id), timeout);
  }, [dismiss]);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[2000] flex flex-col items-center gap-2 px-4 sm:bottom-auto sm:right-4 sm:top-4 sm:items-end" aria-live="polite" role="status">
        {toasts.map(({ id, message, type }) => {
          const { cls, Icon } = STYLES[type] || STYLES.info;
          return (
            <div key={id} className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border px-4 py-3 shadow-lg ${cls}`}>
              <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
              <p className="flex-1 text-sm font-medium">{message}</p>
              <button type="button" onClick={() => dismiss(id)} className="rounded p-0.5 hover:bg-black/5" aria-label="Dismiss notification">
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
