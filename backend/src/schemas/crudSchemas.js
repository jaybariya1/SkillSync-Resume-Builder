import { z } from "zod";
import { HttpError } from "../middleware/errorHandler.js";
import {
  detectImageSignature,
  isSupabaseSignedUrl,
  parseStoragePhotoRef,
} from "../services/photoStorage.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Strict UUID record identifier validator matching the verified `uuid` PKs
 * on `resumes`, `skill_gap_analyses`, and `profiles`.
 */
export const recordIdSchema = z
  .string()
  .trim()
  .refine((v) => UUID_REGEX.test(v), {
    message: "Invalid UUID record identifier",
  });

export function parseRecordId(rawId) {
  const result = recordIdSchema.safeParse(rawId);
  if (!result.success) {
    throw new HttpError(400, "Invalid record identifier", "VALIDATION_ERROR");
  }
  return result.data;
}

const nullableTrimmed = (max) => z.string().trim().max(max).nullable().optional();

const PROFILE_PHOTO_MAX_CHARS = 3_200_000;
const PROFILE_PHOTO_URL_MAX_CHARS = 2048;
export const MAX_RESUME_CONTENT_BYTES = 250 * 1024; // 250 KB

const optStr = (max) => z.string().max(max).nullable().optional();
const optBool = z.boolean().nullable().optional();
const optId = z.union([z.string().max(120), z.number().finite()]).nullable().optional();
const optFontSize = z.union([z.string().max(20), z.number().finite()]).nullable().optional();
const optSkillLevel = z.union([z.number().finite(), z.string().max(40)]).nullable().optional();

const experienceItemSchema = z
  .object({
    id: optId,
    title: optStr(200),
    jobTitle: optStr(200),
    company: optStr(200),
    organization: optStr(200),
    location: optStr(200),
    startDate: optStr(60),
    endDate: optStr(60),
    current: optBool,
    currentlyWorking: optBool,
    description: optStr(10_000),
    responsibilities: optStr(10_000),
  })
  .passthrough();

const educationItemSchema = z
  .object({
    id: optId,
    degree: optStr(200),
    qualification: optStr(200),
    school: optStr(200),
    institution: optStr(200),
    university: optStr(200),
    location: optStr(200),
    startDate: optStr(60),
    graduationDate: optStr(60),
    endDate: optStr(60),
    gpa: optStr(40),
    description: optStr(5_000),
  })
  .passthrough();

const skillItemSchema = z.union([
  z.string().max(120),
  z
    .object({
      id: optId,
      name: optStr(120),
      skill: optStr(120),
      level: optSkillLevel,
    })
    .passthrough(),
]);

const projectItemSchema = z
  .object({
    id: optId,
    title: optStr(200),
    name: optStr(200),
    url: optStr(500),
    link: optStr(500),
    github: optStr(500),
    tech: optStr(500),
    technologies: optStr(500),
    techStack: optStr(500),
    organization: optStr(200),
    location: optStr(200),
    startDate: optStr(60),
    endDate: optStr(60),
    current: optBool,
    description: optStr(10_000),
  })
  .passthrough();

const certificationItemSchema = z
  .object({
    id: optId,
    name: optStr(200),
    title: optStr(200),
    issuer: optStr(200),
    organization: optStr(200),
    date: optStr(60),
    url: optStr(500),
    link: optStr(500),
  })
  .passthrough();

const languageItemSchema = z.union([
  z.string().max(120),
  z
    .object({
      id: optId,
      name: optStr(120),
      language: optStr(120),
      proficiency: optStr(80),
      level: optStr(80),
    })
    .passthrough(),
]);

const volunteerItemSchema = z
  .object({
    id: optId,
    role: optStr(200),
    title: optStr(200),
    organization: optStr(200),
    company: optStr(200),
    startDate: optStr(60),
    endDate: optStr(60),
    description: optStr(5_000),
  })
  .passthrough();

const awardItemSchema = z
  .object({
    id: optId,
    title: optStr(200),
    name: optStr(200),
    issuer: optStr(200),
    organization: optStr(200),
    date: optStr(60),
    description: optStr(5_000),
  })
  .passthrough();

