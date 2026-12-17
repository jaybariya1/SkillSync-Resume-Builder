import React, { useContext, useEffect, useState, useId, useRef } from "react";
import { ResumeInfoContext } from "../../../context/ResumeInfoContext";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { Plus, Trash, Sparkles, GripVertical, ChevronUp } from "lucide-react";
import RichTextEditor from "../TextEditor";
import AIAssistModal from "../AIAssistModal";
import { generateProjectDescription, improveExperience } from "../../../services/aiGenerator";
import { useDragSort } from "../../../hooks/useDragSort";
import { useScrollContext } from "../../../context/ScrollContext";

const getEntryKey = (proj, index) =>
  proj && proj.id != null && proj.id !== "" ? String(proj.id) : `proj-${index}`;

const matchesEntry = (candidate, candidateIndex, key, index, hasId) =>
  hasId
    ? candidate != null && String(candidate.id) === key
    : candidateIndex === index;

const ProjectStep = () => {
  const { resumeData, setResumeData } = useContext(ResumeInfoContext);
  const [aiOpenFor, setAiOpenFor] = useState(null);
  const [collapsed, setCollapsed] = useState({});
  const idPrefix = useId();
  const idSeqRef = useRef(0);

  const addProject = () => {
    const newId = `${Date.now()}-${++idSeqRef.current}`;
    setResumeData((prev) => ({
      ...prev,
      project: [...(prev.project || []), {
        id: newId, title: "", url: "", organization: "",
        location: "", startDate: "", endDate: "", current: false,
        description: "", tech: "",
      }],
    }));
    setCollapsed((prev) => ({ ...prev, [newId]: false }));
  };

  useEffect(() => {
    if (!resumeData.project || resumeData.project.length === 0) addProject();
  }, []);

  const updateProject = (key, index, hasId, field, value) => {
    setResumeData((prev) => ({
      ...prev,
      project: (prev.project || []).map((p, idx) =>
        matchesEntry(p, idx, key, index, hasId) ? { ...p, [field]: value } : p
      ),
    }));
  };

  const removeProject = (key, index, hasId) => {
    setResumeData((prev) => ({
      ...prev,
      project: (prev.project || []).filter(
        (p, idx) => !matchesEntry(p, idx, key, index, hasId)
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

  const handleAIGenerate = async (proj, userPrompt, mode) => {
    if (mode === "improve") {
      return await improveExperience({ jobTitle: proj.title, currentText: proj.description, userPrompt });
    }
    return await generateProjectDescription({
      projectTitle: proj.title,
      projectTech: proj.tech || "",
      currentText: proj.description,
      userPrompt,
    });
  };

  const projects = resumeData.project || [];
  const activeProjIndex = aiOpenFor
    ? projects.findIndex((p, idx) => getEntryKey(p, idx) === aiOpenFor)
    : -1;
  const activeProj = activeProjIndex >= 0 ? projects[activeProjIndex] : null;
  const activeProjHasId = Boolean(activeProj && activeProj.id != null && activeProj.id !== "");

  const { startAutoScroll, updatePointer, stopAutoScroll } = useScrollContext();

  const { getDragProps, overIndex } = useDragSort(
    projects,
    (reordered) => setResumeData((prev) => ({ ...prev, project: reordered })),
    { collapsed, setCollapsed, getId: (item) => (item?.id != null ? String(item.id) : "") },
    { startAutoScroll, updatePointer, stopAutoScroll }
  );

  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-heading font-semibold text-foreground mb-1">Projects</h3>
      </div>

      {projects.map((proj, index) => {
        const hasId = Boolean(proj && proj.id != null && proj.id !== "");
        const entryKey = getEntryKey(proj, index);
        const isCollapsed = !!collapsed[entryKey];
        const isOver = overIndex === index;
        const filledP = [proj.title, proj.tech].filter(Boolean);
        const entryName = filledP.length > 0 ? filledP.join(" · ") : `project entry ${index + 1}`;
        const label = filledP.length > 0 ? (
          filledP.join(" · ")
        ) : (
          <span className="italic text-muted-foreground">(not specified)</span>
        );

        const fieldBase = `${idPrefix}-${entryKey}`;
        const panelId = `${fieldBase}-panel`;
        const titleId = `${fieldBase}-title`;
        const urlId = `${fieldBase}-url`;
        const techId = `${fieldBase}-tech`;
        const orgId = `${fieldBase}-organization`;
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
                  removeProject(entryKey, index, hasId);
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
                    <Label htmlFor={titleId} className="text-xs">Project Title</Label>
                    <Input
                      id={titleId}
                      value={proj.title || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateProject(entryKey, index, hasId, "title", e.target.value)}
                      placeholder="My Awesome App"
                    />
                  </div>
                  <div>
                    <Label htmlFor={urlId} className="text-xs">Project URL</Label>
                    <Input
                      id={urlId}
                      value={proj.url || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateProject(entryKey, index, hasId, "url", e.target.value)}
                      placeholder="github.com/..."
                    />
                  </div>
                  <div>
                    <Label htmlFor={techId} className="text-xs">Technologies Used</Label>
                    <Input
                      id={techId}
                      value={proj.tech || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateProject(entryKey, index, hasId, "tech", e.target.value)}
                      placeholder="React, Node.js, PostgreSQL"
                    />
                  </div>
                  <div>
                    <Label htmlFor={orgId} className="text-xs">Organization</Label>
                    <Input
                      id={orgId}
                      value={proj.organization || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateProject(entryKey, index, hasId, "organization", e.target.value)}
                      placeholder="Open Source"
                    />
                  </div>
                  <div>
                    <Label htmlFor={startDateId} className="text-xs">Start Date</Label>
                    <Input
                      id={startDateId}
                      type="month"
                      value={proj.startDate || ""}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateProject(entryKey, index, hasId, "startDate", e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor={endDateId} className="text-xs">End Date</Label>
                    <Input
                      id={endDateId}
                      type="month"
                      value={proj.endDate || ""}
                      disabled={!!proj.current}
                      className="mt-1 h-9 text-sm"
                      onChange={(e) => updateProject(entryKey, index, hasId, "endDate", e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id={currentId}
                    checked={!!proj.current}
                    onChange={(e) => updateProject(entryKey, index, hasId, "current", e.target.checked)}
                    className="h-4 w-4 rounded border-input accent-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                  />
                  <Label htmlFor={currentId} className="text-xs cursor-pointer">
                    Currently working on this
                  </Label>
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
                  {!proj.title && (
                    <p className="text-xs text-warning-soft-foreground bg-warning-soft border border-warning/30 rounded-md px-2.5 py-1.5 mb-2">
                      Enter a Project Title to unlock AI writing.
                    </p>
                  )}
                  <RichTextEditor
                    value={proj.description || ""}
                    onChange={(val) => updateProject(entryKey, index, hasId, "description", val)}
                    ariaLabelledBy={descriptionLabelId}
                    placeholder="Describe what you built, technologies used, and measurable impact..."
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
        onClick={addProject}
        className="w-full border-dashed border-primary/35 text-primary hover:bg-primary-soft hover:border-primary/50 hover:text-primary-hover"
      >
        <Plus className="h-4 w-4" aria-hidden="true" /> Add Another Project
      </Button>

      {activeProj && (
        <AIAssistModal
          isOpen={!!aiOpenFor}
          onClose={() => setAiOpenFor(null)}
          hasContent={!!activeProj.description}
          contextLabel="Project description"
          contextHint={[activeProj.title, activeProj.tech].filter(Boolean).join(" · ")}
          onGenerate={(userPrompt, mode) => handleAIGenerate(activeProj, userPrompt, mode)}
          onApply={(result) => {
            updateProject(aiOpenFor, activeProjIndex, activeProjHasId, "description", result);
            setAiOpenFor(null);
          }}
          disabled={!activeProj.title}
          disabledHint="Enter a Project Title first to enable AI writing."
        />
      )}
    </div>
  );
};

export default ProjectStep;
