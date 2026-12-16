import {
  normalizeResumeData,
  normalizeSkillLevel,
  isStoragePhotoRef,
  isSupabaseSignedUrl,
} from "./resumeSchema";

function hasNonEmptyString(val) {
  return typeof val === "string" && val.trim().length > 0;
}

/**
 * Strip derived `fullLocation` from outgoing resume content.
 * If all canonical location source fields (`location`, `city`, `country`, `pinCode`)
 * are empty and legacy `fullLocation` is non-empty, transfer its trimmed value into
 * `location` so legacy-only records do not lose location data on save or duplication.
 */
export function stripDerivedFullLocation(content) {
  if (!content || typeof content !== "object" || Array.isArray(content)) {
    return content;
  }
  const { fullLocation, ...rest } = content;
  const hasCanonicalLocation =
    hasNonEmptyString(rest.location) ||
    hasNonEmptyString(rest.city) ||
    hasNonEmptyString(rest.country) ||
    hasNonEmptyString(rest.pinCode);

  if (!hasCanonicalLocation && hasNonEmptyString(fullLocation)) {
    return { ...rest, location: fullLocation.trim() };
  }
  return rest;
}

function normalizeSkillsForPayload(skills) {
  if (!Array.isArray(skills)) return skills;
  return skills.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return item;
    }
    if (item.level === undefined || item.level === null) {
      return item;
    }
    const normalizedLevel = normalizeSkillLevel(item.level);
    return normalizedLevel === item.level ? item : { ...item, level: normalizedLevel };
  });
}

/**
 * Pure mappers between flat client resume state and the Supabase `resumes` table schema.
 */
export function buildPayload(data, userId) {
  const {
    // Identity / top-level columns
    id: _id,
    title,
    firstName,
    lastName,
    role,
    email,
    templateId,
    accentColor,
    stepOrder,
    sectionTitles,
    hideSkillLevel,
    profilePhoto,
    profilePhotoRef,
    // Everything else → content blob
    ...rawSectionData
  } = data;

  const hasExplicitPhotoRef =
    Object.prototype.hasOwnProperty.call(data, "profilePhotoRef") && profilePhotoRef !== undefined;
  const candidatePhoto = hasExplicitPhotoRef ? profilePhotoRef : profilePhoto;
  const persistedPhoto =
    typeof candidatePhoto === "string" && candidatePhoto.trim() && !isSupabaseSignedUrl(candidatePhoto)
      ? candidatePhoto.trim()
      : null;

  const cleanedLocationData = stripDerivedFullLocation(rawSectionData);
  const sectionData = Array.isArray(cleanedLocationData.skills)
    ? { ...cleanedLocationData, skills: normalizeSkillsForPayload(cleanedLocationData.skills) }
    : cleanedLocationData;

  const payload = {
    title:            title || "Untitled Resume",
    full_name:        `${firstName || ""} ${lastName || ""}`.trim() || null,
    role:             role || null,
    email:            email || null,
    template_id:      templateId || null,
    accent_color:     accentColor || null,
    step_order:       stepOrder || [1, 2, 3, 4, 5],
    section_titles:   sectionTitles || {},
    hide_skill_level: hideSkillLevel ?? false,
    profile_photo:    persistedPhoto,
    // Content blob: phone, location, summary, links, all section arrays
    content:          sectionData,
    updated_at:       new Date().toISOString(),
  };

  if (userId !== undefined) {
    payload.user_id = userId;
  }

  return payload;
}

export function rowToResumeData(row) {
  const safeRow = row && typeof row === "object" ? row : {};
  const content = safeRow.content && typeof safeRow.content === "object" ? safeRow.content : {};
  const fullName = typeof safeRow.full_name === "string" ? safeRow.full_name.trim() : "";
  const [firstName = "", ...restName] = fullName ? fullName.split(" ") : [""];

  const storedPhoto = typeof safeRow.profile_photo === "string" ? safeRow.profile_photo : "";
  const displayPhoto =
    typeof safeRow.profile_photo_url === "string" && safeRow.profile_photo_url
      ? safeRow.profile_photo_url
      : isStoragePhotoRef(storedPhoto)
        ? ""
        : storedPhoto;

  return normalizeResumeData({
    // Spread section arrays and scalar content fields first
    ...content,
    // Overlay top-level column values (these win over anything in content)
    id:              safeRow.id ?? null,
    title:           safeRow.title || "",
    firstName:       firstName || content.firstName || "",
    lastName:        restName.join(" ") || content.lastName || "",
    role:            safeRow.role || "",
    email:           safeRow.email || "",
    templateId:      safeRow.template_id || "",
    accentColor:     safeRow.accent_color || null,
    stepOrder:       safeRow.step_order || [1, 2, 3, 4, 5],
    sectionTitles:   safeRow.section_titles || {},
    hideSkillLevel:  safeRow.hide_skill_level ?? false,
    profilePhoto:    displayPhoto,
    profilePhotoRef: storedPhoto,
  });
}
