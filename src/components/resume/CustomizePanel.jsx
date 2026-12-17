import React, { useState, useContext, useId } from "react";
import { Check, Lock } from "lucide-react";
import Template1 from "./templates/Template1/Template1";
import Template2 from "./templates/Template2/Template2";
import Template3 from "./templates/Template3/Template3";
import Template4 from "./templates/Template4/Template4";
import Template5 from "./templates/Template5/Template5";
import Template6 from "./templates/Template6/Template6";
import Template7 from "./templates/Template7/Template7";
import Template8 from "./templates/Template8/Template8";
import Template9 from "./templates/Template9/Template9";
import { ResumeInfoContext } from "../../context/ResumeInfoContext";
import { PAGE_MARGIN_MAP } from "../../lib/resumeSchema";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../ui/tabs";
import { Label } from "../ui/label";

// ─── Sample data ──────────────────────────────────────────────────────────────
const SAMPLE = {
  firstName: "Sebastian", lastName: "Bennett",
  email: "hello@reallygreatsite.com", phone: "+123-456-7890",
  city: "Any City", country: "", location: "123 Anywhere St., Any City",
  role: "Professional Accountant",
  summary: "Results-driven accountant with 5+ years of experience in financial reporting, auditing, and compliance. Proven track record of delivering accurate financial statements.",
  linkedin: "", github: "", portfolio: "", website: "",
  experience: [
    { id: "e1", title: "Senior Accountant", company: "Salford & Co.", location: "New York, NY", startDate: "2033", endDate: "2035", current: false, description: "<ul><li>Led month-end close process, reducing cycle time by 20%</li><li>Managed 40+ client accounts with 100% on-time reporting</li></ul>" },
    { id: "e2", title: "Financial Accountant", company: "Salford & Co.", location: "New York, NY", startDate: "2030", endDate: "2033", current: false, description: "<ul><li>Prepared financial statements for quarterly audits</li><li>Streamlined reconciliation, saving 8 hours per month</li></ul>" },
  ],
  education: [
    { id: "ed1", degree: "M.Com Accounting", school: "Borcelle University", location: "", graduationDate: "2030", gpa: "", description: "" },
    { id: "ed2", degree: "B.Com Finance", school: "Borcelle University", location: "", graduationDate: "2026", gpa: "", description: "" },
  ],
  skills: [
    { id: "s1", name: "Financial Accounting", level: 3 }, { id: "s2", name: "Auditing", level: 3 },
    { id: "s3", name: "Financial Reporting", level: 2 }, { id: "s4", name: "Tax Compliance", level: 2 },
    { id: "s5", name: "Microsoft Excel", level: 3 }, { id: "s6", name: "QuickBooks", level: 2 },
  ],
  project: [], hideSkillLevel: false, certifications: [], languages: [], volunteer: [], awards: [],
};

// ─── Templates — supportsColor / supportsPhoto / supportsTwoColumnSkills ──────
const TEMPLATES = [
  { id: "modern",      name: "Classic",     Component: Template1, defaultAccent: "#1e293b", tags: ["ATS"],         supportsColor: false, supportsPhoto: false, supportsTwoColumnSkills: true  },
  { id: "sidebar",     name: "Executive",   Component: Template2, defaultAccent: "#f97316", tags: ["Two column"],  supportsColor: true,  supportsPhoto: true,  supportsTwoColumnSkills: false },
  { id: "elegant",     name: "Elegant",     Component: Template3, defaultAccent: "#7c3aed", tags: [],              supportsColor: true,  supportsPhoto: true,  supportsTwoColumnSkills: true  },
  { id: "minimal",     name: "Fresh",       Component: Template4, defaultAccent: "#16a34a", tags: ["ATS"],         supportsColor: true,  supportsPhoto: false, supportsTwoColumnSkills: true  },
  { id: "traditional", name: "Traditional", Component: Template5, defaultAccent: "#000000", tags: [],              supportsColor: false, supportsPhoto: false, supportsTwoColumnSkills: true  },
  { id: "impact",      name: "Impact",      Component: Template6, defaultAccent: "#d4a017", tags: [],              supportsColor: true,  supportsPhoto: false, supportsTwoColumnSkills: true  },
  { id: "timeline",    name: "Timeline",    Component: Template7, defaultAccent: "#22c55e", tags: [],              supportsColor: true,  supportsPhoto: false, supportsTwoColumnSkills: true  },
  { id: "helsinki",    name: "Helsinki",    Component: Template8, defaultAccent: "#1a1a1a", tags: ["Two column"],  supportsColor: true,  supportsPhoto: true,  supportsTwoColumnSkills: false },
  { id: "academic",    name: "Academic",    Component: Template9, defaultAccent: "#000000", tags: [],              supportsColor: true,  supportsPhoto: false, supportsTwoColumnSkills: true  },
];

