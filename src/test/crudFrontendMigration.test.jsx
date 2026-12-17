import React, { useContext } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";

const mockApi = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiDelete: vi.fn(),
}));

const mockSignOut = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }));

vi.mock("../services/apiClient", () => ({
  apiGet: (...args) => mockApi.apiGet(...args),
  apiPost: (...args) => mockApi.apiPost(...args),
  apiPatch: (...args) => mockApi.apiPatch(...args),
  apiDelete: (...args) => mockApi.apiDelete(...args),
}));

vi.mock("../lib/supabaseClient", () => ({
  supabase: {
    auth: {
      signOut: (...args) => mockSignOut(...args),
    },
  },
}));

vi.mock("../context/AuthContext.jsx", () => ({
  useAuth: () => ({
    user: { id: "u-1", email: "dev@example.com", user_metadata: { full_name: "Dev User" } },
    profile: { id: "u-1", email: "dev@example.com", full_name: "Dev User", avatar_url: null },
    loading: false,
  }),
}));

import {
  listResumes,
  getResumeById,
  createResume,
  updateResume,
  deleteResume,
  uploadProfilePhoto,
  refreshProfilePhotoUrl,
} from "../services/resumeApi";
import {
  saveSkillGapAnalysis,
  loadSkillGapAnalyses,
  loadSkillGapAnalysisById,
  deleteSkillGapAnalysis,
  loadUserResumes,
} from "../services/skillGapAnalyzer";
import App from "../App.jsx";
import Dashboard from "../pages/Dashboard.jsx";
import { ToastProvider } from "../components/ui/toast.jsx";
import { ResumeInfoContext, ResumeInfoProvider } from "../context/ResumeInfoContext.jsx";
import ResumeEditor from "../components/resume/ResumeEditor.jsx";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

afterEach(() => {
  cleanup();
});

