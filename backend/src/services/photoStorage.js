import { randomUUID } from "node:crypto";
import { HttpError } from "../middleware/errorHandler.js";

export const PROFILE_PHOTO_BUCKET = "resume-photos";
export const PROFILE_PHOTO_STORAGE_PREFIX = `storage:${PROFILE_PHOTO_BUCKET}/`;
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB
export const SIGNED_URL_EXPIRES_IN = 3600; // 1 hour
export const SIGNED_URL_BATCH_SIZE = 50;

/**
 * Templates that render profile photos (kept aligned with `src/components/resume/templates/index.js`).
 * Used on list endpoints to avoid unnecessary Storage signing and duplicate Base64 fields
 * for templates that do not display photos.
 */
export const PHOTO_SUPPORTED_TEMPLATES = new Set(["sidebar", "elegant", "helsinki"]);

export function templateSupportsPhoto(templateId) {
  return typeof templateId === "string" && PHOTO_SUPPORTED_TEMPLATES.has(templateId.trim().toLowerCase());
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const STORAGE_REF_REGEX =
  /^storage:resume-photos\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(png|jpg|jpeg|webp)$/i;

const SIGNED_URL_PATH_REGEX = /\/storage\/v1\/object\/sign\//i;

const MIME_TO_SUBTYPE = {
  "image/png": "png",
  "image/jpeg": "jpeg",
  "image/jpg": "jpeg",
  "image/webp": "webp",
};

/**
 * Inspect leading magic bytes and return verified image metadata, or null if unsupported.
 */
export function detectImageSignature(bytes) {
  if (!bytes || bytes.length < 3) return null;

  if (bytes.length >= 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b)) {
    return { subtype: "png", contentType: "image/png", ext: "png" };
  }

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { subtype: "jpeg", contentType: "image/jpeg", ext: "jpg" };
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return { subtype: "webp", contentType: "image/webp", ext: "webp" };
  }

  return null;
}

/**
 * Validate an uploaded image buffer against size, magic-byte signature, and declared MIME type.
 * Returns verified `{ subtype, contentType, ext }` derived strictly from actual file bytes.
 */
export function validateUploadedPhotoBuffer(buffer, declaredMimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new HttpError(400, "Profile photo file is empty.", "PHOTO_EMPTY");
  }

  if (buffer.length > MAX_PHOTO_BYTES) {
    throw new HttpError(413, "Profile photo exceeds the 2 MB size limit.", "PHOTO_TOO_LARGE");
  }

  const detected = detectImageSignature(buffer);
  if (!detected) {
    throw new HttpError(
      415,
      "Only valid PNG, JPEG, and WebP images are supported.",
      "PHOTO_INVALID_TYPE"
    );
  }

  if (typeof declaredMimeType === "string" && declaredMimeType.trim().length > 0) {
    const normalizedMime = declaredMimeType.trim().toLowerCase();
    const expectedSubtype = MIME_TO_SUBTYPE[normalizedMime];
    if (!expectedSubtype) {
      throw new HttpError(
        415,
        "Only PNG, JPEG, and WebP image MIME types are supported.",
        "PHOTO_INVALID_TYPE"
      );
    }
    if (expectedSubtype !== detected.subtype) {
      throw new HttpError(
        400,
        "Uploaded file signature does not match its declared image type.",
        "INVALID_PHOTO_SIGNATURE"
      );
    }
  }

  return detected;
}

export function isStoragePhotoRef(value) {
  return typeof value === "string" && value.startsWith(PROFILE_PHOTO_STORAGE_PREFIX);
}

export function isSupabaseSignedUrl(value) {
  return typeof value === "string" && SIGNED_URL_PATH_REGEX.test(value);
}

/**
 * Parse a canonical Storage reference:
 * `storage:resume-photos/{user_id}/{uuid}.{ext}`
 * Returns null if the format is invalid or contains path traversal / extra segments.
 */
export function parseStoragePhotoRef(value) {
  if (typeof value !== "string") return null;
  const match = value.match(STORAGE_REF_REGEX);
  if (!match) return null;

  const [, userId, fileId, extRaw] = match;
  const ext = extRaw.toLowerCase();
  const objectPath = `${userId}/${fileId}.${ext}`;
  return {
    bucket: PROFILE_PHOTO_BUCKET,
    userId,
    fileId,
    ext,
    objectPath,
    ref: `${PROFILE_PHOTO_STORAGE_PREFIX}${objectPath}`,
  };
}

