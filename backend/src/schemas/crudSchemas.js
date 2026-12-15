import { z } from "zod";
import { HttpError } from "../middleware/errorHandler.js";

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
// Strict RFC 4648 canonical Base64 data URL (validates MIME, mod-4 length, and canonical padding bits)
const IMAGE_DATA_URL_REGEX =
  /^data:image\/(png|jpeg|jpg|webp);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=|[A-Za-z0-9+/][AQgw]==|[A-Za-z0-9+/]{4})$/i;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function hasMatchingImageSignature(subtype, base64Header) {
  const bytes = Buffer.from(base64Header, "base64");
  if (subtype === "png") {
    return bytes.length >= 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b);
  }
  if (subtype === "jpeg" || subtype === "jpg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (subtype === "webp") {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 && // R
      bytes[1] === 0x49 && // I
      bytes[2] === 0x46 && // F
      bytes[3] === 0x46 && // F
      bytes[8] === 0x57 && // W
      bytes[9] === 0x45 && // E
      bytes[10] === 0x42 && // B
      bytes[11] === 0x50 // P
    );
  }
  return false;
}

export function isValidProfilePhoto(value) {
  if (typeof value !== "string") return false;
  if (value === "") return true;
  if (value.length > PROFILE_PHOTO_MAX_CHARS) return false;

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
    message: "profile_photo must be a valid PNG, JPEG, or WebP Base64 data URL or an HTTPS URL",
  })
  .nullable()
  .optional();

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
  content: z.record(z.string(), z.unknown()).nullable().optional(),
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
