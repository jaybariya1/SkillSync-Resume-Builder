import React, { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Briefcase, Sparkles, Target, Trash2 } from "lucide-react";
import { deleteSkillGapAnalysis, loadSkillGapAnalysisById } from "../services/skillGapAnalyzer";
import ResultsView from "../components/skill-gap/ResultsView";
import { useToast } from "../components/ui/toast.jsx";
import AppHeader from "../components/navigation/AppHeader.jsx";
import { Button } from "../components/ui/button.jsx";

// ─── Page Shell ───────────────────────────────────────────────────────────────

export default function SkillGapDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let active = true;
    async function fetchAnalysis() {
      try {
        const data = await loadSkillGapAnalysisById(id);
        if (!active) return;
        if (!data) {
          setNotFound(true);
        } else {
          setAnalysis(data);
        }
      } catch {
        if (!active) return;
        setNotFound(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchAnalysis();
    return () => { active = false; };
  }, [id]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteSkillGapAnalysis(id);
      toast({
        variant: "success",
        title: "Analysis deleted",
        description: "Your skill gap analysis has been removed.",
      });
      navigate("/dashboard");
    } catch {
      setDeleting(false);
      setConfirmDelete(false);
      toast({
        variant: "destructive",
        title: "Could not delete analysis",
        description: "Please try again.",
      });
    }
  };

  // ── Loading ──
  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8f8f8] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 rounded-full border-4 border-orange-100 border-t-orange-500 animate-spin" />
          <p className="text-sm text-gray-500">Loading analysis…</p>
        </div>
      </div>
    );
  }

  // ── Not Found ──
  if (notFound) {
    return (
      <div className="min-h-screen bg-[#f8f8f8] flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 bg-orange-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Target className="h-8 w-8 text-orange-300" />
          </div>
          <h2 className="text-lg font-semibold text-gray-900 mb-1">Analysis not found</h2>
          <p className="text-sm text-gray-500 mb-5">It may have been deleted or you don't have access.</p>
          <button
            onClick={() => navigate("/dashboard")}
            className="flex items-center gap-2 px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold rounded-xl mx-auto transition-colors"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const dateLabel = new Date(analysis.created_at).toLocaleDateString("en-US", {
    weekday: "short", day: "numeric", month: "long", year: "numeric",
  });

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
      {confirmDelete ? (
        <Button
          type="button"
          variant="destructive"
          size="sm"
          onClick={handleDelete}
          disabled={deleting}
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          {deleting ? "Deleting…" : "Confirm?"}
        </Button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => setConfirmDelete(true)}
          title="Delete analysis"
          aria-label="Delete analysis"
          className="text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </Button>
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-background">
      <AppHeader actions={headerActions} />

      <div className="max-w-5xl mx-auto px-4 py-10">

        {/* ── Page title ── */}
        <div className="mb-8 max-w-4xl mx-auto">
          <div className="flex items-center gap-2 mb-1">
            <Briefcase className="h-5 w-5 text-orange-500" />
            <h1 className="text-2xl font-bold text-gray-900">
              {analysis.job_title || "Untitled Role"}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-2">
            {analysis.candidate_role && (
              <span className="text-sm bg-gray-100 text-gray-600 px-3 py-1 rounded-full font-medium">
                {analysis.candidate_role}
              </span>
            )}
            {analysis.candidate_name && (
              <span className="text-sm text-gray-400">{analysis.candidate_name}</span>
            )}
            <span className="text-sm text-gray-400">· {dateLabel}</span>
          </div>
        </div>

        {/* ── Full ResultsView ── */}
        <ResultsView result={analysis} />
      </div>
    </div>
  );
}
