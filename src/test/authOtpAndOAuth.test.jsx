import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

// ── Hoisted Supabase mock ────────────────────────────────────────────────────
const mockState = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  signInWithOAuth: vi.fn(),
  verifyOtp: vi.fn(),
  resend: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  from: vi.fn(),
}));

vi.mock("../lib/supabaseClient", () => ({
  supabase: {
    auth: {
      getSession: (...args) => mockState.getSession(...args),
      onAuthStateChange: (...args) => mockState.onAuthStateChange(...args),
      signInWithPassword: (...args) => mockState.signInWithPassword(...args),
      signUp: (...args) => mockState.signUp(...args),
      signInWithOAuth: (...args) => mockState.signInWithOAuth(...args),
      verifyOtp: (...args) => mockState.verifyOtp(...args),
      resend: (...args) => mockState.resend(...args),
      resetPasswordForEmail: (...args) => mockState.resetPasswordForEmail(...args),
      updateUser: (...args) => mockState.updateUser(...args),
    },
    from: (...args) => mockState.from(...args),
  },
}));

import Auth from "../auth/Auth.jsx";
import ResetPassword from "../auth/ResetPassword.jsx";
import { AuthProvider } from "../context/AuthContext.jsx";
import {
  formatAuthError,
  formatRecoveryUrlError,
  isUnverifiedEmailError,
  isDuplicateAccountError,
} from "../lib/authErrors.js";

