import React, { useState, useContext, useEffect, useRef, useId } from "react";
import { ResumeInfoContext } from "../../../context/ResumeInfoContext";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { useToast } from "../../ui/toast.jsx";
import { Trash, Plus, Sparkles, RefreshCw, GripVertical, ChevronUp } from "lucide-react";
import { suggestSkills } from "../../../services/aiGenerator";
import { useDragSort } from "../../../hooks/useDragSort";
import { useScrollContext } from "../../../context/ScrollContext";
import { normalizeSkillLevel } from "../../../lib/resumeSchema";

const levels = ["Beginner", "Intermediate", "Advanced", "Expert"];
const levelColors = ["bg-info", "bg-warning", "bg-primary", "bg-success"];
const levelTextColors = [
  "text-info-soft-foreground",
  "text-warning-soft-foreground",
  "text-primary-soft-foreground",
  "text-success-soft-foreground",
];

const getSkillName = (skill) => {
  if (typeof skill === "string") return skill;
  if (skill && typeof skill === "object") {
    if (typeof skill.name === "string") return skill.name;
    if (typeof skill.skill === "string") return skill.skill;
  }
  return "";
};

const getSkillLevel = (skill) => {
  if (skill && typeof skill === "object" && skill.level !== undefined) {
    return normalizeSkillLevel(skill.level);
  }
  return 2;
};

const hasSkillId = (skill) =>
  Boolean(skill && typeof skill === "object" && skill.id != null && skill.id !== "");

const getSkillKey = (skill, index) =>
  hasSkillId(skill) ? String(skill.id) : `skill-idx-${index}`;

const matchesSkill = (candidate, candidateIndex, key, index, targetHasId) =>
  targetHasId
    ? hasSkillId(candidate) && String(candidate.id) === key
    : candidateIndex === index;

