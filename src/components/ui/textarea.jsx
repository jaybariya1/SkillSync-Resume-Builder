import * as React from "react";
import { cn } from "@/lib/utils";

function Textarea({ className, ...props }) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-24 w-full rounded-lg border border-input bg-input-background px-3 py-2.5",
        "font-sans text-sm leading-relaxed text-foreground placeholder:text-muted-foreground",
        "shadow-xs transition-[border-color,box-shadow] duration-150 outline-none",
        "selection:bg-primary selection:text-primary-foreground",
        "hover:border-muted-foreground/40",
        "focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring",
        "aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive",
        "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60",
        className
      )}
      {...props}
    />
  );
}

export { Textarea };