const FILTER_TAGS = ["All", "Two column", "ATS"];

// Preset accent colors per supporting template
const ACCENT_PRESETS = {
  sidebar:  ["#f97316", "#3b82f6", "#8b5cf6", "#ec4899", "#14b8a6", "#1e293b"],
  elegant:  ["#7c3aed", "#2563eb", "#be185d", "#0f766e", "#b45309", "#1e293b"],
  minimal:  ["#16a34a", "#0891b2", "#7c3aed", "#dc2626", "#d97706", "#1e293b"],
  impact:   ["#d4a017", "#b45309", "#1d4ed8", "#0f766e", "#be123c", "#1e293b"],
  timeline: ["#22c55e", "#0891b2", "#2563eb", "#7c3aed", "#ea580c", "#1e293b"],
  helsinki: ["#1a1a1a", "#1e3a8a", "#0f766e", "#7c2d12", "#4c1d95", "#374151"],
  academic: ["#000000", "#1e293b", "#1e3a8a", "#7f1d1d", "#14532d", "#4c1d95"],
};

const COLOR_NAMES = {
  "#f97316": "Ember Orange",
  "#3b82f6": "Sky Blue",
  "#8b5cf6": "Violet",
  "#ec4899": "Rose Pink",
  "#14b8a6": "Teal",
  "#1e293b": "Slate Navy",
  "#7c3aed": "Royal Purple",
  "#2563eb": "Cobalt Blue",
  "#be185d": "Berry Magenta",
  "#0f766e": "Deep Teal",
  "#b45309": "Warm Amber",
  "#16a34a": "Forest Green",
  "#0891b2": "Cyan",
  "#dc2626": "Crimson Red",
  "#d97706": "Golden Amber",
  "#d4a017": "Gold",
  "#1d4ed8": "Royal Blue",
  "#be123c": "Ruby Red",
  "#22c55e": "Emerald Green",
  "#ea580c": "Burnt Orange",
  "#1a1a1a": "Charcoal",
  "#1e3a8a": "Midnight Blue",
  "#7c2d12": "Rust Brown",
  "#4c1d95": "Deep Indigo",
  "#374151": "Graphite",
  "#000000": "Classic Black",
  "#7f1d1d": "Burgundy",
  "#14532d": "Pine Green",
};

function getColorName(hex) {
  return COLOR_NAMES[hex?.toLowerCase()] || hex || "Custom";
}

const FONTS = [
  { id: "arial",     label: "Arial",           value: "Arial, Helvetica, sans-serif" },
  { id: "georgia",   label: "Georgia",         value: "Georgia, serif" },
  { id: "times",     label: "Times New Roman", value: "'Times New Roman', serif" },
  { id: "trebuchet", label: "Trebuchet MS",    value: "'Trebuchet MS', sans-serif" },
  { id: "verdana",   label: "Verdana",         value: "Verdana, Geneva, sans-serif" },
];
const SIZES = ["10", "11", "12", "13", "14"];

// ─── Thumbnail ────────────────────────────────────────────────────────────────
const THUMB_W = 160;
const THUMB_H = 210;
const SCALE   = THUMB_W / 794;

