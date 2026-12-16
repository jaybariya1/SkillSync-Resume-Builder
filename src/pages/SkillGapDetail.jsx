import React, { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Briefcase, Sparkles, Target, Trash2 } from "lucide-react";
import { deleteSkillGapAnalysis, loadSkillGapAnalysisById } from "../services/skillGapAnalyzer";
import ResultsView from "../components/skill-gap/ResultsView";
import { useToast } from "../components/ui/toast.jsx";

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

  return (
    <div className="min-h-screen bg-[#f8f8f8]">

      {/* ── Top Nav ── */}
      <div className="bg-white border-b border-gray-100 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-4">
          <button
            onClick={() => navigate("/dashboard")}
            className="flex items-center gap-2 text-sm text-gray-500 hover:text-orange-500 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" /> Dashboard
          </button>
          <div className="h-5 w-px bg-gray-200" />
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Target className="h-5 w-5 text-orange-500 flex-shrink-0" />
            <span className="font-semibold text-gray-800 truncate">
              {analysis.job_title || "Skill Gap Analysis"}
            </span>
            <span className="hidden sm:block text-xs text-gray-400 ml-1 flex-shrink-0">· {dateLabel}</span>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => navigate("/skill-gap")}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-orange-600 border border-orange-200 rounded-lg hover:bg-orange-50 transition-colors font-medium"
            >
              <Sparkles className="h-3.5 w-3.5" />
              New Analysis
            </button>
            {confirmDelete ? (
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-white bg-red-500 hover:bg-red-600 rounded-lg transition-colors font-medium disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleting ? "Deleting…" : "Confirm?"}
              </button>
            ) : (
              <button
                onClick={() => setConfirmDelete(true)}
                className="p-1.5 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors"
                title="Delete analysis"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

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
