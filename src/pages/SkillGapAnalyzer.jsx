import React, { useState, useRef, useEffect, useCallback, useId } from "react";
import { useNavigate } from "react-router-dom";
import { motion as Motion } from "motion/react";
import {
  Upload,
  FileText,
  Target,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ArrowLeft,
  RefreshCw,
  Plus,
} from "lucide-react";
import {
  parseResumeWithAI,
  analyzeSkillGap,
  saveSkillGapAnalysis,
} from "../services/skillGapAnalyzer";
import { listResumes, getResumeById } from "../services/resumeApi";
import ResultsView from "../components/skill-gap/ResultsView";
import AppHeader from "../components/navigation/AppHeader.jsx";
import { Button } from "../components/ui/button";
import { Badge } from "../components/ui/badge";
import { Card, CardContent } from "../components/ui/card";
import { Label } from "../components/ui/label";
import { Textarea } from "../components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../components/ui/tabs";
import { Skeleton } from "../components/ui/skeleton";
import { EmptyState } from "../components/ui/empty-state";

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
const MIN_JD_LENGTH = 50;

function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function validatePdfFile(file) {
  if (!file) {
    return "Please select a PDF file to upload.";
  }

  const mime = typeof file.type === "string" ? file.type.trim().toLowerCase() : "";
  const name = typeof file.name === "string" ? file.name.trim().toLowerCase() : "";

  const isPdfMime = mime === "application/pdf";
  const hasPdfExtension = name.endsWith(".pdf");

  // Prefer MIME verification whenever MIME metadata is provided; fall back to
  // extension only when the browser/OS omits file.type.
  const isValidType = mime ? isPdfMime : hasPdfExtension;
  if (!isValidType) {
    return "Only PDF files (.pdf) are supported. Please select a valid PDF document.";
  }

  if (typeof file.size === "number" && file.size > MAX_PDF_BYTES) {
    return "PDF file exceeds the 10 MB maximum size limit. Please choose a smaller file.";
  }

  return "";
}

