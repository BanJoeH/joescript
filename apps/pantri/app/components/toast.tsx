import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import { cn } from "~/lib/utils";

type ToastInput = {
  title: string;
  message: string;
  /** One optional action, e.g. Undo. Toasts with an action stay up longer. */
  action?: { label: string; onClick: () => void };
};

type ToastItem = ToastInput & { id: string };

type ToastContextValue = {
  toast: (input: ToastInput) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const DISMISS_MS = 2000;
const DISMISS_WITH_ACTION_MS = 5000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (input: ToastInput) => {
      const id = crypto.randomUUID();
      setToasts((current) => [...current, { ...input, id }]);
      window.setTimeout(() => dismiss(id), input.action ? DISMISS_WITH_ACTION_MS : DISMISS_MS);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 md:bottom-4"
      >
        {toasts.map((item) => (
          <div
            className={cn(
              "pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-xl border-2 border-white bg-white py-2 pr-2 pl-4 text-charcoal-0 shadow-[0_8px_24px_rgba(0,0,0,0.45)]",
              !item.action && "py-3",
              "animate-in zoom-in-95 slide-in-from-bottom-4 duration-150",
            )}
            key={item.id}
            role="status"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold uppercase tracking-[0.06em] text-charcoal-0">
                {item.title}
              </p>
              <p className="text-sm text-charcoal-0/70">{item.message}</p>
            </div>
            {item.action ? (
              <button
                className="h-10 shrink-0 rounded-lg bg-charcoal-0 px-4 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                onClick={() => {
                  item.action?.onClick();
                  dismiss(item.id);
                }}
                type="button"
              >
                {item.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return context;
}

/** Fire once when a fetcher finishes a submission with data. */
export function useFetcherSuccessToast<T>(
  fetcher: { state: string; data: T | undefined },
  onSuccess: (data: T) => void,
) {
  const prevState = useRef(fetcher.state);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  useEffect(() => {
    const wasBusy = prevState.current !== "idle";
    prevState.current = fetcher.state;
    if (!wasBusy || fetcher.state !== "idle" || fetcher.data === undefined) return;
    onSuccessRef.current(fetcher.data);
  }, [fetcher.state, fetcher.data]);
}
