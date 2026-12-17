const DEFAULT_FALLBACK_NAME = "Account";
const DEFAULT_FALLBACK_INITIAL = "A";

function cleanString(value) {
  if (typeof value !== "string") return "";
  const normalized = value.trim().replace(/\s+/g, " ");
  if (!normalized) return "";
  const lower = normalized.toLowerCase();
  if (lower === "undefined" || lower === "null") return "";
  return normalized;
}

function extractEmailPrefix(email) {
  if (!email) return "";
  const atIndex = email.indexOf("@");
  if (atIndex <= 0) return "";
  return cleanString(email.slice(0, atIndex));
}

function deriveInitials(name, fallbackInitial = DEFAULT_FALLBACK_INITIAL) {
  const tokens = name
    .split(/[\s._-]+/)
    .map((part) => part.replace(/^[^A-Za-z0-9]+/, ""))
    .filter(Boolean);

  if (tokens.length >= 2) {
    return `${tokens[0][0]}${tokens[1][0]}`.toUpperCase();
  }
  if (tokens.length === 1) {
    return tokens[0][0].toUpperCase();
  }
  return fallbackInitial;
}

/**
 * Pure helper that derives consistent user identity display fields from
 * Supabase Auth `user` and `public.profiles` `profile` without mutating either.
 *
 * Name fallback priority:
 * 1. profile.full_name
 * 2. user.user_metadata.full_name
 * 3. user.user_metadata.name
 * 4. email prefix (before "@")
 * 5. safe generic fallback ("Account")
 */
export function getUserIdentity(user, profile, options = {}) {
  const fallbackName = cleanString(options?.fallbackName) || DEFAULT_FALLBACK_NAME;
  const userMeta = user && typeof user.user_metadata === "object" && user.user_metadata !== null
    ? user.user_metadata
    : null;

  const email = cleanString(user?.email) || cleanString(profile?.email) || "";
  const emailPrefix = extractEmailPrefix(email);

  const displayName =
    cleanString(profile?.full_name) ||
    cleanString(userMeta?.full_name) ||
    cleanString(userMeta?.name) ||
    emailPrefix ||
    fallbackName;

  const firstName = displayName.split(" ")[0] || fallbackName;
  const avatarUrl =
    cleanString(profile?.avatar_url) ||
    cleanString(userMeta?.avatar_url) ||
    "";

  const fallbackInitial = fallbackName[0]?.toUpperCase() || DEFAULT_FALLBACK_INITIAL;
  const initials = deriveInitials(displayName, fallbackInitial);

  return {
    displayName,
    firstName,
    email,
    avatarUrl,
    initials,
  };
}