/**
 * Structured, backward-compatible validation for `public.resumes.content` JSONB.
 * Validates known fields and nested arrays while preserving legacy aliases,
 * unknown fields (`.passthrough()`), and nullable/optional contract.
 */
export const resumeContentSchema = z
  .object({
    phone: optStr(80),
    location: optStr(300),
    city: optStr(150),
    country: optStr(150),
    pinCode: optStr(40),
    fullLocation: optStr(400),
    linkedin: optStr(500),
    github: optStr(500),
    portfolio: optStr(500),
    website: optStr(500),
    summary: optStr(10_000),
    fontFamily: optStr(200),
    fontSize: optFontSize,
    pageMargin: optStr(60),
    compactSpacing: optBool,
    showPhoto: optBool,
    twoColumnSkills: optBool,
    accent: optStr(40),
    accentColor: optStr(40),
    id: optId,
    title: optStr(200),
    templateId: optStr(80),
    firstName: optStr(120),
    lastName: optStr(120),
    role: optStr(150),
    email: optStr(254),
    experience: z.array(experienceItemSchema).max(50).nullable().optional(),
    education: z.array(educationItemSchema).max(30).nullable().optional(),
    skills: z.array(skillItemSchema).max(150).nullable().optional(),
    project: z.array(projectItemSchema).max(50).nullable().optional(),
    projects: z.array(projectItemSchema).max(50).nullable().optional(),
    certifications: z.array(certificationItemSchema).max(50).nullable().optional(),
    languages: z.array(languageItemSchema).max(50).nullable().optional(),
    volunteer: z.array(volunteerItemSchema).max(50).nullable().optional(),
    awards: z.array(awardItemSchema).max(50).nullable().optional(),
  })
  .passthrough()
  .refine(
    (val) => Buffer.byteLength(JSON.stringify(val), "utf8") <= MAX_RESUME_CONTENT_BYTES,
    { message: "Resume content exceeds the 250 KB size limit" }
  )
  .nullable()
  .optional();
// Strict RFC 4648 canonical Base64 data URL (validates MIME, mod-4 length, and canonical padding bits)
const IMAGE_DATA_URL_REGEX =
  /^data:image\/(png|jpeg|jpg|webp);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=|[A-Za-z0-9+/][AQgw]==|[A-Za-z0-9+/]{4})$/i;

function hasMatchingImageSignature(subtype, base64Header) {
  const bytes = Buffer.from(base64Header, "base64");
  const detected = detectImageSignature(bytes);
  if (!detected) return false;
  const expected = subtype === "jpg" ? "jpeg" : subtype;
  return detected.subtype === expected;
}

