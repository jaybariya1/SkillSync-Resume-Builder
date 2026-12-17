import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";

const mockSignOut = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }));

vi.mock("../context/AuthContext.jsx", () => ({
  useAuth: () => ({
    user: {
      id: "user-1",
      email: "ada@example.com",
      user_metadata: { full_name: "Ada Lovelace" },
    },
    profile: {
      id: "user-1",
      email: "ada@example.com",
      full_name: "Ada Lovelace",
      avatar_url: null,
    },
    loading: false,
  }),
}));

vi.mock("../lib/supabaseClient.js", () => ({
  supabase: {
    auth: {
      signOut: (...args) => mockSignOut(...args),
    },
  },
}));

import AppHeader from "../components/navigation/AppHeader.jsx";
import { ToastProvider } from "../components/ui/toast.jsx";

function renderAppHeader({ initialRoute = "/dashboard", headerProps = {}, extraChild } = {}) {
  function LayoutShell() {
    return (
      <>
        <AppHeader {...headerProps} />
        {extraChild}
      </>
    );
  }

  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[initialRoute]}>
        <Routes>
          <Route path="/" element={<div data-testid="home-page">Home</div>} />
          <Route
            path="/dashboard"
            element={
              <div>
                <LayoutShell />
                <div data-testid="dashboard-page">Dashboard Page</div>
              </div>
            }
          />
          <Route
            path="/skill-gap"
            element={
              <div>
                <LayoutShell />
                <div data-testid="skill-gap-page">Skill Gap Page</div>
              </div>
            }
          />
          <Route
            path="/skill-gap/:id"
            element={
              <div>
                <LayoutShell />
                <div data-testid="skill-gap-detail-page">Skill Gap Detail Page</div>
              </div>
            }
          />
          <Route
            path="/skill-gap-other"
            element={
              <div>
                <LayoutShell />
                <div data-testid="skill-gap-other-page">Other Route</div>
              </div>
            }
          />
          <Route
            path="/resume/new"
            element={
              <div>
                <LayoutShell />
                <div data-testid="resume-new-page">New Resume Page</div>
              </div>
            }
          />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("AppHeader — rendering & optional slots", () => {
  it("renders BrandLogo, primary nav links, and AccountMenu cleanly when optional props are omitted", () => {
    const { container } = renderAppHeader({ initialRoute: "/dashboard" });

    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getByRole("link", { name: /skillsync ai/i }).getAttribute("href")).toBe("/");

    const primaryNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(primaryNav).getByRole("link", { name: /dashboard/i }).getAttribute("href")).toBe("/dashboard");
    expect(within(primaryNav).getByRole("link", { name: /skill gap/i }).getAttribute("href")).toBe("/skill-gap");

    // AccountMenu trigger renders once
    expect(screen.getAllByRole("button", { name: /account menu for ada lovelace/i })).toHaveLength(1);

    // Decorative icons are hidden from assistive technology
    const navIcons = primaryNav.querySelectorAll("svg");
    expect(navIcons.length).toBe(2);
    navIcons.forEach((svg) => expect(svg.getAttribute("aria-hidden")).toBe("true"));

    // Omitted optional slots do not render empty containers
    expect(container.querySelector('[data-slot="app-header-center"]')).toBeNull();
    expect(container.querySelector('[data-slot="app-header-actions"]')).toBeNull();
    expect(container.querySelector('[data-slot="app-header-subheader"]')).toBeNull();
  });

  it("renders centerSlot, actions, and subHeader independently without disturbing AccountMenu", () => {
    const onActionClick = vi.fn();
    const { container, rerender } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <AppHeader
            centerSlot={<input aria-label="Search resumes" placeholder="Search resumes..." />}
            actions={
              <button type="button" onClick={onActionClick}>
                New Resume
              </button>
            }
            subHeader={<div data-testid="secondary-bar">Secondary Row</div>}
            className="custom-header"
          />
        </MemoryRouter>
      </ToastProvider>
    );

    const header = screen.getByRole("banner");
    expect(header.className).toContain("custom-header");

    const centerEl = container.querySelector('[data-slot="app-header-center"]');
    const actionsEl = container.querySelector('[data-slot="app-header-actions"]');
    const subHeaderEl = container.querySelector('[data-slot="app-header-subheader"]');

    expect(within(centerEl).getByLabelText("Search resumes")).toBeTruthy();
    expect(within(actionsEl).getByRole("button", { name: "New Resume" })).toBeTruthy();
    expect(within(subHeaderEl).getByTestId("secondary-bar")).toBeTruthy();
    expect(screen.getByRole("button", { name: /account menu for ada lovelace/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "New Resume" }));
    expect(onActionClick).toHaveBeenCalledTimes(1);

    // Render with only subHeader (centerSlot and actions omitted)
    rerender(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <AppHeader subHeader={<span>Only SubHeader</span>} />
        </MemoryRouter>
      </ToastProvider>
    );

    expect(container.querySelector('[data-slot="app-header-center"]')).toBeNull();
    expect(container.querySelector('[data-slot="app-header-actions"]')).toBeNull();
    expect(screen.getByText("Only SubHeader")).toBeTruthy();
  });
});

