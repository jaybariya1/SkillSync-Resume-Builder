/**
 * Canonical Resume Data Schema & Backward-Compatible Normalizer.
 *
 * Ensures legacy Supabase rows (e.g. languages with `language`/`level`,
 * projects with `name`/`technologies`/`link`, education with `institution`,
 * awards with `name`/`organization`, or city/country without `location`)
 * are normalized consistently for the editor, Templates 1-9, and TXT/DOCX/PDF exports.
 */

export const DEFAULT_STEP_ORDER = [1, 2, 3, 4, 5];

export const PAGE_MARGIN_MAP = {
  Narrow: "32px 40px",
  Normal: "48px 60px",
  Wide: "64px 80px",
};

/**
 * Pure, non-mutating section order resolver.
 * - Preserves `defaultOrder` when `stepOrder` is missing, null, invalid, or empty.
 * - Deduplicates repeated IDs and ignores invalid/unknown IDs.
 * - Appends any missing IDs from `defaultOrder` in their default order so sections are never omitted.
 */
export function resolveStepOrder(stepOrder, defaultOrder = DEFAULT_STEP_ORDER) {
  const validSet = new Set(defaultOrder);
  if (!Array.isArray(stepOrder) || stepOrder.length === 0) {
    return [...defaultOrder];
  }

  const seen = new Set();
  const resolved = [];

  for (const rawId of stepOrder) {
    const id = typeof rawId === "number" ? rawId : typeof rawId === "string" && /^\d+$/.test(rawId.trim()) ? Number(rawId.trim()) : NaN;
    if (validSet.has(id) && !seen.has(id)) {
      seen.add(id);
      resolved.push(id);
    }
  }

  for (const id of defaultOrder) {
    if (!seen.has(id)) {
      resolved.push(id);
    }
  }

  return resolved;
}

/**
 * Parse a `pageMargin` CSS shorthand (e.g. "32px 40px") into vertical/horizontal pixel values.
 * Returns null when no custom margin is set so templates keep their default padding.
 */
export function parsePageMargin(pageMargin) {
  if (typeof pageMargin !== "string" || !pageMargin.trim()) return null;
  const parts = pageMargin.trim().split(/\s+/);
  const y = parseInt(parts[0], 10);
  const x = parseInt(parts[1] ?? parts[0], 10);
  if (!Number.isFinite(y) || !Number.isFinite(x) || y < 0 || x < 0) return null;
  return { paddingY: y, paddingX: x, css: `${y}px ${x}px` };
}

export const DEFAULT_SKILL_LEVEL = 2;
export const MIN_SKILL_LEVEL = 0;
export const MAX_SKILL_LEVEL = 3;

export const PROFILE_PHOTO_STORAGE_PREFIX = "storage:resume-photos/";

export function isStoragePhotoRef(value) {
  return typeof value === "string" && value.startsWith(PROFILE_PHOTO_STORAGE_PREFIX);
}

export function isSupabaseSignedUrl(value) {
  return typeof value === "string" && /\/storage\/v1\/object\/sign\//i.test(value);
}

function isPersistablePhotoValue(value) {
  return typeof value === "string" && value.trim().length > 0 && !isSupabaseSignedUrl(value);
}