function renderAuth(initialPath = "/auth") {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/auth" element={<Auth />} />
          <Route path="/dashboard" element={<div>Dashboard Page</div>} />
          <Route path="/reset-password" element={<ResetPassword />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
}

function renderResetPassword(initialPath = "/reset-password") {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/auth" element={<div>Auth Page</div>} />
          <Route path="/dashboard" element={<div>Dashboard Page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
}

function openSignUpAndFill(container, {
  name = "Ada Lovelace",
  email = "ada@example.com",
  password = "Password123!",
  confirmPassword = "Password123!",
} = {}) {
  fireEvent.click(screen.getByRole("button", { name: /^sign up$/i }));
  fireEvent.change(screen.getByPlaceholderText("Jane Smith"), { target: { value: name } });
  fireEvent.change(screen.getByPlaceholderText("jane@example.com"), { target: { value: email } });
  fireEvent.change(screen.getByPlaceholderText("Min. 6 characters"), { target: { value: password } });
  fireEvent.change(screen.getByPlaceholderText("Same as above"), { target: { value: confirmPassword } });
  fireEvent.click(container.querySelector('button[type="submit"]'));
}

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/");
  localStorage.clear();
  sessionStorage.clear();
  mockState.getSession.mockResolvedValue({ data: { session: null } });
  mockState.onAuthStateChange.mockImplementation(() => ({
    data: { subscription: { unsubscribe: vi.fn() } },
  }));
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

// ─── 1. Safe Auth Errors Helper ──────────────────────────────────────────────
describe("authErrors.js — allowlist safe formatting & classification", () => {
  it("maps trusted Supabase codes to static user-friendly messages without leaking raw details", () => {
    const leak = "pg_catalog.auth_users constraint failed on host 10.0.0.4";
    expect(formatAuthError({ code: "invalid_credentials", message: leak }, "signin")).toBe(
      "Invalid email or password. Please try again."
    );
    expect(formatAuthError({ code: "email_not_confirmed", message: leak }, "signin")).toBe(
      "Please verify your email address before signing in."
    );
    expect(formatAuthError({ code: "otp_expired", message: leak }, "otp")).toBe(
      "This verification code is invalid or has expired. Please request a new one."
    );
    expect(formatAuthError({ code: "over_email_send_rate_limit", message: leak }, "resend")).toBe(
      "Too many attempts. Please wait a moment and try again."
    );
    expect(formatAuthError({ code: "weak_password", message: leak }, "signup")).toBe(
      "Please choose a stronger password with at least 6 characters."
    );
    expect(formatAuthError({ status: 429, message: leak }, "otp")).toBe(
      "Too many attempts. Please wait a moment and try again."
    );
    expect(formatAuthError(new TypeError("Failed to fetch"), "signin")).toBe(
      "Unable to reach the server. Please check your connection and try again."
    );
    expect(formatAuthError({ name: "AuthRetryableFetchError", message: leak }, "resend")).toBe(
      "Unable to reach the server. Please check your connection and try again."
    );
  });

  it("never leaks raw messages for unknown codes or plain errors and falls back per context", () => {
    const secret = "internal database password expired";
    const msg = formatAuthError({ code: "some_internal_code", message: secret }, "signup");
    expect(msg).not.toContain(secret);
    expect(msg).toBe("Unable to create your account right now. Please try again.");

    expect(formatAuthError({ message: secret }, "signin")).toBe(
      "Unable to sign in. Please check your details and try again."
    );
    expect(formatAuthError(null, "reset")).toBe(
      "Unable to update your password. Please request a new reset link."
    );
  });

  it("does not disclose whether an email is already registered", () => {
    const msg1 = formatAuthError({ code: "user_already_exists", message: "User already registered" }, "signup");
    const msg2 = formatAuthError({ code: "email_exists", message: "Email exists" }, "signup");
    expect(msg1.toLowerCase()).not.toContain("already");
    expect(msg1.toLowerCase()).not.toContain("exists");
    expect(msg2.toLowerCase()).not.toContain("already");
    expect(isDuplicateAccountError({ code: "user_already_exists" })).toBe(true);
    expect(isDuplicateAccountError({ code: "invalid_credentials" })).toBe(false);
  });

  it("strictly classifies unverified email errors by documented code only", () => {
    expect(isUnverifiedEmailError({ code: "email_not_confirmed" })).toBe(true);
    expect(isUnverifiedEmailError({ error_code: "EMAIL_NOT_CONFIRMED" })).toBe(true);
    // Ambiguous message-only errors must NOT be classified as unverified
    expect(isUnverifiedEmailError({ message: "Email not confirmed" })).toBe(false);
    expect(isUnverifiedEmailError({ code: "invalid_credentials" })).toBe(false);
    expect(isUnverifiedEmailError(null)).toBe(false);
  });

  it("sanitizes recovery URL error codes and ignores arbitrary error descriptions", () => {
    expect(formatRecoveryUrlError({})).toBe("");
    expect(formatRecoveryUrlError({ errorCode: "otp_expired" })).toBe(
      "Your password reset link has expired. Please request a new reset link."
    );
    expect(formatRecoveryUrlError({ error: "access_denied" })).toBe(
      "Your password reset link is invalid or has expired. Please request a new reset link."
    );
    expect(formatRecoveryUrlError({ error: "custom_spoofed_error" })).toBe(
      "Your password reset link is invalid or has expired. Please request a new reset link."
    );
  });
});

// ─── 2. Signup Flow ──────────────────────────────────────────────────────────
describe("Auth.jsx — Email Signup", () => {
  it("normalizes email and name, sends name and full_name, and transitions to OTP screen when confirmation is required", async () => {
    mockState.signUp.mockResolvedValue({
      data: { user: { id: "u-1", identities: [{ id: "id-1" }] }, session: null },
      error: null,
    });

    const { container } = renderAuth();
    openSignUpAndFill(container, {
      name: "  Ada   Lovelace  ",
      email: "  ADA@Example.COM  ",
      password: "Password123!",
      confirmPassword: "Password123!",
    });

    await waitFor(() => {
      expect(screen.getByLabelText(/6-digit verification code/i)).toBeTruthy();
    });

    expect(mockState.signUp).toHaveBeenCalledWith({
      email: "ada@example.com",
      password: "Password123!",
      options: {
        data: {
          name: "Ada Lovelace",
          full_name: "Ada Lovelace",
        },
      },
    });
    expect(screen.getByText("ada@example.com")).toBeTruthy();
  });

  it("navigates directly to /dashboard when signup returns an active session", async () => {
    mockState.signUp.mockResolvedValue({
      data: { session: { user: { id: "u-1", email: "ada@example.com" } } },
      error: null,
    });

    const { container } = renderAuth();
    openSignUpAndFill(container);

    await waitFor(() => {
      expect(screen.getByText("Dashboard Page")).toBeTruthy();
    });
  });

  it("displays safe error message without leaking raw provider error on signup failure", async () => {
    mockState.signUp.mockResolvedValue({
      data: null,
      error: { code: "unknown_pg_err", message: "FATAL: password auth failed for postgres" },
    });

    const { container } = renderAuth();
    openSignUpAndFill(container);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to create your account right now. Please try again."
      );
    });
    expect(screen.queryByText(/postgres/i)).toBeNull();
  });

  it("handles duplicate-account signup (identities: [] or user_already_exists) without revealing account existence", async () => {
    mockState.signUp.mockResolvedValueOnce({
      data: { user: { id: "u-existing", identities: [] }, session: null },
      error: null,
    });

    const first = renderAuth();
    openSignUpAndFill(first.container, { email: "taken@example.com" });

    await waitFor(() => {
      expect(screen.getByLabelText(/6-digit verification code/i)).toBeTruthy();
    });
    expect(first.container.textContent.toLowerCase()).not.toContain("already registered");
    expect(first.container.textContent.toLowerCase()).not.toContain("already exists");
    expect(screen.getByText(/if an account can be created for/i)).toBeTruthy();

    cleanup();

    mockState.signUp.mockResolvedValueOnce({
      data: null,
      error: { code: "user_already_exists", message: "User already registered" },
    });

    const second = renderAuth();
    openSignUpAndFill(second.container, { email: "taken@example.com" });

    await waitFor(() => {
      expect(screen.getByLabelText(/6-digit verification code/i)).toBeTruthy();
    });
    expect(second.container.textContent.toLowerCase()).not.toContain("already registered");
    expect(screen.getByText(/if an account can be created for/i)).toBeTruthy();
  });
});

