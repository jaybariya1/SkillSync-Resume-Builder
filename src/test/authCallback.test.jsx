import React, { StrictMode } from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

// ── Hoisted Supabase mock ────────────────────────────────────────────────────
const mockState = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  signInWithOAuth: vi.fn(),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  verifyOtp: vi.fn(),
  resend: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  from: vi.fn(),
  authChangeCallback: null,
}));

vi.mock("../lib/supabaseClient", () => ({
  supabase: {
    auth: {
      getSession: (...args) => mockState.getSession(...args),
      onAuthStateChange: (...args) => mockState.onAuthStateChange(...args),
      signInWithOAuth: (...args) => mockState.signInWithOAuth(...args),
      signInWithPassword: (...args) => mockState.signInWithPassword(...args),
      signUp: (...args) => mockState.signUp(...args),
      verifyOtp: (...args) => mockState.verifyOtp(...args),
      resend: (...args) => mockState.resend(...args),
      resetPasswordForEmail: (...args) => mockState.resetPasswordForEmail(...args),
    },
    from: (...args) => mockState.from(...args),
  },
}));

import Auth from "../auth/Auth.jsx";
import AuthCallback, { OAUTH_CALLBACK_TIMEOUT_MS } from "../auth/AuthCallback.jsx";
import { AuthProvider } from "../context/AuthContext.jsx";
import ProtectedRoute from "../routes/ProtectedRoute.jsx";
import { formatOAuthCallbackError } from "../lib/authErrors.js";

function LocationProbe({ label }) {
  const loc = useLocation();
  return (
    <div>
      <div>{label}</div>
      <div data-testid="loc-pathname">{loc.pathname}</div>
      <div data-testid="loc-search">{loc.search}</div>
      <div data-testid="loc-state">{JSON.stringify(loc.state)}</div>
    </div>
  );
}

function renderCallbackApp({
  initialEntry = "/auth/callback",
  strict = false,
  useRealAuthPage = true,
  withProtectedDashboard = true,
} = {}) {
  const tree = (
    <AuthProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            path="/auth"
            element={
              useRealAuthPage ? (
                <>
                  <Auth />
                  <LocationProbe label="Auth Route Probe" />
                </>
              ) : (
                <LocationProbe label="Auth Stub" />
              )
            }
          />
          <Route path="/auth/callback" element={<AuthCallback />} />
          {withProtectedDashboard ? (
            <Route element={<ProtectedRoute />}>
              <Route path="/dashboard" element={<LocationProbe label="Dashboard Page" />} />
            </Route>
          ) : (
            <Route path="/dashboard" element={<LocationProbe label="Dashboard Page" />} />
          )}
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/auth/callback");
  mockState.authChangeCallback = null;
  mockState.getSession.mockResolvedValue({ data: { session: null }, error: null });
  mockState.onAuthStateChange.mockImplementation((cb) => {
    mockState.authChangeCallback = cb;
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  mockState.from.mockImplementation(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      })),
    })),
  }));
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

// ─── 1. formatOAuthCallbackError unit coverage ───────────────────────────────
describe("authErrors.js — formatOAuthCallbackError", () => {
  it("maps recognized provider/callback errors to safe static messages and ignores unknown details", () => {
    expect(formatOAuthCallbackError({})).toBe("");
    expect(formatOAuthCallbackError({ error: "access_denied" })).toBe(
      "Sign-in was cancelled. You can try again anytime."
    );
    expect(formatOAuthCallbackError({ errorCode: "provider_disabled" })).toBe(
      "This sign-in provider is currently unavailable. Please try another method."
    );
    expect(formatOAuthCallbackError({ error: "unsupported_provider" })).toBe(
      "This sign-in provider is currently unavailable. Please try another method."
    );
    expect(formatOAuthCallbackError({ errorCode: "identity_already_exists" })).toBe(
      "This account could not be linked automatically. Please sign in using your existing method."
    );
    expect(formatOAuthCallbackError({ errorCode: "manual_linking_disabled" })).toBe(
      "This account could not be linked automatically. Please sign in using your existing method."
    );
    expect(formatOAuthCallbackError({ errorCode: "flow_state_expired" })).toBe(
      "Your sign-in session has expired. Please try again."
    );
    expect(formatOAuthCallbackError({ errorCode: "bad_oauth_state" })).toBe(
      "Your sign-in session has expired. Please try again."
    );
    expect(formatOAuthCallbackError({ error: "server_error" })).toBe(
      "The sign-in provider is temporarily unavailable. Please try again later."
    );
    expect(formatOAuthCallbackError({ error: "temporarily_unavailable" })).toBe(
      "The sign-in provider is temporarily unavailable. Please try again later."
    );
    expect(formatOAuthCallbackError({ error: "some_unknown_provider_error" })).toBe(
      "Unable to complete sign-in. Please try again."
    );
  });
});

