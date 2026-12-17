import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";

const mockAuthState = vi.hoisted(() => ({
  value: {
    user: null,
    profile: null,
    loading: false,
    isRecovery: false,
    clearRecovery: vi.fn(),
  },
}));

const mockSignOut = vi.hoisted(() => vi.fn());

const mockExportState = vi.hoisted(() => ({
  handleExport: vi.fn(),
  exporting: null,
}));

vi.mock("../hooks/useExport", () => ({
  useExport: () => ({
    handleExport: (...args) => mockExportState.handleExport(...args),
    exporting: mockExportState.exporting,
  }),
}));

vi.mock("../context/AuthContext.jsx", () => ({
  useAuth: () => mockAuthState.value,
}));

vi.mock("../lib/supabaseClient.js", () => ({
  supabase: {
    auth: {
      signOut: (...args) => mockSignOut(...args),
      signInWithPassword: vi.fn(),
      signUp: vi.fn(),
      signInWithOAuth: vi.fn(),
      resetPasswordForEmail: vi.fn(),
      updateUser: vi.fn(),
    },
  },
}));

import Header from "../pages/home/Header.jsx";
import ResumeEditor from "../components/resume/ResumeEditor.jsx";
import Auth from "../auth/Auth.jsx";
import ResetPassword from "../auth/ResetPassword.jsx";
import { ResumeInfoContext } from "../context/ResumeInfoContext.jsx";
import { ToastProvider } from "../components/ui/toast.jsx";

function openRadixMenu(trigger) {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
}

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.clearAllMocks();
  globalThis.ResizeObserver = MockResizeObserver;
  mockSignOut.mockResolvedValue({ error: null });
  mockExportState.handleExport = vi.fn();
  mockExportState.exporting = null;
  mockAuthState.value = {
    user: {
      id: "u-1",
      email: "ada@example.com",
      user_metadata: { full_name: "Ada Metadata" },
    },
    profile: {
      id: "u-1",
      email: "ada@example.com",
      full_name: "Ada Lovelace",
      avatar_url: null,
    },
    loading: false,
    isRecovery: false,
    clearRecovery: vi.fn(),
  };
});

afterEach(() => {
  cleanup();
});

