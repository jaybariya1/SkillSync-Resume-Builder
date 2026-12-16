import * as React from "react";
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

const AlertDialogControlContext = React.createContext(null);

function AlertDialog({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  children,
  ...props
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const [hasDescription, setHasDescription] = React.useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? Boolean(controlledOpen) : uncontrolledOpen;

  const onOpenChangeRef = React.useRef(onOpenChange);
  React.useLayoutEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);

  const handleOpenChange = React.useCallback(
    (nextOpen) => {
      if (!isControlled) {
        setUncontrolledOpen(nextOpen);
      }
      onOpenChangeRef.current?.(nextOpen);
    },
    [isControlled]
  );

  const requestClose = React.useCallback(() => {
    handleOpenChange(false);
  }, [handleOpenChange]);

  const ctxValue = React.useMemo(
    () => ({ requestClose, hasDescription, setHasDescription }),
    [requestClose, hasDescription]
  );

  return (
    <AlertDialogControlContext.Provider value={ctxValue}>
      <AlertDialogPrimitive.Root
        data-slot="alert-dialog"
        open={open}
        onOpenChange={handleOpenChange}
        {...props}
      >
        {children}
      </AlertDialogPrimitive.Root>
    </AlertDialogControlContext.Provider>
  );
}

function AlertDialogTrigger({ ...props }) {
  return <AlertDialogPrimitive.Trigger data-slot="alert-dialog-trigger" {...props} />;
}

function AlertDialogPortal({ ...props }) {
  return <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props} />;
}

function AlertDialogOverlay({ className, ...props }) {
  return (
    <AlertDialogPrimitive.Overlay
      data-slot="alert-dialog-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-foreground/50 backdrop-blur-[2px]",
        "data-[state=open]:animate-in data-[state=closed]:animate-out",
        "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-150",
        "motion-reduce:animate-none motion-reduce:transition-none",
        className
      )}
      {...props}
    />
  );
}

function AlertDialogContent({ className, children, ...props }) {
  const ctx = React.useContext(AlertDialogControlContext);
  const hasExplicitDescribedBy = Object.prototype.hasOwnProperty.call(props, "aria-describedby");
  const describedByProps =
    !hasExplicitDescribedBy && ctx && !ctx.hasDescription
      ? { "aria-describedby": undefined }
      : {};

  return (
    <AlertDialogPortal>
      <AlertDialogOverlay />
      <AlertDialogPrimitive.Content
        data-slot="alert-dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4",
          "rounded-xl border border-border bg-card p-6 text-card-foreground shadow-lg outline-none",
          "data-[state=open]:animate-in data-[state=closed]:animate-out",
          "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
          "data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 duration-150",
          "motion-reduce:animate-none motion-reduce:transition-none",
          className
        )}
        {...describedByProps}
        {...props}
      >
        {children}
      </AlertDialogPrimitive.Content>
    </AlertDialogPortal>
  );
}

function AlertDialogHeader({ className, ...props }) {
  return (
    <div
      data-slot="alert-dialog-header"
      className={cn("flex flex-col gap-2 text-left", className)}
      {...props}
    />
  );
}

function AlertDialogFooter({ className, ...props }) {
  return (
    <div
      data-slot="alert-dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    />
  );
}

function AlertDialogTitle({ className, ...props }) {
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      className={cn(
        "font-heading text-lg font-semibold leading-snug tracking-tight text-foreground",
        className
      )}
      {...props}
    />
  );
}

function AlertDialogDescription({ className, ...props }) {
  const ctx = React.useContext(AlertDialogControlContext);
  const setHasDescription = ctx?.setHasDescription;

  React.useLayoutEffect(() => {
    if (!setHasDescription) return undefined;
    setHasDescription(true);
    return () => setHasDescription(false);
  }, [setHasDescription]);

  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      className={cn("font-sans text-sm leading-relaxed text-muted-foreground", className)}
      {...props}
    />
  );
}

function AlertDialogAction({
  className,
  variant = "default",
  loading = false,
  preventClose = false,
  disabled,
  onClick,
  onKeyDown,
  tabIndex,
  children,
  asChild = false,
  ...props
}) {
  const ctx = React.useContext(AlertDialogControlContext);
  const [internalPending, setInternalPending] = React.useState(false);
  const pendingRef = React.useRef(false);
  const mountedRef = React.useRef(true);
  const preventCloseRef = React.useRef(preventClose);

  React.useLayoutEffect(() => {
    preventCloseRef.current = preventClose;
  }, [preventClose]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pendingRef.current = false;
    };
  }, []);

  const isPending = Boolean(loading || internalPending);
  const isDisabled = Boolean(disabled || isPending);

  const handleClick = (event) => {
    if (isDisabled || pendingRef.current) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (preventCloseRef.current) {
      event.preventDefault();
    }

    if (!onClick) return;

    const result = onClick(event);
    if (result && typeof result.then === "function") {
      // Keep dialog open until the async action resolves successfully
      event.preventDefault();
      pendingRef.current = true;
      setInternalPending(true);
      result
        .then((resolvedValue) => {
          pendingRef.current = false;
          if (!mountedRef.current) return;
          setInternalPending(false);
          if (!preventCloseRef.current && resolvedValue !== false) {
            ctx?.requestClose();
          }
        })
        .catch(() => {
          // Stay open on failure so the caller can show an error and allow retry
          pendingRef.current = false;
          if (mountedRef.current) {
            setInternalPending(false);
          }
        });
    }
  };

  const handleKeyDown = (event) => {
    if ((isDisabled || pendingRef.current) && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onKeyDown?.(event);
  };

  let slotChildren = children;
  if (asChild && React.isValidElement(children)) {
    const childOverrides = {};
    if (isDisabled) {
      childOverrides.tabIndex = -1;
      childOverrides["aria-disabled"] = true;
      childOverrides.onClick = (event) => {
        event.preventDefault();
        event.stopPropagation();
      };
      childOverrides.onKeyDown = (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        children.props?.onKeyDown?.(event);
      };
    }
    if (isPending) {
      childOverrides["aria-busy"] = true;
    }

    if (isPending && children.props?.children !== undefined) {
      slotChildren = React.cloneElement(
        children,
        childOverrides,
        <>
          <Loader2
            className="size-4 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          {children.props.children}
        </>
      );
    } else if (Object.keys(childOverrides).length > 0) {
      slotChildren = React.cloneElement(children, childOverrides);
    }
  }

  return (
    <AlertDialogPrimitive.Action
      data-slot="alert-dialog-action"
      data-loading={isPending ? "true" : undefined}
      data-disabled={isDisabled ? "true" : undefined}
      aria-busy={isPending || undefined}
      disabled={!asChild ? isDisabled : undefined}
      aria-disabled={asChild && isDisabled ? true : undefined}
      tabIndex={asChild && isDisabled ? -1 : tabIndex}
      asChild={asChild}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className={cn(buttonVariants({ variant }), className)}
      {...props}
    >
      {asChild ? (
        slotChildren
      ) : (
        <>
          {isPending && (
            <Loader2
              className="size-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          {children}
        </>
      )}
    </AlertDialogPrimitive.Action>
  );
}

function AlertDialogCancel({ className, ...props }) {
  return (
    <AlertDialogPrimitive.Cancel
      data-slot="alert-dialog-cancel"
      className={cn(buttonVariants({ variant: "outline" }), className)}
      {...props}
    />
  );
}

export {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogPortal,
  AlertDialogOverlay,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
};
