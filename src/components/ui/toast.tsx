"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Check, Info, X } from "lucide-react";

interface ToastAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

interface Toast {
  id: string;
  type: "success" | "error" | "warning" | "info";
  message: string;
  action?: ToastAction;
  createdAt: number;
  removing?: boolean;
}

interface ToastContextValue {
  showToast: (opts: {
    type: "success" | "error" | "warning" | "info";
    message: string;
    action?: ToastAction;
  }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}

const ICON_MAP = {
  error: <AlertCircle size={20} className="text-red-400 shrink-0" />,
  success: <Check size={20} className="text-primary shrink-0" />,
  warning: <AlertCircle size={20} className="text-chart-4 shrink-0" />,
  info: <Info size={20} className="text-muted-foreground shrink-0" />,
};

const BORDER_MAP = {
  error: "border-red-500/50",
  success: "border-primary/30",
  warning: "border-chart-4//30",
  info: "border-muted-foreground//30",
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [mounted, setMounted] = useState(false);
  const timersRef = useRef<Map<string, NodeJS.Timeout>>(new Map());

  useEffect(() => setMounted(true), []);

  const removeToast = useCallback((id: string) => {
    // Trigger exit animation
    setToasts((prev) =>
      prev.map((t) => (t.id === id ? { ...t, removing: true } : t))
    );
    // Remove after animation
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 200);
  }, []);

  const showToast = useCallback(
    (opts: {
      type: "success" | "error" | "warning" | "info";
      message: string;
      action?: ToastAction;
    }) => {
      const id = crypto.randomUUID();
      const toast: Toast = {
        id,
        type: opts.type,
        message: opts.message,
        action: opts.action,
        createdAt: Date.now(),
      };

      setToasts((prev) => {
        // Max 3 visible — remove oldest if at limit
        const next = [...prev, toast];
        if (next.length > 3) {
          const oldest = next[0];
          // Clear its auto-dismiss timer
          const timer = timersRef.current.get(oldest.id);
          if (timer) {
            clearTimeout(timer);
            timersRef.current.delete(oldest.id);
          }
          return next.slice(1);
        }
        return next;
      });

      // Auto-dismiss after 5000ms
      const timer = setTimeout(() => {
        removeToast(id);
        timersRef.current.delete(id);
      }, 5000);
      timersRef.current.set(id, timer);
    },
    [removeToast]
  );

  // Cleanup timers on unmount
  useEffect(() => {
    const currentTimers = timersRef.current;
    return () => {
      currentTimers.forEach((timer) => clearTimeout(timer));
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {mounted &&
        createPortal(<ToastContainer toasts={toasts} onDismiss={removeToast} />, document.body)}
    </ToastContext.Provider>
  );
}

function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: Toast[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex flex-col-reverse gap-2 items-center">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`max-w-[420px] w-auto px-4 py-3 rounded-lg border flex items-center gap-3 bg-card ${
            BORDER_MAP[toast.type]
          } ${
            toast.removing
              ? "animate-[toastOut_200ms_ease-in_forwards]"
              : "animate-[toastIn_200ms_ease-out_forwards]"
          }`}
        >
          {ICON_MAP[toast.type]}
          <span className="text-sm text-foreground">{toast.message}</span>
          {toast.action && toast.action.href && (
            <a
              href={toast.action.href}
              className="text-sm font-medium text-primary hover:text-primary/80 underline underline-offset-2 whitespace-nowrap"
            >
              {toast.action.label}
            </a>
          )}
          {toast.action && toast.action.onClick && (
            <button
              onClick={toast.action.onClick}
              className="text-sm font-medium text-primary hover:text-primary/80 underline underline-offset-2 whitespace-nowrap"
            >
              {toast.action.label}
            </button>
          )}
          <button
            onClick={() => onDismiss(toast.id)}
            className="ml-auto text-muted-foreground hover:text-foreground transition-colors"
          >
            <X size={16} />
          </button>
        </div>
      ))}
      <style>{`
        @keyframes toastIn {
          from {
            opacity: 0;
            transform: translateY(12px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes toastOut {
          from {
            opacity: 1;
            transform: translateY(0);
          }
          to {
            opacity: 0;
            transform: translateY(12px);
          }
        }
      `}</style>
    </div>
  );
}
