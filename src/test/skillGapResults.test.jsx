import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within, cleanup, act } from "@testing-library/react";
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

  it("ScoreRing enforces accessible role='img', clamps boundaries, handles invalid/missing values, and uses semantic tokens + reduced motion", () => {
    const cases = [
      { input: 82, expected: "82%", tone: "strong" },
      { input: 75, expected: "75%", tone: "strong" },
      { input: 50, expected: "50%", tone: "moderate" },
      { input: 49, expected: "49%", tone: "low" },
      { input: 0, expected: "0%", tone: "low" },
      { input: -25, expected: "0%", tone: "low" },
      { input: 140, expected: "100%", tone: "strong" },
      { input: undefined, expected: "0%", tone: "low" },
      { input: null, expected: "0%", tone: "low" },
      { input: "", expected: "0%", tone: "low" },
      { input: "not-a-number", expected: "0%", tone: "low" },
      { input: Number.NaN, expected: "0%", tone: "low" },
      { input: Number.POSITIVE_INFINITY, expected: "0%", tone: "low" },
    ];

    for (const { input, expected, tone } of cases) {
      const { container } = render(<ScoreRing score={input} />);
      const svg = screen.getByRole("img", { name: `Match score ${expected}` });
      expect(svg.getAttribute("data-tone")).toBe(tone);

      const arc = container.querySelector('[data-slot="score-ring-arc"]');
      expect(arc.getAttribute("aria-hidden")).toBe("true");
      expect(arc.getAttribute("class")).toContain("motion-reduce:transition-none");
      expect(arc.getAttribute("stroke")).toMatch(/^var\(--/);

      const textEl = container.querySelector("text");
      expect(textEl.textContent).toBe(expected);
      expect(textEl.getAttribute("aria-hidden")).toBe("true");
      expect(textEl.getAttribute("fill")).toMatch(/^var\(--/);
      cleanup();
    }
  });

  it("SkillBreakdownChart keeps legend/bar color parity for unspecified gaps, exposes accessible summary, and handles empty data", () => {
    const { container } = render(
      <SkillBreakdownChart
        matchedSkills={["React", "Node.js"]}
        missingSkills={[
          { skill: "Kubernetes", priority: "high" },
          { skill: "Redis", priority: "medium" },
          { skill: "GraphQL", priority: "low" },
          { skill: "Terraform" },
        ]}
      />
    );

    const chartImg = screen.getByRole("img", {
      name: /skill breakdown: 2 of 6 skills matched, 1 high priority gap, 1 medium priority gap, 1 low priority gap, 1 other gaps/i,
    });
    expect(chartImg).toBeTruthy();

    for (const key of ["matched", "high", "medium", "low", "unspecified"]) {
      const seg = container.querySelector(`[data-segment="${key}"]`);
      const dot = container.querySelector(`[data-legend-dot="${key}"]`);
      expect(seg).toBeTruthy();
      expect(dot).toBeTruthy();
      expect(seg.getAttribute("aria-hidden")).toBe("true");
      expect(dot.getAttribute("aria-hidden")).toBe("true");
      const segBg = seg.className.split(/\s+/).find((c) => c.startsWith("bg-"));
      const dotBg = dot.className.split(/\s+/).find((c) => c.startsWith("bg-"));
      expect(segBg).toBeTruthy();
      expect(segBg).toBe(dotBg);
    }

    cleanup();

    // Empty / zero-data behavior
    const empty = render(<SkillBreakdownChart matchedSkills={[]} missingSkills={[]} />);
    expect(empty.container.textContent).toContain("No data");
    expect(
      screen.getByRole("img", { name: /skill breakdown: no skill data available/i })
    ).toBeTruthy();
    expect(empty.container.querySelectorAll("[data-segment]").length).toBe(0);
  });

  it("SkillBar communicates priority clearly, wraps long labels, renders optional reason, handles unknown priority, and respects reduced motion", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    try {
      const longSkillName = "Distributed Systems Architecture and Multi-Region Kubernetes Orchestration";
      const { container } = render(
        <div>
          <SkillBar
            skill={{
              skill: longSkillName,
              priority: "high",
              reason: "Required for high-availability production deployments.",
            }}
            type="missing_high"
            delay={400}
          />
          <SkillBar
            skill={{ skill: "Redis Caching", priority: "urgent", reason: "   " }}
            type="missing"
            delay={400}
          />
          <SkillBar skill="TypeScript" type="matched" delay={400} />
        </div>
      );

      // Long skill label renders without fixed w-32 clipping
      const longLabel = screen.getByText(longSkillName);
      expect(longLabel.className).toContain("break-words");
      expect(longLabel.className).not.toContain("w-32");

      // Priority badge clarifies priority level (not mastery percentage)
      expect(screen.getByText("High priority")).toBeTruthy();
      expect(screen.getByText("Required for high-availability production deployments.")).toBeTruthy();

      // Unknown priority does not fabricate a priority badge, whitespace-only reason is omitted
      expect(screen.getByText("Redis Caching")).toBeTruthy();
      expect(screen.queryByText(/urgent/i)).toBeNull();
      expect(container.querySelectorAll('[data-slot="skill-bar-reason"]')).toHaveLength(1);

      // Decorative icons are hidden from assistive technology
      const icons = container.querySelectorAll("svg");
      expect(icons.length).toBe(3);
      icons.forEach((svg) => expect(svg.getAttribute("aria-hidden")).toBe("true"));

      // Under prefers-reduced-motion: reduce, bar fills immediately (ignoring 400ms delay) and disables transition
      const fills = container.querySelectorAll('[data-slot="skill-bar-fill"]');
      expect(fills[0].style.width).toBe("80%");
      expect(fills[1].style.width).toBe("55%");
      expect(fills[2].style.width).toBe("100%");
      fills.forEach((fill) => expect(fill.className).toContain("motion-reduce:transition-none"));
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("RoadmapPhase implements accessible accordion ARIA, collapsed hiding, focus rings, decorative icons, and empty state", () => {
    const onToggle = vi.fn();
    const phase = {
      phase: 2,
      title: "Cloud Infrastructure",
      items: [{ type: "course", action: "Learn Terraform modules", time: "1 week", resource: "HashiCorp Learn" }],
    };

    const { container, rerender } = render(
      <RoadmapPhase phase={phase} isOpen={false} onToggle={onToggle} />
    );

    const trigger = screen.getByRole("button", { name: /cloud infrastructure/i });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.className).toContain("focus-visible:ring-2");
    expect(trigger.className).toContain("focus-visible:ring-ring");

    const controlsId = trigger.getAttribute("aria-controls");
    expect(controlsId).toBeTruthy();
    // Collapsed content is not exposed in DOM/accessibility tree
    expect(document.getElementById(controlsId)).toBeNull();
    expect(screen.queryByText("Learn Terraform modules")).toBeNull();

    // Trigger calls onToggle
    fireEvent.click(trigger);
    expect(onToggle).toHaveBeenCalledTimes(1);

    // Expanded state links trigger -> content region via aria-controls & aria-labelledby
    rerender(<RoadmapPhase phase={phase} isOpen={true} onToggle={onToggle} />);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const region = document.getElementById(controlsId);
    expect(region).toBeTruthy();
    expect(region.getAttribute("role")).toBe("region");
    expect(region.getAttribute("aria-labelledby")).toBe(trigger.id);
    expect(screen.getByText("Learn Terraform modules")).toBeTruthy();

    // All decorative SVGs are aria-hidden
    const svgs = container.querySelectorAll("svg");
    expect(svgs.length).toBeGreaterThanOrEqual(3);
    svgs.forEach((svg) => expect(svg.getAttribute("aria-hidden")).toBe("true"));

    // Empty phase preserves exact message
    rerender(<RoadmapPhase phase={{ phase: 3, title: "Empty Phase", items: [] }} isOpen={true} onToggle={onToggle} />);
    expect(screen.getByText("No tasks listed for this phase.")).toBeTruthy();
  });

  it("RoadmapPhase renders genuine external links only for valid http/https URLs, rejects unsafe schemes, wraps long text, and respects reduced motion", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    try {
      const longAction =
        "Architect and benchmark a fault-tolerant distributed caching layer with automatic failover and observability dashboards";
      const longResourceUrl =
        "https://docs.example.com/engineering/distributed-systems/multi-region-caching-architecture-guide";

      const { container } = render(
        <RoadmapPhase
          isOpen={true}
          onToggle={vi.fn()}
          phase={{
            phase: 1,
            title: "Production Readiness",
            items: [
              { type: "course", action: longAction, time: "2 weeks", resource: longResourceUrl },
              { type: "project", action: "HTTP resource test", time: "3 days", resource: "http://example.org/docs" },
              { type: "course", action: "Plain resource label", time: "1 week", resource: "Docker Official Documentation" },
              { type: "project", action: "Unsafe JS URL", resource: "javascript:alert(1)" },
              { type: "project", action: "Unsafe Data URL", resource: "data:text/html,<script>alert(1)</script>" },
              { type: "project", action: "Unsafe VBScript URL", resource: "vbscript:msgbox(1)" },
              { type: "course", action: "Missing resource", resource: "   " },
            ],
          }}
        />
      );

      // Reduced-motion container renders without height animation wrapper
      const content = container.querySelector('[data-slot="roadmap-phase-content"]');
      expect(content.getAttribute("data-reduced-motion")).toBe("true");

      // Only the two valid https/http URLs become genuine <a> links with safe security attributes
      const links = screen.getAllByRole("link");
      expect(links).toHaveLength(2);
      expect(links[0].getAttribute("href")).toBe(longResourceUrl);
      expect(links[0].getAttribute("target")).toBe("_blank");
      expect(links[0].getAttribute("rel")).toBe("noopener noreferrer");
      expect(links[0].textContent).toContain("opens in a new tab");
      expect(links[0].className).toContain("break-all");

      expect(links[1].getAttribute("href")).toBe("http://example.org/docs");
      expect(links[1].getAttribute("target")).toBe("_blank");
      expect(links[1].getAttribute("rel")).toBe("noopener noreferrer");

      // Plain text and rejected unsafe schemes render as plain text without external-link icons
      const plainResources = container.querySelectorAll('[data-slot="roadmap-resource-text"]');
      expect(plainResources).toHaveLength(4);
      const plainTexts = Array.from(plainResources).map((el) => el.textContent);
      expect(plainTexts).toContain("Docker Official Documentation");
      expect(plainTexts).toContain("javascript:alert(1)");
      expect(plainTexts).toContain("data:text/html,<script>alert(1)</script>");
      expect(plainTexts).toContain("vbscript:msgbox(1)");
      plainResources.forEach((el) => {
        expect(el.closest("a")).toBeNull();
        expect(el.querySelector("svg")).toBeNull();
      });

      // Long task description wraps cleanly
      const actionEl = screen.getByText(longAction);
      expect(actionEl.className).toContain("break-words");
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("renders ResultsView Radix Tabs (Overview, Skills, Roadmap, AI Tips), enforces accessible semantics, and handles partial/empty analysis safely", async () => {
    const activateTab = (tab) => {
      fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
      fireEvent.click(tab);
    };

    const onReset = vi.fn();
    const { container } = render(<ResultsView result={SAMPLE_ANALYSIS} showHeader onReset={onReset} />);

    expect(screen.getByText("Analysis Results")).toBeTruthy();
    expect(screen.getByText("Full Stack Engineer")).toBeTruthy();
    expect(screen.getByTestId("skill-breakdown-chart")).toBeTruthy();
    expect(screen.getAllByText("Strong React and TypeScript foundations").length).toBeGreaterThan(0);

    // Accessible Radix tablist & tabs with visible labels across all viewports (no hidden sm:inline)
    const tablist = screen.getByRole("tablist", { name: /analysis sections/i });
    expect(tablist).toBeTruthy();
    const overviewTab = screen.getByRole("tab", { name: /overview/i });
    const skillsTab = screen.getByRole("tab", { name: /skills/i });
    const roadmapTab = screen.getByRole("tab", { name: /roadmap/i });
    const tipsTab = screen.getByRole("tab", { name: /ai tips/i });

    for (const tab of [overviewTab, skillsTab, roadmapTab, tipsTab]) {
      const labelSpan = tab.querySelector("span");
      expect(labelSpan?.className || "").not.toContain("hidden");
    }

    // Default selected tab & trigger-to-panel linkage
    expect(overviewTab.getAttribute("aria-selected")).toBe("true");
    expect(skillsTab.getAttribute("aria-selected")).toBe("false");
    const overviewPanel = screen.getByRole("tabpanel");
    expect(overviewTab.getAttribute("aria-controls")).toBe(overviewPanel.id);
    expect(overviewPanel.getAttribute("aria-labelledby")).toBe(overviewTab.id);

    // Skills tab
    activateTab(skillsTab);
    expect(skillsTab.getAttribute("aria-selected")).toBe("true");
    expect(await screen.findByText("Kubernetes")).toBeTruthy();
    expect(screen.getByText("GraphQL")).toBeTruthy();

    // Roadmap tab
    activateTab(roadmapTab);
    expect(roadmapTab.getAttribute("aria-selected")).toBe("true");
    expect(await screen.findByText("Containers & Orchestration")).toBeTruthy();
    expect(screen.getByText("Complete Docker fundamentals")).toBeTruthy();

    // Tips tab
    activateTab(tipsTab);
    expect(tipsTab.getAttribute("aria-selected")).toBe("true");
    expect(await screen.findByText("Quantify frontend performance improvements")).toBeTruthy();

    // Keyboard navigation between tabs (ArrowLeft / Home / End via Radix)
    tipsTab.focus();
    fireEvent.keyDown(tipsTab, { key: "Home" });
    await waitFor(() => expect(overviewTab.getAttribute("aria-selected")).toBe("true"));
    fireEvent.keyDown(overviewTab, { key: "ArrowRight" });
    await waitFor(() => expect(skillsTab.getAttribute("aria-selected")).toBe("true"));
    fireEvent.keyDown(skillsTab, { key: "End" });
    await waitFor(() => expect(tipsTab.getAttribute("aria-selected")).toBe("true"));

    // Responsive Score Hero stacks on mobile/tablet and goes horizontal only at lg+
    const heroLayout = container.querySelector('[data-slot="results-score-hero-layout"]');
    expect(heroLayout.className).toContain("flex-col");
    expect(heroLayout.className).toContain("lg:flex-row");
    expect(heroLayout.className).not.toContain("sm:flex-row");

    // Refined Ember tokens on score hero
    const heroCard = container.querySelector('[data-slot="results-score-hero"]');
    expect(heroCard.className).toContain("bg-primary-soft/50");
    expect(heroCard.className).not.toContain("from-orange-50");

    // Reset button works
    fireEvent.click(screen.getByRole("button", { name: /new analysis/i }));
    expect(onReset).toHaveBeenCalledTimes(1);
    cleanup();

    // Empty/partial result renders without throwing and preserves empty states
    render(<ResultsView result={{}} />);
    expect(screen.queryByText("Analysis Results")).toBeNull();
    expect(screen.getByText("No data")).toBeTruthy();
    expect(screen.getByText(/no strengths recorded/i)).toBeTruthy();
    expect(screen.getByText(/no employer requirements extracted/i)).toBeTruthy();

    activateTab(screen.getByRole("tab", { name: /roadmap/i }));
    expect(screen.getByText(/no roadmap phases available for this analysis/i)).toBeTruthy();

    activateTab(screen.getByRole("tab", { name: /ai tips/i }));
    expect(screen.getByText(/no resume tips available for this analysis/i)).toBeTruthy();
  });

  it("respects prefers-reduced-motion in ResultsView without breaking content", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    try {
      const { container } = render(<ResultsView result={SAMPLE_ANALYSIS} />);
      const root = container.querySelector('[data-slot="results-view"]');
      expect(root.getAttribute("data-reduced-motion")).toBe("true");
      expect(screen.getByTestId("skill-breakdown-chart")).toBeTruthy();
      expect(screen.getByRole("tab", { name: /overview/i }).className).toContain(
        "motion-reduce:transition-none"
      );
    } finally {
      window.matchMedia = originalMatchMedia;
    }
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

// ─── 3. Task 3.6.3C6: SkillGapDetail & Dashboard History Behavioral Coverage ─
describe("SkillGapDetail — loading, 404 vs recoverable error, AlertDialog delete, safe dates & unmount", () => {
  function renderDetail(initialPath = "/skill-gap/sg-1") {
    return render(
      <ToastProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/skill-gap/:id" element={<SkillGapDetail />} />
            <Route path="/dashboard" element={<div>Dashboard Destination</div>} />
            <Route path="/skill-gap" element={<div>New Analysis Destination</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );
  }

  it("renders accessible Skeleton loading state with consistent AppHeader, then distinguishes 404 from recoverable API errors with Retry", async () => {
    let rejectFirst;
    mockLoadAnalysisById
      .mockImplementationOnce(
        () => new Promise((_, reject) => { rejectFirst = reject; })
      )
      .mockResolvedValueOnce({
        ...SAMPLE_ANALYSIS,
        created_at: "not-a-valid-date",
      });

    renderDetail("/skill-gap/sg-1");

    // Loading state renders consistent AppHeader + accessible status + Skeletons
    expect(document.querySelectorAll('[data-slot="app-header"]')).toHaveLength(1);
    const loadingRegion = screen.getByRole("status");
    expect(loadingRegion.getAttribute("aria-busy")).toBe("true");
    expect(loadingRegion.getAttribute("aria-live")).toBe("polite");
    expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);

    // Recoverable 500 error -> renders error alert + Retry (NOT not-found), keeps single AppHeader
    const serverError = Object.assign(new Error("Internal server error"), { status: 500 });
    await act(async () => {
      rejectFirst(serverError);
    });

    const alertCard = await screen.findByRole("alert");
    expect(alertCard.textContent).toMatch(/Couldn't load analysis/i);
    expect(alertCard.textContent).toMatch(/Internal server error/i);
    expect(screen.queryByText(/Analysis not found/i)).toBeNull();
    expect(document.querySelectorAll('[data-slot="app-header"]')).toHaveLength(1);

    // Retry reloads and renders the analysis safely without "Invalid Date"
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(screen.getByTestId("skill-breakdown-chart")).toBeTruthy());
    expect(screen.queryByText(/Invalid Date/i)).toBeNull();

    // Separate genuine 404 renders Not Found state (with AppHeader and no Retry button)
    cleanup();
    const notFoundErr = Object.assign(new Error("Skill gap analysis not found"), {
      status: 404,
      code: "ANALYSIS_NOT_FOUND",
    });
    mockLoadAnalysisById.mockRejectedValueOnce(notFoundErr);

    renderDetail("/skill-gap/missing-id");
    await waitFor(() => expect(screen.getByText(/Analysis not found/i)).toBeTruthy());
    expect(document.querySelectorAll('[data-slot="app-header"]')).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /back to dashboard/i }));
    await waitFor(() => expect(screen.getByText("Dashboard Destination")).toBeTruthy());
  });

  it("handles AlertDialog keyboard dismissal, prevents duplicate deletes & mid-delete closing, retains analysis on failure, and navigates on success", async () => {
    mockLoadAnalysisById.mockResolvedValueOnce({
      ...SAMPLE_ANALYSIS,
      created_at: null,
    });

    renderDetail("/skill-gap/sg-1");
    await waitFor(() => expect(screen.getByTestId("skill-breakdown-chart")).toBeTruthy());
    expect(screen.queryByText(/Invalid Date/i)).toBeNull();

    // Open AlertDialog and dismiss via Escape while idle
    fireEvent.click(screen.getByTitle("Delete analysis"));
    const dialog1 = await screen.findByRole("alertdialog");
    expect(within(dialog1).getByText(/Delete this analysis\?/i)).toBeTruthy();

    // Cancel closes dialog without calling delete API
    fireEvent.click(within(dialog1).getByRole("button", { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(mockDeleteAnalysis).not.toHaveBeenCalled();

    // Re-open, trigger pending delete, test duplicate prevention & Escape/Cancel lock, then fail
    let rejectDelete;
    mockDeleteAnalysis.mockImplementationOnce(
      () => new Promise((_, reject) => { rejectDelete = reject; })
    );

    fireEvent.click(screen.getByTitle("Delete analysis"));
    const dialog2 = await screen.findByRole("alertdialog");
    const confirmBtn = within(dialog2).getByRole("button", { name: /delete analysis/i });

    // Same-tick double-click only triggers ONE delete request
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);
    expect(mockDeleteAnalysis).toHaveBeenCalledTimes(1);
    expect(mockDeleteAnalysis).toHaveBeenCalledWith("sg-1");

    // Pending feedback visible; Cancel disabled; Escape cannot close while deleting
    await waitFor(() => {
      expect(within(dialog2).getByRole("button", { name: /deleting/i }).disabled).toBe(true);
      expect(within(dialog2).getByRole("button", { name: /cancel/i }).disabled).toBe(true);
    });
    fireEvent.keyDown(dialog2, { key: "Escape" });
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    // Reject deletion -> closes dialog, retains analysis, displays destructive error toast
    await act(async () => {
      rejectDelete(new Error("Delete failed"));
    });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Could not delete analysis"));
    expect(screen.getByTestId("skill-breakdown-chart")).toBeTruthy();
    expect(screen.queryByText("Dashboard Destination")).toBeNull();

    // Retry delete -> succeeds and navigates to /dashboard
    mockDeleteAnalysis.mockResolvedValueOnce({ id: "sg-1", deleted: true });
    fireEvent.click(screen.getByTitle("Delete analysis"));
    const dialog3 = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog3).getByRole("button", { name: /delete analysis/i }));

    await waitFor(() => expect(screen.getByText("Dashboard Destination")).toBeTruthy());
    expect(mockDeleteAnalysis).toHaveBeenCalledTimes(2);
  });

  it("cleans up safely when unmounted during in-flight load or delete requests", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    let resolveLoad;
    mockLoadAnalysisById.mockImplementationOnce(
      () => new Promise((resolve) => { resolveLoad = resolve; })
    );
    const { unmount: unmountLoad } = renderDetail("/skill-gap/sg-pending");
    unmountLoad();
    await act(async () => {
      resolveLoad(SAMPLE_ANALYSIS);
    });

    // Unmount during in-flight delete
    mockLoadAnalysisById.mockResolvedValueOnce(SAMPLE_ANALYSIS);
    let resolveDelete;
    mockDeleteAnalysis.mockImplementationOnce(
      () => new Promise((resolve) => { resolveDelete = resolve; })
    );
    const { unmount: unmountDelete } = renderDetail("/skill-gap/sg-1");
    await waitFor(() => expect(screen.getByTitle("Delete analysis")).toBeTruthy());
    fireEvent.click(screen.getByTitle("Delete analysis"));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /delete analysis/i }));
    unmountDelete();
    await act(async () => {
      resolveDelete({ id: "sg-1", deleted: true });
    });

    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });
});

