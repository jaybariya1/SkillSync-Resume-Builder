import React, { useState, useEffect, useRef, useId } from "react";
import { Sparkles, RefreshCw, Wand2, ChevronRight, Check, Lightbulb, AlertCircle } from "lucide-react";
import { Button } from "../ui/button";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../ui/dialog";
import { sanitizeHtml } from "../../lib/sanitizeHtml";

const AI_AUTH_ERROR_CODES = new Set([
  "AUTH_REQUIRED",
  "AUTH_SESSION_ERROR",
  "AUTH_EXPIRED",
  "AUTH_INVALID_TOKEN",
  "AUTH_MISSING_HEADER",
  "AUTH_MALFORMED_HEADER",
  "AUTH_MISSING_TOKEN",
  "AUTH_VERIFICATION_FAILED",
]);

const AI_ERROR_MESSAGES = {
  AI_RATE_LIMIT_EXCEEDED: "Too many AI requests. Please wait a few minutes and try again.",
  RATE_LIMIT_EXCEEDED: "Too many AI requests. Please wait a few minutes and try again.",
  AI_UPSTREAM_RATE_LIMITED: "AI service is busy right now. Please try again shortly.",
  AI_TIMEOUT: "AI request timed out. Please try again.",
  NETWORK_ERROR: "Unable to reach the server. Please check your connection and try again.",
  VALIDATION_ERROR: "Please check your input details and try again.",
  INVALID_JSON: "Please check your input details and try again.",
  PAYLOAD_TOO_LARGE: "Your input is too large to process. Shorten your prompt and try again.",
  AI_UPSTREAM_ERROR: "AI service is temporarily unavailable. Please try again.",
  AI_UPSTREAM_REJECTED: "AI service is temporarily unavailable. Please try again.",
  AI_EMPTY_RESPONSE: "AI service is temporarily unavailable. Please try again.",
  AI_MALFORMED_RESPONSE: "AI service is temporarily unavailable. Please try again.",
};

function getSafeAiErrorMessage(err) {
  const code = typeof err?.code === "string" ? err.code : "";
  const status = typeof err?.status === "number" ? err.status : 0;

  if (status === 401 || AI_AUTH_ERROR_CODES.has(code)) {
    return "Your session has expired. Please sign in again.";
  }

  if (Object.prototype.hasOwnProperty.call(AI_ERROR_MESSAGES, code)) {
    return AI_ERROR_MESSAGES[code];
  }

  if (status === 429) {
    return "Too many AI requests. Please wait a few minutes and try again.";
  }
  if (status === 503) {
    return "AI service is busy right now. Please try again shortly.";
  }
  if (status === 504) {
    return "AI request timed out. Please try again.";
  }
  if (status === 413) {
    return "Your input is too large to process. Shorten your prompt and try again.";
  }

  return "Generation failed. Please try again.";
}

/**
 * AIAssistModal
 *
 * Props:
 *  - isOpen        boolean
 *  - onClose       () => void
 *  - hasContent    boolean  – whether the field already has content (shows Improve option)
 *  - contextLabel  string   – e.g. "Summary", "Experience", "Project"
 *  - contextHint   string   – subtitle shown in prompt modal e.g. "Software Engineer at Acme"
 *  - onGenerate    (prompt, mode) => Promise<string>   mode = "generate" | "improve"
 *  - onApply       (result) => void
 *  - disabled      boolean  – e.g. required field missing
 *  - disabledHint  string   – message shown when disabled
 */