describe("resumeApi & skillGapAnalyzer Express CRUD services", () => {
  it("routes all 5 resumeApi operations to /api/resumes endpoints", async () => {
    mockApi.apiGet
      .mockResolvedValueOnce([{ id: "r1" }])
      .mockResolvedValueOnce({ id: "r1", title: "My Resume" });
    mockApi.apiPost.mockResolvedValueOnce({ id: "r2", title: "New" });
    mockApi.apiPatch.mockResolvedValueOnce({ id: "r2", title: "Edited" });
    mockApi.apiDelete.mockResolvedValueOnce({ id: "r2", deleted: true });

    expect(await listResumes()).toEqual([{ id: "r1" }]);
    expect(await getResumeById("r1")).toEqual({ id: "r1", title: "My Resume" });
    expect(await createResume({ title: "New" })).toEqual({ id: "r2", title: "New" });
    expect(await updateResume("r2", { title: "Edited" })).toEqual({ id: "r2", title: "Edited" });
    expect(await deleteResume("r2")).toEqual({ id: "r2", deleted: true });

    expect(mockApi.apiGet).toHaveBeenNthCalledWith(1, "/api/resumes");
    expect(mockApi.apiGet).toHaveBeenNthCalledWith(2, "/api/resumes/r1");
    expect(mockApi.apiPost).toHaveBeenCalledWith("/api/resumes", { title: "New" });
    expect(mockApi.apiPatch).toHaveBeenCalledWith("/api/resumes/r2", { title: "Edited" });
    expect(mockApi.apiDelete).toHaveBeenCalledWith("/api/resumes/r2");
  });

  it("routes uploadProfilePhoto (FormData field 'file') and refreshProfilePhotoUrl (JSON) to Express photo endpoints", async () => {
    const storageRef =
      "storage:resume-photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111.png";
    const signedUrl =
      "https://example.supabase.co/storage/v1/object/sign/resume-photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111.png?token=sig";

    mockApi.apiPost
      .mockResolvedValueOnce({
        profile_photo: storageRef,
        profile_photo_url: signedUrl,
        expires_in: 3600,
      })
      .mockResolvedValueOnce({
        profile_photo_url: signedUrl,
        expires_in: 3600,
      });

    const mockFile = new File(["png-bytes"], "avatar.png", { type: "image/png" });
    const uploadRes = await uploadProfilePhoto(mockFile);
    expect(uploadRes).toEqual({
      profile_photo: storageRef,
      profile_photo_url: signedUrl,
      expires_in: 3600,
    });

    const [uploadPath, uploadBody] = mockApi.apiPost.mock.calls[0];
    expect(uploadPath).toBe("/api/resumes/profile-photo");
    expect(uploadBody).toBeInstanceOf(FormData);
    expect(uploadBody.get("file")).toBe(mockFile);

    const refreshRes = await refreshProfilePhotoUrl(storageRef);
    expect(refreshRes).toEqual({
      profile_photo_url: signedUrl,
      expires_in: 3600,
    });
    expect(mockApi.apiPost).toHaveBeenNthCalledWith(2, "/api/resumes/profile-photo/signed-url", {
      profile_photo: storageRef,
    });
  });

  it("routes Skill Gap CRUD and loadUserResumes to Express endpoints with graceful fallbacks", async () => {
    mockApi.apiPost.mockResolvedValueOnce({ id: "sg-10", job_title: "Backend Eng" });
    mockApi.apiGet
      .mockResolvedValueOnce([{ id: "sg-10" }])
      .mockResolvedValueOnce({ id: "sg-10", job_title: "Backend Eng" })
      .mockResolvedValueOnce([{ id: "r1", title: "Saved Resume" }]);
    mockApi.apiDelete.mockResolvedValueOnce({ id: "sg-10", deleted: true });

    const saved = await saveSkillGapAnalysis({
      resumeData: { name: "Ada" },
      jobDescription: "Backend role",
      result: { job_title: "Backend Eng", match_score: 85 },
    });
    expect(saved.id).toBe("sg-10");
    expect(mockApi.apiPost).toHaveBeenCalledWith("/api/skill-gap", {
      resumeData: { name: "Ada" },
      jobDescription: "Backend role",
      result: { job_title: "Backend Eng", match_score: 85 },
    });

    expect(await loadSkillGapAnalyses()).toEqual([{ id: "sg-10" }]);
    expect(await loadSkillGapAnalysisById("sg-10")).toEqual({ id: "sg-10", job_title: "Backend Eng" });
    expect(await loadUserResumes()).toEqual([{ id: "r1", title: "Saved Resume" }]);
    expect(await deleteSkillGapAnalysis("sg-10")).toEqual({ id: "sg-10", deleted: true });

    // Error fallbacks on list loaders (default backward-compatible behavior)
    mockApi.apiGet.mockRejectedValueOnce(new Error("401 Unauthorized")).mockRejectedValueOnce(new Error("Network error"));
    expect(await loadSkillGapAnalyses()).toEqual([]);
    expect(await loadUserResumes()).toEqual([]);

    // Opt-in throwOnError preserves original error instance & normal success behavior
    const upstreamFailure = Object.assign(new Error("Service unavailable"), { status: 503 });
    mockApi.apiGet
      .mockRejectedValueOnce(upstreamFailure)
      .mockResolvedValueOnce([{ id: "sg-11", job_title: "Platform Eng" }]);
    await expect(loadSkillGapAnalyses({ throwOnError: true })).rejects.toBe(upstreamFailure);
    expect(await loadSkillGapAnalyses({ throwOnError: true })).toEqual([
      { id: "sg-11", job_title: "Platform Eng" },
    ]);
  });
});

