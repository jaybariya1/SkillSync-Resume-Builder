import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, cleanup, act } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";

const mockResumeApi = vi.hoisted(() => ({
  listResumes: vi.fn(),
  getResumeById: vi.fn(),
  createResume: vi.fn(),
  deleteResume: vi.fn(),
}));

const mockSkillGapApi = vi.hoisted(() => ({
  loadSkillGapAnalyses: vi.fn(),
  loadSkillGapAnalysisById: vi.fn(),
  deleteSkillGapAnalysis: vi.fn(),
}));

vi.mock("../services/resumeApi", () => ({
  listResumes: (...args) => mockResumeApi.listResumes(...args),
  getResumeById: (...args) => mockResumeApi.getResumeById(...args),
  createResume: (...args) => mockResumeApi.createResume(...args),
  deleteResume: (...args) => mockResumeApi.deleteResume(...args),
}));

vi.mock("../services/skillGapAnalyzer", () => ({
  loadSkillGapAnalyses: (...args) => mockSkillGapApi.loadSkillGapAnalyses(...args),
  loadSkillGapAnalysisById: (...args) => mockSkillGapApi.loadSkillGapAnalysisById(...args),
  deleteSkillGapAnalysis: (...args) => mockSkillGapApi.deleteSkillGapAnalysis(...args),
}));

