import React, { useContext, useEffect, useId, useRef, useState } from "react";
import { ResumeInfoContext } from "../../../context/ResumeInfoContext";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { useToast } from "../../ui/toast.jsx";
import RichTextEditor from "../TextEditor";
import AIAssistModal from "../AIAssistModal";
import { Sparkles, RefreshCw, Lightbulb } from "lucide-react";
import { generateSummary, suggestJobTitles } from "../../../services/aiGenerator";

const SummaryStep = () => {
  const { resumeData, setResumeData } = useContext(ResumeInfoContext);
  const { toast } = useToast();
  const [titleSuggestions, setTitleSuggestions] = useState([]);
  const [loadingTitles, setLoadingTitles] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const roleInputId = useId();
  const summaryLabelId = useId();
  const mountedRef = useRef(true);
  const suggestInFlightRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      suggestInFlightRef.current = false;
    };
  }, []);

  const handleInputChange = (name, value) => {
    setResumeData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSuggestTitles = async () => {
    if (suggestInFlightRef.current) return;
    suggestInFlightRef.current = true;
    setLoadingTitles(true);
    try {
      const titles = await suggestJobTitles({
        skills: resumeData.skills,
        experience: resumeData.experience,
      });
      if (!mountedRef.current) return;
      setTitleSuggestions(titles);
    } catch (err) {
      console.error(err);
      if (!mountedRef.current) return;
      toast({
        variant: "destructive",
        title: "Could not suggest job titles",
        description: "Unable to generate title suggestions right now. Please try again.",
      });
    } finally {
      suggestInFlightRef.current = false;
      if (mountedRef.current) {
        setLoadingTitles(false);
      }
    }
  };

  const handleAIGenerate = async (userPrompt, mode) => {
    return await generateSummary({
      role: resumeData.role,
      firstName: resumeData.firstName,
      lastName: resumeData.lastName,
      skills: resumeData.skills,
      experience: resumeData.experience,
      currentText: mode === "improve" ? resumeData.summary : "",
      userPrompt,
      mode,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-semibold text-foreground mb-1">Professional Summary</h3>
        <p className="text-xs text-muted-foreground">A strong summary helps recruiters instantly understand your value.</p>
      </div>

      {/* Role field with title suggestions */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor={roleInputId}>Job Title / Role</Label>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleSuggestTitles}
            disabled={loadingTitles}
            className="text-xs gap-1.5 text-primary hover:text-primary-hover hover:bg-primary-soft h-7 px-2"
          >
            {loadingTitles ? (
              <RefreshCw className="w-3 h-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Lightbulb className="w-3 h-3" aria-hidden="true" />
            )}
            Suggest titles
          </Button>
        </div>
        <Input
          id={roleInputId}
          name="role"
          type="text"
          value={resumeData.role || ""}
          onChange={(e) => handleInputChange("role", e.target.value)}
          placeholder="e.g. Senior Software Engineer"
        />
        {titleSuggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 p-3 bg-primary-soft border border-primary/20 rounded-lg">
            <p className="w-full text-xs font-medium text-primary-soft-foreground mb-1">
              Click a title to apply:
            </p>
            {titleSuggestions.map((title) => (
              <button
                key={title}
                type="button"
                onClick={() => {
                  handleInputChange("role", title);
                  setTitleSuggestions([]);
                }}
                className="text-xs px-2.5 py-1 rounded-full bg-card border border-primary/25 text-primary-soft-foreground hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 transition-all"
              >
                {title}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Summary editor */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label id={summaryLabelId}>Summary</Label>
          <Button
            type="button"
            variant="ai"
            onClick={() => setAiOpen(true)}
            size="sm"
            className="gap-1.5 h-7 text-xs"
          >
            <Sparkles className="w-3 h-3" aria-hidden="true" />
            AI Assistant
          </Button>
        </div>
        <RichTextEditor
          value={resumeData?.summary}
          onChange={(content) => handleInputChange("summary", content)}
          ariaLabelledBy={summaryLabelId}
          placeholder="Write a concise summary of your experience and key strengths..."
        />
      </div>

      <AIAssistModal
        isOpen={aiOpen}
        onClose={() => setAiOpen(false)}
        hasContent={!!resumeData.summary}
        contextLabel="Summary"
        contextHint={resumeData.role ? `For: ${resumeData.role}` : ""}
        onGenerate={handleAIGenerate}
        onApply={(result) => handleInputChange("summary", result)}
        disabled={!resumeData.role}
        disabledHint="Enter a Job Title / Role above first to enable AI generation."
      />
    </div>
  );
};

export default SummaryStep;