// ─── 1. ResumeEditor AccountMenu Integration ──────────────────────────────────
describe("ResumeEditor — AccountMenu integration & toolbar preservation", () => {
  function EditorHarness({ mode = "create", initialId = null, onDataChange }) {
    const [resumeData, setResumeData] = useState({
      id: initialId,
      title: "Staff Resume",
      sectionTitles: {},
      stepOrder: [1, 2, 3, 4, 5],
      firstName: "Ada",
      lastName: "Lovelace",
      email: "ada@example.com",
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
    });
    const updateResumeData = (updater) => {
      setResumeData((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        onDataChange?.(next);
        return next;
      });
    };
    const [inputFields, setInputFields] = useState({
      linkedin: false,
      github: false,
      portfolio: false,
      website: false,
    });
    const [isGenerating, setIsGenerating] = useState(false);

    return (
      <ResumeInfoContext.Provider
        value={{
          resumeData,
          setResumeData: updateResumeData,
          inputFields,
          setInputFields,
          isGenerating,
          setIsGenerating,
          saveResume: vi.fn().mockResolvedValue("res-1"),
          loadResumeById: vi.fn(),
          loading: false,
          clearDraft: vi.fn(),
        }}
      >
        <ResumeEditor mode={mode} />
      </ResumeInfoContext.Provider>
    );
  }

  it("renders approved AccountMenu inside ResumeEditor toolbar, preserves all toolbar controls, and signs out to /auth", async () => {
    const { container } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/resume/new"]}>
          <Routes>
            <Route path="/resume/new" element={<EditorHarness mode="create" />} />
            <Route path="/dashboard" element={<div data-testid="dashboard-route">Dashboard</div>} />
            <Route path="/auth" element={<div data-testid="auth-route">Auth Page</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    // Must NOT introduce AppHeader inside ResumeEditor
    expect(container.querySelector('[data-slot="app-header"]')).toBeNull();

    // Existing specialized toolbar controls remain intact
    expect(screen.getByRole("button", { name: /staff resume/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^edit$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^customize$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^preview$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /download/i })).toBeTruthy();

    // Single approved AccountMenu trigger renders with displayName
    const accountTriggers = container.querySelectorAll('[data-slot="account-menu-trigger"]');
    expect(accountTriggers).toHaveLength(1);
    const trigger = screen.getByRole("button", { name: /ada lovelace/i });

    // Open AccountMenu and verify Sign out redirects to /auth
    openRadixMenu(trigger);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: /dashboard/i })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: /skill gap/i })).toBeTruthy();

    fireEvent.click(within(menu).getByRole("menuitem", { name: /sign out/i }));
    await waitFor(() => expect(screen.getByTestId("auth-route")).toBeTruthy());
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it("navigates to /dashboard from ResumeEditor AccountMenu", async () => {
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/resume/new"]}>
          <Routes>
            <Route path="/resume/new" element={<EditorHarness mode="create" />} />
            <Route path="/dashboard" element={<div data-testid="dashboard-route">Dashboard</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    openRadixMenu(screen.getByRole("button", { name: /ada lovelace/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /dashboard/i }));
    await waitFor(() => expect(screen.getByTestId("dashboard-route")).toBeTruthy());
  });

  it("renders Export dropdown via Radix DropdownMenu with keyboard navigation, Escape focus restoration, export actions, and disabled/loading states", async () => {
    const { rerender } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/resume/new"]}>
          <Routes>
            <Route path="/resume/new" element={<EditorHarness mode="create" />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    const exportTrigger = screen.getByRole("button", { name: /download resume/i });
    expect(exportTrigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(exportTrigger.getAttribute("aria-expanded")).toBe("false");

    // 1. Keyboard open (Enter) -> menu opens with all 3 formats and zero empty description <p> tags
    exportTrigger.focus();
    fireEvent.keyDown(exportTrigger, { key: "Enter" });
    const menu = await screen.findByRole("menu");
    expect(exportTrigger.getAttribute("aria-expanded")).toBe("true");

    const pdfItem = within(menu).getByRole("menuitem", { name: /download as pdf/i });
    const docxItem = within(menu).getByRole("menuitem", { name: /download as docx/i });
    const txtItem = within(menu).getByRole("menuitem", { name: /download as txt/i });
    expect(menu.querySelectorAll("p")).toHaveLength(0);
    expect(menu.textContent).not.toContain("undefined");

    // 2. Arrow-key navigation moves focus between menu items
    await waitFor(() => expect(document.activeElement).toBe(pdfItem));
    fireEvent.keyDown(pdfItem, { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement).toBe(docxItem));
    fireEvent.keyDown(docxItem, { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement).toBe(txtItem));

    // 3. Escape closes menu and restores focus to trigger
    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(exportTrigger.getAttribute("aria-expanded")).toBe("false");
    await waitFor(() => expect(document.activeElement).toBe(exportTrigger));

    // 4. Pointer open + select triggers handleExport for the chosen format
    openRadixMenu(exportTrigger);
    const reopenedMenu = await screen.findByRole("menu");
    fireEvent.click(within(reopenedMenu).getByRole("menuitem", { name: /download as docx/i }));
    expect(mockExportState.handleExport).toHaveBeenCalledWith("docx");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    // 5. Loading / disabled state disables all export items and updates trigger accessible name
    mockExportState.exporting = "docx";
    rerender(
      <ToastProvider>
        <MemoryRouter initialEntries={["/resume/new"]}>
          <Routes>
            <Route path="/resume/new" element={<EditorHarness mode="create" />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    const loadingTrigger = screen.getByRole("button", { name: /download resume \(exporting docx\)/i });
    openRadixMenu(loadingTrigger);
    const loadingMenu = await screen.findByRole("menu");
    const items = within(loadingMenu).getAllByRole("menuitem");
    expect(items).toHaveLength(3);
    for (const item of items) {
      expect(item.getAttribute("aria-disabled")).toBe("true");
    }
  });

  it("provides accessible SectionCard collapse/expand, SectionTitleEditor edit/reset, drag reordering, and clean Customize view without TemplatePicker", async () => {
    let latestData = null;

    const { container } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/resume/res-1"]}>
          <Routes>
            <Route
              path="/resume/:id"
              element={
                <EditorHarness
                  mode="edit"
                  initialId="res-1"
                  onDataChange={(next) => {
                    latestData = next;
                  }}
                />
              }
            />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    // Dead TemplatePicker drawer must not be rendered
    expect(screen.queryByText(/choose template/i)).toBeNull();

    // 1. SectionCard collapse/expand button has accessible name, type="button", aria-expanded, aria-controls, and focus styling
    const collapseBtn = screen.getByRole("button", { name: /collapse professional summary section/i });
    expect(collapseBtn.getAttribute("type")).toBe("button");
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("true");
    const panelId = collapseBtn.getAttribute("aria-controls");
    expect(panelId).toBe("section-panel-summary");
    expect(container.querySelector(`#${panelId}`)).toBeTruthy();
    expect(collapseBtn.className).toContain("focus-visible:ring-2");

    // Keyboard/button activation collapses and expands cleanly
    collapseBtn.focus();
    fireEvent.click(collapseBtn);
    const expandBtn = screen.getByRole("button", { name: /expand professional summary section/i });
    expect(expandBtn.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector(`#${panelId}`)).toBeNull();

    fireEvent.click(expandBtn);
    expect(
      screen.getByRole("button", { name: /collapse professional summary section/i }).getAttribute("aria-expanded")
    ).toBe("true");
    expect(container.querySelector(`#${panelId}`)).toBeTruthy();

    // 2. SectionTitleEditor edit & reset buttons have accessible names, type="button", focus-visible visibility, and accessible input
    const editTitleBtn = screen.getByRole("button", { name: /edit professional summary section title/i });
    expect(editTitleBtn.getAttribute("type")).toBe("button");
    expect(editTitleBtn.className).toContain("focus-visible:opacity-100");
    expect(editTitleBtn.className).toContain("focus-visible:ring-2");

    fireEvent.click(editTitleBtn);
    const titleInput = screen.getByLabelText(/edit professional summary section title/i);
    fireEvent.change(titleInput, { target: { value: "Career Overview" } });
    fireEvent.keyDown(titleInput, { key: "Enter" });

    expect(screen.getByText("Career Overview")).toBeTruthy();
    expect(latestData?.sectionTitles?.[1]).toBe("Career Overview");

    const resetTitleBtn = screen.getByRole("button", {
      name: /reset career overview section title to professional summary/i,
    });
    expect(resetTitleBtn.getAttribute("type")).toBe("button");
    expect(resetTitleBtn.className).toContain("focus-visible:opacity-100");
    fireEvent.click(resetTitleBtn);

    expect(
      screen.getByRole("button", { name: /edit professional summary section title/i })
    ).toBeTruthy();
    expect(screen.queryByText("Career Overview")).toBeNull();
    expect(latestData?.sectionTitles?.[1]).toBeUndefined();

    // 3. Drag-and-drop reordering of middle sections remains intact
    const sectionCards = container.querySelectorAll("[data-section-card]");
    expect(sectionCards.length).toBe(7);
    const summaryDragHandle = sectionCards[1].querySelector('[draggable="true"]');
    const experienceCard = sectionCards[2];
    fireEvent.dragStart(summaryDragHandle, { dataTransfer: { effectAllowed: "" } });
    fireEvent.dragOver(experienceCard);
    fireEvent.drop(experienceCard);
    fireEvent.dragEnd(summaryDragHandle);
    expect(latestData?.stepOrder).toEqual([2, 1, 3, 4, 5]);

    // 4. Switching to Customize view still works cleanly without TemplatePicker
    fireEvent.click(screen.getByRole("button", { name: /^customize$/i }));
    expect(screen.getByText(/template & colors/i)).toBeTruthy();
  }, 15000);
});

// ─── 2. Landing Header Hardening ──────────────────────────────────────────────
describe("Landing Header — auth loading, authenticated/unauthenticated states & mobile menu", () => {
  function renderHeader(initialRoute = "/") {
    return render(
      <ToastProvider>
        <MemoryRouter initialEntries={[initialRoute]}>
          <Routes>
            <Route path="/" element={<Header />} />
            <Route path="/dashboard" element={<div data-testid="dashboard-route">Dashboard Page</div>} />
            <Route path="/auth" element={<div data-testid="auth-route">Auth Page</div>} />
            <Route path="/resume/new" element={<div data-testid="new-resume-route">New Resume Page</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );
  }

  it("does not flash unauthenticated CTAs while auth is loading", () => {
    mockAuthState.value = { user: null, profile: null, loading: true };
    const { container } = renderHeader();

    expect(screen.getByRole("link", { name: /skillsync ai/i }).getAttribute("href")).toBe("/");
    expect(container.querySelector('[data-slot="header-auth-loading"]')).toBeTruthy();
    expect(screen.queryByRole("button", { name: /sign in/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /get started/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /dashboard/i })).toBeNull();
    expect(container.querySelector('[data-slot="account-menu-trigger"]')).toBeNull();
  });

  it("renders public anchors and Sign In / Get Started for unauthenticated users after loading", async () => {
    mockAuthState.value = { user: null, profile: null, loading: false };
    renderHeader();

    const mainNav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(mainNav).getByRole("link", { name: /features/i }).getAttribute("href")).toBe("#features");
    expect(within(mainNav).getByRole("link", { name: /how it works/i }).getAttribute("href")).toBe("#how-it-works");
    expect(within(mainNav).queryByRole("link", { name: /dashboard/i })).toBeNull();

    expect(screen.getByRole("button", { name: /sign in/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /get started/i }));
    await waitFor(() => expect(screen.getByTestId("auth-route")).toBeTruthy());
  });

  it("renders client-side Dashboard Link, Create Resume, and single AccountMenu for authenticated users", async () => {
    const { container } = renderHeader();

    expect(container.querySelectorAll('[data-slot="account-menu-trigger"]')).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /sign in/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /get started/i })).toBeNull();

    const mainNav = screen.getByRole("navigation", { name: "Main navigation" });
    const dashboardLink = within(mainNav).getByRole("link", { name: /dashboard/i });
    expect(dashboardLink.getAttribute("href")).toBe("/dashboard");

    // Client-side SPA navigation via React Router Link
    fireEvent.click(dashboardLink);
    await waitFor(() => expect(screen.getByTestId("dashboard-route")).toBeTruthy());
  });

  it("handles accessible mobile menu open/close, Escape focus restoration, anchor dismissal, and route-change dismissal", async () => {
    function RouteJumper() {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => navigate("/resume/new")}>
          Jump To Resume
        </button>
      );
    }

    const { container } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/"]}>
          <Header />
          <RouteJumper />
          <Routes>
            <Route path="/" element={<div data-testid="home-route">Home</div>} />
            <Route path="/dashboard" element={<div data-testid="dashboard-route">Dashboard</div>} />
            <Route path="/resume/new" element={<div data-testid="new-resume-route">New Resume</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    const trigger = screen.getByRole("button", { name: /open navigation menu/i });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    const controlsId = trigger.getAttribute("aria-controls");
    expect(controlsId).toBeTruthy();

    // Open mobile menu
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(controlsId)).toBeTruthy();

    const mobileNav = screen.getByRole("navigation", { name: "Mobile navigation" });
    const mobileFeaturesLink = within(mobileNav).getByRole("link", { name: /features/i });
    expect(document.activeElement).toBe(mobileFeaturesLink);

    // AccountMenu is NOT duplicated in the mobile panel
    expect(container.querySelectorAll('[data-slot="account-menu-trigger"]')).toHaveLength(1);

    // Escape closes mobile menu and restores focus to trigger
    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).toBeNull();
    expect(document.activeElement).toBe(trigger);

    // Selecting an anchor closes mobile menu
    fireEvent.click(trigger);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Mobile navigation" })).getByRole("link", { name: /how it works/i }));
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    // Programmatic route navigation closes mobile menu
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Jump To Resume" }));
    await waitFor(() => expect(screen.getByTestId("new-resume-route")).toBeTruthy());
    await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));
  });
});

