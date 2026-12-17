import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, act, cleanup } from "@testing-library/react";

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
