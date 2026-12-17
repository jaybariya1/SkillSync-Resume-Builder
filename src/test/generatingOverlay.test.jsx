import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, act, cleanup } from "@testing-library/react";

const mockApiPost = vi.hoisted(() => vi.fn());

vi.mock("../services/apiClient", () => ({
  apiPost: (...args) => mockApiPost(...args),
}));

import GeneratingOverlay from "../components/resume/GeneratingOverlay";
import AIAssistModal from "../components/resume/AIAssistModal";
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
    expect(backdrop.className).toContain("z-[60]");
    expect(backdrop.className).not.toContain("z-[9999]");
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

describe("GeneratingOverlay — modal-scoped AI generation ownership (SummaryStep, ExperienceStep, ProjectStep)", () => {
  it("keeps GeneratingOverlay inactive during SummaryStep generation, exposes one accessible modal loading status, blocks dismissal while loading, and preserves apply", async () => {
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

    // AIAssistModal owns loading; fullscreen GeneratingOverlay must NOT mount redundantly
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByText(/generating content/i)).toBeTruthy();
    });
    expect(container.querySelector('[data-slot="generating-overlay"]')).toBeNull();
    expect(document.querySelector('[data-slot="generating-overlay"]')).toBeNull();

    // Exactly one accessible loading status region exists across the entire document
    const statuses = screen.getAllByRole("status");
    expect(statuses).toHaveLength(1);
    expect(dialog.contains(statuses[0])).toBe(true);
    expect(statuses[0].getAttribute("aria-live")).toBe("polite");
    expect(statuses[0].getAttribute("aria-atomic")).toBe("true");
    expect(statuses[0].getAttribute("aria-busy")).toBe("true");

    // Close button, Escape, and backdrop interaction remain blocked while generating
    expect(within(dialog).queryByRole("button", { name: /^close$/i })).toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    fireEvent.keyDown(dialog, { key: "Escape" });
    const dialogOverlay = document.querySelector('[data-slot="dialog-overlay"]');
    if (dialogOverlay) {
      fireEvent.pointerDown(dialogOverlay);
      fireEvent.click(dialogOverlay);
    }
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(within(screen.getByRole("dialog")).getByText(/generating content/i)).toBeTruthy();

    // Resolve generation -> loading clears, generated text can be applied, overlay stays inactive
    await act(async () => {
      deferred.resolve("<p>Staff Engineer focused on resilient web architecture.</p>");
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.queryByRole("status")).toBeNull();
    });
    expect(document.querySelector('[data-slot="generating-overlay"]')).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^apply$/i }));
    await waitFor(() => {
      expect(latestData?.summary).toContain("Staff Engineer focused on resilient web architecture.");
    });
  });

  it("keeps GeneratingOverlay inactive during ExperienceStep generation failure, displays safe fallback without leaking raw text, and supports retry", async () => {
    const deferredFail = createDeferred();
    const deferredRetry = createDeferred();
    mockApiPost
      .mockReturnValueOnce(deferredFail.promise)
      .mockReturnValueOnce(deferredRetry.promise);

    render(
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

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByText(/generating content/i)).toBeTruthy();
    });
    expect(document.querySelector('[data-slot="generating-overlay"]')).toBeNull();
    expect(screen.getAllByRole("status")).toHaveLength(1);

    await act(async () => {
      deferredFail.reject(new Error("AI backend unavailable"));
      await Promise.resolve();
    });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Generation failed. Please try again.");
    expect(document.body.textContent).not.toContain("AI backend unavailable");
    expect(document.querySelector('[data-slot="generating-overlay"]')).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();

    // Retry works cleanly after failure
    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));
    await waitFor(() => {
      expect(within(screen.getByRole("dialog")).getByText(/generating content/i)).toBeTruthy();
    });
    await act(async () => {
      deferredRetry.resolve("<ul><li>Led React frontend migration</li></ul>");
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("ai-result-preview").innerHTML).toContain(
        "Led React frontend migration"
      );
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps GeneratingOverlay inactive during ProjectStep generation, preserves apply, and cleans up safely if unmounted mid-request", async () => {
    const deferredSuccess = createDeferred();
    const deferredUnmount = createDeferred();
    mockApiPost
      .mockReturnValueOnce(deferredSuccess.promise)
      .mockReturnValueOnce(deferredUnmount.promise);
    let latestData = null;

    const { unmount } = render(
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
        onDataChange={(next) => {
          latestData = next;
        }}
      >
        <ProjectStep />
      </EditorGenerationHarness>
    );

    // 1. Successful generation & apply without activating fullscreen GeneratingOverlay
    fireEvent.click(screen.getByRole("button", { name: /ai assist/i }));
    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByText(/generating content/i)).toBeTruthy();
    });
    expect(document.querySelector('[data-slot="generating-overlay"]')).toBeNull();
    expect(screen.getAllByRole("status")).toHaveLength(1);

    await act(async () => {
      deferredSuccess.resolve("<p>Built scalable resume optimization platform.</p>");
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /^apply$/i }));
    await waitFor(() => {
      expect(latestData?.project?.[0]?.description).toContain(
        "Built scalable resume optimization platform."
      );
    });

    // 2. Second generation unmounted mid-flight cleans up cleanly without throwing
    fireEvent.click(screen.getByRole("button", { name: /ai assist/i }));
    fireEvent.click(screen.getByRole("button", { name: /improve existing/i }));

    await waitFor(() => {
      expect(screen.getByText(/improving your content/i)).toBeTruthy();
    });
    expect(document.querySelector('[data-slot="generating-overlay"]')).toBeNull();
    expect(screen.getAllByRole("status")).toHaveLength(1);

    unmount();
    expect(document.querySelector('[data-slot="generating-overlay"]')).toBeNull();

    // Settling the deferred request after unmount must not throw or leave any overlay behind
    await act(async () => {
      deferredUnmount.resolve("<p>Late improved project description.</p>");
      await Promise.resolve();
    });

    expect(document.querySelector('[data-slot="generating-overlay"]')).toBeNull();
  });
});

