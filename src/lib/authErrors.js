/**
 * Centralized, allowlist-based authentication error formatting.
 *
 * Maps trusted Supabase Auth error codes and HTTP statuses to static,
 * user-facing messages. Never exposes raw `err.message`, stack traces,
 * backend details, or raw URL `error_description` values, and avoids
 * disclosing whether an email address is already registered.
 */

const VALID_CONTEXTS = new Set([
  "signin",
  "signup",
  "otp",
  "resend",
  "forgot",
  "reset",
  "recovery_url",
  "oauth_callback",
]);

const UNVERIFIED_EMAIL_CODES = new Set(["email_not_confirmed"]);

const DUPLICATE_ACCOUNT_CODES = new Set(["user_already_exists", "email_exists"]);

const RATE_LIMIT_CODES = new Set([
  "over_request_rate_limit",
  "over_email_send_rate_limit",
  "over_sms_send_rate_limit",
]);

const NETWORK_ERROR_NAMES = new Set(["AuthRetryableFetchError"]);

const RATE_LIMIT_MESSAGE = "Too many attempts. Please wait a moment and try again.";
const NETWORK_MESSAGE =
  "Unable to reach the server. Please check your connection and try again.";
const TIMEOUT_MESSAGE = "The request timed out. Please try again.";
const SERVICE_UNAVAILABLE_MESSAGE =
  "The authentication service is temporarily unavailable. Please try again.";

const FALLBACK_MESSAGES = {
  signin: "Unable to sign in. Please check your details and try again.",
  signup: "Unable to create your account right now. Please try again.",
  otp: "Unable to verify your code. Please check it and try again.",
  resend: "Unable to resend the verification code right now. Please try again.",
  forgot: "Unable to send a password reset link right now. Please try again.",
  reset: "Unable to update your password. Please request a new reset link.",
  recovery_url: "Your password reset link is invalid or has expired. Please request a new reset link.",
  oauth_callback: "Unable to complete sign-in. Please try again.",
};

const CODE_MESSAGES = {
  invalid_credentials: "Invalid email or password. Please try again.",
  email_not_confirmed: "Please verify your email address before signing in.",
  otp_expired: "This verification code has expired. Please request a new one.",
  otp_disabled: "Email verification is currently unavailable. Please try again later.",
  weak_password: "Please choose a stronger password with at least 6 characters.",
  same_password: "Your new password must be different from your current password.",
  email_address_invalid: "Please enter a valid email address.",
  validation_failed: "Please check the information you entered and try again.",
  user_banned: "This account is currently unable to sign in. Please contact support.",
  signup_disabled: "Account creation is currently unavailable. Please try again later.",
  email_provider_disabled: "Email sign-in is currently unavailable. Please try again later.",
  session_not_found: "Your session has expired. Please request a new link and try again.",
  session_expired: "Your session has expired. Please sign in again.",
  refresh_token_not_found: "Your session has expired. Please sign in again.",
  bad_jwt: "Your session is invalid or has expired. Please sign in again.",
  request_timeout: TIMEOUT_MESSAGE,
  captcha_failed: "Security verification failed. Please try again.",
  flow_state_expired: "This verification link has expired. Please start again.",
  flow_state_not_found: "This verification link is invalid or has expired. Please start again.",
  access_denied: "Access was denied or this link has expired. Please try again.",
};

const CONTEXT_CODE_OVERRIDES = {
  signup: {
    user_already_exists: "Unable to complete signup. Please check your email or try signing in.",
    email_exists: "Unable to complete signup. Please check your email or try signing in.",
  },
  otp: {
    otp_expired: "This verification code is invalid or has expired. Please request a new one.",
    validation_failed: "Please enter a valid 6-digit verification code.",
    access_denied: "This verification code is invalid or has expired. Please request a new one.",
  },
  recovery_url: {
    otp_expired: "Your password reset link has expired. Please request a new reset link.",
    flow_state_expired: "Your password reset link has expired. Please request a new reset link.",
    flow_state_not_found: "Your password reset link is invalid or has expired. Please request a new reset link.",
    access_denied: "Your password reset link is invalid or has expired. Please request a new reset link.",
  },
  forgot: {
    user_not_found: FALLBACK_MESSAGES.forgot,
  },
  oauth_callback: {
    access_denied: "Sign-in was cancelled. You can try again anytime.",
    provider_disabled:
      "This sign-in provider is currently unavailable. Please try another method.",
    unsupported_provider:
      "This sign-in provider is currently unavailable. Please try another method.",
    identity_already_exists:
      "This account could not be linked automatically. Please sign in using your existing method.",
    manual_linking_disabled:
      "This account could not be linked automatically. Please sign in using your existing method.",
    flow_state_expired: "Your sign-in session has expired. Please try again.",
    flow_state_not_found: "Your sign-in session has expired. Please try again.",
    bad_oauth_state: "Your sign-in session has expired. Please try again.",
    bad_oauth_callback: "Your sign-in session has expired. Please try again.",
    server_error: "The sign-in provider is temporarily unavailable. Please try again later.",
    temporarily_unavailable:
      "The sign-in provider is temporarily unavailable. Please try again later.",
  },
};