// ─── 3. OTP Verification ─────────────────────────────────────────────────────
describe("Auth.jsx — OTP Verification", () => {
  async function reachOtpScreen(email = "ada@example.com") {
    mockState.signUp.mockResolvedValue({
      data: { user: { id: "u-1", identities: [{ id: "id-1" }] }, session: null },
      error: null,
    });
    const rendered = renderAuth();
    openSignUpAndFill(rendered.container, { email });
    await waitFor(() => {
      expect(screen.getByLabelText(/6-digit verification code/i)).toBeTruthy();
    });
    return rendered;
  }

  it("validates 6 digits, strips non-digits, shows loading state, verifies OTP, and navigates to /dashboard", async () => {
    let resolveVerify;
    mockState.verifyOtp.mockImplementation(
      () => new Promise((res) => { resolveVerify = res; })
    );

    await reachOtpScreen("ada@example.com");
    const otpInput = screen.getByLabelText(/6-digit verification code/i);
    const verifyBtn = screen.getByRole("button", { name: /verify email/i });

    // Too short -> inline validation, verifyOtp not called
    fireEvent.change(otpInput, { target: { value: "12a" } });
    expect(otpInput.value).toBe("12");
    fireEvent.click(verifyBtn);
    expect(screen.getByRole("alert").textContent).toContain("Enter the 6-digit verification code.");
    expect(mockState.verifyOtp).not.toHaveBeenCalled();

    // Valid 6 digits with non-digit characters stripped
    fireEvent.change(otpInput, { target: { value: "12-34 5678" } });
    expect(otpInput.value).toBe("123456");
    fireEvent.click(verifyBtn);

    await waitFor(() => {
      expect(verifyBtn.disabled).toBe(true);
      expect(screen.getByText(/verifying code/i)).toBeTruthy();
    });

    expect(mockState.verifyOtp).toHaveBeenCalledWith({
      email: "ada@example.com",
      token: "123456",
      type: "signup",
    });

    // Must never persist OTP to storage
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    resolveVerify({ data: { session: { user: { id: "u-1" } } }, error: null });
    await waitFor(() => {
      expect(screen.getByText("Dashboard Page")).toBeTruthy();
    });
  });

  it("shows safe errors for invalid, expired, and rate-limited OTP verification", async () => {
    await reachOtpScreen("ada@example.com");
    const otpInput = screen.getByLabelText(/6-digit verification code/i);
    const verifyBtn = screen.getByRole("button", { name: /verify email/i });

    // Expired OTP
    mockState.verifyOtp.mockResolvedValueOnce({
      data: null,
      error: { code: "otp_expired", message: "Raw expired token trace" },
    });
    fireEvent.change(otpInput, { target: { value: "111111" } });
    fireEvent.click(verifyBtn);
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("invalid or has expired");
    });
    expect(screen.queryByText(/raw expired token trace/i)).toBeNull();

    // Invalid / 403 OTP
    mockState.verifyOtp.mockResolvedValueOnce({
      data: null,
      error: { status: 403, message: "Raw 403 token error" },
    });
    fireEvent.change(otpInput, { target: { value: "222222" } });
    fireEvent.click(verifyBtn);
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("invalid or has expired");
    });

    // Rate-limited OTP
    mockState.verifyOtp.mockResolvedValueOnce({
      data: null,
      error: { code: "over_request_rate_limit", status: 429, message: "Raw 429" },
    });
    fireEvent.change(otpInput, { target: { value: "333333" } });
    fireEvent.click(verifyBtn);
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Too many attempts");
    });
  });

  it("allows returning cleanly to Sign In and clears OTP state", async () => {
    await reachOtpScreen("ada@example.com");
    fireEvent.click(screen.getAllByRole("button", { name: /back to sign in/i })[0]);
    expect(screen.getByRole("heading", { name: /welcome back/i })).toBeTruthy();
  });

  it("shows a safe error and does not navigate when verifyOtp returns no active session", async () => {
    mockState.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: null,
    });

    await reachOtpScreen("ada@example.com");
    fireEvent.change(screen.getByLabelText(/6-digit verification code/i), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: /verify email/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "no active session was returned"
      );
    });
    expect(screen.queryByText("Dashboard Page")).toBeNull();
  });

  it("blocks rapid duplicate verification clicks so only one verifyOtp request runs", async () => {
    let resolveVerify;
    mockState.verifyOtp.mockImplementation(
      () => new Promise((res) => { resolveVerify = res; })
    );

    await reachOtpScreen("ada@example.com");
    fireEvent.change(screen.getByLabelText(/6-digit verification code/i), {
      target: { value: "123456" },
    });
    const verifyBtn = screen.getByRole("button", { name: /verify email/i });

    fireEvent.click(verifyBtn);
    fireEvent.click(verifyBtn);
    fireEvent.click(verifyBtn);

    expect(mockState.verifyOtp).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveVerify({ data: { session: { user: { id: "u-1" } } }, error: null });
    });
  });

  it("disables both Back to Sign In controls while verification is in progress and ignores stale resolution after exit", async () => {
    let resolveVerify;
    mockState.verifyOtp.mockImplementation(
      () => new Promise((res) => { resolveVerify = res; })
    );

    await reachOtpScreen("ada@example.com");
    fireEvent.change(screen.getByLabelText(/6-digit verification code/i), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /verify email/i }));

    const backButtons = screen.getAllByRole("button", { name: /back to sign in/i });
    expect(backButtons).toHaveLength(2);
    expect(backButtons[0].disabled).toBe(true);
    expect(backButtons[1].disabled).toBe(true);

    // Simulate forced exit while Auth remains mounted (React 19 blocks fireEvent.click on disabled buttons)
    const reactPropsKey = Object.keys(backButtons[0]).find((k) => k.startsWith("__reactProps$"));
    await act(async () => {
      backButtons[0][reactPropsKey].onClick();
    });
    expect(screen.getByRole("heading", { name: /welcome back/i })).toBeTruthy();

    // Stale verifyOtp resolves with a session -> must NOT navigate or show stale error
    await act(async () => {
      resolveVerify({ data: { session: { user: { id: "u-1" } } }, error: null });
    });
    expect(screen.queryByText("Dashboard Page")).toBeNull();
    expect(screen.getByRole("heading", { name: /welcome back/i })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

// ─── 4. Resend Verification ──────────────────────────────────────────────────
describe("Auth.jsx — Resend Verification & Cooldown", () => {
  async function reachOtpScreen(email = "ada@example.com") {
    mockState.signUp.mockResolvedValue({
      data: { user: { id: "u-1", identities: [{ id: "id-1" }] }, session: null },
      error: null,
    });
    const rendered = renderAuth();
    openSignUpAndFill(rendered.container, { email });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByLabelText(/6-digit verification code/i)).toBeTruthy();
    return rendered;
  }

  it("resends verification code, enforces 60-second cooldown, and re-enables after countdown", async () => {
    vi.useFakeTimers();
    mockState.resend.mockResolvedValue({ error: null });

    await reachOtpScreen("ada@example.com");
    const resendBtn = screen.getByRole("button", { name: /resend verification code/i });

    await act(async () => {
      fireEvent.click(resendBtn);
      await Promise.resolve();
    });

    expect(mockState.resend).toHaveBeenCalledTimes(1);
    expect(mockState.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "ada@example.com",
    });
    expect(resendBtn.disabled).toBe(true);
    expect(resendBtn.textContent).toContain("60s");

    // Clicking during cooldown does not trigger another request
    fireEvent.click(resendBtn);
    expect(mockState.resend).toHaveBeenCalledTimes(1);

    // Advance 59s -> still disabled
    await act(async () => {
      vi.advanceTimersByTime(59_000);
    });
    expect(resendBtn.disabled).toBe(true);
    expect(resendBtn.textContent).toContain("1s");

    // Advance final 1s -> re-enabled
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    expect(resendBtn.disabled).toBe(false);
    expect(resendBtn.textContent).toBe("Resend verification code");
  });

  it("prevents concurrent duplicate resend requests on same-tick rapid clicks", async () => {
    let resolveResend;
    mockState.resend.mockImplementation(
      () => new Promise((res) => { resolveResend = res; })
    );

    mockState.signUp.mockResolvedValue({
      data: { user: { id: "u-1", identities: [{ id: "id-1" }] }, session: null },
      error: null,
    });
    const { container } = renderAuth();
    openSignUpAndFill(container);
    await waitFor(() => {
      expect(screen.getByLabelText(/6-digit verification code/i)).toBeTruthy();
    });

    const resendBtn = screen.getByRole("button", { name: /resend verification code/i });
    fireEvent.click(resendBtn);
    fireEvent.click(resendBtn);
    fireEvent.click(resendBtn);

    expect(mockState.resend).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveResend({ error: null });
    });
  });

  it("displays safe error on failed resend and does not start cooldown", async () => {
    mockState.resend.mockResolvedValue({
      error: { code: "over_email_send_rate_limit", message: "SMTP quota exceeded" },
    });

    mockState.signUp.mockResolvedValue({
      data: { user: { id: "u-1", identities: [{ id: "id-1" }] }, session: null },
      error: null,
    });
    const { container } = renderAuth();
    openSignUpAndFill(container);
    await waitFor(() => {
      expect(screen.getByLabelText(/6-digit verification code/i)).toBeTruthy();
    });

    const resendBtn = screen.getByRole("button", { name: /resend verification code/i });
    fireEvent.click(resendBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Too many attempts");
    });
    expect(screen.queryByText(/smtp/i)).toBeNull();
    expect(resendBtn.disabled).toBe(false);
  });

  it("cleans up the cooldown interval timer on unmount", async () => {
    vi.useFakeTimers();
    const clearIntervalSpy = vi.spyOn(globalThis, "clearInterval");
    mockState.resend.mockResolvedValue({ error: null });

    const { unmount } = await reachOtpScreen("ada@example.com");
    const resendBtn = screen.getByRole("button", { name: /resend verification code/i });

    await act(async () => {
      fireEvent.click(resendBtn);
      await Promise.resolve();
    });

    unmount();
    expect(clearIntervalSpy).toHaveBeenCalled();
    clearIntervalSpy.mockRestore();
  });

  it("disables both Back to Sign In controls while resend is pending and ignores stale resend resolution/errors after exit", async () => {
    let resolveResend;
    mockState.resend.mockImplementation(
      () => new Promise((res) => { resolveResend = res; })
    );
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");

    mockState.signUp.mockResolvedValue({
      data: { user: { id: "u-1", identities: [{ id: "id-1" }] }, session: null },
      error: null,
    });
    const { container } = renderAuth();
    openSignUpAndFill(container);
    await waitFor(() => {
      expect(screen.getByLabelText(/6-digit verification code/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /resend verification code/i }));

    const backButtons = screen.getAllByRole("button", { name: /back to sign in/i });
    expect(backButtons).toHaveLength(2);
    expect(backButtons[0].disabled).toBe(true);
    expect(backButtons[1].disabled).toBe(true);

    // Simulate leaving OTP view while Auth remains mounted
    const intervalsBeforeExit = setIntervalSpy.mock.calls.length;
    const reactPropsKey = Object.keys(backButtons[0]).find((k) => k.startsWith("__reactProps$"));
    await act(async () => {
      backButtons[0][reactPropsKey].onClick();
    });
    expect(screen.getByRole("heading", { name: /welcome back/i })).toBeTruthy();

    // Stale resend succeeds -> must NOT start hidden cooldown timer or leak notice/error
    await act(async () => {
      resolveResend({ error: null });
    });
    expect(setIntervalSpy.mock.calls.length).toBe(intervalsBeforeExit);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("heading", { name: /welcome back/i })).toBeTruthy();

    // Verify stale resend did not leave resend lock stuck if user re-enters OTP screen
    mockState.signUp.mockResolvedValueOnce({
      data: { user: { id: "u-2", identities: [{ id: "id-2" }] }, session: null },
      error: null,
    });
    mockState.resend.mockResolvedValueOnce({ error: null });
    openSignUpAndFill(container, { email: "grace@example.com" });
    await waitFor(() => {
      expect(screen.getByText("grace@example.com")).toBeTruthy();
    });
    const freshResendBtn = screen.getByRole("button", { name: /resend verification code/i });
    expect(freshResendBtn.disabled).toBe(false);
    fireEvent.click(freshResendBtn);
    await waitFor(() => {
      expect(mockState.resend).toHaveBeenCalledTimes(2);
    });

    setIntervalSpy.mockRestore();
  });
});