/**
 * Upload a verified profile photo buffer into the private `resume-photos` bucket
 * under `{userId}/{uuid}.{ext}` using the user-scoped Supabase client (`upsert: false`).
 * Returns the persistent `profile_photo` reference and a convenience signed URL.
 */
export async function uploadProfilePhoto(supabase, { userId, buffer, mimeType }) {
  if (!userId || typeof userId !== "string") {
    throw new HttpError(401, "Authenticated user is required.", "AUTH_REQUIRED");
  }

  const verified = validateUploadedPhotoBuffer(buffer, mimeType);
  const objectPath = `${userId}/${randomUUID()}.${verified.ext}`;
  const photoRef = `${PROFILE_PHOTO_STORAGE_PREFIX}${objectPath}`;

  const bucket = supabase.storage.from(PROFILE_PHOTO_BUCKET);
  const { error: uploadError } = await bucket.upload(objectPath, buffer, {
    contentType: verified.contentType,
    upsert: false,
  });

  if (uploadError) {
    const status = Number(uploadError?.statusCode || uploadError?.status || 0);
    if (status === 403 || status === 401) {
      throw new HttpError(403, "You do not have permission to upload this profile photo.", "FORBIDDEN");
    }
    if (status === 413) {
      throw new HttpError(413, "Profile photo exceeds the 2 MB size limit.", "PHOTO_TOO_LARGE");
    }
    throw new HttpError(502, "Failed to upload profile photo. Please try again.", "PHOTO_UPLOAD_FAILED");
  }

  // Best-effort signed URL for immediate preview; upload has already succeeded.
  let signedUrl = null;
  try {
    const { data: signedData, error: signError } = await bucket.createSignedUrl(
      objectPath,
      SIGNED_URL_EXPIRES_IN
    );
    if (!signError && signedData?.signedUrl) {
      signedUrl = signedData.signedUrl;
    }
  } catch {
    signedUrl = null;
  }

  return {
    profile_photo: photoRef,
    profile_photo_url: signedUrl,
    expires_in: SIGNED_URL_EXPIRES_IN,
  };
}

/**
 * Classify whether a Supabase Storage error represents a confirmed missing or
 * inaccessible object (as opposed to an unexpected 5xx, timeout, or network failure).
 * Handles `@supabase/storage-js` StorageApiError (`status`, string `statusCode`, `code`)
 * and StorageUnknownError (`name === "StorageUnknownError"`).
 */
function isStorageNotFoundOrInaccessibleError(error) {
  if (!error || typeof error !== "object") return false;

  if (error.name === "StorageUnknownError") {
    return false;
  }

  const numericStatus = Number(error.status);
  const numericStatusCode = Number(error.statusCode);
  const code = typeof error.code === "string" ? error.code.toLowerCase() : "";
  const message = typeof error.message === "string" ? error.message.toLowerCase() : "";

  if (
    (Number.isFinite(numericStatus) && numericStatus >= 500) ||
    (Number.isFinite(numericStatusCode) && numericStatusCode >= 500)
  ) {
    return false;
  }

  if (
    numericStatus === 404 ||
    numericStatusCode === 404 ||
    numericStatus === 403 ||
    numericStatusCode === 403 ||
    code === "nosuchkey" ||
    code === "accessdenied" ||
    code === "notfound"
  ) {
    return true;
  }

  if (numericStatus === 400 && /not\s*found/i.test(message)) {
    return true;
  }

  return false;
}

/**
 * Verify that a `storage:resume-photos/...` reference is structurally valid,
 * belongs to `userId`, and (when `verifyExists` is true) exists and is readable
 * in Supabase Storage under the user's JWT.
 * Returns `{ parsed, signedUrl }`.
 */
export async function assertOwnedStoragePhotoRef(
  supabase,
  photoRef,
  userId,
  { verifyExists = true, notFoundStatus = 400 } = {}
) {
  const parsed = parseStoragePhotoRef(photoRef);
  if (!parsed) {
    throw new HttpError(400, "Invalid profile photo storage reference.", "VALIDATION_ERROR");
  }

  if (parsed.userId.toLowerCase() !== String(userId || "").toLowerCase()) {
    throw new HttpError(
      403,
      "You do not have permission to reference this profile photo.",
      "FORBIDDEN"
    );
  }

  if (!verifyExists) {
    return { parsed, signedUrl: null };
  }

  let signedUrl = null;
  try {
    const { data, error } = await supabase.storage
      .from(PROFILE_PHOTO_BUCKET)
      .createSignedUrl(parsed.objectPath, SIGNED_URL_EXPIRES_IN);

    if (error) {
      if (isStorageNotFoundOrInaccessibleError(error)) {
        throw new HttpError(
          notFoundStatus,
          "Referenced profile photo does not exist or is inaccessible.",
          "PHOTO_NOT_FOUND"
        );
      }
      throw new HttpError(
        502,
        "Profile photo storage service is temporarily unavailable. Please try again.",
        "STORAGE_ERROR"
      );
    }

    if (!data?.signedUrl) {
      throw new HttpError(
        502,
        "Profile photo storage service is temporarily unavailable. Please try again.",
        "STORAGE_ERROR"
      );
    }
    signedUrl = data.signedUrl;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(
      502,
      "Profile photo storage service is temporarily unavailable. Please try again.",
      "STORAGE_ERROR"
    );
  }

  return { parsed, signedUrl };
}

