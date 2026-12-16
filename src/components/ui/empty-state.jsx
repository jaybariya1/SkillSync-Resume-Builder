import * as React from "react";
import { cn } from "@/lib/utils";

function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  className,
  children,
  ...props
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center justify-center text-center",
        "rounded-xl border border-dashed border-border bg-card",
        compact ? "px-6 py-8" : "px-8 py-12",
        className
      )}
      {...props}
    >
      {icon && (
        <div
          data-slot="empty-state-icon"
          className={cn(
            "mb-4 flex items-center justify-center rounded-xl border border-border bg-secondary text-muted-foreground",
            compact ? "size-11" : "size-12"
          )}
        >
          {icon}
        </div>
      )}
      {title && (
        <h3
          data-slot="empty-state-title"
          className="font-heading text-base font-semibold tracking-tight text-foreground"
        >
          {title}
        </h3>
      )}
      {description && (
        <p
          data-slot="empty-state-description"
          className="mt-1.5 max-w-sm font-sans text-sm leading-relaxed text-muted-foreground"
        >
          {description}
        </p>
      )}
      {children && <div className="mt-4 w-full">{children}</div>}
      {action && (
        <div data-slot="empty-state-action" className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {action}
        </div>
      )}
    </div>
  );
}

export { EmptyState };