function LiveThumb({ Component, selected, defaultAccent, accentColor }) {
  const color = accentColor || defaultAccent;
  return (
    <span
      aria-hidden="true"
      className={`relative block overflow-hidden rounded-md bg-card transition-all duration-150 shrink-0 border-2 ${
        selected
          ? "border-primary ring-2 ring-primary/25 shadow-sm"
          : "border-border shadow-xs group-hover:border-primary/40"
      }`}
      style={{ width: THUMB_W, height: THUMB_H }}
    >
      <div
        style={{
          transformOrigin: "top left",
          transform: `scale(${SCALE})`,
          width: 794,
          pointerEvents: "none",
          userSelect: "none",
        }}
      >
        {React.createElement(Component, { data: SAMPLE, accentColor: color })}
      </div>
      <span className="absolute bottom-0 left-0 right-0 flex gap-1 px-2 pb-1.5">
        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-primary text-primary-foreground">
          PDF
        </span>
        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-primary text-primary-foreground">
          DOCX
        </span>
      </span>
      {selected && (
        <span className="absolute inset-0 flex items-center justify-center bg-primary/10">
          <span className="w-8 h-8 rounded-full flex items-center justify-center shadow-md bg-primary text-primary-foreground">
            <Check size={16} strokeWidth={3} aria-hidden="true" />
          </span>
        </span>
      )}
    </span>
  );
}

function Toggle({ id, on, onClick, disabled = false, labelledBy, describedBy }) {
  const isOn = Boolean(on);
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:opacity-45 disabled:cursor-not-allowed ${
        isOn ? "bg-primary" : "bg-muted-foreground/30"
      } ${disabled ? "" : "cursor-pointer"}`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none block h-5 w-5 rounded-full bg-card shadow-xs transition-transform duration-200 ${
          isOn ? "translate-x-4" : "translate-x-0"
        }`}
      />
    </button>
  );
}