// ─── 5. Unverified Sign-In ───────────────────────────────────────────────────
describe("Auth.jsx — Unverified Email Sign-In", () => {
  it("transitions to OTP verification flow when sign-in returns email_not_confirmed", async () => {
    mockState.signInWithPassword.mockResolvedValue({
      data: null,
      error: { code: "email_not_confirmed", message: "Email not confirmed" },
    });

    const { container } = renderAuth();
    fireEvent.change(screen.getByPlaceholderText("jane@example.com"), {
      target: { value: "  Unverified@Example.com " },
    });
    fireEvent.change(screen.getByPlaceholderText("Your password"), {
      target: { value: "secret123" },
    });
    fireEvent.click(container.querySelector('button[type="submit"]'));

    await waitFor(() => {
      expect(screen.getByLabelText(/6-digit verification code/i)).toBeTruthy();
    });
    expect(screen.getByText("unverified@example.com")).toBeTruthy();
    expect(screen.getByText(/email verification required/i)).toBeTruthy();
  });

  it("keeps ambiguous message-only sign-in errors generic without entering OTP flow", async () => {
    mockState.signInWithPassword.mockResolvedValue({
      data: null,
      error: { message: "Email not confirmed (untrusted string without code)" },
    });

    const { container } = renderAuth();
    fireEvent.change(screen.getByPlaceholderText("jane@example.com"), {
      target: { value: "user@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Your password"), {
      target: { value: "secret123" },
    });
    fireEvent.click(container.querySelector('button[type="submit"]'));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to sign in. Please check your details and try again."
      );
    });
    expect(screen.queryByLabelText(/6-digit verification code/i)).toBeNull();
    expect(screen.queryByText(/untrusted string/i)).toBeNull();
  });
});

