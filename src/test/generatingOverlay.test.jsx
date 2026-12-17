import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup } from "@testing-library/react";

const mockApiPost = vi.hoisted(() => vi.fn());

vi.mock("../services/apiClient", () => ({
  apiPost: (...args) => mockApiPost(...args),
}));

import GeneratingOverlay from "../components/resume/GeneratingOverlay";
import SummaryStep from "../components/resume/steps/SummaryStep";
import ExperienceStep from "../components/resume/steps/ExperienceStep";
import ProjectStep from "../components/resume/steps/ProjectStep";
import { ResumeInfoContext } from "../context/ResumeInfoContext";
import { ScrollContext } from "../context/ScrollContext";
import { ToastProvider } from "../components/ui/toast.jsx";

const noopScroll = {
  startAutoScroll: vi.fn(),
  updatePointer: vi.fn(),
  stopAutoScroll: vi.fn(),
};

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function EditorGenerationHarness({ initialData, children, onDataChange }) {
  const [resumeData, setResumeData] = useState(initialData);
  const [isGenerating, setIsGenerating] = useState(false);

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
            isGenerating,
            setIsGenerating,
          }}
        >
          <GeneratingOverlay />
          {children}
        </ResumeInfoContext.Provider>
      </ScrollContext.Provider>
    </ToastProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("GeneratingOverlay — accessibility, reduced motion, responsive layout & safety", () => {
  it("renders nothing when idle or when ResumeInfoContext is absent", () => {
    const { container, rerender } = render(
      <ResumeInfoContext.Provider value={{ isGenerating: false }}>
        <GeneratingOverlay />
      </ResumeInfoContext.Provider>
    );

    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();

    // Defensive render outside ResumeInfoContext
    rerender(<GeneratingOverlay />);
    expect(container.firstChild).toBeNull();
  });

  it("renders an accessible polite atomic busy status region with hidden decorative elements when generating", () => {
    const { container } = render(
      <ResumeInfoContext.Provider value={{ isGenerating: true }}>
        <GeneratingOverlay />
      </ResumeInfoContext.Provider>
    );

    const statuses = screen.getAllByRole("status");
    expect(statuses).toHaveLength(1);

    const status = statuses[0];
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.getAttribute("aria-atomic")).toBe("true");
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.textContent).toContain("AI is writing");
    expect(status.textContent).toContain("Crafting professional content for you");

    // Decorative visuals (icon, spinner, dots) are marked aria-hidden so screen readers hear a single announcement
    const decorativeIcon = container.querySelector("svg");
    expect(decorativeIcon?.getAttribute("aria-hidden")).toBe("true");
    expect(status.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThanOrEqual(2);
  });

  it("pairs every animated element with motion-reduce:animate-none while keeping clear visual loading text", () => {
    const { container } = render(
      <ResumeInfoContext.Provider value={{ isGenerating: true }}>
        <GeneratingOverlay />
      </ResumeInfoContext.Provider>
    );

    const animatedNodes = Array.from(container.querySelectorAll("*")).filter((el) => {
      const cls = typeof el.className === "string" ? el.className : el.getAttribute("class") || "";
      return /\banimate-(spin|pulse|bounce)\b/.test(cls);
    });

    expect(animatedNodes.length).toBeGreaterThan(0);
    for (const node of animatedNodes) {
      const cls = typeof node.className === "string" ? node.className : node.getAttribute("class") || "";
      expect(cls).toContain("motion-reduce:animate-none");
    }

    // Clear visual status remains even without animation
    expect(screen.getByText(/ai is writing/i)).toBeTruthy();
    expect(screen.getByText(/crafting professional content for you/i)).toBeTruthy();
  });

  it("cannot be accidentally dismissed by clicking the backdrop or pressing Escape while generating", () => {
    const { container } = render(
      <ResumeInfoContext.Provider value={{ isGenerating: true }}>
        <GeneratingOverlay />
      </ResumeInfoContext.Provider>
    );

    const backdrop = container.querySelector('[data-slot="generating-overlay"]');
    expect(backdrop).toBeTruthy();

    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    fireEvent.keyDown(backdrop, { key: "Escape" });
    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.getByRole("status")).toBeTruthy();
    expect(container.querySelector('[data-slot="generating-overlay"]')).toBeTruthy();
  });

  it("applies responsive viewport constraints and cleans up cleanly on unmount", () => {
    const { container, unmount } = render(
      <ResumeInfoContext.Provider value={{ isGenerating: true }}>
        <GeneratingOverlay />
      </ResumeInfoContext.Provider>
    );

    const backdrop = container.querySelector('[data-slot="generating-overlay"]');
    const card = container.querySelector('[data-slot="generating-overlay-card"]');

    expect(backdrop.className).toContain("fixed");
    expect(backdrop.className).toContain("inset-0");
    expect(backdrop.className).toContain("p-4");
    expect(backdrop.className).toContain("overflow-y-auto");
    expect(card.className).toContain("w-full");
    expect(card.className).toContain("max-w-xs");
    expect(card.className).toContain("bg-card");
    expect(card.className).toContain("border-border");

    unmount();
    expect(document.querySelector('[data-slot="generating-overlay"]')).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("GeneratingOverlay — real caller lifecycle (SummaryStep, ExperienceStep, ProjectStep)", () => {
  it("shows during SummaryStep AI generation, removes after completion, and preserves apply callback", async () => {
    const deferred = createDeferred();
    mockApiPost.mockReturnValueOnce(deferred.promise);
    let latestData = null;

    const { container } = render(
      <EditorGenerationHarness
        initialData={{
          role: "Staff Engineer",
          firstName: "Ada",
          lastName: "Lovelace",
          summary: "",
          skills: [{ id: "s1", name: "TypeScript" }],
          experience: [],
        }}
        onDataChange={(next) => {
          latestData = next;
        }}
      >
        <SummaryStep />
      </EditorGenerationHarness>
    );

    expect(container.querySelector('[data-slot="generating-overlay"]')).toBeNull();

    // Open AI modal & start generation
    fireEvent.click(screen.getByRole("button", { name: /ai assist/i }));
    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));

    // Overlay becomes visible while API request is pending
    const overlayCard = await waitFor(() => {
      const el = container.querySelector('[data-slot="generating-overlay-card"]');
      expect(el).toBeTruthy();
      return el;
    });
    expect(overlayCard.getAttribute("role")).toBe("status");
    expect(overlayCard.getAttribute("aria-busy")).toBe("true");

    // Resolve generation -> overlay disappears cleanly & generated text can be applied
    await act(async () => {
      deferred.resolve("<p>Staff Engineer focused on resilient web architecture.</p>");
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(container.querySelector('[data-slot="generating-overlay"]')).toBeNull();
    });

    fireEvent.click(screen.getByRole("button", { name: /^apply$/i }));
    await waitFor(() => {
      expect(latestData?.summary).toContain("Staff Engineer focused on resilient web architecture.");
    });
  });

  it("removes cleanly after ExperienceStep AI generation fails and lets user see error state", async () => {
    const deferred = createDeferred();
    mockApiPost.mockReturnValueOnce(deferred.promise);

    const { container } = render(
      <EditorGenerationHarness
        initialData={{
          skills: [{ id: "s1", name: "React" }],
          experience: [
            {
              id: "exp-1",
              title: "Frontend Engineer",
              company: "Acme",
              location: "",
              startDate: "2023",
              endDate: "",
              current: true,
              description: "",
            },
          ],
        }}
      >
        <ExperienceStep />
      </EditorGenerationHarness>
    );

    fireEvent.click(screen.getByRole("button", { name: /ai assist/i }));
    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));

    await waitFor(() => {
      expect(container.querySelector('[data-slot="generating-overlay"]')).toBeTruthy();
    });

    await act(async () => {
      deferred.reject(new Error("AI backend unavailable"));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(container.querySelector('[data-slot="generating-overlay"]')).toBeNull();
    });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("AI backend unavailable");
  });

  it("removes cleanly when ProjectStep unmounts while generation is still in flight", async () => {
    const deferred = createDeferred();
    mockApiPost.mockReturnValueOnce(deferred.promise);

    const { container, unmount } = render(
      <EditorGenerationHarness
        initialData={{
          project: [
            {
              id: "proj-1",
              title: "SkillSync AI",
              tech: "React, Node.js",
              description: "",
            },
          ],
        }}
      >
        <ProjectStep />
      </EditorGenerationHarness>
    );

    fireEvent.click(screen.getByRole("button", { name: /ai assist/i }));
    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));

    await waitFor(() => {
      expect(container.querySelector('[data-slot="generating-overlay"]')).toBeTruthy();
    });

    unmount();
    expect(document.querySelector('[data-slot="generating-overlay"]')).toBeNull();

    // Settling the deferred request after unmount must not throw or leave any overlay behind
    await act(async () => {
      deferred.resolve("<p>Late generated project description.</p>");
      await Promise.resolve();
    });

    expect(document.querySelector('[data-slot="generating-overlay"]')).toBeNull();
  });
});