vi.mock("../lib/supabaseClient", () => ({
  supabase: {
    auth: {
      signOut: vi.fn().mockResolvedValue({ error: null }),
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

import App from "../App.jsx";
import Dashboard from "../pages/Dashboard.jsx";
import SkillGapDetail from "../pages/SkillGapDetail.jsx";
import { useToast } from "../components/ui/toast.jsx";
import { ApiError } from "../services/apiClient";

const SAMPLE_RESUME = {
  id: "00000000-0000-4000-8000-000000000001",
  title: "Principal Engineer Resume",
  full_name: "Ada Lovelace",
  role: "Principal Engineer",
  email: "ada@example.com",
  template_id: "modern",
  accent_color: "#c2410c",
  step_order: [1, 2, 3, 4, 5],
  section_titles: {},
  hide_skill_level: false,
  profile_photo: null,
  profile_photo_url: null,
  updated_at: "2026-06-01T00:00:00Z",
  content: { summary: "Distributed systems architect" },
};

const SAMPLE_ANALYSIS = {
  id: "sg-42",
  job_title: "Staff Backend Engineer",
  candidate_name: "Ada Lovelace",
  candidate_role: "Backend Engineer",
  match_score: 84,
  matched_skills: ["Node.js", "PostgreSQL"],
  missing_skills: [{ skill: "Kubernetes", priority: "high" }],
  jd_required_skills: ["Node.js", "PostgreSQL", "Kubernetes"],
  strengths: ["Strong API architecture"],
  weaknesses: ["Limited cluster ops"],
  overall_assessment: "Strong fit with minor infrastructure gap.",
  roadmap: [],
  resume_tips: ["Highlight system throughput metrics"],
  created_at: "2026-06-01T00:00:00Z",
};

let alertSpy;

beforeEach(() => {
  vi.clearAllMocks();
  alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
  mockSkillGapApi.loadSkillGapAnalyses.mockResolvedValue([]);
});

afterEach(() => {
  alertSpy.mockRestore();
  cleanup();
});

describe("Global ToastProvider integration in App", () => {
  it("provides a single global ToastProvider and ToastViewport to routed pages without local providers", () => {
    function RouteProbe() {
      const { toast } = useToast();
      const navigate = useNavigate();
      return (
        <div>
          <button
            type="button"
            onClick={() =>
              toast({
                variant: "info",
                title: "Workspace synced",
                description: "Your latest changes are ready.",
              })
            }
          >
            Trigger Info Toast
          </button>
          <button type="button" onClick={() => navigate("/other")}>
            Go To Other Route
          </button>
        </div>
      );
    }

    render(
      <MemoryRouter initialEntries={["/start"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/start" element={<RouteProbe />} />
            <Route path="/other" element={<div>Other Route View</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    // Exactly one global Notifications region exists
    expect(screen.getAllByRole("region", { name: "Notifications" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Trigger Info Toast" }));
    const toastEl = screen.getByRole("status");
    expect(toastEl.getAttribute("data-variant")).toBe("info");
    expect(toastEl.textContent).toContain("Workspace synced");

    // Notification remains mounted across route transitions inside App
    fireEvent.click(screen.getByRole("button", { name: "Go To Other Route" }));
    expect(screen.getByText("Other Route View")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Workspace synced");
    expect(screen.getAllByRole("region", { name: "Notifications" })).toHaveLength(1);
  });
});

describe("Dashboard toast notifications (replacing window.alert)", () => {
  it("shows a destructive toast without calling window.alert when deleting a resume fails, then succeeds with a success toast on retry", async () => {
    let serverRows = [SAMPLE_RESUME];
    mockResumeApi.listResumes.mockImplementation(() =>
      Promise.resolve({
        items: [...serverRows],
        pagination: { limit: 12, offset: 0, total: serverRows.length, hasMore: false },
      })
    );
    mockResumeApi.deleteResume
      .mockRejectedValueOnce(new Error("Server error"))
      .mockImplementationOnce(async () => {
        serverRows = [];
        return { id: SAMPLE_RESUME.id, deleted: true };
      });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/dashboard" element={<Dashboard />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Principal Engineer Resume")).toBeTruthy());

    // 1. Delete fails -> destructive toast, no window.alert, card remains and confirmation resets
    fireEvent.click(screen.getByRole("button", { name: /delete resume/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm delete\?/i }));

    const errorToast = await screen.findByRole("alert");
    expect(errorToast.getAttribute("data-variant")).toBe("destructive");
    expect(errorToast.textContent).toContain("Could not delete resume");
    expect(errorToast.textContent).toContain("Please try again.");
    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByText("Principal Engineer Resume")).toBeTruthy();

    // 2. Retry delete succeeds -> success toast, no window.alert, resume removed
    fireEvent.click(screen.getByRole("button", { name: /delete resume/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm delete\?/i }));

    const successToast = await screen.findByRole("status");
    expect(successToast.getAttribute("data-variant")).toBe("success");
    expect(successToast.textContent).toContain("Resume deleted");
    expect(alertSpy).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText("Principal Engineer Resume")).toBeNull());
  });

  it("does not dispatch success or error toasts if Dashboard unmounts before resume deletion settles", async () => {
    mockResumeApi.listResumes.mockResolvedValue({
      items: [SAMPLE_RESUME],
      pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
    });

    // 1. Unmount Dashboard (by navigating within App so global ToastProvider stays mounted) before delete resolves
    let resolveDelete;
    mockResumeApi.deleteResume.mockImplementationOnce(
      () => new Promise((resolve) => { resolveDelete = resolve; })
    );

    const { unmount: unmountFirst } = render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/skill-gap" element={<div data-testid="skill-gap-other">Skill Gap Route</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Principal Engineer Resume")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /delete resume/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm delete\?/i }));
    expect(mockResumeApi.deleteResume).toHaveBeenCalledWith(SAMPLE_RESUME.id);

    // Navigate away -> Dashboard unmounts while App's global ToastProvider remains mounted
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    fireEvent.click(within(nav).getByRole("link", { name: /skill gap/i }));
    await waitFor(() => expect(screen.getByTestId("skill-gap-other")).toBeTruthy());

    await act(async () => {
      resolveDelete({ id: SAMPLE_RESUME.id, deleted: true });
      await Promise.resolve();
    });

    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    unmountFirst();

    // 2. Unmount Dashboard before delete rejects -> no destructive toast dispatched
    let rejectDelete;
    mockResumeApi.deleteResume.mockImplementationOnce(
      () => new Promise((_, reject) => { rejectDelete = reject; })
    );

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/skill-gap" element={<div data-testid="skill-gap-other-2">Skill Gap Route</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Principal Engineer Resume")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /delete resume/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm delete\?/i }));

    const nav2 = screen.getByRole("navigation", { name: "Primary navigation" });
    fireEvent.click(within(nav2).getByRole("link", { name: /skill gap/i }));
    await waitFor(() => expect(screen.getByTestId("skill-gap-other-2")).toBeTruthy());

    await act(async () => {
      rejectDelete(new Error("Late delete failure"));
      await Promise.resolve();
    });

    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows a destructive toast on duplication failure (with safe fallback) and a success toast on duplication success", async () => {
    const copiedResume = {
      ...SAMPLE_RESUME,
      id: "00000000-0000-4000-8000-000000000099",
      title: "Principal Engineer Resume (Copy)",
    };

    mockResumeApi.listResumes
      .mockResolvedValueOnce({
        items: [SAMPLE_RESUME],
        pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
      })
      .mockResolvedValueOnce({
        items: [copiedResume, SAMPLE_RESUME],
        pagination: { limit: 12, offset: 0, total: 2, hasMore: false },
      });

    mockResumeApi.getResumeById
      .mockRejectedValueOnce(new Error("Resume fetch failed"))
      .mockRejectedValueOnce(new Error("Internal SQL error\n at query (pg.js:42)"))
      .mockResolvedValueOnce(SAMPLE_RESUME);
    mockResumeApi.createResume.mockResolvedValueOnce(copiedResume);

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/dashboard" element={<Dashboard />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Principal Engineer Resume")).toBeTruthy());

    // 1. Safe user-facing failure message is shown in a single destructive toast (no inline Retry banner)
    fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));
    const errorToast = await screen.findByRole("alert");
    expect(errorToast.getAttribute("data-variant")).toBe("destructive");
    expect(errorToast.textContent).toContain("Could not duplicate resume");
    expect(errorToast.textContent).toContain("Resume fetch failed");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(alertSpy).not.toHaveBeenCalled();

    // Dismiss first toast before testing unsafe multiline/stack fallback
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByRole("alert")).toBeNull();

    // 2. Stack-like multiline error falls back to generic safe description
    fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));
    const fallbackToast = await screen.findByRole("alert");
    expect(fallbackToast.getAttribute("data-variant")).toBe("destructive");
    expect(fallbackToast.textContent).toContain("Could not duplicate resume");
    expect(fallbackToast.textContent).toContain("Please try again.");
    expect(fallbackToast.textContent).not.toContain("pg.js");

    // 3. Successful duplication shows exactly one success toast and refreshes from server
    fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));
    const successToast = await screen.findByRole("status");
    expect(successToast.getAttribute("data-variant")).toBe("success");
    expect(successToast.textContent).toContain("Resume duplicated");
    expect(successToast.textContent).toContain("A copy of your resume has been created.");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    await waitFor(() => expect(screen.getByText("Principal Engineer Resume (Copy)")).toBeTruthy());
  });

  it("does not call createResume or dispatch toasts if Dashboard unmounts while getResumeById is in flight", async () => {
    mockResumeApi.listResumes.mockResolvedValue({
      items: [SAMPLE_RESUME],
      pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
    });

    // 1. Unmount before getResumeById resolves -> must not proceed to createResume or toast
    let resolveGet;
    mockResumeApi.getResumeById.mockImplementationOnce(
      () => new Promise((resolve) => { resolveGet = resolve; })
    );

    const { unmount: unmountFirst } = render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/skill-gap" element={<div data-testid="skill-gap-dup-1">Skill Gap Route</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Principal Engineer Resume")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));
    expect(mockResumeApi.getResumeById).toHaveBeenCalledWith(SAMPLE_RESUME.id);

    const nav1 = screen.getByRole("navigation", { name: "Primary navigation" });
    fireEvent.click(within(nav1).getByRole("link", { name: /skill gap/i }));
    await waitFor(() => expect(screen.getByTestId("skill-gap-dup-1")).toBeTruthy());

    await act(async () => {
      resolveGet(SAMPLE_RESUME);
      await Promise.resolve();
    });

    expect(mockResumeApi.createResume).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    unmountFirst();

    // 2. Unmount before getResumeById rejects -> must not dispatch destructive toast
    let rejectGet;
    mockResumeApi.getResumeById.mockImplementationOnce(
      () => new Promise((_, reject) => { rejectGet = reject; })
    );

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/skill-gap" element={<div data-testid="skill-gap-dup-2">Skill Gap Route</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Principal Engineer Resume")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));

    const nav2 = screen.getByRole("navigation", { name: "Primary navigation" });
    fireEvent.click(within(nav2).getByRole("link", { name: /skill gap/i }));
    await waitFor(() => expect(screen.getByTestId("skill-gap-dup-2")).toBeTruthy());

    await act(async () => {
      rejectGet(new Error("Late getResumeById failure"));
      await Promise.resolve();
    });

    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("does not update state or dispatch toasts if Dashboard unmounts while createResume is in flight", async () => {
    const copiedResume = {
      ...SAMPLE_RESUME,
      id: "00000000-0000-4000-8000-000000000099",
      title: "Principal Engineer Resume (Copy)",
    };

    mockResumeApi.listResumes.mockResolvedValue({
      items: [SAMPLE_RESUME],
      pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
    });

    // 1. Unmount before createResume resolves -> no refresh, no success toast
    let resolveCreate;
    mockResumeApi.getResumeById.mockResolvedValueOnce(SAMPLE_RESUME);
    mockResumeApi.createResume.mockImplementationOnce(
      () => new Promise((resolve) => { resolveCreate = resolve; })
    );

    const { unmount: unmountFirst } = render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/skill-gap" element={<div data-testid="skill-gap-create-1">Skill Gap Route</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Principal Engineer Resume")).toBeTruthy());
    const listCallsBeforeCreate = mockResumeApi.listResumes.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));
    await waitFor(() => expect(mockResumeApi.createResume).toHaveBeenCalledTimes(1));

    const nav1 = screen.getByRole("navigation", { name: "Primary navigation" });
    fireEvent.click(within(nav1).getByRole("link", { name: /skill gap/i }));
    await waitFor(() => expect(screen.getByTestId("skill-gap-create-1")).toBeTruthy());

    await act(async () => {
      resolveCreate(copiedResume);
      await Promise.resolve();
    });

    expect(mockResumeApi.listResumes).toHaveBeenCalledTimes(listCallsBeforeCreate);
    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    unmountFirst();

    // 2. Unmount before createResume rejects -> no destructive toast
    let rejectCreate;
    mockResumeApi.getResumeById.mockResolvedValueOnce(SAMPLE_RESUME);
    mockResumeApi.createResume.mockImplementationOnce(
      () => new Promise((_, reject) => { rejectCreate = reject; })
    );

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/skill-gap" element={<div data-testid="skill-gap-create-2">Skill Gap Route</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Principal Engineer Resume")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));
    await waitFor(() => expect(mockResumeApi.createResume).toHaveBeenCalledTimes(2));

    const nav2 = screen.getByRole("navigation", { name: "Primary navigation" });
    fireEvent.click(within(nav2).getByRole("link", { name: /skill gap/i }));
    await waitFor(() => expect(screen.getByTestId("skill-gap-create-2")).toBeTruthy());

    await act(async () => {
      rejectCreate(new Error("Late createResume failure"));
      await Promise.resolve();
    });

    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("blocks arbitrary internal, CORS, DB, runtime, and unknown-code error messages and applies stage-specific fallbacks", async () => {
    mockResumeApi.listResumes.mockResolvedValue({
      items: [SAMPLE_RESUME],
      pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/dashboard" element={<Dashboard />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Principal Engineer Resume")).toBeTruthy());

    // Fetch-stage unmapped errors must use the static fetch fallback and never leak raw text
    const fetchStageCases = [
      {
        error: new Error("connect ECONNREFUSED 127.0.0.1:5432"),
        forbidden: ["ECONNREFUSED", "127.0.0.1", "5432"],
      },
      {
        error: new ApiError("Origin not allowed by CORS: https://app.example.com", {
          status: 403,
          code: "CORS_FORBIDDEN",
        }),
        forbidden: ["CORS", "app.example.com"],
      },
      {
        error: new ApiError('relation "public.resumes" does not exist', {
          status: 500,
          code: "UNMAPPED_PG_CODE",
        }),
        forbidden: ["relation", "public.resumes"],
      },
      {
        error: new Error("Internal SQL error\n at query (pg.js:42)"),
        forbidden: ["Internal SQL", "pg.js"],
      },
      {
        error: new Error("Some unexpected plain fetch failure"),
        forbidden: ["Some unexpected plain fetch failure"],
      },
    ];

    for (const { error, forbidden } of fetchStageCases) {
      mockResumeApi.getResumeById.mockRejectedValueOnce(error);
      fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));

      const toastEl = await screen.findByRole("alert");
      expect(toastEl.getAttribute("data-variant")).toBe("destructive");
      expect(toastEl.textContent).toContain("Could not duplicate resume");
      expect(toastEl.textContent).toContain("Resume fetch failed. Please try again.");
      for (const secret of forbidden) {
        expect(toastEl.textContent).not.toContain(secret);
      }

      fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
      expect(screen.queryByRole("alert")).toBeNull();
    }

    // Create-stage unmapped errors must use the static create fallback ("Please try again.")
    // and never expose raw error text or the fetch-stage message.
    const createStageCases = [
      {
        error: new Error("duplicate key value violates unique constraint"),
        forbidden: ["duplicate key", "unique constraint", "Resume fetch failed"],
      },
      {
        error: new ApiError("pgbouncer pool exhausted on db-primary-01", {
          status: 502,
          code: "DB_ERROR",
        }),
        forbidden: ["pgbouncer", "db-primary-01", "Resume fetch failed"],
      },
      {
        error: new TypeError("Cannot read properties of null (reading 'id')"),
        forbidden: ["Cannot read properties", "Resume fetch failed"],
      },
      {
        error: new ApiError("Upstream proxy timeout 10.0.0.5", {
          status: 504,
          code: "UNKNOWN_PROXY_CODE",
        }),
        forbidden: ["Upstream proxy", "10.0.0.5", "Resume fetch failed"],
      },
    ];

    for (const { error, forbidden } of createStageCases) {
      mockResumeApi.getResumeById.mockResolvedValueOnce(SAMPLE_RESUME);
      mockResumeApi.createResume.mockRejectedValueOnce(error);
      fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));

      const toastEl = await screen.findByRole("alert");
      expect(toastEl.getAttribute("data-variant")).toBe("destructive");
      expect(toastEl.textContent).toContain("Could not duplicate resume");
      expect(toastEl.textContent).toContain("Please try again.");
      for (const secret of forbidden) {
        expect(toastEl.textContent).not.toContain(secret);
      }

      fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
      expect(screen.queryByRole("alert")).toBeNull();
    }
  });

  it("maps trusted API error codes and HTTP 401 responses to static user-facing copy without echoing raw error text", async () => {
    mockResumeApi.listResumes.mockResolvedValue({
      items: [SAMPLE_RESUME],
      pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/dashboard" element={<Dashboard />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("Principal Engineer Resume")).toBeTruthy());

    const mappedCases = [
      {
        stage: "fetch",
        error: new ApiError("Malformed Authorization header. Expected: Bearer <token>", {
          status: 401,
          code: "AUTH_MALFORMED_HEADER",
        }),
        expected: "Your session has expired. Please sign in again.",
        forbidden: ["Authorization", "Bearer"],
      },
      {
        stage: "fetch",
        error: new ApiError("JWT secret mismatch on verifier", {
          status: 401,
          code: "UNMAPPED_401_CODE",
        }),
        expected: "Your session has expired. Please sign in again.",
        forbidden: ["JWT secret", "verifier"],
      },
      {
        stage: "fetch",
        error: new ApiError("getaddrinfo EAI_AGAIN internal-api.local", {
          status: 0,
          code: "NETWORK_ERROR",
        }),
        expected: "Unable to reach the server. Please check your connection and try again.",
        forbidden: ["EAI_AGAIN", "internal-api.local"],
      },
      {
        stage: "fetch",
        error: new ApiError("AbortSignal reason: internal timeout", {
          status: 0,
          code: "REQUEST_ABORTED",
        }),
        expected: "Request was cancelled. Please try again.",
        forbidden: ["AbortSignal"],
      },
      {
        stage: "fetch",
        error: new ApiError("Row missing in public.resumes", {
          status: 404,
          code: "RESUME_NOT_FOUND",
        }),
        expected: "This resume could not be found. Refresh the page and try again.",
        forbidden: ["public.resumes"],
      },
      {
        stage: "create",
        error: new ApiError("NoSuchKey bucket=resume-photos/u-1/x.png", {
          status: 400,
          code: "PHOTO_NOT_FOUND",
        }),
        expected:
          "The resume's profile photo is no longer available. Open the resume to update it and try again.",
        forbidden: ["NoSuchKey", "resume-photos/u-1"],
      },
      {
        stage: "create",
        error: new ApiError("RLS policy violation for uid=u-1", {
          status: 403,
          code: "FORBIDDEN",
        }),
        expected: "You do not have permission to duplicate this resume.",
        forbidden: ["RLS policy", "uid=u-1"],
      },
      {
        stage: "fetch",
        error: new ApiError("Redis limiter exceeded key=user:u-1", {
          status: 429,
          code: "RATE_LIMIT_EXCEEDED",
        }),
        expected: "Too many requests. Please wait a moment and try again.",
        forbidden: ["Redis", "user:u-1"],
      },
      {
        stage: "create",
        error: new ApiError("entity.too.large: 4194305 bytes", {
          status: 413,
          code: "PAYLOAD_TOO_LARGE",
        }),
        expected: "This resume is too large to duplicate right now.",
        forbidden: ["entity.too.large", "4194305"],
      },
      {
        stage: "create",
        error: new ApiError("ZodError at content.skills.0.level", {
          status: 400,
          code: "VALIDATION_ERROR",
        }),
        expected:
          "This resume could not be duplicated due to invalid data. Open it to review and try again.",
        forbidden: ["ZodError", "content.skills"],
      },
      {
        stage: "create",
        error: new ApiError("Supabase Storage upstream 503", {
          status: 502,
          code: "STORAGE_ERROR",
        }),
        expected: "Profile photo storage is temporarily unavailable. Please try again.",
        forbidden: ["Supabase", "upstream 503"],
      },
    ];

    for (const { stage, error, expected, forbidden } of mappedCases) {
      if (stage === "fetch") {
        mockResumeApi.getResumeById.mockRejectedValueOnce(error);
      } else {
        mockResumeApi.getResumeById.mockResolvedValueOnce(SAMPLE_RESUME);
        mockResumeApi.createResume.mockRejectedValueOnce(error);
      }

      fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));

      const toastEl = await screen.findByRole("alert");
      expect(toastEl.getAttribute("data-variant")).toBe("destructive");
      expect(toastEl.textContent).toContain("Could not duplicate resume");
      expect(toastEl.textContent).toContain(expected);
      for (const secret of forbidden) {
        expect(toastEl.textContent).not.toContain(secret);
      }

      fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
      expect(screen.queryByRole("alert")).toBeNull();
    }
  });
});

