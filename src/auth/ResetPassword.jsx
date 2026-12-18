import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Lock, Eye, EyeOff, ArrowLeft, ArrowRight,
  ShieldCheck, CheckCircle2, AlertCircle,
} from "lucide-react";
import { supabase } from "../lib/supabaseClient.js";
import { useAuth } from "../context/AuthContext.jsx";
import BrandLogo from "../components/navigation/BrandLogo.jsx";
import { formatAuthError, formatRecoveryUrlError } from "../lib/authErrors.js";

function parseRecoveryError() {
  if (typeof window === "undefined") return "";
  const hashParams = new URLSearchParams((window.location.hash || "").replace(/^#/, ""));
  const searchParams = new URLSearchParams(window.location.search || "");
  const errorCode =
    hashParams.get("error_code") ||
    searchParams.get("error_code") ||
    "";
  const error =
    hashParams.get("error") ||
    searchParams.get("error") ||
    "";
  return formatRecoveryUrlError({ error, errorCode });
}

export default function ResetPassword() {
  const navigate = useNavigate();
  const { user, loading, clearRecovery } = useAuth();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [updated, setUpdated] = useState(false);

  const urlError = useMemo(() => parseRecoveryError(), []);

  const validate = () => {
    const next = {};
    if (!password) next.password = "New password is required";
    else if (password.length < 6) next.password = "At least 6 characters";

    if (!confirmPassword) next.confirmPassword = "Please confirm your new password";
    else if (password !== confirmPassword) next.confirmPassword = "Passwords don't match";

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setIsSubmitting(true);
    setErrors({});
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      clearRecovery?.();
      setUpdated(true);
    } catch (err) {
      setErrors({ general: formatAuthError(err, "reset") });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#fafaf9] font-sans">
      {/* Top bar */}
      <div className="flex items-center justify-between px-8 py-4 border-b border-[#f0ede8] bg-white">
        <BrandLogo to="/" size="md" />
        <button
          onClick={() => navigate("/auth")}
          className="flex items-center gap-1.5 text-sm font-medium text-stone-500 hover:text-stone-800 transition-colors"
        >
          <ArrowLeft size={14} /> Back to Sign In
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-[420px] bg-white rounded-2xl border border-[#f0ede8] shadow-sm p-8">
          {loading ? (
            <div className="flex flex-col items-center gap-3 py-8">
              <div className="h-9 w-9 rounded-full border-4 border-orange-200 border-t-orange-500 animate-spin" />
              <p className="text-sm text-stone-500">Verifying recovery link…</p>
            </div>
          ) : updated ? (
            <div className="text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-green-100 flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7 text-green-600" />
              </div>
              <h2 className="text-2xl font-extrabold text-[#1c0a00]">Password updated</h2>
              <p className="text-sm text-stone-500">
                Your password has been reset successfully. You can now continue to your dashboard.
              </p>
              <button
                type="button"
                onClick={() => navigate("/dashboard", { replace: true })}
                className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 text-white text-sm font-bold shadow hover:opacity-95 transition-opacity"
              >
                Continue to Dashboard <ArrowRight size={16} />
              </button>
            </div>
          ) : urlError || !user ? (
            <div className="text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-red-50 flex items-center justify-center">
                <AlertCircle className="w-7 h-7 text-red-500" />
              </div>
              <h2 className="text-xl font-extrabold text-[#1c0a00]">Reset link invalid or expired</h2>
              <p className="text-sm text-stone-500">
                {urlError || "Your password recovery session is missing or has expired. Please request a new reset link."}
              </p>
              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => navigate("/auth?mode=forgot")}
                  className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 text-white text-sm font-bold shadow hover:opacity-95 transition-opacity"
                >
                  Request a new reset link <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/auth")}
                  className="w-full py-2.5 px-4 rounded-xl border border-stone-200 text-stone-600 text-sm font-semibold hover:bg-stone-50 transition-colors"
                >
                  Back to Sign In
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div className="mb-6">
                <h2 className="text-2xl font-extrabold text-[#1c0a00] tracking-tight mb-1">
                  Set a new password
                </h2>
                <p className="text-sm text-stone-500">
                  Enter and confirm a strong new password for your SkillSync AI account.
                </p>
              </div>

              {errors.general && (
                <div role="alert" className="flex items-center gap-2 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-600 mb-4">
                  <ShieldCheck size={14} className="flex-shrink-0" aria-hidden="true" />
                  <span>{errors.general}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="new-password" className="block text-xs font-semibold text-stone-700 mb-1.5">
                    New password
                  </label>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-amber-600 pointer-events-none" />
                    <input
                      id="new-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errors.password) setErrors((prev) => ({ ...prev, password: "" }));
                      }}
                      placeholder="Min. 6 characters"
                      disabled={isSubmitting}
                      className={`w-full pl-10 pr-10 py-2.5 rounded-xl border text-sm outline-none transition-all ${
                        errors.password ? "border-red-300 bg-red-50/40" : "border-stone-200 focus:border-orange-500"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  {errors.password && <p className="text-xs text-red-500 mt-1 font-medium">{errors.password}</p>}
                </div>

                <div>
                  <label htmlFor="confirm-new-password" className="block text-xs font-semibold text-stone-700 mb-1.5">
                    Confirm new password
                  </label>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-amber-600 pointer-events-none" />
                    <input
                      id="confirm-new-password"
                      type={showConfirmPw ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: "" }));
                      }}
                      placeholder="Same as above"
                      disabled={isSubmitting}
                      className={`w-full pl-10 pr-10 py-2.5 rounded-xl border text-sm outline-none transition-all ${
                        errors.confirmPassword ? "border-red-300 bg-red-50/40" : "border-stone-200 focus:border-orange-500"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPw((v) => !v)}
                      aria-label={showConfirmPw ? "Hide confirmation password" : "Show confirmation password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                    >
                      {showConfirmPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  {errors.confirmPassword && (
                    <p className="text-xs text-red-500 mt-1 font-medium">{errors.confirmPassword}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 text-white text-sm font-bold shadow hover:opacity-95 disabled:opacity-60 transition-opacity"
                >
                  {isSubmitting ? "Updating password…" : <>Update password <ArrowRight size={16} /></>}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