/**
 * Normalize a skill level to an integer in [0, 3].
 * Accepts finite numbers and numeric strings (rounded and clamped to 0..3).
 * Falls back to DEFAULT_SKILL_LEVEL (2) when missing, invalid, or non-numeric.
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

export function formatFullLocation({ location = "", city = "", country = "", pinCode = "", fullLocation = "" } = {}) {
  if (typeof location === "string" && location.trim()) {
    return location.trim();
  }
  const cityCountry = [city, country]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean)
    .join(", ");
  const pin = typeof pinCode === "string" ? pinCode.trim() : "";
  if (cityCountry && pin) return `${cityCountry} ${pin}`;
  if (cityCountry || pin) return cityCountry || pin;
  // Backward compatibility for legacy records that only stored `fullLocation`
  return typeof fullLocation === "string" && fullLocation.trim() ? fullLocation.trim() : "";
}

function asArray(val) {
  return Array.isArray(val) ? val : [];
}

function asStr(val) {
  return typeof val === "string" ? val : val == null ? "" : String(val);
}

export function normalizeSkill(item, index = 0) {
  if (typeof item === "string") {
    return { id: `skill-${index}`, name: item, level: DEFAULT_SKILL_LEVEL };
  }
  if (!item || typeof item !== "object") {
    return { id: `skill-${index}`, name: "", level: DEFAULT_SKILL_LEVEL };
  }
  return {
    ...item,
    id: item.id ?? `skill-${index}`,
    name: asStr(item.name || item.skill),
    level: normalizeSkillLevel(item.level),
  };
}

export function normalizeExperience(item, index = 0) {
  if (!item || typeof item !== "object") return null;
  return {
    ...item,
    id: item.id ?? `exp-${index}`,
    title: asStr(item.title || item.jobTitle),
    company: asStr(item.company || item.organization),
    location: asStr(item.location),
    startDate: asStr(item.startDate),
    endDate: asStr(item.endDate),
    current: Boolean(item.current ?? item.currentlyWorking ?? false),
    description: asStr(item.description || item.responsibilities),
  };
}

export function normalizeEducation(item, index = 0) {
  if (!item || typeof item !== "object") return null;
  return {
    ...item,
    id: item.id ?? `edu-${index}`,
    degree: asStr(item.degree || item.qualification),
    school: asStr(item.school || item.institution || item.university),
    location: asStr(item.location),
    startDate: asStr(item.startDate),
    graduationDate: asStr(item.graduationDate || item.endDate),
    gpa: asStr(item.gpa),
    description: asStr(item.description),
  };
}

export function normalizeProject(item, index = 0) {
  if (!item || typeof item !== "object") return null;
  return {
    ...item,
    id: item.id ?? `proj-${index}`,
    title: asStr(item.title || item.name),
    url: asStr(item.url || item.link || item.github),
    tech: asStr(item.tech || item.technologies || item.techStack),
    organization: asStr(item.organization),
    location: asStr(item.location),
    startDate: asStr(item.startDate),
    endDate: asStr(item.endDate),
    current: Boolean(item.current ?? false),
    description: asStr(item.description),
  };
}

export function normalizeCertification(item, index = 0) {
  if (!item || typeof item !== "object") return null;
  return {
    ...item,
    id: item.id ?? `cert-${index}`,
    name: asStr(item.name || item.title),
    issuer: asStr(item.issuer || item.organization),
    date: asStr(item.date),
    url: asStr(item.url || item.link),
  };
}

export function normalizeLanguage(item, index = 0) {
  if (typeof item === "string") {
    return { id: `lang-${index}`, name: item, proficiency: "" };
  }
  if (!item || typeof item !== "object") return null;
  return {
    ...item,
    id: item.id ?? `lang-${index}`,
    name: asStr(item.name || item.language),
    proficiency: asStr(item.proficiency || item.level),
  };
}

export function normalizeVolunteer(item, index = 0) {
  if (!item || typeof item !== "object") return null;
  return {
    ...item,
    id: item.id ?? `vol-${index}`,
    role: asStr(item.role || item.title),
    organization: asStr(item.organization || item.company),
    startDate: asStr(item.startDate),
    endDate: asStr(item.endDate),
    description: asStr(item.description),
  };
}

export function normalizeAward(item, index = 0) {
  if (!item || typeof item !== "object") return null;
  return {
    ...item,
    id: item.id ?? `award-${index}`,
    title: asStr(item.title || item.name),
    issuer: asStr(item.issuer || item.organization),
    date: asStr(item.date),
    description: asStr(item.description),
  };
}

/**
 * Normalize a resume data object (from Supabase row, editor state, or Dashboard card)
 * into a single canonical shape without dropping unknown customization properties.
 */