export default function AIAssistModal({
  isOpen,
  onClose,
  hasContent,
  contextLabel = "content",
  contextHint = "",
  onGenerate,
  onApply,
  disabled = false,
  disabledHint = "",
}) {
  // "prompt" | "loading" | "result"
  const [phase, setPhase] = useState("prompt");
  const [mode, setMode] = useState("generate"); // "generate" | "improve"
  const [userPrompt, setUserPrompt] = useState("");
  const [result, setResult] = useState("");
  const [refinePrompt, setRefinePrompt] = useState("");
  const [error, setError] = useState("");

  const promptRef = useRef(null);
  const refineRef = useRef(null);
  const previouslyFocusedRef = useRef(null);
  const isGeneratingRef = useRef(false);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  const promptId = useId();
  const refineId = useId();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      isGeneratingRef.current = false;
      requestSeqRef.current += 1;
    };
  }, []);

  // Reset state whenever modal opens or closes
  useEffect(() => {
    if (isOpen) {
      setPhase("prompt");
      setMode("generate");
      setUserPrompt("");
      setResult("");
      setRefinePrompt("");
      setError("");
      isGeneratingRef.current = false;
    } else {
      isGeneratingRef.current = false;
      requestSeqRef.current += 1;
    }
  }, [isOpen]);

  // Move focus to refine input when result phase starts
  useEffect(() => {
    if (isOpen && phase === "result") {
      refineRef.current?.focus();
    }
  }, [isOpen, phase]);

  const isLoading = phase === "loading";

  const handleOpenChange = (nextOpen) => {
    if (!nextOpen) {
      // Do not allow unintended Escape or overlay clicks to corrupt an active generation
      if (isLoading || isGeneratingRef.current) return;
      onClose?.();
    }
  };

  const runGeneration = async (currentMode, extraPrompt) => {
    if (disabled || isGeneratingRef.current) return;

    isGeneratingRef.current = true;
    const seq = ++requestSeqRef.current;
    setError("");
    setPhase("loading");

    try {
      const combined = [userPrompt, extraPrompt].filter(Boolean).join(". ");
      const generated = await onGenerate(combined, currentMode);
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      setResult(typeof generated === "string" ? generated : "");
      setPhase("result");
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      setError(getSafeAiErrorMessage(err));
      setPhase("prompt");
    } finally {
      if (seq === requestSeqRef.current) {
        isGeneratingRef.current = false;
      }
    }
  };

  const handleGenerate = () => {
    setMode("generate");
    runGeneration("generate", "");
  };

  const handleImprove = () => {
    setMode("improve");
    runGeneration("improve", "");
  };

  const handleRegenerate = () => {
    runGeneration(mode, refinePrompt);
  };

  const handleApply = () => {
    if (isLoading || isGeneratingRef.current) return;
    onApply(result);
    onClose?.();
  };

  const handleOpenAutoFocus = (event) => {
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      previouslyFocusedRef.current = document.activeElement;
    }
    if (!disabled && promptRef.current) {
      event.preventDefault();
      promptRef.current.focus();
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

  return (
    <Dialog open={Boolean(isOpen)} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={!isLoading}
        closeOnEscape={!isLoading}
        closeOnOverlayClick={!isLoading}
        onOpenAutoFocus={handleOpenAutoFocus}
        onCloseAutoFocus={handleCloseAutoFocus}
        className="max-w-lg gap-5"
      >
        <DialogHeader className="border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary-soft text-primary-soft-foreground">
              <Sparkles className="size-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <DialogTitle>AI Assistant</DialogTitle>
              <DialogDescription className="truncate">
                {contextHint || `Generate or refine your ${contextLabel.toLowerCase()}.`}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* ── PHASE: LOADING ── */}
        {phase === "loading" && (
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            aria-busy="true"
            className="flex flex-col items-center gap-4 py-8 text-center"
          >
            <div className="flex size-14 items-center justify-center rounded-full border border-primary/20 bg-primary-soft">
              <RefreshCw
                className="size-6 text-primary animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            </div>
            <div>
              <p className="font-heading text-sm font-semibold text-foreground">
                {mode === "improve" ? "Improving your content…" : "Generating content…"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                This usually takes a few seconds
              </p>
            </div>
          </div>
        )}

        {/* ── PHASE: PROMPT ── */}
        {phase === "prompt" && (
          <div className="space-y-4">
            {disabled && disabledHint && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-xs text-warning-soft-foreground"
              >
                <Lightbulb className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{disabledHint}</span>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor={promptId} className="text-xs font-semibold uppercase tracking-wider text-foreground-secondary">
                Describe your thoughts{" "}
                <span className="font-normal normal-case tracking-normal text-muted-foreground">
                  (optional)
                </span>
              </Label>
              <Textarea
                id={promptId}
                ref={promptRef}
                value={userPrompt}
                onChange={(e) => setUserPrompt(e.target.value)}
                disabled={disabled}
                placeholder={`e.g. "Focus on leadership skills and highlight 3 years in fintech…"`}
                rows={3}
                className="min-h-[88px] resize-none"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-soft px-3 py-2 text-xs text-destructive-soft-foreground"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <DialogFooter className={hasContent ? "sm:flex-row" : ""}>
              {hasContent ? (
                <>
                  <Button
                    variant="outline"
                    onClick={handleImprove}
                    disabled={disabled}
                    className="sm:flex-1"
                  >
                    <Wand2 className="size-4" aria-hidden="true" />
                    Improve existing
                  </Button>
                  <Button
                    variant="ai"
                    onClick={handleGenerate}
                    disabled={disabled}
                    className="sm:flex-1"
                  >
                    <Sparkles className="size-4" aria-hidden="true" />
                    Generate new
                  </Button>
                </>
              ) : (
                <Button
                  variant="ai"
                  size="lg"
                  onClick={handleGenerate}
                  disabled={disabled}
                  className="w-full"
                >
                  <Sparkles className="size-4" aria-hidden="true" />
                  Generate with AI
                  <ChevronRight className="ml-auto size-4" aria-hidden="true" />
                </Button>
              )}
            </DialogFooter>
          </div>
        )}

        {/* ── PHASE: RESULT ── */}
        {phase === "result" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-foreground-secondary">
                Generated {contextLabel}
              </p>
              <div
                data-testid="ai-result-preview"
                className="max-h-56 overflow-y-auto rounded-lg border border-border bg-secondary/50 px-4 py-3 text-sm leading-relaxed text-foreground preview"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(result) }}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor={refineId} className="text-xs font-semibold uppercase tracking-wider text-foreground-secondary">
                Refine further{" "}
                <span className="font-normal normal-case tracking-normal text-muted-foreground">
                  (optional)
                </span>
              </Label>
              <Textarea
                id={refineId}
                ref={refineRef}
                value={refinePrompt}
                onChange={(e) => setRefinePrompt(e.target.value)}
                placeholder={`e.g. "Make it more concise" or "Add metrics and numbers…"`}
                rows={2}
                className="min-h-[68px] resize-none"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent?.isComposing) {
                    e.preventDefault();
                    handleRegenerate();
                  }
                }}
              />
            </div>

            <DialogFooter className="sm:flex-row">
              <Button
                variant="outline"
                onClick={handleRegenerate}
                className="sm:flex-1"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Regenerate
              </Button>
              <Button
                variant="ai"
                onClick={handleApply}
                className="sm:flex-1"
              >
                <Check className="size-4" aria-hidden="true" />
                Apply
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
