import React, {
  useState,
  useEffect,
  useContext,
  useRef,
  useCallback,
} from "react";

const RESUME_WIDTH = 794;
const RESUME_HEIGHT = 1123;
import { useNavigate, useParams } from "react-router-dom";
import { ResumeInfoContext } from "../../context/ResumeInfoContext";
import { isStoragePhotoRef } from "../../lib/resumeSchema";
import { TEMPLATES } from "./templates";
import ResumePreview from "./ResumePreview";
import PersonalInfoStep from "./steps/PersonalInfoStep";
import SummaryStep from "./steps/SummaryStep";
import ExperienceStep from "./steps/ExperienceStep";
import EducationStep from "./steps/EducationStep";
import SkillsStep from "./steps/SkillsStep";
import ProjectStep from "./steps/ProjectStep";
import AdditionalStep from "./steps/AdditionalStep";
import { Button } from "../ui/button";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import {
  Download,
  User,
  Award,
  Plus,
  FolderGit2,
  FileText,
  Briefcase,
  GraduationCap,
  ChevronDown,
  Pencil,
  Monitor,
  Sliders,
  RotateCcw,
  GripVertical,
  ChevronUp,
  Lock,
} from "lucide-react";
import { debounce, isEqual } from "lodash";
import GeneratingOverlay from "./GeneratingOverlay";
import CustomizePanel from "./CustomizePanel";
import AccountMenu from "../navigation/AccountMenu.jsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { useAutoScroll } from "../../hooks/useAutoScroll";
import { useExport } from "../../hooks/useExport";
import { ScrollContext } from "../../context/ScrollContext";
import { resolveStepOrder } from "../../lib/resumeSchema";
import { useToast } from "../ui/toast.jsx";

const AUTOSAVE_ERROR_TOAST_ID = "resume-autosave-error";
const RESUME_LOAD_ERROR_TOAST_ID = "resume-load-error";

const EXPORT_OPTIONS = [
  { format: "pdf", label: "Download as PDF" },
  { format: "docx", label: "Download as DOCX" },
  { format: "txt", label: "Download as TXT" },
];

// ─── Step definitions (id matches index for sectionTitles map) ───────────────
const STEP_DEFS = [
  {
    id: 0,
    key: "personal",
    defaultTitle: "Personal Info",
    icon: User,
    fixed: "top",
  },
  {
    id: 1,
    key: "summary",
    defaultTitle: "Professional Summary",
    icon: FileText,
    fixed: false,
  },
  {
    id: 2,
    key: "experience",
    defaultTitle: "Experience",
    icon: Briefcase,
    fixed: false,
  },
  {
    id: 3,
    key: "education",
    defaultTitle: "Education",
    icon: GraduationCap,
    fixed: false,
  },
  { id: 4, key: "skills", defaultTitle: "Skills", icon: Award, fixed: false },
  {
    id: 5,
    key: "project",
    defaultTitle: "Project",
    icon: FolderGit2,
    fixed: false,
  },
  {
    id: 6,
    key: "additional",
    defaultTitle: "Additional Sections",
    icon: Plus,
    fixed: "bottom",
  },
];

const DEFAULT_MIDDLE_ORDER = [1, 2, 3, 4, 5]; // ids of draggable steps

/**
 * Strip display-only signed URL (`profilePhoto`) when comparing Storage-backed
 * resume snapshots so a signed-URL refresh does not trigger redundant autosave writes.
 */
function toComparableResume(data) {
  if (!data || typeof data !== "object") return data;
  if (!isStoragePhotoRef(data.profilePhotoRef)) return data;
  const { profilePhoto: _displayUrl, ...rest } = data;
  return rest;
}