describe("SkillGapDetail toast notifications & persistence across navigation", () => {
  it("shows a destructive toast without calling window.alert when analysis deletion fails and preserves retry", async () => {
    mockSkillGapApi.loadSkillGapAnalysisById.mockResolvedValueOnce(SAMPLE_ANALYSIS);
    mockSkillGapApi.deleteSkillGapAnalysis.mockRejectedValueOnce(new Error("Delete failed"));

    render(
      <MemoryRouter initialEntries={["/skill-gap/sg-42"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/skill-gap/:id" element={<SkillGapDetail />} />
            <Route path="/dashboard" element={<div>Dashboard Route</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText("Staff Backend Engineer").length).toBeGreaterThan(0));

    fireEvent.click(screen.getByTitle("Delete analysis"));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /delete analysis/i }));

    const errorToast = await screen.findByRole("alert");
    expect(errorToast.getAttribute("data-variant")).toBe("destructive");
    expect(errorToast.textContent).toContain("Could not delete analysis");
    expect(errorToast.textContent).toContain("Please try again.");
    expect(alertSpy).not.toHaveBeenCalled();

    // Remains on detail page and resets confirm state so user can retry
    expect(screen.queryByText("Dashboard Route")).toBeNull();
    expect(screen.getByTitle("Delete analysis")).toBeTruthy();
  });

  it("preserves the success toast after deleting an analysis and navigating to Dashboard, and allows dismissing it", async () => {
    mockSkillGapApi.loadSkillGapAnalysisById.mockResolvedValueOnce(SAMPLE_ANALYSIS);
    mockSkillGapApi.deleteSkillGapAnalysis.mockResolvedValueOnce({ id: "sg-42", deleted: true });
    mockResumeApi.listResumes.mockResolvedValueOnce({
      items: [],
      pagination: { limit: 12, offset: 0, total: 0, hasMore: false },
    });

    render(
      <MemoryRouter initialEntries={["/skill-gap/sg-42"]}>
        <Routes>
          <Route element={<App />}>
            <Route path="/skill-gap/:id" element={<SkillGapDetail />} />
            <Route path="/dashboard" element={<Dashboard />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText("Staff Backend Engineer").length).toBeGreaterThan(0));

    fireEvent.click(screen.getByTitle("Delete analysis"));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /delete analysis/i }));

    // Navigates to Dashboard while keeping the global success toast visible
    await waitFor(() => expect(screen.getByText(/My Resumes/i)).toBeTruthy());
    const successToast = screen.getByRole("status");
    expect(successToast.getAttribute("data-variant")).toBe("success");
    expect(successToast.textContent).toContain("Analysis deleted");
    expect(alertSpy).not.toHaveBeenCalled();
    expect(mockSkillGapApi.deleteSkillGapAnalysis).toHaveBeenCalledWith("sg-42");

    // Toast remains dismissible on the destination route
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByRole("status")).toBeNull();
  });
});