export function isValidProfilePhoto(value) {
  if (typeof value !== "string") return false;
  if (value === "") return true;
  if (value.length > PROFILE_PHOTO_MAX_CHARS) return false;

  // Canonical private Storage reference: storage:resume-photos/{user_id}/{uuid}.{ext}
  if (parseStoragePhotoRef(value)) {
    return true;
  }

  // Never allow temporary Supabase Storage signed URLs to be persisted as profile_photo
  if (isSupabaseSignedUrl(value)) {
    return false;
  }

  const dataMatch = value.match(IMAGE_DATA_URL_REGEX);
  if (dataMatch) {
    const subtype = dataMatch[1].toLowerCase();
    const commaIdx = value.indexOf(",");
    // Decode only the first 16 Base64 chars (up to 12 bytes) to verify magic bytes with bounded memory
    const base64Header = value.slice(commaIdx + 1, commaIdx + 17);
    return hasMatchingImageSignature(subtype, base64Header);
  }

  if (/^https:\/\//i.test(value)) {
    if (value.length > PROFILE_PHOTO_URL_MAX_CHARS || /\s/.test(value)) return false;
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" && Boolean(parsed.hostname) && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }

  return false;
}

const profilePhotoSchema = z
  .string()
  .max(PROFILE_PHOTO_MAX_CHARS)
  .refine(isValidProfilePhoto, {
    message:
      "profile_photo must be a valid storage reference, PNG/JPEG/WebP Base64 data URL, or external HTTPS URL",
  })
  .nullable()
  .optional();

export const signedUrlRequestSchema = z
  .object({
    profile_photo: z.string().trim().min(1, "profile_photo is required").max(256),
  })
  .strict();

export const DEFAULT_RESUME_PAGE_LIMIT = 12;
export const MAX_RESUME_PAGE_LIMIT = 50;

const queryInt = (min, max) =>
  z.preprocess(
    (v) => (typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : v),
    z.number().int().min(min).max(max)
  );

export const resumeListQuerySchema = z
  .object({
    limit: queryInt(1, MAX_RESUME_PAGE_LIMIT).optional(),
    offset: queryInt(0, 100_000).optional(),
    sort: z.enum(["updated_desc", "created_desc", "template_asc"]).optional(),
    search: z.string().trim().max(100).optional(),
    view: z.enum(["full", "summary"]).optional(),
  })
  .strict();

export function parseResumeListQuery(rawQuery = {}) {
  const result = resumeListQuerySchema.safeParse(rawQuery ?? {});
  if (!result.success) {
    const err = new HttpError(400, "Invalid resume list query parameters", "VALIDATION_ERROR");
    err.details = result.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    throw err;
  }
  return result.data;
}

const resumeSharedFields = {
  full_name: nullableTrimmed(200),
  role: nullableTrimmed(150),
  email: nullableTrimmed(254),
  template_id: nullableTrimmed(80),
  accent_color: nullableTrimmed(40),
  step_order: z.array(z.number().int().min(0).max(20)).max(20).nullable().optional(),
  section_titles: z.record(z.string().max(40), z.string().max(120)).nullable().optional(),
  hide_skill_level: z.boolean().nullable().optional(),
  // Up to ~3.2M chars to accommodate base64 data URLs of 2 MB images
  profile_photo: profilePhotoSchema,
  content: resumeContentSchema,
  // Accepted if sent by existing client mappers, but always overwritten server-side
  updated_at: z.string().max(64).optional(),
};

/**
 * Strict schema for POST /api/resumes.
 * `resumes.title` is NOT NULL in PostgreSQL: creation requires a non-null string (max 200).
 * Rejects client-supplied `user_id`, `id`, `created_at`, or unknown columns.
 */
export const resumeCreateSchema = z
  .object({
    title: z.string().trim().min(1, "title is required").max(200),
    ...resumeSharedFields,
  })
  .strict();

/**
 * Strict schema for PATCH /api/resumes/:id.
 * `title` may be omitted, but cannot be null (max 200).
 * Rejects empty bodies and client-supplied `user_id`, `id`, `created_at`.
 */
export const resumeUpdateSchema = z
  .object({
    title: z.string().trim().min(1, "title cannot be empty").max(200).optional(),
    ...resumeSharedFields,
  })
  .strict()
  .refine((data) => Object.keys(data).some((k) => k !== "updated_at"), {
    message: "At least one updatable resume field is required",
  });

const nullableTextArray = (maxItems) =>
  z.array(z.string().trim().max(400)).max(maxItems).nullable().optional();

/**
 * Strict schema for POST /api/skill-gap (saving an analysis to history).
 * Matches `saveSkillGapAnalysis({ resumeData, jobDescription, result })` and
 * the verified PostgreSQL `text[]` / `jsonb` column types on `skill_gap_analyses`.
 * Rejects client-supplied `user_id`, `id`, or `created_at`.
 */
export const skillGapSaveSchema = z
  .object({
    resumeData: z.record(z.string(), z.unknown()).nullable().optional().transform((v) => v ?? {}),
    jobDescription: z.string().trim().min(1, "jobDescription is required").max(20_000),
    result: z
      .object({
        job_title: nullableTrimmed(200),
        match_score: z.coerce.number().int().min(0).max(100).nullable().optional(),
        matched_skills: nullableTextArray(200),
        missing_skills: z.array(z.unknown()).max(200).nullable().optional().transform((v) => v ?? []),
        jd_required_skills: nullableTextArray(200),
        strengths: nullableTextArray(50),
        weaknesses: nullableTextArray(50),
        overall_assessment: nullableTrimmed(4000),
        roadmap: z.array(z.unknown()).max(20).nullable().optional().transform((v) => v ?? []),
        resume_tips: nullableTextArray(50),
      })
      .passthrough(),
  })
  .strict();
