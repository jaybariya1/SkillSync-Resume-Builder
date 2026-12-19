import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  User, Mail, Lock, Eye, EyeOff, ArrowLeft,
  Github,
  ArrowRight, ShieldCheck, CheckCircle2,
} from "lucide-react";
import { supabase } from "../lib/supabaseClient.js";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import BrandLogo from "../components/navigation/BrandLogo.jsx";
import {
  formatAuthError,
  isDuplicateAccountError,
  isUnverifiedEmailError,
} from "../lib/authErrors.js";

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeName(value) {
  return String(value || "").trim().replace(/\s+/g, " ");
}


const GoogleIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" x="0px" y="0px" width="20" height="20" viewBox="0 0 30 30">
    <path d="M 15.003906 3 C 8.3749062 3 3 8.373 3 15 C 3 21.627 8.3749062 27 15.003906 27 C 25.013906 27 27.269078 17.707 26.330078 13 L 25 13 L 22.732422 13 L 15 13 L 15 17 L 22.738281 17 C 21.848702 20.448251 18.725955 23 15 23 C 10.582 23 7 19.418 7 15 C 7 10.582 10.582 7 15 7 C 17.009 7 18.839141 7.74575 20.244141 8.96875 L 23.085938 6.1289062 C 20.951937 4.1849063 18.116906 3 15.003906 3 z"></path>
</svg>
);


function PasswordStrength({ password }) {
  const score = [
    password.length >= 8,
    /[A-Z]/.test(password),
    /[0-9]/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ].filter(Boolean).length;
  const labels = ["", "Weak", "Fair", "Good", "Strong"];
  const colors = ["", "#ef4444", "#f59e0b", "#3b82f6", "#22c55e"];
  if (!password) return null;
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: "flex", gap: 4, marginBottom: 4 }}>
        {[0,1,2,3].map(i => (
          <div key={i} style={{
            height: 3, flex: 1, borderRadius: 99, transition: "background 0.3s",
            background: i < score ? colors[score] : "#e5e7eb",
          }} />
        ))}
      </div>
      <p style={{ fontSize: 11.5, fontWeight: 600, color: colors[score] || "#9ca3af", margin: 0 }}>
        {labels[score] || "Too short"}
      </p>
    </div>
  );
}

