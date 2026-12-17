import React, { useContext, useId, useRef } from "react";
import { ResumeInfoContext } from "../../../context/ResumeInfoContext";
import { Input } from "../../ui/input";
import { Textarea } from "../../ui/textarea";
import { Label } from "../../ui/label";
import { Button } from "../../ui/button";
import { Card, CardContent } from "../../ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../ui/select";
import {
  Award,
  Languages,
  Heart,
  Plus,
  Trash,
  CheckCircle2,
} from "lucide-react";

// ─── Section configs ──────────────────────────────────────────────────────────
const SECTIONS = [
  {
    key: "certifications",
    title: "Certifications",
    icon: Award,
    description: "Professional certifications & licenses",
    empty: { id: "", name: "", issuer: "", date: "", url: "" },
    fields: [
      { key: "name",   label: "Certification Name", placeholder: "AWS Solutions Architect", span: 2 },
      { key: "issuer", label: "Issuing Organization", placeholder: "Amazon Web Services" },
      { key: "date",   label: "Issue Date", placeholder: "Jan 2024" },
      { key: "url",    label: "Credential URL", placeholder: "https://...", span: 2 },
    ],
  },
  {
    key: "languages",
    title: "Languages",
    icon: Languages,
    description: "Languages you speak or write",
    empty: { id: "", name: "", proficiency: "Conversational" },
    fields: [
      { key: "name",        label: "Language", placeholder: "Spanish", span: 2, legacyKey: "language" },
      {
        key: "proficiency", label: "Proficiency", type: "select", span: 2, legacyKey: "level",
        placeholder: "Select proficiency",
        options: ["Native", "Fluent", "Professional", "Conversational", "Elementary"],
      },
    ],
  },
  {
    key: "volunteer",
    title: "Volunteer Work",
    icon: Heart,
    description: "Volunteering & community involvement",
    empty: { id: "", role: "", organization: "", startDate: "", endDate: "", description: "" },
    fields: [
      { key: "role",         label: "Role / Position", placeholder: "Volunteer Coordinator", span: 2 },
      { key: "organization", label: "Organization", placeholder: "Red Cross" },
      { key: "startDate",    label: "Start Date", placeholder: "Jan 2022" },
      { key: "endDate",      label: "End Date", placeholder: "Present", span: 2 },
      { key: "description",  label: "Description", placeholder: "What you did and impact made…", span: 2, multiline: true },
    ],
  },
  {
    key: "awards",
    title: "Awards & Honors",
    icon: Award,
    description: "Recognition, honors & achievements",
    empty: { id: "", title: "", issuer: "", date: "", description: "" },
    fields: [
      { key: "title",       label: "Award Title", placeholder: "Employee of the Year", span: 2 },
      { key: "issuer",      label: "Issued By", placeholder: "Tech Corp" },
      { key: "date",        label: "Date", placeholder: "Dec 2023" },
      { key: "description", label: "Description", placeholder: "Brief context…", span: 2, multiline: true },
    ],
  },
];

function matchesEntry(candidate, candidateIndex, id, index) {
  return id !== undefined && id !== null && id !== ""
    ? candidate.id === id
    : candidateIndex === index;
}

