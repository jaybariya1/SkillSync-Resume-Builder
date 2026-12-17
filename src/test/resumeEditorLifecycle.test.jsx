import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";

const mockNavigate = vi.fn();
let mockParams = {};

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useParams: () => mockParams,
    useSearchParams: () => [new URLSearchParams()],
  };
});

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "user-1", email: "dev@example.com", user_metadata: { name: "Dev User" } } }),
}));

vi.mock("../lib/supabaseClient", () => ({
  supabase: {
    auth: { signOut: vi.fn() },
  },
}));

import { ResumeInfoContext } from "../context/ResumeInfoContext";
import ResumeEditor from "../components/resume/ResumeEditor";
import ResumePreview from "../components/resume/ResumePreview";
import { ToastProvider } from "../components/ui/toast.jsx";
import { exportPDF } from "../hooks/useExport";

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.useFakeTimers();
  mockNavigate.mockReset();
  mockParams = {};
  globalThis.ResizeObserver = MockResizeObserver;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function makeEmptyResume(overrides = {}) {
  return {
    id: null,
    title: "",
    sectionTitles: {},
    stepOrder: [1, 2, 3, 4, 5],
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    location: "",
    summary: "",
    role: "",
    linkedin: "",
    github: "",
    portfolio: "",
    website: "",
    templateId: "modern",
    accentColor: null,
    profilePhoto: "",
    hideSkillLevel: false,
    experience: [],
    education: [],
    skills: [],
    project: [],
    certifications: [],
    languages: [],
    volunteer: [],
    awards: [],
    ...overrides,
  };
}

function EditorHarness({ mode, initialData, saveResume, loadResumeById }) {
  const [resumeData, setResumeData] = useState(initialData);
  const [inputFields, setInputFields] = useState({
    linkedin: false,
    github: false,
    portfolio: false,
    website: false,
  });
  const [isGenerating, setIsGenerating] = useState(false);

  return (
    <ToastProvider>
      <ResumeInfoContext.Provider
        value={{
          resumeData,
          setResumeData,
          inputFields,
          setInputFields,
          isGenerating,
          setIsGenerating,
          saveResume,
          loadResumeById,
          loading: false,
          clearDraft: vi.fn(),
        }}
      >
        <ResumeEditor mode={mode} />
      </ResumeInfoContext.Provider>
    </ToastProvider>
  );
}

