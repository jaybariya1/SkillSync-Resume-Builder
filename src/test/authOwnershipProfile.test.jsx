import React, { useContext } from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

// ── Hoisted Supabase mock ────────────────────────────────────────────────────
const mockState = vi.hoisted(() => ({
  getSession: vi.fn(),
  getUser: vi.fn(),
  onAuthStateChange: vi.fn(),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  from: vi.fn(),
  authCallback: null,
}));

vi.mock("../lib/supabaseClient", () => ({
  supabase: {
    auth: {
      getSession: (...args) => mockState.getSession(...args),
      getUser: (...args) => mockState.getUser(...args),
      onAuthStateChange: (...args) => mockState.onAuthStateChange(...args),
      signInWithPassword: (...args) => mockState.signInWithPassword(...args),
      signUp: (...args) => mockState.signUp(...args),
      resetPasswordForEmail: (...args) => mockState.resetPasswordForEmail(...args),
      updateUser: (...args) => mockState.updateUser(...args),
    },
    from: (...args) => mockState.from(...args),
  },
}));

const mockResumeApi = vi.hoisted(() => ({
  getResumeById: vi.fn(),
  createResume: vi.fn(),
  updateResume: vi.fn(),
}));

const mockSkillGapApi = vi.hoisted(() => ({
  loadSkillGapAnalysisById: vi.fn(),
  deleteSkillGapAnalysis: vi.fn(),
}));

vi.mock("../services/resumeApi", () => ({
  getResumeById: (...args) => mockResumeApi.getResumeById(...args),
  createResume: (...args) => mockResumeApi.createResume(...args),
  updateResume: (...args) => mockResumeApi.updateResume(...args),
}));

vi.mock("../services/skillGapAnalyzer", () => ({
  loadSkillGapAnalysisById: (...args) => mockSkillGapApi.loadSkillGapAnalysisById(...args),
  deleteSkillGapAnalysis: (...args) => mockSkillGapApi.deleteSkillGapAnalysis(...args),
}));

import Auth from "../auth/Auth.jsx";
import ResetPassword from "../auth/ResetPassword.jsx";
import { AuthProvider, useAuth } from "../context/AuthContext.jsx";
import ProtectedRoute from "../routes/ProtectedRoute.jsx";
import { ResumeInfoContext, ResumeInfoProvider } from "../context/ResumeInfoContext.jsx";
import SkillGapDetail from "../pages/SkillGapDetail.jsx";
import { ToastProvider } from "../components/ui/toast.jsx";
import { useUser } from "../hooks/useUser.js";

function makeProfileChain(profileData = null, error = null) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: profileData, error });
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  return { select, eq, maybeSingle };
}

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/");
  mockState.authCallback = null;
  mockState.getSession.mockResolvedValue({ data: { session: null } });
  mockState.getUser.mockResolvedValue({ data: { user: null } });
  mockState.onAuthStateChange.mockImplementation((cb) => {
    mockState.authCallback = cb;
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  mockState.from.mockImplementation(() => makeProfileChain(null));
});

afterEach(() => {
  cleanup();
});

