import React, { useEffect, useState } from "react";
import { CheckCircle2, XCircle, AlertCircle } from "lucide-react";
import { Badge } from "../ui/badge.jsx";
import { cn } from "@/lib/utils";

const BAR_STYLES = {
  matched: {
    bar: "bg-success",
    width: 100,
    title: "Matched skill",
  },
  missing_high: {
    bar: "bg-destructive",
    width: 80,
    badgeVariant: "destructive",
    badgeLabel: "High priority",
    title: "High learning priority",
  },
  missing_medium: {
    bar: "bg-primary",
    width: 55,
    badgeVariant: "accent",
    badgeLabel: "Medium priority",
    title: "Medium learning priority",
  },
  missing_low: {
    bar: "bg-warning",
    width: 35,
    badgeVariant: "warning",
    badgeLabel: "Low priority",
    title: "Low learning priority",
  },
};

function normalizePriority(skill) {
  if (!skill || typeof skill !== "object" || typeof skill.priority !== "string") return "";
  const p = skill.priority.trim().toLowerCase();
  return p === "high" || p === "medium" || p === "low" ? p : "";
}

function extractReason(skill) {
  if (!skill || typeof skill !== "object" || typeof skill.reason !== "string") return "";
  return skill.reason.trim();
}

function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function SkillBar({ skill, type = "matched", delay = 0 }) {
  const label = typeof skill === "string" ? skill : (skill?.skill || "");
  const priority = type === "matched" ? "" : normalizePriority(skill);
  const reason = extractReason(skill);
  const effectiveType = type === "matched" ? "matched" : `missing_${priority || "medium"}`;
  const styleConfig = BAR_STYLES[effectiveType] || BAR_STYLES.missing_medium;
  const targetWidth = styleConfig.width;

  const [width, setWidth] = useState(() =>
    prefersReducedMotion() || !(delay > 0) ? targetWidth : 0
  );

  useEffect(() => {
    if (prefersReducedMotion() || !(delay > 0)) {
      setWidth(targetWidth);
      return undefined;
    }
    const timer = setTimeout(() => setWidth(targetWidth), delay);
    return () => clearTimeout(timer);
  }, [targetWidth, delay]);

  const icon =
    effectiveType === "matched" ? (
      <CheckCircle2
        className="mt-0.5 size-4 shrink-0 text-success-soft-foreground"
        aria-hidden="true"
      />
    ) : effectiveType === "missing_high" ? (
      <XCircle
        className="mt-0.5 size-4 shrink-0 text-destructive-soft-foreground"
        aria-hidden="true"
      />
    ) : effectiveType === "missing_low" ? (
      <AlertCircle
        className="mt-0.5 size-4 shrink-0 text-warning-soft-foreground"
        aria-hidden="true"
      />
    ) : (
      <AlertCircle
        className="mt-0.5 size-4 shrink-0 text-primary-soft-foreground"
        aria-hidden="true"
      />
    );

  const indicatorTitle =
    type === "matched"
      ? styleConfig.title
      : priority
        ? styleConfig.title
        : "Learning gap (priority not specified)";

  return (
    <div data-slot="skill-bar" className="py-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          {icon}
          <span className="min-w-0 break-words font-sans text-sm font-medium leading-snug text-foreground">
            {label}
          </span>
        </div>
        {type !== "matched" && priority && styleConfig.badgeLabel && (
          <Badge variant={styleConfig.badgeVariant} className="shrink-0">
            {styleConfig.badgeLabel}
          </Badge>
        )}
      </div>

      {reason && (
        <p
          data-slot="skill-bar-reason"
          className="mt-1 pl-6 font-sans text-xs leading-relaxed text-muted-foreground break-words"
        >
          {reason}
        </p>
      )}

      <div
        aria-hidden="true"
        title={indicatorTitle}
        className="mt-1.5 ml-6 h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          data-slot="skill-bar-fill"
          className={cn(
            "h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none",
            styleConfig.bar
          )}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}