// ─── 2. AuthCallback session, error, URL cleanup & lifecycle ─────────────────
describe("AuthCallback.jsx — shared OAuth callback handling", () => {
  it("waits for AuthContext initialization without premature redirect, cleans URL, and navigates to /dashboard", async () => {
    let resolveSession;
    mockState.getSession.mockImplementation(
      () => new Promise((res) => { resolveSession = res; })
    );
    window.history.replaceState(
      {},
      "",
      "/auth/callback#access_token=secret-jwt&refresh_token=secret-rt"
    );

    renderCallbackApp();

    // Accessible loading state while AuthContext is still initializing (user is temporarily null)
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Completing sign-in");
    expect(screen.queryByText("Auth Route Probe")).toBeNull();
    expect(screen.queryByText("Dashboard Page")).toBeNull();
    // Tokens must NOT be stripped prematurely while SDK/AuthContext is still initializing
    expect(window.location.hash).toContain("access_token=secret-jwt");

    await act(async () => {
      resolveSession({
        data: { session: { user: { id: "u-1", email: "user@example.com" } } },
        error: null,
      });
    });

    await waitFor(() => {
      expect(screen.getByText("Dashboard Page")).toBeTruthy();
    });
    // Callback tokens cleaned from browser URL after completion
    expect(window.location.hash).toBe("");
    expect(window.location.search).toBe("");
  });

  it("navigates immediately to /dashboard when user is already authenticated", async () => {
    mockState.getSession.mockResolvedValue({
      data: { session: { user: { id: "u-existing", email: "existing@example.com" } } },
      error: null,
    });
    window.history.replaceState({}, "", "/auth/callback");

    renderCallbackApp();

    await waitFor(() => {
      expect(screen.getByText("Dashboard Page")).toBeTruthy();
    });
  });

  it("handles query-string access_denied, ignores raw error_description, cleans URL, and hands off safe message to Auth", async () => {
    window.history.replaceState(
      {},
      "",
      "/auth/callback?error=access_denied&error_description=RAW+PROVIDER+SECRET+TEXT"
    );

    renderCallbackApp();

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Sign-in was cancelled. You can try again anytime."
      );
    });
    expect(screen.queryByText(/RAW PROVIDER SECRET/i)).toBeNull();
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("");
    // Router state cleared after handoff
    await waitFor(() => {
      expect(screen.getByTestId("loc-state").textContent).toBe("null");
    });
  });

  it("handles hash-based access_denied and never renders raw error_description", async () => {
    window.history.replaceState(
      {},
      "",
      "/auth/callback#error=access_denied&error_description=SPOOFED+HASH+BANNER"
    );

    renderCallbackApp();

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Sign-in was cancelled. You can try again anytime."
      );
    });
    expect(screen.queryByText(/SPOOFED HASH/i)).toBeNull();
    expect(window.location.hash).toBe("");
  });

  it("maps known provider errors and unknown provider errors safely", async () => {
    window.history.replaceState(
      {},
      "",
      "/auth/callback?error=server_error&error_description=internal+oauth+stack"
    );

    renderCallbackApp();
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "The sign-in provider is temporarily unavailable. Please try again later."
      );
    });
    expect(screen.queryByText(/internal oauth stack/i)).toBeNull();

    cleanup();

    window.history.replaceState(
      {},
      "",
      "/auth/callback?error=totally_unknown_code&error_description=secret+trace"
    );
    renderCallbackApp();
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to complete sign-in. Please try again."
      );
    });
    expect(screen.queryByText(/totally_unknown_code/i)).toBeNull();
    expect(screen.queryByText(/secret trace/i)).toBeNull();
  });

  it("redirects direct unauthenticated visits without callback params to /auth with no misleading error", async () => {
    mockState.getSession.mockResolvedValue({ data: { session: null }, error: null });
    window.history.replaceState({}, "", "/auth/callback");

    renderCallbackApp();

    await waitFor(() => {
      expect(screen.getByText("Auth Route Probe")).toBeTruthy();
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("redirects to /auth with a safe fallback error when callback payload is present but no session is established", async () => {
    mockState.getSession.mockResolvedValue({ data: { session: null }, error: null });
    window.history.replaceState({}, "", "/auth/callback#access_token=expired-token");

    renderCallbackApp();

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to complete sign-in. Please try again."
      );
    });
    expect(window.location.hash).toBe("");
  });

  it("handles session initialization error / rejection safely when callback payload is present", async () => {
    mockState.getSession
      .mockResolvedValueOnce({ data: { session: null }, error: null })
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    window.history.replaceState({}, "", "/auth/callback#access_token=tok-1");

    renderCallbackApp();

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to reach the server. Please check your connection and try again."
      );
    });
    expect(window.location.hash).toBe("");
  });

  it("ignores external ?next= open-redirect parameters and always navigates to /dashboard", async () => {
    mockState.getSession.mockResolvedValue({
      data: { session: { user: { id: "u-1", email: "user@example.com" } } },
      error: null,
    });
    window.history.replaceState(
      {},
      "",
      "/auth/callback?next=https://evil.example/phish#access_token=ok"
    );

    renderCallbackApp();

    await waitFor(() => {
      expect(screen.getByText("Dashboard Page")).toBeTruthy();
    });
    expect(screen.getByTestId("loc-pathname").textContent).toBe("/dashboard");
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("");
  });

  it("handles React StrictMode without duplicate navigation or duplicate callback getSession calls", async () => {
    let resolveCallbackSession;
    // First call is AuthProvider's getSession (returns null -> loading=false);
    // Second call is AuthCallback's single shared getSessionPromiseRef call.
    mockState.getSession
      .mockResolvedValueOnce({ data: { session: null }, error: null })
      .mockResolvedValueOnce({ data: { session: null }, error: null })
      .mockImplementation(
        () => new Promise((res) => { resolveCallbackSession = res; })
      );

    window.history.replaceState({}, "", "/auth/callback#access_token=strict-tok");

    renderCallbackApp({ strict: true, withProtectedDashboard: false });

    await waitFor(() => {
      expect(resolveCallbackSession).toBeTypeOf("function");
    });

    const callsBeforeResolve = mockState.getSession.mock.calls.length;

    await act(async () => {
      resolveCallbackSession({
        data: { session: { user: { id: "u-strict", email: "strict@example.com" } } },
        error: null,
      });
    });

    await waitFor(() => {
      expect(screen.getByText("Dashboard Page")).toBeTruthy();
    });
    expect(mockState.getSession.mock.calls.length).toBe(callsBeforeResolve);
  });

  it("cleans up bounded timeout on unmount and prevents stale navigation", async () => {
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");

    // Keep AuthProvider's getSession unresolved so AuthCallback arms its bounded timeout
    mockState.getSession.mockImplementation(() => new Promise(() => {}));
    window.history.replaceState({}, "", "/auth/callback#access_token=slow-tok");

    const { unmount } = renderCallbackApp();
    expect(screen.getByRole("status").textContent).toContain("Completing sign-in");

    unmount();
    expect(clearTimeoutSpy).toHaveBeenCalled();

    // Advancing past timeout after unmount must not throw or trigger stale updates
    await act(async () => {
      vi.advanceTimersByTime(OAUTH_CALLBACK_TIMEOUT_MS + 1000);
    });

    clearTimeoutSpy.mockRestore();
  });

  it("triggers bounded timeout fallback if AuthContext loading never settles on a callback URL", async () => {
    vi.useFakeTimers();
    mockState.getSession.mockImplementation(() => new Promise(() => {}));
    window.history.replaceState({}, "", "/auth/callback#access_token=hung-tok");

    renderCallbackApp({ useRealAuthPage: false });
    expect(screen.getByRole("status").textContent).toContain("Completing sign-in");

    await act(async () => {
      vi.advanceTimersByTime(OAUTH_CALLBACK_TIMEOUT_MS);
    });

    expect(screen.getByText("Auth Stub")).toBeTruthy();
    expect(screen.getByTestId("loc-state").textContent).toContain(
      "Unable to complete sign-in. Please try again."
    );
  });
});