function formatFileSize(bytes) {
  if (typeof bytes !== "number" || Number.isNaN(bytes) || bytes < 0) {
    return "0 KB";
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatUpdatedDate(value) {
  if (!value) return "";
  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) return "";
  return parsedDate.toLocaleDateString();
}

function MotionStepWrapper({ reducedMotion, className, children, ...props }) {
  if (reducedMotion) {
    return (
      <div data-reduced-motion="true" className={className} {...props}>
        {children}
      </div>
    );
  }
  return (
    <Motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className={className}
      {...props}
    >
      {children}
    </Motion.div>
  );
}

// ─── Step 1: Resume Source ─────────────────────────────────────────────────────

function ResumeSourceStep({ onNext, disabled, reducedMotion }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState("upload"); // "upload" | "saved"
  const [savedResumes, setSavedResumes] = useState([]);
  const [loadingResumes, setLoadingResumes] = useState(false);
  const [resumesError, setResumesError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [selectedSaved, setSelectedSaved] = useState(null);

  const fileRef = useRef(null);
  const isMountedRef = useRef(true);
  const savedRequestIdRef = useRef(0);
  const savedFetchLockRef = useRef(null);

  const fileInputId = useId();
  const fileHintId = useId();
  const fileErrorId = useId();

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      savedRequestIdRef.current += 1;
      savedFetchLockRef.current = null;
    };
  }, []);

  const fetchSavedResumes = useCallback(async ({ force = false } = {}) => {
    if (!force && savedFetchLockRef.current !== null) {
      return;
    }
    const requestId = ++savedRequestIdRef.current;
    savedFetchLockRef.current = requestId;
    setLoadingResumes(true);
    setResumesError("");
    try {
      const res = await listResumes({
        view: "summary",
        limit: 50,
        offset: 0,
      });
      if (!isMountedRef.current || requestId !== savedRequestIdRef.current) {
        return;
      }
      const items =
        res && typeof res === "object" && Array.isArray(res.items)
          ? res.items
          : Array.isArray(res)
            ? res
            : [];
      setSavedResumes(items);
      setSelectedSaved((prev) =>
        prev && items.some((item) => item.id === prev.id) ? prev : null
      );
    } catch (err) {
      if (!isMountedRef.current || requestId !== savedRequestIdRef.current) {
        return;
      }
      setSavedResumes([]);
      setSelectedSaved(null);
      setResumesError(
        err?.message || "Failed to load your saved resumes. Please try again."
      );
    } finally {
      if (savedFetchLockRef.current === requestId) {
        savedFetchLockRef.current = null;
      }
      if (isMountedRef.current && requestId === savedRequestIdRef.current) {
        setLoadingResumes(false);
      }
    }
  }, []);

  useEffect(() => {
    if (tab === "saved") {
      fetchSavedResumes({ force: true });
    } else {
      // Cancel any in-flight saved-resume response from updating state after switching tabs
      savedRequestIdRef.current += 1;
      savedFetchLockRef.current = null;
    }
  }, [tab, fetchSavedResumes]);

  const handleTabChange = (nextTab) => {
    setTab(nextTab);
    if (nextTab === "saved") {
      setFileError("");
      setLoadingResumes(true);
      setResumesError("");
    } else {
      savedRequestIdRef.current += 1;
      savedFetchLockRef.current = null;
      setLoadingResumes(false);
    }
  };

  const handleFile = (file) => {
    const validationError = validatePdfFile(file);
    if (validationError) {
      setFileError(validationError);
      return;
    }
    setFileError("");
    setSelectedFile(file);
  };

  const handleFileInputChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFile(file);
    }
    // Reset so selecting the exact same file again still triggers onChange
    e.target.value = "";
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (disabled) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleFile(file);
    }
  };

  const openFilePicker = () => {
    if (disabled) return;
    fileRef.current?.click();
  };

  const handleDropzoneKeyDown = (e) => {
    if (disabled) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileRef.current?.click();
    }
  };

  const handleNext = () => {
    if (disabled) return;
    if (tab === "upload" && selectedFile) {
      onNext({ type: "pdf", file: selectedFile });
    } else if (tab === "saved" && selectedSaved) {
      onNext({ type: "saved", resume: selectedSaved });
    }
  };

  const canContinue =
    !disabled &&
    (tab === "upload"
      ? Boolean(selectedFile)
      : !loadingResumes && !resumesError && Boolean(selectedSaved));

  const dropzoneDescribedBy = fileError ? `${fileHintId} ${fileErrorId}` : fileHintId;

  return (
    <MotionStepWrapper
      reducedMotion={reducedMotion}
      data-slot="analyzer-step-1"
      className="mx-auto w-full max-w-2xl"
    >
      <div className="mb-8 text-center">
        <Badge variant="accent" className="mb-4 rounded-full px-3.5 py-1 text-xs font-medium">
          <Sparkles className="size-3.5" aria-hidden="true" />
          Step 1 of 2
        </Badge>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Choose Your Resume
        </h1>
        <p className="mt-2 font-sans text-sm text-muted-foreground sm:text-base">
          Upload a PDF or use a resume you&apos;ve already built here
        </p>
      </div>

      <Tabs value={tab} onValueChange={handleTabChange} className="w-full gap-5">
        <TabsList
          aria-label="Resume source"
          className="grid h-auto w-full grid-cols-2 gap-1 p-1"
        >
          <TabsTrigger
            value="upload"
            className="min-h-10 px-3 py-2 motion-reduce:transition-none"
          >
            <Upload className="size-4" aria-hidden="true" />
            <span>Upload PDF</span>
          </TabsTrigger>
          <TabsTrigger
            value="saved"
            className="min-h-10 px-3 py-2 motion-reduce:transition-none"
          >
            <FileText className="size-4" aria-hidden="true" />
            <span>My Resumes</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="upload" className="space-y-3">
          <Label htmlFor={fileInputId} className="sr-only">
            Upload resume PDF
          </Label>
          <input
            ref={fileRef}
            id={fileInputId}
            type="file"
            accept="application/pdf,.pdf"
            tabIndex={-1}
            className="sr-only"
            disabled={disabled}
            onChange={handleFileInputChange}
          />

          <div
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-disabled={disabled || undefined}
            aria-label={
              selectedFile
                ? `Selected PDF ${selectedFile.name}. Press Enter or Space to choose a different file.`
                : "Drop your PDF here or press Enter or Space to browse files."
            }
            aria-describedby={dropzoneDescribedBy}
            data-slot="pdf-dropzone"
            onClick={openFilePicker}
            onKeyDown={handleDropzoneKeyDown}
            onDrop={handleDrop}
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            className={`cursor-pointer rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors outline-none motion-reduce:transition-none sm:p-12 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
              disabled
                ? "pointer-events-none opacity-60 border-border bg-muted/50"
                : fileError
                  ? "border-destructive/50 bg-destructive-soft/40 hover:border-destructive"
                  : dragOver
                    ? "border-primary bg-primary-soft/70"
                    : selectedFile
                      ? "border-success/50 bg-success-soft/50"
                      : "border-border bg-card hover:border-primary/50 hover:bg-primary-soft/35"
            }`}
          >
            {selectedFile ? (
              <>
                <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl border border-success/25 bg-success-soft text-success-soft-foreground">
                  <CheckCircle2 className="size-7" aria-hidden="true" />
                </div>
                <p className="break-words font-heading text-base font-semibold text-foreground">
                  {selectedFile.name}
                </p>
                <p
                  id={fileHintId}
                  className="mt-1 font-sans text-sm text-muted-foreground"
                >
                  <span className="font-mono tabular-nums">
                    {formatFileSize(selectedFile.size)}
                  </span>{" "}
                  · Click or press Enter to change
                </p>
              </>
            ) : (
              <>
                <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl border border-primary/20 bg-primary-soft text-primary-soft-foreground">
                  <Upload className="size-7" aria-hidden="true" />
                </div>
                <p className="font-heading text-base font-semibold text-foreground">
                  Drop your PDF here
                </p>
                <p className="mt-1 font-sans text-sm text-foreground-secondary">
                  or click / press Enter to browse files
                </p>
                <p
                  id={fileHintId}
                  className="mt-3 font-sans text-xs text-muted-foreground"
                >
                  PDF files only · Max 10 MB
                </p>
              </>
            )}
          </div>

          {fileError && (
            <div
              id={fileErrorId}
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-destructive-soft-foreground"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p className="font-sans text-sm leading-snug">{fileError}</p>
            </div>
          )}
        </TabsContent>

        <TabsContent value="saved">
          {loadingResumes ? (
            <div
              role="status"
              aria-live="polite"
              aria-busy="true"
              className="space-y-3"
            >
              <p className="text-center font-sans text-sm text-muted-foreground">
                Loading your resumes...
              </p>
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="flex items-center gap-3 rounded-xl border border-border bg-card p-4"
                >
                  <Skeleton className="size-10 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-44" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                </div>
              ))}
            </div>
          ) : resumesError ? (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive-soft/70 p-6 text-center"
            >
              <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl border border-destructive/25 bg-card text-destructive">
                <AlertCircle className="size-5" aria-hidden="true" />
              </div>
              <p className="font-heading text-base font-semibold text-foreground">
                Couldn&apos;t load your resumes
              </p>
              <p className="mt-1 font-sans text-sm text-destructive-soft-foreground">
                {resumesError}
              </p>
              <div className="mt-4">
                <Button
                  variant="outline"
                  size="default"
                  onClick={() => fetchSavedResumes()}
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  Retry
                </Button>
              </div>
            </div>
          ) : savedResumes.length === 0 ? (
            <EmptyState
              icon={<FileText className="size-6" aria-hidden="true" />}
              title="No resumes found"
              description="Build your resume first to use it here"
              action={
                <Button size="lg" onClick={() => navigate("/resume/new")}>
                  <Plus className="size-4" aria-hidden="true" />
                  Build My Resume
                </Button>
              }
            />
          ) : (
            <div
              role="group"
              aria-label="Saved resumes"
              className="max-h-72 space-y-2.5 overflow-y-auto pr-1"
            >
              {savedResumes.map((r) => {
                const isSelected = selectedSaved?.id === r.id;
                const updatedLabel = formatUpdatedDate(r.updated_at);
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={disabled}
                    onClick={() => setSelectedSaved(r)}
                    className={`w-full cursor-pointer rounded-xl border p-4 text-left transition-colors outline-none motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-60 ${
                      isSelected
                        ? "border-primary bg-primary-soft/60 shadow-xs"
                        : "border-border bg-card hover:border-primary/40 hover:bg-secondary/50"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary-soft text-primary-soft-foreground">
                        <FileText className="size-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-heading text-sm font-semibold text-foreground">
                          {r.title || "Untitled Resume"}
                        </p>
                        {(r.full_name || r.role) && (
                          <p className="mt-0.5 truncate font-sans text-xs text-foreground-secondary">
                            {r.full_name || ""}
                            {r.role ? (r.full_name ? ` · ${r.role}` : r.role) : ""}
                          </p>
                        )}
                        {updatedLabel && (
                          <p className="mt-0.5 font-sans text-xs text-muted-foreground">
                            Updated {updatedLabel}
                          </p>
                        )}
                      </div>
                      {isSelected && (
                        <CheckCircle2
                          className="ml-auto size-5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Button
        size="xl"
        disabled={!canContinue}
        onClick={handleNext}
        className="mt-6 w-full"
      >
        Continue
        <ChevronRight className="size-5" aria-hidden="true" />
      </Button>
    </MotionStepWrapper>
  );
}

// ─── Step 2: Job Description ───────────────────────────────────────────────────

function JobDescriptionStep({ onBack, onAnalyze, loading, reducedMotion }) {
  const [jd, setJd] = useState("");
  const jdInputId = useId();
  const jdHintId = useId();
  const jdCountId = useId();

  const charCount = jd.length;
  const remainingChars = Math.max(0, MIN_JD_LENGTH - charCount);
  const isTooShort = charCount > 0 && charCount < MIN_JD_LENGTH;
  const isReady = charCount >= MIN_JD_LENGTH;

  return (
    <MotionStepWrapper
      reducedMotion={reducedMotion}
      data-slot="analyzer-step-2"
      className="mx-auto w-full max-w-2xl"
    >
      <div className="mb-8 text-center">
        <Badge variant="accent" className="mb-4 rounded-full px-3.5 py-1 text-xs font-medium">
          <Target className="size-3.5" aria-hidden="true" />
          Step 2 of 2
        </Badge>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Paste the Job Description
        </h1>
        <p className="mt-2 font-sans text-sm text-muted-foreground sm:text-base">
          We&apos;ll extract required skills and compare them with your resume
        </p>
      </div>

      <Card className="py-0">
        <CardContent className="space-y-3 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor={jdInputId}>Job description</Label>
            <span
              id={jdCountId}
              data-slot="jd-char-count"
              className={`font-mono text-xs tabular-nums ${
                isReady
                  ? "font-medium text-success-soft-foreground"
                  : isTooShort
                    ? "font-medium text-destructive-soft-foreground"
                    : "text-foreground-secondary"
              }`}
            >
              {charCount} / {MIN_JD_LENGTH} min chars
            </span>
          </div>

          <Textarea
            id={jdInputId}
            value={jd}
            disabled={loading}
            onChange={(e) => setJd(e.target.value)}
            aria-invalid={isTooShort ? true : undefined}
            aria-describedby={`${jdHintId} ${jdCountId}`}
            placeholder={
              "Paste the full job description here...\n\nInclude job title, requirements, responsibilities, and any technical skills mentioned."
            }
            className="min-h-60 w-full resize-y sm:min-h-72"
          />

          <p
            id={jdHintId}
            aria-live="polite"
            className={`font-sans text-xs leading-relaxed ${
              isTooShort
                ? "text-destructive-soft-foreground"
                : isReady
                  ? "text-success-soft-foreground"
                  : "text-muted-foreground"
            }`}
          >
            {isTooShort
              ? `Enter at least ${MIN_JD_LENGTH} characters (${remainingChars} more needed) to analyze.`
              : isReady
                ? "Minimum length met. Ready to analyze."
                : `Enter at least ${MIN_JD_LENGTH} characters for an accurate skill gap analysis.`}
          </p>
        </CardContent>
      </Card>

      {loading && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-primary/20 bg-primary-soft/60 px-4 py-3 text-sm font-medium text-primary-soft-foreground"
        >
          <Sparkles className="size-4 shrink-0" aria-hidden="true" />
          <span>Analyzing your resume against the job description...</span>
        </div>
      )}

      <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row">
        <Button
          variant="outline"
          size="lg"
          disabled={loading}
          onClick={onBack}
          className="w-full sm:w-auto"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back
        </Button>
        <Button
          size="lg"
          loading={loading}
          disabled={!isReady || loading}
          onClick={() => onAnalyze(jd)}
          className="w-full flex-1"
        >
          {loading ? (
            "Analyzing..."
          ) : (
            <>
              <Sparkles className="size-4" aria-hidden="true" />
              Analyze Skill Gap
            </>
          )}
        </Button>
      </div>
    </MotionStepWrapper>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function SkillGapAnalyzer() {
  const [step, setStep] = useState(1); // 1=resume, 2=jd, 3=results
  const [resumeSource, setResumeSource] = useState(null);
  const [parsedResume, setParsedResume] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [savedToHistory, setSavedToHistory] = useState(false);
  const [saveError, setSaveError] = useState("");

  const isMountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const parseInFlightRef = useRef(null);
  const analyzeInFlightRef = useRef(null);

  const reducedMotion = prefersReducedMotion();

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestSeqRef.current += 1;
      parseInFlightRef.current = null;
      analyzeInFlightRef.current = null;
    };
  }, []);

  const handleResumeNext = async (source) => {
    if (parseInFlightRef.current !== null) return;
    const reqId = ++requestSeqRef.current;
    parseInFlightRef.current = reqId;

    setResumeSource(source);
    setLoading(true);
    setError("");
    try {
      let parsed;
      if (source.type === "pdf") {
        parsed = await parseResumeWithAI(source.file);
      } else {
        // Picker loads lightweight summary items (`view=summary`); fetch complete resume before analysis
        const fullResume = await getResumeById(source.resume.id);
        if (!fullResume) {
          throw new Error("Could not load the selected resume. Please try again.");
        }
        const c = fullResume.content || {};
        parsed = {
          name:
            fullResume.full_name ||
            `${c.firstName || ""} ${c.lastName || ""}`.trim(),
          role: fullResume.role || c.role || "",
          skills: (c.skills || [])
            .map((s) => (typeof s === "string" ? s : s.name))
            .filter(Boolean),
          experience_years: (c.experience || []).length,
          experience: (c.experience || []).map((e) => ({
            title: e.title,
            company: e.company,
            duration: "",
          })),
          education: (c.education || []).map((e) => ({
            degree: e.degree,
            institution: e.school,
          })),
          summary: c.summary ? c.summary.replace(/<[^>]*>/g, "") : "",
        };
      }
      if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
      setParsedResume(parsed);
      setStep(2);
    } catch (e) {
      if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
      setError(e?.message || "Failed to parse resume. Please try again.");
    } finally {
      if (parseInFlightRef.current === reqId) {
        parseInFlightRef.current = null;
      }
      if (isMountedRef.current && reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const handleAnalyze = async (jd) => {
    if (analyzeInFlightRef.current !== null) return;
    const reqId = ++requestSeqRef.current;
    analyzeInFlightRef.current = reqId;

    setLoading(true);
    setError("");
    setSaveError("");
    setSavedToHistory(false);
    try {
      const res = await analyzeSkillGap(parsedResume, jd);
      if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
      setResult(res);
      setStep(3);
      // Persist to Supabase after showing results
      try {
        await saveSkillGapAnalysis({
          resumeData: parsedResume,
          jobDescription: jd,
          result: res,
        });
        if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
        setSavedToHistory(true);
      } catch (saveErr) {
        console.error("[SkillGap] Save failed:", saveErr);
        if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
        setSaveError("Analysis complete, but couldn't save to history.");
      }
    } catch (e) {
      if (!isMountedRef.current || reqId !== requestSeqRef.current) return;
      setError(e?.message || "Analysis failed. Please try again.");
    } finally {
      if (analyzeInFlightRef.current === reqId) {
        analyzeInFlightRef.current = null;
      }
      if (isMountedRef.current && reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const handleReset = () => {
    requestSeqRef.current += 1;
    parseInFlightRef.current = null;
    analyzeInFlightRef.current = null;
    setStep(1);
    setResumeSource(null);
    setParsedResume(null);
    setResult(null);
    setLoading(false);
    setError("");
    setSavedToHistory(false);
    setSaveError("");
  };

  const handleBackToStep1 = () => {
    if (analyzeInFlightRef.current !== null) return;
    setError("");
    setStep(1);
  };

  const stepLoadingTitle =
    resumeSource?.type === "saved"
      ? "Loading your selected resume..."
      : "Parsing your resume with AI...";
  const stepLoadingDetail =
    resumeSource?.type === "saved"
      ? "Preparing your skills, experience & education"
      : "Extracting skills, experience & education";

  return (
    <div className="min-h-screen bg-background">
      <AppHeader
        subHeader={
          <div className="flex min-w-0 items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <Target className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate font-heading text-sm font-semibold text-foreground">
                Skill Gap Analyzer
              </span>
            </div>
            {/* Progress Steps */}
            <div
              className="flex shrink-0 items-center gap-1.5 text-xs"
              aria-label={`Step ${step} of 3`}
            >
              {[1, 2, 3].map((s) => (
                <React.Fragment key={s}>
                  <div
                    aria-current={step === s ? "step" : undefined}
                    className={`flex size-6 items-center justify-center rounded-full font-mono text-xs font-bold tabular-nums transition-colors motion-reduce:transition-none ${
                      step > s
                        ? "bg-success text-success-foreground"
                        : step === s
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {step > s ? "✓" : s}
                  </div>
                  {s < 3 && (
                    <div
                      aria-hidden="true"
                      className={`h-0.5 w-4 sm:w-8 ${
                        step > s ? "bg-success" : "bg-border"
                      }`}
                    />
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        }
      />

      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-10">
        {error && (
          <div
            role="alert"
            className="mx-auto mb-6 flex max-w-2xl items-start gap-3 rounded-xl border border-destructive/30 bg-destructive-soft p-4 text-destructive-soft-foreground"
          >
            <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <p className="font-sans text-sm leading-relaxed">{error}</p>
          </div>
        )}
        {savedToHistory && (
          <div
            role="status"
            aria-live="polite"
            className="mx-auto mb-4 flex max-w-2xl items-center gap-2.5 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-success-soft-foreground"
          >
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            <p className="font-sans text-sm">Analysis saved to your history.</p>
          </div>
        )}
        {saveError && (
          <div
            role="alert"
            className="mx-auto mb-4 flex max-w-2xl items-center gap-2.5 rounded-xl border border-warning/35 bg-warning-soft px-4 py-3 text-warning-soft-foreground"
          >
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <p className="font-sans text-sm">{saveError}</p>
          </div>
        )}

        {step === 1 && !loading && (
          <ResumeSourceStep
            onNext={handleResumeNext}
            disabled={loading}
            reducedMotion={reducedMotion}
          />
        )}
        {step === 1 && loading && (
          <Card
            role="status"
            aria-live="polite"
            aria-busy="true"
            className="mx-auto max-w-2xl py-0"
          >
            <CardContent className="px-6 py-16 text-center">
              <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-2xl border border-primary/20 bg-primary-soft text-primary animate-pulse motion-reduce:animate-none">
                <Sparkles className="size-8" aria-hidden="true" />
              </div>
              <p className="font-heading text-base font-semibold text-foreground">
                {stepLoadingTitle}
              </p>
              <p className="mt-1 font-sans text-sm text-muted-foreground">
                {stepLoadingDetail}
              </p>
            </CardContent>
          </Card>
        )}
        {step === 2 && (
          <JobDescriptionStep
            onBack={handleBackToStep1}
            onAnalyze={handleAnalyze}
            loading={loading}
            reducedMotion={reducedMotion}
          />
        )}
        {step === 3 && result && (
          <ResultsView result={result} showHeader onReset={handleReset} />
        )}
      </main>
    </div>
  );
}