// ─── Section title inline editor ─────────────────────────────────────────────
function SectionTitleEditor({
  stepId,
  title,
  defaultTitle,
  onCommit,
  onReset,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const inputRef = useRef(null);
  const actionButtonRef = useRef(null);
  const shouldRestoreFocusRef = useRef(false);
  const isModified = title !== defaultTitle;

  useEffect(() => {
    if (!editing) return undefined;
    setDraft(title);
    const timer = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 50);
    return () => clearTimeout(timer);
  }, [editing]);

  useEffect(() => {
    if (!editing && shouldRestoreFocusRef.current) {
      shouldRestoreFocusRef.current = false;
      actionButtonRef.current?.focus();
    }
  }, [editing]);

  const commit = (restoreFocus = false) => {
    const t = draft.trim();
    if (t) onCommit(t);
    if (restoreFocus) {
      shouldRestoreFocusRef.current = true;
    }
    setEditing(false);
  };

  return (
    <span className="flex items-center gap-1 group/title flex-1 min-w-0">
      {editing ? (
        <span className="relative inline-flex items-center">
          <span
            aria-hidden="true"
            className="invisible absolute whitespace-pre font-semibold pointer-events-none"
          >
            {draft.length >= 7 ? draft : "XXXXXXX"}
          </span>
          <input
            ref={inputRef}
            aria-label={`Edit ${defaultTitle} section title`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => commit(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit(true);
              }
              if (e.key === "Escape") {
                e.preventDefault();
                shouldRestoreFocusRef.current = true;
                setEditing(false);
              }
            }}
            style={{ width: `min(max(${Math.max(7, draft.length)}ch, 7ch),30ch)` }}
            className="border-b-2 border-primary/50 text-lg outline-none focus:border-primary selection:bg-primary-soft font-semibold bg-transparent"
          />
        </span>
      ) : (
        <>
          <span className="font-semibold truncate text-lg pb-0.5">{title}</span>
          {!isModified && (
            <button
              ref={actionButtonRef}
              type="button"
              onClick={() => setEditing(true)}
              title="Edit section title"
              aria-label={`Edit ${title} section title`}
              className="opacity-0 group-hover/title:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 flex-shrink-0 p-1 rounded text-muted-foreground hover:text-primary hover:bg-primary-soft transition-all duration-150"
            >
              <Pencil size={12} aria-hidden="true" />
            </button>
          )}
          {isModified && (
            <button
              ref={actionButtonRef}
              type="button"
              onClick={onReset}
              title="Reset to default title"
              aria-label={`Reset ${title} section title to ${defaultTitle}`}
              className="opacity-0 group-hover/title:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 flex-shrink-0 p-1 rounded text-muted-foreground hover:text-primary hover:bg-primary-soft transition-all duration-150"
            >
              <RotateCcw size={12} aria-hidden="true" />
            </button>
          )}
        </>
      )}
    </span>
  );
}

// ─── Step content renderer ────────────────────────────────────────────────────
function StepContent({ stepId }) {
  switch (stepId) {
    case 0:
      return <PersonalInfoStep />;
    case 1:
      return <SummaryStep />;
    case 2:
      return <ExperienceStep />;
    case 3:
      return <EducationStep />;
    case 4:
      return <SkillsStep />;
    case 5:
      return <ProjectStep />;
    case 6:
      return <AdditionalStep />;
    default:
      return null;
  }
}

