import sanitizeHtml from "sanitize-html";

/**
 * HTML sanitization policy for manually authored and AI-assisted resume rich-text fields.
 *
 * Kept intentionally aligned with:
 * - Frontend TextEditor (`src/components/resume/TextEditor.jsx`) and DOMPurify config (`src/lib/sanitizeHtml.js`)
 * - Backend AI bullet normalizer (`backend/src/services/aiNormalizers.js`)
 *
 * Inline `style`, `class`, `id`, `data-*`, event handlers (`on*`), and executable/embedded
 * elements (`<script>`, `<style>`, `<iframe>`, `<object>`, `<embed>`, `<svg>`, `<math>`)
 * are all stripped.
 */
export const RESUME_ALLOWED_TAGS = [
  "p",
  "br",
  "div",
  "span",
  "blockquote",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "strike",
  "sub",
  "sup",
  "code",
  "ul",
  "ol",
  "li",
  "a",
];

export const RESUME_NON_TEXT_TAGS = [
  "style",
  "script",
  "textarea",
  "option",
  "noscript",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
];

export const RESUME_ALLOWED_SCHEMES = ["http", "https", "mailto", "tel"];

export const DEFAULT_SKILL_LEVEL = 2;
export const MIN_SKILL_LEVEL = 0;
export const MAX_SKILL_LEVEL = 3;

/**
 * Normalize a skill level to an integer in [0, 3].
 * - Accepts finite numbers and numeric strings (rounded and clamped to 0..3).
 * - Falls back to `DEFAULT_SKILL_LEVEL` (2) for non-numeric strings or non-finite values.
 */
export function normalizeSkillLevel(value, fallback = DEFAULT_SKILL_LEVEL) {
  let num;
  if (typeof value === "number") {
    num = value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return fallback;
    num = Number(trimmed);
  } else {
    return fallback;
  }

  if (!Number.isFinite(num)) {
    return fallback;
  }

  const rounded = Math.round(num);
  if (rounded <= MIN_SKILL_LEVEL) return MIN_SKILL_LEVEL;
  if (rounded >= MAX_SKILL_LEVEL) return MAX_SKILL_LEVEL;
  return rounded;
}

/**
 * Normalize `level` on skill objects without fabricating levels for omitted/null
 * fields, altering string-based skills, or mutating the input array/items.
 */
function normalizeSkillItems(skills) {
  if (!Array.isArray(skills)) return skills;

  return skills.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return item;
    }
    if (item.level === undefined || item.level === null) {
      return item;
    }
    const normalizedLevel = normalizeSkillLevel(item.level);
    if (normalizedLevel === item.level) {
      return item;
    }
    return { ...item, level: normalizedLevel };
  });
}

const RESUME_HTML_SANITIZE_OPTIONS = {
  allowedTags: RESUME_ALLOWED_TAGS,
  allowedAttributes: {
    a: ["href", "target", "rel", "title"],
  },
  allowedSchemes: RESUME_ALLOWED_SCHEMES,
  allowedSchemesByTag: {
    a: RESUME_ALLOWED_SCHEMES,
  },
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  nonTextTags: RESUME_NON_TEXT_TAGS,
  transformTags: {
    a: (tagName, attribs) => {
      const cleanAttribs = {};
      if (typeof attribs.href === "string" && attribs.href.trim()) {
        cleanAttribs.href = attribs.href.trim();
        if (/^https?:/i.test(cleanAttribs.href) || attribs.target === "_blank") {
          cleanAttribs.target = "_blank";
          cleanAttribs.rel = "noopener noreferrer";
        }
      }
      if (typeof attribs.title === "string" && attribs.title.trim()) {
        cleanAttribs.title = attribs.title.trim();
      }
      return { tagName, attribs: cleanAttribs };
    },
  },
};

/**
 * Sanitize a single HTML-bearing resume string.
 * Non-strings (e.g., null, undefined) are returned unchanged.
 * Empty strings are returned as "".
 */
export function sanitizeResumeHtml(value) {
  if (typeof value !== "string" || value.length === 0) {
    return value;
  }
  return sanitizeHtml(value, RESUME_HTML_SANITIZE_OPTIONS);
}

/**
 * Return a shallow copy of an array where specified string fields on object items are sanitized.
 * Non-object items, omitted keys, null values, and unrelated/passthrough keys are preserved.
 */
function sanitizeArrayItems(items, fieldNames) {
  if (!Array.isArray(items)) return items;

  return items.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return item;
    }

    let changed = false;
    let nextItem = item;

    for (const field of fieldNames) {
      if (typeof item[field] === "string" && item[field].length > 0) {
        const cleaned = sanitizeResumeHtml(item[field]);
        if (cleaned !== item[field]) {
          if (!changed) {
            nextItem = { ...item };
            changed = true;
          }
          nextItem[field] = cleaned;
        }
      }
    }

    return nextItem;
  });
}

/**
 * Sanitize all HTML-bearing fields within a resume `content` JSONB object
 * without mutating the input or stripping unrelated/legacy passthrough properties.
 *
 * Sanitized fields:
 * - `summary`
 * - `experience[].description` and legacy `experience[].responsibilities`
 * - `education[].description`
 * - `project[].description` and legacy `projects[].description`
 * - `volunteer[].description`
 * - `awards[].description`
 */
export function sanitizeResumeContent(content) {
  if (!content || typeof content !== "object" || Array.isArray(content)) {
    return content;
  }

  const next = { ...content };

  if (typeof next.summary === "string" && next.summary.length > 0) {
    next.summary = sanitizeResumeHtml(next.summary);
  }

  if (Array.isArray(next.experience)) {
    next.experience = sanitizeArrayItems(next.experience, ["description", "responsibilities"]);
  }

  if (Array.isArray(next.education)) {
    next.education = sanitizeArrayItems(next.education, ["description"]);
  }

  if (Array.isArray(next.project)) {
    next.project = sanitizeArrayItems(next.project, ["description"]);
  }

  if (Array.isArray(next.projects)) {
    next.projects = sanitizeArrayItems(next.projects, ["description"]);
  }

  if (Array.isArray(next.volunteer)) {
    next.volunteer = sanitizeArrayItems(next.volunteer, ["description"]);
  }

  if (Array.isArray(next.awards)) {
    next.awards = sanitizeArrayItems(next.awards, ["description"]);
  }

  if (Array.isArray(next.skills)) {
    next.skills = normalizeSkillItems(next.skills);
  }

  // `fullLocation` is a derived display field; preserve legacy-only value into `location`
  // when all canonical source fields are empty, then remove `fullLocation`.
  if (Object.prototype.hasOwnProperty.call(next, "fullLocation")) {
    const legacyFullLocation = typeof next.fullLocation === "string" ? next.fullLocation.trim() : "";
    const hasCanonicalLocation =
      (typeof next.location === "string" && next.location.trim().length > 0) ||
      (typeof next.city === "string" && next.city.trim().length > 0) ||
      (typeof next.country === "string" && next.country.trim().length > 0) ||
      (typeof next.pinCode === "string" && next.pinCode.trim().length > 0);
    if (!hasCanonicalLocation && legacyFullLocation) {
      next.location = legacyFullLocation;
    }
    delete next.fullLocation;
  }

  return next;
}
