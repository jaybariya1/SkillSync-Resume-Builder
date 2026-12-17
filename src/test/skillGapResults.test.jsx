import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import ScoreRing from "../components/skill-gap/ScoreRing";
import SkillBar from "../components/skill-gap/SkillBar";
import SkillBreakdownChart from "../components/skill-gap/SkillBreakdownChart";
import RoadmapPhase from "../components/skill-gap/RoadmapPhase";
import ResultsView from "../components/skill-gap/ResultsView";
import { filterAndSortResumes } from "../lib/dashboardUtils";

const mockSupabase = vi.hoisted(() => ({
  getUser: vi.fn(),
  signOut: vi.fn(),
  from: vi.fn(),
}));

const mockLoadAnalyses = vi.hoisted(() => vi.fn());
const mockLoadAnalysisById = vi.hoisted(() => vi.fn());
const mockDeleteAnalysis = vi.hoisted(() => vi.fn());
const mockListResumes = vi.hoisted(() => vi.fn());
const mockCreateResume = vi.hoisted(() => vi.fn());
const mockDeleteResume = vi.hoisted(() => vi.fn());

vi.mock("../lib/supabaseClient", () => ({
  supabase: {
    auth: {
      getUser: (...args) => mockSupabase.getUser(...args),
      signOut: (...args) => mockSupabase.signOut(...args),
    },
    from: (...args) => mockSupabase.from(...args),
  },
}));

vi.mock("../context/AuthContext.jsx", () => ({
  useAuth: () => ({
    user: { id: "u-1", email: "dev@example.com", user_metadata: { full_name: "Dev User" } },
    profile: { id: "u-1", email: "dev@example.com", full_name: "Dev User", avatar_url: null },
    loading: false,
  }),
}));

vi.mock("../services/skillGapAnalyzer", () => ({
  loadSkillGapAnalyses: (...args) => mockLoadAnalyses(...args),
  loadSkillGapAnalysisById: (...args) => mockLoadAnalysisById(...args),
  deleteSkillGapAnalysis: (...args) => mockDeleteAnalysis(...args),
}));

vi.mock("../services/resumeApi", () => ({
  listResumes: (...args) => mockListResumes(...args),
  createResume: (...args) => mockCreateResume(...args),
  deleteResume: (...args) => mockDeleteResume(...args),
}));

import Dashboard from "../pages/Dashboard.jsx";
import SkillGapDetail from "../pages/SkillGapDetail.jsx";
import SkillGapAnalyzer from "../pages/SkillGapAnalyzer.jsx";
import { ToastProvider } from "../components/ui/toast.jsx";

const SAMPLE_ANALYSIS = {
  id: "sg-1",
  job_title: "Full Stack Engineer",
  candidate_name: "Dev User",
  candidate_role: "Frontend Engineer",
  match_score: 67,
  matched_skills: ["React", "TypeScript", "SQL", "Git"],
  missing_skills: [
    { skill: "Kubernetes", priority: "high" },
    { skill: "Docker", priority: "high" },
    { skill: "Redis", priority: "medium" },
    { skill: "GraphQL", priority: "low" },
  ],
  jd_required_skills: ["React", "TypeScript", "Kubernetes", "Docker"],
  strengths: ["Strong React and TypeScript foundations"],
  weaknesses: ["Limited container orchestration experience"],
  overall_assessment: "Solid frontend base with clear backend DevOps gaps.",
  roadmap: [
    {
      phase: 1,
      title: "Containers & Orchestration",
      items: [
        { type: "course", action: "Complete Docker fundamentals", time: "1 week", resource: "Docker Docs" },
        { type: "project", action: "Deploy a multi-service app", time: "2 weeks", resource: "" },
      ],
    },
  ],
  resume_tips: ["Quantify frontend performance improvements"],
  created_at: "2026-05-07T00:00:00Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.getUser.mockResolvedValue({ data: { user: { id: "u-1", email: "dev@example.com" } } });
  mockSupabase.signOut.mockResolvedValue({ error: null });
  mockLoadAnalyses.mockResolvedValue([SAMPLE_ANALYSIS]);
});