export default function Auth() {
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get("mode") === "forgot" ? "forgot" : "signin";
  const [isSignUp, setIsSignUp] = useState(false);
  const [isForgot, setIsForgot] = useState(initialMode === "forgot");
  const [resetSent, setResetSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [oauthProvider, setOauthProvider] = useState(null); // null | "google" | "github"
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [formData, setFormData] = useState({ name: "", email: "", password: "", confirmPassword: "" });
  const [errors, setErrors] = useState({});
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState("");
  const [verificationReason, setVerificationReason] = useState("signup"); // "signup" | "unverified"
  const [otpCode, setOtpCode] = useState("");
  const [otpNotice, setOtpNotice] = useState("");
  const [isResending, setIsResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const otpEpochRef = useRef(0);
  const submitInFlightRef = useRef(null);
  const resendInFlightRef = useRef(null);
  const oauthInFlightRef = useRef(null);
  const oauthRedirectPendingRef = useRef(false);
  const oauthSawHiddenRef = useRef(false);
  const cooldownTimerRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const auth = useAuth();
  const callbackAuthError =
    typeof location.state?.authError === "string" && location.state.authError.trim()
      ? location.state.authError.trim()
      : "";

  const resetOAuthState = useCallback(() => {
    oauthInFlightRef.current = null;
    oauthRedirectPendingRef.current = false;
    oauthSawHiddenRef.current = false;
    if (mountedRef.current) {
      setOauthProvider(null);
    }
  }, []);

  const clearCooldownTimer = useCallback(() => {
    if (cooldownTimerRef.current !== null) {
      clearInterval(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
  }, []);

  const startResendCooldown = useCallback((epoch) => {
    clearCooldownTimer();
    setResendCooldown(RESEND_COOLDOWN_SECONDS);
    cooldownTimerRef.current = setInterval(() => {
      if (!mountedRef.current || epoch !== otpEpochRef.current) {
        clearCooldownTimer();
        return;
      }
      setResendCooldown((prev) => {
        if (prev <= 1) {
          clearCooldownTimer();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [clearCooldownTimer]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      otpEpochRef.current += 1;
      submitInFlightRef.current = null;
      resendInFlightRef.current = null;
      oauthInFlightRef.current = null;
      oauthRedirectPendingRef.current = false;
      oauthSawHiddenRef.current = false;
      clearCooldownTimer();
    };
  }, [clearCooldownTimer]);

  // Recover OAuth loading state when returning via browser bfcache (Back) or after tab/page was hidden
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return undefined;
    }

    const handlePageShow = (event) => {
      if (event?.persisted && (oauthInFlightRef.current !== null || oauthRedirectPendingRef.current)) {
        resetOAuthState();
      }
    };

    const handleVisibilityChange = () => {
      if (!oauthRedirectPendingRef.current) {
        return;
      }
      if (document.visibilityState === "hidden") {
        oauthSawHiddenRef.current = true;
      } else if (document.visibilityState === "visible" && oauthSawHiddenRef.current) {
        resetOAuthState();
      }
    };

    window.addEventListener("pageshow", handlePageShow);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [resetOAuthState]);

  useEffect(() => {
    if (auth?.isRecovery) {
      navigate("/reset-password", { replace: true });
    }
  }, [auth?.isRecovery, navigate]);

  useEffect(() => {
    if (!callbackAuthError) return;
    setErrors((prev) => ({ ...prev, general: callbackAuthError }));
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [callbackAuthError, location.pathname, location.search, navigate]);

  const enterVerificationView = useCallback((email, reason = "signup") => {
    otpEpochRef.current += 1;
    resendInFlightRef.current = null;
    resetOAuthState();
    clearCooldownTimer();
    setPendingVerificationEmail(email);
    setVerificationReason(reason);
    setOtpCode("");
    setOtpNotice("");
    setIsResending(false);
    setResendCooldown(0);
    setErrors({});
  }, [clearCooldownTimer, resetOAuthState]);

  const exitVerificationView = useCallback(() => {
    otpEpochRef.current += 1;
    submitInFlightRef.current = null;
    resendInFlightRef.current = null;
    clearCooldownTimer();
    setIsLoading(false);
    setIsResending(false);
    setPendingVerificationEmail("");
    setVerificationReason("signup");
    setOtpCode("");
    setOtpNotice("");
    setResendCooldown(0);
    setIsSignUp(false);
    setIsForgot(false);
    setErrors({});
  }, [clearCooldownTimer]);

  const update = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors(prev => ({ ...prev, [field]: "" }));
  };

  const validate = () => {
    const e = {};
    const trimmedEmail = normalizeEmail(formData.email);
    const trimmedName = normalizeName(formData.name);
    if (!trimmedEmail) e.email = "Email is required";
    else if (!/\S+@\S+\.\S+/.test(trimmedEmail)) e.email = "Enter a valid email";
    if (!formData.password) e.password = "Password is required";
    else if (formData.password.length < 6) e.password = "At least 6 characters";
    if (isSignUp) {
      if (!trimmedName) e.name = "Name is required";
      if (!formData.confirmPassword) e.confirmPassword = "Please confirm your password";
      else if (formData.password !== formData.confirmPassword) e.confirmPassword = "Passwords don't match";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (evt) => {
    evt.preventDefault();
    if (submitInFlightRef.current !== null) return;
    if (!validate()) return;

    const normalizedEmail = normalizeEmail(formData.email);
    const normalizedName = normalizeName(formData.name);

    const reqId = ++requestSeqRef.current;
    submitInFlightRef.current = reqId;
    resetOAuthState();
    setIsLoading(true);
    setErrors({});
    try {
      let data, error;
      if (isSignUp) {
        ({ data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password: formData.password,
          options: { data: { name: normalizedName, full_name: normalizedName } },
        }));
      } else {
        ({ data, error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password: formData.password,
        }));
      }

      if (!mountedRef.current) return;

      if (error) {
        if (isSignUp && isDuplicateAccountError(error)) {
          enterVerificationView(normalizedEmail, "signup");
          return;
        }
        if (!isSignUp && isUnverifiedEmailError(error)) {
          enterVerificationView(normalizedEmail, "unverified");
          return;
        }
        setErrors({ general: formatAuthError(error, isSignUp ? "signup" : "signin") });
        return;
      }

      if (isSignUp) {
        if (data?.session) {
          navigate("/dashboard");
        } else {
          // Neutral transition for both new unconfirmed accounts and duplicate-email
          // responses (`identities: []`) so account existence is never disclosed.
          enterVerificationView(normalizedEmail, "signup");
        }
      } else if (data?.session) {
        navigate("/dashboard");
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (isSignUp && isDuplicateAccountError(err)) {
        enterVerificationView(normalizedEmail, "signup");
        return;
      }
      if (!isSignUp && isUnverifiedEmailError(err)) {
        enterVerificationView(normalizedEmail, "unverified");
        return;
      }
      setErrors({ general: formatAuthError(err, isSignUp ? "signup" : "signin") });
    } finally {
      if (submitInFlightRef.current === reqId) {
        submitInFlightRef.current = null;
        if (mountedRef.current) {
          setIsLoading(false);
        }
      }
    }
  };

  const handleVerifyOtp = async (evt) => {
    evt.preventDefault();
    if (submitInFlightRef.current !== null || !pendingVerificationEmail) return;

    const cleanedToken = otpCode.replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (cleanedToken.length !== OTP_LENGTH) {
      setErrors({ otp: "Enter the 6-digit verification code." });
      return;
    }

    const epoch = otpEpochRef.current;
    const reqId = ++requestSeqRef.current;
    submitInFlightRef.current = reqId;
    setIsLoading(true);
    setErrors({});
    setOtpNotice("");
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: pendingVerificationEmail,
        token: cleanedToken,
        type: "signup",
      });
      if (
        !mountedRef.current ||
        epoch !== otpEpochRef.current ||
        submitInFlightRef.current !== reqId
      ) {
        return;
      }
      if (error) {
        setErrors({ otp: formatAuthError(error, "otp") });
        return;
      }
      if (data?.session) {
        setOtpCode("");
        clearCooldownTimer();
        navigate("/dashboard");
        return;
      }
      setErrors({
        general: "Verification completed, but no active session was returned. Please sign in.",
      });
    } catch (err) {
      if (
        !mountedRef.current ||
        epoch !== otpEpochRef.current ||
        submitInFlightRef.current !== reqId
      ) {
        return;
      }
      setErrors({ otp: formatAuthError(err, "otp") });
    } finally {
      if (submitInFlightRef.current === reqId) {
        submitInFlightRef.current = null;
        if (mountedRef.current) {
          setIsLoading(false);
        }
      }
    }
  };

  const handleResendOtp = async () => {
    if (resendInFlightRef.current !== null || resendCooldown > 0 || !pendingVerificationEmail) {
      return;
    }

    const epoch = otpEpochRef.current;
    const reqId = ++requestSeqRef.current;
    resendInFlightRef.current = reqId;
    setIsResending(true);
    setErrors({});
    setOtpNotice("");
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: pendingVerificationEmail,
      });
      if (
        !mountedRef.current ||
        epoch !== otpEpochRef.current ||
        resendInFlightRef.current !== reqId
      ) {
        return;
      }
      if (error) {
        setErrors({ general: formatAuthError(error, "resend") });
        return;
      }
      setOtpNotice("If this email can receive verification codes, a new 6-digit code has been sent.");
      startResendCooldown(epoch);
    } catch (err) {
      if (
        !mountedRef.current ||
        epoch !== otpEpochRef.current ||
        resendInFlightRef.current !== reqId
      ) {
        return;
      }
      setErrors({ general: formatAuthError(err, "resend") });
    } finally {
      if (resendInFlightRef.current === reqId) {
        resendInFlightRef.current = null;
        if (mountedRef.current) {
          setIsResending(false);
        }
      }
    }
  };

  const handleSocialAuth = async (provider) => {
    if (oauthInFlightRef.current !== null || submitInFlightRef.current !== null) return;

    const reqId = ++requestSeqRef.current;
    oauthInFlightRef.current = reqId;
    oauthRedirectPendingRef.current = false;
    oauthSawHiddenRef.current = false;
    setOauthProvider(provider);
    setErrors({});

    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });

      if (!mountedRef.current || oauthInFlightRef.current !== reqId) return;

      if (error) {
        resetOAuthState();
        setErrors({ general: formatAuthError(error, isSignUp ? "signup" : "signin") });
        return;
      }

      const rawUrl = typeof data?.url === "string" ? data.url.trim() : "";
      let hasUsableUrl = false;
      if (rawUrl) {
        try {
          const parsed = new URL(rawUrl);
          hasUsableUrl = parsed.protocol === "https:" || parsed.protocol === "http:";
        } catch {
          hasUsableUrl = false;
        }
      }

      if (!hasUsableUrl) {
        resetOAuthState();
        setErrors({
          general: "Unable to start sign-in with this provider right now. Please try again.",
        });
        return;
      }

      // Keep loading & guard active while the browser navigates away; recovered via
      // pageshow (bfcache), visibilitychange (hidden -> visible), or mode switch.
      oauthRedirectPendingRef.current = true;
    } catch (err) {
      if (!mountedRef.current || oauthInFlightRef.current !== reqId) return;
      resetOAuthState();
      setErrors({ general: formatAuthError(err, isSignUp ? "signup" : "signin") });
    }
  };

  const handleForgotSubmit = async (evt) => {
    evt.preventDefault();
    if (submitInFlightRef.current !== null) return;
    const e = {};
    const trimmedEmail = normalizeEmail(formData.email);
    if (!trimmedEmail) e.email = "Email is required";
    else if (!/\S+@\S+\.\S+/.test(trimmedEmail)) e.email = "Enter a valid email";
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    const reqId = ++requestSeqRef.current;
    submitInFlightRef.current = reqId;
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (!mountedRef.current || submitInFlightRef.current !== reqId) return;
      if (error) {
        setErrors({ general: formatAuthError(error, "forgot") });
        return;
      }
      setResetSent(true);
    } catch (err) {
      if (!mountedRef.current || submitInFlightRef.current !== reqId) return;
      setErrors({ general: formatAuthError(err, "forgot") });
    } finally {
      if (submitInFlightRef.current === reqId) {
        submitInFlightRef.current = null;
        if (mountedRef.current) {
          setIsLoading(false);
        }
      }
    }
  };

  const openForgotMode = () => {
    resetOAuthState();
    setIsForgot(true);
    setResetSent(false);
    setErrors({});
  };

  const backToSignIn = () => {
    resetOAuthState();
    setIsForgot(false);
    setResetSent(false);
    setIsSignUp(false);
    setErrors({});
  };

  const switchMode = () => {
    resetOAuthState();
    setIsSignUp(v => !v);
    setIsForgot(false);
    setResetSent(false);
    setFormData({ name: "", email: "", password: "", confirmPassword: "" });
    setErrors({});
  };

  const inputCls = (hasErr) => `auth-input${hasErr ? " auth-input-err" : ""}`;

  /* ── Email OTP Verification ── */
  if (pendingVerificationEmail) {
    const isUnverifiedPrompt = verificationReason === "unverified";
    return (
      <div className="auth-page">
        <style>{CSS}</style>
        <div className="auth-topbar">
          <BrandLogo to="/" size="md" />
          <button
            type="button"
            onClick={exitVerificationView}
            disabled={isLoading || isResending}
            className="auth-back-btn"
          >
            <ArrowLeft size={14} aria-hidden="true" /> Back to Sign In
          </button>
        </div>

        <div className="auth-form-area">
          <div className="auth-form-card auth-card-enter">
            <div className="auth-form-heading" style={{ textAlign: "center" }}>
              <div className="auth-success-icon" style={{ width: 60, height: 60 }}>
                <Mail size={24} color="#fff" aria-hidden="true" />
              </div>
              <span className="auth-success-badge">
                {isUnverifiedPrompt ? "Email verification required" : "Verify your email"}
              </span>
              <h2 className="auth-form-title">Check your inbox</h2>
              <p id="auth-otp-hint" className="auth-form-subtitle" style={{ lineHeight: 1.6 }}>
                {isUnverifiedPrompt ? (
                  <>
                    Please verify your email address before signing in. Enter the 6-digit code
                    sent to <strong style={{ color: "#c2410c" }}>{pendingVerificationEmail}</strong>,
                    or request a new code below.
                  </>
                ) : (
                  <>
                    If an account can be created for{" "}
                    <strong style={{ color: "#c2410c" }}>{pendingVerificationEmail}</strong>, we
                    sent a 6-digit verification code. Enter it below to continue.
                  </>
                )}
              </p>
            </div>

            {errors.general && (
              <div role="alert" className="auth-error-banner">
                <ShieldCheck size={14} aria-hidden="true" /> {errors.general}
              </div>
            )}

            {otpNotice && (
              <div role="status" aria-live="polite" className="auth-info-banner">
                <CheckCircle2 size={14} aria-hidden="true" /> {otpNotice}
              </div>
            )}

            <form onSubmit={handleVerifyOtp} className="auth-form" noValidate>
              <div className="auth-field">
                <label htmlFor="auth-otp-input" className="auth-label">
                  6-digit verification code
                </label>
                <input
                  id="auth-otp-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={OTP_LENGTH}
                  placeholder="000000"
                  value={otpCode}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, OTP_LENGTH);
                    setOtpCode(digitsOnly);
                    if (errors.otp) setErrors((prev) => ({ ...prev, otp: "" }));
                  }}
                  disabled={isLoading}
                  aria-invalid={errors.otp ? "true" : undefined}
                  aria-describedby={errors.otp ? "auth-otp-hint auth-otp-error" : "auth-otp-hint"}
                  className={`auth-otp-input${errors.otp ? " auth-input-err" : ""}`}
                />
                {errors.otp && (
                  <p id="auth-otp-error" role="alert" className="auth-field-error">
                    {errors.otp}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="auth-submit-btn"
              >
                {isLoading ? (
                  <><div className="auth-spinner" aria-hidden="true" />Verifying code…</>
                ) : (
                  <>Verify email<ArrowRight size={16} aria-hidden="true" /></>
                )}
              </button>
            </form>

            <div className="auth-resend-wrap">
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={isResending || resendCooldown > 0 || isLoading}
                className="auth-secondary-btn"
              >
                {isResending
                  ? "Sending code…"
                  : resendCooldown > 0
                    ? `Resend code in ${resendCooldown}s`
                    : "Resend verification code"}
              </button>
              <span className="sr-only" role="status" aria-live="polite">
                {resendCooldown > 0
                  ? `You can resend a verification code in ${resendCooldown} seconds.`
                  : ""}
              </span>
            </div>

            <p className="auth-toggle-text">
              <button
                type="button"
                onClick={exitVerificationView}
                disabled={isLoading || isResending}
                className="auth-toggle-link"
              >
                Back to Sign In
              </button>
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <style>{CSS}</style>

      {/* Top bar */}
      <div className="auth-topbar">
        <BrandLogo to="/" size="md" />
        <button onClick={() => navigate("/")} className="auth-back-btn">
          <ArrowLeft size={14} /> Back to home
        </button>
      </div>

      {/* Centered form */}
      <div className="auth-form-area">
        {isForgot ? (
          <div className="auth-form-card auth-card-enter">
            {resetSent ? (
              <div className="auth-success-card" style={{ padding: "40px 32px" }}>
                <div className="auth-success-icon"><Mail size={26} color="#fff" /></div>
                <span className="auth-success-badge">Reset link sent</span>
                <h2 className="auth-success-title">Check your email</h2>
                <p className="auth-success-body">
                  If an account exists for{" "}
                  <strong style={{ color: "#f97316" }}>{formData.email.trim()}</strong>, we&apos;ve sent a password reset link. Check your inbox and spam folder.
                </p>
                <button type="button" onClick={backToSignIn} className="auth-primary-btn">
                  Back to Sign In <ArrowRight size={16} />
                </button>
              </div>
            ) : (
              <>
                <div className="auth-form-heading">
                  <h2 className="auth-form-title">Reset your password</h2>
                  <p className="auth-form-subtitle">
                    Enter your email address and we&apos;ll send you a link to reset your password.
                  </p>
                </div>

                {errors.general && (
                  <div role="alert" className="auth-error-banner">
                    <ShieldCheck size={14} aria-hidden="true" /> {errors.general}
                  </div>
                )}

                <form onSubmit={handleForgotSubmit} className="auth-form">
                  <div className="auth-field">
                    <label className="auth-label">Email address</label>
                    <div className="auth-input-wrap">
                      <Mail size={15} color={errors.email ? "#ef4444" : "#d97706"} className="auth-input-icon" />
                      <input
                        type="email"
                        placeholder="jane@example.com"
                        value={formData.email}
                        onChange={e => update("email", e.target.value)}
                        disabled={isLoading}
                        className={inputCls(errors.email)}
                      />
                    </div>
                    {errors.email && <p className="auth-field-error">{errors.email}</p>}
                  </div>

                  <button type="submit" disabled={isLoading} className="auth-submit-btn">
                    {isLoading ? (
                      <><div className="auth-spinner" />Sending reset link…</>
                    ) : (
                      <>Send reset link<ArrowRight size={16} /></>
                    )}
                  </button>
                </form>

                <p className="auth-toggle-text">
                  Remember your password?{" "}
                  <button type="button" onClick={backToSignIn} disabled={isLoading} className="auth-toggle-link">
                    Back to Sign In
                  </button>
                </p>
              </>
            )}
          </div>
        ) : (
        <div className="auth-form-card auth-card-enter">

          {/* Mode tabs */}
          <div className="auth-tabs">
            {["Sign In", "Sign Up"].map((label, idx) => (
              <button key={label}
                type="button"
                disabled={isLoading}
                onClick={() => isSignUp !== (idx === 1) && switchMode()}
                className={`auth-tab${isSignUp === (idx === 1) ? " auth-tab-active" : ""}`}>
                {label}
              </button>
            ))}
          </div>

          {/* Heading */}
          <div className="auth-form-heading">
            <h2 className="auth-form-title">
              {isSignUp ? "Create your account" : "Welcome back"}
            </h2>
            <p className="auth-form-subtitle">
              {isSignUp ? "Start building AI-powered resumes for free" : "Sign in to continue to your dashboard"}
            </p>
          </div>

          {/* Social */}
          <div className="auth-social-row">
            {[
              { provider: "google", label: "Google", icon: GoogleIcon, color: "#ea4335" },
              { provider: "github", label: "GitHub", icon: Github, color: "#24292e" },
            ].map(({ provider, label, icon, color }) => {
              const isProviderLoading = oauthProvider === provider;
              return (
                <button
                  key={provider}
                  type="button"
                  onClick={() => handleSocialAuth(provider)}
                  disabled={isLoading || oauthProvider !== null}
                  aria-busy={isProviderLoading || undefined}
                  className="auth-social-btn"
                >
                  {isProviderLoading ? (
                    <>
                      <div className="auth-spinner auth-spinner-dark" aria-hidden="true" />
                      <span>Redirecting to {label}…</span>
                    </>
                  ) : (
                    <>
                      {React.createElement(icon, { size: 16, color, "aria-hidden": "true" })}
                      <span>Continue with {label}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>

          {/* Divider */}
          <div className="auth-divider">
            <div className="auth-divider-line" />
            <span className="auth-divider-text">or use email</span>
            <div className="auth-divider-line" />
          </div>

          {/* Error banner */}
          {errors.general && (
            <div role="alert" className="auth-error-banner">
              <ShieldCheck size={14} aria-hidden="true" /> {errors.general}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="auth-form">
            {isSignUp && (
              <div className="auth-field">
                <label className="auth-label">Full name</label>
                <div className="auth-input-wrap">
                  <User size={15} color={errors.name ? "#ef4444" : "#d97706"} className="auth-input-icon" />
                  <input type="text" placeholder="Jane Smith" value={formData.name}
                    onChange={e => update("name", e.target.value)} disabled={isLoading}
                    className={inputCls(errors.name)} />
                </div>
                {errors.name && <p className="auth-field-error">{errors.name}</p>}
              </div>
            )}

            <div className="auth-field">
              <label className="auth-label">Email address</label>
              <div className="auth-input-wrap">
                <Mail size={15} color={errors.email ? "#ef4444" : "#d97706"} className="auth-input-icon" />
                <input type="email" placeholder="jane@example.com" value={formData.email}
                  onChange={e => update("email", e.target.value)} disabled={isLoading}
                  className={inputCls(errors.email)} />
              </div>
              {errors.email && <p className="auth-field-error">{errors.email}</p>}
            </div>

            <div className="auth-field">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <label className="auth-label">Password</label>
                {!isSignUp && <button type="button" onClick={openForgotMode} className="auth-forgot">Forgot password?</button>}
              </div>
              <div className="auth-input-wrap">
                <Lock size={15} color={errors.password ? "#ef4444" : "#d97706"} className="auth-input-icon" />
                <input type={showPassword ? "text" : "password"}
                  placeholder={isSignUp ? "Min. 6 characters" : "Your password"}
                  value={formData.password} onChange={e => update("password", e.target.value)}
                  disabled={isLoading} className={`${inputCls(errors.password)} auth-input-pr`} />
                <button type="button" onClick={() => setShowPassword(v => !v)} className="auth-eye-btn">
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {isSignUp && <PasswordStrength password={formData.password} />}
              {errors.password && <p className="auth-field-error">{errors.password}</p>}
            </div>

            {isSignUp && (
              <div className="auth-field">
                <label className="auth-label">Confirm password</label>
                <div className="auth-input-wrap">
                  <Lock size={15} color={errors.confirmPassword ? "#ef4444" : "#d97706"} className="auth-input-icon" />
                  <input type={showConfirmPw ? "text" : "password"} placeholder="Same as above"
                    value={formData.confirmPassword} onChange={e => update("confirmPassword", e.target.value)}
                    disabled={isLoading} className={`${inputCls(errors.confirmPassword)} auth-input-pr`} />
                  <button type="button" onClick={() => setShowConfirmPw(v => !v)} className="auth-eye-btn">
                    {showConfirmPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                {errors.confirmPassword && <p className="auth-field-error">{errors.confirmPassword}</p>}
              </div>
            )}

            <button type="submit" disabled={isLoading} className="auth-submit-btn">
              {isLoading ? (
                <><div className="auth-spinner" />{isSignUp ? "Creating account…" : "Signing in…"}</>
              ) : (
                <>{isSignUp ? "Create free account" : "Sign in"}<ArrowRight size={16} /></>
              )}
            </button>
          </form>

          {/* Toggle */}
          <p className="auth-toggle-text">
            {isSignUp ? "Already have an account? " : "Don't have an account? "}
            <button type="button" onClick={switchMode} disabled={isLoading} className="auth-toggle-link">
              {isSignUp ? "Sign in" : "Sign up — it's free"}
            </button>
          </p>

          {/* Trust */}
          <div className="auth-trust">
            <ShieldCheck size={13} color="#a3a3a3" />
            <span className="auth-trust-text">256-bit SSL encryption · No credit card required</span>
          </div>

        </div>
        )}
      </div>
    </div>
  );
}

/* ──────────────────────── CSS ──────────────────────── */
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;0,9..40,800;0,9..40,900;1,9..40,500&display=swap');

  *, *::before, *::after { box-sizing: border-box; }

  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes cardEnter { from { opacity:0; transform:translateY(18px); } to { opacity:1; transform:translateY(0); } }

  .auth-page {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    font-family: 'DM Sans', system-ui, sans-serif;
    background: #fafaf9;
  }

  .auth-topbar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 18px 32px;
    border-bottom: 1px solid #f0ede8;
    background: #fff;
  }

  .auth-logo { display: flex; align-items: center; gap: 10px; background: none; border: none; cursor: pointer; padding: 0; }
  .auth-logo-icon { width: 34px; height: 34px; border-radius: 9px; background: linear-gradient(135deg,#f97316,#dc2626); display:flex; align-items:center; justify-content:center; box-shadow: 0 3px 10px rgba(249,115,22,0.45); transition: transform 0.2s; }
  .auth-logo:hover .auth-logo-icon { transform: scale(1.05); }
  .auth-logo-text { color: #1c0a00; font-weight: 800; font-size: 16px; letter-spacing: -0.02em; }
  .auth-logo-badge { background: rgba(249,115,22,0.1); border: 1px solid rgba(249,115,22,0.3); color: #f97316; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; padding: 2px 7px; border-radius: 99px; }

  .auth-back-btn { display: flex; align-items: center; gap: 6px; background: none; border: none; cursor: pointer; color: #a8a29e; font-size: 13px; font-weight: 500; padding: 0; font-family: inherit; transition: color 0.2s; }
  .auth-back-btn:hover { color: #292524; }

  .auth-card-enter { animation: cardEnter 0.5s cubic-bezier(0.22,1,0.36,1) both; }

  .auth-form-area { flex: 1; display: flex; align-items: center; justify-content: center; padding: 40px 24px; }
  .auth-form-card { width: 100%; max-width: 420px; display: flex; flex-direction: column; }

  .auth-tabs { display: flex; background: #f0ece7; border-radius: 12px; padding: 4px; margin-bottom: 28px; }
  .auth-tab { flex: 1; padding: 9px 0; border: none; background: none; border-radius: 9px; font-size: 13.5px; font-weight: 600; color: #a8a29e; cursor: pointer; transition: all 0.2s; font-family: inherit; }
  .auth-tab-active { background: #fff; color: #1c0a00; box-shadow: 0 1px 6px rgba(0,0,0,0.1); }

  .auth-form-heading { margin-bottom: 24px; }
  .auth-form-title { font-size: 26px; font-weight: 800; color: #1c0a00; letter-spacing: -0.025em; margin: 0 0 6px; }
  .auth-form-subtitle { font-size: 13.5px; color: #78716c; margin: 0; }

  .auth-social-row { display: flex; flex-direction: column; gap: 10px; margin-bottom: 20px; }
  .auth-social-btn { display: flex; align-items: center; justify-content: center; gap: 10px; padding: 11px 16px; background: #fff; border: 1.5px solid #e7e4df; border-radius: 12px; font-size: 13.5px; font-weight: 600; color: #292524; cursor: pointer; transition: all 0.18s; box-shadow: 0 1px 3px rgba(0,0,0,0.04); font-family: inherit; }
  .auth-social-btn:hover:not(:disabled) { background: #f9f7f5; border-color: #d0cbc4; transform: translateY(-1px); box-shadow: 0 3px 10px rgba(0,0,0,0.07); }
  .auth-social-btn:disabled { opacity: 0.55; cursor: not-allowed; }

  .auth-divider { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; }
  .auth-divider-line { flex: 1; height: 1px; background: #e7e4df; }
  .auth-divider-text { font-size: 12px; color: #a8a29e; font-weight: 500; white-space: nowrap; }

  .auth-error-banner { display: flex; align-items: center; gap: 8px; padding: 10px 14px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; font-size: 13px; color: #dc2626; font-weight: 500; margin-bottom: 16px; }

  .auth-form { display: flex; flex-direction: column; gap: 16px; }
  .auth-field { display: flex; flex-direction: column; gap: 6px; }
  .auth-label { font-size: 13px; font-weight: 600; color: #44403c; display: block; }
  .auth-input-wrap { position: relative; }
  .auth-input-icon { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); pointer-events: none; z-index: 1; }
  .auth-input {
    width: 100%; padding: 11px 16px 11px 40px;
    background: #fff; border: 1.5px solid #e7e4df; border-radius: 12px;
    font-size: 14px; color: #1c0a00; outline: none; font-family: inherit;
    transition: border-color 0.18s, box-shadow 0.18s;
  }
  .auth-input:focus { border-color: #f97316; box-shadow: 0 0 0 3px rgba(249,115,22,0.12); }
  .auth-input::placeholder { color: #c4bdb8; }
  .auth-input:disabled { opacity: 0.6; cursor: not-allowed; background: #f9f7f5; }
  .auth-input-err { border-color: #fca5a5 !important; background: #fff8f8 !important; }
  .auth-input-pr { padding-right: 44px; }

  .auth-eye-btn { position: absolute; right: 13px; top: 50%; transform: translateY(-50%); background: none; border: none; cursor: pointer; color: #a8a29e; display: flex; align-items: center; padding: 2px; transition: color 0.2s; }
  .auth-eye-btn:hover { color: #57534e; }
  .auth-field-error { font-size: 12px; color: #ef4444; margin: 0; font-weight: 500; }
  .auth-forgot { font-size: 12px; color: #f97316; font-weight: 600; background: none; border: none; cursor: pointer; padding: 0; font-family: inherit; }
  .auth-forgot:hover { color: #ea6a0a; }

  .auth-submit-btn {
    display: flex; align-items: center; justify-content: center; gap: 8px;
    padding: 13px 20px; width: 100%; margin-top: 4px;
    background: linear-gradient(135deg, #f97316 0%, #dc2626 100%);
    border: none; border-radius: 13px; color: #fff; font-size: 14px; font-weight: 700;
    cursor: pointer; letter-spacing: -0.01em; font-family: inherit;
    box-shadow: 0 4px 16px rgba(249,115,22,0.35);
    transition: transform 0.2s, box-shadow 0.2s;
  }
  .auth-submit-btn:hover:not(:disabled) { transform: translateY(-1.5px); box-shadow: 0 6px 24px rgba(249,115,22,0.45); }
  .auth-submit-btn:active:not(:disabled) { transform: translateY(0); }
  .auth-submit-btn:disabled { opacity: 0.6; cursor: not-allowed; }

  .auth-spinner { width: 15px; height: 15px; border: 2px solid rgba(255,255,255,0.3); border-top-color: #fff; border-radius: 50%; animation: spin 0.7s linear infinite; flex-shrink: 0; }
  .auth-spinner-dark { border-color: rgba(28,10,0,0.18); border-top-color: #c2410c; }

  .auth-toggle-text { margin-top: 20px; text-align: center; font-size: 13.5px; color: #78716c; }
  .auth-toggle-link { background: none; border: none; cursor: pointer; color: #f97316; font-weight: 700; font-size: 13.5px; padding: 0; font-family: inherit; transition: color 0.2s; }
  .auth-toggle-link:hover { color: #ea6a0a; }

  .auth-trust { display: flex; align-items: center; justify-content: center; gap: 6px; margin-top: 20px; padding-top: 16px; border-top: 1px solid #f0ede8; }
  .auth-trust-text { font-size: 11.5px; color: #a8a29e; font-weight: 500; }

  /* ── Success ── */
  .auth-success-card { background: #fff; border-radius: 24px; box-shadow: 0 20px 60px rgba(0,0,0,0.1); padding: 52px 48px; max-width: 420px; width: 100%; text-align: center; border: 1px solid #f0ede8; }
  .auth-success-icon { width: 72px; height: 72px; background: linear-gradient(135deg,#f97316,#dc2626); border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 16px; box-shadow: 0 8px 24px rgba(249,115,22,0.4); }
  .auth-success-badge { display: inline-block; background: #dcfce7; color: #16a34a; font-size: 12px; font-weight: 700; padding: 3px 12px; border-radius: 99px; margin-bottom: 12px; letter-spacing: 0.03em; }
  .auth-success-title { font-size: 26px; font-weight: 800; color: #1c0a00; margin: 0 0 10px; letter-spacing: -0.02em; }
  .auth-success-body { color: #78716c; font-size: 14px; line-height: 1.7; margin: 0 0 28px; }
  .auth-primary-btn { display: inline-flex; align-items: center; gap: 8px; padding: 12px 24px; background: linear-gradient(135deg,#f97316,#dc2626); border: none; border-radius: 12px; color: #fff; font-size: 14px; font-weight: 700; cursor: pointer; box-shadow: 0 4px 16px rgba(249,115,22,0.35); font-family: inherit; margin: 0 auto; transition: transform 0.2s; }
  .auth-primary-btn:hover { transform: translateY(-1px); }

  .auth-info-banner { display: flex; align-items: center; gap: 8px; padding: 10px 14px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; font-size: 13px; color: #15803d; font-weight: 500; margin-bottom: 16px; }
  .auth-otp-input {
    width: 100%; padding: 13px 16px; text-align: center;
    background: #fff; border: 1.5px solid #e7e4df; border-radius: 12px;
    font-size: 24px; font-weight: 700; letter-spacing: 0.45em; color: #1c0a00;
    outline: none; font-family: var(--font-mono, ui-monospace, monospace);
    transition: border-color 0.18s, box-shadow 0.18s;
  }
  .auth-otp-input:focus { border-color: #c2410c; box-shadow: 0 0 0 3px rgba(194,65,12,0.14); }
  .auth-otp-input:disabled { opacity: 0.6; cursor: not-allowed; background: #f9f7f5; }
  .auth-resend-wrap { margin-top: 14px; }
  .auth-secondary-btn {
    width: 100%; padding: 11px 16px; background: #fff;
    border: 1.5px solid #e7e4df; border-radius: 12px;
    font-size: 13.5px; font-weight: 600; color: #44403c;
    cursor: pointer; font-family: inherit; transition: all 0.18s;
  }
  .auth-secondary-btn:hover:not(:disabled) { background: #f9f7f5; border-color: #d0cbc4; }
  .auth-secondary-btn:disabled { opacity: 0.55; cursor: not-allowed; }
`;
