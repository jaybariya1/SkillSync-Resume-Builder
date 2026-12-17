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
  function EditorHarness({ mode = "create" }) {
    const [resumeData, setResumeData] = useState({
      id: null,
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
          setResumeData,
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
