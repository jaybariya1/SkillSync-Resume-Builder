import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, act, cleanup } from "@testing-library/react";

const mockApiPost = vi.fn();

vi.mock("../services/apiClient", () => ({
  apiPost: (...args) => mockApiPost(...args),
}));

import {
  generateSummary,
  generateExperienceBullets,
  improveExperience,
  generateProjectDescription,
  suggestSkills,
  suggestJobTitles,
  generateContent,
} from "../services/aiGenerator";
import { ResumeInfoContext } from "../context/ResumeInfoContext";
import { ScrollContext } from "../context/ScrollContext";
import AIAssistModal from "../components/resume/AIAssistModal";
import EducationStep from "../components/resume/steps/EducationStep";
import SummaryStep from "../components/resume/steps/SummaryStep";
import SkillsStep from "../components/resume/steps/SkillsStep";
import ExperienceStep from "../components/resume/steps/ExperienceStep";
import ProjectStep from "../components/resume/steps/ProjectStep";
import { ToastProvider } from "../components/ui/toast.jsx";

beforeEach(() => {
  mockApiPost.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("aiGenerator service — Express API migration & contract preservation", () => {
  it("generateSummary calls POST /api/ai/summary with currentText, userPrompt, and mode", async () => {
    mockApiPost.mockResolvedValueOnce("Improved summary text");

    const result = await generateSummary({
      role: "Senior Backend Engineer",
      firstName: "Jane",
      lastName: "Doe",
      skills: [{ name: "Node.js" }],
      experience: [{ title: "Engineer" }],
      currentText: "Old summary",
      userPrompt: "Highlight distributed systems",
      mode: "improve",
    });

    expect(result).toBe("Improved summary text");
    expect(mockApiPost).toHaveBeenCalledTimes(1);
    expect(mockApiPost).toHaveBeenCalledWith("/api/ai/summary", {
      role: "Senior Backend Engineer",
      firstName: "Jane",
      lastName: "Doe",
      skills: [{ name: "Node.js" }],
      experience: [{ title: "Engineer" }],
      currentText: "Old summary",
      userPrompt: "Highlight distributed systems",
      mode: "improve",
    });
  });

  it("generateSummary returns prompt message without calling API when role is missing", async () => {
    const res = await generateSummary({ role: "" });
    expect(res).toBe("Please enter a Job Title / Role first.");
    expect(mockApiPost).not.toHaveBeenCalled();
  });

  it("generateExperienceBullets calls POST /api/ai/experience with userPrompt", async () => {
    mockApiPost.mockResolvedValueOnce("<ul><li>Led migration</li></ul>");

    const result = await generateExperienceBullets({
      jobTitle: "Tech Lead",
      company: "Acme",
      skills: [{ name: "React" }],
      currentText: "<p>Draft</p>",
      userPrompt: "Add measurable metrics",
    });

    expect(result).toBe("<ul><li>Led migration</li></ul>");
    expect(mockApiPost).toHaveBeenCalledWith("/api/ai/experience", {
      jobTitle: "Tech Lead",
      company: "Acme",
      skills: [{ name: "React" }],
      currentText: "<p>Draft</p>",
      userPrompt: "Add measurable metrics",
    });
  });

  it("improveExperience calls POST /api/ai/improve-experience and skips when currentText is empty", async () => {
    expect(await improveExperience({ jobTitle: "Dev", currentText: "" })).toBeNull();
    expect(mockApiPost).not.toHaveBeenCalled();

    mockApiPost.mockResolvedValueOnce("<ul><li>Sharper bullet</li></ul>");

    const result = await improveExperience({
      jobTitle: "Dev",
      currentText: "<ul><li>Worked on app</li></ul>",
      userPrompt: "Make more concise",
    });

    expect(result).toBe("<ul><li>Sharper bullet</li></ul>");
    expect(mockApiPost).toHaveBeenCalledWith("/api/ai/improve-experience", {
      jobTitle: "Dev",
      currentText: "<ul><li>Worked on app</li></ul>",
      userPrompt: "Make more concise",
    });
  });

  it("generateProjectDescription calls POST /api/ai/project and skips when projectTitle is empty", async () => {
    expect(await generateProjectDescription({ projectTitle: "" })).toBeNull();
    expect(mockApiPost).not.toHaveBeenCalled();

    mockApiPost.mockResolvedValueOnce("<ul><li>Built SkillSync AI</li></ul>");

    const result = await generateProjectDescription({
      projectTitle: "SkillSync AI",
      projectTech: "React, Express",
      currentText: "",
      userPrompt: "Emphasize AI architecture",
    });

    expect(result).toBe("<ul><li>Built SkillSync AI</li></ul>");
    expect(mockApiPost).toHaveBeenCalledWith("/api/ai/project", {
      projectTitle: "SkillSync AI",
      projectTech: "React, Express",
      currentText: "",
      userPrompt: "Emphasize AI architecture",
    });
  });

  it("suggestSkills and suggestJobTitles call /api/ai/skills and /api/ai/job-title", async () => {
    mockApiPost
      .mockResolvedValueOnce(["TypeScript", "Docker"])
      .mockResolvedValueOnce(["Full Stack Engineer"]);

    const skills = await suggestSkills({ role: "Backend Dev", skills: [], experience: [] });
    const titles = await suggestJobTitles({ skills: [{ name: "React" }], experience: [] });

    expect(skills).toEqual(["TypeScript", "Docker"]);
    expect(titles).toEqual(["Full Stack Engineer"]);
    expect(mockApiPost).toHaveBeenNthCalledWith(1, "/api/ai/skills", {
      role: "Backend Dev",
      skills: [],
      experience: [],
    });
    expect(mockApiPost).toHaveBeenNthCalledWith(2, "/api/ai/job-title", {
      skills: [{ name: "React" }],
      experience: [],
    });
  });

  it("generateContent legacy wrapper never forwards an array as currentText", async () => {
    mockApiPost.mockResolvedValueOnce("<ul><li>Bullet</li></ul>");

    await generateContent({
      type: "description",
      input: {
        role: "Engineer",
        company: "Acme",
        currentText: [{ degree: "B.S." }],
        userPrompt: "Focus on impact",
      },
    });

    expect(mockApiPost).toHaveBeenCalledWith("/api/ai/experience", {
      jobTitle: "Engineer",
      company: "Acme",
      currentText: "",
      userPrompt: "Focus on impact",
    });
  });

  it("propagates API errors cleanly", async () => {
    mockApiPost.mockRejectedValueOnce(new Error("Rate limit exceeded"));
    await expect(generateSummary({ role: "Engineer" })).rejects.toThrow("Rate limit exceeded");
  });
});

describe("EducationStep AI optimization temporarily disabled", () => {
  function Wrapper({ initialData }) {
    const [resumeData, setResumeData] = useState(initialData);
    return (
      <ResumeInfoContext.Provider value={{ resumeData, setResumeData }}>
        <EducationStep />
      </ResumeInfoContext.Provider>
    );
  }

  it("disables AI Optimize, shows unavailable notice, and never invokes AI API", () => {
    const { getAllByRole, getAllByText, container } = render(
      <Wrapper
        initialData={{
          role: "Software Engineer",
          skills: [{ id: "s1", name: "Algorithms" }],
          education: [
            { id: "edu-1", degree: "B.S. Computer Science", school: "MIT", location: "Cambridge", graduationDate: "2024-05", gpa: "", description: "<p>Existing MIT coursework</p>" },
            { id: "edu-2", degree: "M.S. AI", school: "Stanford", location: "CA", graduationDate: "2026-05", gpa: "", description: "<p>Existing Stanford thesis</p>" },
          ],
        }}
      />
    );

    const buttons = getAllByRole("button", { name: /ai optimize/i });
    expect(buttons).toHaveLength(2);

    for (const btn of buttons) {
      expect(btn.disabled).toBe(true);
      fireEvent.click(btn);
    }

    expect(mockApiPost).not.toHaveBeenCalled();
    expect(getAllByText(/education ai optimization is temporarily unavailable/i)).toHaveLength(2);

    const editors = container.querySelectorAll("[contenteditable]");
    expect(editors[0].innerHTML).toContain("Existing MIT coursework");
    expect(editors[1].innerHTML).toContain("Existing Stanford thesis");
  });
});

describe("AIAssistModal — Radix Dialog accessibility, lifecycle & security", () => {
  it("provides Dialog ARIA semantics, handles controlled open/close, Escape dismissal, and restores focus to trigger", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Launch AI
          </button>
          <AIAssistModal
            isOpen={open}
            onClose={() => setOpen(false)}
            hasContent={false}
            contextLabel="Summary"
            contextHint="For: Staff Engineer"
            onGenerate={vi.fn()}
            onApply={vi.fn()}
          />
        </div>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Launch AI" });
    trigger.focus();
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-labelledby")).toBe(screen.getByText("AI Assistant").id);
    expect(dialog.getAttribute("aria-describedby")).toBe(screen.getByText("For: Staff Engineer").id);

    // Prompt textarea is properly labeled and receives initial focus
    const promptTextarea = screen.getByLabelText(/describe your thoughts/i);
    expect(document.activeElement).toBe(promptTextarea);

    // Escape closes and restores focus to the trigger button
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));

    // Close button also closes cleanly
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("handles disabled state and displays disabledHint without calling onGenerate", () => {
    const onGenerate = vi.fn();
    render(
      <AIAssistModal
        isOpen={true}
        onClose={vi.fn()}
        hasContent={false}
        contextLabel="Summary"
        onGenerate={onGenerate}
        onApply={vi.fn()}
        disabled={true}
        disabledHint="Enter a Job Title / Role above first to enable AI generation."
      />
    );

    expect(
      screen.getByText("Enter a Job Title / Role above first to enable AI generation.")
    ).toBeTruthy();
    const generateBtn = screen.getByRole("button", { name: /generate with ai/i });
    expect(generateBtn.disabled).toBe(true);
    expect(screen.getByLabelText(/describe your thoughts/i).disabled).toBe(true);

    fireEvent.click(generateBtn);
    expect(onGenerate).not.toHaveBeenCalled();
  });

  it("prevents duplicate submissions and blocks Escape/overlay close while generating, sanitizes HTML, supports Enter-to-regenerate, and applies result", async () => {
    let resolveFirst;
    const onGenerate = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((res) => {
            resolveFirst = res;
          })
      )
      .mockResolvedValueOnce("<ul><li><strong>Refined</strong> metric bullet</li></ul>");
    const onApply = vi.fn();
    const onClose = vi.fn();

    render(
      <AIAssistModal
        isOpen={true}
        onClose={onClose}
        hasContent={true}
        contextLabel="Experience description"
        contextHint="Tech Lead at Acme"
        onGenerate={onGenerate}
        onApply={onApply}
      />
    );

    const promptInput = screen.getByLabelText(/describe your thoughts/i);
    fireEvent.change(promptInput, { target: { value: "Focus on scale" } });

    // Normal Enter in initial prompt textarea must NOT trigger generation
    fireEvent.keyDown(promptInput, { key: "Enter" });
    expect(onGenerate).not.toHaveBeenCalled();

    // Same-tick double-click on "Improve existing" invokes onGenerate only once
    const improveBtn = screen.getByRole("button", { name: /improve existing/i });
    fireEvent.click(improveBtn);
    fireEvent.click(improveBtn);
    expect(onGenerate).toHaveBeenCalledTimes(1);
    expect(onGenerate).toHaveBeenCalledWith("Focus on scale", "improve");

    // Loading state blocks Escape and overlay dismissal
    expect(screen.getByText(/improving your content/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    const dialog = screen.getByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    const overlay = document.querySelector('[data-slot="dialog-overlay"]');
    fireEvent.pointerDown(overlay);
    fireEvent.click(overlay);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();

    // Resolve with unsafe HTML -> sanitized in preview
    await act(async () => {
      resolveFirst('<p>Led platform</p><script>window.__xss=1</script><img src="x" onerror="alert(1)" />');
    });

    const preview = await screen.findByTestId("ai-result-preview");
    expect(preview.innerHTML).toContain("<p>Led platform</p>");
    expect(preview.innerHTML).not.toContain("<script");
    expect(preview.innerHTML).not.toContain("onerror");

    // Shift+Enter in refine textarea does NOT trigger regeneration
    const refineInput = screen.getByLabelText(/refine further/i);
    fireEvent.change(refineInput, { target: { value: "Add latency metrics" } });
    fireEvent.keyDown(refineInput, { key: "Enter", shiftKey: true });
    expect(onGenerate).toHaveBeenCalledTimes(1);

    // Plain Enter triggers regeneration with combined prompt & preserved "improve" mode
    fireEvent.keyDown(refineInput, { key: "Enter" });
    await waitFor(() => expect(onGenerate).toHaveBeenCalledTimes(2));
    expect(onGenerate).toHaveBeenNthCalledWith(2, "Focus on scale. Add latency metrics", "improve");

    await waitFor(() =>
      expect(screen.getByTestId("ai-result-preview").innerHTML).toContain("Refined")
    );

    // Apply invokes onApply with latest result and closes
    fireEvent.click(screen.getByRole("button", { name: /^apply$/i }));
    expect(onApply).toHaveBeenCalledWith("<ul><li><strong>Refined</strong> metric bullet</li></ul>");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("surfaces generation errors safely without leaking raw messages and returns to prompt phase for retry", async () => {
    const onGenerate = vi
      .fn()
      .mockRejectedValueOnce(new Error("AI service temporarily busy"))
      .mockResolvedValueOnce("<p>Recovered output</p>");

    render(
      <AIAssistModal
        isOpen={true}
        onClose={vi.fn()}
        hasContent={false}
        contextLabel="Summary"
        onGenerate={onGenerate}
        onApply={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Generation failed. Please try again.");
    expect(document.body.textContent).not.toContain("AI service temporarily busy");

    // Retry succeeds
    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));
    await waitFor(() =>
      expect(screen.getByTestId("ai-result-preview").innerHTML).toContain("Recovered output")
    );
  });
});

describe("AIAssistModal consumer workflows (SummaryStep, ExperienceStep, ProjectStep)", () => {
  const noopScroll = {
    startAutoScroll: vi.fn(),
    updatePointer: vi.fn(),
    stopAutoScroll: vi.fn(),
  };

  function StepHarness({ initialData, children, onDataChange }) {
    const [resumeData, setResumeData] = useState(initialData);
    const updateData = (updater) => {
      setResumeData((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        onDataChange?.(next);
        return next;
      });
    };
    return (
      <ToastProvider>
        <ScrollContext.Provider value={noopScroll}>
          <ResumeInfoContext.Provider
            value={{
              resumeData,
              setResumeData: updateData,
              setIsGenerating: vi.fn(),
            }}
          >
            {children}
          </ResumeInfoContext.Provider>
        </ScrollContext.Provider>
      </ToastProvider>
    );
  }

  it("SummaryStep opens AIAssistModal, generates summary, and applies it to resumeData.summary", async () => {
    mockApiPost.mockResolvedValueOnce("<p>Distributed systems architect with 8+ years experience.</p>");
    let latestData = null;

    render(
      <StepHarness
        initialData={{
          role: "Principal Engineer",
          firstName: "Ada",
          lastName: "Lovelace",
          summary: "",
          skills: [{ id: "s1", name: "Go" }],
          experience: [],
        }}
        onDataChange={(d) => {
          latestData = d;
        }}
      >
        <SummaryStep />
      </StepHarness>
    );

    fireEvent.click(screen.getByRole("button", { name: /ai assistant/i }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("For: Principal Engineer")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));
    await waitFor(() =>
      expect(screen.getByTestId("ai-result-preview").innerHTML).toContain("Distributed systems architect")
    );

    fireEvent.click(screen.getByRole("button", { name: /^apply$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(latestData.summary).toBe("<p>Distributed systems architect with 8+ years experience.</p>");
  });

  it("ExperienceStep opens AIAssistModal, improves existing bullets, and applies them to experience description", async () => {
    mockApiPost.mockResolvedValueOnce("<ul><li>Cut p99 latency by 40%</li></ul>");
    let latestData = null;

    render(
      <StepHarness
        initialData={{
          skills: [{ id: "s1", name: "Node.js" }],
          experience: [
            {
              id: "exp-1",
              title: "Senior Engineer",
              company: "Acme Corp",
              location: "Remote",
              startDate: "2023",
              endDate: "Present",
              current: true,
              description: "<p>Worked on backend</p>",
            },
          ],
        }}
        onDataChange={(d) => {
          latestData = d;
        }}
      >
        <ExperienceStep />
      </StepHarness>
    );

    fireEvent.click(screen.getByRole("button", { name: /ai assistant/i }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Senior Engineer at Acme Corp")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /improve existing/i }));
    await waitFor(() =>
      expect(screen.getByTestId("ai-result-preview").innerHTML).toContain("Cut p99 latency by 40%")
    );

    fireEvent.click(screen.getByRole("button", { name: /^apply$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(latestData.experience[0].description).toBe("<ul><li>Cut p99 latency by 40%</li></ul>");
  });

  it("ProjectStep opens AIAssistModal, generates project description, and applies it to project description", async () => {
    mockApiPost.mockResolvedValueOnce("<ul><li>Built real-time collaborative editor</li></ul>");
    let latestData = null;

    render(
      <StepHarness
        initialData={{
          project: [
            {
              id: "proj-1",
              title: "SkillSync AI",
              tech: "React, Express",
              url: "",
              organization: "",
              location: "",
              startDate: "",
              endDate: "",
              current: false,
              description: "",
            },
          ],
        }}
        onDataChange={(d) => {
          latestData = d;
        }}
      >
        <ProjectStep />
      </StepHarness>
    );

    fireEvent.click(screen.getByRole("button", { name: /ai assistant/i }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("SkillSync AI · React, Express")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));
    await waitFor(() =>
      expect(screen.getByTestId("ai-result-preview").innerHTML).toContain("real-time collaborative editor")
    );

    fireEvent.click(screen.getByRole("button", { name: /^apply$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(latestData.project[0].description).toBe("<ul><li>Built real-time collaborative editor</li></ul>");
  });
});

describe("SummaryStep & SkillsStep — AI suggestion toast feedback & unmount guards", () => {
  function SuggestionHost({ showStep, initialData, onDataChange, children }) {
    const [resumeData, setResumeData] = useState(initialData);
    const updateData = (updater) => {
      setResumeData((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        onDataChange?.(next);
        return next;
      });
    };

    return (
      <ToastProvider>
        <ScrollContext.Provider
          value={{
            startAutoScroll: vi.fn(),
            updatePointer: vi.fn(),
            stopAutoScroll: vi.fn(),
          }}
        >
          <ResumeInfoContext.Provider
            value={{
              resumeData,
              setResumeData: updateData,
              setIsGenerating: vi.fn(),
            }}
          >
            {showStep ? children : <div data-testid="step-unmounted">Step unmounted</div>}
          </ResumeInfoContext.Provider>
        </ScrollContext.Provider>
      </ToastProvider>
    );
  }

  it("SummaryStep shows a destructive toast and resets loading when suggestJobTitles fails, preserves success behavior, and skips toast after unmount", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let latestData = null;

    // 1. Failure -> destructive toast + button re-enabled
    mockApiPost.mockRejectedValueOnce(new Error("AI quota reached"));
    const { rerender } = render(
      <SuggestionHost
        showStep
        initialData={{
          role: "",
          skills: [{ id: "s1", name: "React" }],
          experience: [{ title: "Engineer" }],
          summary: "",
        }}
        onDataChange={(d) => {
          latestData = d;
        }}
      >
        <SummaryStep />
      </SuggestionHost>
    );

    const suggestBtn = screen.getByRole("button", { name: /suggest titles/i });
    fireEvent.click(suggestBtn);

    const alert = await screen.findByRole("alert");
    expect(alert.getAttribute("data-variant")).toBe("destructive");
    expect(alert.textContent).toContain("Could not suggest job titles");
    await waitFor(() => expect(suggestBtn.disabled).toBe(false));

    // 2. Success -> renders suggestions and applies clicked title
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    mockApiPost.mockResolvedValueOnce(["Staff Frontend Engineer", "UI Architect"]);
    fireEvent.click(suggestBtn);

    const suggestionPill = await screen.findByRole("button", { name: "Staff Frontend Engineer" });
    fireEvent.click(suggestionPill);
    expect(latestData.role).toBe("Staff Frontend Engineer");
    expect(screen.queryByRole("alert")).toBeNull();

    // 3. Unmount while suggestJobTitles is pending -> no stale toast dispatched
    let rejectPending;
    mockApiPost.mockImplementationOnce(
      () => new Promise((_, reject) => { rejectPending = reject; })
    );
    fireEvent.click(screen.getByRole("button", { name: /suggest titles/i }));
    fireEvent.click(screen.getByRole("button", { name: /suggest titles/i }));
    expect(mockApiPost).toHaveBeenCalledTimes(3);

    rerender(
      <SuggestionHost
        showStep={false}
        initialData={{ role: "Staff Frontend Engineer", skills: [], experience: [], summary: "" }}
      >
        <SummaryStep />
      </SuggestionHost>
    );
    expect(screen.getByTestId("step-unmounted")).toBeTruthy();

    await act(async () => {
      rejectPending(new Error("Late title failure"));
      await Promise.resolve();
    });

    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    errorSpy.mockRestore();
  });

  it("SkillsStep shows a destructive toast and resets loading when suggestSkills fails, preserves success behavior, and skips toast after unmount", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let latestData = null;

    // 1. Failure -> destructive toast + button re-enabled
    mockApiPost.mockRejectedValueOnce(new Error("AI service error"));
    const { rerender } = render(
      <SuggestionHost
        showStep
        initialData={{
          role: "Backend Engineer",
          skills: [{ id: "s1", name: "Node.js", level: 2 }],
          experience: [],
        }}
        onDataChange={(d) => {
          latestData = d;
        }}
      >
        <SkillsStep />
      </SuggestionHost>
    );

    const suggestBtn = screen.getByRole("button", { name: /suggest skills/i });
    fireEvent.click(suggestBtn);

    const alert = await screen.findByRole("alert");
    expect(alert.getAttribute("data-variant")).toBe("destructive");
    expect(alert.textContent).toContain("Could not suggest skills");
    await waitFor(() => expect(suggestBtn.disabled).toBe(false));

    // 2. Success -> filters existing skill, renders new suggestions, and adds clicked skill
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    mockApiPost.mockResolvedValueOnce(["Node.js", "PostgreSQL", "Docker"]);
    fireEvent.click(suggestBtn);

    const pgChip = await screen.findByRole("button", { name: /PostgreSQL/i });
    expect(screen.queryByRole("button", { name: /\+ Node\.js/i })).toBeNull();
    fireEvent.click(pgChip);
    expect(latestData.skills.some((s) => s.name === "PostgreSQL")).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();

    // 3. Unmount while suggestSkills is pending -> no stale toast dispatched
    let rejectPending;
    mockApiPost.mockImplementationOnce(
      () => new Promise((_, reject) => { rejectPending = reject; })
    );
    const pendingSuggestBtn = screen.getByRole("button", { name: /suggest skills/i });
    fireEvent.click(pendingSuggestBtn);
    fireEvent.click(pendingSuggestBtn);
    expect(mockApiPost).toHaveBeenCalledTimes(3);

    rerender(
      <SuggestionHost
        showStep={false}
        initialData={{ role: "Backend Engineer", skills: [{ id: "s1", name: "Node.js", level: 2 }], experience: [] }}
      >
        <SkillsStep />
      </SuggestionHost>
    );
    expect(screen.getByTestId("step-unmounted")).toBeTruthy();

    await act(async () => {
      rejectPending(new Error("Late skills failure"));
      await Promise.resolve();
    });

    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    errorSpy.mockRestore();
  });
});