// ─── 3. Auth & ResetPassword BrandLogo Reuse ──────────────────────────────────
describe("Auth and ResetPassword — BrandLogo integration & workflow preservation", () => {
  it("renders BrandLogo in Auth header and navigates home without breaking auth form", async () => {
    render(
      <MemoryRouter initialEntries={["/auth"]}>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/" element={<div data-testid="home-route">Home Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    const logoLink = screen.getByRole("link", { name: /skillsync ai/i });
    expect(logoLink.getAttribute("href")).toBe("/");
    expect(screen.getByRole("heading", { name: /welcome back/i })).toBeTruthy();

    fireEvent.click(logoLink);
    await waitFor(() => expect(screen.getByTestId("home-route")).toBeTruthy());
  });

  it("renders BrandLogo in ResetPassword header while preserving recovery form", async () => {
    render(
      <MemoryRouter initialEntries={["/reset-password"]}>
        <Routes>
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/" element={<div data-testid="home-route">Home Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    const logoLink = screen.getByRole("link", { name: /skillsync ai/i });
    expect(logoLink.getAttribute("href")).toBe("/");
    expect(screen.getByRole("heading", { name: /set a new password/i })).toBeTruthy();

    fireEvent.click(logoLink);
    await waitFor(() => expect(screen.getByTestId("home-route")).toBeTruthy());
  });
});
