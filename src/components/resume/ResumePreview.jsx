import React, { useContext } from "react";
import { TEMPLATES } from './templates';
import { ResumeInfoContext } from "../../context/ResumeInfoContext";
import { normalizeResumeData, isStoragePhotoRef } from "../../lib/resumeSchema";

/**
 * ResumePreview
 *
 * Two modes:
 *  1. Editor mode (no `data` prop)  — reads from ResumeInfoContext, used inside the editor.
 *  2. Thumbnail mode (`data` prop)  — renders the supplied data directly, used in Dashboard cards.
 *
 * When `scale` is provided the whole template is CSS-scaled down so it fits
 * inside a smaller container while keeping the real A4 pixel dimensions intact
 * (794 × 1123 px).  The outer wrapper is sized to match the visible footprint.
 */
const ResumePreview = ({ selectedId, accentColor, data, scale, isExportTarget = false }) => {
  const ctx = useContext(ResumeInfoContext);

  // Resolve and normalize data: prop wins over context
  const resolvedData = normalizeResumeData(data ?? ctx?.resumeData ?? {});

  // Resolve template: prop wins; fall back to what's stored inside the data
  const resolvedTemplateId = selectedId || resolvedData.templateId || "modern";
  const templateMeta = TEMPLATES[resolvedTemplateId];

  // Resolve accent: only apply custom accent when template supports color
  const resolvedAccent = templateMeta?.supportsColor
    ? (accentColor || resolvedData.accentColor || resolvedData.accent || undefined)
    : undefined;

  const SelectedTemplate = templateMeta?.component;

  // Capture <img> load errors from any photo-supporting template in editor mode
  // and trigger a single controlled signed-URL refresh for Storage-backed photos.
  const handleErrorCapture = (e) => {
    if (data || !ctx?.refreshPhotoUrl) return;
    if (e.target?.tagName === "IMG" && isStoragePhotoRef(resolvedData.profilePhotoRef)) {
      ctx.refreshPhotoUrl(resolvedData.profilePhotoRef);
    }
  };

  const handleLoadCapture = (e) => {
    if (data || !ctx?.markPhotoLoaded) return;
    if (e.target?.tagName === "IMG" && isStoragePhotoRef(resolvedData.profilePhotoRef)) {
      ctx.markPhotoLoaded(resolvedData.profilePhotoRef);
    }
  };

  if (!SelectedTemplate) {
    return (
      <div className="flex items-center justify-center h-full text-gray-400 text-xs">
        Template not found
      </div>
    );
  }

  // A4 dimensions that every template is built against
  const A4_W = 794;
  const A4_H = 1123;

  if (scale != null) {
    // Scaled thumbnail: wrap in a fixed-size box and CSS-transform the template
    const visibleW = Math.round(A4_W * scale);
    const visibleH = Math.round(A4_H * scale);

    return (
      <div
        style={{
          width: visibleW,
          height: visibleH,
          overflow: "hidden",
          position: "relative",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: A4_W,
            height: A4_H,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            pointerEvents: "none",
          }}
        >
          <SelectedTemplate
            data={resolvedData}
            accentColor={resolvedAccent}
            previewId={isExportTarget ? "resume-preview" : undefined}
          />
        </div>
      </div>
    );
  }

  // Normal (full-size) mode — used inside the editor
  return (
    <div onLoadCapture={handleLoadCapture} onErrorCapture={handleErrorCapture}>
      <SelectedTemplate
        data={resolvedData}
        accentColor={resolvedAccent}
        previewId={isExportTarget ? "resume-preview" : undefined}
      />
    </div>
  );
};

export default ResumePreview;