afterEach(() => {
  cleanup();
});

// ─── 1. Shared Skill Gap Components & Honest Breakdown Chart ──────────────────
describe("Shared Skill Gap components", () => {
  it("computes honest skill breakdown strictly from actual matched and missing priority counts", () => {
    const { container } = render(
      <SkillBreakdownChart
        matchedSkills={SAMPLE_ANALYSIS.matched_skills}
        missingSkills={SAMPLE_ANALYSIS.missing_skills}
      />
    );

    expect(container.textContent).toContain("4 / 8");
    expect(container.querySelector('[data-count-for="matched"]').textContent).toBe("4");
    expect(container.querySelector('[data-count-for="high"]').textContent).toBe("2");
    expect(container.querySelector('[data-count-for="medium"]').textContent).toBe("1");
    expect(container.querySelector('[data-count-for="low"]').textContent).toBe("1");
    // No synthetic radar axes
    expect(container.textContent).not.toContain("Leadership");
    expect(container.textContent).not.toContain("Soft Skills");
    expect(container.textContent).not.toContain("Communication");
  });

  it("handles missing priority metadata and empty data gracefully in SkillBreakdownChart, ScoreRing, SkillBar, and RoadmapPhase", () => {
    const { container: c1 } = render(
      <SkillBreakdownChart matchedSkills={["React"]} missingSkills={["Go", { skill: "Rust" }]} />
    );
    expect(c1.querySelector('[data-count-for="matched"]').textContent).toBe("1");
    expect(c1.querySelector('[data-count-for="missing"]').textContent).toBe("2");
    cleanup();

    const { container: c2 } = render(<SkillBreakdownChart matchedSkills={[]} missingSkills={[]} />);
    expect(c2.textContent).toContain("No data");
    cleanup();

    const { container: c3 } = render(<ScoreRing score={140} />);
    expect(c3.textContent).toContain("100%");
    cleanup();

    const { container: c4 } = render(<SkillBar skill={{ skill: "Docker" }} type="missing" />);
    expect(c4.textContent).toContain("Docker");
    cleanup();

    const onToggle = vi.fn();
    render(<RoadmapPhase phase={{ phase: 1, title: "Basics", items: [] }} isOpen onToggle={onToggle} />);
    expect(screen.getByText(/no tasks listed for this phase/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button"));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("renders ResultsView tabs (Overview, Skills, Roadmap, AI Tips) and handles partial/empty analysis safely", async () => {
    const onReset = vi.fn();
    render(<ResultsView result={SAMPLE_ANALYSIS} showHeader onReset={onReset} />);

    expect(screen.getByText("Analysis Results")).toBeTruthy();
    expect(screen.getByText("Full Stack Engineer")).toBeTruthy();
    expect(screen.getByTestId("skill-breakdown-chart")).toBeTruthy();
    expect(screen.getAllByText("Strong React and TypeScript foundations").length).toBeGreaterThan(0);

    // Skills tab (AnimatePresence mode="wait" transitions asynchronously)
    fireEvent.click(screen.getByRole("button", { name: /skills/i }));
    expect(await screen.findByText("Kubernetes")).toBeTruthy();
    expect(screen.getByText("GraphQL")).toBeTruthy();

    // Roadmap tab
    fireEvent.click(screen.getByRole("button", { name: /roadmap/i }));
    expect(await screen.findByText("Containers & Orchestration")).toBeTruthy();
    expect(screen.getByText("Complete Docker fundamentals")).toBeTruthy();

    // Tips tab
    fireEvent.click(screen.getByRole("button", { name: /ai tips/i }));
    expect(await screen.findByText("Quantify frontend performance improvements")).toBeTruthy();

    // Reset button works
    fireEvent.click(screen.getByRole("button", { name: /new analysis/i }));
    expect(onReset).toHaveBeenCalledTimes(1);
    cleanup();

    // Empty/partial result renders without throwing
    render(<ResultsView result={{}} />);
    expect(screen.getByText(/no strengths recorded/i)).toBeTruthy();
    expect(screen.getByText(/no employer requirements extracted/i)).toBeTruthy();
  });

  it("renders shared ResultsView consistently inside SkillGapDetail", async () => {
    mockSupabase.from.mockReturnValue({
      select: vi.fn(() => {
        const chain = {
          eq: vi.fn(() => chain),
          single: vi.fn().mockResolvedValue({ data: SAMPLE_ANALYSIS, error: null }),
        };
        return chain;
      }),
    });

    mockLoadAnalysisById.mockResolvedValueOnce(SAMPLE_ANALYSIS);

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/skill-gap/sg-1"]}>
          <Routes>
            <Route path="/skill-gap/:id" element={<SkillGapDetail />} />
            <Route path="/skill-gap" element={<div data-testid="new-analysis-route">New Analysis Route</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("skill-breakdown-chart")).toBeTruthy();
    });
    expect(screen.getByText("67%")).toBeTruthy();

    // Shared AppHeader renders with Skill Gap active, AccountMenu, and working New Analysis action
    const primaryNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(primaryNav).getByRole("link", { name: /skill gap/i }).getAttribute("aria-current")).toBe("page");
    expect(within(primaryNav).getByRole("link", { name: /dashboard/i }).getAttribute("aria-current")).toBeNull();
    expect(screen.getAllByRole("button", { name: /account menu for dev user/i })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: /new analysis/i }));
    await waitFor(() => {
      expect(screen.getByTestId("new-analysis-route")).toBeTruthy();
    });
  });
});

