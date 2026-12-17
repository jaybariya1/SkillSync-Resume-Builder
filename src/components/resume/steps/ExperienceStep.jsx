import React, { useEffect, useContext, useState, useId, useRef } from "react";
import { ResumeInfoContext } from "../../../context/ResumeInfoContext";
import RichTextEditor from "../TextEditor";
import AIAssistModal from "../AIAssistModal";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { Plus, Trash, Sparkles, Briefcase, GripVertical, ChevronUp } from "lucide-react";
import { generateExperienceBullets, improveExperience } from "../../../services/aiGenerator";
import { useDragSort } from "../../../hooks/useDragSort";
import { useScrollContext } from "../../../context/ScrollContext";

const getEntryKey = (exp, index) =>
  exp && exp.id != null && exp.id !== "" ? String(exp.id) : `exp-${index}`;

const matchesEntry = (candidate, candidateIndex, key, index, hasId) =>
  hasId
    ? candidate != null && String(candidate.id) === key
    : candidateIndex === index;

const ExperienceStep = () => {
  const { resumeData, setResumeData } = useContext(ResumeInfoContext);
  const [aiOpenFor, setAiOpenFor] = useState(null);
  const [collapsed, setCollapsed] = useState({});   // { [entryKey]: bool }
  const idPrefix = useId();
  const idSeqRef = useRef(0);

  const addExperience = () => {
    const newId = `${Date.now()}-${++idSeqRef.current}`;
    setResumeData((prev) => ({
      ...prev,
      experience: [...(prev.experience || []), {
        id: newId, title: "", company: "", location: "",
        startDate: "", endDate: "", current: false, description: "",
      }],
    }));
    // New cards start expanded
    setCollapsed((prev) => ({ ...prev, [newId]: false }));
  };

  useEffect(() => {
    if (!resumeData.experience || resumeData.experience.length === 0) addExperience();
  }, []);

  const updateExperience = (key, index, hasId, field, value) => {
    setResumeData((prev) => ({
      ...prev,
      experience: (prev.experience || []).map((exp, idx) =>
        matchesEntry(exp, idx, key, index, hasId) ? { ...exp, [field]: value } : exp
      ),
    }));
  };

  const removeExperience = (key, index, hasId) => {
    setResumeData((prev) => ({
      ...prev,
      experience: (prev.experience || []).filter(
        (exp, idx) => !matchesEntry(exp, idx, key, index, hasId)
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

  const handleAIGenerate = async (exp, userPrompt, mode) => {
    if (mode === "improve") {
      return await improveExperience({ jobTitle: exp.title, currentText: exp.description, userPrompt });
    }
    return await generateExperienceBullets({
      jobTitle: exp.title,
      company: exp.company,
      skills: resumeData.skills,
      currentText: exp.description,
      userPrompt,
    });
  };

  const experiences = resumeData.experience || [];
  const activeExpIndex = aiOpenFor
    ? experiences.findIndex((e, idx) => getEntryKey(e, idx) === aiOpenFor)
    : -1;
  const activeExp = activeExpIndex >= 0 ? experiences[activeExpIndex] : null;
  const activeExpHasId = Boolean(activeExp && activeExp.id != null && activeExp.id !== "");

  const { startAutoScroll, updatePointer, stopAutoScroll } = useScrollContext();

  const { getDragProps, overIndex } = useDragSort(
    experiences,
    (reordered) => setResumeData((prev) => ({ ...prev, experience: reordered })),
    { collapsed, setCollapsed, getId: (item) => (item?.id != null ? String(item.id) : "") },
    { startAutoScroll, updatePointer, stopAutoScroll }
  );

  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-heading font-semibold text-foreground mb-1">Work Experience</h3>
      </div>

      {experiences.map((exp, index) => {
        const hasId = Boolean(exp && exp.id != null && exp.id !== "");
        const entryKey = getEntryKey(exp, index);
        const isCollapsed = !!collapsed[entryKey];
        const isOver = overIndex === index;
        const filled = [exp.title, exp.company].filter(Boolean);
        const entryName = filled.length > 0 ? filled.join(" at ") : `experience entry ${index + 1}`;
        const label = filled.length > 0 ? (
          filled.join(" @ ")
        ) : (
          <span className="italic text-muted-foreground">(not specified)</span>
        );

        const fieldBase = `${idPrefix}-${entryKey}`;
        const panelId = `${fieldBase}-panel`;
        const titleId = `${fieldBase}-title`;
        const companyId = `${fieldBase}-company`;
        const locationId = `${fieldBase}-location`;
        const startDateId = `${fieldBase}-start-date`;
        const endDateId = `${fieldBase}-end-date`;
        const currentId = `${fieldBase}-current`;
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
            {/* ── Card Header ── */}
            <div
              className={`flex items-center gap-2 px-4 py-3 bg-primary-soft/50 transition-colors ${
                isCollapsed ? "rounded-xl" : "rounded-t-xl border-b border-border/70"
              }`}
            >
              {/* Grip */}
              <div
                className="cursor-grab active:cursor-grabbing p-1 rounded hover:bg-primary-soft text-muted-foreground hover:text-primary transition-colors flex-shrink-0"
                title="Drag to reorder"
                aria-hidden="true"
              >
                <GripVertical size={15} aria-hidden="true" />
              </div>

              {/* Title */}
              <span className="flex-1 text-sm font-semibold text-foreground truncate">{label}</span>

              {/* Delete */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeExperience(entryKey, index, hasId);
                }}
                aria-label={`Remove ${entryName}`}
                className="flex-shrink-0 p-1.5 rounded-md text-muted-foreground hover:bg-destructive-soft hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
                title="Remove"
              >
                <Trash size={14} aria-hidden="true" />
              </button>

              {/* Collapse toggle */}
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

            {/* ── Card Body ── */}
            {!isCollapsed && (
              <div id={panelId} className="p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor={titleId} className="text-xs">Job Title</Label>
                    <Input
                      id={titleId}
                      value={exp.title || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateExperience(entryKey, index, hasId, "title", e.target.value)}
                      placeholder="Software Engineer"
                    />
                  </div>
                  <div>
                    <Label htmlFor={companyId} className="text-xs">Company</Label>
                    <Input
                      id={companyId}
                      value={exp.company || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateExperience(entryKey, index, hasId, "company", e.target.value)}
                      placeholder="Tech Corp"
                    />
                  </div>
                  <div>
                    <Label htmlFor={locationId} className="text-xs">Location</Label>
                    <Input
                      id={locationId}
                      value={exp.location || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateExperience(entryKey, index, hasId, "location", e.target.value)}
                      placeholder="San Francisco, CA"
                    />
                  </div>
                  <div>
                    <Label htmlFor={startDateId} className="text-xs">Start Date</Label>
                    <Input
                      id={startDateId}
                      type="month"
                      value={exp.startDate || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateExperience(entryKey, index, hasId, "startDate", e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor={endDateId} className="text-xs">End Date</Label>
                    <Input
                      id={endDateId}
                      type="month"
                      value={exp.endDate || ""}
                      disabled={!!exp.current}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateExperience(entryKey, index, hasId, "endDate", e.target.value)}
                    />
                  </div>
                  <div className="flex items-center gap-2 sm:mt-5">
                    <input
                      type="checkbox"
                      id={currentId}
                      checked={!!exp.current}
                      onChange={(e) => updateExperience(entryKey, index, hasId, "current", e.target.checked)}
                      className="h-4 w-4 rounded border-input accent-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                    />
                    <Label htmlFor={currentId} className="text-xs cursor-pointer">
                      Currently working here
                    </Label>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Label id={descriptionLabelId} className="text-xs">
                      Description{" "}
                      <span className="sr-only">{`for ${entryName}`}</span>
                    </Label>
                    <Button
                      type="button"
                      variant="ai"
                      size="xs"
                      onClick={() => setAiOpenFor(entryKey)}
                    >
                      <Sparkles className="w-3 h-3" aria-hidden="true" /> AI Assistant
                    </Button>
                  </div>

                  <RichTextEditor
                    value={exp.description || ""}
                    onChange={(val) => updateExperience(entryKey, index, hasId, "description", val)}
                    ariaLabelledBy={descriptionLabelId}
                    placeholder="Describe your responsibilities, achievements, and measurable impact..."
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
        onClick={addExperience}
        className="w-full border-dashed border-primary/35 text-primary hover:bg-primary-soft hover:border-primary/50 hover:text-primary-hover"
      >
        <Plus className="h-4 w-4" aria-hidden="true" /> Add Another Experience
      </Button>

      {experiences.length === 0 && (
        <div className="text-center py-8 text-muted-foreground">
          <Briefcase className="w-10 h-10 mx-auto mb-3 opacity-40" aria-hidden="true" />
          <p className="text-sm">No work experience added yet.</p>
        </div>
      )}

      {activeExp && (
        <AIAssistModal
          isOpen={!!aiOpenFor}
          onClose={() => setAiOpenFor(null)}
          hasContent={!!activeExp.description}
          contextLabel="Experience description"
          contextHint={[activeExp.title, activeExp.company].filter(Boolean).join(" at ")}
          onGenerate={(userPrompt, mode) => handleAIGenerate(activeExp, userPrompt, mode)}
          onApply={(result) => {
            updateExperience(aiOpenFor, activeExpIndex, activeExpHasId, "description", result);
            setAiOpenFor(null);
          }}
          disabled={!activeExp.title}
          disabledHint="Enter a Job Title for this experience first to enable AI writing."
        />
      )}
    </div>
  );
};

export default ExperienceStep;