// ─── 3. Shared Google & GitHub initiation + Auth.jsx error handoff ───────────
describe("Auth.jsx — shared /auth/callback destination & router state error handoff", () => {
  it("uses the same /auth/callback redirectTo for both Google and GitHub", async () => {
    mockState.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth" },
      error: null,
    });

    renderCallbackApp({ initialEntry: "/auth" });
    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));

    await waitFor(() => {
      expect(mockState.signInWithOAuth).toHaveBeenCalledWith({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
    });

    cleanup();
    mockState.signInWithOAuth.mockClear();
    mockState.signInWithOAuth.mockResolvedValue({
      data: { provider: "github", url: "https://github.com/login/oauth/authorize" },
      error: null,
    });

    renderCallbackApp({ initialEntry: "/auth" });
    fireEvent.click(screen.getByRole("button", { name: /continue with github/i }));

    await waitFor(() => {
      expect(mockState.signInWithOAuth).toHaveBeenCalledWith({
        provider: "github",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
    });
  });

  it("displays location.state.authError in Auth alert UI, clears router state, does not replay on refresh, and preserves form validation", async () => {
    const initialEntry = {
      pathname: "/auth",
      search: "",
      state: { authError: "Sign-in was cancelled. You can try again anytime." },
    };

    const { container } = renderCallbackApp({ initialEntry });

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Sign-in was cancelled. You can try again anytime."
      );
      // Router state was cleared via replacement navigation
      expect(screen.getByTestId("loc-state").textContent).toBe("null");
    });

    // Existing form validation still works cleanly
    fireEvent.click(container.querySelector('button[type="submit"]'));
    expect(screen.getByText("Email is required")).toBeTruthy();

    // Simulating a refresh (fresh mount with cleared state: null) does NOT replay the error
    cleanup();
    renderCallbackApp({ initialEntry: "/auth" });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
