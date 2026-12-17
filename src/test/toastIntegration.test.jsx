import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, cleanup } from "@testing-library/react";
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