describe("Dashboard CRUD — duplication preserves customizations & deletion works without resume_draft", () => {
  it("duplicates resume with step_order, section_titles, hide_skill_level and NO user_id, and deletes cleanly", async () => {
    const resumeRow = {
      id: "res-100",
      title: "Staff Resume",
      full_name: "Ada Lovelace",
      role: "Staff Engineer",
      email: "ada@example.com",
      template_id: "sidebar",
      accent_color: "#f97316",
      step_order: [1, 4, 2, 3, 5],
      section_titles: { 1: "Profile", 4: "Tech Stack" },
      hide_skill_level: true,
      profile_photo: null,
      updated_at: "2026-06-01T00:00:00Z",
      content: { summary: "Experienced engineer", city: "Boston", country: "USA", fullLocation: "Boston, USA" },
    };

    let serverRows = [resumeRow];
    mockApi.apiGet.mockImplementation((path) => {
      if (path === "/api/resumes" || path.startsWith("/api/resumes?")) {
        return Promise.resolve({
          items: [...serverRows],
          pagination: { limit: 12, offset: 0, total: serverRows.length, hasMore: false },
        });
      }
      if (path === "/api/resumes/res-100") return Promise.resolve(resumeRow);
      if (path === "/api/skill-gap") return Promise.resolve([]);
      return Promise.resolve([]);
    });

    mockApi.apiPost.mockImplementationOnce(async () => {
      const created = {
        ...resumeRow,
        id: "res-101",
        title: "Staff Resume (Copy)",
      };
      serverRows = [created, ...serverRows];
      return created;
    });
    mockApi.apiDelete.mockImplementationOnce(async () => {
      serverRows = serverRows.filter((r) => r.id !== "res-100");
      return { id: "res-100", deleted: true };
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText("Staff Resume")).toBeTruthy());

    // Duplicate via "Copy Resume" button
    fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));
    await waitFor(() => expect(screen.getByText("Staff Resume (Copy)")).toBeTruthy());

    const dupPayload = mockApi.apiPost.mock.calls[0][1];
    expect(mockApi.apiPost.mock.calls[0][0]).toBe("/api/resumes");
    expect(dupPayload.user_id).toBeUndefined();
    expect(dupPayload.title).toBe("Staff Resume (Copy)");
    expect(dupPayload.step_order).toEqual([1, 4, 2, 3, 5]);
    expect(dupPayload.section_titles).toEqual({ 1: "Profile", 4: "Tech Stack" });
    expect(dupPayload.hide_skill_level).toBe(true);
    expect(dupPayload.accent_color).toBe("#f97316");
    // Duplication must not reintroduce newly persisted fullLocation
    expect(Object.prototype.hasOwnProperty.call(dupPayload.content, "fullLocation")).toBe(false);
    expect(dupPayload.content.city).toBe("Boston");
    expect(dupPayload.content.country).toBe("USA");

    // Delete original resume ("Delete Resume" -> "Confirm Delete?")
    const deleteButtons = screen.getAllByRole("button", { name: /delete resume/i });
    fireEvent.click(deleteButtons[1]); // original is second after copy prepended
    fireEvent.click(screen.getByRole("button", { name: /confirm delete\?/i }));
    await waitFor(() => expect(mockApi.apiDelete).toHaveBeenCalledWith("/api/resumes/res-100"));
    await waitFor(() => expect(screen.queryByText("Staff Resume")).toBeNull());
  });

  it("preserves legacy-only fullLocation into canonical location when duplicating from Dashboard", async () => {
    const legacyResumeRow = {
      id: "res-legacy-loc",
      title: "Legacy Resume",
      full_name: "Alan Turing",
      role: "Mathematician",
      email: "alan@example.com",
      template_id: "modern",
      accent_color: "#f97316",
      step_order: [1, 2, 3, 4, 5],
      section_titles: {},
      hide_skill_level: false,
      profile_photo: null,
      updated_at: "2026-06-01T00:00:00Z",
      content: { summary: "Legacy bio", fullLocation: "  Manchester, UK  " },
    };

    let legacyRows = [legacyResumeRow];
    mockApi.apiGet.mockImplementation((path) => {
      if (path === "/api/resumes" || path.startsWith("/api/resumes?")) {
        return Promise.resolve({
          items: [...legacyRows],
          pagination: { limit: 12, offset: 0, total: legacyRows.length, hasMore: false },
        });
      }
      if (path === "/api/resumes/res-legacy-loc") return Promise.resolve(legacyResumeRow);
      if (path === "/api/skill-gap") return Promise.resolve([]);
      return Promise.resolve([]);
    });
    mockApi.apiPost.mockImplementationOnce(async () => {
      const created = {
        ...legacyResumeRow,
        id: "res-legacy-copy",
        title: "Legacy Resume (Copy)",
        content: { summary: "Legacy bio", location: "Manchester, UK" },
      };
      legacyRows = [created, ...legacyRows];
      return created;
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText("Legacy Resume")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));
    await waitFor(() => expect(screen.getByText("Legacy Resume (Copy)")).toBeTruthy());

    const dupPayload = mockApi.apiPost.mock.calls[0][1];
    expect(Object.prototype.hasOwnProperty.call(dupPayload.content, "fullLocation")).toBe(false);
    expect(dupPayload.content.location).toBe("Manchester, UK");
    expect(dupPayload.content.summary).toBe("Legacy bio");
  });
});

