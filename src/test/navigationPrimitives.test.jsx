import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const mockAuthState = vi.hoisted(() => ({
  value: {
    user: null,
    profile: null,
    loading: false,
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
    },
  },
}));

import { getUserIdentity } from "../lib/userIdentity.js";
import BrandLogo from "../components/navigation/BrandLogo.jsx";
import AccountMenu from "../components/navigation/AccountMenu.jsx";
import { ToastProvider } from "../components/ui/toast.jsx";

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function openRadixMenu(trigger) {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSignOut.mockResolvedValue({ error: null });
  mockAuthState.value = {
    user: {
      id: "user-1",
      email: "ada.lovelace@example.com",
      user_metadata: { full_name: "Ada Metadata", avatar_url: "https://cdn.example.com/meta.png" },
    },
    profile: {
      id: "user-1",
      email: "ada.lovelace@example.com",
      full_name: "Ada Lovelace",
      avatar_url: "https://cdn.example.com/profile.png",
    },
    loading: false,
  };
});

afterEach(() => {
  cleanup();
});

// ─── 1. getUserIdentity ───────────────────────────────────────────────────────
describe("getUserIdentity helper", () => {
  it("prioritizes profile.full_name and profile.avatar_url over user_metadata and email", () => {
    const user = Object.freeze({
      email: "ada@example.com",
      user_metadata: Object.freeze({
        full_name: "Meta Full",
        name: "Meta Name",
        avatar_url: "https://example.com/meta.png",
      }),
    });
    const profile = Object.freeze({
      full_name: "  Ada   Lovelace  ",
      email: "profile@example.com",
      avatar_url: "  https://example.com/profile.png  ",
    });

    const identity = getUserIdentity(user, profile);
    expect(identity).toEqual({
      displayName: "Ada Lovelace",
      firstName: "Ada",
      email: "ada@example.com",
      avatarUrl: "https://example.com/profile.png",
      initials: "AL",
    });
  });

  it("falls back through user_metadata.full_name, user_metadata.name, and email prefix", () => {
    expect(
      getUserIdentity(
        { email: "grace@navy.mil", user_metadata: { full_name: "Grace Hopper", name: "G. Hopper" } },
        null
      )
    ).toEqual({
      displayName: "Grace Hopper",
      firstName: "Grace",
      email: "grace@navy.mil",
      avatarUrl: "",
      initials: "GH",
    });

    expect(
      getUserIdentity(
        { email: "margaret@mit.edu", user_metadata: { full_name: "   ", name: "Margaret Hamilton" } },
        { full_name: null }
      )
    ).toEqual({
      displayName: "Margaret Hamilton",
      firstName: "Margaret",
      email: "margaret@mit.edu",
      avatarUrl: "",
      initials: "MH",
    });

    expect(
      getUserIdentity({ email: "jay.bariya@example.com", user_metadata: {} }, null)
    ).toEqual({
      displayName: "jay.bariya",
      firstName: "jay.bariya",
      email: "jay.bariya@example.com",
      avatarUrl: "",
      initials: "JB",
    });
  });

  it("handles missing user/profile, whitespace, and malformed values without displaying undefined or null", () => {
    expect(getUserIdentity(null, null)).toEqual({
      displayName: "Account",
      firstName: "Account",
      email: "",
      avatarUrl: "",
      initials: "A",
    });

    expect(getUserIdentity(undefined, undefined)).toEqual({
      displayName: "Account",
      firstName: "Account",
      email: "",
      avatarUrl: "",
      initials: "A",
    });

    expect(
      getUserIdentity(
        {
          email: "null",
          user_metadata: {
            full_name: "undefined",
            name: "   NULL   ",
            avatar_url: "undefined",
          },
        },
        {
          full_name: "  ",
          email: "@invalid-prefix.com",
          avatar_url: "null",
        }
      )
    ).toEqual({
      displayName: "Account",
      firstName: "Account",
      email: "@invalid-prefix.com",
      avatarUrl: "",
      initials: "A",
    });

    // Non-string malformed fields do not throw
    expect(
      getUserIdentity(
        { email: 12345, user_metadata: { full_name: {}, name: ["bad"] } },
        { full_name: false, avatar_url: 99 }
      )
    ).toEqual({
      displayName: "Account",
      firstName: "Account",
      email: "",
      avatarUrl: "",
      initials: "A",
    });
  });

  it("generates sensible initials across single-word, multi-word, punctuated, and symbol-only names", () => {
    expect(getUserIdentity(null, { full_name: "Prince" }).initials).toBe("P");
    expect(getUserIdentity(null, { full_name: "Mary Jane Watson" }).initials).toBe("MJ");
    expect(getUserIdentity({ email: "dev_ops@example.com" }, null).initials).toBe("DO");
    expect(getUserIdentity(null, { full_name: "---" }).initials).toBe("A");
  });

  it("falls back to user_metadata.avatar_url when profile.avatar_url is absent", () => {
    const identity = getUserIdentity(
      {
        email: "dev@example.com",
        user_metadata: { avatar_url: "https://cdn.example.com/oauth-avatar.jpg" },
      },
      { full_name: "Dev User", avatar_url: "" }
    );
    expect(identity.avatarUrl).toBe("https://cdn.example.com/oauth-avatar.jpg");
  });
});