/**
 * Resolve a single resume's `profile_photo` value into a displayable `profile_photo_url`.
 * - Owned Storage ref -> fresh signed URL (or null on missing/error; never throws).
 * - Legacy Base64 or HTTPS URL -> returned unchanged.
 * - Null / empty -> null.
 */
export async function resolveProfilePhotoUrl(supabase, profilePhoto, userId) {
  if (!profilePhoto || typeof profilePhoto !== "string") {
    return null;
  }

  if (!isStoragePhotoRef(profilePhoto)) {
    return profilePhoto;
  }

  const parsed = parseStoragePhotoRef(profilePhoto);
  if (!parsed || parsed.userId.toLowerCase() !== String(userId || "").toLowerCase()) {
    return null;
  }

  try {
    const { data, error } = await supabase.storage
      .from(PROFILE_PHOTO_BUCKET)
      .createSignedUrl(parsed.objectPath, SIGNED_URL_EXPIRES_IN);
    if (error || !data?.signedUrl) {
      return null;
    }
    return data.signedUrl;
  } catch {
    return null;
  }
}

/**
 * Batch-resolve `profile_photo_url` for a list of resume rows using deduplicated,
 * bounded `createSignedUrls` calls (`SIGNED_URL_BATCH_SIZE`).
 * Missing objects or Storage failures degrade gracefully to `profile_photo_url: null`
 * without breaking unrelated resume data.
 */
export async function resolveProfilePhotoUrlsBatch(
  supabase,
  rows,
  userId,
  { batchSize = SIGNED_URL_BATCH_SIZE, onlyPhotoSupportedTemplates = false } = {}
) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return [];
  }

  const normalizedUserId = String(userId || "").toLowerCase();
  const uniquePathsSet = new Set();
  const rowPaths = rows.map((row) => {
    if (onlyPhotoSupportedTemplates && !templateSupportsPhoto(row?.template_id)) {
      return null;
    }
    const raw = row?.profile_photo;
    if (!isStoragePhotoRef(raw)) return null;
    const parsed = parseStoragePhotoRef(raw);
    if (!parsed || parsed.userId.toLowerCase() !== normalizedUserId) return null;
    uniquePathsSet.add(parsed.objectPath);
    return parsed.objectPath;
  });

  const signedByPath = new Map();
  const uniquePaths = Array.from(uniquePathsSet);

  if (uniquePaths.length > 0 && supabase?.storage) {
    const bucket = supabase.storage.from(PROFILE_PHOTO_BUCKET);
    const effectiveBatchSize = Math.max(1, Number(batchSize) || SIGNED_URL_BATCH_SIZE);

    for (let i = 0; i < uniquePaths.length; i += effectiveBatchSize) {
      const chunk = uniquePaths.slice(i, i + effectiveBatchSize);
      try {
        const { data, error } = await bucket.createSignedUrls(chunk, SIGNED_URL_EXPIRES_IN);
        if (!error && Array.isArray(data)) {
          for (const entry of data) {
            if (entry && !entry.error && entry.path && entry.signedUrl) {
              signedByPath.set(entry.path, entry.signedUrl);
            }
          }
        }
      } catch {
        // Degrade gracefully for this batch; rows fall back to profile_photo_url: null
      }
    }
  }

  return rows.map((row, idx) => {
    if (onlyPhotoSupportedTemplates && !templateSupportsPhoto(row?.template_id)) {
      return {
        ...row,
        profile_photo_url: null,
      };
    }
    const raw = row?.profile_photo;
    let resolvedUrl = null;
    if (typeof raw === "string" && raw.length > 0) {
      if (isStoragePhotoRef(raw)) {
        const path = rowPaths[idx];
        resolvedUrl = path ? (signedByPath.get(path) ?? null) : null;
      } else {
        resolvedUrl = raw;
      }
    }
    return {
      ...row,
      profile_photo_url: resolvedUrl,
    };
  });
}