describe("ResumeEditor + ResumeInfoContext — failed autosave surfaces Error and recovers cleanly", () => {
  it("shows Error on failed create, does not duplicate, and transitions create -> PATCH on recovery", async () => {
    mockApi.apiPost
      .mockRejectedValueOnce(new Error("Temporary network error"))
      .mockResolvedValueOnce({ id: "res-777", title: "Recovered Resume" });
    mockApi.apiPatch.mockResolvedValueOnce({ id: "res-777", title: "Recovered Resume v2" });

    render(
      <ToastProvider>
        <ResumeInfoProvider>
          <MemoryRouter initialEntries={["/resume/new"]}>
            <Routes>
              <Route path="/resume/new" element={<ResumeEditor mode="create" />} />
              <Route path="/resume/:id" element={<ResumeEditor mode="edit" />} />
            </Routes>
          </MemoryRouter>
        </ResumeInfoProvider>
      </ToastProvider>
    );

    const editTitle = (value) => {
      fireEvent.click(screen.getByRole("button", { name: /untitled resume|first attempt|recovered resume/i }));
      const input = screen.getByPlaceholderText("Untitled Resume");
      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);
    };

    // 1. First edit triggers create -> fails with Error status
    editTitle("First Attempt");
    await waitFor(() => expect(mockApi.apiPost).toHaveBeenCalledTimes(1), { timeout: 3500 });
    await waitFor(() => expect(screen.getByText(/error/i)).toBeTruthy());

    // 2. Subsequent edit retries create -> succeeds with id "res-777" and updates status to Saved
    editTitle("Recovered Resume");
    await waitFor(() => expect(mockApi.apiPost).toHaveBeenCalledTimes(2), { timeout: 3500 });
    await waitFor(() => expect(screen.getByText(/saved/i)).toBeTruthy());
    expect(mockApi.apiPost.mock.calls[1][1].user_id).toBeUndefined();

    // 3. Further edit uses PATCH /api/resumes/res-777 (never creates a duplicate)
    editTitle("Recovered Resume v2");
    await waitFor(() => expect(mockApi.apiPatch).toHaveBeenCalledTimes(1), { timeout: 3500 });
    expect(mockApi.apiPatch.mock.calls[0][0]).toBe("/api/resumes/res-777");
    expect(mockApi.apiPatch.mock.calls[0][1].user_id).toBeUndefined();
    expect(mockApi.apiPost).toHaveBeenCalledTimes(2);
    // Confirm unused resume_draft is never written to localStorage during editing/autosave
    expect(localStorage.getItem("resume_draft")).toBeNull();
  }, 15000);
});

