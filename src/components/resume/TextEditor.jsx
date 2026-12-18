import React, { useEffect, useId, useRef, useState } from "react";
import { Bold, Italic, Underline, List, Link, Undo, Redo } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sanitizeHtml } from "@/lib/sanitizeHtml";

const ALLOWED_LINK_PROTOCOLS = new Set(["https:", "http:", "mailto:"]);
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/; // eslint-disable-line no-control-regex
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function safeQueryCommandState(command) {
  try {
    return typeof document.queryCommandState === "function"
      ? Boolean(document.queryCommandState(command))
      : false;
  } catch {
    return false;
  }
}

function safeExecCommand(command, valueArg = null) {
  try {
    if (typeof document.execCommand === "function") {
      return Boolean(document.execCommand(command, false, valueArg));
    }
  } catch {
    // Ignore unsupported execCommand environments
  }
  return false;
}

function isHtmlEmpty(html) {
  if (!html || typeof html !== "string") return true;
  const stripped = html
    .replace(/<br\s*\/?>/gi, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/<[^>]+>/g, "")
    .trim();
  return stripped.length === 0;
}

function validateLinkUrl(rawValue) {
  if (typeof rawValue !== "string") {
    return { valid: false, error: "Please enter a valid link starting with https://, http://, or mailto:." };
  }

  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { valid: false, error: "Please enter a link destination." };
  }

  if (CONTROL_CHAR_REGEX.test(trimmed) || /\s/.test(trimmed)) {
    return { valid: false, error: "Link URL cannot contain spaces or control characters." };
  }

  if (trimmed.startsWith("//")) {
    return { valid: false, error: "Please include an explicit protocol (https://, http://, or mailto:)." };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "Enter a valid URL starting with https://, http://, or mailto:." };
  }

  const protocol = parsed.protocol.toLowerCase();
  if (!ALLOWED_LINK_PROTOCOLS.has(protocol)) {
    return { valid: false, error: "Unsupported or unsafe link protocol. Use https://, http://, or mailto:." };
  }

  if (protocol === "https:" || protocol === "http:") {
    if (!/^https?:\/\//i.test(trimmed) || !parsed.hostname) {
      return { valid: false, error: "Enter a valid web address starting with https:// or http://." };
    }
    return { valid: true, url: trimmed };
  }

  // mailto:
  const emailPart = trimmed.slice("mailto:".length).split("?")[0].trim();
  if (!EMAIL_REGEX.test(emailPart)) {
    return { valid: false, error: "Enter a valid email link, e.g. mailto:name@example.com." };
  }

  return { valid: true, url: trimmed };
}

function cloneValidRange(editor, range) {
  if (!editor || !range) return null;
  if (
    !editor.contains(range.commonAncestorContainer) ||
    !editor.contains(range.startContainer) ||
    !editor.contains(range.endContainer)
  ) {
    return null;
  }
  return range.cloneRange();
}

function captureSelectionRange(editor) {
  if (typeof window === "undefined" || !editor) return null;
  const selection = window.getSelection?.();
  if (!selection || selection.rangeCount === 0) return null;
  return cloneValidRange(editor, selection.getRangeAt(0));
}

function applySelectionRange(editor, range) {
  if (typeof window === "undefined") return null;
  const validRange = cloneValidRange(editor, range);
  if (!validRange) return null;
  const selection = window.getSelection?.();
  if (!selection) return validRange;
  selection.removeAllRanges();
  selection.addRange(validRange);
  return validRange;
}

function hardenEditorLinks(container) {
  if (!container) return;
  const anchors = container.querySelectorAll("a[href]");
  for (const anchor of anchors) {
    const href = anchor.getAttribute("href") || "";
    if (/^https?:/i.test(href)) {
      anchor.setAttribute("target", "_blank");
      anchor.setAttribute("rel", "noopener noreferrer");
    }
  }
}

