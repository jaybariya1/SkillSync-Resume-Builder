import * as React from "react";
import { cva } from "class-variance-authority";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

const toastVariants = cva(
  [
    "pointer-events-auto relative flex w-full items-start gap-3",
    "rounded-xl border p-4 shadow-md",
    "font-sans text-sm transition-all duration-200",
    "animate-in fade-in-0 slide-in-from-bottom-2",
    "motion-reduce:animate-none motion-reduce:transition-none",
  ].join(" "),
  {
    variants: {
      variant: {
        default: "border-border bg-card text-card-foreground",
        success:
          "border-success/30 bg-card text-card-foreground [&_[data-slot=toast-icon]]:text-success-soft-foreground",
        warning:
          "border-warning/35 bg-card text-card-foreground [&_[data-slot=toast-icon]]:text-warning-soft-foreground",
        destructive:
          "border-destructive/35 bg-card text-card-foreground [&_[data-slot=toast-icon]]:text-destructive-soft-foreground",
        info:
          "border-info/30 bg-card text-card-foreground [&_[data-slot=toast-icon]]:text-info-soft-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

const VARIANT_ICONS = {
  success: CheckCircle2,
  warning: AlertTriangle,
  destructive: AlertCircle,
  info: Info,
};

const MAX_TOASTS = 5;
const DEFAULT_DURATION_MS = 4500;

const ToastDispatchContext = React.createContext(null);
const ToastStateContext = React.createContext([]);

function isAssertiveVariant(variant) {
  return variant === "destructive" || variant === "warning";
}

function ToastBanner({
  variant = "default",
  title,
  description,
  onDismiss,
  onPause,
  onResume,
  className,
  includeLiveRegion = true,
  ...props
}) {
  const Icon = VARIANT_ICONS[variant] || null;
  const isAssertive = isAssertiveVariant(variant);
  const hoveredRef = React.useRef(false);
  const focusedRef = React.useRef(false);

  const handleMouseEnter = (e) => {
    hoveredRef.current = true;
    onPause?.();
    props.onMouseEnter?.(e);
  };

  const handleMouseLeave = (e) => {
    hoveredRef.current = false;
    if (!focusedRef.current) {
      onResume?.();
    }
    props.onMouseLeave?.(e);
  };

  const handleFocus = (e) => {
    focusedRef.current = true;
    onPause?.();
    props.onFocus?.(e);
  };

  const handleBlur = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      focusedRef.current = false;
      if (!hoveredRef.current) {
        onResume?.();
      }
    }
    props.onBlur?.(e);
  };

  const { onMouseEnter: _me, onMouseLeave: _ml, onFocus: _f, onBlur: _b, ...restProps } = props;

  return (
    <div
      data-slot="toast"
      data-variant={variant}
      role={isAssertive ? "alert" : "status"}
      aria-live={includeLiveRegion ? (isAssertive ? "assertive" : "polite") : undefined}
      aria-atomic="true"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
      className={cn(toastVariants({ variant }), className)}
      {...restProps}
    >
      {Icon && (
        <Icon
          data-slot="toast-icon"
          className="mt-0.5 size-4 shrink-0"
          aria-hidden="true"
        />
      )}
      <div className="flex-1 min-w-0">
        {title && (
          <p data-slot="toast-title" className="font-medium leading-snug text-foreground">
            {title}
          </p>
        )}
        {description && (
          <p
            data-slot="toast-description"
            className={cn("text-xs leading-relaxed text-muted-foreground", title && "mt-1")}
          >
            {description}
          </p>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className={cn(
            "inline-flex size-6 shrink-0 items-center justify-center rounded-md",
            "text-muted-foreground transition-colors duration-150 cursor-pointer",
            "hover:bg-secondary hover:text-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-card"
          )}
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function ToastViewport({ toasts, onDismiss, onPause, onResume, className }) {
  const list = Array.isArray(toasts) ? toasts : [];
  const politeToasts = list.filter((item) => !isAssertiveVariant(item.variant));
  const assertiveToasts = list.filter((item) => isAssertiveVariant(item.variant));

  return (
    <div
      role="region"
      aria-label="Notifications"
      data-slot="toast-viewport"
      className={cn(
        "pointer-events-none fixed right-4 bottom-4 z-[100] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2",
        className
      )}
    >
      <div
        aria-live="polite"
        aria-relevant="additions text"
        className="flex flex-col gap-2 empty:hidden"
      >
        {politeToasts.map((item) => (
          <ToastBanner
            key={item.id}
            variant={item.variant}
            title={item.title}
            description={item.description}
            includeLiveRegion={false}
            onDismiss={() => onDismiss(item.id)}
            onPause={() => onPause?.(item.id)}
            onResume={() => onResume?.(item.id)}
          />
        ))}
      </div>
      <div
        aria-live="assertive"
        aria-relevant="additions text"
        className="flex flex-col gap-2 empty:hidden"
      >
        {assertiveToasts.map((item) => (
          <ToastBanner
            key={item.id}
            variant={item.variant}
            title={item.title}
            description={item.description}
            includeLiveRegion={false}
            onDismiss={() => onDismiss(item.id)}
            onPause={() => onPause?.(item.id)}
            onResume={() => onResume?.(item.id)}
          />
        ))}
      </div>
    </div>
  );
}

function ToastProvider({ children }) {
  const [toasts, setToasts] = React.useState([]);
  const toastsRef = React.useRef([]);
  const timersRef = React.useRef(new Map());
  const pausedIdsRef = React.useRef(new Set());
  const seqRef = React.useRef(0);
  const mountedRef = React.useRef(true);

  const clearTimer = React.useCallback((id) => {
    const entry = timersRef.current.get(id);
    if (entry?.timerId) {
      clearTimeout(entry.timerId);
    }
    timersRef.current.delete(id);
  }, []);

  const dismiss = React.useCallback(
    (id) => {
      clearTimer(id);
      pausedIdsRef.current.delete(id);
      const next = toastsRef.current.filter((item) => item.id !== id);
      if (next.length !== toastsRef.current.length) {
        toastsRef.current = next;
        if (mountedRef.current) {
          setToasts(next);
        }
      }
    },
    [clearTimer]
  );

  const dismissAll = React.useCallback(() => {
    timersRef.current.forEach((entry) => {
      if (entry?.timerId) clearTimeout(entry.timerId);
    });
    timersRef.current.clear();
    pausedIdsRef.current.clear();
    if (toastsRef.current.length > 0) {
      toastsRef.current = [];
      if (mountedRef.current) {
        setToasts([]);
      }
    }
  }, []);

  const scheduleAutoDismiss = React.useCallback(
    (id, durationMs) => {
      clearTimer(id);
      if (!(durationMs > 0)) return;

      if (pausedIdsRef.current.has(id)) {
        timersRef.current.set(id, {
          timerId: null,
          remainingMs: durationMs,
          startedAt: Date.now(),
          paused: true,
        });
        return;
      }

      const startedAt = Date.now();
      const timerId = setTimeout(() => {
        timersRef.current.delete(id);
        pausedIdsRef.current.delete(id);
        const next = toastsRef.current.filter((item) => item.id !== id);
        toastsRef.current = next;
        if (mountedRef.current) {
          setToasts(next);
        }
      }, durationMs);

      timersRef.current.set(id, {
        timerId,
        remainingMs: durationMs,
        startedAt,
        paused: false,
      });
    },
    [clearTimer]
  );

  const pauseTimer = React.useCallback((id) => {
    pausedIdsRef.current.add(id);
    const entry = timersRef.current.get(id);
    if (!entry || entry.paused) return;
    if (entry.timerId) {
      clearTimeout(entry.timerId);
    }
    const elapsed = Math.max(0, Date.now() - entry.startedAt);
    const remainingMs = Math.max(0, entry.remainingMs - elapsed);
    timersRef.current.set(id, {
      timerId: null,
      remainingMs,
      startedAt: entry.startedAt,
      paused: true,
    });
  }, []);

  const resumeTimer = React.useCallback(
    (id) => {
      pausedIdsRef.current.delete(id);
      const entry = timersRef.current.get(id);
      if (!entry || !entry.paused) return;
      if (entry.remainingMs <= 0) {
        dismiss(id);
        return;
      }
      scheduleAutoDismiss(id, entry.remainingMs);
    },
    [dismiss, scheduleAutoDismiss]
  );

  const toast = React.useCallback(
    ({
      id: explicitId,
      title,
      description,
      variant = "default",
      duration = DEFAULT_DURATION_MS,
      allowDuplicate = false,
    }) => {
      const dedupeKey = explicitId || `${variant}|${title || ""}|${description || ""}`;
      const current = toastsRef.current;

      if (!allowDuplicate) {
        const existingIndex = current.findIndex((item) => item.dedupeKey === dedupeKey);
        if (existingIndex !== -1) {
          const existing = current[existingIndex];
          const updatedItem = { ...existing, title, description, variant };
          const next = [
            ...current.slice(0, existingIndex),
            ...current.slice(existingIndex + 1),
            updatedItem,
          ];
          toastsRef.current = next;
          scheduleAutoDismiss(existing.id, duration);
          if (mountedRef.current) {
            setToasts(next);
          }
          return existing.id;
        }
      }

      const id = explicitId || `toast-${++seqRef.current}`;
      const next = [...current, { id, dedupeKey, title, description, variant }];

      while (next.length > MAX_TOASTS) {
        const evicted = next.shift();
        clearTimer(evicted.id);
        pausedIdsRef.current.delete(evicted.id);
      }

      toastsRef.current = next;
      scheduleAutoDismiss(id, duration);

      if (mountedRef.current) {
        setToasts(next);
      }
      return id;
    },
    [clearTimer, scheduleAutoDismiss]
  );

  React.useEffect(() => {
    mountedRef.current = true;
    const timers = timersRef.current;
    const pausedIds = pausedIdsRef.current;
    return () => {
      mountedRef.current = false;
      timers.forEach((entry) => {
        if (entry?.timerId) clearTimeout(entry.timerId);
      });
      timers.clear();
      pausedIds.clear();
    };
  }, []);

  const dispatchValue = React.useMemo(
    () => ({ toast, dismiss, dismissAll }),
    [toast, dismiss, dismissAll]
  );

  return (
    <ToastDispatchContext.Provider value={dispatchValue}>
      <ToastStateContext.Provider value={toasts}>
        {children}
        <ToastViewport
          toasts={toasts}
          onDismiss={dismiss}
          onPause={pauseTimer}
          onResume={resumeTimer}
        />
      </ToastStateContext.Provider>
    </ToastDispatchContext.Provider>
  );
}

function useToast() {
  const ctx = React.useContext(ToastDispatchContext);
  if (!ctx) {
    throw new Error("useToast must be used within a <ToastProvider>");
  }
  return ctx;
}

function useToastState() {
  return React.useContext(ToastStateContext);
}

// eslint-disable-next-line react-refresh/only-export-components
export { ToastProvider, ToastViewport, ToastBanner, toastVariants, useToast, useToastState };
