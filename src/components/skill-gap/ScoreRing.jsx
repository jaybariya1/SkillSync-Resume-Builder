import React from "react";
import { cn } from "@/lib/utils";

function normalizeScore(score) {
  if (score === null || score === undefined || score === "") return 0;
  const numeric = Number(score);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

export default function ScoreRing({ score = 0, size = 120, className }) {
  const clamped = normalizeScore(score);
  const r = 42;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;

  const tone =
    clamped >= 75
      ? {
          arc: "var(--success)",
          text: "var(--success-soft-foreground)",
          level: "strong",
        }
      : clamped >= 50
        ? {
            arc: "var(--primary)",
            text: "var(--primary-soft-foreground)",
            level: "moderate",
          }
        : {
            arc: "var(--destructive)",
            text: "var(--destructive-soft-foreground)",
            level: "low",
          };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={`Match score ${clamped}%`}
      data-slot="score-ring"
      data-tone={tone.level}
      className={cn("h-auto max-w-full shrink-0", className)}
    >
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke="var(--border)"
        strokeWidth="10"
        aria-hidden="true"
      />
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke={tone.arc}
        strokeWidth="10"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        strokeLinecap="round"
        transform="rotate(-90 50 50)"
        aria-hidden="true"
        data-slot="score-ring-arc"
        className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
      />
      <text
        x="50"
        y="50"
        textAnchor="middle"
        dominantBaseline="central"
        fill={tone.text}
        fontSize="20"
        fontWeight="700"
        aria-hidden="true"
        className="font-mono tabular-nums"
      >
        {clamped}%
      </text>
    </svg>
  );
}