describe("AIAssistModal — safe static error classification & async lifecycle hardening", () => {
  it("maps recognized error codes/statuses to static safe messages and never leaks internal, DB, auth, proxy, or runtime text", async () => {
    const cases = [
      {
        error: Object.assign(new Error("Malformed Authorization header. Expected: Bearer <token>"), {
          status: 401,
          code: "AUTH_MALFORMED_HEADER",
        }),
        expected: "Your session has expired. Please sign in again.",
        forbidden: ["Authorization", "Bearer"],
      },
      {
        error: Object.assign(new Error("JWT secret mismatch in verifier"), {
          status: 401,
          code: "UNMAPPED_401",
        }),
        expected: "Your session has expired. Please sign in again.",
        forbidden: ["JWT secret", "verifier"],
      },
      {
        error: Object.assign(new Error("Redis limiter key=user:u-1 exceeded"), {
          status: 429,
          code: "AI_RATE_LIMIT_EXCEEDED",
        }),
        expected: "Too many AI requests. Please wait a few minutes and try again.",
        forbidden: ["Redis", "user:u-1"],
      },
      {
        error: Object.assign(new Error("Gemini upstream quota exhausted for project-99"), {
          status: 503,
          code: "AI_UPSTREAM_RATE_LIMITED",
        }),
        expected: "AI service is busy right now. Please try again shortly.",
        forbidden: ["Gemini", "project-99"],
      },
      {
        error: Object.assign(new Error("AbortError after 30000ms on gemini-2.5"), {
          status: 504,
          code: "AI_TIMEOUT",
        }),
        expected: "AI request timed out. Please try again.",
        forbidden: ["30000ms", "gemini-2.5"],
      },
      {
        error: Object.assign(new Error("getaddrinfo EAI_AGAIN internal-api.local"), {
          status: 0,
          code: "NETWORK_ERROR",
        }),
        expected: "Unable to reach the server. Please check your connection and try again.",
        forbidden: ["EAI_AGAIN", "internal-api.local"],
      },
      {
        error: Object.assign(new Error("ZodError at body.role: expected string"), {
          status: 400,
          code: "VALIDATION_ERROR",
        }),
        expected: "Please check your input details and try again.",
        forbidden: ["ZodError", "body.role"],
      },
      {
        error: Object.assign(new Error("entity.too.large: 1048577 bytes"), {
          status: 413,
          code: "PAYLOAD_TOO_LARGE",
        }),
        expected: "Your input is too large to process. Shorten your prompt and try again.",
        forbidden: ["entity.too.large", "1048577"],
      },
      {
        error: Object.assign(new Error("GoogleGenAI 502 bad gateway"), {
          status: 502,
          code: "AI_UPSTREAM_ERROR",
        }),
        expected: "AI service is temporarily unavailable. Please try again.",
        forbidden: ["GoogleGenAI", "bad gateway"],
      },
      {
        error: Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), {
          status: 502,
          code: "DB_ERROR",
        }),
        expected: "Generation failed. Please try again.",
        forbidden: ["ECONNREFUSED", "127.0.0.1", "5432"],
      },
      {
        error: Object.assign(new Error("Origin not allowed by CORS: https://app.example.com"), {
          status: 403,
          code: "CORS_FORBIDDEN",
        }),
        expected: "Generation failed. Please try again.",
        forbidden: ["CORS", "app.example.com"],
      },
      {
        error: Object.assign(new Error("Upstream proxy 10.0.0.5 reset before headers"), {
          status: 502,
          code: "UNKNOWN_PROXY_CODE",
        }),
        expected: "Generation failed. Please try again.",
        forbidden: ["10.0.0.5", "Upstream proxy"],
      },
      {
        error: new TypeError("Cannot read properties of null (reading 'text')"),
        expected: "Generation failed. Please try again.",
        forbidden: ["Cannot read properties"],
      },
      {
        error: new Error("Internal SQL error\n at query (pg.js:42)"),
        expected: "Generation failed. Please try again.",
        forbidden: ["Internal SQL", "pg.js"],
      },
    ];

    const onGenerate = vi.fn();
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

    for (const { error, expected, forbidden } of cases) {
      onGenerate.mockRejectedValueOnce(error);
      fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));

      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain(expected);
      for (const secret of forbidden) {
        expect(document.body.textContent).not.toContain(secret);
      }
      expect(screen.queryByRole("status")).toBeNull();
    }
  });

  it("prevents same-tick duplicate generation and ignores stale async responses across modal close/reopen cycles", async () => {
    const staleReq = createDeferred();
    const freshReq = createDeferred();
    const staleRejectReq = createDeferred();
    const onGenerate = vi
      .fn()
      .mockReturnValueOnce(staleReq.promise)
      .mockReturnValueOnce(freshReq.promise)
      .mockReturnValueOnce(staleRejectReq.promise);
    const onApply = vi.fn();

    const { rerender } = render(
      <AIAssistModal
        isOpen={true}
        onClose={vi.fn()}
        hasContent={false}
        contextLabel="Summary"
        onGenerate={onGenerate}
        onApply={onApply}
      />
    );

    // 1. Same-tick double-click invokes onGenerate only once
    const generateBtn = screen.getByRole("button", { name: /generate with ai/i });
    fireEvent.click(generateBtn);
    fireEvent.click(generateBtn);
    expect(onGenerate).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("status")).toHaveLength(1);

    // 2. Parent closes and reopens modal while request #1 is still in flight
    rerender(
      <AIAssistModal
        isOpen={false}
        onClose={vi.fn()}
        hasContent={false}
        contextLabel="Summary"
        onGenerate={onGenerate}
        onApply={onApply}
      />
    );
    rerender(
      <AIAssistModal
        isOpen={true}
        onClose={vi.fn()}
        hasContent={false}
        contextLabel="Summary"
        onGenerate={onGenerate}
        onApply={onApply}
      />
    );

    // 3. Start request #2 and resolve it cleanly
    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));
    expect(onGenerate).toHaveBeenCalledTimes(2);
    await act(async () => {
      freshReq.resolve("<p>Fresh newer summary</p>");
      await Promise.resolve();
    });
    const preview = await screen.findByTestId("ai-result-preview");
    expect(preview.innerHTML).toContain("Fresh newer summary");

    // 4. Stale request #1 resolves late -> MUST NOT overwrite newer result
    await act(async () => {
      staleReq.resolve("<p>Stale overwritten summary</p>");
      await Promise.resolve();
    });
    expect(screen.getByTestId("ai-result-preview").innerHTML).toContain("Fresh newer summary");
    expect(screen.getByTestId("ai-result-preview").innerHTML).not.toContain("Stale overwritten");

    // 5. Start request #3, close/reopen, then reject stale request #3 -> MUST NOT show stale error alert
    fireEvent.click(screen.getByRole("button", { name: /regenerate/i }));
    expect(onGenerate).toHaveBeenCalledTimes(3);
    rerender(
      <AIAssistModal
        isOpen={false}
        onClose={vi.fn()}
        hasContent={false}
        contextLabel="Summary"
        onGenerate={onGenerate}
        onApply={onApply}
      />
    );
    rerender(
      <AIAssistModal
        isOpen={true}
        onClose={vi.fn()}
        hasContent={false}
        contextLabel="Summary"
        onGenerate={onGenerate}
        onApply={onApply}
      />
    );

    await act(async () => {
      staleRejectReq.reject(new Error("Late stale rejection"));
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("cleans up cleanly without stale state updates when AIAssistModal unmounts while generation is pending", async () => {
    const pendingReject = createDeferred();
    const pendingResolve = createDeferred();

    const first = render(
      <AIAssistModal
        isOpen={true}
        onClose={vi.fn()}
        hasContent={false}
        contextLabel="Summary"
        onGenerate={vi.fn().mockReturnValueOnce(pendingReject.promise)}
        onApply={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));
    expect(screen.getByRole("status")).toBeTruthy();

    first.unmount();
    await act(async () => {
      pendingReject.reject(new Error("Late rejection after unmount"));
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();

    const second = render(
      <AIAssistModal
        isOpen={true}
        onClose={vi.fn()}
        hasContent={false}
        contextLabel="Summary"
        onGenerate={vi.fn().mockReturnValueOnce(pendingResolve.promise)}
        onApply={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));
    expect(screen.getByRole("status")).toBeTruthy();

    second.unmount();
    await act(async () => {
      pendingResolve.resolve("<p>Late result after unmount</p>");
      await Promise.resolve();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
