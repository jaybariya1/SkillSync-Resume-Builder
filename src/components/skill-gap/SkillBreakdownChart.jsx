import React from "react";
import { cn } from "@/lib/utils";

const SEGMENT_COLORS = {
  matched: "bg-success",
  high: "bg-destructive",
  medium: "bg-primary",
  low: "bg-warning",
  unspecified: "bg-muted-foreground",
  missing: "bg-destructive",
};

function computeSkillBreakdown(matchedSkills = [], missingSkills = []) {
  const matched = Array.isArray(matchedSkills) ? matchedSkills.filter(Boolean).length : 0;
  const missingList = Array.isArray(missingSkills) ? missingSkills.filter(Boolean) : [];

  let high = 0;
  let medium = 0;
  let low = 0;
  let unspecified = 0;

  for (const item of missingList) {
    const p =
      item && typeof item === "object" && typeof item.priority === "string"
        ? item.priority.trim().toLowerCase()
        : "";
    if (p === "high") high += 1;
    else if (p === "medium") medium += 1;
    else if (p === "low") low += 1;
    else unspecified += 1;
  }

  const missing = missingList.length;
  const total = matched + missing;

  return { matched, missing, high, medium, low, unspecified, total };
}

function buildAccessibleSummary({ matched, total, rows }) {
  if (total === 0) {
    return "Skill breakdown: no skill data available.";
  }
  const detailParts = rows
    .filter((row) => row.key !== "matched" && row.count > 0)
    .map((row) => `${row.count} ${row.label.toLowerCase()}`);

  const base = `Skill breakdown: ${matched} of ${total} skills matched`;
  return detailParts.length > 0 ? `${base}, ${detailParts.join(", ")}.` : `${base}.`;
}

export default function SkillBreakdownChart({ matchedSkills = [], missingSkills = [], className }) {
  const { matched, missing, high, medium, low, unspecified, total } = computeSkillBreakdown(
    matchedSkills,
    missingSkills
  );

  const hasPriorities = high > 0 || medium > 0 || low > 0;
  const pct = (count) => (total > 0 ? (count / total) * 100 : 0);

  const rows = [
    { key: "matched", label: "Matched", count: matched, colorClass: SEGMENT_COLORS.matched },
    ...(hasPriorities
      ? [
          { key: "high", label: "High priority gap", count: high, colorClass: SEGMENT_COLORS.high },
          { key: "medium", label: "Medium priority gap", count: medium, colorClass: SEGMENT_COLORS.medium },
          { key: "low", label: "Low priority gap", count: low, colorClass: SEGMENT_COLORS.low },
          ...(unspecified > 0
            ? [{ key: "unspecified", label: "Other gaps", count: unspecified, colorClass: SEGMENT_COLORS.unspecified }]
            : []),
        ]
      : [{ key: "missing", label: "Missing skills", count: missing, colorClass: SEGMENT_COLORS.missing }]),
  ];

  const accessibleSummary = buildAccessibleSummary({ matched, total, rows });

  return (
    <div
      data-testid="skill-breakdown-chart"
      data-slot="skill-breakdown-chart"
      className={cn(
        "w-full rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xs sm:min-w-[210px] sm:max-w-[260px]",
        className
      )}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="font-heading text-xs font-semibold tracking-tight text-foreground">
          Skill Breakdown
        </span>
        <span className="font-mono text-xs font-medium tabular-nums text-muted-foreground">
          {total > 0 ? `${matched} / ${total}` : "No data"}
        </span>
      </div>

      {/* Proportional stacked bar derived strictly from actual skill counts */}
      <div
        role="img"
        aria-label={accessibleSummary}
        className="mb-3 flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
      >
        {total > 0 &&
          rows.map((row) =>
            row.count > 0 ? (
              <div
                key={row.key}
                data-segment={row.key}
                title={`${row.label}: ${row.count}`}
                aria-hidden="true"
                className={cn("h-full", row.colorClass)}
                style={{ width: `${pct(row.count)}%` }}
              />
            ) : null
          )}
      </div>

      <div className="space-y-1.5">
        {rows.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex min-w-0 items-center gap-1.5 text-foreground-secondary">
              <span
                data-legend-dot={row.key}
                aria-hidden="true"
                className={cn("size-2 shrink-0 rounded-full", row.colorClass)}
              />
              <span className="truncate">{row.label}</span>
            </span>
            <span
              className="shrink-0 font-mono font-semibold tabular-nums text-foreground"
              data-count-for={row.key}
            >
              {row.count}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