function RichTextEditor({
  value,
  onChange,
  id,
  ariaLabel,
  ariaLabelledBy,
  placeholder = "Write your description here...",
}) {
  const editorRef = useRef(null);
  const linkBtnRef = useRef(null);
  const linkInputRef = useRef(null);
  const savedRangeRef = useRef(null);
  const lastSelectionRangeRef = useRef(null);
  const isInitialized = useRef(false);
  const lastEmittedHtmlRef = useRef(sanitizeHtml(value || ""));

  const generatedId = useId();
  const editorId = id || `${generatedId}-editor`;
  const linkPanelId = `${generatedId}-link-panel`;
  const linkInputId = `${generatedId}-link-url`;
  const linkErrorId = `${generatedId}-link-error`;

  const [active, setActive] = useState({
    bold: false,
    italic: false,
    underline: false,
    ul: false,
  });
  const [isFocused, setIsFocused] = useState(false);
  const [isEmpty, setIsEmpty] = useState(() => isHtmlEmpty(value || ""));
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState("");

  const syncEmptyState = () => {
    setIsEmpty(isHtmlEmpty(editorRef.current?.innerHTML || ""));
  };

  const updateActiveFormats = () => {
    setActive({
      bold: safeQueryCommandState("bold"),
      italic: safeQueryCommandState("italic"),
      underline: safeQueryCommandState("underline"),
      ul: safeQueryCommandState("insertUnorderedList"),
    });
  };

  const emitChangeIfNeeded = () => {
    if (!editorRef.current) return;
    const nextHtml = editorRef.current.innerHTML;
    setIsEmpty(isHtmlEmpty(nextHtml));
    if (nextHtml === lastEmittedHtmlRef.current) return;
    lastEmittedHtmlRef.current = nextHtml;
    if (typeof onChange === "function") {
      onChange(nextHtml);
    }
  };

  const syncSelectionRange = () => {
    const current = captureSelectionRange(editorRef.current);
    if (current) {
      lastSelectionRangeRef.current = current;
    }
  };

  const restoreSelectionRange = () => {
    return applySelectionRange(editorRef.current, savedRangeRef.current);
  };

  const preserveEditorSelectionOnMouseDown = (event) => {
    // Prevent mouse click on toolbar buttons from blurring contentEditable
    // and collapsing the active text selection before onClick runs.
    event.preventDefault();
  };

  const formatText = (command) => {
    const editor = editorRef.current;
    if (!editor) return;
    const liveRange = captureSelectionRange(editor);
    const fallbackRange = liveRange ? null : cloneValidRange(editor, lastSelectionRangeRef.current);
    if (document.activeElement !== editor) {
      editor.focus();
    }
    if (fallbackRange) {
      applySelectionRange(editor, fallbackRange);
    }
    safeExecCommand(command, null);
    syncSelectionRange();
    emitChangeIfNeeded();
    updateActiveFormats();
  };

  const handleToggleLinkPanel = () => {
    if (linkOpen) {
      setLinkOpen(false);
      setLinkUrl("");
      setLinkError("");
      savedRangeRef.current = null;
      return;
    }
    const editor = editorRef.current;
    savedRangeRef.current =
      captureSelectionRange(editor) || cloneValidRange(editor, lastSelectionRangeRef.current);
    setLinkUrl("");
    setLinkError("");
    setLinkOpen(true);
  };

  const handleCancelLink = () => {
    setLinkOpen(false);
    setLinkUrl("");
    setLinkError("");
    savedRangeRef.current = null;
    linkBtnRef.current?.focus();
  };

  const handleInsertLink = () => {
    const validation = validateLinkUrl(linkUrl);
    if (!validation.valid) {
      setLinkError(validation.error);
      linkInputRef.current?.focus();
      return;
    }

    const editor = editorRef.current;
    if (!editor) return;

    editor.focus();
    const restoredRange = restoreSelectionRange();
    const htmlBefore = editor.innerHTML;

    if (restoredRange && !restoredRange.collapsed) {
      safeExecCommand("createLink", validation.url);
    }

    if (editor.innerHTML === htmlBefore) {
      const anchor = document.createElement("a");
      anchor.setAttribute("href", validation.url);
      if (/^https?:/i.test(validation.url)) {
        anchor.setAttribute("target", "_blank");
        anchor.setAttribute("rel", "noopener noreferrer");
      }

      if (restoredRange && !restoredRange.collapsed) {
        const extracted = restoredRange.extractContents();
        anchor.appendChild(extracted);
        restoredRange.insertNode(anchor);
      } else if (restoredRange && editor.contains(restoredRange.commonAncestorContainer)) {
        anchor.textContent = validation.url;
        restoredRange.insertNode(anchor);
      } else {
        anchor.textContent = validation.url;
        editor.appendChild(anchor);
      }
    }

    hardenEditorLinks(editor);
    emitChangeIfNeeded();
    updateActiveFormats();

    setLinkOpen(false);
    setLinkUrl("");
    setLinkError("");
    savedRangeRef.current = null;
    lastSelectionRangeRef.current = null;
    editor.focus();
  };

  const handleInput = () => {
    syncSelectionRange();
    emitChangeIfNeeded();
    updateActiveFormats();
  };

  useEffect(() => {
    if (linkOpen) {
      linkInputRef.current?.focus();
    }
  }, [linkOpen]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return undefined;

    const handleSelectionActivity = () => {
      const current = captureSelectionRange(editor);
      if (current) {
        lastSelectionRangeRef.current = current;
      }
      setActive({
        bold: safeQueryCommandState("bold"),
        italic: safeQueryCommandState("italic"),
        underline: safeQueryCommandState("underline"),
        ul: safeQueryCommandState("insertUnorderedList"),
      });
    };

    editor.addEventListener("keyup", handleSelectionActivity);
    editor.addEventListener("mouseup", handleSelectionActivity);

    return () => {
      editor.removeEventListener("keyup", handleSelectionActivity);
      editor.removeEventListener("mouseup", handleSelectionActivity);
    };
  }, []);

  useEffect(() => {
    if (!editorRef.current) return;

    // Load content only when value comes from outside
    const safeValue = sanitizeHtml(value || "");
    if (!isInitialized.current || editorRef.current.innerHTML !== safeValue) {
      editorRef.current.innerHTML = safeValue;
      isInitialized.current = true;
      lastSelectionRangeRef.current = null;
    }
    lastEmittedHtmlRef.current = editorRef.current.innerHTML;
    syncEmptyState();
  }, [value]);

  const fallbackAriaLabel = !ariaLabelledBy ? ariaLabel || "Rich text editor" : undefined;

  return (
    <div className="editor-container">
      <div
        role="toolbar"
        aria-label="Text formatting"
        className="flex flex-wrap items-center gap-0.5 p-1.5 bg-primary-soft/60 border border-input border-b-0 rounded-t-[var(--radius)]"
      >
        <Button
          type="button"
          variant={active.bold ? "warm" : "ghost"}
          size="icon-sm"
          onMouseDown={preserveEditorSelectionOnMouseDown}
          onClick={() => formatText("bold")}
          aria-label="Bold"
          aria-pressed={Boolean(active.bold)}
          title="Bold (Ctrl+B)"
        >
          <Bold size={14} aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant={active.italic ? "warm" : "ghost"}
          size="icon-sm"
          onMouseDown={preserveEditorSelectionOnMouseDown}
          onClick={() => formatText("italic")}
          aria-label="Italic"
          aria-pressed={Boolean(active.italic)}
          title="Italic (Ctrl+I)"
        >
          <Italic size={14} aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant={active.underline ? "warm" : "ghost"}
          size="icon-sm"
          onMouseDown={preserveEditorSelectionOnMouseDown}
          onClick={() => formatText("underline")}
          aria-label="Underline"
          aria-pressed={Boolean(active.underline)}
          title="Underline (Ctrl+U)"
        >
          <Underline size={14} aria-hidden="true" />
        </Button>
        <div role="separator" aria-orientation="vertical" className="w-px bg-border mx-0.5 self-stretch" />
        <Button
          type="button"
          variant={active.ul ? "warm" : "ghost"}
          size="icon-sm"
          onMouseDown={preserveEditorSelectionOnMouseDown}
          onClick={() => formatText("insertUnorderedList")}
          aria-label="Bullet list"
          aria-pressed={Boolean(active.ul)}
          title="Bullet List"
        >
          <List size={14} aria-hidden="true" />
        </Button>
        <Button
          ref={linkBtnRef}
          type="button"
          variant={linkOpen ? "warm" : "ghost"}
          size="icon-sm"
          onMouseDown={preserveEditorSelectionOnMouseDown}
          onClick={handleToggleLinkPanel}
          aria-label="Insert link"
          aria-expanded={linkOpen}
          aria-controls={linkPanelId}
          title="Insert Link"
        >
          <Link size={14} aria-hidden="true" />
        </Button>
        <div role="separator" aria-orientation="vertical" className="w-px bg-border mx-0.5 self-stretch" />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onMouseDown={preserveEditorSelectionOnMouseDown}
          onClick={() => formatText("undo")}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
        >
          <Undo size={14} aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onMouseDown={preserveEditorSelectionOnMouseDown}
          onClick={() => formatText("redo")}
          aria-label="Redo"
          title="Redo (Ctrl+Y)"
        >
          <Redo size={14} aria-hidden="true" />
        </Button>
      </div>

      {linkOpen && (
        <div
          id={linkPanelId}
          className="px-3 py-2.5 bg-card border-x border-t border-input space-y-2"
        >
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="flex-1 space-y-1">
              <Label htmlFor={linkInputId} className="text-xs font-medium text-foreground">
                Link URL
              </Label>
              <Input
                ref={linkInputRef}
                id={linkInputId}
                type="url"
                value={linkUrl}
                onChange={(e) => {
                  setLinkUrl(e.target.value);
                  if (linkError) setLinkError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleInsertLink();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    handleCancelLink();
                  }
                }}
                placeholder="https://example.com or mailto:you@example.com"
                aria-invalid={linkError ? "true" : undefined}
                aria-describedby={linkError ? linkErrorId : undefined}
                className="h-8 text-xs"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <Button type="button" size="xs" onClick={handleInsertLink}>
                Insert
              </Button>
              <Button type="button" variant="ghost" size="xs" onClick={handleCancelLink}>
                Cancel
              </Button>
            </div>
          </div>
          {linkError && (
            <p
              id={linkErrorId}
              role="alert"
              className="text-xs text-destructive-soft-foreground bg-destructive-soft border border-destructive/25 rounded-md px-2.5 py-1"
            >
              {linkError}
            </p>
          )}
        </div>
      )}

      <div className="relative">
        {isEmpty && placeholder && (
          <span
            aria-hidden="true"
            className="pointer-events-none select-none absolute top-3 left-3 right-3 text-sm text-muted-foreground"
          >
            {placeholder}
          </span>
        )}
        <div
          id={editorId}
          ref={editorRef}
          role="textbox"
          aria-multiline="true"
          aria-labelledby={ariaLabelledBy || undefined}
          aria-label={fallbackAriaLabel}
          aria-placeholder={placeholder || undefined}
          contentEditable
          className={`editor border text-justify bg-card text-foreground text-sm border-input rounded-b-[var(--radius)] p-3 min-h-[100px] outline-none transition-[border-color,box-shadow] focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/30 ${
            isFocused ? "border-primary ring-2 ring-ring/30" : ""
          }`}
          onFocus={() => {
            setIsFocused(true);
            syncSelectionRange();
            updateActiveFormats();
          }}
          onBlur={() => {
            syncSelectionRange();
            setIsFocused(false);
          }}
          onInput={handleInput}
          suppressContentEditableWarning
        ></div>
      </div>
    </div>
  );
}

export default RichTextEditor;