describe("ResumeEditor lifecycle and autosave", () => {
  it("creates once on first edit, updates URL, skips redundant reload, and updates on subsequent edits", async () => {
    const saveResume = vi.fn().mockResolvedValueOnce("res-101").mockResolvedValueOnce("res-101");
    const loadResumeById = vi.fn();

    const { getByPlaceholderText, rerender } = render(
      <EditorHarness
        mode="create"
        initialData={makeEmptyResume()}
        saveResume={saveResume}
        loadResumeById={loadResumeById}
      />
    );

    // Initial mount should not trigger an immediate autosave
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(saveResume).not.toHaveBeenCalled();

    // First edit triggers create save
    const firstNameInput = getByPlaceholderText("John");
    fireEvent.change(firstNameInput, { target: { name: "firstName", value: "Ada" } });

    await act(async () => {
      vi.advanceTimersByTime(1600);
    });

    expect(saveResume).toHaveBeenCalledTimes(1);
    expect(saveResume.mock.calls[0][0]).toBe("create");
    expect(saveResume.mock.calls[0][1]).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith("/resume/res-101", { replace: true });

    // Simulate router switching /resume/new -> /resume/res-101 (mode="edit", id="res-101")
    mockParams = { id: "res-101" };
    rerender(
      <EditorHarness
        mode="edit"
        initialData={makeEmptyResume({ id: "res-101", firstName: "Ada" })}
        saveResume={saveResume}
        loadResumeById={loadResumeById}
      />
    );
    expect(loadResumeById).not.toHaveBeenCalled();

    // Subsequent edit must call edit with res-101 (never duplicate create)
    fireEvent.change(firstNameInput, { target: { name: "firstName", value: "Ada Lovelace" } });
    await act(async () => {
      vi.advanceTimersByTime(1600);
    });

    expect(saveResume).toHaveBeenCalledTimes(2);
    expect(saveResume.mock.calls[1][0]).toBe("edit");
    expect(saveResume.mock.calls[1][1]).toBe("res-101");
  });

  it("prevents concurrent save requests and flushes queued edits sequentially", async () => {
    let resolveFirstSave;
    const firstSavePromise = new Promise((resolve) => {
      resolveFirstSave = resolve;
    });

    const saveResume = vi
      .fn()
      .mockReturnValueOnce(firstSavePromise)
      .mockResolvedValueOnce("res-202");

    const { getByPlaceholderText } = render(
      <EditorHarness
        mode="create"
        initialData={makeEmptyResume()}
        saveResume={saveResume}
        loadResumeById={vi.fn()}
      />
    );

    const firstNameInput = getByPlaceholderText("John");
    fireEvent.change(firstNameInput, { target: { name: "firstName", value: "First" } });

    await act(async () => {
      vi.advanceTimersByTime(1600);
    });
    expect(saveResume).toHaveBeenCalledTimes(1);

    // Edit again while first save is still in-flight
    fireEvent.change(firstNameInput, { target: { name: "firstName", value: "Second" } });
    await act(async () => {
      vi.advanceTimersByTime(1600);
    });
    // Still only 1 in-flight request (no concurrent save)
    expect(saveResume).toHaveBeenCalledTimes(1);

    // Resolve first save — queued edit should flush sequentially with the newly created ID
    await act(async () => {
      resolveFirstSave("res-202");
      await Promise.resolve();
    });

    expect(saveResume).toHaveBeenCalledTimes(2);
    expect(saveResume.mock.calls[1][0]).toBe("edit");
    expect(saveResume.mock.calls[1][1]).toBe("res-202");
    expect(saveResume.mock.calls[1][2].firstName).toBe("Second");
  });

  it("does not fire async saveResume in beforeunload and only warns when changes are unsaved", async () => {
    const saveResume = vi.fn().mockResolvedValue("res-303");

    const { getByPlaceholderText } = render(
      <EditorHarness
        mode="create"
        initialData={makeEmptyResume()}
        saveResume={saveResume}
        loadResumeById={vi.fn()}
      />
    );

    // When clean (no edits), beforeunload should not preventDefault or call saveResume
    const cleanEvt = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanEvt);
    expect(cleanEvt.defaultPrevented).toBe(false);
    expect(saveResume).not.toHaveBeenCalled();

    // After typing (unsaved), beforeunload warns without calling async saveResume
    const firstNameInput = getByPlaceholderText("John");
    fireEvent.change(firstNameInput, { target: { name: "firstName", value: "Unsaved" } });

    const dirtyEvt = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirtyEvt);
    expect(dirtyEvt.defaultPrevented).toBe(true);
    expect(saveResume).not.toHaveBeenCalled();
  });

  it("shows one deduplicated destructive toast on repeated autosave failures, dismisses on recovery without success toast, and notifies again on a later failure", async () => {
    const saveResume = vi
      .fn()
      .mockRejectedValueOnce(new Error("connect ECONNREFUSED 127.0.0.1:5432"))
      .mockRejectedValueOnce(new Error("pgbouncer pool timeout"))
      .mockResolvedValueOnce("res-500")
      .mockRejectedValueOnce(new Error("502 upstream reset"));

    const { getByPlaceholderText } = render(
      <EditorHarness
        mode="create"
        initialData={makeEmptyResume()}
        saveResume={saveResume}
        loadResumeById={vi.fn()}
      />
    );

    const firstNameInput = getByPlaceholderText("John");

    // 1. Edit #1 respects 1500ms debounce -> failure shows one destructive toast without raw error text
    fireEvent.change(firstNameInput, { target: { name: "firstName", value: "Attempt 1" } });
    await act(async () => {
      vi.advanceTimersByTime(1400);
    });
    expect(saveResume).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(150);
      await Promise.resolve();
    });
    expect(saveResume).toHaveBeenCalledTimes(1);

    const alertsAfterFirstFail = screen.getAllByRole("alert");
    expect(alertsAfterFirstFail).toHaveLength(1);
    expect(alertsAfterFirstFail[0].getAttribute("data-variant")).toBe("destructive");
    expect(alertsAfterFirstFail[0].textContent).toContain("Could not save changes");
    expect(alertsAfterFirstFail[0].textContent).toContain(
      "Your latest edits did not sync. Check your connection and try again."
    );
    expect(alertsAfterFirstFail[0].textContent).not.toContain("ECONNREFUSED");
    expect(alertsAfterFirstFail[0].textContent).not.toMatch(/error|saved/i);

    // 2. Repeated failure refreshes/deduplicates the same explicit toast ID
    fireEvent.change(firstNameInput, { target: { name: "firstName", value: "Attempt 2" } });
    await act(async () => {
      vi.advanceTimersByTime(1550);
      await Promise.resolve();
    });
    expect(saveResume).toHaveBeenCalledTimes(2);
    const alertsAfterSecondFail = screen.getAllByRole("alert");
    expect(alertsAfterSecondFail).toHaveLength(1);
    expect(alertsAfterSecondFail[0].textContent).toContain("Could not save changes");
    expect(alertsAfterSecondFail[0].textContent).not.toContain("pgbouncer");

    // 3. Recovery dismisses the failure toast and does NOT emit an autosave-success toast
    fireEvent.change(firstNameInput, { target: { name: "firstName", value: "Recovered" } });
    await act(async () => {
      vi.advanceTimersByTime(1550);
      await Promise.resolve();
    });
    expect(saveResume).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.querySelectorAll('[data-slot="toast"]')).toHaveLength(0);

    // 4. A later independent failure can display the destructive toast again
    fireEvent.change(firstNameInput, { target: { name: "firstName", value: "Later Failure" } });
    await act(async () => {
      vi.advanceTimersByTime(1550);
      await Promise.resolve();
    });
    expect(saveResume).toHaveBeenCalledTimes(4);
    const alertsAfterLaterFail = screen.getAllByRole("alert");
    expect(alertsAfterLaterFail).toHaveLength(1);
    expect(alertsAfterLaterFail[0].textContent).toContain("Could not save changes");
    expect(alertsAfterLaterFail[0].textContent).not.toContain("502 upstream");
  });

  it("keeps the autosave status indicator visible on mobile and uses non-verbose accessible live-region semantics", async () => {
    let rejectFirstSave;
    const firstSavePromise = new Promise((_, reject) => {
      rejectFirstSave = reject;
    });
    const saveResume = vi
      .fn()
      .mockReturnValueOnce(firstSavePromise)
      .mockResolvedValueOnce("res-mobile");

    const { getByPlaceholderText, container } = render(
      <EditorHarness
        mode="create"
        initialData={makeEmptyResume()}
        saveResume={saveResume}
        loadResumeById={vi.fn()}
      />
    );

    const statusEl = container.querySelector("[data-save-status]");
    expect(statusEl).toBeTruthy();
    expect(statusEl.getAttribute("role")).toBe("status");
    expect(statusEl.getAttribute("aria-atomic")).toBe("true");
    // Must remain visible below 640px (no hidden / sm:block)
    expect(statusEl.className).not.toMatch(/\bhidden\b/);
    expect(statusEl.className).not.toContain("sm:block");
    expect(statusEl.getAttribute("data-save-status")).toBe("Saved");
    expect(statusEl.getAttribute("aria-live")).toBe("polite");

    // Typing transitions aria-live to "off" so keystrokes are not announced verbosely
    const firstNameInput = getByPlaceholderText("John");
    fireEvent.change(firstNameInput, { target: { name: "firstName", value: "A" } });
    expect(statusEl.getAttribute("data-save-status")).toBe("Typing...");
    expect(statusEl.getAttribute("aria-live")).toBe("off");

    // Debounce fires -> Saving... announces politely
    await act(async () => {
      vi.advanceTimersByTime(1550);
    });
    expect(statusEl.getAttribute("data-save-status")).toBe("Saving...");
    expect(statusEl.getAttribute("aria-live")).toBe("polite");

    // Failure -> Error announces politely
    await act(async () => {
      rejectFirstSave(new Error("offline"));
      await Promise.resolve();
    });
    expect(statusEl.getAttribute("data-save-status")).toBe("Error");
    expect(statusEl.getAttribute("aria-live")).toBe("polite");

    // Recovery -> Saved announces politely
    fireEvent.change(firstNameInput, { target: { name: "firstName", value: "Ada" } });
    await act(async () => {
      vi.advanceTimersByTime(1550);
      await Promise.resolve();
    });
    expect(statusEl.getAttribute("data-save-status")).toBe("Saved");
    expect(statusEl.getAttribute("aria-live")).toBe("polite");
  });

  it("does not dispatch stale autosave failure or recovery toasts into a persistent ToastProvider after unmount", async () => {
    let rejectPending;
    const pendingFailure = new Promise((_, reject) => {
      rejectPending = reject;
    });
    const saveResume = vi.fn().mockReturnValueOnce(pendingFailure);

    function ToggleableEditor({ show }) {
      const [resumeData, setResumeData] = useState(makeEmptyResume());
      const [inputFields, setInputFields] = useState({
        linkedin: false,
        github: false,
        portfolio: false,
        website: false,
      });
      const [isGenerating, setIsGenerating] = useState(false);

      if (!show) return <div data-testid="editor-unmounted">Unmounted</div>;

      return (
        <ResumeInfoContext.Provider
          value={{
            resumeData,
            setResumeData,
            inputFields,
            setInputFields,
            isGenerating,
            setIsGenerating,
            saveResume,
            loadResumeById: vi.fn(),
            loading: false,
            clearDraft: vi.fn(),
          }}
        >
          <ResumeEditor mode="create" />
        </ResumeInfoContext.Provider>
      );
    }

    const { rerender, getByPlaceholderText } = render(
      <ToastProvider>
        <ToggleableEditor show />
      </ToastProvider>
    );

    fireEvent.change(getByPlaceholderText("John"), { target: { name: "firstName", value: "Pending" } });
    await act(async () => {
      vi.advanceTimersByTime(1550);
    });
    expect(saveResume).toHaveBeenCalledTimes(1);

    // Unmount ResumeEditor while ToastProvider stays mounted
    rerender(
      <ToastProvider>
        <ToggleableEditor show={false} />
      </ToastProvider>
    );
    expect(screen.getByTestId("editor-unmounted")).toBeTruthy();

    await act(async () => {
      rejectPending(new Error("Late autosave failure after unmount"));
      await Promise.resolve();
    });

    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.querySelectorAll('[data-slot="toast"]')).toHaveLength(0);
  });

  it("does not emit a false failure toast when a legacy mocked loadResumeById resolves undefined", async () => {
    mockParams = { id: "res-legacy-mock" };
    const loadResumeById = vi.fn(); // returns undefined without throwing

    render(
      <EditorHarness
        mode="edit"
        initialData={makeEmptyResume({ id: "res-legacy-mock" })}
        saveResume={vi.fn()}
        loadResumeById={loadResumeById}
      />
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(loadResumeById).toHaveBeenCalledWith("res-legacy-mock", { throwOnError: true });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("ResumePreview duplicate ID prevention", () => {
  it("omits #resume-preview on thumbnail previews and emits it only for export targets", () => {
    const sample = makeEmptyResume({ firstName: "Jane", lastName: "Doe" });

    render(
      <div>
        <ResumePreview data={sample} selectedId="modern" scale={0.25} />
        <ResumePreview data={sample} selectedId="sidebar" scale={0.25} />
        <ResumePreview data={sample} selectedId="elegant" scale={0.25} />
      </div>
    );
    expect(document.querySelectorAll("#resume-preview").length).toBe(0);

    cleanup();

    render(
      <div>
        <ResumePreview data={sample} selectedId="modern" scale={0.25} />
        <ResumePreview data={sample} selectedId="modern" isExportTarget />
      </div>
    );
    expect(document.querySelectorAll("#resume-preview").length).toBe(1);
  });
});

describe("exportPDF cleanup and fallback timer", () => {
  it("restores DOM and clears fallback timer when afterprint fires", async () => {
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {
      window.dispatchEvent(new Event("afterprint"));
    });

    const host = document.createElement("div");
    const preview = document.createElement("main");
    preview.id = "resume-preview";
    host.appendChild(preview);
    document.body.appendChild(host);

    await exportPDF("My Resume", { fallbackTimeoutMs: 5000 });

    expect(preview.parentNode).toBe(host);
    expect(document.getElementById("resume-print-style")?.textContent).toBe("");
    expect(vi.getTimerCount()).toBe(0);

    host.remove();
    printSpy.mockRestore();
  });

  it("cleans up via fallback timeout if afterprint never fires", async () => {
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});

    const host = document.createElement("div");
    const preview = document.createElement("main");
    preview.id = "resume-preview";
    host.appendChild(preview);
    document.body.appendChild(host);

    const exportPromise = exportPDF("My Resume", { fallbackTimeoutMs: 1000 });
    expect(preview.parentNode?.id).toBe("resume-print-container");

    vi.advanceTimersByTime(1000);
    await exportPromise;

    expect(preview.parentNode).toBe(host);
    expect(document.getElementById("resume-print-style")?.textContent).toBe("");
    expect(vi.getTimerCount()).toBe(0);

    host.remove();
    printSpy.mockRestore();
  });
});
