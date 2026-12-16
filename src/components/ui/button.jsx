import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap",
    "font-sans font-medium tracking-[-0.01em] text-sm",
    "rounded-lg",
    "transition-colors transition-shadow duration-150 ease-out motion-reduce:transition-none",
    "select-none cursor-pointer",
    "outline-none",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:pointer-events-none disabled:opacity-50",
    "aria-disabled:pointer-events-none aria-disabled:opacity-50 aria-disabled:cursor-not-allowed",
    "[&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0",
  ].join(" "),
  {
    variants: {
      variant: {
        default: [
          "bg-primary text-primary-foreground",
          "shadow-xs",
          "hover:bg-primary-hover",
          "active:bg-primary-hover/95",
        ].join(" "),

        secondary: [
          "bg-secondary text-secondary-foreground",
          "border border-border/80 shadow-xs",
          "hover:bg-secondary/80 hover:border-border",
          "active:bg-secondary/70",
        ].join(" "),

        outline: [
          "bg-card text-foreground",
          "border border-border shadow-xs",
          "hover:bg-secondary hover:text-foreground",
          "active:bg-secondary/80",
        ].join(" "),

        ghost: [
          "bg-transparent text-foreground-secondary",
          "border border-transparent",
          "hover:bg-secondary hover:text-foreground",
          "active:bg-secondary/80",
        ].join(" "),

        destructive: [
          "bg-destructive text-destructive-foreground",
          "shadow-xs",
          "hover:bg-destructive/90",
          "active:bg-destructive/85",
          "focus-visible:ring-destructive",
        ].join(" "),

        link: [
          "bg-transparent text-primary",
          "underline-offset-4 hover:underline hover:text-primary-hover",
          "h-auto p-0 shadow-none",
        ].join(" "),

        ai: [
          "bg-primary text-primary-foreground",
          "shadow-xs ring-1 ring-inset ring-white/15",
          "hover:bg-primary-hover hover:shadow-sm",
          "active:bg-primary-hover/95",
        ].join(" "),

        warm: [
          "bg-primary-soft text-primary-soft-foreground",
          "border border-primary/25 shadow-xs",
          "hover:bg-primary/10 hover:border-primary/35",
          "active:bg-primary/15",
        ].join(" "),
      },

      size: {
        xs: "h-7 px-2.5 text-xs rounded-md gap-1",
        sm: "h-8 px-3 text-xs rounded-md gap-1.5",
        default: "h-9 px-4 text-sm rounded-lg gap-2",
        lg: "h-11 px-5 text-sm rounded-lg gap-2",
        xl: "h-12 px-6 text-base rounded-xl gap-2.5",
        icon: "size-9 rounded-lg",
        "icon-sm": "size-8 rounded-md",
        "icon-lg": "size-11 rounded-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

function Button({
  className,
  variant,
  size,
  type,
  asChild = false,
  loading = false,
  disabled,
  onClick,
  onKeyDown,
  tabIndex,
  children,
  ...props
}) {
  const Comp = asChild ? Slot : "button";
  const isDisabled = Boolean(disabled || loading);

  const handleClick = (event) => {
    if (isDisabled) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClick?.(event);
  };

  const handleKeyDown = (event) => {
    if (isDisabled && (event.key === "Enter" || event.key === " ")) {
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
    if (loading) {
      childOverrides["aria-busy"] = true;
    }

    if (loading && children.props?.children !== undefined) {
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
    <Comp
      data-slot="button"
      data-loading={loading ? "true" : undefined}
      data-disabled={isDisabled ? "true" : undefined}
      type={!asChild ? type || "button" : type}
      aria-busy={loading || undefined}
      disabled={!asChild ? isDisabled : undefined}
      aria-disabled={asChild && isDisabled ? true : undefined}
      tabIndex={asChild && isDisabled ? -1 : tabIndex}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    >
      {asChild ? (
        slotChildren
      ) : (
        <>
          {loading && (
            <Loader2
              className="size-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          {children}
        </>
      )}
    </Comp>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export { Button, buttonVariants };
