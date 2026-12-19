import React, { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabaseClient.js";
import { useAuth } from "../context/AuthContext.jsx";
import { formatAuthError, formatOAuthCallbackError } from "../lib/authErrors.js";
import BrandLogo from "../components/navigation/BrandLogo.jsx";

export const OAUTH_CALLBACK_TIMEOUT_MS = 8000;

function readCallbackParams() {
  if (typeof window === "undefined") {
    return { error: "", errorCode: "", hasCallbackPayload: false };
  }

  const hashParams = new URLSearchParams((window.location.hash || "").replace(/^#/, ""));
  const searchParams = new URLSearchParams(window.location.search || "");

  const errorCode = hashParams.get("error_code") || searchParams.get("error_code") || "";
  const error = hashParams.get("error") || searchParams.get("error") || "";

  const hasCallbackPayload = Boolean(
    hashParams.get("access_token") ||
      hashParams.get("refresh_token") ||
      searchParams.get("code") ||
      hashParams.get("code")
  );

  return { error, errorCode, hasCallbackPayload };
}

function cleanCallbackUrl() {
  if (typeof window === "undefined" || !window.history?.replaceState) return;
  if (window.location.search || window.location.hash) {
    window.history.replaceState(null, "", window.location.pathname);
  }
}

export default function AuthCallback() {
  const navigate = useNavigate();
  const auth = useAuth();
  const user = auth?.user ?? null;
  const authLoading = Boolean(auth?.loading);

  const initialParamsRef = useRef(null);
  if (initialParamsRef.current === null) {
    initialParamsRef.current = readCallbackParams();
  }

  const handledRef = useRef(false);
  const getSessionPromiseRef = useRef(null);

  useEffect(() => {
    if (handledRef.current) return undefined;

    let cancelled = false;
    let timeoutId = null;

    const finishToDashboard = () => {
      if (handledRef.current || cancelled) return;
      handledRef.current = true;
      cleanCallbackUrl();
      navigate("/dashboard", { replace: true });
    };

    const finishToAuth = (authError = "") => {
      if (handledRef.current || cancelled) return;
      handledRef.current = true;
      cleanCallbackUrl();
      if (authError) {
        navigate("/auth", { replace: true, state: { authError } });
      } else {
        navigate("/auth", { replace: true });
      }
    };

    const { error, errorCode, hasCallbackPayload } = initialParamsRef.current;

    // 1. Explicit OAuth provider/Supabase callback error (ignore raw error_description)
    const callbackErrorMessage = formatOAuthCallbackError({ error, errorCode });
    if (callbackErrorMessage) {
      finishToAuth(callbackErrorMessage);
      return undefined;
    }

    // 2. Authenticated user already available (existing session or AuthContext settled)
    if (user) {
      finishToDashboard();
      return undefined;
    }

    // 3. Respect AuthContext initialization while detectSessionInUrl processes the URL
    if (authLoading) {
      timeoutId = setTimeout(() => {
        if (hasCallbackPayload) {
          finishToAuth(formatAuthError(null, "oauth_callback"));
        } else {
          finishToAuth("");
        }
      }, OAUTH_CALLBACK_TIMEOUT_MS);

      return () => {
        cancelled = true;
        if (timeoutId !== null) clearTimeout(timeoutId);
      };
    }

    // 4. AuthContext finished loading with no user and no callback payload -> clean redirect to /auth
    if (!hasCallbackPayload) {
      finishToAuth("");
      return undefined;
    }

    // 5. Callback payload was present, but AuthContext has not populated user yet:
    //    verify once via getSession() (shares SDK initialization; never calls exchangeCodeForSession)
    //    and apply a bounded timeout in case onAuthStateChange settles asynchronously.
    timeoutId = setTimeout(() => {
      finishToAuth(formatAuthError(null, "oauth_callback"));
    }, OAUTH_CALLBACK_TIMEOUT_MS);

    if (!getSessionPromiseRef.current) {
      getSessionPromiseRef.current = supabase.auth.getSession();
    }

    getSessionPromiseRef.current
      .then((result) => {
        if (cancelled || handledRef.current) return;
        if (result?.error) {
          finishToAuth(formatAuthError(result.error, "oauth_callback"));
          return;
        }
        if (result?.data?.session?.user) {
          finishToDashboard();
          return;
        }
        finishToAuth(formatAuthError(null, "oauth_callback"));
      })
      .catch((err) => {
        if (cancelled || handledRef.current) return;
        finishToAuth(formatAuthError(err, "oauth_callback"));
      });

    return () => {
      cancelled = true;
      if (timeoutId !== null) clearTimeout(timeoutId);
    };
  }, [user, authLoading, navigate]);

  return (
    <div className="min-h-screen flex flex-col bg-background font-sans">
      <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-card">
        <BrandLogo to="/" size="md" />
      </div>
      <div className="flex-1 flex items-center justify-center px-6 py-10">
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col items-center gap-4 text-center"
        >
          <div
            aria-hidden="true"
            className="h-10 w-10 rounded-full border-4 border-primary/20 border-t-primary animate-spin motion-reduce:animate-none"
          />
          <p className="text-sm font-medium text-foreground-secondary">
            Completing sign-in…
          </p>
        </div>
      </div>
    </div>
  );
}
