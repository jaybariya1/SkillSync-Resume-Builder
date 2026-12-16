import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  [
    "inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 w-fit",
    "rounded-md border px-2.5 py-0.5 text-xs font-medium font-sans",
    "[&>svg]:size-3 [&>svg]:pointer-events-none",
    "transition-[color,background-color,border-color,box-shadow] duration-150 overflow-hidden",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
  ].join(" "),
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary-hover",
        secondary:
          "border-border/60 bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/80",
        accent:
          "border-primary/20 bg-primary-soft text-primary-soft-foreground [a&]:hover:bg-primary/15",
        destructive:
          "border-destructive/25 bg-destructive-soft text-destructive-soft-foreground [a&]:hover:bg-destructive/15",
        success:
          "border-success/25 bg-success-soft text-success-soft-foreground [a&]:hover:bg-success/15",
        warning:
          "border-warning/30 bg-warning-soft text-warning-soft-foreground [a&]:hover:bg-warning/15",
        info:
          "border-info/25 bg-info-soft text-info-soft-foreground [a&]:hover:bg-info/15",
        outline:
          "border-border bg-card text-foreground-secondary [a&]:hover:bg-secondary [a&]:hover:text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

function Badge({ className, variant, asChild = false, ...props }) {
  const Comp = asChild ? Slot : "span";

  return (
    <Comp
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export { Badge, badgeVariants };