// ─── 6. ResetPassword URL & Error Sanitization ───────────────────────────────
describe("ResetPassword.jsx — Safe Error & URL Parameter Sanitization", () => {
  it("never renders raw error_description from query or hash parameters", async () => {
    window.history.replaceState(
      {},
      "",
      "/reset-password#error=access_denied&error_code=otp_expired&error_description=SPOOFED+PHISHING+MESSAGE"
    );

    renderResetPassword("/reset-password");

    await waitFor(() => {
      expect(screen.getByText(/your password reset link has expired/i)).toBeTruthy();
    });
    expect(screen.queryByText(/SPOOFED/i)).toBeNull();
    expect(screen.queryByText(/PHISHING/i)).toBeNull();
  });

  it("sanitizes query-string ?error=... and ignores raw error_description in ResetPassword", async () => {
    window.history.replaceState(
      {},
      "",
      "/reset-password?error=custom_bad_link&error_description=ARBITRARY+QUERY+SPOOF"
    );

    renderResetPassword("/reset-password");

    await waitFor(() => {
      expect(screen.getByText(/reset link invalid or expired/i)).toBeTruthy();
      expect(
        screen.getByText("Your password reset link is invalid or has expired. Please request a new reset link.")
      ).toBeTruthy();
    });
    expect(screen.queryByText(/ARBITRARY/i)).toBeNull();
    expect(screen.queryByText(/custom_bad_link/i)).toBeNull();
  });

  it("displays safe fallback message when updateUser fails with raw provider error", async () => {
    mockState.getSession.mockResolvedValue({
      data: { session: { user: { id: "u-1", email: "user@example.com" } } },
    });
    mockState.updateUser.mockResolvedValue({
      data: null,
      error: { code: "unknown_reset_err", message: "Internal GoTrue stack trace" },
    });

    renderResetPassword("/reset-password");

    await waitFor(() => {
      expect(screen.getByLabelText(/^new password$/i)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/^new password$/i), {
      target: { value: "NewPass123!" },
    });
    fireEvent.change(screen.getByLabelText(/confirm new password/i), {
      target: { value: "NewPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to update your password. Please request a new reset link."
      );
    });
    expect(screen.queryByText(/GoTrue/i)).toBeNull();
  });
});

// ─── 7. Google OAuth Loading & Back-Navigation Recovery ──────────────────────
describe("Auth.jsx — Google OAuth loading state & cancellation recovery", () => {
  function setVisibilityState(state) {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => state,
    });
  }

  afterEach(() => {
    setVisibilityState("visible");
  });

  it("initiates Google OAuth in Sign In mode, keeps loading while redirect is pending, and leaves email submit independent", async () => {
    mockState.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth?client_id=test" },
      error: null,
    });

    const { container } = renderAuth();
    const googleBtn = screen.getByRole("button", { name: /continue with google/i });
    const emailSubmitBtn = container.querySelector('button[type="submit"]');

    fireEvent.click(googleBtn);

    await waitFor(() => {
      expect(mockState.signInWithOAuth).toHaveBeenCalledWith({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
    });

    // Google button shows redirecting state & is disabled; email submit does NOT show "Signing in…"
    expect(googleBtn.disabled).toBe(true);
    expect(googleBtn.textContent).toContain("Redirecting to Google");
    expect(emailSubmitBtn.disabled).toBe(false);
    expect(emailSubmitBtn.textContent).toContain("Sign in");
    expect(screen.queryByText(/signing in…/i)).toBeNull();
  });

  it("initiates Google OAuth in Sign Up mode without turning email submit into Creating account…", async () => {
    mockState.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth?client_id=test" },
      error: null,
    });

    const { container } = renderAuth();
    fireEvent.click(screen.getByRole("button", { name: /^sign up$/i }));

    const googleBtn = screen.getByRole("button", { name: /continue with google/i });
    const emailSubmitBtn = container.querySelector('button[type="submit"]');
    fireEvent.click(googleBtn);

    await waitFor(() => {
      expect(googleBtn.textContent).toContain("Redirecting to Google");
    });

    expect(googleBtn.disabled).toBe(true);
    expect(emailSubmitBtn.disabled).toBe(false);
    expect(emailSubmitBtn.textContent).toContain("Create free account");
    expect(screen.queryByText(/creating account…/i)).toBeNull();
  });

  it("blocks rapid duplicate Google clicks so only one signInWithOAuth request runs", async () => {
    let resolveOAuth;
    mockState.signInWithOAuth.mockImplementation(
      () => new Promise((res) => { resolveOAuth = res; })
    );

    renderAuth();
    const googleBtn = screen.getByRole("button", { name: /continue with google/i });

    fireEvent.click(googleBtn);
    fireEvent.click(googleBtn);
    fireEvent.click(googleBtn);

    expect(mockState.signInWithOAuth).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveOAuth({
        data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth" },
        error: null,
      });
    });
  });

  it("resets loading, releases the guard, and displays a safe error when OAuth initiation fails", async () => {
    mockState.signInWithOAuth.mockResolvedValueOnce({
      data: null,
      error: { code: "unknown_oauth_err", message: "Raw provider secret leak: client_secret=xyz" },
    });

    renderAuth();
    const googleBtn = screen.getByRole("button", { name: /continue with google/i });
    fireEvent.click(googleBtn);

    await waitFor(() => {
      expect(googleBtn.disabled).toBe(false);
      expect(screen.getByRole("alert").textContent).toContain("Unable to sign in");
    });
    expect(screen.queryByText(/client_secret/i)).toBeNull();
    expect(googleBtn.textContent).toContain("Continue with Google");

    // Guard was released — user can retry
    mockState.signInWithOAuth.mockResolvedValueOnce({
      data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth" },
      error: null,
    });
    fireEvent.click(googleBtn);
    expect(mockState.signInWithOAuth).toHaveBeenCalledTimes(2);
  });

  it("resets loading and shows a safe error when Supabase returns no usable redirect URL", async () => {
    mockState.signInWithOAuth.mockResolvedValueOnce({
      data: { provider: "google", url: "" },
      error: null,
    });

    renderAuth();
    const googleBtn = screen.getByRole("button", { name: /continue with google/i });
    fireEvent.click(googleBtn);

    await waitFor(() => {
      expect(googleBtn.disabled).toBe(false);
      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to start sign-in with this provider right now"
      );
    });
  });

  it("recovers OAuth loading state on bfcache restoration (pageshow with persisted: true)", async () => {
    mockState.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth" },
      error: null,
    });

    renderAuth();
    const googleBtn = screen.getByRole("button", { name: /continue with google/i });
    fireEvent.click(googleBtn);

    await waitFor(() => {
      expect(googleBtn.disabled).toBe(true);
    });

    // Non-persisted pageshow should NOT clear loading prematurely
    await act(async () => {
      const ev = new Event("pageshow");
      Object.defineProperty(ev, "persisted", { value: false });
      window.dispatchEvent(ev);
    });
    expect(googleBtn.disabled).toBe(true);

    // Persisted bfcache restore (browser Back) MUST clear loading
    await act(async () => {
      const ev = new Event("pageshow");
      Object.defineProperty(ev, "persisted", { value: true });
      window.dispatchEvent(ev);
    });
    expect(googleBtn.disabled).toBe(false);
    expect(googleBtn.textContent).toContain("Continue with Google");
  });

  it("does not clear loading when hidden, and resets when returning to visible after cancellation", async () => {
    mockState.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth" },
      error: null,
    });

    renderAuth();
    const googleBtn = screen.getByRole("button", { name: /continue with google/i });
    fireEvent.click(googleBtn);

    await waitFor(() => {
      expect(googleBtn.disabled).toBe(true);
    });

    // Becoming hidden during redirect must NOT clear loading
    await act(async () => {
      setVisibilityState("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(googleBtn.disabled).toBe(true);

    // Returning to visible after user cancelled/navigated back clears loading
    await act(async () => {
      setVisibilityState("visible");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(googleBtn.disabled).toBe(false);
    expect(googleBtn.textContent).toContain("Continue with Google");
  });

  it("clears stale OAuth loading state when switching between Sign In and Sign Up", async () => {
    mockState.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth" },
      error: null,
    });

    renderAuth();
    const googleBtn = screen.getByRole("button", { name: /continue with google/i });
    fireEvent.click(googleBtn);

    await waitFor(() => {
      expect(googleBtn.disabled).toBe(true);
    });

    fireEvent.click(screen.getByRole("button", { name: /^sign up$/i }));
    const signUpGoogleBtn = screen.getByRole("button", { name: /continue with google/i });
    expect(signUpGoogleBtn.disabled).toBe(false);
    expect(signUpGoogleBtn.textContent).toContain("Continue with Google");
  });

  it("keeps email authentication loading independent so Google does not show redirecting spinner", async () => {
    let resolveSignIn;
    mockState.signInWithPassword.mockImplementation(
      () => new Promise((res) => { resolveSignIn = res; })
    );

    const { container } = renderAuth();
    fireEvent.change(screen.getByPlaceholderText("jane@example.com"), {
      target: { value: "dev@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Your password"), {
      target: { value: "secret123" },
    });
    fireEvent.click(container.querySelector('button[type="submit"]'));

    await waitFor(() => {
      expect(screen.getByText(/signing in…/i)).toBeTruthy();
    });
    const googleBtn = screen.getByRole("button", { name: /continue with google/i });
    expect(googleBtn.disabled).toBe(true);
    expect(googleBtn.textContent).toContain("Continue with Google");
    expect(googleBtn.textContent).not.toContain("Redirecting");

    await act(async () => {
      resolveSignIn({ data: { session: null }, error: { code: "invalid_credentials" } });
    });
    expect(googleBtn.disabled).toBe(false);
  });

  it("removes pageshow and visibilitychange recovery listeners on unmount", () => {
    const removeWindowSpy = vi.spyOn(window, "removeEventListener");
    const removeDocSpy = vi.spyOn(document, "removeEventListener");

    const { unmount } = renderAuth();
    unmount();

    expect(removeWindowSpy).toHaveBeenCalledWith("pageshow", expect.any(Function));
    expect(removeDocSpy).toHaveBeenCalledWith("visibilitychange", expect.any(Function));

    removeWindowSpy.mockRestore();
    removeDocSpy.mockRestore();
  });

  it("ignores visibility changes while signInWithOAuth is still pending before a redirect URL is received", async () => {
    let resolveOAuth;
    mockState.signInWithOAuth.mockImplementation(
      () => new Promise((res) => { resolveOAuth = res; })
    );

    renderAuth();
    const googleBtn = screen.getByRole("button", { name: /continue with google/i });
    fireEvent.click(googleBtn);

    expect(googleBtn.disabled).toBe(true);
    expect(googleBtn.textContent).toContain("Redirecting to Google");

    // User switches tabs and returns BEFORE Supabase resolves with a redirect URL
    await act(async () => {
      setVisibilityState("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(async () => {
      setVisibilityState("visible");
      document.dispatchEvent(new Event("visibilitychange"));
    });

    // OAuth loading must NOT be cleared prematurely while initiation is still pending
    expect(googleBtn.disabled).toBe(true);
    expect(googleBtn.textContent).toContain("Redirecting to Google");

    // Resolve with a valid redirect URL -> redirect is now pending
    await act(async () => {
      resolveOAuth({
        data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth" },
        error: null,
      });
    });
    expect(googleBtn.disabled).toBe(true);

    // Once redirect is pending, a subsequent hidden -> visible return DOES clear loading
    await act(async () => {
      setVisibilityState("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(googleBtn.disabled).toBe(true);

    await act(async () => {
      setVisibilityState("visible");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(googleBtn.disabled).toBe(false);
    expect(googleBtn.textContent).toContain("Continue with Google");
  });

  it("isolates a stale rejected OAuth request R1 so it cannot clear a newer R2 attempt", async () => {
    let rejectR1;
    let resolveR2;
    mockState.signInWithOAuth
      .mockImplementationOnce(() => new Promise((_res, rej) => { rejectR1 = rej; }))
      .mockImplementationOnce(() => new Promise((res) => { resolveR2 = res; }));

    renderAuth();
    // 1. Start R1 in Sign In
    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));
    expect(mockState.signInWithOAuth).toHaveBeenCalledTimes(1);

    // 2. Invalidate R1 by switching to Sign Up
    fireEvent.click(screen.getByRole("button", { name: /^sign up$/i }));
    const signUpGoogleBtn = screen.getByRole("button", { name: /continue with google/i });
    expect(signUpGoogleBtn.disabled).toBe(false);

    // 3. Start R2 in Sign Up
    fireEvent.click(signUpGoogleBtn);
    expect(mockState.signInWithOAuth).toHaveBeenCalledTimes(2);
    expect(signUpGoogleBtn.disabled).toBe(true);
    expect(signUpGoogleBtn.textContent).toContain("Redirecting to Google");

    // 4. Reject stale R1 -> must NOT clear R2's loading state or display an error
    await act(async () => {
      rejectR1(new Error("Stale R1 network failure"));
    });
    expect(signUpGoogleBtn.disabled).toBe(true);
    expect(signUpGoogleBtn.textContent).toContain("Redirecting to Google");
    expect(screen.queryByRole("alert")).toBeNull();

    // 5. R2 still completes normally and can recover on bfcache Back
    await act(async () => {
      resolveR2({
        data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth" },
        error: null,
      });
    });
    expect(signUpGoogleBtn.disabled).toBe(true);
  });

  it("rejects javascript: and malformed redirect URLs, clears loading, shows safe error, and allows retry", async () => {
    mockState.signInWithOAuth
      .mockResolvedValueOnce({
        data: { provider: "google", url: "javascript:alert(1)" },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { provider: "google", url: "not a valid url" },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { provider: "google", url: "https://accounts.google.com/o/oauth2/v2/auth" },
        error: null,
      });

    renderAuth();
    const googleBtn = screen.getByRole("button", { name: /continue with google/i });

    // javascript: URL rejected
    fireEvent.click(googleBtn);
    await waitFor(() => {
      expect(googleBtn.disabled).toBe(false);
      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to start sign-in with this provider right now"
      );
    });
    expect(screen.queryByText(/javascript:/i)).toBeNull();

    // Malformed URL rejected
    fireEvent.click(googleBtn);
    await waitFor(() => {
      expect(googleBtn.disabled).toBe(false);
      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to start sign-in with this provider right now"
      );
    });

    // Retry succeeds with valid HTTPS URL
    fireEvent.click(googleBtn);
    await waitFor(() => {
      expect(googleBtn.disabled).toBe(true);
      expect(googleBtn.textContent).toContain("Redirecting to Google");
    });
    expect(mockState.signInWithOAuth).toHaveBeenCalledTimes(3);
  });
});
