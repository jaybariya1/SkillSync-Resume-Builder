import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const DialogDescriptionContext = React.createContext(null);

function Dialog({ children, ...props }) {
  const [hasDescription, setHasDescription] = React.useState(false);
  const ctxValue = React.useMemo(() => ({ hasDescription, setHasDescription }), [hasDescription]);

  return (
    <DialogDescriptionContext.Provider value={ctxValue}>
      <DialogPrimitive.Root data-slot="dialog" {...props}>
        {children}
      </DialogPrimitive.Root>
    </DialogDescriptionContext.Provider>
  );
}

function DialogTrigger({ ...props }) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({ className, ...props }) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-foreground/45 backdrop-blur-[2px]",
        "data-[state=open]:animate-in data-[state=closed]:animate-out",
        "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 duration-150",
        "motion-reduce:animate-none motion-reduce:transition-none",
        className
      )}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  closeOnOverlayClick = true,
  closeOnEscape = true,
  onEscapeKeyDown,
  onPointerDownOutside,
  onInteractOutside,
  ...props
}) {
  const descCtx = React.useContext(DialogDescriptionContext);
  const hasExplicitDescribedBy = Object.prototype.hasOwnProperty.call(props, "aria-describedby");
  const describedByProps =
    !hasExplicitDescribedBy && descCtx && !descCtx.hasDescription
      ? { "aria-describedby": undefined }
      : {};

  const handleEscapeKeyDown = (event) => {
    onEscapeKeyDown?.(event);
    if (!closeOnEscape) {
      event.preventDefault();
    }
  };

  const handlePointerDownOutside = (event) => {
    onPointerDownOutside?.(event);
    if (!closeOnOverlayClick) {
      event.preventDefault();
    }
  };

  const handleInteractOutside = (event) => {
    onInteractOutside?.(event);
    if (!closeOnOverlayClick) {
      event.preventDefault();
    }
  };

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        onEscapeKeyDown={handleEscapeKeyDown}
        onPointerDownOutside={handlePointerDownOutside}
        onInteractOutside={handleInteractOutside}
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4",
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
        {showCloseButton && (
          <DialogPrimitive.Close
            type="button"
            aria-label="Close"
            data-slot="dialog-close-button"
            className={cn(
              "absolute top-4 right-4 inline-flex size-8 items-center justify-center rounded-md",
              "text-muted-foreground transition-colors duration-150 cursor-pointer",
              "hover:bg-secondary hover:text-foreground",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
              "disabled:pointer-events-none disabled:opacity-50"
            )}
          >
            <X className="size-4" aria-hidden="true" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1.5 text-left pr-8", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-lg font-semibold leading-snug tracking-tight text-foreground",
        className
      )}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }) {
  const descCtx = React.useContext(DialogDescriptionContext);
  const setHasDescription = descCtx?.setHasDescription;

  React.useLayoutEffect(() => {
    if (!setHasDescription) return undefined;
    setHasDescription(true);
    return () => setHasDescription(false);
  }, [setHasDescription]);

  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("font-sans text-sm leading-relaxed text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogClose,
};
