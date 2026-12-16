import React, { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import ResumePreview from "../components/resume/ResumePreview.jsx";
import {
  Plus, FileText, Edit3, Trash2, Copy, Search,
  Sparkles, Briefcase, TrendingUp, BarChart2, Target,
  Download, ChevronDown, CheckCircle2, XCircle, AlertCircle,
  Clock, ChevronLeft, ChevronRight, Zap,
} from "lucide-react";
import { loadSkillGapAnalyses } from "../services/skillGapAnalyzer";
import { createResume, deleteResume, getResumeById, listResumes } from "../services/resumeApi";
import { stripDerivedFullLocation } from "../lib/resumePayload";
import { isStoragePhotoRef, isSupabaseSignedUrl } from "../lib/resumeSchema";
import { filterAndSortResumes, RESUME_FILTER_OPTIONS } from "../lib/dashboardUtils";
import { useToast } from "../components/ui/toast.jsx";
import { template } from "lodash";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(dateString) {
  const date = new Date(dateString);
  return date.toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" });
}

function completeness(resume = {}) {
  const content = resume.content || {};
  const checks = [
    resume.full_name,
    resume.email,
    content.summary,
    (content.experience || []).some(e => e.title),
    (content.education  || []).some(e => e.degree || e.school),
    (content.skills     || []).some(e => e.name),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

// ─── Mini Resume Preview Thumbnail ───────────────────────────────────────────

// function ResumePreviewThumb({ content = {} }) {
//   const name = [content.firstName, content.lastName].filter(Boolean).join(" ") || "Your Name";
//   const role = content.role || "";
//   const hasExp = (content.experience || []).some(e => e.title);
//   const hasEdu = (content.education || []).some(e => e.degree || e.school);
//   const hasSummary = !!content.summary;

//   return (
//     <div
//       className="w-full h-full bg-white overflow-hidden select-none"
//       style={{ fontFamily: "Georgia, serif", fontSize: "3.5px", lineHeight: 1.4, color: "#222", padding: "10px 10px" }}
//     >
//       {/* Header */}
//       <div style={{ textAlign: "center", marginBottom: "4px", paddingBottom: "3px", borderBottom: "0.5px solid #ccc" }}>
//         <div style={{ fontSize: "6px", fontWeight: 700, letterSpacing: "0.3px" }}>{name}</div>
//         {role && <div style={{ fontSize: "3.5px", color: "#555", marginTop: "1px" }}>{role}</div>}
//         <div style={{ fontSize: "2.8px", color: "#888", marginTop: "0.5px" }}>
//           {[content.email, content.phone, content.location].filter(Boolean).join("  ·  ")}
//         </div>
//       </div>

//       {hasSummary && (
//         <div style={{ marginBottom: "3px" }}>
//           <div style={{ fontSize: "3px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.5px", borderBottom: "0.3px solid #bbb", marginBottom: "1.5px", paddingBottom: "0.5px" }}>Profile</div>
//           <div style={{ fontSize: "2.8px", color: "#444", lineHeight: 1.5 }}>
//             {(content.summary || "").replace(/<[^>]*>/g, "").slice(0, 140)}
//           </div>
//         </div>
//       )}

//       {hasExp && (
//         <div style={{ marginBottom: "3px" }}>
//           <div style={{ fontSize: "3px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.5px", borderBottom: "0.3px solid #bbb", marginBottom: "1.5px", paddingBottom: "0.5px" }}>Experience</div>
//           {(content.experience || []).slice(0, 2).map((exp, i) => (
//             <div key={i} style={{ marginBottom: "1.5px" }}>
//               <div style={{ display: "flex", justifyContent: "space-between" }}>
//                 <span style={{ fontSize: "3.2px", fontWeight: 600 }}>{exp.title}</span>
//                 <span style={{ fontSize: "2.5px", color: "#888" }}>{exp.startDate} – {exp.endDate || "Present"}</span>
//               </div>
//               <div style={{ fontSize: "2.8px", color: "#555", marginTop: "0.3px" }}>{exp.company}</div>
//             </div>
//           ))}
//         </div>
//       )}

//       {hasEdu && (
//         <div style={{ marginBottom: "3px" }}>
//           <div style={{ fontSize: "3px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.5px", borderBottom: "0.3px solid #bbb", marginBottom: "1.5px", paddingBottom: "0.5px" }}>Education</div>
//           {(content.education || []).slice(0, 1).map((edu, i) => (
//             <div key={i}>
//               <span style={{ fontSize: "3.2px", fontWeight: 600 }}>{edu.degree}</span>
//               <div style={{ fontSize: "2.8px", color: "#555" }}>{edu.school}</div>
//             </div>
//           ))}
//         </div>
//       )}

//       {/* Skeleton placeholder lines when no content */}
//       {!hasSummary && !hasExp && (
//         <div style={{ display: "flex", flexDirection: "column", gap: "2.5px" }}>
//           {[80, 65, 90, 55, 72, 88, 60].map((w, i) => (
//             <div key={i} style={{ height: "2px", width: `${w}%`, background: "#e5e7eb", borderRadius: "1px" }} />
//           ))}
//         </div>
//       )}
//     </div>
//   );
// }

// ─── Resume Card ──────────────────────────────────────────────────────────────

function ResumeCard({ resume, onEdit, onDelete, onDuplicate }) {
  const [deleting, setDeleting] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const confirmRef = React.useRef(null);
  // Build a preview-compatible data object from top-level columns + content blob
  const storedPhoto = typeof resume.profile_photo === "string" ? resume.profile_photo : "";
  const displayPhoto =
    typeof resume.profile_photo_url === "string" && resume.profile_photo_url
      ? resume.profile_photo_url
      : isStoragePhotoRef(storedPhoto)
        ? ""
        : storedPhoto;
  const previewData = {
    ...(resume.content || {}),
    firstName: (resume.full_name || "").split(" ")[0] || "",
    lastName:  (resume.full_name || "").split(" ").slice(1).join(" ") || "",
    role:      resume.role || "",
    email:     resume.email || "",
    templateId: resume.template_id || "",
    accentColor: resume.accent_color || null,
    profilePhoto: displayPhoto,
    profilePhotoRef: storedPhoto,
  };

  React.useEffect(() => {
    if (!confirmDelete) return;
    const handler = (e) => {
      if (confirmRef.current && !confirmRef.current.contains(e.target))
        setConfirmDelete(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [confirmDelete]);

  const handleDeleteClick = async () => {
    setDeleting(true);
    await onDelete(resume.id);
    setDeleting(false);
    setConfirmDelete(false);
  };

  return (
    <div className="flex gap-4 p-4 rounded-sm border border-gray-200 bg-white hover:shadow-sm transition-all duration-200">

      {/* Left — A4 thumbnail */}
      <div
        className="flex-shrink-0 rounded-sm border border-gray-200 overflow-hidden cursor-pointer hover:border-orange-400 hover:shadow-md transition-all duration-200"
        style={{ width: 200, height: 283 }}
        onClick={() => onEdit(resume.id)}
        title="Open resume"
      >
        <ResumePreview
          data={previewData}
          selectedId={resume.template_id}
          accentColor={resume.accent_color}
          scale={200 / 794}
        />
      </div>

      {/* Right — Info + actions */}
      <div className="flex flex-col flex-1  min-w-0 py-0.5" ref={confirmRef}>
        {/* Title */}
        <div className="flex items-center gap-1 mb-0.5">
          <h2
            className="text-base font-semibold text-xl text-gray-900 leading-snug cursor-pointer hover:text-orange-600 transition-colors truncate"
            onClick={() => onEdit(resume.id)}
          >
            {resume.title || "Untitled"}
          </h2>
          <button
            className="flex-shrink-0 text-gray-400 hover:text-orange-500 transition-colors"
            onClick={() => onEdit(resume.id)}
            title="Edit"
          >
            <Edit3 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Date */}
        <p className="text-sm text-gray-400 mb-4">
          Updated {formatDate(resume.updated_at)}
        </p>

        {/* Action list */}
        <div className="space-y-2" onClick={e => e.stopPropagation()}>

          {/* Open & Export */}
          <button
            className="flex items-center gap-2.5 text-md text-gray-700 hover:text-orange-600 transition-colors w-full text-left"
            onClick={() => onEdit(resume.id)}
          >
            <div className="w-7 h-7  flex items-center justify-center flex-shrink-0">
              <Download className="h-4.5 w-4.5 text-orange-500" />
            </div>
            Open & Export
          </button>

          {/* Copy */}
          <button
            className="flex items-center gap-2.5 text-md text-gray-700 hover:text-orange-500 transition-colors w-full text-left disabled:opacity-50"
            disabled={duplicating}
            onClick={async () => { setDuplicating(true); await onDuplicate(resume); setDuplicating(false); }}
          >
            <div className="w-7 h-7  flex items-center justify-center flex-shrink-0">
              <Copy className="h-4.5 w-4.5 text-orange-500" />
            </div>
            {duplicating ? "Copying…" : "Copy Resume"}
          </button>

          {/* Delete */}
          {confirmDelete ? (
            <button
              className="flex items-center gap-2.5 text-md text-orange-500    transition-colors w-full text-left disabled:opacity-50"
              disabled={deleting}
              onClick={handleDeleteClick}
            >
              <div className="w-7 h-7 flex items-center justify-center flex-shrink-0">
                <Trash2 className="h-4.5 w-4.5 text-orange-500" />
              </div>
              {deleting ? "Deleting…" : "Confirm Delete?"}
            </button>
          ) : (
            <button
              className="flex items-center gap-2.5 text-md text-gray-700 hover:text-orange-600 transition-colors w-full text-left group/del"
              onClick={() => setConfirmDelete(true)}
            >
              <div className="w-7 h-7 flex items-center justify-center flex-shrink-0 transition-colors">
                <Trash2 className="h-4.5 w-4.5 text-orange-500 transition-colors" />
              </div>
              Delete Resume
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Skill Gap Card ───────────────────────────────────────────────────────────

function ScoreArc({ score }) {
  const size = 64;
  const r = 26;
  const circ = 2 * Math.PI * r;
  const offset = circ - (score / 100) * circ;
  const color = score >= 75 ? "#22c55e" : score >= 50 ? "#f97316" : "#ef4444";
  return (
    <svg width={size} height={size} viewBox="0 0 64 64">
      <circle cx="32" cy="32" r={r} fill="none" stroke="#f1f5f9" strokeWidth="7" />
      <circle
        cx="32" cy="32" r={r} fill="none"
        stroke={color} strokeWidth="7"
        strokeDasharray={circ} strokeDashoffset={offset}
        strokeLinecap="round"
        style={{ transformOrigin: "center", transform: "rotate(-90deg)", transition: "stroke-dashoffset 0.8s ease" }}
      />
      <text x="32" y="36" textAnchor="middle" fontSize="13" fontWeight="700" fill={color} fontFamily="inherit">
        {score}%
      </text>
    </svg>
  );
}

function SkillGapCard({ analysis, onClick }) {
  const matched = (analysis.matched_skills || []).length;
  const missing = (analysis.missing_skills || []).length;
  const total = matched + missing;
  const score = analysis.match_score ?? 0;
  const scoreColor = score >= 75 ? "text-green-600" : score >= 50 ? "text-orange-500" : "text-red-500";
  const scoreBg = score >= 75 ? "bg-green-50 border-green-100" : score >= 50 ? "bg-orange-50 border-orange-100" : "bg-red-50 border-red-100";

  const topMissing = (analysis.missing_skills || [])
    .filter(s => (typeof s === "object" ? s.priority === "high" : true))
    .slice(0, 3);

  return (
    <div
      onClick={onClick}
      className="group relative bg-white border border-gray-200 rounded-2xl p-5 hover:border-orange-300 hover:shadow-md transition-all duration-200 cursor-pointer overflow-hidden"
    >
      {/* Subtle background accent */}
      <div className="absolute inset-0 bg-gradient-to-br from-orange-50/40 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

      {/* Header row */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <Briefcase className="h-3.5 w-3.5 text-orange-400 flex-shrink-0" />
            <span className="text-xs text-orange-500 font-semibold uppercase tracking-wide truncate">
              {analysis.job_title || "Untitled Role"}
            </span>
          </div>
          <p className="text-sm text-gray-400 flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {new Date(analysis.created_at).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })}
          </p>
        </div>
        <ScoreArc score={score} />
      </div>

      {/* Candidate role pill */}
      {analysis.candidate_role && (
        <div className="mb-3">
          <span className="inline-flex items-center gap-1.5 text-xs bg-gray-100 text-gray-600 px-2.5 py-1 rounded-full font-medium">
            {analysis.candidate_role}
          </span>
        </div>
      )}

      {/* Skill counts */}
      <div className="flex gap-3 mb-4">
        <div className="flex items-center gap-1.5 text-xs text-green-600 bg-green-50 px-2.5 py-1.5 rounded-lg border border-green-100 font-medium">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {matched} matched
        </div>
        <div className="flex items-center gap-1.5 text-xs text-red-500 bg-red-50 px-2.5 py-1.5 rounded-lg border border-red-100 font-medium">
          <XCircle className="h-3.5 w-3.5" />
          {missing} to learn
        </div>
      </div>

      {/* Top missing skills */}
      {topMissing.length > 0 && (
        <div className="mb-4">
          <p className="text-xs text-gray-400 font-medium mb-2 flex items-center gap-1">
            <Zap className="h-3 w-3 text-orange-400" /> Priority gaps
          </p>
          <div className="flex flex-wrap gap-1.5">
            {topMissing.map((s, i) => (
              <span
                key={i}
                className="text-xs bg-red-50 text-red-600 border border-red-100 px-2 py-0.5 rounded-full font-medium"
              >
                {typeof s === "string" ? s : s.skill}
              </span>
            ))}
            {missing > 3 && (
              <span className="text-xs text-gray-400 px-2 py-0.5">+{missing - 3} more</span>
            )}
          </div>
        </div>
      )}

      {/* Overall assessment snippet */}
      {analysis.overall_assessment && (
        <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed border-t border-gray-100 pt-3">
          {analysis.overall_assessment}
        </p>
      )}

      {/* View detail caret */}
      <div className="absolute bottom-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity">
        <ChevronRight className="h-4 w-4 text-orange-400" />
      </div>
    </div>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({ label, value, Icon, iconBg, iconColor }) {
  return (
    <div className="flex flex-col justify-between p-5 rounded-xl border border-gray-200 bg-white min-h-[96px]">
      <div className="flex items-start justify-between mb-3">
        <p className="text-sm text-gray-500">{label}</p>
        <div className={`w-9 h-9 rounded-lg ${iconBg} flex items-center justify-center`}>
          <Icon className={`${iconColor}`} style={{ width: 18, height: 18 }} />
        </div>
      </div>
      <p className="text-3xl font-bold text-gray-900 tracking-tight">{value}</p>
    </div>
  );
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────

const DASHBOARD_PAGE_SIZE = 12;
const SEARCH_DEBOUNCE_MS = 300;

function mapFilterModeToSort(filterMode) {
  if (filterMode === "template") return "template_asc";
  return "updated_desc";
}

export default function Dashboard() {
  const [resumes, setResumes] = useState([]);
  const [pagination, setPagination] = useState({
    limit: DASHBOARD_PAGE_SIZE,
    offset: 0,
    total: 0,
    hasMore: false,
  });
  const [isServerPaginated, setIsServerPaginated] = useState(true);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [fetchingPage, setFetchingPage] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [actionError, setActionError] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterMode, setFilterMode] = useState("all");
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [skillGapAnalyses, setSkillGapAnalyses] = useState([]);
  const [loadingAnalyses, setLoadingAnalyses] = useState(true);
  const filterMenuRef = useRef(null);
  const skillGapSectionRef = useRef(null);
  const fetchSeqRef = useRef(0);
  const isMountedRef = useRef(true);
  const hasLoadedOnceRef = useRef(false);
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!showFilterMenu) return;
    const handler = (e) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target)) {
        setShowFilterMenu(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showFilterMenu]);

  // Debounce server-side search and reset pagination offset to 0 on change
  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === debouncedSearch) return;
    const timer = setTimeout(() => {
      setOffset(0);
      setDebouncedSearch(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  useEffect(() => {
    const seq = ++fetchSeqRef.current;
    const sort = mapFilterModeToSort(filterMode);
    const params = {
      limit: DASHBOARD_PAGE_SIZE,
      offset,
      sort,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
    };

    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    } else {
      setFetchingPage(true);
    }
    setFetchError("");

    listResumes(params)
      .then((res) => {
        if (!isMountedRef.current || seq !== fetchSeqRef.current) return;
        if (res && typeof res === "object" && Array.isArray(res.items)) {
          setIsServerPaginated(true);
          setResumes(res.items);
          setPagination({
            limit: res.pagination?.limit ?? DASHBOARD_PAGE_SIZE,
            offset: res.pagination?.offset ?? offset,
            total: res.pagination?.total ?? res.items.length,
            hasMore: Boolean(res.pagination?.hasMore),
          });
        } else {
          const items = Array.isArray(res) ? res : [];
          setIsServerPaginated(false);
          setResumes(items);
          setPagination({
            limit: DASHBOARD_PAGE_SIZE,
            offset: 0,
            total: items.length,
            hasMore: false,
          });
        }
        hasLoadedOnceRef.current = true;
      })
      .catch((err) => {
        if (!isMountedRef.current || seq !== fetchSeqRef.current) return;
        console.error("Failed to fetch resumes:", err);
        setFetchError(err?.message || "Failed to load resumes. Please try again.");
        hasLoadedOnceRef.current = true;
      })
      .finally(() => {
        if (!isMountedRef.current || seq !== fetchSeqRef.current) return;
        setLoading(false);
        setFetchingPage(false);
      });
  }, [offset, filterMode, debouncedSearch, reloadNonce]);

  useEffect(() => {
    loadSkillGapAnalyses()
      .then(data => setSkillGapAnalyses(data || []))
      .finally(() => setLoadingAnalyses(false));
  }, []);

  const handleDelete = async (id) => {
    setActionError("");
    try {
      await deleteResume(id);
      if (isServerPaginated) {
        if (resumes.length <= 1 && offset > 0) {
          setOffset((prev) => Math.max(0, prev - DASHBOARD_PAGE_SIZE));
        } else {
          setReloadNonce((n) => n + 1);
        }
      } else {
        setResumes(prev => prev.filter(r => r.id !== id));
      }
      toast({
        variant: "success",
        title: "Resume deleted",
        description: "Your resume has been removed.",
      });
    } catch {
      toast({
        variant: "destructive",
        title: "Could not delete resume",
        description: "Please try again.",
      });
    }
  };

  const handleDuplicate = async (resume) => {
    setActionError("");
    try {
      // Fetch the complete resume record by ID so duplication never relies on
      // potentially incomplete list-item photo or content fields.
      const fullResume = await getResumeById(resume.id);
      if (!fullResume) {
        throw new Error("Could not load full resume for duplication.");
      }
      const cleanContent = stripDerivedFullLocation(
        fullResume.content && typeof fullResume.content === "object" ? fullResume.content : {}
      );
      const rawPhoto = typeof fullResume.profile_photo === "string" ? fullResume.profile_photo : null;
      const persistentPhoto = rawPhoto && !isSupabaseSignedUrl(rawPhoto) ? rawPhoto : null;

      const data = await createResume({
        title:            `${fullResume.title || "Untitled"} (Copy)`,
        full_name:        fullResume.full_name ?? null,
        role:             fullResume.role ?? null,
        email:            fullResume.email ?? null,
        template_id:      fullResume.template_id ?? null,
        accent_color:     fullResume.accent_color ?? null,
        step_order:       fullResume.step_order ?? [1, 2, 3, 4, 5],
        section_titles:   fullResume.section_titles ?? {},
        hide_skill_level: fullResume.hide_skill_level ?? false,
        profile_photo:    persistentPhoto,
        content:          cleanContent,
      });
      if (data) {
        if (isServerPaginated) {
          if (offset !== 0) {
            setOffset(0);
          } else {
            setReloadNonce((n) => n + 1);
          }
        } else {
          setResumes(prev => [data, ...prev]);
        }
      }
    } catch (err) {
      console.error("Failed to duplicate resume:", err);
      setActionError(err?.message || "Could not duplicate resume. Please try again.");
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  const handleHistoryClick = () => {
    skillGapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Derived
  const userMeta = user?.user_metadata || {};
  const displayName =
    profile?.full_name || userMeta.full_name || userMeta.name || user?.email?.split("@")[0] || "there";
  const avatarUrl = profile?.avatar_url || userMeta.avatar_url || "";
  const firstName = displayName.split(" ")[0];
  const initials = displayName.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const avgCompleteness = resumes.length > 0
    ? Math.round(resumes.reduce((s, r) => s + completeness(r), 0) / resumes.length)
    : 0;
  const filtered = isServerPaginated ? resumes : filterAndSortResumes(resumes, { search, filterMode });
  const totalResumes = isServerPaginated ? pagination.total : filtered.length;
  const activeFilterLabel =
    RESUME_FILTER_OPTIONS.find((opt) => opt.id === filterMode)?.label || "All Resumes";

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 rounded-full border-4 border-orange-100 border-t-orange-500 animate-spin" />
          <p className="text-sm text-gray-500">Loading your workspace…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8f8f8]">

      {/* ── TOPBAR ── */}
      <header className="sticky top-0 z-50 w-full bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto">
          <div className="flex h-14 items-center gap-4">

            {/* Logo */}
            <button
              onClick={() => navigate("/")}
              className="flex items-center gap-2 text-2xl font-bold text-orange-500 flex-shrink-0 hover:text-orange-600 transition-colors mr-2"
            >
              
              SkillSync AI
            </button>

            {/* Search — center */}
            <div className="flex-1 max-w-lg relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search resumes..."
                className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-gray-200 bg-gray-50 focus:bg-white focus:outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100 transition-all"
              />
            </div>

            {/* Right */}
            <div className="flex items-center gap-3 flex-shrink-0 ml-auto">
              <button
                type="button"
                onClick={handleHistoryClick}
                className="text-sm text-gray-600 hover:text-gray-900 hidden sm:block transition-colors"
              >
                History
              </button>
              <button
                onClick={() => navigate("/skill-gap")}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-orange-200 hover:bg-orange-50 text-orange-600 text-sm font-semibold transition-colors"
              >
                <Target className="h-4 w-4" />
                Skill Gap
              </button>
              <button
                onClick={() => navigate("/resume/new")}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold transition-colors"
              >
                <Plus className="h-4 w-4" />
                New Resume
              </button>
              <button
                onClick={handleSignOut}
                title={`Sign out (${user?.email})`}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold transition-colors flex-shrink-0 overflow-hidden"
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt={displayName} className="h-full w-full object-cover" />
                ) : (
                  initials
                )}
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-8">

        {/* ── PAGE HEADER ── */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-900">
            {greeting}, {firstName}
          </h1>
          <p className="text-gray-500 mt-1 text-sm">
            {totalResumes === 0
              ? "Ready to build your first resume?"
              : `You have ${totalResumes} resume${totalResumes !== 1 ? "s" : ""}. Keep building your career!`}
          </p>
        </div>

        {/* ── STATS ── */}
        {/* <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <StatCard
            label="Total Resumes"
            value={resumes.length}
            Icon={FileText}
            iconBg="bg-blue-50"
            iconColor="text-blue-500"
          />
          <StatCard
            label="Jobs Applied"
            value={0}
            Icon={Briefcase}
            iconBg="bg-green-50"
            iconColor="text-green-500"
          />
          <StatCard
            label="Success Rate"
            value={`${avgCompleteness}%`}
            Icon={TrendingUp}
            iconBg="bg-purple-50"
            iconColor="text-purple-500"
          />
          <StatCard
            label="AI Requests"
            value={resumes.length}
            Icon={BarChart2}
            iconBg="bg-orange-50"
            iconColor="text-orange-500"
          />
        </div> */}

        {/* ── MY RESUMES ── */}
        <div>
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-semibold text-lg text-gray-900">My Resumes</h2>
            <div className="relative" ref={filterMenuRef}>
              <button
                type="button"
                onClick={() => setShowFilterMenu((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={showFilterMenu}
                className="flex items-center gap-1.5 text-sm text-gray-600 border border-gray-200 rounded-lg px-3 py-1.5 bg-white hover:border-gray-300 transition-colors"
              >
                {activeFilterLabel}
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showFilterMenu ? "rotate-180" : ""}`} />
              </button>
              {showFilterMenu && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-44 rounded-lg border border-gray-200 bg-white shadow-lg py-1 z-30"
                >
                  {RESUME_FILTER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOffset(0);
                        setFilterMode(opt.id);
                        setShowFilterMenu(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-sm transition-colors ${
                        filterMode === opt.id
                          ? "bg-orange-50 text-orange-600 font-semibold"
                          : "text-gray-700 hover:bg-gray-50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Action / fetch error banner */}
          {(fetchError || actionError) && (
            <div
              role="alert"
              className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <span>{fetchError || actionError}</span>
              {fetchError && (
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="rounded-md bg-white px-3 py-1 text-xs font-semibold text-red-700 border border-red-200 hover:bg-red-100 transition-colors"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {/* Empty state */}
          {!fetchError && !fetchingPage && filtered.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 text-center rounded-2xl border-2 border-dashed border-gray-200 bg-white">
              <div className="w-16 h-16 rounded-2xl bg-orange-50 flex items-center justify-center mb-4">
                <FileText className="h-8 w-8 text-orange-400" />
              </div>
              <h3 className="text-base font-semibold text-gray-900 mb-1">
                {search ? `No results for "${search}"` : "No resumes yet"}
              </h3>
              <p className="text-sm text-gray-500 mb-5 max-w-xs">
                {search
                  ? "Try a different search term."
                  : "Create your first AI-powered resume in minutes and start landing more interviews."}
              </p>
              {!search && (
                <button
                  onClick={() => navigate("/resume/new")}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold transition-colors"
                >
                  <Sparkles className="h-4 w-4" />
                  Create Your First Resume
                </button>
              )}
            </div>
          )}

          {/* 2-column cards */}
          {filtered.length > 0 && (
            <div className={`grid gap-4 sm:grid-cols-2 transition-opacity ${fetchingPage ? "opacity-60" : ""}`}>
              {filtered.map(resume => (
                <ResumeCard
                  key={resume.id}
                  resume={resume}
                  onEdit={id => navigate(`/resume/${id}`)}
                  onDelete={handleDelete}
                  onDuplicate={handleDuplicate}
                />
              ))}
            </div>
          )}

          {/* Pagination controls */}
          {isServerPaginated && (pagination.total > DASHBOARD_PAGE_SIZE || offset > 0 || pagination.hasMore) && (
            <div className="mt-5 flex items-center justify-between border-t border-gray-200 pt-4 text-sm text-gray-600">
              <span>
                Showing {filtered.length === 0 ? 0 : offset + 1}–{offset + filtered.length} of {pagination.total} resumes
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={offset === 0 || fetchingPage}
                  onClick={() => setOffset((prev) => Math.max(0, prev - DASHBOARD_PAGE_SIZE))}
                  className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!pagination.hasMore || fetchingPage}
                  onClick={() => setOffset((prev) => prev + DASHBOARD_PAGE_SIZE)}
                  className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── SKILL GAP ANALYSES ── */}
        <div id="skill-gap-history" ref={skillGapSectionRef} className="mt-10 scroll-mt-20">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-semibold text-lg text-gray-900">Skill Gap Analyses</h2>
              <p className="text-sm text-gray-400 mt-0.5">
                {skillGapAnalyses.length > 0
                  ? `${skillGapAnalyses.length} analysis${skillGapAnalyses.length !== 1 ? "es" : ""} saved`
                  : "Run an analysis to see results here"}
              </p>
            </div>
            <button
              onClick={() => navigate("/skill-gap")}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold transition-colors"
            >
              <Target className="h-4 w-4" />
              New Analysis
            </button>
          </div>

          {/* Loading skeleton */}
          {loadingAnalyses && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map(i => (
                <div key={i} className="bg-white border border-gray-200 rounded-2xl p-5 animate-pulse">
                  <div className="flex justify-between mb-4">
                    <div className="space-y-2 flex-1">
                      <div className="h-3 bg-gray-100 rounded-full w-3/4" />
                      <div className="h-3 bg-gray-100 rounded-full w-1/2" />
                    </div>
                    <div className="w-16 h-16 bg-gray-100 rounded-full" />
                  </div>
                  <div className="flex gap-2 mb-3">
                    <div className="h-7 bg-gray-100 rounded-lg w-24" />
                    <div className="h-7 bg-gray-100 rounded-lg w-24" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-3 bg-gray-100 rounded-full w-full" />
                    <div className="h-3 bg-gray-100 rounded-full w-5/6" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Empty state */}
          {!loadingAnalyses && skillGapAnalyses.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-center rounded-2xl border-2 border-dashed border-gray-200 bg-white">
              <div className="w-16 h-16 rounded-2xl bg-orange-50 flex items-center justify-center mb-4">
                <Target className="h-8 w-8 text-orange-400" />
              </div>
              <h3 className="text-base font-semibold text-gray-900 mb-1">No analyses yet</h3>
              <p className="text-sm text-gray-500 mb-5 max-w-xs">
                Upload your resume and paste a job description to discover your skill gaps instantly.
              </p>
              <button
                onClick={() => navigate("/skill-gap")}
                className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold transition-colors"
              >
                <Sparkles className="h-4 w-4" />
                Run Your First Analysis
              </button>
            </div>
          )}

          {/* Analysis cards grid */}
          {!loadingAnalyses && skillGapAnalyses.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {skillGapAnalyses.map(analysis => (
                <SkillGapCard
                  key={analysis.id}
                  analysis={analysis}
                  onClick={() => navigate(`/skill-gap/${analysis.id}`)}
                />
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