// ─── Per-section panel ────────────────────────────────────────────────────────
const SectionPanel = ({ section }) => {
  const { resumeData, setResumeData } = useContext(ResumeInfoContext);
  const panelId = useId();
  const idSeqRef = useRef(0);
  const items = resumeData[section.key] || [];
  const Icon = section.icon;

  const addItem = () => {
    const nextId = `${Date.now()}-${++idSeqRef.current}`;
    setResumeData((prev) => ({
      ...prev,
      [section.key]: [...(prev[section.key] || []), { ...section.empty, id: nextId }],
    }));
  };

  const removeItem = (id, index) => {
    setResumeData((prev) => ({
      ...prev,
      [section.key]: (prev[section.key] || []).filter(
        (item, itemIndex) => !matchesEntry(item, itemIndex, id, index)
      ),
    }));
  };

  const updateItem = (id, index, field, value) => {
    setResumeData((prev) => ({
      ...prev,
      [section.key]: (prev[section.key] || []).map((item, itemIndex) =>
        matchesEntry(item, itemIndex, id, index) ? { ...item, [field]: value } : item
      ),
    }));
  };

  return (
    <div className="space-y-3">
      {/* Section header */}
      <div className="flex items-center gap-3 p-3 rounded-xl border border-border bg-card">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/20 bg-primary-soft text-primary-soft-foreground">
          <Icon size={16} aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground">{section.title}</p>
          <p className="text-xs text-muted-foreground">{section.description}</p>
        </div>
        {items.length > 0 && (
          <CheckCircle2 size={16} className="text-success flex-shrink-0" aria-hidden="true" />
        )}
      </div>

      {/* Items */}
      {items.map((item, index) => {
        const entryKey = item.id || `${section.key}-${index}`;
        const primaryField = section.fields[0];
        const primaryVal =
          primaryField &&
          String(item[primaryField.key] || (primaryField.legacyKey && item[primaryField.legacyKey]) || "").trim();
        const removeLabel = primaryVal
          ? `Remove ${primaryVal}`
          : `Remove ${section.title} entry ${index + 1}`;

        return (
          <Card key={entryKey} className="border-border bg-card">
            <CardContent className="p-4">
              <div className="flex justify-between items-center gap-2 mb-3">
                <span className="text-xs font-medium text-muted-foreground truncate">
                  {primaryVal || <span className="italic text-muted-foreground/70">(not specified)</span>}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={removeLabel}
                  title={removeLabel}
                  onClick={() => removeItem(item.id, index)}
                  className="text-muted-foreground hover:text-destructive hover:bg-destructive-soft h-7 w-7 flex-shrink-0"
                >
                  <Trash size={14} aria-hidden="true" />
                </Button>
              </div>
              <div
                data-slot="additional-fields-grid"
                className="grid grid-cols-1 sm:grid-cols-2 gap-3"
              >
                {section.fields.map((field) => {
                  const fieldId = `${panelId}-${section.key}-${entryKey}-${field.key}`;
                  const rawValue =
                    item[field.key] || (field.legacyKey ? item[field.legacyKey] : "") || "";
                  const fieldValue = typeof rawValue === "string" ? rawValue : String(rawValue);

                  if (field.type === "select") {
                    const selectOptions =
                      fieldValue && !field.options.includes(fieldValue)
                        ? [fieldValue, ...field.options]
                        : field.options;

                    return (
                      <div key={field.key} className={field.span === 2 ? "sm:col-span-2" : "sm:col-span-1"}>
                        <Label htmlFor={fieldId} className="text-xs mb-1.5 block">
                          {field.label}
                        </Label>
                        <Select
                          value={fieldValue}
                          onValueChange={(nextValue) => updateItem(item.id, index, field.key, nextValue)}
                        >
                          <SelectTrigger id={fieldId} className="h-9 text-sm">
                            <SelectValue placeholder={field.placeholder || `Select ${field.label.toLowerCase()}`} />
                          </SelectTrigger>
                          <SelectContent>
                            {selectOptions.map((opt) => (
                              <SelectItem key={opt} value={opt}>
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  }

                  return (
                    <div key={field.key} className={field.span === 2 ? "sm:col-span-2" : "sm:col-span-1"}>
                      <Label htmlFor={fieldId} className="text-xs mb-1.5 block">
                        {field.label}
                      </Label>
                      {field.multiline ? (
                        <Textarea
                          id={fieldId}
                          value={fieldValue}
                          onChange={(e) => updateItem(item.id, index, field.key, e.target.value)}
                          placeholder={field.placeholder}
                          rows={2}
                          className="min-h-[72px] text-sm resize-none"
                        />
                      ) : (
                        <Input
                          id={fieldId}
                          value={fieldValue}
                          onChange={(e) => updateItem(item.id, index, field.key, e.target.value)}
                          placeholder={field.placeholder}
                          className="h-9 text-sm"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        );
      })}

      {/* Add button */}
      <Button
        type="button"
        variant="outline"
        onClick={addItem}
        className="w-full border-dashed border-primary/35 text-primary hover:bg-primary-soft hover:border-primary/50"
      >
        <Plus size={14} aria-hidden="true" /> Add {section.title}
      </Button>
    </div>
  );
};

// ─── Main component ───────────────────────────────────────────────────────────
const AdditionalStep = () => {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-semibold text-foreground mb-1">Additional Sections</h3>
        <p className="text-xs text-muted-foreground">
          Add optional sections to strengthen your resume. Fill in only what's relevant to you.
        </p>
      </div>

      {SECTIONS.map((section) => (
        <SectionPanel key={section.key} section={section} />
      ))}
    </div>
  );
};

export default AdditionalStep;
