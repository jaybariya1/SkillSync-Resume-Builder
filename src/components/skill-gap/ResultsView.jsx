import React, { useState } from "react";
// eslint-disable-next-line no-unused-vars
import { motion } from "motion/react";
import {
  Briefcase, RefreshCw, CheckCircle2, XCircle, AlertCircle,
  Sparkles, Star, BarChart3, Target, Map, Lightbulb, Zap,
} from "lucide-react";
import ScoreRing from "./ScoreRing";
import SkillBar from "./SkillBar";
import SkillBreakdownChart from "./SkillBreakdownChart";
import RoadmapPhase from "./RoadmapPhase";
import { Button } from "../ui/button.jsx";
import { Badge } from "../ui/badge.jsx";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card.jsx";
import { EmptyState } from "../ui/empty-state.jsx";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../ui/tabs.jsx";

function skillText(item) {
  if (typeof item === "string") return item;
  if (item && typeof item === "object" && typeof item.skill === "string") return item.skill;
  return "";
}

function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const RESULT_TABS = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "skills", label: "Skills", icon: Target },
  { id: "roadmap", label: "Roadmap", icon: Map },
  { id: "tips", label: "AI Tips", icon: Lightbulb },
];

export default function ResultsView({ result = {}, showHeader = false, onReset }) {
  const [openPhase, setOpenPhase] = useState(0);
  const [activeTab, setActiveTab] = useState("overview");
  const reducedMotion = prefersReducedMotion();

  const safeResult = result && typeof result === "object" ? result : {};
  const matched = Array.isArray(safeResult.matched_skills) ? safeResult.matched_skills : [];
  const missing = Array.isArray(safeResult.missing_skills) ? safeResult.missing_skills : [];
  const strengths = Array.isArray(safeResult.strengths) ? safeResult.strengths : [];
  const weaknesses = Array.isArray(safeResult.weaknesses) ? safeResult.weaknesses : [];
  const requiredSkills = Array.isArray(safeResult.jd_required_skills) ? safeResult.jd_required_skills : [];
  const roadmap = Array.isArray(safeResult.roadmap) ? safeResult.roadmap : [];
  const resumeTips = Array.isArray(safeResult.resume_tips) ? safeResult.resume_tips : [];

  const matchedLower = new Set(matched.map((m) => skillText(m).toLowerCase()).filter(Boolean));

  const content = (
    <>
      {showHeader && (
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground">
              Analysis Results
            </h2>
            {safeResult.job_title && (
              <p className="mt-1 flex items-center gap-1.5 font-sans text-sm text-muted-foreground">
                <Briefcase className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="break-words">{safeResult.job_title}</span>
              </p>
            )}
          </div>
          {onReset && (
            <Button type="button" variant="outline" size="sm" onClick={onReset}>
              <RefreshCw className="size-4" aria-hidden="true" />
              New Analysis
            </Button>
          )}
        </div>
      )}

      {/* Score Hero — stacks cleanly on mobile and tablet (<= 1023px), horizontal row on desktop (lg+) */}
      <Card
        data-slot="results-score-hero"
        className="mb-6 border-primary/20 bg-primary-soft/50 py-0 shadow-xs"
      >
        <CardContent className="p-5 sm:p-6">
          <div
            data-slot="results-score-hero-layout"
            className="flex flex-col items-center gap-6 lg:flex-row lg:items-center lg:gap-8"
          >
            <div className="flex shrink-0 flex-col items-center">
              <ScoreRing score={safeResult.match_score || 0} size={140} />
              <p className="mt-2 font-heading text-sm font-medium text-foreground-secondary">
                Match Score
              </p>
            </div>

            <div className="w-full min-w-0 flex-1 space-y-3">
              <div className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 size-4 shrink-0 text-success-soft-foreground"
                  aria-hidden="true"
                />
                <span className="font-sans text-sm text-foreground-secondary">
                  <strong className="font-mono font-semibold text-success-soft-foreground">
                    {matched.length} skills
                  </strong>{" "}
                  matched with job requirements
                </span>
              </div>
              <div className="flex items-start gap-2">
                <XCircle
                  className="mt-0.5 size-4 shrink-0 text-destructive-soft-foreground"
                  aria-hidden="true"
                />
                <span className="font-sans text-sm text-foreground-secondary">
                  <strong className="font-mono font-semibold text-destructive-soft-foreground">
                    {missing.length} skills
                  </strong>{" "}
                  need to be developed
                </span>
              </div>
              {strengths.length > 0 && (
                <div className="flex items-start gap-2">
                  <Star
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span className="break-words font-sans text-sm text-foreground-secondary">
                    {strengths[0]}
                  </span>
                </div>
              )}
              {safeResult.overall_assessment && (
                <p className="break-words rounded-lg border border-border bg-card p-3.5 font-sans text-sm leading-relaxed text-foreground-secondary">
                  {safeResult.overall_assessment}
                </p>
              )}
            </div>

            <div className="flex w-full shrink-0 justify-center lg:w-auto">
              <SkillBreakdownChart matchedSkills={matched} missingSkills={missing} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Accessible Radix Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="gap-6">
        <TabsList
          aria-label="Analysis sections"
          className="grid h-auto w-full grid-cols-2 gap-1 p-1 sm:grid-cols-4"
        >
          {RESULT_TABS.map((tab) => {
            const TabIcon = tab.icon;
            return (
              <TabsTrigger
                key={tab.id}
                value={tab.id}
                className="py-2 motion-reduce:transition-none"
              >
                <TabIcon className="size-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card className="gap-4 py-5">
              <CardHeader className="px-5">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CheckCircle2
                    className="size-4 shrink-0 text-success-soft-foreground"
                    aria-hidden="true"
                  />
                  Your Strengths
                </CardTitle>
              </CardHeader>
              <CardContent className="px-5">
                {strengths.length === 0 ? (
                  <p className="font-sans text-sm text-muted-foreground">
                    No strengths recorded for this analysis.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {strengths.map((s, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 break-words font-sans text-sm leading-relaxed text-foreground-secondary"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-0.5 shrink-0 font-semibold text-success-soft-foreground"
                        >
                          ✓
                        </span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card className="gap-4 py-5">
              <CardHeader className="px-5">
                <CardTitle className="flex items-center gap-2 text-base">
                  <AlertCircle
                    className="size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  Areas to Improve
                </CardTitle>
              </CardHeader>
              <CardContent className="px-5">
                {weaknesses.length === 0 ? (
                  <p className="font-sans text-sm text-muted-foreground">
                    No improvement areas recorded.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {weaknesses.map((s, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 break-words font-sans text-sm leading-relaxed text-foreground-secondary"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-0.5 shrink-0 font-semibold text-primary"
                        >
                          →
                        </span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card className="gap-4 py-5 md:col-span-2">
              <CardHeader className="px-5">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Target
                    className="size-4 shrink-0 text-info-soft-foreground"
                    aria-hidden="true"
                  />
                  Required by Employer
                </CardTitle>
              </CardHeader>
              <CardContent className="px-5">
                {requiredSkills.length === 0 ? (
                  <p className="font-sans text-sm text-muted-foreground">
                    No employer requirements extracted.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {requiredSkills.map((s, i) => {
                      const label = skillText(s);
                      const isMatched = matchedLower.has(label.toLowerCase());
                      return (
                        <Badge
                          key={i}
                          variant={isMatched ? "success" : "destructive"}
                          className="rounded-full px-3 py-1"
                        >
                          <span aria-hidden="true">{isMatched ? "✓ " : "✗ "}</span>
                          {label}
                        </Badge>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Skills Tab */}
        <TabsContent value="skills">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card className="gap-4 py-5">
              <CardHeader className="px-5">
                <CardTitle className="flex items-center gap-2 text-base text-success-soft-foreground">
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  <span>Matched Skills</span>
                  <Badge variant="success" className="ml-auto font-mono tabular-nums">
                    {matched.length}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="px-5">
                {matched.length === 0 ? (
                  <p className="font-sans text-sm text-muted-foreground">
                    No matched skills found.
                  </p>
                ) : (
                  <div className="divide-y divide-border/60">
                    {matched.map((s, i) => (
                      <SkillBar key={i} skill={s} type="matched" delay={i * 80} />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="gap-4 py-5">
              <CardHeader className="px-5">
                <CardTitle className="flex items-center gap-2 text-base text-destructive-soft-foreground">
                  <XCircle className="size-4 shrink-0" aria-hidden="true" />
                  <span>Skills to Learn</span>
                  <Badge variant="destructive" className="ml-auto font-mono tabular-nums">
                    {missing.length}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="px-5">
                {missing.length === 0 ? (
                  <p className="font-sans text-sm text-muted-foreground">
                    No missing skills identified.
                  </p>
                ) : (
                  <div className="divide-y divide-border/60">
                    {missing.map((s, i) => (
                      <SkillBar
                        key={i}
                        skill={s}
                        type={`missing_${(typeof s === "object" && s?.priority) || "medium"}`}
                        delay={i * 80}
                      />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Roadmap Tab */}
        <TabsContent value="roadmap">
          <div className="space-y-3">
            <div className="mb-4 flex items-start gap-3 rounded-xl border border-primary/20 bg-primary-soft p-4">
              <Zap
                className="mt-0.5 size-5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-heading text-sm font-semibold text-primary-soft-foreground">
                  Personalized Learning Roadmap
                </p>
                <p className="mt-0.5 font-sans text-xs leading-relaxed text-foreground-secondary">
                  Follow this plan to bridge your skill gap and become job-ready
                </p>
              </div>
            </div>
            {roadmap.length === 0 ? (
              <EmptyState
                compact
                icon={<Map className="size-5" aria-hidden="true" />}
                title="No roadmap phases"
                description="No roadmap phases available for this analysis."
              />
            ) : (
              roadmap.map((phase, i) => (
                <RoadmapPhase
                  key={i}
                  phase={phase}
                  isOpen={openPhase === i}
                  onToggle={() => setOpenPhase(openPhase === i ? -1 : i)}
                />
              ))
            )}
          </div>
        </TabsContent>

        {/* AI Tips Tab */}
        <TabsContent value="tips">
          <Card className="gap-4 py-6">
            <CardHeader className="px-6">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles
                  className="size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                SkillSync AI Resume Tips
              </CardTitle>
            </CardHeader>
            <CardContent className="px-6">
              {resumeTips.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Lightbulb className="size-5" aria-hidden="true" />}
                  title="No resume tips"
                  description="No resume tips available for this analysis."
                />
              ) : (
                <div className="space-y-3">
                  {resumeTips.map((tip, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary-soft/60 p-3.5"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-xs font-bold tabular-nums text-primary-foreground"
                      >
                        {i + 1}
                      </span>
                      <p className="break-words font-sans text-sm leading-relaxed text-foreground">
                        {tip}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );

  if (reducedMotion) {
    return (
      <div
        data-slot="results-view"
        data-reduced-motion="true"
        className="mx-auto max-w-4xl"
      >
        {content}
      </div>
    );
  }

  return (
    <motion.div
      data-slot="results-view"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto max-w-4xl"
    >
      {content}
    </motion.div>
  );
}