function marginLabelFromValue(pageMargin) {
  const entry = Object.entries(PAGE_MARGIN_MAP).find(([, val]) => val === pageMargin);
  return entry ? entry[0] : "Normal";
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function CustomizePanel({ selectedId, onSelectTemplate, accentColor, onAccentChange }) {
  const { resumeData, setResumeData } = useContext(ResumeInfoContext);
  const [tab, setTab]             = useState("templates");
  const [filter, setFilter]       = useState("All");
  const idPrefix                  = useId();

  // Derive customization state directly from resumeData so panel always stays in sync
  const selectedFont = FONTS.find(f => f.value === resumeData?.fontFamily)?.id || "arial";
  const selectedSize = String(resumeData?.fontSize || "12");
  const margin       = marginLabelFromValue(resumeData?.pageMargin);
  const resolvedShowPhoto =
    resumeData?.showPhoto !== undefined
      ? Boolean(resumeData.showPhoto)
      : Boolean(resumeData?.profilePhoto);
  const layout = {
    hideSkillLevel: Boolean(resumeData?.hideSkillLevel),
    compactSpacing: Boolean(resumeData?.compactSpacing),
    showPhoto: resolvedShowPhoto,
    twoColumn: Boolean(resumeData?.twoColumnSkills),
  };

  const currentTemplate         = TEMPLATES.find(t => t.id === selectedId);
  const supportsColor           = currentTemplate?.supportsColor ?? false;
  const supportsPhoto           = currentTemplate?.supportsPhoto ?? false;
  const supportsTwoColumnSkills = currentTemplate?.supportsTwoColumnSkills ?? true;
  const presets                 = ACCENT_PRESETS[selectedId] || [];
  const effectiveAccent         = accentColor || currentTemplate?.defaultAccent;

  const handleSelectTemplate = (id) => {
    const tpl = TEMPLATES.find(t => t.id === id);
    const nextAccent = tpl?.supportsColor ? tpl.defaultAccent : null;
    setResumeData(prev => ({
      ...prev,
      templateId: id,
      accentColor: nextAccent,
    }));
    onSelectTemplate(id);
    onAccentChange(nextAccent);
  };

  const toggleLayout = (key) => {
    const next = { ...layout, [key]: !layout[key] };
    // Persist ALL layout flags to resumeData so templates can read them
    setResumeData(prev => ({
      ...prev,
      hideSkillLevel: next.hideSkillLevel,
      compactSpacing: next.compactSpacing,
      showPhoto: next.showPhoto,
      twoColumnSkills: next.twoColumn,
    }));
  };

  const applyFont = (fontId) => {
    setResumeData(prev => ({ ...prev, fontFamily: FONTS.find(f => f.id === fontId)?.value }));
  };

  const applySize = (size) => {
    setResumeData(prev => ({ ...prev, fontSize: size }));
  };

  const handleMarginChange = (m) => {
    setResumeData(prev => ({ ...prev, pageMargin: PAGE_MARGIN_MAP[m] }));
  };

  const visibleTemplates = filter === "All" ? TEMPLATES : TEMPLATES.filter(t => t.tags.includes(filter));
  const customColorId = `${idPrefix}-custom-accent-color`;

  return (
    <Tabs value={tab} onValueChange={setTab} className="flex flex-col h-full bg-card gap-0">
      {/* Tab bar */}
      <div className="px-3 pt-2.5 pb-2 border-b border-border flex-shrink-0 bg-card">
        <TabsList aria-label="Customize resume sections" className="w-full h-9">
          <TabsTrigger
            value="templates"
            onClick={() => setTab("templates")}
            className="text-xs sm:text-sm font-semibold data-[state=active]:text-primary"
          >
            Template & Colors
          </TabsTrigger>
          <TabsTrigger
            value="text"
            onClick={() => setTab("text")}
            className="text-xs sm:text-sm font-semibold data-[state=active]:text-primary"
          >
            Text
          </TabsTrigger>
          <TabsTrigger
            value="layout"
            onClick={() => setTab("layout")}
            className="text-xs sm:text-sm font-semibold data-[state=active]:text-primary"
          >
            Layout
          </TabsTrigger>
        </TabsList>
      </div>

      <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: "none" }}>
        {/* ══ TEMPLATES & COLORS ══ */}
        <TabsContent value="templates" className="mt-0">
          <div>
            {/* Accent color row — only shown for templates that support it */}
            <div className="flex items-start gap-3 px-5 py-4 border-b border-border">
              <span className="text-sm font-medium text-foreground-secondary flex-shrink-0 pt-1">
                Main color
              </span>
              <div className="flex-1">
                {supportsColor ? (
                  <div
                    role="group"
                    aria-label="Accent color presets"
                    className="flex items-center gap-2 flex-wrap"
                  >
                    {/* Preset swatches */}
                    {presets.map((c) => {
                      const isSelected = effectiveAccent === c;
                      const colorName = getColorName(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => onAccentChange(c)}
                          aria-label={`Select ${colorName} accent color (${c})`}
                          aria-pressed={isSelected}
                          title={colorName}
                          className={`relative flex items-center justify-center rounded-full shrink-0 cursor-pointer transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card ${
                            isSelected ? "ring-2 ring-primary ring-offset-2 ring-offset-card" : ""
                          }`}
                          style={{ width: 28, height: 28, backgroundColor: c }}
                        >
                          {isSelected && (
                            <Check size={12} color="white" strokeWidth={3} aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                    {/* Custom color picker */}
                    <label
                      htmlFor={customColorId}
                      title="Custom accent color"
                      className="relative flex items-center justify-center w-7 h-7 rounded-full border-2 border-dashed border-border bg-card shrink-0 cursor-pointer transition-transform hover:scale-110 hover:border-primary/60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-card"
                    >
                      <input
                        id={customColorId}
                        type="color"
                        aria-label="Choose custom accent color"
                        value={effectiveAccent}
                        onChange={(e) => onAccentChange(e.target.value)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className="block w-3 h-3 rounded-full border border-border/60"
                        style={{ backgroundColor: effectiveAccent }}
                      />
                    </label>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <div
                      aria-hidden="true"
                      className="w-7 h-7 rounded-full shrink-0 border border-border/60"
                      style={{ backgroundColor: currentTemplate?.defaultAccent }}
                    />
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Lock size={12} aria-hidden="true" />
                      <span>This template uses a fixed color scheme</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Filter pills */}
            <div
              role="group"
              aria-label="Filter templates"
              className="flex items-center gap-2 px-5 py-3 flex-wrap border-b border-border"
            >
              {FILTER_TAGS.map((tag) => {
                const isActive = filter === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setFilter(tag)}
                    aria-pressed={isActive}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
                      isActive
                        ? "border-primary bg-primary-soft text-primary-soft-foreground"
                        : "border-border bg-card text-foreground-secondary hover:bg-secondary hover:text-foreground"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>

            {/* Template grid */}
            <div className="p-5">
              <div className="grid grid-cols-2 gap-x-5 gap-y-6">
                {visibleTemplates.map(({ id, name, Component, defaultAccent, supportsColor: sc }) => {
                  const isSelected = selectedId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectTemplate(id)}
                      aria-pressed={isSelected}
                      aria-label={`${name} template${!sc ? " (fixed color scheme)" : ""}`}
                      className="group flex flex-col items-start gap-2 text-left rounded-lg p-1 -m-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                    >
                      <span className="flex items-center justify-between w-full">
                        <span
                          className={`text-sm font-semibold transition-colors ${
                            isSelected
                              ? "text-primary"
                              : "text-foreground group-hover:text-primary"
                          }`}
                        >
                          {name}
                        </span>
                        {!sc && (
                          <span className="text-[11px] text-muted-foreground flex items-center gap-0.5">
                            <Lock size={10} aria-hidden="true" /> Fixed
                          </span>
                        )}
                      </span>
                      <LiveThumb
                        Component={Component}
                        selected={isSelected}
                        defaultAccent={defaultAccent}
                        accentColor={isSelected ? accentColor : null}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ══ TEXT ══ */}
        <TabsContent value="text" className="mt-0">
          <div className="p-5 space-y-6">
            <div>
              <p className="text-xs font-semibold text-foreground-secondary uppercase tracking-wider mb-3">
                Font Family
              </p>
              <div role="group" aria-label="Font family" className="space-y-2">
                {FONTS.map(({ id, label, value }) => {
                  const isSelected = selectedFont === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => applyFont(id)}
                      aria-pressed={isSelected}
                      className={`w-full flex items-center justify-between px-4 py-3 rounded-lg border-2 transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
                        isSelected
                          ? "border-primary bg-primary-soft/60"
                          : "border-border bg-card hover:bg-secondary/60"
                      }`}
                      style={{ fontFamily: value }}
                    >
                      <span className="text-sm font-medium text-foreground">{label}</span>
                      <span className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground" style={{ fontFamily: value }}>
                          Aa Bb
                        </span>
                        {isSelected && <Check size={14} className="text-primary" aria-hidden="true" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-foreground-secondary uppercase tracking-wider mb-3">
                Font Size
              </p>
              <div role="group" aria-label="Font size" className="flex gap-2">
                {SIZES.map((s) => {
                  const isSelected = selectedSize === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => applySize(s)}
                      aria-pressed={isSelected}
                      title={`${s} pt`}
                      className={`flex-1 py-2 rounded-lg border text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
                        isSelected
                          ? "border-primary bg-primary-soft text-primary-soft-foreground"
                          : "border-border bg-card text-foreground-secondary hover:bg-secondary hover:text-foreground"
                      }`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Base font size in points — applies to resume content
              </p>
            </div>

            {/* Live preview */}
            <div>
              <p className="text-xs font-semibold text-foreground-secondary uppercase tracking-wider mb-3">
                Preview
              </p>
              <div className="rounded-lg border border-primary/20 p-4 bg-primary-soft/50">
                <p
                  className="font-bold text-foreground mb-0.5"
                  style={{
                    fontFamily: FONTS.find((f) => f.id === selectedFont)?.value,
                    fontSize: `${selectedSize}px`,
                  }}
                >
                  {resumeData?.firstName || "Your"} {resumeData?.lastName || "Name"}
                </p>
                <p
                  className="text-foreground-secondary"
                  style={{
                    fontFamily: FONTS.find((f) => f.id === selectedFont)?.value,
                    fontSize: `${parseInt(selectedSize, 10) - 1}px`,
                  }}
                >
                  {resumeData?.role || "Your Role"} · {resumeData?.email || "email@example.com"}
                </p>
                <p
                  className="text-muted-foreground mt-1 line-clamp-2"
                  style={{
                    fontFamily: FONTS.find((f) => f.id === selectedFont)?.value,
                    fontSize: `${parseInt(selectedSize, 10) - 1}px`,
                  }}
                >
                  {resumeData?.summary
                    ? resumeData.summary.replace(/<[^>]+>/g, "").slice(0, 120) + "…"
                    : "Your professional summary will appear here."}
                </p>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ══ LAYOUT ══ */}
        <TabsContent value="layout" className="mt-0">
          <div className="p-5 space-y-6">
            <div>
              <p className="text-xs font-semibold text-foreground-secondary uppercase tracking-wider mb-3">
                Section Options
              </p>
              <div className="space-y-2">
                {[
                  { key: "hideSkillLevel", label: "Hide skill level bars",     desc: "Show only skill names without bars", supported: true },
                  { key: "compactSpacing", label: "Compact spacing",           desc: "Reduce gaps between sections",       supported: true },
                  { key: "showPhoto",      label: "Include photo placeholder", desc: supportsPhoto ? "Add a photo area to the header" : "Not supported by this template", supported: supportsPhoto },
                  { key: "twoColumn",      label: "Two-column skills",         desc: supportsTwoColumnSkills ? "Display skills in 2 columns" : "Not supported by sidebar templates", supported: supportsTwoColumnSkills },
                ].map(({ key, label, desc, supported }) => {
                  const switchId = `${idPrefix}-toggle-${key}`;
                  const labelId = `${idPrefix}-label-${key}`;
                  const descId = `${idPrefix}-desc-${key}`;
                  const isActive = supported && layout[key];

                  return (
                    <div
                      key={key}
                      className={`flex items-center justify-between gap-3 px-4 py-3 rounded-lg border-2 transition-colors ${
                        isActive
                          ? "border-primary/40 bg-primary-soft/60"
                          : "border-border bg-card"
                      } ${supported ? "" : "opacity-65"}`}
                    >
                      <div>
                        <Label
                          id={labelId}
                          htmlFor={switchId}
                          className={`text-sm font-semibold text-foreground ${
                            supported ? "cursor-pointer" : "cursor-not-allowed"
                          }`}
                        >
                          {label}
                        </Label>
                        <p id={descId} className="text-xs text-muted-foreground mt-0.5">
                          {desc}
                        </p>
                      </div>
                      <Toggle
                        id={switchId}
                        on={layout[key]}
                        disabled={!supported}
                        labelledBy={labelId}
                        describedBy={descId}
                        onClick={() => toggleLayout(key)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-foreground-secondary uppercase tracking-wider mb-3">
                Page Margins
              </p>
              <div role="group" aria-label="Page margins" className="grid grid-cols-3 gap-2">
                {["Narrow", "Normal", "Wide"].map((m) => {
                  const isSelected = margin === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleMarginChange(m)}
                      aria-pressed={isSelected}
                      className={`py-2.5 rounded-lg border-2 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
                        isSelected
                          ? "border-primary bg-primary-soft text-primary-soft-foreground"
                          : "border-border bg-card text-foreground-secondary hover:bg-secondary hover:text-foreground"
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </TabsContent>
      </div>
    </Tabs>
  );
}