// ─── 2. Dashboard Filters, History, Open & Export, and Clean Sign-Out ─────────
describe("Dashboard filters, History scroll, Open & Export, and sign-out", () => {
  const RESUMES = [
    { id: "r1", title: "Older Sidebar", template_id: "sidebar", updated_at: "2026-01-10T00:00:00Z", content: {} },
    { id: "r2", title: "Newest Classic", template_id: "modern", updated_at: "2026-06-01T00:00:00Z", content: {} },
    { id: "r3", title: "Mid Academic", template_id: "academic", updated_at: "2026-03-15T00:00:00Z", content: {} },
  ];

  it("filterAndSortResumes supports All, Recently Updated, and By Template without mutating input", () => {
    const originalIds = RESUMES.map((r) => r.id);

    const all = filterAndSortResumes(RESUMES, { filterMode: "all" });
    expect(all.map((r) => r.id)).toEqual(["r1", "r2", "r3"]);

    const recent = filterAndSortResumes(RESUMES, { filterMode: "recent" });
    expect(recent.map((r) => r.id)).toEqual(["r2", "r3", "r1"]);

    const byTemplate = filterAndSortResumes(RESUMES, { filterMode: "template" });
    // Academic < Classic < Executive
    expect(byTemplate.map((r) => r.id)).toEqual(["r3", "r2", "r1"]);

    // Original array untouched
    expect(RESUMES.map((r) => r.id)).toEqual(originalIds);
  });

  it("wires All Resumes dropdown, History smooth scroll, Open & Export navigation, and clean sign-out", async () => {
    const removeItemSpy = vi.spyOn(Storage.prototype, "removeItem");
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    mockListResumes.mockResolvedValue(RESUMES);

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/resume/:id" element={<div>Resume Editor Route</div>} />
            <Route path="/" element={<div>Home Route</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Older Sidebar")).toBeTruthy();
    });

    // ResumeCard shows "Open & Export" instead of "Download PDF"
    expect(screen.queryByText("Download PDF")).toBeNull();
    const openExportButtons = screen.getAllByRole("button", { name: /open & export/i });
    expect(openExportButtons.length).toBe(3);

    // Filter dropdown: switch to "By Template"
    fireEvent.click(screen.getByRole("button", { name: /all resumes/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /by template/i }));
    const headingsAfterTemplateSort = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent)
      .filter((t) => ["Older Sidebar", "Newest Classic", "Mid Academic"].includes(t));
    expect(headingsAfterTemplateSort).toEqual(["Mid Academic", "Newest Classic", "Older Sidebar"]);

    // History button scrolls smoothly to Skill Gap Analyses section
    fireEvent.click(screen.getByRole("button", { name: /^history$/i }));
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });

    // Sign out via shared AppHeader AccountMenu does NOT touch stale auth_session / auth_user keys
    const accountTrigger = screen.getByRole("button", { name: /account menu for dev user/i });
    fireEvent.pointerDown(accountTrigger, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: /sign out/i }));
    await waitFor(() => {
      expect(screen.getByText("Home Route")).toBeTruthy();
    });
    expect(mockSupabase.signOut).toHaveBeenCalledTimes(1);
    expect(removeItemSpy).not.toHaveBeenCalledWith("auth_session");
    expect(removeItemSpy).not.toHaveBeenCalledWith("auth_user");
  });

  it("navigates across Dashboard, SkillGapAnalyzer, and SkillGapDetail via shared AppHeader without duplicate nav or account controls", async () => {
    mockListResumes.mockResolvedValue(RESUMES);
    mockLoadAnalysisById.mockResolvedValue(SAMPLE_ANALYSIS);

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/skill-gap" element={<SkillGapAnalyzer />} />
            <Route path="/skill-gap/:id" element={<SkillGapDetail />} />
            <Route path="/resume/new" element={<div data-testid="new-resume-route">New Resume</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText("Older Sidebar")).toBeTruthy());

    // Dashboard: single shared header, Dashboard active, single AccountMenu
    expect(document.querySelectorAll('[data-slot="app-header"]')).toHaveLength(1);
    expect(screen.getAllByRole("navigation", { name: "Primary navigation" })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: /skillsync ai/i })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /account menu for dev user/i })).toHaveLength(1);
    const dashNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(dashNav).getByRole("link", { name: /dashboard/i }).getAttribute("aria-current")).toBe("page");
    expect(within(dashNav).getByRole("link", { name: /skill gap/i }).getAttribute("aria-current")).toBeNull();

    // Navigate to SkillGapAnalyzer via shared AppHeader Skill Gap link
    fireEvent.click(within(dashNav).getByRole("link", { name: /skill gap/i }));
    await waitFor(() => expect(screen.getByText("Skill Gap Analyzer")).toBeTruthy());
    expect(document.querySelectorAll('[data-slot="app-header"]')).toHaveLength(1);
    expect(screen.getAllByRole("navigation", { name: "Primary navigation" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /account menu for dev user/i })).toHaveLength(1);
    const sgNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(sgNav).getByRole("link", { name: /skill gap/i }).getAttribute("aria-current")).toBe("page");
    expect(within(sgNav).getByRole("link", { name: /dashboard/i }).getAttribute("aria-current")).toBeNull();

    // Navigate back to Dashboard via shared AppHeader Dashboard link, then open SkillGapDetail
    fireEvent.click(within(sgNav).getByRole("link", { name: /dashboard/i }));
    await waitFor(() => expect(screen.getByText("Full Stack Engineer")).toBeTruthy());
    fireEvent.click(screen.getByText("Full Stack Engineer"));

    await waitFor(() => expect(screen.getByTestId("skill-breakdown-chart")).toBeTruthy());
    const detailNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(detailNav).getByRole("link", { name: /skill gap/i }).getAttribute("aria-current")).toBe("page");
    expect(screen.getAllByRole("button", { name: /account menu for dev user/i })).toHaveLength(1);
  });

  it("navigates to /resume/:id when clicking Open & Export on a ResumeCard", async () => {
    mockListResumes.mockResolvedValueOnce([RESUMES[0]]);

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/resume/:id" element={<div>Resume Editor Route</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Older Sidebar")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /open & export/i }));
    await waitFor(() => {
      expect(screen.getByText("Resume Editor Route")).toBeTruthy();
    });
  });
});
