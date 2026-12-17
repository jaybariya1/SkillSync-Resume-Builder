import React from "react";
import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

const SIZE_STYLES = {
  sm: {
    wrapper: "gap-2",
    iconBox: "size-7 rounded-lg",
    icon: "size-3.5",
    wordmark: "text-base",
    badge: "px-1.5 py-0.5 text-[10px]",
  },
  md: {
    wrapper: "gap-2.5",
    iconBox: "size-8 rounded-lg",
    icon: "size-4",
    wordmark: "text-lg",
    badge: "px-1.5 py-0.5 text-[10px]",
  },
  lg: {
    wrapper: "gap-3",
    iconBox: "size-9 rounded-xl",
    icon: "size-4.5",
    wordmark: "text-xl",
    badge: "px-2 py-0.5 text-[11px]",
  },
};

export default function BrandLogo({
  to = "/",
  size = "md",
  className,
  ...props
}) {
  const styles = SIZE_STYLES[size] || SIZE_STYLES.md;

  const content = (
    <>
      <span
        data-slot="brand-logo-mark"
        aria-hidden="true"
        className={cn(
          "inline-flex shrink-0 items-center justify-center bg-primary text-primary-foreground shadow-xs",
          styles.iconBox
        )}
      >
        <Sparkles className={styles.icon} aria-hidden="true" />
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          className={cn(
            "font-heading font-bold tracking-tight text-foreground leading-none",
            styles.wordmark
          )}
        >
          SkillSync
        </span>{" "}
        <span
          className={cn(
            "inline-flex items-center rounded-full border border-primary/20 bg-primary-soft font-heading font-bold uppercase tracking-wider text-primary-soft-foreground leading-none",
            styles.badge
          )}
        >
          AI
        </span>
      </span>
    </>
  );

  const sharedClassName = cn(
    "inline-flex shrink-0 items-center select-none rounded-lg",
    styles.wrapper,
    className
  );

  if (to === null || to === false || to === "") {
    return (
      <span
        data-slot="brand-logo"
        data-size={size}
        className={sharedClassName}
        {...props}
      >
        {content}
      </span>
    );
  }

  return (
    <Link
      to={to}
      data-slot="brand-logo"
      data-size={size}
      className={cn(
        sharedClassName,
        "transition-opacity duration-150 hover:opacity-90 motion-reduce:transition-none",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      )}
      {...props}
    >
      {content}
    </Link>
  );
}