function normalizeContext(context) {
  return VALID_CONTEXTS.has(context) ? context : "signin";
}

function normalizeCode(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase();
}

function extractStatus(err) {
  if (!err || typeof err !== "object") return null;
  const candidate = err.status ?? err.statusCode;
  return typeof candidate === "number" && Number.isFinite(candidate) ? candidate : null;
}

function isNetworkError(err) {
  if (!err || typeof err !== "object") return false;
  if (err instanceof TypeError) return true;
  if (typeof err.name === "string" && NETWORK_ERROR_NAMES.has(err.name)) return true;
  const status = extractStatus(err);
  return status === 0;
}

/**
 * Returns true only when Supabase explicitly identifies an unverified email
 * via its documented error code (`email_not_confirmed`).
 */
export function isUnverifiedEmailError(err) {
  if (!err || typeof err !== "object") return false;
  const code = normalizeCode(err.code || err.error_code);
  return UNVERIFIED_EMAIL_CODES.has(code);
}

/**
 * Returns true when Supabase reports a duplicate email/user error code.
 * Used to suppress account enumeration during signup.
 */
export function isDuplicateAccountError(err) {
  if (!err || typeof err !== "object") return false;
  const code = normalizeCode(err.code || err.error_code);
  return DUPLICATE_ACCOUNT_CODES.has(code);
}

/**
 * Format an authentication error into a safe, static, user-facing string.
 */
export function formatAuthError(err, context = "signin") {
  const ctx = normalizeContext(context);
  const fallback = FALLBACK_MESSAGES[ctx];

  if (!err || typeof err !== "object") {
    return fallback;
  }

  if (isNetworkError(err)) {
    return NETWORK_MESSAGE;
  }

  const code = normalizeCode(err.code || err.error_code);
  const status = extractStatus(err);

  if (code) {
    if (RATE_LIMIT_CODES.has(code)) {
      return RATE_LIMIT_MESSAGE;
    }

    const contextOverrides = CONTEXT_CODE_OVERRIDES[ctx];
    if (contextOverrides && Object.prototype.hasOwnProperty.call(contextOverrides, code)) {
      return contextOverrides[code];
    }

    if (DUPLICATE_ACCOUNT_CODES.has(code)) {
      return fallback;
    }

    if (Object.prototype.hasOwnProperty.call(CODE_MESSAGES, code)) {
      return CODE_MESSAGES[code];
    }
  }

  if (status === 429) {
    return RATE_LIMIT_MESSAGE;
  }
  if (status === 408 || status === 504) {
    return TIMEOUT_MESSAGE;
  }
  if (status !== null && status >= 500) {
    return SERVICE_UNAVAILABLE_MESSAGE;
  }
  if (ctx === "otp" && status === 403) {
    return "This verification code is invalid or has expired. Please request a new one.";
  }

  return fallback;
}

/**
 * Sanitize password recovery error codes extracted from URL query/hash params.
 * Intentionally ignores raw `error_description` to prevent spoofing or leaks.
 * Returns an empty string when no recovery error parameter is present.
 */
export function formatRecoveryUrlError({ error, errorCode } = {}) {
  const normalizedErrorCode = normalizeCode(errorCode);
  const normalizedError = normalizeCode(error);

  if (!normalizedErrorCode && !normalizedError) {
    return "";
  }

  return formatAuthError(
    { code: normalizedErrorCode || normalizedError },
    "recovery_url"
  );
}

/**
 * Sanitize OAuth callback error codes extracted from URL query/hash params.
 * Intentionally ignores raw `error_description` to prevent spoofing or leaks.
 * Returns an empty string when neither `error` nor `errorCode` is present.
 */
export function formatOAuthCallbackError({ error, errorCode } = {}) {
  const normalizedErrorCode = normalizeCode(errorCode);
  const normalizedError = normalizeCode(error);

  if (!normalizedErrorCode && !normalizedError) {
    return "";
  }

  return formatAuthError(
    { code: normalizedErrorCode || normalizedError },
    "oauth_callback"
  );
}