// ─── Collapsible section card ─────────────────────────────────────────────────
function SectionCard({
  stepDef,
  title,
  defaultTitle,
  dragging,
  isOver,
  dragHandleProps,
  onTitleCommit,
  onTitleReset,
  collapsed,
  onToggleCollapse,
}) {
  const Icon = stepDef.icon;
  const fixed = stepDef.fixed;
  const contentId = `section-panel-${stepDef.key}`;

  return (
    <div
      className={`
        bg-white border rounded-xl shadow-sm overflow-hidden transition-all duration-150
        ${isOver ? "ring-2 ring-orange-400 ring-offset-2 scale-[1.005]" : ""}
        ${dragging ? "opacity-40 shadow-lg" : "border-orange-200"}
      `}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 bg-gradient-to-r from-orange-50 to-white border-b border-orange-100">
        {/* Drag handle or lock icon */}
        {fixed ? (
          <div
            className="flex-shrink-0 p-1 text-stone-300"
            title={fixed === "top" ? "Always first" : "Always last"}
          >
            <Lock size={13} aria-hidden="true" />
          </div>
        ) : (
          <div
            {...dragHandleProps}
            className="flex-shrink-0 cursor-grab active:cursor-grabbing p-1 rounded hover:bg-orange-100 text-stone-300 hover:text-orange-500 transition-colors"
            title="Drag to reorder section"
          >
            <GripVertical size={15} aria-hidden="true" />
          </div>
        )}

        <Icon className="w-4 h-4 text-orange-500 flex-shrink-0" aria-hidden="true" />

        <SectionTitleEditor
          stepId={stepDef.id}
          title={title}
          defaultTitle={defaultTitle}
          onCommit={onTitleCommit}
          onReset={onTitleReset}
        />

        {/* Collapse toggle */}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          aria-controls={contentId}
          aria-label={collapsed ? `Expand ${title} section` : `Collapse ${title} section`}
          title={collapsed ? "Expand" : "Collapse"}
          className="flex-shrink-0 ml-auto p-1.5 rounded-md text-muted-foreground hover:bg-primary-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 transition-colors"
        >
          <ChevronUp
            size={15}
            aria-hidden="true"
            className={`transition-transform duration-200 motion-reduce:transition-none ${collapsed ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      {/* Content */}
      {!collapsed && (
        <div id={contentId} className="p-4">
          <StepContent stepId={stepDef.id} />
        </div>
      )}
    </div>
  );
}

// ─── Main ResumeEditor ────────────────────────────────────────────────────────
export default function ResumeEditor({ mode }) {
  const navigate = useNavigate();
  const { id } = useParams();
  
  const [searchParams] = useSearchParams();
  const templateId =searchParams.get("template");

  const { resumeData, setResumeData, saveResume, loadResumeById } =
    useContext(ResumeInfoContext);
  const { toast, dismiss } = useToast();

  // ── view / UI state ──────────────────────────────────────────────────────
  const [activeView, setActiveView] = useState("edit");
  const [editingTitle, setEditingTitle] = useState(false);
  const titleInputRef = useRef(null);

  // ── export ───────────────────────────────────────────────────────────────
  const { handleExport, exporting } = useExport();

  // ── template / accent ────────────────────────────────────────────────────
  const [selectedId, setSelectedId] = useState(templateId?templateId:"modern");
  const [accentColor, setAccentColor] = useState(null);

  // ── save status ──────────────────────────────────────────────────────────
  const [saveStatus, setSaveStatus] = useState("Saved");
  const isSaving = useRef(false);
  const isInitialMount = useRef(true);
  const lastSavedVersion = useRef(null);
  const activeResumeIdRef = useRef(id || resumeData?.id || null);
  const justCreatedIdRef = useRef(null);
  const pendingSaveDataRef = useRef(null);
  const latestResumeDataRef = useRef(resumeData);
  const loadResumeByIdRef = useRef(loadResumeById);
  const loadReqSeqRef = useRef(0);
  const isUnmountedRef = useRef(false);

  latestResumeDataRef.current = resumeData;
  loadResumeByIdRef.current = loadResumeById;

  // ── step order & collapse state ──────────────────────────────────────────
  // middleOrder: array of step ids for the draggable middle sections
  const [middleOrder, setMiddleOrder] = useState(DEFAULT_MIDDLE_ORDER);
  const [collapsed, setCollapsed] = useState({}); // { [stepId]: bool }
  const [stepTitles, setStepTitles] = useState(() =>
    Object.fromEntries(STEP_DEFS.map((s) => [s.id, s.defaultTitle])),
  );

  // ── drag state (section-level) ───────────────────────────────────────────
  const sectionDragIndex = useRef(null);
  const [sectionOverIndex, setSectionOverIndex] = useState(null);

  // ── preview panel scaling ────────────────────────────────────────────────
  const previewPanelRef = useRef(null);
  const [previewScale, setPreviewScale] = useState(1);

  // ── auto-scroll for drag in the left edit panel ──────────────────────────
  const {
    scrollRef: editScrollRef,
    startAutoScroll,
    updatePointer,
    stopAutoScroll,
  } = useAutoScroll({ edgeSize: 80, speed: 14 });

  // ── step-mode (wizard) for create ───────────────────────────────────────
  const [currentStep, setCurrentStep] = useState(0);

  // Determine display mode: edit=all-at-once, create=wizard
  const isAllAtOnce = mode === "edit";

  // ── load resume ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (id) {
      activeResumeIdRef.current = id;
    }
    if (mode !== "edit" || !id) {
      return undefined;
    }
    // Skip re-fetching right after our own first create navigation (/resume/new -> /resume/:id)
    if (justCreatedIdRef.current && String(justCreatedIdRef.current) === String(id)) {
      justCreatedIdRef.current = null;
      return undefined;
    }

    let cancelled = false;
    const reqSeq = ++loadReqSeqRef.current;
    isInitialMount.current = true;

    (async () => {
      try {
        await loadResumeByIdRef.current(id, { throwOnError: true });
        if (cancelled || isUnmountedRef.current || reqSeq !== loadReqSeqRef.current) {
          return;
        }
        dismiss(RESUME_LOAD_ERROR_TOAST_ID);
      } catch (err) {
        if (cancelled || isUnmountedRef.current || reqSeq !== loadReqSeqRef.current) {
          return;
        }
        const isNotFound =
          err?.status === 404 ||
          err?.code === "RESUME_NOT_FOUND" ||
          err?.code === "NOT_FOUND";
        toast({
          id: RESUME_LOAD_ERROR_TOAST_ID,
          variant: "destructive",
          title: isNotFound ? "Resume not found" : "Could not load resume",
          description: isNotFound
            ? "This resume may have been deleted or you don't have access."
            : "Unable to load this resume right now. Please refresh or try again.",
        });
      }
    })();

    return () => {
      cancelled = true;
      loadReqSeqRef.current += 1;
    };
  }, [mode, id, toast, dismiss]);

  // ── sync template/accent → resumeData ────────────────────────────────────
  useEffect(() => {
    if (mode === "edit" && !resumeData?.id) return;
    setResumeData((prev) =>
      prev.templateId === selectedId ? prev : { ...prev, templateId: selectedId }
    );
  }, [selectedId, mode, resumeData?.id]);
  useEffect(() => {
    if (mode === "edit" && !resumeData?.id) return;
    setResumeData((prev) =>
      prev.accentColor === accentColor ? prev : { ...prev, accentColor }
    );
  }, [accentColor, mode, resumeData?.id]);

  // ── restore from loaded resume ───────────────────────────────────────────
  useEffect(() => {
    if (!resumeData?.id) return;
    activeResumeIdRef.current = resumeData.id;
    if (resumeData.templateId) setSelectedId(resumeData.templateId);
    if (resumeData.accentColor !== undefined)
      setAccentColor(resumeData.accentColor || null);

    // Restore section titles
    if (resumeData.sectionTitles) {
      setStepTitles((prev) => {
        const next = { ...prev };
        STEP_DEFS.forEach((s) => {
          next[s.id] = resumeData.sectionTitles[s.id] || s.defaultTitle;
        });
        return next;
      });
    }

    // Restore middle order (safely normalized so invalid/incomplete DB rows never drop sections)
    if (resumeData.stepOrder && Array.isArray(resumeData.stepOrder)) {
      setMiddleOrder(resolveStepOrder(resumeData.stepOrder));
    }

    // Record loaded snapshot as baseline in edit mode so initial load doesn't trigger a redundant save
    if (mode === "edit" && isInitialMount.current) {
      lastSavedVersion.current = JSON.parse(JSON.stringify(resumeData));
      isInitialMount.current = false;
    }
  }, [resumeData?.id]);

  // ── focus title input ────────────────────────────────────────────────────
  useEffect(() => {
    if (editingTitle) {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }
  }, [editingTitle]);

  // ── preview panel scale ──────────────────────────────────────────────────
  useEffect(() => {
    const updateScale = () => {
      if (!previewPanelRef.current) return;
      const w = previewPanelRef.current.offsetWidth;
      const h = previewPanelRef.current.offsetHeight;
      if (activeView === "preview") {
        setPreviewScale(Math.max(Math.min(w / RESUME_WIDTH, h / RESUME_HEIGHT), 0.1));
      } else {
        setPreviewScale(Math.max(w / RESUME_WIDTH, 0.1));
      }
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    if (previewPanelRef.current) ro.observe(previewPanelRef.current);
    return () => ro.disconnect();
  }, [activeView]);

  // ── section title helpers ────────────────────────────────────────────────
  const commitSectionTitle = (stepId, newTitle) => {
    setStepTitles((prev) => ({ ...prev, [stepId]: newTitle }));
    setResumeData((prev) => ({
      ...prev,
      sectionTitles: { ...(prev.sectionTitles || {}), [stepId]: newTitle },
    }));
  };

  const resetSectionTitle = (stepId) => {
    const def = STEP_DEFS.find((s) => s.id === stepId)?.defaultTitle || "";
    setStepTitles((prev) => ({ ...prev, [stepId]: def }));
    setResumeData((prev) => {
      const updated = { ...(prev.sectionTitles || {}) };
      delete updated[stepId];
      return { ...prev, sectionTitles: updated };
    });
  };

  // ── middle-order drag handlers ────────────────────────────────────────────
  const getSectionDragProps = (index) => ({
    draggable: true,
    onDragStart: (e) => {
      sectionDragIndex.current = index;
      e.dataTransfer.effectAllowed = "move";
      e.currentTarget.closest("[data-section-card]").style.opacity = "0.4";
    },
    onDragEnd: (e) => {
      e.currentTarget.closest("[data-section-card]").style.opacity = "";
      sectionDragIndex.current = null;
      setSectionOverIndex(null);
      stopAutoScroll();
    },
  });

  const getSectionDropProps = (index) => ({
    onDragOver: (e) => {
      e.preventDefault();
      startAutoScroll(e);
      updatePointer(e);
      if (
        sectionDragIndex.current !== null &&
        sectionDragIndex.current !== index
      ) {
        setSectionOverIndex(index);
      }
    },
    onDragLeave: () => setSectionOverIndex(null),
    onDrop: (e) => {
      e.preventDefault();
      stopAutoScroll();
      const from = sectionDragIndex.current;
      const to = index;
      if (from === null || from === to) {
        setSectionOverIndex(null);
        return;
      }
      const next = [...middleOrder];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      setMiddleOrder(next);
      setResumeData((prev) => ({ ...prev, stepOrder: next }));
      sectionDragIndex.current = null;
      setSectionOverIndex(null);
    },
  });

  // ── save to DB ────────────────────────────────────────────────────────────
  const saveToDatabase = useCallback(async (currentData) => {
    if (!currentData) return;

    // Queue latest data instead of firing concurrent saves or dropping edits
    if (isSaving.current) {
      pendingSaveDataRef.current = currentData;
      return;
    }

    const existingId = activeResumeIdRef.current || currentData.id || id || null;

    // Never auto-save in edit mode if there's no id -- avoids re-creating a deleted resume
    if (!existingId && mode !== "create") return;

    const dataWithId = existingId && currentData.id !== existingId
      ? { ...currentData, id: existingId }
      : currentData;

    if (isEqual(toComparableResume(dataWithId), toComparableResume(lastSavedVersion.current))) {
      if (!isUnmountedRef.current) {
        setSaveStatus("Saved");
        dismiss(AUTOSAVE_ERROR_TOAST_ID);
      }
      return;
    }

    if (!isUnmountedRef.current) setSaveStatus("Saving...");
    isSaving.current = true;
    try {
      const effectiveMode = existingId ? "edit" : "create";
      const response = await saveResume(effectiveMode, existingId, dataWithId);
      const resolvedId = response ?? existingId;

      if (resolvedId != null) {
        activeResumeIdRef.current = resolvedId;
      }

      const savedSnapshot = resolvedId != null
        ? { ...dataWithId, id: resolvedId }
        : { ...dataWithId };

      lastSavedVersion.current = JSON.parse(JSON.stringify(savedSnapshot));

      if (!isUnmountedRef.current) {
        if (resolvedId != null && currentData.id !== resolvedId) {
          setResumeData((prev) =>
            prev.id === resolvedId ? prev : { ...prev, id: resolvedId }
          );
        }
        setSaveStatus("Saved");
        dismiss(AUTOSAVE_ERROR_TOAST_ID);

        // Update URL once after the first successful creation (/resume/new -> /resume/:id)
        if (!existingId && resolvedId != null && !id) {
          justCreatedIdRef.current = String(resolvedId);
          navigate(`/resume/${resolvedId}`, { replace: true });
        }
      }
    } catch (err) {
      console.error("Autosave error:", err);
      if (!isUnmountedRef.current) {
        setSaveStatus("Error");
        toast({
          id: AUTOSAVE_ERROR_TOAST_ID,
          variant: "destructive",
          title: "Could not save changes",
          description: "Your latest edits did not sync. Check your connection and try again.",
        });
      }
    } finally {
      isSaving.current = false;
      const queued = pendingSaveDataRef.current;
      pendingSaveDataRef.current = null;
      if (queued && !isUnmountedRef.current) {
        saveToDatabase(queued);
      }
    }
  }, [id, mode, navigate, saveResume, setResumeData, toast, dismiss]);

  const debouncedSave = useCallback(
    debounce((data) => {
      saveToDatabase(data);
    }, 1500),
    [saveToDatabase],
  );

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      debouncedSave.cancel();
    };
  }, [debouncedSave]);

  useEffect(() => {
    if (resumeData && Object.keys(resumeData).length > 0) {
      if (mode === "edit" && !resumeData.id) {
        // Wait for loadResumeById to populate edit-mode data before tracking dirty state
        return;
      }
      if (isInitialMount.current) {
        lastSavedVersion.current = JSON.parse(JSON.stringify(resumeData));
        isInitialMount.current = false;
        return;
      }
      if (!isEqual(toComparableResume(resumeData), toComparableResume(lastSavedVersion.current))) {
        setSaveStatus("Typing...");
        debouncedSave(resumeData);
      }
    }
  }, [resumeData, mode, debouncedSave]);

  // Warn before unloading ONLY when there are unsaved changes; do NOT fire async saves in beforeunload
  useEffect(() => {
    const handler = (e) => {
      const current = latestResumeDataRef.current;
      const hasUnsaved =
        isSaving.current ||
        (current &&
          lastSavedVersion.current &&
          !isEqual(toComparableResume(current), toComparableResume(lastSavedVersion.current)));
      if (hasUnsaved) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  // ── export (PDF / DOCX / TXT) handled by useExport hook ─────────────────

  // ── build ordered step list for all-at-once view ──────────────────────────
  const orderedSteps = [
    STEP_DEFS[0],
    ...middleOrder
      .map((id) => STEP_DEFS.find((s) => s.id === id))
      .filter(Boolean),
    STEP_DEFS[6],
  ];

  // ── wizard steps (create mode) ────────────────────────────────────────────
  const wizardSteps = STEP_DEFS;

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div>
      <GeneratingOverlay />

      <ScrollContext.Provider
        value={{ startAutoScroll, updatePointer, stopAutoScroll }}
      >
        <div className="h-screen w-full max-w-full flex flex-col bg-gradient-to-br from-orange-50 to-red-50 overflow-hidden">
          {/* ── HEADER ────────────────────────────────────────────────────── */}
          <header
            data-slot="resume-editor-header"
            className="sticky top-0 z-40 shrink-0 w-full max-w-full bg-card border-b border-border flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 lg:gap-4 px-3 sm:px-4 py-2 lg:py-0 lg:h-14"
          >
            {/* LEFT: resume title */}
            <div className="flex items-center gap-2 min-w-0 flex-1 lg:flex-none lg:w-[260px]">
              <div
                aria-hidden="true"
                className="w-7 h-7 rounded-lg bg-primary text-primary-foreground flex items-center justify-center flex-shrink-0"
              >
                <FileText size={14} aria-hidden="true" />
              </div>
              {editingTitle ? (
                <input
                  ref={titleInputRef}
                  aria-label="Resume title"
                  value={resumeData.title || ""}
                  onChange={(e) =>
                    setResumeData((prev) => ({
                      ...prev,
                      title: e.target.value,
                    }))
                  }
                  onBlur={() => setEditingTitle(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "Escape")
                      setEditingTitle(false);
                  }}
                  placeholder="Untitled Resume"
                  className="flex-1 min-w-0 text-base sm:text-lg font-semibold text-foreground outline-none border-b-2 border-primary/50 focus:border-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:rounded-xs selection:bg-primary-soft bg-transparent transition-all"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingTitle(true)}
                  aria-label={`Edit resume title: ${resumeData.title || "Untitled Resume"}`}
                  title="Edit resume title"
                  className="flex items-center gap-1.5 group flex-1 min-w-0 rounded-md px-1 -mx-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                >
                  <span className="text-base sm:text-lg font-semibold pb-0.5 text-foreground truncate">
                    {resumeData.title || "Untitled Resume"}
                  </span>
                  <Pencil
                    size={12}
                    aria-hidden="true"
                    className="text-muted-foreground group-hover:text-primary flex-shrink-0 transition-colors"
                  />
                </button>
              )}
              <span
                role="status"
                aria-live={saveStatus === "Typing..." ? "off" : "polite"}
                aria-atomic="true"
                data-save-status={saveStatus}
                className={`text-[11px] font-medium flex-shrink-0 whitespace-nowrap ${
                  saveStatus === "Error" ? "text-destructive" : "text-muted-foreground"
                }`}
              >
                {saveStatus === "Saving..."
                  ? "Saving…"
                  : saveStatus === "Saved"
                    ? "✓ Saved"
                    : saveStatus}
              </span>
            </div>

            {/* RIGHT: export dropdown + user (stays on Row 1 on mobile, Row 1 right on desktop) */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 justify-end lg:order-3 lg:w-[260px]">
              {/* Export dropdown (Radix DropdownMenu) */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="default"
                    data-slot="export-menu-trigger"
                    aria-label={exporting ? `Download resume (exporting ${exporting.toUpperCase()})` : "Download resume"}
                    className="flex items-center gap-1.5 px-2.5 sm:px-3.5 text-xs sm:text-sm"
                  >
                    {exporting ? (
                      <svg
                        aria-hidden="true"
                        className="animate-spin motion-reduce:animate-none"
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      >
                        <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                        <path d="M12 2a10 10 0 0 1 10 10" />
                      </svg>
                    ) : (
                      <Download size={14} aria-hidden="true" />
                    )}
                    <span>Download</span>
                    <ChevronDown
                      size={12}
                      aria-hidden="true"
                      className="transition-transform duration-150 [[data-state=open]>&]:rotate-180"
                    />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  {EXPORT_OPTIONS.map(({ format, label }) => (
                    <DropdownMenuItem
                      key={format}
                      disabled={Boolean(exporting)}
                      onSelect={() => handleExport(format)}
                      className="flex items-center justify-between gap-2.5 py-2.5"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <FileText className="size-4 text-primary shrink-0" aria-hidden="true" />
                        <span className="font-medium text-foreground truncate">{label}</span>
                      </span>
                      {exporting === format && (
                        <svg
                          aria-hidden="true"
                          className="animate-spin motion-reduce:animate-none flex-shrink-0 text-primary"
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                        >
                          <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                          <path d="M12 2a10 10 0 0 1 10 10" />
                        </svg>
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <AccountMenu showName signOutRedirect="/auth" />
            </div>

            {/* CENTER: view toggle (wraps to full-width Row 2 on mobile, centered on lg+) */}
            <div className="order-3 lg:order-2 w-full lg:w-auto lg:flex-1 flex justify-center">
              <div
                role="group"
                aria-label="Editor view"
                className="flex w-full sm:w-auto bg-primary-soft border border-border rounded-lg p-1 gap-1"
              >
                {[
                  { key: "edit", icon: Pencil, label: "Edit" },
                  { key: "customize", icon: Sliders, label: "Customize" },
                  { key: "preview", icon: Monitor, label: "Preview" },
                ].map(({ key, icon, label }) => {
                  const isSelected = activeView === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setActiveView(key)}
                      className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
                        isSelected
                          ? "bg-card text-primary-soft-foreground shadow-xs"
                          : "text-foreground-secondary hover:text-foreground"
                      }`}
                    >
                      {React.createElement(icon, { size: 13, "aria-hidden": "true" })}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </header>
          {/* ── END HEADER ─────────────────────────────────────────────── */}

          {/* ── BODY ──────────────────────────────────────────────────────── */}
          <div className="flex-1 min-h-0 w-full grid grid-cols-1 lg:grid-cols-4 overflow-hidden">
            {/* LEFT PANEL */}
            <div
              className={`lg:col-span-2 overflow-y-auto flex flex-col min-h-0 h-full ${activeView === "preview" ? "hidden" : ""}`}
            >
              {/* ── CUSTOMIZE ── */}
              {activeView === "customize" && (
                <div className="flex-1 flex flex-col min-h-0 mx-1 mt-1 border border-orange-200 shadow-lg rounded-xl overflow-hidden">
                  <CustomizePanel
                    selectedId={selectedId}
                    onSelectTemplate={setSelectedId}
                    accentColor={accentColor}
                    onAccentChange={setAccentColor}
                  />
                </div>
              )}

              {/* ── EDIT ── */}
              {activeView === "edit" && (
                <div
                  ref={editScrollRef}
                  className={
                    isAllAtOnce
                      ? "flex-1 overflow-y-auto px-1 pt-1 space-y-3"
                      : "flex-1 min-h-0 flex flex-col px-1 pt-1 overflow-hidden"
                  }
                  style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                >
                  {isAllAtOnce && (
                    <>
                      {/* Info banner */}
                      

                      {orderedSteps.map((stepDef, visualIndex) => {
                        // For draggable middle steps, find their index within middleOrder
                        const middleIdx = middleOrder.indexOf(stepDef.id);
                        const isDraggable = !stepDef.fixed;

                        return (
                          <div
                            key={stepDef.id}
                            data-section-card
                            {...(isDraggable
                              ? getSectionDropProps(middleIdx)
                              : {})}
                            className="transition-all duration-150"
                          >
                            <SectionCard
                              stepDef={stepDef}
                              title={stepTitles[stepDef.id]}
                              defaultTitle={stepDef.defaultTitle}
                              isOver={
                                isDraggable && sectionOverIndex === middleIdx
                              }
                              dragHandleProps={
                                isDraggable
                                  ? getSectionDragProps(middleIdx)
                                  : {}
                              }
                              onTitleCommit={(t) =>
                                commitSectionTitle(stepDef.id, t)
                              }
                              onTitleReset={() => resetSectionTitle(stepDef.id)}
                              collapsed={!!collapsed[stepDef.id]}
                              onToggleCollapse={() =>
                                setCollapsed((prev) => ({
                                  ...prev,
                                  [stepDef.id]: !prev[stepDef.id],
                                }))
                              }
                            />
                          </div>
                        );
                      })}
                    </>
                  )}

                  {!isAllAtOnce && (
                    <>
                      <Card className="relative flex-1 min-h-0 border-border rounded-xl flex flex-col overflow-hidden">
                        <CardHeader className="flex-shrink-0 pb-3">
                          <CardTitle className="flex items-center gap-2 text-sm">
                            {(() => {
                              const Icon = wizardSteps[currentStep].icon;
                              return (
                                <Icon className="w-4 h-4 text-primary flex-shrink-0" aria-hidden="true" />
                              );
                            })()}
                            <SectionTitleEditor
                              stepId={wizardSteps[currentStep].id}
                              title={stepTitles[wizardSteps[currentStep].id]}
                              defaultTitle={
                                wizardSteps[currentStep].defaultTitle
                              }
                              onCommit={(t) =>
                                commitSectionTitle(
                                  wizardSteps[currentStep].id,
                                  t,
                                )
                              }
                              onReset={() =>
                                resetSectionTitle(wizardSteps[currentStep].id)
                              }
                            />
                          </CardTitle>
                          {/* Step progress dots */}
                          <nav
                            aria-label="Resume creation steps"
                            className="flex items-center gap-1.5 mt-2 flex-wrap"
                          >
                            {wizardSteps.map((s, i) => {
                              const isCurrent = i === currentStep;
                              const stepLabel = stepTitles[s.id] || s.defaultTitle;
                              return (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => setCurrentStep(i)}
                                  aria-label={`Step ${i + 1} of ${wizardSteps.length}: ${stepLabel}`}
                                  aria-current={isCurrent ? "step" : undefined}
                                  title={stepLabel}
                                  className="group inline-flex items-center justify-center py-2 px-0.5 rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                                >
                                  <span
                                    aria-hidden="true"
                                    className={`block h-1.5 rounded-full transition-all duration-200 ${
                                      isCurrent
                                        ? "w-6 bg-primary"
                                        : i < currentStep
                                          ? "w-3.5 bg-primary/45 group-hover:bg-primary/70"
                                          : "w-3.5 bg-border group-hover:bg-muted-foreground/50"
                                    }`}
                                  />
                                </button>
                              );
                            })}
                          </nav>
                        </CardHeader>
                        <CardContent
                          className="flex-1 min-h-0 overflow-y-auto hide-scrollbar pb-4"
                          style={{
                            scrollbarWidth: "none",
                            msOverflowStyle: "none",
                          }}
                        >
                          <StepContent stepId={wizardSteps[currentStep].id} />
                        </CardContent>
                      </Card>

                      {/* Wizard nav */}
                      <div
                        data-slot="wizard-nav"
                        className="shrink-0 bg-card border-t border-border shadow-sm px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-2 rounded-t-lg mt-2"
                      >
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() =>
                            setCurrentStep((p) => Math.max(0, p - 1))
                          }
                          disabled={currentStep === 0}
                        >
                          Back
                        </Button>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-muted-foreground">
                            {currentStep + 1} / {wizardSteps.length}
                          </span>
                          {currentStep < wizardSteps.length - 1 ? (
                            <Button
                              type="button"
                              onClick={() =>
                                setCurrentStep((p) =>
                                  Math.min(wizardSteps.length - 1, p + 1),
                                )
                              }
                            >
                              Next
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              onClick={() => handleExport("pdf")}
                              disabled={!!exporting}
                            >
                              <Download className="w-4 h-4" aria-hidden="true" />{" "}
                              {exporting === "pdf" ? "Exporting…" : "Download PDF"}
                            </Button>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* RIGHT PANEL — Resume Preview */}
            {activeView === "preview" ? (
              <div
                ref={previewPanelRef}
                className="flex items-center justify-center h-full w-full bg-gray-100 overflow-hidden lg:col-span-4"
              >
                <div
                  id="resume-preview-id"
                  style={{
                    width: RESUME_WIDTH,
                    height: RESUME_HEIGHT,
                    transform: `scale(${previewScale})`,
                    transformOrigin: "center center",
                    flexShrink: 0,
                    boxShadow: "0 4px 32px rgba(0,0,0,0.13)",
                  }}
                >
                  <ResumePreview selectedId={selectedId} accentColor={accentColor} isExportTarget />
                </div>
              </div>
            ) : (
              <div
                ref={previewPanelRef}
                className="flex flex-col items-center h-full w-full bg-gray-100 overflow-x-hidden overflow-y-auto lg:col-span-2"
                style={{ scrollbarWidth: "thin" }}
              >
                <div
                  id="resume-preview-id"
                  style={{
                    width: RESUME_WIDTH,
                    height: RESUME_HEIGHT,
                    transform: `scale(${previewScale})`,
                    transformOrigin: "top center",
                    flexShrink: 0,
                    marginBottom: `${(RESUME_HEIGHT * previewScale) - RESUME_HEIGHT}px`,
                    boxShadow: "0 4px 32px rgba(0,0,0,0.13)",
                  }}
                >
                  <ResumePreview selectedId={selectedId} accentColor={accentColor} isExportTarget />
                </div>
              </div>
            )}
          </div>
        </div>
      </ScrollContext.Provider>
    </div>
  );
}