// ─── 2. BrandLogo ─────────────────────────────────────────────────────────────
describe("BrandLogo component", () => {
  it("renders an accessible React Router Link by default and navigates internally", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/dashboard" element={<BrandLogo />} />
          <Route path="/" element={<div data-testid="home-route">Home Page</div>} />
        </Routes>
      </MemoryRouter>
    );

    const link = screen.getByRole("link", { name: /skillsync ai/i });
    expect(link.getAttribute("href")).toBe("/");
    expect(link.className).toContain("focus-visible:ring-2");

    const svg = link.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");

    fireEvent.click(link);
    expect(screen.getByTestId("home-route")).toBeTruthy();
  });

  it("supports custom link targets, non-link mode when to={null}, and size variants", () => {
    const { rerender, container } = render(
      <MemoryRouter initialEntries={["/"]}>
        <BrandLogo to="/dashboard" size="sm" className="custom-logo" />
      </MemoryRouter>
    );

    const customLink = screen.getByRole("link", { name: /skillsync ai/i });
    expect(customLink.getAttribute("href")).toBe("/dashboard");
    expect(customLink.getAttribute("data-size")).toBe("sm");
    expect(customLink.className).toContain("custom-logo");

    rerender(
      <MemoryRouter initialEntries={["/"]}>
        <BrandLogo to={null} size="lg" />
      </MemoryRouter>
    );

    expect(screen.queryByRole("link")).toBeNull();
    const staticLogo = container.querySelector('[data-slot="brand-logo"]');
    expect(staticLogo).toBeTruthy();
    expect(staticLogo.getAttribute("data-size")).toBe("lg");
    expect(staticLogo.textContent).toContain("SkillSync");
    expect(staticLogo.textContent).toContain("AI");
  });
});