describe("ResumeInfoContext + ResumeEditor — edit-mode loading reliability, races & StrictMode", () => {
  function createDeferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  function makeResumeRow(id, title) {
    return {
      id,
      title,
      full_name: "Ada Lovelace",
      role: "Engineer",
      email: "ada@example.com",
      template_id: "modern",
      accent_color: "#c2410c",
      step_order: [1, 2, 3, 4, 5],
      section_titles: {},
      hide_skill_level: false,
      profile_photo: null,
      profile_photo_url: null,
      content: { summary: `Summary for ${title}` },
    };
  }

  function ContextProbe({ onUpdate }) {
    const ctx = useContext(ResumeInfoContext);
    onUpdate(ctx);
    return (
      <div>
        <span data-testid="ctx-loading">{String(ctx.loading)}</span>
        <span data-testid="ctx-title">{ctx.resumeData?.title || ""}</span>
      </div>
    );
  }

  function RouteSwitcher({ targets }) {
    const navigate = useNavigate();
    return (
      <div>
        {targets.map(({ label, to }) => (
          <button key={to} type="button" onClick={() => navigate(to)}>
            {label}
          </button>
        ))}
      </div>
    );
  }

  it("preserves legacy null-on-failure behavior while propagating original errors and synthesized 404s when throwOnError is true", async () => {
    let latestCtx = null;
    render(
      <ResumeInfoProvider>
        <ContextProbe onUpdate={(c) => { latestCtx = c; }} />
      </ResumeInfoProvider>
    );

    const networkErr = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), {
      status: 502,
      code: "DB_ERROR",
    });

    // 1. Legacy caller without options returns null on rejection
    mockApi.apiGet.mockRejectedValueOnce(networkErr);
    let legacyFailResult;
    await act(async () => {
      legacyFailResult = await latestCtx.loadResumeById("res-fail");
    });
    expect(legacyFailResult).toBeNull();
    expect(screen.getByTestId("ctx-loading").textContent).toBe("false");

    // 2. Legacy caller without options returns null on null API response
    mockApi.apiGet.mockResolvedValueOnce(null);
    let legacyNullResult;
    await act(async () => {
      legacyNullResult = await latestCtx.loadResumeById("res-empty");
    });
    expect(legacyNullResult).toBeNull();

    // 3. Strict caller receives the exact original error
    mockApi.apiGet.mockRejectedValueOnce(networkErr);
    let caughtOriginal;
    await act(async () => {
      try {
        await latestCtx.loadResumeById("res-fail", { throwOnError: true });
      } catch (err) {
        caughtOriginal = err;
      }
    });
    expect(caughtOriginal).toBe(networkErr);
    expect(screen.getByTestId("ctx-loading").textContent).toBe("false");

    // 4. Strict caller receives an identifiable 404 not-found error when API resolves null/undefined
    for (const emptyPayload of [null, undefined]) {
      mockApi.apiGet.mockResolvedValueOnce(emptyPayload);
      let caughtNotFound;
      await act(async () => {
        try {
          await latestCtx.loadResumeById("res-missing", { throwOnError: true });
        } catch (err) {
          caughtNotFound = err;
        }
      });
      expect(caughtNotFound).toBeInstanceOf(Error);
      expect(caughtNotFound.status).toBe(404);
      expect(caughtNotFound.code).toBe("RESUME_NOT_FOUND");
    }
  });

  it("displays static 404 and generic failure toasts without raw details and clears load errors when a later load succeeds", async () => {
    const notFoundErr = Object.assign(new Error("Row missing in public.resumes"), {
      status: 404,
      code: "RESUME_NOT_FOUND",
    });
    const serverErr = Object.assign(new Error("connect ECONNREFUSED 10.0.0.2:5432"), {
      status: 500,
      code: "INTERNAL_SERVER_ERROR",
    });

    mockApi.apiGet.mockImplementation((path) => {
      if (path === "/api/resumes/res-404") return Promise.reject(notFoundErr);
      if (path === "/api/resumes/res-500") return Promise.reject(serverErr);
      if (path === "/api/resumes/res-good") return Promise.resolve(makeResumeRow("res-good", "Loaded Good Resume"));
      return Promise.reject(new Error(`Unexpected GET ${path}`));
    });

    render(
      <ToastProvider>
        <ResumeInfoProvider>
          <MemoryRouter initialEntries={["/resume/res-404"]}>
            <RouteSwitcher
              targets={[
                { label: "Go 500", to: "/resume/res-500" },
                { label: "Go Good", to: "/resume/res-good" },
              ]}
            />
            <Routes>
              <Route path="/resume/:id" element={<ResumeEditor mode="edit" />} />
            </Routes>
          </MemoryRouter>
        </ResumeInfoProvider>
      </ToastProvider>
    );

    // 1. 404 displays exact static "Resume not found" toast without raw DB message
    const notFoundToast = await screen.findByRole("alert");
    expect(notFoundToast.getAttribute("data-variant")).toBe("destructive");
    expect(notFoundToast.textContent).toContain("Resume not found");
    expect(notFoundToast.textContent).toContain(
      "This resume may have been deleted or you don't have access."
    );
    expect(notFoundToast.textContent).not.toContain("public.resumes");

    // 2. Navigating to a 500 route refreshes the same toast ID with static generic copy
    fireEvent.click(screen.getByRole("button", { name: "Go 500" }));
    await waitFor(() => {
      const alerts = screen.getAllByRole("alert");
      expect(alerts).toHaveLength(1);
      expect(alerts[0].textContent).toContain("Could not load resume");
      expect(alerts[0].textContent).toContain(
        "Unable to load this resume right now. Please refresh or try again."
      );
      expect(alerts[0].textContent).not.toContain("ECONNREFUSED");
    });

    // 3. Navigating to a valid resume clears the load-error toast and loads the resume
    fireEvent.click(screen.getByRole("button", { name: "Go Good" }));
    await waitFor(() => expect(screen.getByText("Loaded Good Resume")).toBeTruthy());
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("prevents stale earlier route responses from overwriting newer resume data or clearing newer loading state", async () => {
    const reqA = createDeferred();
    const reqB = createDeferred();
    const reqC = createDeferred();
    const reqD = createDeferred();

    mockApi.apiGet.mockImplementation((path) => {
      if (path === "/api/resumes/res-a") return reqA.promise;
      if (path === "/api/resumes/res-b") return reqB.promise;
      if (path === "/api/resumes/res-c") return reqC.promise;
      if (path === "/api/resumes/res-d") return reqD.promise;
      return Promise.reject(new Error(`Unexpected GET ${path}`));
    });

    render(
      <ToastProvider>
        <ResumeInfoProvider>
          <MemoryRouter initialEntries={["/resume/res-a"]}>
            <ContextProbe onUpdate={() => {}} />
            <RouteSwitcher
              targets={[
                { label: "Go B", to: "/resume/res-b" },
                { label: "Go C", to: "/resume/res-c" },
                { label: "Go D", to: "/resume/res-d" },
              ]}
            />
            <Routes>
              <Route path="/resume/:id" element={<ResumeEditor mode="edit" />} />
            </Routes>
          </MemoryRouter>
        </ResumeInfoProvider>
      </ToastProvider>
    );

    // Wait for request A to start, then switch immediately to B
    await waitFor(() => expect(mockApi.apiGet).toHaveBeenCalledWith("/api/resumes/res-a"));
    expect(screen.getByTestId("ctx-loading").textContent).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Go B" }));
    await waitFor(() => expect(mockApi.apiGet).toHaveBeenCalledWith("/api/resumes/res-b"));
    expect(screen.getByTestId("ctx-loading").textContent).toBe("true");

    // Stale A resolves while B is still pending -> MUST NOT overwrite title or clear B's loading=true
    await act(async () => {
      reqA.resolve(makeResumeRow("res-a", "Stale Resume A"));
      await Promise.resolve();
    });
    expect(screen.getByTestId("ctx-loading").textContent).toBe("true");
    expect(screen.getByTestId("ctx-title").textContent).not.toBe("Stale Resume A");

    // Now B resolves -> updates to Fresh Resume B and clears loading
    await act(async () => {
      reqB.resolve(makeResumeRow("res-b", "Fresh Resume B"));
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByTestId("ctx-title").textContent).toBe("Fresh Resume B"));
    expect(screen.getByTestId("ctx-loading").textContent).toBe("false");

    // Second race: start C, switch to D, resolve D first, then reject/resolve slow C -> D stays intact, no stale toast
    fireEvent.click(screen.getByRole("button", { name: "Go C" }));
    await waitFor(() => expect(mockApi.apiGet).toHaveBeenCalledWith("/api/resumes/res-c"));
    fireEvent.click(screen.getByRole("button", { name: "Go D" }));
    await waitFor(() => expect(mockApi.apiGet).toHaveBeenCalledWith("/api/resumes/res-d"));

    await act(async () => {
      reqD.resolve(makeResumeRow("res-d", "Newest Resume D"));
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByTestId("ctx-title").textContent).toBe("Newest Resume D"));

    await act(async () => {
      reqC.reject(Object.assign(new Error("Stale 500"), { status: 500 }));
      await Promise.resolve();
    });
    expect(screen.getByTestId("ctx-title").textContent).toBe("Newest Resume D");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("prevents stale notifications and state updates when ResumeEditor unmounts during an edit-mode load", async () => {
    const pendingLoad = createDeferred();
    mockApi.apiGet.mockReturnValueOnce(pendingLoad.promise);

    render(
      <ToastProvider>
        <ResumeInfoProvider>
          <MemoryRouter initialEntries={["/resume/res-unmount"]}>
            <RouteSwitcher targets={[{ label: "Leave Editor", to: "/other" }]} />
            <Routes>
              <Route path="/resume/:id" element={<ResumeEditor mode="edit" />} />
              <Route path="/other" element={<div data-testid="other-page">Other Page</div>} />
            </Routes>
          </MemoryRouter>
        </ResumeInfoProvider>
      </ToastProvider>
    );

    await waitFor(() => expect(mockApi.apiGet).toHaveBeenCalledWith("/api/resumes/res-unmount"));

    // Navigate away -> ResumeEditor unmounts while global ToastProvider remains mounted
    fireEvent.click(screen.getByRole("button", { name: "Leave Editor" }));
    await waitFor(() => expect(screen.getByTestId("other-page")).toBeTruthy());

    await act(async () => {
      pendingLoad.reject(Object.assign(new Error("Late load failure"), { status: 500 }));
      await Promise.resolve();
    });

    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("handles React.StrictMode double-invocation cleanly without stale overwrite or false error toast", async () => {
    const firstStrictReq = createDeferred();
    const secondStrictReq = createDeferred();
    mockApi.apiGet
      .mockReturnValueOnce(firstStrictReq.promise)
      .mockReturnValueOnce(secondStrictReq.promise);

    render(
      <React.StrictMode>
        <ToastProvider>
          <ResumeInfoProvider>
            <MemoryRouter initialEntries={["/resume/res-strict"]}>
              <ContextProbe onUpdate={() => {}} />
              <Routes>
                <Route path="/resume/:id" element={<ResumeEditor mode="edit" />} />
              </Routes>
            </MemoryRouter>
          </ResumeInfoProvider>
        </ToastProvider>
      </React.StrictMode>
    );

    await waitFor(() => expect(mockApi.apiGet).toHaveBeenCalledTimes(2));

    // Even if the discarded first StrictMode request rejects, active loading remains clean with no error toast
    await act(async () => {
      firstStrictReq.reject(Object.assign(new Error("Discarded StrictMode failure"), { status: 500 }));
      await Promise.resolve();
    });
    expect(screen.getByTestId("ctx-loading").textContent).toBe("true");
    expect(screen.queryByRole("alert")).toBeNull();

    // Active second request resolves cleanly
    await act(async () => {
      secondStrictReq.resolve(makeResumeRow("res-strict", "StrictMode Resume"));
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByTestId("ctx-title").textContent).toBe("StrictMode Resume"));
    expect(screen.getByTestId("ctx-loading").textContent).toBe("false");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("App — one-time legacy resume_draft cleanup", () => {
  it("removes obsolete resume_draft on mount without touching other localStorage keys or crashing when storage throws", async () => {
    localStorage.setItem("resume_draft", JSON.stringify({ id: "old-1", profilePhoto: "data:image/png;base64,AAAA" }));
    localStorage.setItem("sb-auth-token", "keep-me");

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<App />}>
            <Route index element={<div>Home</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(localStorage.getItem("resume_draft")).toBeNull());
    expect(localStorage.getItem("sb-auth-token")).toBe("keep-me");

    // Verify throwing localStorage does not break rendering on a fresh module load
    cleanup();
    const removeSpy = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("SecurityError");
    });
    vi.resetModules();
    const { default: FreshApp } = await import("../App.jsx");
    expect(() =>
      render(
        <MemoryRouter initialEntries={["/"]}>
          <Routes>
            <Route path="/" element={<FreshApp />}>
              <Route index element={<div>Safe Home</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      )
    ).not.toThrow();
    expect(screen.getByText("Safe Home")).toBeTruthy();
    removeSpy.mockRestore();
  });
});
