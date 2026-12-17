import React, { useContext, useEffect, useState, useId, useRef } from "react";
import { ResumeInfoContext } from "../../../context/ResumeInfoContext";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { Plus, Trash, GraduationCap, GripVertical, Sparkles, ChevronUp } from "lucide-react";
import RichTextEditor from "../TextEditor";
import { useDragSort } from "../../../hooks/useDragSort";
import { useScrollContext } from "../../../context/ScrollContext";

const getEntryKey = (edu, index) =>
  edu && edu.id != null && edu.id !== "" ? String(edu.id) : `edu-${index}`;

const matchesEntry = (candidate, candidateIndex, key, index, hasId) =>
  hasId
    ? candidate != null && String(candidate.id) === key
    : candidateIndex === index;

const EducationStep = () => {
  const { resumeData, setResumeData } = useContext(ResumeInfoContext);
  const [collapsed, setCollapsed] = useState({});
  const idPrefix = useId();
  const idSeqRef = useRef(0);

  const addEducation = () => {
    const newId = `${Date.now()}-${++idSeqRef.current}`;
    setResumeData((prev) => ({
      ...prev,
      education: [...(prev.education || []), {
        id: newId, degree: "", school: "", location: "", graduationDate: "", gpa: "", description: "",
      }],
    }));
    setCollapsed((prev) => ({ ...prev, [newId]: false }));
  };

  useEffect(() => {
    if (!resumeData.education || resumeData.education.length === 0) addEducation();
  }, []);

  const updateEducation = (key, index, hasId, field, value) => {
    setResumeData((prev) => ({
      ...prev,
      education: (prev.education || []).map((edu, idx) =>
        matchesEntry(edu, idx, key, index, hasId) ? { ...edu, [field]: value } : edu
      ),
    }));
  };

  const removeEducation = (key, index, hasId) => {
    setResumeData((prev) => ({
      ...prev,
      education: (prev.education || []).filter(
        (edu, idx) => !matchesEntry(edu, idx, key, index, hasId)
      ),
    }));
    setCollapsed((prev) => {
      const n = { ...prev };
      delete n[key];
      return n;
    });
  };

  const toggleCollapse = (key) =>
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));

  const education = resumeData.education || [];

  const { startAutoScroll, updatePointer, stopAutoScroll } = useScrollContext();

  const { getDragProps, overIndex } = useDragSort(
    education,
    (reordered) => setResumeData((prev) => ({ ...prev, education: reordered })),
    { collapsed, setCollapsed, getId: (item) => (item?.id != null ? String(item.id) : "") },
    { startAutoScroll, updatePointer, stopAutoScroll }
  );

  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-heading font-semibold text-foreground mb-1">Education</h3>
      </div>

      {education.map((edu, index) => {
        const hasId = Boolean(edu && edu.id != null && edu.id !== "");
        const entryKey = getEntryKey(edu, index);
        const isCollapsed = !!collapsed[entryKey];
        const isOver = overIndex === index;
        const filledE = [edu.degree, edu.school].filter(Boolean);
        const entryName = filledE.length > 0 ? filledE.join(" · ") : `education entry ${index + 1}`;
        const label = filledE.length > 0 ? (
          filledE.join(" · ")
        ) : (
          <span className="italic text-muted-foreground">(not specified)</span>
        );

        const fieldBase = `${idPrefix}-${entryKey}`;
        const panelId = `${fieldBase}-panel`;
        const degreeId = `${fieldBase}-degree`;
        const schoolId = `${fieldBase}-school`;
        const locationId = `${fieldBase}-location`;
        const graduationDateId = `${fieldBase}-graduation-date`;
        const descriptionLabelId = `${fieldBase}-description-label`;

        return (
          <div
            key={entryKey}
            {...getDragProps(index)}
            className={`rounded-xl border bg-card transition-all duration-150 shadow-xs hover:shadow-sm ${
              isOver
                ? "ring-2 ring-primary ring-offset-2 scale-[1.01] shadow-md border-primary/40"
                : "border-border"
            }`}
          >
            {/* Header */}
            <div
              className={`flex items-center gap-2 px-4 py-3 bg-primary-soft/50 transition-colors ${
                isCollapsed ? "rounded-xl" : "rounded-t-xl border-b border-border/70"
              }`}
            >
              <div
                className="cursor-grab active:cursor-grabbing p-1 rounded hover:bg-primary-soft text-muted-foreground hover:text-primary transition-colors flex-shrink-0"
                title="Drag to reorder"
                aria-hidden="true"
              >
                <GripVertical size={15} aria-hidden="true" />
              </div>
              <span className="flex-1 text-sm font-semibold text-foreground truncate">{label}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeEducation(entryKey, index, hasId);
                }}
                aria-label={`Remove ${entryName}`}
                className="flex-shrink-0 p-1.5 rounded-md text-muted-foreground hover:bg-destructive-soft hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
                title="Remove"
              >
                <Trash size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => toggleCollapse(entryKey)}
                aria-expanded={!isCollapsed}
                aria-controls={panelId}
                aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${entryName}`}
                className="flex-shrink-0 p-1.5 rounded-md text-muted-foreground hover:bg-primary-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
                title={isCollapsed ? "Expand" : "Collapse"}
              >
                <ChevronUp
                  size={15}
                  aria-hidden="true"
                  className={`transition-transform duration-200 ${isCollapsed ? "rotate-180" : ""}`}
                />
              </button>
            </div>

            {/* Body */}
            {!isCollapsed && (
              <div id={panelId} className="p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor={degreeId} className="text-xs">Degree</Label>
                    <Input
                      id={degreeId}
                      value={edu.degree || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateEducation(entryKey, index, hasId, "degree", e.target.value)}
                      placeholder="Bachelor of Science in Computer Science"
                    />
                  </div>
                  <div>
                    <Label htmlFor={schoolId} className="text-xs">School</Label>
                    <Input
                      id={schoolId}
                      value={edu.school || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateEducation(entryKey, index, hasId, "school", e.target.value)}
                      placeholder="University of Technology"
                    />
                  </div>
                  <div>
                    <Label htmlFor={locationId} className="text-xs">Location</Label>
                    <Input
                      id={locationId}
                      value={edu.location || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateEducation(entryKey, index, hasId, "location", e.target.value)}
                      placeholder="Boston, MA"
                    />
                  </div>
                  <div>
                    <Label htmlFor={graduationDateId} className="text-xs">Graduation Date</Label>
                    <Input
                      id={graduationDateId}
                      type="month"
                      value={edu.graduationDate || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateEducation(entryKey, index, hasId, "graduationDate", e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <Label id={descriptionLabelId} className="text-xs">
                      Description{" "}
                      <span className="sr-only">{`for ${entryName}`}</span>
                    </Label>
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      disabled
                      aria-disabled="true"
                      title="Education AI optimization is temporarily unavailable"
                      className="text-muted-foreground cursor-not-allowed"
                    >
                      <Sparkles className="w-3 h-3" aria-hidden="true" /> AI Optimize
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground mb-2">
                    Education AI optimization is temporarily unavailable. You can still edit your description below.
                  </p>
                  <RichTextEditor
                    value={edu.description || ""}
                    onChange={(val) => updateEducation(entryKey, index, hasId, "description", val)}
                    ariaLabelledBy={descriptionLabelId}
                    placeholder="Highlight coursework, honors, or academic achievements..."
                  />
                </div>
              </div>
            )}
          </div>
        );
      })}

      <Button
        type="button"
        variant="outline"
        onClick={addEducation}
        className="w-full border-dashed border-primary/35 text-primary hover:bg-primary-soft hover:border-primary/50 hover:text-primary-hover"
      >
        <Plus className="h-4 w-4" aria-hidden="true" /> Add Another Education
      </Button>

      {education.length === 0 && (
        <div className="text-center py-8 text-muted-foreground">
          <GraduationCap className="w-10 h-10 mx-auto mb-3 opacity-40" aria-hidden="true" />
          <p className="text-sm">No education added yet.</p>
        </div>
      )}
    </div>
  );
};

export default EducationStep;