describe("Dashboard Skill Gap history — semantic cards, ScoreArc clamping, loading/error/retry/empty states, stale protection & reduced motion", () => {
  function renderDashboard(strict = false) {
    const tree = (
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/skill-gap/:id" element={<div data-testid="detail-route">Analysis Detail Route</div>} />
            <Route path="/skill-gap" element={<div data-testid="analyzer-route">Analyzer Route</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );
    return render(strict ? <React.StrictMode>{tree}</React.StrictMode> : tree);
  }

  it("distinguishes loading, API error with deduplicated Retry, and empty states cleanly", async () => {
    mockListResumes.mockResolvedValue([]);
    let rejectFirstHistory;
    let resolveRetryHistory;
    mockLoadAnalyses
      .mockImplementationOnce(
        () => new Promise((_, reject) => { rejectFirstHistory = reject; })
      )
      .mockImplementationOnce(
        () => new Promise((resolve) => { resolveRetryHistory = resolve; })
      );

    renderDashboard();

    // Wait for workspace shell to load while Skill Gap history is still loading
    await waitFor(() => expect(screen.getByText("Skill Gap Analyses")).toBeTruthy());
    const loadingGrid = document.querySelector('[data-slot="skill-gap-history-loading"]');
    expect(loadingGrid).toBeTruthy();
    expect(loadingGrid.getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText(/No analyses yet/i)).toBeNull();

    // API failure renders explicit error state with Retry (NOT empty state)
    await act(async () => {
      rejectFirstHistory(new Error("History service unavailable"));
    });
    const errorCard = await screen.findByRole("alert");
    expect(errorCard.textContent).toMatch(/Couldn't load skill gap history/i);
    expect(errorCard.textContent).toMatch(/History service unavailable/i);
    expect(screen.queryByText(/No analyses yet/i)).toBeNull();

    // Same-tick double-click on Retry issues only ONE additional loadSkillGapAnalyses call
    const retryBtn = within(errorCard).getByRole("button", { name: /retry/i });
    const callsBeforeRetry = mockLoadAnalyses.mock.calls.length;
    fireEvent.click(retryBtn);
    fireEvent.click(retryBtn);
    expect(mockLoadAnalyses).toHaveBeenCalledTimes(callsBeforeRetry + 1);

    // Retry resolves to empty array -> renders EmptyState
    await act(async () => {
      resolveRetryHistory([]);
    });
    await waitFor(() => expect(screen.getByText("No analyses yet")).toBeTruthy());
    expect(screen.getByRole("button", { name: /run your first analysis/i })).toBeTruthy();
  });

  it("renders keyboard-accessible SkillGapCard buttons, clamps ScoreArc scores, handles invalid dates, and respects reduced-motion styling", async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === "(prefers-reduced-motion: reduce)" || query === "(min-width: 768px)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      mockListResumes.mockResolvedValue([]);
      mockLoadAnalyses.mockResolvedValueOnce([
        {
          ...SAMPLE_ANALYSIS,
          id: "sg-neg",
          job_title: "Negative Score Role",
          match_score: -25,
          created_at: "not-a-date",
        },
        {
          ...SAMPLE_ANALYSIS,
          id: "sg-over",
          job_title: "Over Max Role",
          match_score: 145,
          created_at: null,
        },
        {
          ...SAMPLE_ANALYSIS,
          id: "sg-nan",
          job_title: "Invalid Score Role",
          match_score: "not-a-number",
          created_at: "2026-06-02T00:00:00Z",
        },
      ]);

      renderDashboard();

      // Cards are semantic <button> elements with clamped accessible ScoreArc graphics
      const negCard = await screen.findByRole("button", { name: /Negative Score Role/i });
      const overCard = screen.getByRole("button", { name: /Over Max Role/i });
      const nanCard = screen.getByRole("button", { name: /Invalid Score Role/i });

      expect(negCard.tagName).toBe("BUTTON");
      expect(within(negCard).getByRole("img", { name: "Match score 0%" })).toBeTruthy();
      expect(within(overCard).getByRole("img", { name: "Match score 100%" })).toBeTruthy();
      expect(within(nanCard).getByRole("img", { name: "Match score 0%" })).toBeTruthy();

      // Reduced-motion utility class is present on ScoreArc progress & card
      const progressArc = negCard.querySelector('[data-slot="score-arc-progress"]');
      expect(progressArc.getAttribute("class")).toContain("motion-reduce:transition-none");
      expect(negCard.className).toContain("motion-reduce:transition-none");

      // Invalid/missing dates never render "Invalid Date"
      expect(screen.queryByText(/Invalid Date/i)).toBeNull();

      // Keyboard focus & activation (Enter / button click) navigates to /skill-gap/:id
      overCard.focus();
      expect(document.activeElement).toBe(overCard);
      fireEvent.click(overCard);
      await waitFor(() => expect(screen.getByTestId("detail-route")).toBeTruthy());
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("ignores stale history responses under React.StrictMode and cleans up safely on unmount", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockListResumes.mockResolvedValue([]);

    let resolveStale;
    let resolveFresh;
    mockLoadAnalyses
      .mockImplementationOnce(
        () => new Promise((resolve) => { resolveStale = resolve; })
      )
      .mockImplementationOnce(
        () => new Promise((resolve) => { resolveFresh = resolve; })
      );

    const { unmount } = renderDashboard(true);

    // Newer StrictMode mount request resolves first
    await act(async () => {
      resolveFresh([
        {
          ...SAMPLE_ANALYSIS,
          id: "sg-fresh",
          job_title: "Fresh History Role",
        },
      ]);
    });
    await waitFor(() => expect(screen.getByRole("button", { name: /Fresh History Role/i })).toBeTruthy());

    // Earlier stale request resolves late -> MUST NOT overwrite newer history
    await act(async () => {
      resolveStale([
        {
          ...SAMPLE_ANALYSIS,
          id: "sg-stale",
          job_title: "Stale History Role",
        },
      ]);
    });
    expect(screen.getByRole("button", { name: /Fresh History Role/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Stale History Role/i })).toBeNull();
    unmount();

    // Unmount during in-flight loadSkillGapAnalyses -> settling after unmount causes no errors
    let resolvePending;
    mockLoadAnalyses.mockImplementationOnce(
      () => new Promise((resolve) => { resolvePending = resolve; })
    );
    const { unmount: unmountPending } = renderDashboard(false);
    unmountPending();
    await act(async () => {
      resolvePending([SAMPLE_ANALYSIS]);
    });

    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });
});

describe("Dashboard Skill Gap history — real service-boundary error propagation", () => {
  it("propagates apiClient.apiGet('/api/skill-gap') failure through real loadSkillGapAnalyses() into Dashboard error, Retry recovery, and genuine empty states", async () => {
    const apiGetMock = vi.fn();
    mockListResumes.mockResolvedValue([]);

    vi.resetModules();
    vi.doUnmock("../services/skillGapAnalyzer");
    vi.doMock("../services/apiClient", async (importOriginal) => {
      const actual = await importOriginal();
      return {
        ...actual,
        apiGet: (...args) => apiGetMock(...args),
      };
    });

    try {
      const { default: RealServiceDashboard } = await import("../pages/Dashboard.jsx");
      const { ToastProvider: IsolatedToastProvider } = await import("../components/ui/toast.jsx");

      const backendFailure = Object.assign(new Error("Database temporarily unreachable"), {
        status: 503,
      });
      apiGetMock
        .mockRejectedValueOnce(backendFailure)
        .mockResolvedValueOnce([
          {
            ...SAMPLE_ANALYSIS,
            id: "sg-recovered",
            job_title: "Recovered Platform Engineer",
          },
        ])
        .mockResolvedValueOnce([]);

      const { unmount } = render(
        <IsolatedToastProvider>
          <MemoryRouter initialEntries={["/dashboard"]}>
            <Routes>
              <Route path="/dashboard" element={<RealServiceDashboard />} />
              <Route path="/skill-gap/:id" element={<div>Analysis Detail</div>} />
              <Route path="/skill-gap" element={<div>New Analysis</div>} />
            </Routes>
          </MemoryRouter>
        </IsolatedToastProvider>
      );

      // Real apiGet('/api/skill-gap') rejection propagates through real loadSkillGapAnalyses({ throwOnError: true })
      const errorAlert = await screen.findByRole("alert");
      expect(apiGetMock).toHaveBeenCalledWith("/api/skill-gap");
      expect(errorAlert.textContent).toMatch(/Couldn't load skill gap history/i);
      expect(errorAlert.textContent).toMatch(/Database temporarily unreachable/i);
      expect(screen.queryByText(/No analyses yet/i)).toBeNull();

      // Clicking Retry triggers a fresh GET /api/skill-gap and renders the recovered analysis
      fireEvent.click(within(errorAlert).getByRole("button", { name: /retry/i }));
      await waitFor(() => {
        expect(screen.getByRole("button", { name: /Recovered Platform Engineer/i })).toBeTruthy();
      });
      expect(apiGetMock).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("alert")).toBeNull();
      unmount();

      // Genuine empty response from GET /api/skill-gap renders EmptyState ("No analyses yet")
      render(
        <IsolatedToastProvider>
          <MemoryRouter initialEntries={["/dashboard"]}>
            <Routes>
              <Route path="/dashboard" element={<RealServiceDashboard />} />
              <Route path="/skill-gap" element={<div>New Analysis</div>} />
            </Routes>
          </MemoryRouter>
        </IsolatedToastProvider>
      );
      await waitFor(() => expect(screen.getByText("No analyses yet")).toBeTruthy());
      expect(screen.queryByRole("alert")).toBeNull();
      expect(apiGetMock).toHaveBeenCalledTimes(3);
    } finally {
      vi.doUnmock("../services/apiClient");
      vi.resetModules();
    }
  });
});