// ─── 1. Auth.jsx branding, forgot-password, sign-in/sign-up ───────────────────
describe("Auth.jsx — branding, forgot password, and auth regressions", () => {
  it("renders SkillSync AI branding (not ResumeAI) and handles forgot-password request states", async () => {
    let resolveReset;
    mockState.resetPasswordForEmail.mockImplementation(
      () => new Promise((res) => { resolveReset = res; })
    );

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/auth"]}>
          <Routes>
            <Route path="/auth" element={<Auth />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    expect(screen.getByText("SkillSync")).toBeTruthy();
    expect(screen.queryByText(/ResumeAI/i)).toBeNull();

    // Open Forgot password view
    fireEvent.click(screen.getByRole("button", { name: /forgot password\?/i }));
    expect(screen.getByRole("heading", { name: /reset your password/i })).toBeTruthy();

    // Enter email and submit
    fireEvent.change(screen.getByPlaceholderText("jane@example.com"), {
      target: { value: "user@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /send reset link/i }));

    // Loading state
    await waitFor(() => {
      expect(screen.getByText(/sending reset link/i)).toBeTruthy();
    });

    expect(mockState.resetPasswordForEmail).toHaveBeenCalledWith("user@example.com", {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    // Resolve -> neutral success message (does not confirm account existence)
    resolveReset({ error: null });
    await waitFor(() => {
      expect(screen.getByText(/if an account exists for/i)).toBeTruthy();
    });
  });

  it("displays error state when resetPasswordForEmail returns an error", async () => {
    mockState.resetPasswordForEmail.mockResolvedValue({
      error: { message: "Too many requests" },
    });

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/auth?mode=forgot"]}>
          <Routes>
            <Route path="/auth" element={<Auth />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    fireEvent.change(screen.getByPlaceholderText("jane@example.com"), {
      target: { value: "rate@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /send reset link/i }));

    await waitFor(() => {
      expect(
        screen.getByText("Unable to send a password reset link right now. Please try again.")
      ).toBeTruthy();
    });
    expect(screen.queryByText("Too many requests")).toBeNull();
  });

  it("preserves existing sign-in flow and navigates to dashboard on success", async () => {
    mockState.signInWithPassword.mockResolvedValue({
      data: { session: { user: { id: "u-1", email: "dev@example.com" } } },
      error: null,
    });

    const { container } = render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/auth"]}>
          <Routes>
            <Route path="/auth" element={<Auth />} />
            <Route path="/dashboard" element={<div>Dashboard Page</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    fireEvent.change(screen.getByPlaceholderText("jane@example.com"), {
      target: { value: "dev@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Your password"), {
      target: { value: "secret123" },
    });
    fireEvent.click(container.querySelector('button[type="submit"]'));

    await waitFor(() => {
      expect(screen.getByText("Dashboard Page")).toBeTruthy();
    });
    expect(mockState.signInWithPassword).toHaveBeenCalledWith({
      email: "dev@example.com",
      password: "secret123",
    });
  });
});

// ─── 2. Password Recovery Flow & ProtectedRoute ───────────────────────────────
describe("ResetPassword.jsx & ProtectedRoute recovery guard", () => {
  it("handles missing or expired recovery sessions gracefully", async () => {
    mockState.getSession.mockResolvedValue({ data: { session: null } });

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/reset-password"]}>
          <Routes>
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/auth" element={<div>Auth Page</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/reset link invalid or expired/i)).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: /request a new reset link/i })).toBeTruthy();
  });

  it("submits new password via updateUser when recovery session is active", async () => {
    mockState.getSession.mockResolvedValue({
      data: { session: { user: { id: "u-1", email: "user@example.com" } } },
    });
    mockState.updateUser.mockResolvedValue({ data: { user: { id: "u-1" } }, error: null });

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/reset-password"]}>
          <Routes>
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/dashboard" element={<div>Dashboard Page</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/set a new password/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/^new password$/i), {
      target: { value: "NewPass123!" },
    });
    fireEvent.change(screen.getByLabelText(/confirm new password/i), {
      target: { value: "NewPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByText(/password updated/i)).toBeTruthy();
    });
    expect(mockState.updateUser).toHaveBeenCalledWith({ password: "NewPass123!" });
  });

  it("redirects recovery sessions away from /dashboard to /reset-password until completed", async () => {
    window.history.replaceState({}, "", "/dashboard#access_token=abc&type=recovery");
    mockState.getSession.mockResolvedValue({
      data: { session: { user: { id: "u-1", email: "user@example.com" } } },
    });

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/reset-password" element={<div>Recovery Form Route</div>} />
            <Route element={<ProtectedRoute />}>
              <Route path="/dashboard" element={<div>Dashboard Page</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Recovery Form Route")).toBeTruthy();
    });
    expect(screen.queryByText("Dashboard Page")).toBeNull();
  });
});

// ─── 3. ResumeInfoContext Express CRUD delegation ─────────────────────────────
describe("ResumeInfoContext.jsx — Express CRUD delegation & no client user_id", () => {
  function ContextProbe({ onReady }) {
    const ctx = useContext(ResumeInfoContext);
    React.useEffect(() => {
      onReady(ctx);
    }, [ctx, onReady]);
    return <div data-testid="resume-title">{ctx.resumeData.title}</div>;
  }

  it("loads, updates, and creates resumes via resumeApi without sending user_id", async () => {
    mockResumeApi.getResumeById.mockResolvedValueOnce({
      id: "res-1",
      title: "Owned Resume",
      full_name: "Ada Lovelace",
      content: {},
    });
    mockResumeApi.updateResume.mockResolvedValueOnce({ id: "res-1", title: "Updated" });
    mockResumeApi.createResume.mockResolvedValueOnce({ id: "res-new-9", title: "Brand New" });

    let ctxRef;
    render(
      <ResumeInfoProvider>
        <ContextProbe onReady={(c) => { ctxRef = c; }} />
      </ResumeInfoProvider>
    );

    // 1. loadResumeById calls getResumeById("res-1")
    await ctxRef.loadResumeById("res-1");
    expect(mockResumeApi.getResumeById).toHaveBeenCalledWith("res-1");

    // 2. saveResume (edit existing) calls updateResume without user_id
    await ctxRef.saveResume("edit", "res-1", { id: "res-1", title: "Updated" });
    expect(mockResumeApi.updateResume).toHaveBeenCalledTimes(1);
    expect(mockResumeApi.updateResume.mock.calls[0][0]).toBe("res-1");
    expect(mockResumeApi.updateResume.mock.calls[0][1].user_id).toBeUndefined();

    // 3. saveResume (create new) calls createResume without user_id and returns new id
    const newId = await ctxRef.saveResume("create", null, { title: "Brand New" });
    expect(newId).toBe("res-new-9");
    expect(mockResumeApi.createResume).toHaveBeenCalledTimes(1);
    expect(mockResumeApi.createResume.mock.calls[0][0].user_id).toBeUndefined();
  });
});

// ─── 4. SkillGapDetail Express API integration ────────────────────────────────
describe("SkillGapDetail.jsx — Express API load, delete, and not-found handling", () => {
  it("loads and deletes analysis through skillGapAnalyzer Express API", async () => {
    mockSkillGapApi.loadSkillGapAnalysisById.mockResolvedValueOnce({
      id: "sg-7",
      user_id: "user-42",
      job_title: "Backend Engineer",
      match_score: 82,
      matched_skills: ["Node.js"],
      missing_skills: [],
      strengths: [],
      weaknesses: [],
      jd_required_skills: ["Node.js"],
      roadmap: [],
      resume_tips: [],
      created_at: "2026-01-01T00:00:00Z",
    });
    mockSkillGapApi.deleteSkillGapAnalysis.mockResolvedValueOnce({ id: "sg-7", deleted: true });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/skill-gap/sg-7"]}>
          <Routes>
            <Route path="/skill-gap/:id" element={<SkillGapDetail />} />
            <Route path="/dashboard" element={<div>Dashboard After Delete</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText("Backend Engineer").length).toBeGreaterThan(0);
    });
    expect(mockSkillGapApi.loadSkillGapAnalysisById).toHaveBeenCalledWith("sg-7");

    // Click Delete -> AlertDialog confirmation -> Delete Analysis
    fireEvent.click(screen.getByTitle("Delete analysis"));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /delete analysis/i }));

    await waitFor(() => {
      expect(screen.getByText("Dashboard After Delete")).toBeTruthy();
    });
    expect(mockSkillGapApi.deleteSkillGapAnalysis).toHaveBeenCalledWith("sg-7");
  });

  it("renders not-found state when Express API returns 404 for another user's analysis", async () => {
    mockSkillGapApi.loadSkillGapAnalysisById.mockRejectedValueOnce(new Error("Skill gap analysis not found"));

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/skill-gap/other-users-id"]}>
          <Routes>
            <Route path="/skill-gap/:id" element={<SkillGapDetail />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/analysis not found/i)).toBeTruthy();
    });
  });
});

// ─── 5. AuthContext & useUser profile integration ─────────────────────────────
describe("AuthContext & useUser — safe profile loading", () => {
  function ProfileProbe() {
    const auth = useAuth();
    const userHook = useUser();
    return (
      <div>
        <span data-testid="auth-name">{auth.profile?.full_name || "none"}</span>
        <span data-testid="hook-avatar">{userHook.profile?.avatar_url || "no-avatar"}</span>
      </div>
    );
  }

  it("selects only valid profiles columns (id, email, full_name, avatar_url) and exposes profile via useAuth/useUser", async () => {
    const chain = makeProfileChain({
      id: "u-9",
      email: "jay@example.com",
      full_name: "Jay Bariya",
      avatar_url: "https://example.com/avatar.png",
    });
    mockState.from.mockReturnValue(chain);
    mockState.getSession.mockResolvedValue({
      data: { session: { user: { id: "u-9", email: "jay@example.com" } } },
    });

    render(
      <AuthProvider>
        <ProfileProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("auth-name").textContent).toBe("Jay Bariya");
    });
    expect(screen.getByTestId("hook-avatar").textContent).toBe("https://example.com/avatar.png");
    expect(chain.select).toHaveBeenCalledWith("id, email, full_name, avatar_url");
    expect(chain.eq).toHaveBeenCalledWith("id", "u-9");
  });

  it("handles missing profile row gracefully without breaking auth", async () => {
    mockState.from.mockReturnValue(makeProfileChain(null, null));
    mockState.getSession.mockResolvedValue({
      data: { session: { user: { id: "u-10", email: "new@example.com" } } },
    });

    render(
      <AuthProvider>
        <ProfileProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("auth-name").textContent).toBe("none");
    });
    expect(screen.getByTestId("hook-avatar").textContent).toBe("no-avatar");
  });
});
