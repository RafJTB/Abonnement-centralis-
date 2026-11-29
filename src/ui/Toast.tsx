import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

interface ToastOptions {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Durée en ms (5 s par défaut). */
  duration?: number;
  tone?: 'default' | 'error';
}

interface ToastState extends ToastOptions {
  id: number;
}

const ToastContext = createContext<(t: ToastOptions) => void>(() => {});

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const counter = useRef(0);

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current);
    setToast(null);
  }, []);

  const show = useCallback((t: ToastOptions) => {
    window.clearTimeout(timer.current);
    const id = ++counter.current;
    setToast({ duration: 5000, ...t, id });
  }, []);

  useEffect(() => {
    if (!toast) return;
    timer.current = window.setTimeout(dismiss, toast.duration);
    return () => window.clearTimeout(timer.current);
  }, [toast, dismiss]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-zone" role="status" aria-live="polite">
        {toast && (
          <div key={toast.id} className={`toast ${toast.tone === 'error' ? 'is-error' : ''}`}>
            <span className="toast-msg">{toast.message}</span>
            {toast.actionLabel && (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  toast.onAction?.();
                  dismiss();
                }}
              >
                {toast.actionLabel}
              </button>
            )}
            <span className="toast-timer" style={{ animationDuration: `${toast.duration}ms` }} aria-hidden="true" />
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