// ─── 3. AccountMenu ───────────────────────────────────────────────────────────
describe("AccountMenu component", () => {
  function renderAccountMenu(props = {}, initialRoute = "/workspace") {
    return render(
      <ToastProvider>
        <MemoryRouter initialEntries={[initialRoute]}>
          <Routes>
            <Route path="/workspace" element={<AccountMenu {...props} />} />
            <Route path="/dashboard" element={<div data-testid="dashboard-route">Dashboard</div>} />
            <Route path="/skill-gap" element={<div data-testid="skill-gap-route">Skill Gap</div>} />
            <Route path="/auth" element={<div data-testid="auth-route">Auth Page</div>} />
            <Route path="/" element={<div data-testid="home-route">Home Page</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );
  }

  it("displays avatar image, falls back to initials on error or missing URL, and exposes accessible trigger label", () => {
    const { rerender } = renderAccountMenu({ showName: false });

    const trigger = screen.getByRole("button", { name: /account menu for ada lovelace/i });
    const img = screen.getByAltText("Ada Lovelace");
    expect(img.getAttribute("src")).toBe("https://cdn.example.com/profile.png");

    // Image load failure falls back cleanly to initials
    fireEvent.error(img);
    expect(screen.queryByAltText("Ada Lovelace")).toBeNull();
    expect(trigger.textContent).toContain("AL");

    // Missing avatar URL renders initials directly and showName displays name
    mockAuthState.value = {
      user: { id: "u-2", email: "grace@navy.mil", user_metadata: { name: "Grace Hopper" } },
      profile: null,
      loading: false,
    };
    rerender(
      <ToastProvider>
        <MemoryRouter initialEntries={["/workspace"]}>
          <Routes>
            <Route path="/workspace" element={<AccountMenu showName />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    const namedTrigger = screen.getByRole("button", { name: /grace hopper/i });
    expect(namedTrigger.textContent).toContain("GH");
    expect(namedTrigger.textContent).toContain("Grace Hopper");
  });

  it("opens via keyboard, shows identity and menu items, navigates cleanly, and restores focus on Escape", async () => {
    const onExtra = vi.fn();
    renderAccountMenu({
      showName: true,
      extraItems: [{ label: "Custom Action", onSelect: onExtra }],
    });

    const trigger = screen.getByRole("button", { name: /ada lovelace/i });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    // Open with Enter key via Radix DropdownMenu
    fireEvent.keyDown(trigger, { key: "Enter" });
    const menu = await screen.findByRole("menu");
    expect(menu.textContent).toContain("Ada Lovelace");
    expect(menu.textContent).toContain("ada.lovelace@example.com");
    expect(screen.getByRole("menuitem", { name: /dashboard/i })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /skill gap/i })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /custom action/i })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /sign out/i })).toBeTruthy();

    // Escape closes menu and restores focus to trigger
    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));

    // Reopen and click Custom Action
    openRadixMenu(trigger);
    fireEvent.click(await screen.findByRole("menuitem", { name: /custom action/i }));
    expect(onExtra).toHaveBeenCalledTimes(1);

    // Reopen and navigate to Skill Gap
    openRadixMenu(trigger);
    fireEvent.click(await screen.findByRole("menuitem", { name: /skill gap/i }));
    await waitFor(() => expect(screen.getByTestId("skill-gap-route")).toBeTruthy());
  });

  it("navigates to Dashboard when Dashboard menu item is selected", async () => {
    renderAccountMenu();
    openRadixMenu(screen.getByRole("button", { name: /account menu for ada lovelace/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /dashboard/i }));
    await waitFor(() => expect(screen.getByTestId("dashboard-route")).toBeTruthy());
  });

  it("signs out cleanly, protects against duplicate clicks, supports configurable redirect, and does not touch legacy storage", async () => {
    const removeItemSpy = vi.spyOn(Storage.prototype, "removeItem");
    const deferred = createDeferred();
    mockSignOut.mockReturnValueOnce(deferred.promise);

    renderAccountMenu({ signOutRedirect: "/auth" });
    const trigger = screen.getByRole("button", { name: /account menu for ada lovelace/i });
    openRadixMenu(trigger);

    const signOutItem = await screen.findByRole("menuitem", { name: /sign out/i });
    // Fire same-tick duplicate clicks
    fireEvent.click(signOutItem);
    fireEvent.click(signOutItem);

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("menuitem", { name: /signing out/i })).toBeTruthy();
    // Has not navigated yet while sign-out is pending
    expect(screen.queryByTestId("auth-route")).toBeNull();

    await act(async () => {
      deferred.resolve({ error: null });
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.getByTestId("auth-route")).toBeTruthy());
    expect(removeItemSpy).not.toHaveBeenCalledWith("auth_session");
    expect(removeItemSpy).not.toHaveBeenCalledWith("auth_user");
    removeItemSpy.mockRestore();
  });

  it("shows a destructive toast and does not navigate when signOut returns an error", async () => {
    mockSignOut.mockResolvedValueOnce({ error: { message: "Session revoke failed" } });

    renderAccountMenu({ signOutRedirect: "/" });
    openRadixMenu(screen.getByRole("button", { name: /account menu for ada lovelace/i }));

    fireEvent.click(await screen.findByRole("menuitem", { name: /sign out/i }));

    const alert = await screen.findByRole("alert");
    expect(alert.getAttribute("data-variant")).toBe("destructive");
    expect(alert.textContent).toContain("Could not sign out");
    expect(alert.textContent).toContain("Session revoke failed");
    expect(screen.queryByTestId("home-route")).toBeNull();
    // Loading state resets so user can retry
    await waitFor(() => expect(screen.getByRole("menuitem", { name: /^sign out$/i })).toBeTruthy());
  });

  it("shows a destructive toast and does not navigate when signOut throws an exception", async () => {
    mockSignOut.mockRejectedValueOnce(new Error("Network offline"));

    renderAccountMenu({ signOutRedirect: "/auth" });
    openRadixMenu(screen.getByRole("button", { name: /account menu for ada lovelace/i }));

    fireEvent.click(await screen.findByRole("menuitem", { name: /sign out/i }));

    const alert = await screen.findByRole("alert");
    expect(alert.getAttribute("data-variant")).toBe("destructive");
    expect(alert.textContent).toContain("Could not sign out");
    expect(alert.textContent).toContain("Network offline");
    expect(screen.queryByTestId("auth-route")).toBeNull();
    // Loading state resets cleanly
    await waitFor(() => expect(screen.getByRole("menuitem", { name: /^sign out$/i })).toBeTruthy());
  });

  it("does not dispatch a toast into a persistent ToastProvider if AccountMenu unmounts before signOut fails", async () => {
    const rejectDeferred = createDeferred();
    mockSignOut.mockReturnValueOnce(rejectDeferred.promise);

    const { rerender } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/workspace"]}>
          <AccountMenu signOutRedirect="/auth" />
        </MemoryRouter>
      </ToastProvider>
    );

    openRadixMenu(screen.getByRole("button", { name: /account menu for ada lovelace/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /sign out/i }));
    expect(mockSignOut).toHaveBeenCalledTimes(1);

    // Unmount AccountMenu while keeping the global ToastProvider mounted
    rerender(
      <ToastProvider>
        <MemoryRouter initialEntries={["/workspace"]}>
          <div data-testid="unmounted-host">Host without AccountMenu</div>
        </MemoryRouter>
      </ToastProvider>
    );
    expect(screen.getByTestId("unmounted-host")).toBeTruthy();

    await act(async () => {
      rejectDeferred.reject(new Error("Late sign-out failure"));
      await Promise.resolve();
    });

    // Global Notifications region is still mounted, yet no stale toast was dispatched
    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();

    // Also verify `{ error }` result path when unmounted before settlement
    const errorResultDeferred = createDeferred();
    mockSignOut.mockReturnValueOnce(errorResultDeferred.promise);

    rerender(
      <ToastProvider>
        <MemoryRouter initialEntries={["/workspace"]}>
          <AccountMenu signOutRedirect="/auth" />
        </MemoryRouter>
      </ToastProvider>
    );

    openRadixMenu(screen.getByRole("button", { name: /account menu for ada lovelace/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /sign out/i }));

    rerender(
      <ToastProvider>
        <MemoryRouter initialEntries={["/workspace"]}>
          <div data-testid="unmounted-host-2">Host without AccountMenu</div>
        </MemoryRouter>
      </ToastProvider>
    );

    await act(async () => {
      errorResultDeferred.resolve({ error: { message: "Late session error" } });
      await Promise.resolve();
    });

    expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