describe("AppHeader — active-route matching", () => {
  it("marks Dashboard active only on /dashboard and not on unrelated routes", () => {
    renderAppHeader({ initialRoute: "/dashboard" });
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    const dashboardLink = within(nav).getByRole("link", { name: /dashboard/i });
    const skillGapLink = within(nav).getByRole("link", { name: /skill gap/i });

    expect(dashboardLink.getAttribute("aria-current")).toBe("page");
    expect(skillGapLink.getAttribute("aria-current")).toBeNull();

    cleanup();

    renderAppHeader({ initialRoute: "/resume/new" });
    const navOther = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(navOther).getByRole("link", { name: /dashboard/i }).getAttribute("aria-current")).toBeNull();
    expect(within(navOther).getByRole("link", { name: /skill gap/i }).getAttribute("aria-current")).toBeNull();
  });

  it("marks Skill Gap active on /skill-gap and nested /skill-gap/:id, but not on non-matching prefix routes", () => {
    renderAppHeader({ initialRoute: "/skill-gap" });
    const nav1 = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav1).getByRole("link", { name: /skill gap/i }).getAttribute("aria-current")).toBe("page");
    expect(within(nav1).getByRole("link", { name: /dashboard/i }).getAttribute("aria-current")).toBeNull();

    cleanup();

    renderAppHeader({ initialRoute: "/skill-gap/sg-42" });
    const nav2 = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav2).getByRole("link", { name: /skill gap/i }).getAttribute("aria-current")).toBe("page");
    expect(within(nav2).getByRole("link", { name: /dashboard/i }).getAttribute("aria-current")).toBeNull();

    cleanup();

    renderAppHeader({ initialRoute: "/skill-gap-other" });
    const nav3 = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav3).getByRole("link", { name: /skill gap/i }).getAttribute("aria-current")).toBeNull();
    expect(within(nav3).getByRole("link", { name: /dashboard/i }).getAttribute("aria-current")).toBeNull();
  });
});

describe("AppHeader — responsive mobile navigation & keyboard behavior", () => {
  it("toggles mobile menu with aria-expanded/aria-controls, avoids duplicate AccountMenu, and restores focus on Escape", () => {
    renderAppHeader({ initialRoute: "/dashboard" });

    const trigger = screen.getByRole("button", { name: /open navigation menu/i });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    const controlsId = trigger.getAttribute("aria-controls");
    expect(controlsId).toBeTruthy();
    expect(document.getElementById(controlsId)).toBeNull();

    // Open mobile menu
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-label")).toBe("Close navigation menu");

    const mobileContainer = document.getElementById(controlsId);
    expect(mobileContainer).toBeTruthy();

    const mobileNav = screen.getByRole("navigation", { name: "Mobile navigation" });
    const mobileDashboardLink = within(mobileNav).getByRole("link", { name: /dashboard/i });
    const mobileSkillGapLink = within(mobileNav).getByRole("link", { name: /skill gap/i });
    expect(mobileDashboardLink.getAttribute("aria-current")).toBe("page");
    expect(mobileSkillGapLink.getAttribute("aria-current")).toBeNull();

    // First mobile link receives focus on open for keyboard ergonomics
    expect(document.activeElement).toBe(mobileDashboardLink);

    // AccountMenu is NOT duplicated inside the mobile panel
    expect(screen.getAllByRole("button", { name: /account menu for ada lovelace/i })).toHaveLength(1);

    // Escape closes the mobile menu and restores focus to the trigger
    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes mobile menu after clicking a navigation link and after programmatic route changes", async () => {
    function RouteJumper() {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => navigate("/resume/new")}>
          Jump Route
        </button>
      );
    }

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <AppHeader />
          <RouteJumper />
          <Routes>
            <Route path="/dashboard" element={<div data-testid="dashboard-page">Dashboard</div>} />
            <Route path="/skill-gap" element={<div data-testid="skill-gap-page">Skill Gap</div>} />
            <Route path="/resume/new" element={<div data-testid="resume-new-page">New Resume</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    // Open mobile menu and click Skill Gap link -> navigates & closes
    const trigger = screen.getByRole("button", { name: /open navigation menu/i });
    fireEvent.click(trigger);
    const mobileNav = screen.getByRole("navigation", { name: "Mobile navigation" });
    fireEvent.click(within(mobileNav).getByRole("link", { name: /skill gap/i }));

    await waitFor(() => expect(screen.getByTestId("skill-gap-page")).toBeTruthy());
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).toBeNull();

    // Reopen mobile menu and trigger programmatic route navigation -> auto-closes
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Jump Route" }));

    await waitFor(() => expect(screen.getByTestId("resume-new-page")).toBeTruthy());
    await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));
    expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).toBeNull();
  });
});
