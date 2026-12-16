import React, { useRef, useState, useContext, useEffect, useId } from "react";
import {
  FileText,
  Upload,
  Linkedin,
  ArrowRight,
  Sparkles,
  ArrowLeft,
  CheckCircle,
  AlertCircle,
  Loader2,
  Info,
} from "lucide-react";
import { ResumeInfoContext } from "../../context/ResumeInfoContext";
import { apiPost } from "../../services/apiClient";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Badge } from "../ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../ui/dialog";

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

// ─── Option definitions ───────────────────────────────────────────────────────
const OPTIONS = [
  {
    id: "scratch",
    icon: FileText,
    title: "Start from scratch",
    description: "Build your resume step-by-step with AI assistance.",
    badge: "Most popular",
    badgeVariant: "accent",
    iconBg: "bg-primary-soft text-primary-soft-foreground border-primary/20",
  },
  {
    id: "upload",
    icon: Upload,
    title: "Upload existing resume",
    description: "Import a PDF and let AI parse and fill your resume.",
    badge: "Quick start",
    badgeVariant: "info",
    iconBg: "bg-info-soft text-info-soft-foreground border-info/20",
  },
  {
    id: "linkedin",
    icon: Linkedin,
    title: "Import from LinkedIn",
    description: "Paste your LinkedIn URL and auto-fill your profile.",
    badge: "Fastest",
    badgeVariant: "secondary",
    iconBg: "bg-secondary text-foreground border-border",
  },
];

// ─── Helpers: Express API resume & LinkedIn parsers ──────────────────────────
async function parseResumePdf(file) {
  const formData = new FormData();
  formData.append("file", file, file.name || "resume.pdf");
  formData.append("format", "editor");
  return await apiPost("/api/ai/parse-resume", formData);
}

async function parseLinkedinProfile(linkedinUrl) {
  return await apiPost("/api/ai/parse-linkedin", { linkedinUrl });
}

// ─── Skill level string → index number ───────────────────────────────────────
const LEVEL_MAP = { beginner: 0, intermediate: 1, advanced: 2, expert: 3 };
function levelToIndex(level) {
  if (typeof level === "number") return Math.min(3, Math.max(0, level));
  return LEVEL_MAP[(level || "").toLowerCase()] ?? 1;
}

// ─── Normalize AI response to exact shape the editor expects ─────────────────
function normalizeResumeData(raw) {
  const experience = (raw.experience || []).map((exp) => ({
    id: Date.now().toString() + Math.random(),
    title: exp.title || exp.jobTitle || "",
    company: exp.company || exp.organization || "",
    location: exp.location || "",
    startDate: exp.startDate || "",
    endDate: exp.endDate || "",
    current: exp.current ?? exp.currentlyWorking ?? false,
    description: exp.description || exp.responsibilities || "",
  }));

  const education = (raw.education || []).map((edu) => ({
    id: Date.now().toString() + Math.random(),
    degree: edu.degree || edu.qualification || "",
    school: edu.school || edu.institution || edu.university || "",
    location: edu.location || "",
    graduationDate: edu.graduationDate || edu.endDate || edu.startDate || "",
    gpa: edu.gpa || "",
    description: edu.description || "",
  }));

  const skills = (raw.skills || [])
    .map((s) => ({
      id: Date.now().toString() + Math.random(),
      name: typeof s === "string" ? s : s.name || "",
      level: levelToIndex(typeof s === "string" ? 1 : s.level),
    }))
    .filter((s) => s.name.trim() !== "");

  const project = (raw.project || raw.projects || []).map((p) => ({
    id: Date.now().toString() + Math.random(),
    title: p.title || p.name || "",
    url: p.url || p.link || p.github || "",
    tech: p.tech || p.technologies || p.techStack || "",
    organization: p.organization || "",
    location: p.location || "",
    startDate: p.startDate || "",
    endDate: p.endDate || "",
    current: p.current ?? false,
    description: p.description || "",
  }));

  return {
    firstName: raw.firstName || "",
    lastName: raw.lastName || "",
    email: raw.email || "",
    phone: raw.phone || "",
    city: raw.city || (raw.location || "").split(",")[0]?.trim() || "",
    country: raw.country || (raw.location || "").split(",")[1]?.trim() || "",
    role: raw.role || raw.jobTitle || raw.headline || "",
    summary: raw.summary || raw.about || "",
    linkedin: raw.linkedin || "",
    github: raw.github || "",
    portfolio: raw.portfolio || raw.website || "",
    experience,
    education,
    skills,
    project,
  };
}

