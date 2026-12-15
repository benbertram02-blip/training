import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

interface ToastAction {
  label: string;
  run: () => void;
}

interface ToastState {
  id: number;
  message: string;
  action?: ToastAction;
}

type Show = (message: string, action?: ToastAction, ms?: number) => void;

const ToastContext = createContext<Show>(() => undefined);

export function useToast(): Show {
  return useContext(ToastContext);
}

/** Kurze Meldung unten, optional mit „Rückgängig“. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const counter = useRef(0);

  const show = useCallback<Show>((message, action, ms = 6000) => {
    window.clearTimeout(timer.current);
    counter.current += 1;
    setToast({ id: counter.current, message, ...(action ? { action } : {}) });
    timer.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+var(--toast-bottom,84px))] z-[60] flex justify-center px-4"
      >
        {toast && (
          <div
            key={toast.id}
            role="status"
            className="animate-sheet pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-fg py-2 pr-2 pl-4 text-bg shadow-lg"
          >
            <span className="flex-1 text-[15px]">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                className="min-h-12 rounded-xl px-3 text-[15px] font-semibold text-bg underline-offset-2 active:bg-black/10"
                onClick={() => {
                  toast.action?.run();
                  setToast(null);
                }}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
