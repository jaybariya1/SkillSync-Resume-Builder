import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import {
  deleteSkillGapAnalysis,
  loadSkillGapAnalysisById,
} from "../services/skillGapAnalyzer";
import ResultsView from "../components/skill-gap/ResultsView";
import { useToast } from "../components/ui/toast.jsx";
import AppHeader from "../components/navigation/AppHeader.jsx";
import { Button } from "../components/ui/button.jsx";
import { Badge } from "../components/ui/badge.jsx";
import { Card, CardContent } from "../components/ui/card.jsx";
import { Skeleton } from "../components/ui/skeleton.jsx";
import { EmptyState } from "../components/ui/empty-state.jsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../components/ui/alert-dialog.jsx";

function isNotFoundError(err) {
  if (!err) return false;
  if (err.status === 404) return true;
  if (err.code === "ANALYSIS_NOT_FOUND" || err.code === "NOT_FOUND") return true;
  if (
    (err.status === undefined || err.status === null) &&
    typeof err.message === "string" &&
    /\bnot found\b/i.test(err.message)
  ) {
    return true;
  }
  return false;
}

function formatAnalysisDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// ─── Page Shell ───────────────────────────────────────────────────────────────

export default function SkillGapDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const isMountedRef = useRef(true);
  const fetchSeqRef = useRef(0);
  const fetchLockRef = useRef(null);
  const deleteLockRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      fetchSeqRef.current += 1;
      fetchLockRef.current = null;
      deleteLockRef.current = false;
    };
  }, []);

  const fetchAnalysis = useCallback(
    async ({ force = false } = {}) => {
      if (!force && fetchLockRef.current !== null) {
        return;
      }
      const seq = ++fetchSeqRef.current;
      fetchLockRef.current = seq;
      setLoading(true);
      setNotFound(false);
      setLoadError("");

      try {
        const data = await loadSkillGapAnalysisById(id);
        if (!isMountedRef.current || seq !== fetchSeqRef.current) return;
        if (!data) {
          setAnalysis(null);
          setNotFound(true);
        } else {
          setAnalysis(data);
        }
      } catch (err) {
        if (!isMountedRef.current || seq !== fetchSeqRef.current) return;
        setAnalysis(null);
        if (isNotFoundError(err)) {
          setNotFound(true);
        } else {
          setLoadError(
            err?.message || "Failed to load this analysis. Please try again."
          );
        }
      } finally {
        if (fetchLockRef.current === seq) {
          fetchLockRef.current = null;
        }
        if (isMountedRef.current && seq === fetchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    fetchAnalysis({ force: true });
    return () => {
      fetchSeqRef.current += 1;
      fetchLockRef.current = null;
    };
  }, [fetchAnalysis]);

  const handleDeleteDialogOpenChange = (nextOpen) => {
    if (!nextOpen && (deleting || deleteLockRef.current)) {
      return;
    }
    setDeleteDialogOpen(nextOpen);
  };

  const handleDelete = async () => {
    if (deleteLockRef.current) return;
    deleteLockRef.current = true;
    setDeleting(true);
    try {
      await deleteSkillGapAnalysis(id);
      if (!isMountedRef.current) return;
      setDeleteDialogOpen(false);
      toast({
        variant: "success",
        title: "Analysis deleted",
        description: "Your skill gap analysis has been removed.",
      });
      navigate("/dashboard");
    } catch {
      if (!isMountedRef.current) return;
      setDeleteDialogOpen(false);
      toast({
        variant: "destructive",
        title: "Could not delete analysis",
        description: "Please try again.",
      });
    } finally {
      deleteLockRef.current = false;
      if (isMountedRef.current) {
        setDeleting(false);
      }
    }
  };

  const showDeleteTrigger = !loading && !notFound && !loadError && Boolean(analysis);

  const headerActions = (
    <>
      <Button
        type="button"
        variant="warm"
        size="sm"
        onClick={() => navigate("/skill-gap")}
      >
        <Sparkles className="size-3.5" aria-hidden="true" />
        New Analysis
      </Button>
      {showDeleteTrigger && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => setDeleteDialogOpen(true)}
          disabled={deleting}
          title="Delete analysis"
          aria-label="Delete analysis"
          className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      )}
    </>
  );

  const dateLabel = analysis ? formatAnalysisDate(analysis.created_at) : "";

  return (
    <div className="min-h-screen bg-background">
      <AppHeader actions={headerActions} />

      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-10">
        {loading && (
          <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            data-slot="skill-gap-detail-loading"
            className="mx-auto max-w-4xl space-y-6"
          >
            <span className="sr-only">Loading analysis...</span>

            {/* Title skeleton */}
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <Skeleton className="size-6 rounded-md" />
                <Skeleton className="h-7 w-64 max-w-[75%]" />
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Skeleton className="h-6 w-32 rounded-full" />
                <Skeleton className="h-4 w-44" />
              </div>
            </div>

            {/* Score Hero skeleton */}
            <Card className="py-0">
              <CardContent className="flex flex-col items-center gap-6 p-6 lg:flex-row lg:gap-8">
                <Skeleton className="size-32 shrink-0 rounded-full" />
                <div className="w-full flex-1 space-y-3">
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                </div>
                <Skeleton className="h-36 w-full shrink-0 rounded-xl lg:w-52" />
              </CardContent>
            </Card>

            {/* Tabs & body skeleton */}
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[1, 2, 3, 4].map((tab) => (
                  <Skeleton key={tab} className="h-10 rounded-lg" />
                ))}
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Skeleton className="h-40 rounded-xl" />
                <Skeleton className="h-40 rounded-xl" />
              </div>
            </div>
          </div>
        )}

        {!loading && notFound && (
          <div className="mx-auto max-w-lg py-10">
            <EmptyState
              icon={<Target className="size-6 text-primary" aria-hidden="true" />}
              title="Analysis not found"
              description="It may have been deleted or you don't have access."
              action={
                <Button size="lg" onClick={() => navigate("/dashboard")}>
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  Back to Dashboard
                </Button>
              }
            />
          </div>
        )}

        {!loading && !notFound && loadError && (
          <Card
            role="alert"
            className="mx-auto max-w-lg border-destructive/30 bg-destructive-soft/60 py-0"
          >
            <CardContent className="px-6 py-10 text-center">
              <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl border border-destructive/25 bg-card text-destructive">
                <AlertCircle className="size-6" aria-hidden="true" />
              </div>
              <h1 className="font-heading text-lg font-semibold tracking-tight text-foreground">
                Couldn&apos;t load analysis
              </h1>
              <p className="mt-1.5 font-sans text-sm leading-relaxed text-destructive-soft-foreground">
                {loadError}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Button
                  type="button"
                  size="default"
                  onClick={() => fetchAnalysis()}
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  Retry
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="default"
                  onClick={() => navigate("/dashboard")}
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  Back to Dashboard
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {!loading && !notFound && !loadError && analysis && (
          <>
            {/* ── Page title ── */}
            <div className="mx-auto mb-8 max-w-4xl">
              <div className="mb-1 flex items-center gap-2.5">
                <Briefcase
                  className="size-5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
                  {analysis.job_title || "Untitled Role"}
                </h1>
              </div>
              {(analysis.candidate_role || analysis.candidate_name || dateLabel) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  {analysis.candidate_role && (
                    <Badge variant="secondary" className="rounded-full px-3 py-1">
                      {analysis.candidate_role}
                    </Badge>
                  )}
                  {analysis.candidate_name && (
                    <span className="font-sans text-sm text-foreground-secondary">
                      {analysis.candidate_name}
                    </span>
                  )}
                  {dateLabel && (
                    <span className="font-sans text-sm text-muted-foreground">
                      {analysis.candidate_name ? `· ${dateLabel}` : dateLabel}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* ── Full ResultsView ── */}
            <ResultsView result={analysis} />
          </>
        )}
      </main>

      <AlertDialog
        open={deleteDialogOpen}
        onOpenChange={handleDeleteDialogOpenChange}
      >
        <AlertDialogContent
          onEscapeKeyDown={(event) => {
            if (deleting || deleteLockRef.current) {
              event.preventDefault();
            }
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this analysis?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the saved skill gap analysis from your
              history. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              loading={deleting}
              disabled={deleting}
              preventClose
              onClick={handleDelete}
            >
              {deleting ? "Deleting…" : "Delete Analysis"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