// ─── Main Modal ───────────────────────────────────────────────────────────────
export default function ResumeStartModal({ isOpen = true, onSelect, onClose }) {
  const { setResumeData } = useContext(ResumeInfoContext);
  const fileInputRef = useRef(null);
  const previouslyFocusedRef = useRef(null);
  const isBusyRef = useRef(false);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const linkedinInputId = useId();

  // view: "options" | "upload" | "linkedin"
  const [view, setView] = useState("options");
  const [status, setStatus] = useState("idle"); // idle | loading | success | error
  const [errorMsg, setErrorMsg] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [parsedData, setParsedData] = useState(null);
  const [fileName, setFileName] = useState("");

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      isBusyRef.current = false;
      requestSeqRef.current += 1;
    };
  }, []);

  const isLoading = status === "loading";

  const reset = () => {
    if (isBusyRef.current) return;
    setStatus("idle");
    setErrorMsg("");
    setParsedData(null);
    setFileName("");
    setLinkedinUrl("");
  };

  const goBack = () => {
    if (isLoading || isBusyRef.current) return;
    reset();
    setView("options");
  };

  const handleOpenChange = (nextOpen) => {
    if (!nextOpen) {
      if (isLoading || isBusyRef.current) return;
      onClose?.();
    }
  };

  const handleOpenAutoFocus = () => {
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      previouslyFocusedRef.current = document.activeElement;
    }
  };

  const handleCloseAutoFocus = (event) => {
    const target = previouslyFocusedRef.current;
    if (target && target.isConnected && typeof target.focus === "function") {
      event.preventDefault();
      target.focus({ preventScroll: true });
      previouslyFocusedRef.current = null;
    }
  };

  // ── Scratch ──────────────────────────────────────────────────────────────
  const handleScratch = () => {
    if (isLoading || isBusyRef.current) return;
    onSelect("scratch");
  };

  // ── Upload PDF ───────────────────────────────────────────────────────────
  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    // Reset input immediately so the same file can be re-selected if needed
    e.target.value = "";
    if (!file || isBusyRef.current) return;

    if (file.type !== "application/pdf") {
      setErrorMsg("Only PDF files are supported.");
      setStatus("error");
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setErrorMsg("PDF file exceeds the 10 MB size limit.");
      setStatus("error");
      return;
    }

    isBusyRef.current = true;
    const seq = ++requestSeqRef.current;
    setFileName(file.name);
    setStatus("loading");
    setErrorMsg("");

    try {
      const parsed = await parseResumePdf(file);
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      setParsedData(parsed);
      setStatus("success");
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      setErrorMsg(err?.message || "Failed to parse resume. Please try again.");
      setStatus("error");
    } finally {
      if (seq === requestSeqRef.current) {
        isBusyRef.current = false;
      }
    }
  };

  const applyUploadedResume = () => {
    if (!parsedData || isBusyRef.current) return;
    const normalized = normalizeResumeData(parsedData);
    setResumeData({
      id: null,
      title: "",
      website: "",
      hideSkillLevel: false,
      certifications: [],
      languages: [],
      volunteer: [],
      awards: [],
      ...normalized,
    });
    onSelect("prefilled");
  };

  // ── LinkedIn ─────────────────────────────────────────────────────────────
  const handleLinkedinSubmit = async () => {
    if (isBusyRef.current) return;

    const url = linkedinUrl.trim();
    if (!url) {
      setErrorMsg("Please enter your LinkedIn URL.");
      setStatus("error");
      return;
    }
    if (!url.includes("linkedin.com")) {
      setErrorMsg("Please enter a valid LinkedIn profile URL.");
      setStatus("error");
      return;
    }

    isBusyRef.current = true;
    const seq = ++requestSeqRef.current;
    setStatus("loading");
    setErrorMsg("");

    try {
      const parsed = await parseLinkedinProfile(url);
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      setParsedData(parsed);
      setStatus("success");
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      setErrorMsg(err?.message || "Failed to import LinkedIn profile. Please try again.");
      setStatus("error");
    } finally {
      if (seq === requestSeqRef.current) {
        isBusyRef.current = false;
      }
    }
  };

  const applyLinkedinData = () => {
    if (!parsedData || isBusyRef.current) return;
    const normalized = normalizeResumeData(parsedData);
    setResumeData({
      id: null,
      title: "",
      website: "",
      hideSkillLevel: false,
      certifications: [],
      languages: [],
      volunteer: [],
      awards: [],
      ...normalized,
    });
    onSelect("prefilled");
  };

  const headerMeta =
    view === "upload"
      ? {
          title: "Upload Resume",
          subtitle: "We'll parse your PDF and auto-fill the form",
        }
      : view === "linkedin"
        ? {
            title: "Import from LinkedIn",
            subtitle: "Paste your public LinkedIn profile URL",
          }
        : {
            title: "Create a new resume",
            subtitle: "Choose how you'd like to get started",
          };

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <>
      {/* Hidden file input kept in container tree so programmatic clicks and existing queries stay compatible */}
      {isOpen && view === "upload" && (
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf"
          tabIndex={-1}
          aria-hidden="true"
          disabled={isLoading}
          className="hidden"
          onChange={handleFileChange}
        />
      )}

      <Dialog open={Boolean(isOpen)} onOpenChange={handleOpenChange}>
        <DialogContent
          showCloseButton={!isLoading}
          closeOnEscape={!isLoading}
          closeOnOverlayClick={!isLoading}
          onOpenAutoFocus={handleOpenAutoFocus}
          onCloseAutoFocus={handleCloseAutoFocus}
          className="max-w-[520px] gap-5"
        >
          <DialogHeader className="border-b border-border pb-4">
            <div className="flex items-center gap-3">
              {view === "options" ? (
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary-soft text-primary-soft-foreground">
                  <Sparkles className="size-5" aria-hidden="true" />
                </div>
              ) : (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={goBack}
                  disabled={isLoading}
                  aria-label="Back to start options"
                  className="shrink-0"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                </Button>
              )}
              <div className="min-w-0">
                <DialogTitle>{headerMeta.title}</DialogTitle>
                <DialogDescription>{headerMeta.subtitle}</DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* ── VIEW: OPTIONS ───────────────────────────────────────────── */}
          {view === "options" && (
            <div className="flex flex-col gap-3">
              {OPTIONS.map((option) => {
                const { id, title, description, badge, badgeVariant, iconBg } = option;
                const OptionIcon = option.icon;
                return (
                <button
                  key={id}
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    if (id === "scratch") handleScratch();
                    else setView(id);
                  }}
                  className="group flex w-full items-center gap-4 rounded-xl border border-border bg-card p-4 text-left shadow-xs transition-all duration-150 motion-reduce:transition-none cursor-pointer hover:border-primary/40 hover:bg-primary-soft/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:opacity-50"
                >
                  <div
                    className={`flex size-11 shrink-0 items-center justify-center rounded-xl border ${iconBg}`}
                  >
                    <OptionIcon className="size-5" aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span className="font-heading text-sm font-semibold text-foreground">
                        {title}
                      </span>
                      <Badge variant={badgeVariant}>{badge}</Badge>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
                  </div>
                  <ArrowRight
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden="true"
                  />
                </button>
                );
              })}
            </div>
          )}

          {/* ── VIEW: UPLOAD ────────────────────────────────────────────── */}
          {view === "upload" && (
            <>
              {status === "idle" && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading}
                  className="flex w-full flex-col items-center gap-3 rounded-xl border-2 border-dashed border-border bg-secondary/40 p-8 text-center transition-colors duration-150 motion-reduce:transition-none cursor-pointer hover:border-primary/50 hover:bg-primary-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:opacity-50"
                >
                  <div className="flex size-14 items-center justify-center rounded-xl border border-primary/20 bg-primary-soft text-primary-soft-foreground">
                    <Upload className="size-6" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-heading text-sm font-semibold text-foreground">
                      Click to upload your PDF
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      PDF files only · Max 10MB
                    </p>
                  </div>
                </button>
              )}

              {status === "loading" && (
                <LoadingState
                  fileName={fileName}
                  message="Reading your resume with AI…"
                />
              )}

              {status === "error" && (
                <ErrorState
                  message={errorMsg}
                  onRetry={() => {
                    reset();
                    fileInputRef.current?.click();
                  }}
                  retryLabel="Try another file"
                />
              )}

              {status === "success" && parsedData && (
                <SuccessState
                  title="Resume parsed successfully!"
                  subtitle={`We extracted your info from "${fileName}"`}
                  preview={parsedData}
                  onConfirm={applyUploadedResume}
                  confirmLabel="Fill my resume with this data"
                  onRetry={() => {
                    reset();
                    fileInputRef.current?.click();
                  }}
                  retryLabel="Upload a different file"
                />
              )}
            </>
          )}

          {/* ── VIEW: LINKEDIN ───────────────────────────────────────────── */}
          {view === "linkedin" && (
            <>
              {status === "idle" && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor={linkedinInputId}>LinkedIn profile URL</Label>
                    <div className="relative">
                      <div className="pointer-events-none absolute top-1/2 left-3 flex size-5 -translate-y-1/2 items-center justify-center rounded bg-info text-info-foreground">
                        <Linkedin className="size-3" aria-hidden="true" />
                      </div>
                      <Input
                        id={linkedinInputId}
                        type="url"
                        value={linkedinUrl}
                        onChange={(e) => {
                          setLinkedinUrl(e.target.value);
                          setErrorMsg("");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleLinkedinSubmit();
                          }
                        }}
                        disabled={isLoading}
                        placeholder="https://linkedin.com/in/your-name"
                        className="pl-10"
                      />
                    </div>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive-soft px-3 py-2 text-xs text-destructive-soft-foreground"
                    >
                      <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <div className="flex items-start gap-2.5 rounded-lg border border-info/25 bg-info-soft p-3 text-xs text-info-soft-foreground">
                    <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">How to find your LinkedIn URL</p>
                      <p className="mt-0.5 leading-relaxed">
                        Go to your LinkedIn profile → click &quot;More&quot; → &quot;Copy profile URL&quot;. Make sure your profile is set to public.
                      </p>
                    </div>
                  </div>

                  <DialogFooter>
                    <Button
                      variant="default"
                      size="lg"
                      onClick={handleLinkedinSubmit}
                      disabled={isLoading}
                      className="w-full"
                    >
                      <Linkedin className="size-4" aria-hidden="true" />
                      Import my LinkedIn profile
                    </Button>
                  </DialogFooter>
                </div>
              )}

              {status === "loading" && (
                <LoadingState message="Fetching and parsing your LinkedIn profile…" />
              )}

              {status === "error" && (
                <ErrorState
                  message={errorMsg}
                  onRetry={() => reset()}
                  retryLabel="Try again"
                  secondaryAction={() => {
                    reset();
                    setView("upload");
                  }}
                  secondaryLabel="Upload PDF instead"
                />
              )}

              {status === "success" && parsedData && (
                <SuccessState
                  title="LinkedIn profile imported!"
                  subtitle="We extracted your work history and details"
                  preview={parsedData}
                  onConfirm={applyLinkedinData}
                  confirmLabel="Fill my resume with this data"
                  onRetry={() => reset()}
                  retryLabel="Try a different URL"
                />
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

// ─── Sub-components ────────────────────────────────────────────────────────────

function LoadingState({ fileName, message }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center gap-4 py-8 text-center"
    >
      <div className="flex size-14 items-center justify-center rounded-full border border-primary/20 bg-primary-soft">
        <Loader2
          className="size-6 text-primary animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      </div>
      <div>
        <p className="font-heading text-sm font-semibold text-foreground">{message}</p>
        {fileName && <p className="mt-1 text-xs text-muted-foreground">{fileName}</p>}
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary animate-pulse motion-reduce:animate-none"
          style={{ width: "60%" }}
        />
      </div>
    </div>
  );
}

function ErrorState({ message, onRetry, retryLabel, secondaryAction, secondaryLabel }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 py-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-xl border border-destructive/25 bg-destructive-soft text-destructive-soft-foreground">
        <AlertCircle className="size-6" aria-hidden="true" />
      </div>
      <div>
        <p className="font-heading text-sm font-semibold text-foreground">Something went wrong</p>
        <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">{message}</p>
      </div>
      <DialogFooter className="w-full justify-center sm:justify-center">
        <Button variant="outline" onClick={onRetry}>
          {retryLabel}
        </Button>
        {secondaryAction && secondaryLabel && (
          <Button variant="default" onClick={secondaryAction}>
            {secondaryLabel}
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}

function SuccessState({ title, subtitle, preview, onConfirm, confirmLabel, onRetry, retryLabel }) {
  const name = [preview.firstName, preview.lastName].filter(Boolean).join(" ");
  const expCount = (preview.experience || []).length;
  const eduCount = (preview.education || []).length;
  const skillCount = (preview.skills || []).length;

  return (
    <div className="flex flex-col gap-4">
      <div
        role="status"
        className="flex items-start gap-3 rounded-lg border border-success/25 bg-success-soft p-3.5 text-success-soft-foreground"
      >
        <CheckCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-heading text-sm font-semibold">{title}</p>
          <p className="mt-0.5 text-xs">{subtitle}</p>
        </div>
      </div>

      <div className="space-y-2.5 rounded-lg border border-border bg-secondary/40 p-4">
        {name && (
          <div className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Name
            </span>
            <span className="text-sm font-semibold text-foreground">{name}</span>
          </div>
        )}
        {preview.email && (
          <div className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Email
            </span>
            <span className="truncate text-sm text-foreground-secondary">{preview.email}</span>
          </div>
        )}
        {preview.role && (
          <div className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Role
            </span>
            <span className="text-sm text-foreground-secondary">{preview.role}</span>
          </div>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          {expCount > 0 && (
            <Badge variant="accent">
              {expCount} experience{expCount !== 1 ? "s" : ""}
            </Badge>
          )}
          {eduCount > 0 && (
            <Badge variant="info">
              {eduCount} education{eduCount !== 1 ? "s" : ""}
            </Badge>
          )}
          {skillCount > 0 && (
            <Badge variant="success">
              {skillCount} skill{skillCount !== 1 ? "s" : ""}
            </Badge>
          )}
        </div>
      </div>

      <DialogFooter className="flex-col gap-2 sm:flex-col">
        <Button variant="default" size="lg" onClick={onConfirm} className="w-full">
          {confirmLabel}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
        <Button variant="outline" onClick={onRetry} className="w-full">
          {retryLabel}
        </Button>
      </DialogFooter>
    </div>
  );
}
