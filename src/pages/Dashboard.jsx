import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import ResumePreview from "../components/resume/ResumePreview.jsx";
import AppHeader from "../components/navigation/AppHeader.jsx";
import { Button } from "../components/ui/button.jsx";
import { Badge } from "../components/ui/badge.jsx";
import { Card, CardContent } from "../components/ui/card.jsx";
import { Skeleton } from "../components/ui/skeleton.jsx";
import { EmptyState } from "../components/ui/empty-state.jsx";
import {
  Plus, FileText, Edit3, Trash2, Copy, Search,
  Sparkles, Briefcase, TrendingUp, BarChart2, Target,
  Download, ChevronDown, CheckCircle2, XCircle, AlertCircle,
  Clock, ChevronLeft, ChevronRight, Zap, RefreshCw,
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

const DUPLICATE_AUTH_ERROR_CODES = new Set([
  "AUTH_REQUIRED",
  "AUTH_SESSION_ERROR",
  "AUTH_EXPIRED",
  "AUTH_INVALID_TOKEN",
  "AUTH_MISSING_HEADER",
  "AUTH_MALFORMED_HEADER",
  "AUTH_MISSING_TOKEN",
  "AUTH_VERIFICATION_FAILED",
]);

const DUPLICATE_ERROR_MESSAGES = {
  NETWORK_ERROR: "Unable to reach the server. Please check your connection and try again.",
  REQUEST_ABORTED: "Request was cancelled. Please try again.",
  RESUME_NOT_FOUND: "This resume could not be found. Refresh the page and try again.",
  PHOTO_NOT_FOUND:
    "The resume's profile photo is no longer available. Open the resume to update it and try again.",
  FORBIDDEN: "You do not have permission to duplicate this resume.",
  RATE_LIMIT_EXCEEDED: "Too many requests. Please wait a moment and try again.",
  PAYLOAD_TOO_LARGE: "This resume is too large to duplicate right now.",
  VALIDATION_ERROR:
    "This resume could not be duplicated due to invalid data. Open it to review and try again.",
  INVALID_INPUT:
    "This resume could not be duplicated due to invalid data. Open it to review and try again.",
  INVALID_DATA:
    "This resume could not be duplicated due to invalid data. Open it to review and try again.",
  STORAGE_ERROR: "Profile photo storage is temporarily unavailable. Please try again.",
};

function getSafeDuplicateError(err, stage = "fetch") {
  const code = typeof err?.code === "string" ? err.code : "";
  const status = typeof err?.status === "number" ? err.status : 0;

  if (status === 401 || DUPLICATE_AUTH_ERROR_CODES.has(code)) {
    return "Your session has expired. Please sign in again.";
  }

  if (Object.prototype.hasOwnProperty.call(DUPLICATE_ERROR_MESSAGES, code)) {
    return DUPLICATE_ERROR_MESSAGES[code];
  }

  return stage === "create"
    ? "Please try again."
    : "Resume fetch failed. Please try again.";
}

// ─── Resume Card ──────────────────────────────────────────────────────────────

function ResumeCard({ resume, onEdit, onDelete, onDuplicate }) {
  const [deleting, setDeleting] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const confirmRef = React.useRef(null);
  const duplicatingRef = React.useRef(false);
  const cardMountedRef = React.useRef(true);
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

  React.useEffect(() => {
    cardMountedRef.current = true;
    return () => {
      cardMountedRef.current = false;
      duplicatingRef.current = false;
    };
  }, []);

  const handleDuplicateClick = async () => {
    if (duplicatingRef.current) return;
    duplicatingRef.current = true;
    setDuplicating(true);
    try {
      await onDuplicate(resume);
    } finally {
      duplicatingRef.current = false;
      if (cardMountedRef.current) {
        setDuplicating(false);
      }
    }
  };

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
            onClick={handleDuplicateClick}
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

function normalizeSkillGapScore(score) {
  if (score === null || score === undefined || score === "") return 0;
  const numeric = Number(score);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

function formatSkillGapDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function ScoreArc({ score = 0 }) {
  const clamped = normalizeSkillGapScore(score);
  const size = 64;
  const r = 26;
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
      viewBox="0 0 64 64"
      role="img"
      aria-label={`Match score ${clamped}%`}
      data-slot="score-arc"
      data-tone={tone.level}
      className="h-auto max-w-full shrink-0"
    >
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        stroke="var(--border)"
        strokeWidth="6.5"
        aria-hidden="true"
      />
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        stroke={tone.arc}
        strokeWidth="6.5"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        strokeLinecap="round"
        transform="rotate(-90 32 32)"
        aria-hidden="true"
        data-slot="score-arc-progress"
        className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
      />
      <text
        x="32"
        y="32"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="13"
        fontWeight="700"
        fill={tone.text}
        aria-hidden="true"
        className="font-mono tabular-nums"
      >
        {clamped}%
      </text>
    </svg>
  );
}

function SkillGapCard({ analysis, onClick }) {
  const matched = Array.isArray(analysis.matched_skills)
    ? analysis.matched_skills.length
    : 0;
  const missingList = Array.isArray(analysis.missing_skills)
    ? analysis.missing_skills
    : [];
  const missing = missingList.length;
  const score = normalizeSkillGapScore(analysis.match_score);
  const jobTitle = analysis.job_title || "Untitled Role";
  const dateLabel = formatSkillGapDate(analysis.created_at);

  const topMissing = missingList
    .filter((s) => (typeof s === "object" && s !== null ? s.priority === "high" : true))
    .slice(0, 3);

  return (
    <button
      type="button"
      data-slot="skill-gap-card"
      onClick={onClick}
      className="group relative flex w-full cursor-pointer flex-col overflow-hidden rounded-xl border border-border bg-card p-5 text-left shadow-xs transition-[border-color,box-shadow] duration-150 outline-none hover:border-primary/40 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none"
    >
      {/* Header row */}
      <span className="mb-4 flex w-full items-start justify-between gap-3">
        <span className="min-w-0 flex-1">
          <span className="mb-1 flex items-center gap-2">
            <Briefcase className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate font-heading text-xs font-semibold tracking-wide text-primary uppercase">
              {jobTitle}
            </span>
          </span>
          {dateLabel && (
            <span className="flex items-center gap-1 font-sans text-xs text-muted-foreground">
              <Clock className="size-3 shrink-0" aria-hidden="true" />
              <span>{dateLabel}</span>
            </span>
          )}
        </span>
        <ScoreArc score={score} />
      </span>

      {/* Candidate role pill */}
      {analysis.candidate_role && (
        <span className="mb-3 block">
          <Badge variant="secondary" className="rounded-full">
            {analysis.candidate_role}
          </Badge>
        </span>
      )}

      {/* Skill counts */}
      <span className="mb-4 flex flex-wrap gap-2">
        <Badge variant="success" className="gap-1.5 rounded-lg px-2.5 py-1">
          <CheckCircle2 className="size-3.5" aria-hidden="true" />
          <span className="font-mono tabular-nums">{matched}</span> matched
        </Badge>
        <Badge variant="destructive" className="gap-1.5 rounded-lg px-2.5 py-1">
          <XCircle className="size-3.5" aria-hidden="true" />
          <span className="font-mono tabular-nums">{missing}</span> to learn
        </Badge>
      </span>

      {/* Top missing skills */}
      {topMissing.length > 0 && (
        <span className="mb-4 block w-full">
          <span className="mb-2 flex items-center gap-1 font-sans text-xs font-medium text-muted-foreground">
            <Zap className="size-3 text-primary" aria-hidden="true" /> Priority gaps
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            {topMissing.map((s, i) => {
              const label = typeof s === "string" ? s : s?.skill;
              if (!label) return null;
              return (
                <Badge key={i} variant="destructive" className="rounded-full">
                  {label}
                </Badge>
              );
            })}
            {missing > 3 && (
              <span className="px-1.5 py-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                +{missing - 3} more
              </span>
            )}
          </span>
        </span>
      )}

      {/* Overall assessment snippet */}
      {analysis.overall_assessment && (
        <span className="line-clamp-2 w-full border-t border-border/70 pt-3 font-sans text-xs leading-relaxed text-muted-foreground">
          {analysis.overall_assessment}
        </span>
      )}

      {/* View detail caret */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-4 bottom-4 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
      >
        <ChevronRight className="size-4 text-primary" />
      </span>
    </button>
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
const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

function getIsDesktopViewport() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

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
  const [reloadNonce, setReloadNonce] = useState(0);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filterMode, setFilterMode] = useState("all");
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [skillGapAnalyses, setSkillGapAnalyses] = useState([]);
  const [loadingAnalyses, setLoadingAnalyses] = useState(true);
  const [analysesError, setAnalysesError] = useState("");
  const [isDesktop, setIsDesktop] = useState(getIsDesktopViewport);
  const filterMenuRef = useRef(null);
  const skillGapSectionRef = useRef(null);
  const fetchSeqRef = useRef(0);
  const analysesSeqRef = useRef(0);
  const analysesLockRef = useRef(null);
  const duplicatingIdsRef = useRef(new Set());
  const isMountedRef = useRef(true);
  const hasLoadedOnceRef = useRef(false);
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    isMountedRef.current = true;
    const duplicatingIds = duplicatingIdsRef.current;
    return () => {
      isMountedRef.current = false;
      analysesSeqRef.current += 1;
      analysesLockRef.current = null;
      duplicatingIds.clear();
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return undefined;
    }
    const mediaQuery = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const updateViewport = (event) => setIsDesktop(event.matches);
    setIsDesktop(mediaQuery.matches);
    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", updateViewport);
      return () => mediaQuery.removeEventListener("change", updateViewport);
    }
    mediaQuery.addListener(updateViewport);
    return () => mediaQuery.removeListener(updateViewport);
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

  const fetchSkillGapAnalyses = useCallback(async ({ force = false } = {}) => {
    if (!force && analysesLockRef.current !== null) {
      return;
    }
    const seq = ++analysesSeqRef.current;
    analysesLockRef.current = seq;
    setLoadingAnalyses(true);
    setAnalysesError("");
    try {
      const data = await loadSkillGapAnalyses({ throwOnError: true });
      if (!isMountedRef.current || seq !== analysesSeqRef.current) return;
      setSkillGapAnalyses(Array.isArray(data) ? data : []);
    } catch (err) {
      if (!isMountedRef.current || seq !== analysesSeqRef.current) return;
      setSkillGapAnalyses([]);
      setAnalysesError(
        err?.message || "Failed to load skill gap history. Please try again."
      );
    } finally {
      if (analysesLockRef.current === seq) {
        analysesLockRef.current = null;
      }
      if (isMountedRef.current && seq === analysesSeqRef.current) {
        setLoadingAnalyses(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchSkillGapAnalyses({ force: true });
    return () => {
      analysesSeqRef.current += 1;
      analysesLockRef.current = null;
    };
  }, [fetchSkillGapAnalyses]);

  const handleDelete = async (id) => {
    try {
      await deleteResume(id);
      if (!isMountedRef.current) return;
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
      if (!isMountedRef.current) return;
      toast({
        variant: "destructive",
        title: "Could not delete resume",
        description: "Please try again.",
      });
    }
  };

  const handleDuplicate = async (resume) => {
    const resumeId = resume?.id;
    if (!resumeId || duplicatingIdsRef.current.has(resumeId)) {
      return;
    }
    duplicatingIdsRef.current.add(resumeId);
    let stage = "fetch";
    try {
      // Fetch the complete resume record by ID so duplication never relies on
      // potentially incomplete list-item photo or content fields.
      const fullResume = await getResumeById(resumeId);
      if (!isMountedRef.current) return;
      if (!fullResume) {
        throw new Error("Could not load full resume for duplication.");
      }
      const cleanContent = stripDerivedFullLocation(
        fullResume.content && typeof fullResume.content === "object" ? fullResume.content : {}
      );
      const rawPhoto = typeof fullResume.profile_photo === "string" ? fullResume.profile_photo : null;
      const persistentPhoto = rawPhoto && !isSupabaseSignedUrl(rawPhoto) ? rawPhoto : null;

      stage = "create";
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
      if (!isMountedRef.current) return;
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
        toast({
          variant: "success",
          title: "Resume duplicated",
          description: "A copy of your resume has been created.",
        });
      }
    } catch (err) {
      console.error("Failed to duplicate resume:", err);
      if (!isMountedRef.current) return;
      toast({
        variant: "destructive",
        title: "Could not duplicate resume",
        description: getSafeDuplicateError(err, stage),
      });
    } finally {
      duplicatingIdsRef.current.delete(resumeId);
    }
  };

  const handleHistoryClick = () => {
    skillGapSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Derived
  const userMeta = user?.user_metadata || {};
  const displayName =
    profile?.full_name || userMeta.full_name || userMeta.name || user?.email?.split("@")[0] || "there";
  const firstName = displayName.split(" ")[0];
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

  const searchControl = (
    <div className="relative w-full md:max-w-md">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search resumes..."
        aria-label="Search resumes"
        className="w-full rounded-lg border border-input bg-input-background py-1.5 pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-card"
      />
    </div>
  );

  const headerActions = (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={handleHistoryClick}
        className="hidden sm:inline-flex"
      >
        History
      </Button>
      <Button
        type="button"
        variant="default"
        size="sm"
        onClick={() => navigate("/resume/new")}
      >
        <Plus className="size-4" aria-hidden="true" />
        New Resume
      </Button>
    </>
  );

  return (
    <div className="min-h-screen bg-background">
      <AppHeader
        centerSlot={isDesktop ? searchControl : null}
        subHeader={!isDesktop ? searchControl : null}
        actions={headerActions}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">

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

          {/* Fetch error banner */}
          {fetchError && (
            <div
              role="alert"
              className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <span>{fetchError}</span>
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="rounded-md bg-white px-3 py-1 text-xs font-semibold text-red-700 border border-red-200 hover:bg-red-100 transition-colors"
              >
                Retry
              </button>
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
        <section
          id="skill-gap-history"
          ref={skillGapSectionRef}
          aria-labelledby="skill-gap-history-heading"
          className="mt-10 scroll-mt-20"
        >
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                id="skill-gap-history-heading"
                className="font-heading text-lg font-semibold tracking-tight text-foreground"
              >
                Skill Gap Analyses
              </h2>
              <p className="mt-0.5 font-sans text-sm text-muted-foreground">
                {loadingAnalyses
                  ? "Loading saved analyses..."
                  : analysesError
                    ? "Unable to load saved analyses"
                    : skillGapAnalyses.length > 0
                      ? `${skillGapAnalyses.length} analysis${skillGapAnalyses.length !== 1 ? "es" : ""} saved`
                      : "Run an analysis to see results here"}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => navigate("/skill-gap")}
            >
              <Target className="size-4" aria-hidden="true" />
              New Analysis
            </Button>
          </div>

          {/* Loading skeleton */}
          {loadingAnalyses && (
            <div
              aria-busy="true"
              aria-live="polite"
              data-slot="skill-gap-history-loading"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            >
              <span className="sr-only">Loading skill gap analyses...</span>
              {[1, 2, 3].map((i) => (
                <Card key={i} className="py-0">
                  <CardContent className="p-5">
                    <div className="mb-4 flex justify-between gap-3">
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-3.5 w-3/4 rounded-full" />
                        <Skeleton className="h-3 w-1/2 rounded-full" />
                      </div>
                      <Skeleton className="size-16 shrink-0 rounded-full" />
                    </div>
                    <div className="mb-3 flex gap-2">
                      <Skeleton className="h-6 w-24 rounded-lg" />
                      <Skeleton className="h-6 w-24 rounded-lg" />
                    </div>
                    <div className="space-y-1.5">
                      <Skeleton className="h-3 w-full rounded-full" />
                      <Skeleton className="h-3 w-5/6 rounded-full" />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* Error state */}
          {!loadingAnalyses && analysesError && (
            <Card
              role="alert"
              data-slot="skill-gap-history-error"
              className="border-destructive/30 bg-destructive-soft/60 py-0"
            >
              <CardContent className="px-6 py-8 text-center">
                <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl border border-destructive/25 bg-card text-destructive">
                  <AlertCircle className="size-5" aria-hidden="true" />
                </div>
                <h3 className="font-heading text-base font-semibold text-foreground">
                  Couldn&apos;t load skill gap history
                </h3>
                <p className="mt-1 font-sans text-sm text-destructive-soft-foreground">
                  {analysesError}
                </p>
                <div className="mt-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="default"
                    onClick={() => fetchSkillGapAnalyses()}
                  >
                    <RefreshCw className="size-4" aria-hidden="true" />
                    Retry
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Empty state */}
          {!loadingAnalyses && !analysesError && skillGapAnalyses.length === 0 && (
            <EmptyState
              icon={<Target className="size-6 text-primary" aria-hidden="true" />}
              title="No analyses yet"
              description="Upload your resume and paste a job description to discover your skill gaps instantly."
              action={
                <Button
                  type="button"
                  size="lg"
                  onClick={() => navigate("/skill-gap")}
                >
                  <Sparkles className="size-4" aria-hidden="true" />
                  Run Your First Analysis
                </Button>
              }
            />
          )}

          {/* Analysis cards grid */}
          {!loadingAnalyses && !analysesError && skillGapAnalyses.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {skillGapAnalyses.map((analysis) => (
                <SkillGapCard
                  key={analysis.id}
                  analysis={analysis}
                  onClick={() => navigate(`/skill-gap/${analysis.id}`)}
                />
              ))}
            </div>
          )}
        </section>

      </div>
    </div>
  );
}