const SkillLevelBar = ({ skillName, skillIndex, currentLevel, onSelectLevel }) => {
  const [hovered, setHovered] = useState(null);
  const safeLevel = normalizeSkillLevel(currentLevel);
  const displayLevel = hovered !== null ? hovered : safeLevel;
  const accessibleName = skillName?.trim() || `Skill ${skillIndex + 1}`;

  return (
    <div
      className="mt-2.5"
      role="group"
      aria-label={`Proficiency level for ${accessibleName}`}
    >
      <p className="text-xs text-muted-foreground mb-1.5">
        Level:{" "}
        <span className={`font-semibold ${levelTextColors[displayLevel]}`}>
          {levels[displayLevel]}
        </span>
      </p>
      <div className="flex gap-1.5">
        {levels.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => onSelectLevel(i)}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
            aria-label={`${label} proficiency for ${accessibleName}`}
            aria-pressed={i === safeLevel}
            title={label}
            className={`flex-1 h-5 rounded-md transition-all duration-150 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
              i <= displayLevel
                ? `${levelColors[i]} border-transparent`
                : "bg-muted border-border hover:bg-secondary"
            } ${i === safeLevel && hovered === null ? "ring-2 ring-offset-1 ring-primary" : ""}`}
          />
        ))}
      </div>
      <div className="flex mt-1.5" aria-hidden="true">
        {levels.map((label, i) => (
          <span
            key={label}
            className={`flex-1 text-center text-[11px] leading-tight transition-colors ${
              i === displayLevel ? `${levelTextColors[i]} font-semibold` : "text-muted-foreground"
            }`}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
};

const SkillsStep = () => {
  const { resumeData, setResumeData } = useContext(ResumeInfoContext);
  const { toast } = useToast();
  const hideLevel = resumeData.hideSkillLevel ?? false;
  const setHideLevel = (val) =>
    setResumeData((prev) => ({
      ...prev,
      hideSkillLevel: typeof val === "function" ? val(prev.hideSkillLevel ?? false) : val,
    }));

  const [suggestedSkills, setSuggestedSkills] = useState([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [collapsed, setCollapsed] = useState({});
  const mountedRef = useRef(true);
  const suggestInFlightRef = useRef(false);
  const idSeqRef = useRef(0);
  const idPrefix = useId();
  const hideLevelId = `${idPrefix}-hide-skill-levels`;
  const hideLevelLabelId = `${idPrefix}-hide-skill-levels-label`;

  const nextSkillId = () => `${Date.now()}-${++idSeqRef.current}`;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      suggestInFlightRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!resumeData.skills || resumeData.skills.length === 0) {
      const newId = nextSkillId();
      setResumeData((prev) => ({ ...prev, skills: [{ id: newId, name: "", level: 2 }] }));
    }
  }, []);

  const addSkill = (name = "") => {
    const newId = nextSkillId();
    setResumeData((prev) => ({
      ...prev,
      skills: [...(prev.skills || []), { id: newId, name, level: 2 }],
    }));
    setCollapsed((prev) => ({ ...prev, [newId]: false }));
  };

  const removeSkill = (key, index, targetHasId) => {
    setResumeData((prev) => ({
      ...prev,
      skills: (prev.skills || []).filter(
        (s, idx) => !matchesSkill(s, idx, key, index, targetHasId)
      ),
    }));
    setCollapsed((prev) => {
      const n = { ...prev };
      delete n[key];
      return n;
    });
  };

  const updateSkillName = (key, index, targetHasId, value) =>
    setResumeData((prev) => ({
      ...prev,
      skills: (prev.skills || []).map((s, idx) => {
        if (!matchesSkill(s, idx, key, index, targetHasId)) return s;
        if (typeof s === "string") return value;
        if (s && typeof s === "object") return { ...s, name: value };
        return { id: nextSkillId(), name: value, level: 2 };
      }),
    }));

  const updateSkillLevel = (key, index, targetHasId, level) => {
    const normalizedLevel = normalizeSkillLevel(level);
    setResumeData((prev) => ({
      ...prev,
      skills: (prev.skills || []).map((s, idx) => {
        if (!matchesSkill(s, idx, key, index, targetHasId)) return s;
        if (s && typeof s === "object") {
          return { ...s, level: normalizedLevel };
        }
        return {
          id: nextSkillId(),
          name: getSkillName(s),
          level: normalizedLevel,
        };
      }),
    }));
  };

  const toggleCollapse = (key) =>
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleSuggestSkills = async () => {
    if (suggestInFlightRef.current) return;
    suggestInFlightRef.current = true;
    setLoadingSuggestions(true);
    try {
      const suggestions = await suggestSkills({
        role: resumeData.role,
        skills: resumeData.skills,
        experience: resumeData.experience,
      });
      if (!mountedRef.current) return;
      const existing = new Set(
        (resumeData.skills || [])
          .map((s) => getSkillName(s).trim().toLowerCase())
          .filter(Boolean)
      );
      const safeSuggestions = Array.isArray(suggestions) ? suggestions : [];
      setSuggestedSkills(
        safeSuggestions.filter(
          (s) => typeof s === "string" && s.trim() && !existing.has(s.trim().toLowerCase())
        )
      );
    } catch (err) {
      console.error(err);
      if (!mountedRef.current) return;
      toast({
        variant: "destructive",
        title: "Could not suggest skills",
        description: "Unable to generate skill suggestions right now. Please try again.",
      });
    } finally {
      suggestInFlightRef.current = false;
      if (mountedRef.current) {
        setLoadingSuggestions(false);
      }
    }
  };

  const addSuggestedSkill = (skillName) => {
    addSkill(skillName);
    setSuggestedSkills((prev) => prev.filter((s) => s !== skillName));
  };

  const skills = Array.isArray(resumeData.skills) ? resumeData.skills : [];

  const { startAutoScroll, updatePointer, stopAutoScroll } = useScrollContext();

  const { getDragProps, overIndex } = useDragSort(
    skills,
    (reordered) => setResumeData((prev) => ({ ...prev, skills: reordered })),
    {
      collapsed,
      setCollapsed,
      getId: (item) => (hasSkillId(item) ? String(item.id) : getSkillName(item)),
    },
    { startAutoScroll, updatePointer, stopAutoScroll }
  );

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-heading font-semibold text-foreground mb-1">Skills</h3>
      </div>

      {/* Toggle level visibility */}
      <div className="flex items-center gap-3">
        <button
          id={hideLevelId}
          type="button"
          role="switch"
          aria-checked={hideLevel}
          aria-labelledby={hideLevelLabelId}
          onClick={() => setHideLevel((v) => !v)}
          className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
            hideLevel ? "bg-primary" : "bg-muted-foreground/30"
          }`}
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none block h-4 w-4 rounded-full bg-card shadow-xs transition-transform ${
              hideLevel ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
        <Label
          id={hideLevelLabelId}
          htmlFor={hideLevelId}
          className="text-sm font-medium text-foreground cursor-pointer"
        >
          Hide skill levels
        </Label>
      </div>

      {/* AI Skill Suggestions */}
      <div className="p-4 rounded-xl border border-primary/20 bg-primary-soft/60">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <p className="text-sm font-semibold text-foreground">AI Skill Suggestions</p>
            <p className="text-xs text-muted-foreground">Get skill recommendations for your role</p>
          </div>
          <Button
            type="button"
            variant="ai"
            size="sm"
            onClick={handleSuggestSkills}
            disabled={loadingSuggestions || !resumeData.role}
          >
            {loadingSuggestions ? (
              <>
                <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" /> Loading…
              </>
            ) : (
              <>
                <Sparkles className="w-3 h-3" aria-hidden="true" /> Suggest Skills
              </>
            )}
          </Button>
        </div>
        {!resumeData.role && (
          <p className="text-xs text-warning-soft-foreground bg-warning-soft border border-warning/30 rounded-md px-2.5 py-1.5">
            Enter a Job Title in the Summary step first.
          </p>
        )}
        {suggestedSkills.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {suggestedSkills.map((skill) => (
              <button
                key={skill}
                type="button"
                onClick={() => addSuggestedSkill(skill)}
                className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-card border border-primary/30 text-primary-soft-foreground hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
              >
                <Plus className="w-2.5 h-2.5" aria-hidden="true" /> {skill}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Skills list */}
      <div className="space-y-2">
        {skills.map((skill, index) => {
          const targetHasId = hasSkillId(skill);
          const skillKey = getSkillKey(skill, index);
          const skillName = getSkillName(skill);
          const skillLevel = getSkillLevel(skill);
          const accessibleLabel = skillName.trim() || `skill ${index + 1}`;
          const isCollapsed = !!collapsed[skillKey];
          const isOver = overIndex === index;
          const showLevel = !hideLevel;
          const inputId = `${idPrefix}-${skillKey}-name`;
          const levelPanelId = `${idPrefix}-${skillKey}-level`;

          return (
            <div
              key={skillKey}
              {...getDragProps(index)}
              className={`rounded-xl border bg-card transition-all duration-150 shadow-xs hover:shadow-sm ${
                isOver
                  ? "ring-2 ring-primary ring-offset-2 scale-[1.01] shadow-md border-primary/40"
                  : "border-border"
              }`}
            >
              {/* Header row — always visible */}
              <div
                className={`flex items-center gap-2 px-3 py-2.5 bg-primary-soft/50 transition-colors ${
                  !isCollapsed && showLevel
                    ? "rounded-t-xl border-b border-border/70"
                    : "rounded-xl"
                }`}
              >
                <div
                  className="cursor-grab active:cursor-grabbing p-0.5 rounded hover:bg-primary-soft text-muted-foreground hover:text-primary transition-colors flex-shrink-0"
                  title="Drag to reorder"
                  aria-hidden="true"
                >
                  <GripVertical size={14} aria-hidden="true" />
                </div>
                <span className="text-xs font-medium text-muted-foreground w-5 flex-shrink-0">
                  {index + 1}.
                </span>
                <Label htmlFor={inputId} className="sr-only">
                  {`Skill ${index + 1} name`}
                </Label>
                <Input
                  id={inputId}
                  value={skillName}
                  onChange={(e) => updateSkillName(skillKey, index, targetHasId, e.target.value)}
                  placeholder="e.g. React, Python, Leadership"
                  className="flex-1 h-9 text-sm border-transparent bg-transparent focus-visible:bg-card focus-visible:border-input transition-all"
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSkill(skillKey, index, targetHasId);
                  }}
                  aria-label={`Remove ${accessibleLabel}`}
                  className="flex-shrink-0 p-1 rounded-md text-muted-foreground hover:bg-destructive-soft hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
                  title="Remove skill"
                >
                  <Trash size={13} aria-hidden="true" />
                </button>
                {showLevel && (
                  <button
                    type="button"
                    onClick={() => toggleCollapse(skillKey)}
                    aria-expanded={!isCollapsed}
                    aria-controls={levelPanelId}
                    aria-label={`${isCollapsed ? "Show" : "Hide"} proficiency level for ${accessibleLabel}`}
                    className="flex-shrink-0 p-1 rounded-md text-muted-foreground hover:bg-primary-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
                    title={isCollapsed ? "Show level" : "Hide level"}
                  >
                    <ChevronUp
                      size={14}
                      aria-hidden="true"
                      className={`transition-transform duration-200 ${isCollapsed ? "rotate-180" : ""}`}
                    />
                  </button>
                )}
              </div>

              {/* Level bar — collapsible */}
              {showLevel && !isCollapsed && (
                <div id={levelPanelId} className="px-4 pb-3 pt-2">
                  <SkillLevelBar
                    skillName={skillName}
                    skillIndex={index}
                    currentLevel={skillLevel}
                    onSelectLevel={(nextLevel) =>
                      updateSkillLevel(skillKey, index, targetHasId, nextLevel)
                    }
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Button
        type="button"
        variant="outline"
        onClick={() => addSkill()}
        className="w-full border-dashed border-primary/35 text-primary hover:bg-primary-soft hover:border-primary/50 hover:text-primary-hover"
      >
        <Plus className="h-4 w-4" aria-hidden="true" /> Add Another Skill
      </Button>
    </div>
  );
};

export default SkillsStep;