export function normalizeResumeData(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};

  const firstName = asStr(src.firstName);
  const lastName = asStr(src.lastName);
  const location = asStr(src.location);
  const city = asStr(src.city);
  const country = asStr(src.country);
  const pinCode = asStr(src.pinCode);
  const fullLocation = formatFullLocation({
    location,
    city,
    country,
    pinCode,
    fullLocation: src.fullLocation,
  });

  const rawProjects = Array.isArray(src.project)
    ? src.project
    : Array.isArray(src.projects)
      ? src.projects
      : [];

  const rawPhoto = asStr(src.profilePhoto);
  const hasExplicitPhotoRef =
    Object.prototype.hasOwnProperty.call(src, "profilePhotoRef") && src.profilePhotoRef !== undefined;
  const rawPhotoRef = hasExplicitPhotoRef ? asStr(src.profilePhotoRef).trim() : "";
  const isExplicitRemoval = hasExplicitPhotoRef && rawPhotoRef === "";

  const profilePhotoRef = hasExplicitPhotoRef
    ? isSupabaseSignedUrl(rawPhotoRef)
      ? ""
      : rawPhotoRef
    : isPersistablePhotoValue(rawPhoto)
      ? rawPhoto
      : "";

  const profilePhoto = isExplicitRemoval || isStoragePhotoRef(rawPhoto) ? "" : rawPhoto;

  return {
    ...src,
    id: src.id ?? null,
    title: asStr(src.title),
    firstName,
    lastName,
    role: asStr(src.role),
    email: asStr(src.email),
    phone: asStr(src.phone),
    location,
    city,
    country,
    pinCode,
    fullLocation,
    linkedin: asStr(src.linkedin),
    github: asStr(src.github),
    portfolio: asStr(src.portfolio),
    website: asStr(src.website),
    summary: asStr(src.summary),
    templateId: asStr(src.templateId),
    accentColor: src.accentColor ?? src.accent ?? null,
    profilePhoto,
    profilePhotoRef,
    hideSkillLevel: Boolean(src.hideSkillLevel ?? false),
    compactSpacing: Boolean(src.compactSpacing ?? false),
    showPhoto: src.showPhoto !== undefined ? Boolean(src.showPhoto) : Boolean(profilePhoto || profilePhotoRef),
    twoColumnSkills: Boolean(src.twoColumnSkills ?? false),
    pageMargin: typeof src.pageMargin === "string" ? src.pageMargin : "",
    stepOrder: resolveStepOrder(src.stepOrder),
    sectionTitles:
      src.sectionTitles && typeof src.sectionTitles === "object" && !Array.isArray(src.sectionTitles)
        ? src.sectionTitles
        : {},
    experience: asArray(src.experience).map(normalizeExperience).filter(Boolean),
    education: asArray(src.education).map(normalizeEducation).filter(Boolean),
    skills: asArray(src.skills).map(normalizeSkill).filter(Boolean),
    project: rawProjects.map(normalizeProject).filter(Boolean),
    certifications: asArray(src.certifications).map(normalizeCertification).filter(Boolean),
    languages: asArray(src.languages).map(normalizeLanguage).filter(Boolean),
    volunteer: asArray(src.volunteer).map(normalizeVolunteer).filter(Boolean),
    awards: asArray(src.awards).map(normalizeAward).filter(Boolean),
  };
}

/**
 * Canonical section-title mapping aligned with ResumeEditor STEP_DEFS:
 *   1 = Professional Summary, 2 = Experience, 3 = Education, 4 = Skills, 5 = Project.
 * Step 6 in STEP_DEFS is the "Additional Sections" container card, so additional
 * sub-sections (languages, certifications, awards, volunteer) intentionally avoid
 * reading numeric key 6 to prevent collisions when step 6 is renamed.
 */
export const SECTION_TITLE_KEYS = {
  summary: 1,
  experience: 2,
  education: 3,
  skills: 4,
  project: 5,
};

export function getSectionTitle(sectionTitles, sectionKey, fallback) {
  const titles =
    sectionTitles && typeof sectionTitles === "object" && !Array.isArray(sectionTitles)
      ? sectionTitles
      : {};

  if (sectionKey in SECTION_TITLE_KEYS) {
    const numericKey = SECTION_TITLE_KEYS[sectionKey];
    return titles[numericKey] || titles[sectionKey] || fallback;
  }
  if (sectionKey === "languages") {
    return titles.languages || fallback;
  }
  if (sectionKey === "certifications") {
    return titles.certifications || titles[7] || fallback;
  }
  if (sectionKey === "awards") {
    return titles.awards || titles[8] || fallback;
  }
  if (sectionKey === "volunteer") {
    return titles.volunteer || titles[9] || fallback;
  }
  return titles[sectionKey] || fallback;
}
