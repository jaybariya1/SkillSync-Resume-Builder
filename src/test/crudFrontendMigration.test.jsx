import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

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
import { ResumeInfoProvider } from "../context/ResumeInfoContext.jsx";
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
