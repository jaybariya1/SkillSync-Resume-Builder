import React, { useId } from "react";
// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence } from "motion/react";
import { BookOpen, Code2, Star, Clock, ExternalLink, ChevronDown } from "lucide-react";
import { Card } from "../ui/card.jsx";
import { Badge } from "../ui/badge.jsx";
import { cn } from "@/lib/utils";

const TYPE_META = {
  course: {
    icon: BookOpen,
    iconClass: "text-info-soft-foreground",
    badgeVariant: "info",
    label: "Course",
  },
  project: {
    icon: Code2,
    iconClass: "text-primary-soft-foreground",
    badgeVariant: "accent",
    label: "Project",
  },
  default: {
    icon: Star,
    iconClass: "text-warning-soft-foreground",
    badgeVariant: "secondary",
    label: null,
  },
};

function getSafeResourceUrl(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (!parsed.hostname) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function RoadmapPhase({ phase = {}, isOpen = false, onToggle }) {
  const triggerId = useId();
  const contentId = useId();
  const phaseNum = phase.phase ?? 1;
  const items = Array.isArray(phase.items) ? phase.items : [];
  const expanded = Boolean(isOpen);
  const reducedMotion = prefersReducedMotion();

  const contentInner = (
    <div className="space-y-2.5 border-t border-border bg-secondary/35 p-4">
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-card p-3.5 text-center font-sans text-xs text-muted-foreground">
          No tasks listed for this phase.
        </p>
      ) : (
        items.map((item, i) => {
          const itemType =
            typeof item?.type === "string" ? item.type.trim().toLowerCase() : "";
          const meta = TYPE_META[itemType] || TYPE_META.default;
          const TypeIcon = meta.icon;
          const resourceText =
            typeof item?.resource === "string" ? item.resource.trim() : "";
          const safeUrl = getSafeResourceUrl(resourceText);

          return (
            <div
              key={i}
              data-slot="roadmap-task"
              className="flex items-start gap-3 rounded-lg border border-border bg-card p-3.5 shadow-xs"
            >
              <TypeIcon
                className={cn("mt-0.5 size-4 shrink-0", meta.iconClass)}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="break-words font-sans text-sm font-medium leading-snug text-foreground">
                  {item?.action || ""}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  {meta.label && (
                    <Badge variant={meta.badgeVariant} className="shrink-0">
                      {meta.label}
                    </Badge>
                  )}
                  {item?.time && (
                    <span className="inline-flex items-center gap-1 font-sans text-xs text-muted-foreground">
                      <Clock className="size-3 shrink-0" aria-hidden="true" />
                      <span>{item.time}</span>
                    </span>
                  )}
                  {resourceText &&
                    (safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-slot="roadmap-resource-link"
                        className="inline-flex max-w-full items-center gap-1 rounded-sm break-all font-sans text-xs font-medium text-primary underline-offset-4 transition-colors duration-150 motion-reduce:transition-none hover:text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-card"
                      >
                        <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                        <span className="break-all">{resourceText}</span>
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : (
                      <span
                        data-slot="roadmap-resource-text"
                        className="max-w-full break-words font-sans text-xs text-muted-foreground"
                      >
                        {resourceText}
                      </span>
                    ))}
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );

  return (
    <Card
      data-slot="roadmap-phase"
      className="gap-0 overflow-hidden py-0"
    >
      <button
        id={triggerId}
        type="button"
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={onToggle}
        className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors duration-150 motion-reduce:transition-none hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full border border-primary/20 bg-primary-soft font-mono text-xs font-bold tabular-nums text-primary-soft-foreground"
          >
            {phaseNum}
          </span>
          <span className="min-w-0 break-words font-heading text-sm font-semibold text-foreground sm:text-base">
            {phase.title || `Phase ${phaseNum}`}
          </span>
          <Badge variant="secondary" className="shrink-0 font-mono tabular-nums">
            {items.length} {items.length === 1 ? "task" : "tasks"}
          </Badge>
        </div>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
            expanded && "rotate-180"
          )}
          aria-hidden="true"
        />
      </button>

      {reducedMotion ? (
        expanded && (
          <div
            id={contentId}
            role="region"
            aria-labelledby={triggerId}
            data-slot="roadmap-phase-content"
            data-reduced-motion="true"
          >
            {contentInner}
          </div>
        )
      ) : (
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              id={contentId}
              role="region"
              aria-labelledby={triggerId}
              data-slot="roadmap-phase-content"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              {contentInner}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </Card>
  );
}
