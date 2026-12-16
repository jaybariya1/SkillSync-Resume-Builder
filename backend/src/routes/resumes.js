import { Router } from "express";
import multer from "multer";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { validateBody } from "../middleware/validate.js";
import { HttpError } from "../middleware/errorHandler.js";
import { mapSupabaseError } from "../lib/supabaseUserClient.js";
import {
  DEFAULT_RESUME_PAGE_LIMIT,
  parseRecordId,
  parseResumeListQuery,
  resumeCreateSchema,
  resumeUpdateSchema,
  signedUrlRequestSchema,
} from "../schemas/crudSchemas.js";
import { sanitizeResumeContent } from "../services/resumeSanitizer.js";
import {
  MAX_PHOTO_BYTES,
  SIGNED_URL_EXPIRES_IN,
  isStoragePhotoRef,
  uploadProfilePhoto,
  assertOwnedStoragePhotoRef,
  resolveProfilePhotoUrl,
  resolveProfilePhotoUrlsBatch,
} from "../services/photoStorage.js";

const RESUME_LIST_COLUMNS = [
  "id",
  "title",
  "full_name",
  "role",
  "email",
  "template_id",
  "accent_color",
  "step_order",
  "section_titles",
  "hide_skill_level",
  "profile_photo",
  "updated_at",
  "created_at",
  "content",
].join(", ");

const RESUME_SUMMARY_COLUMNS = [
  "id",
  "title",
  "full_name",
  "role",
  "email",
  "template_id",
  "accent_color",
  "updated_at",
  "created_at",
].join(", ");

/**
 * Strip PostgREST filter delimiters and ILIKE wildcards so user search terms
 * can never alter `.or(...)` filter structure.
 */
export function sanitizePostgrestSearch(raw) {
  return String(raw || "")
    .replace(/[,()'"\\*%_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NOT_FOUND_OPT = {
  notFoundCode: "RESUME_NOT_FOUND",
  notFoundMessage: "Resume not found",
};

const PHOTO_UPLOAD_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const PHOTO_UPLOAD_RATE_LIMIT_MAX = 10; // 10 uploads per 15 min per authenticated user

function createPhotoUploadLimiter({
  windowMs = PHOTO_UPLOAD_RATE_LIMIT_WINDOW_MS,
  limit = PHOTO_UPLOAD_RATE_LIMIT_MAX,
} = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : ipKeyGenerator(req.ip || "")),
    message: {
      error: {
        code: "PHOTO_UPLOAD_RATE_LIMIT_EXCEEDED",
        message: "Too many profile photo uploads. Please wait a few minutes and try again.",
      },
    },
  });
}

function createPhotoUploadMiddleware() {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_PHOTO_BYTES,
      files: 1,
      fields: 2,
      parts: 4,
    },
  });
  return upload.single("file");
}

function mapPhotoUploadError(err) {
  if (err instanceof HttpError) return err;
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return new HttpError(413, "Profile photo exceeds the 2 MB size limit.", "PHOTO_TOO_LARGE");
    }
    return new HttpError(400, "Invalid profile photo upload.", "INVALID_UPLOAD");
  }
  return err;
}

/**
 * Resume CRUD and profile-photo Storage routes mounted under `/api/resumes`.
 * Expects `requireAuth` and the resume-specific JSON body parser to run before this router.
 */
export function createResumesRouter({ createUserClient, photoUploadRateLimit } = {}) {
  const router = Router();
  const photoUploadLimiter = createPhotoUploadLimiter(photoUploadRateLimit);
  const runPhotoUpload = createPhotoUploadMiddleware();

  // POST /api/resumes/profile-photo — upload a verified PNG/JPEG/WebP image to private Storage
  router.post(
    "/profile-photo",
    photoUploadLimiter,
    (req, res, next) => {
      runPhotoUpload(req, res, (err) => {
        if (err) return next(mapPhotoUploadError(err));
        return next();
      });
    },
    async (req, res) => {
      if (!req.file || !req.file.buffer) {
        throw new HttpError(400, "Profile photo file is required (field name: file).", "PHOTO_MISSING");
      }

      const supabase = createUserClient(req.accessToken);
      const result = await uploadProfilePhoto(supabase, {
        userId: req.user.id,
        buffer: req.file.buffer,
        mimeType: req.file.mimetype,
      });

      res.status(201).json({ success: true, data: result });
    }
  );

  // POST /api/resumes/profile-photo/signed-url — refresh a temporary signed URL for an owned Storage ref
  router.post(
    "/profile-photo/signed-url",
    validateBody(signedUrlRequestSchema),
    async (req, res) => {
      const supabase = createUserClient(req.accessToken);
      const { signedUrl } = await assertOwnedStoragePhotoRef(
        supabase,
        req.body.profile_photo,
        req.user.id,
        { verifyExists: true, notFoundStatus: 404 }
      );

      res.status(200).json({
        success: true,
        data: {
          profile_photo_url: signedUrl,
          expires_in: SIGNED_URL_EXPIRES_IN,
        },
      });
    }
  );

  // GET /api/resumes — list authenticated user's resumes with optional pagination, search, sort & summary view
  router.get("/", async (req, res) => {
    const queryParams = parseResumeListQuery(req.query);
    const isSummary = queryParams.view === "summary";
    const isPaginated = queryParams.limit !== undefined || queryParams.offset !== undefined;
    const limit = queryParams.limit ?? DEFAULT_RESUME_PAGE_LIMIT;
    const offset = queryParams.offset ?? 0;
    const sort = queryParams.sort ?? "updated_desc";
    const columns = isSummary ? RESUME_SUMMARY_COLUMNS : RESUME_LIST_COLUMNS;

    const supabase = createUserClient(req.accessToken);
    let dbQuery = supabase
      .from("resumes")
      .select(columns, isPaginated ? { count: "exact" } : undefined)
      .eq("user_id", req.user.id);

    if (queryParams.search) {
      const safeTerm = sanitizePostgrestSearch(queryParams.search);
      if (!safeTerm) {
        throw new HttpError(
          400,
          "Search query must contain at least one searchable character",
          "VALIDATION_ERROR"
        );
      }
      dbQuery = dbQuery.or(
        `title.ilike.%${safeTerm}%,role.ilike.%${safeTerm}%,full_name.ilike.%${safeTerm}%`
      );
    }

    if (sort === "created_desc") {
      dbQuery = dbQuery
        .order("created_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false });
    } else if (sort === "template_asc") {
      dbQuery = dbQuery
        .order("template_id", { ascending: true, nullsFirst: false })
        .order("updated_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false });
    } else {
      dbQuery = dbQuery
        .order("updated_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false });
    }

    if (isPaginated) {
      dbQuery = dbQuery.range(offset, offset + limit - 1);
    }

    const { data, count, error } = await dbQuery;
    if (error) throw mapSupabaseError(error, NOT_FOUND_OPT);

    const rows = data || [];
    const items = isSummary
      ? rows
      : await resolveProfilePhotoUrlsBatch(supabase, rows, req.user.id, {
          onlyPhotoSupportedTemplates: true,
        });

    if (isPaginated) {
      const total = typeof count === "number" ? count : items.length;
      return res.status(200).json({
        success: true,
        data: {
          items,
          pagination: {
            limit,
            offset,
            total,
            hasMore: offset + items.length < total,
          },
        },
      });
    }

    return res.status(200).json({ success: true, data: items });
  });

  // GET /api/resumes/:id — retrieve a single resume owned by the authenticated user
  router.get("/:id", async (req, res) => {
    const id = parseRecordId(req.params.id);
    const supabase = createUserClient(req.accessToken);

    const { data, error } = await supabase
      .from("resumes")
      .select("*")
      .eq("id", id)
      .eq("user_id", req.user.id)
      .maybeSingle();

    if (error) throw mapSupabaseError(error, NOT_FOUND_OPT);
    if (!data) throw new HttpError(404, NOT_FOUND_OPT.notFoundMessage, NOT_FOUND_OPT.notFoundCode);

    const profile_photo_url = await resolveProfilePhotoUrl(supabase, data.profile_photo, req.user.id);
    res.status(200).json({ success: true, data: { ...data, profile_photo_url } });
  });

  // POST /api/resumes — create a new resume owned by the authenticated user
  router.post("/", validateBody(resumeCreateSchema), async (req, res) => {
    const supabase = createUserClient(req.accessToken);
    const body = req.body;

    let verifiedSignedUrl = null;
    if (isStoragePhotoRef(body.profile_photo)) {
      const checked = await assertOwnedStoragePhotoRef(supabase, body.profile_photo, req.user.id, {
        verifyExists: true,
        notFoundStatus: 400,
      });
      verifiedSignedUrl = checked.signedUrl;
    }

    const record = {
      title: body.title || "Untitled Resume",
      full_name: body.full_name ?? null,
      role: body.role ?? null,
      email: body.email ?? null,
      template_id: body.template_id ?? null,
      accent_color: body.accent_color ?? null,
      step_order: body.step_order ?? [1, 2, 3, 4, 5],
      section_titles: body.section_titles ?? {},
      hide_skill_level: body.hide_skill_level ?? false,
      profile_photo: body.profile_photo ?? null,
      content: body.content ? sanitizeResumeContent(body.content) : {},
      // Always derived server-side; never trusted from client
      user_id: req.user.id,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from("resumes")
      .insert(record)
      .select("*")
      .single();

    if (error) throw mapSupabaseError(error, NOT_FOUND_OPT);

    const profile_photo_url = isStoragePhotoRef(data.profile_photo)
      ? verifiedSignedUrl
      : data.profile_photo || null;
    res.status(201).json({ success: true, data: { ...data, profile_photo_url } });
  });

  // PATCH /api/resumes/:id — update an existing resume owned by the authenticated user
  router.patch("/:id", validateBody(resumeUpdateSchema), async (req, res) => {
    const id = parseRecordId(req.params.id);
    const supabase = createUserClient(req.accessToken);
    const { updated_at: _ignoredClientUpdatedAt, ...updates } = req.body;

    let verifiedSignedUrl = null;
    const suppliedStorageRef = isStoragePhotoRef(updates.profile_photo);
    if (suppliedStorageRef) {
      const checked = await assertOwnedStoragePhotoRef(
        supabase,
        updates.profile_photo,
        req.user.id,
        { verifyExists: true, notFoundStatus: 400 }
      );
      verifiedSignedUrl = checked.signedUrl;
    }

    const patch = {
      ...updates,
      updated_at: new Date().toISOString(),
    };
    if (updates.content && typeof updates.content === "object") {
      patch.content = sanitizeResumeContent(updates.content);
    }

    const { data, error } = await supabase
      .from("resumes")
      .update(patch)
      .eq("id", id)
      .eq("user_id", req.user.id)
      .select("*")
      .maybeSingle();

    if (error) throw mapSupabaseError(error, NOT_FOUND_OPT);
    if (!data) throw new HttpError(404, NOT_FOUND_OPT.notFoundMessage, NOT_FOUND_OPT.notFoundCode);

    const profile_photo_url = suppliedStorageRef
      ? verifiedSignedUrl
      : await resolveProfilePhotoUrl(supabase, data.profile_photo, req.user.id);

    res.status(200).json({ success: true, data: { ...data, profile_photo_url } });
  });

  // DELETE /api/resumes/:id — delete an existing resume owned by the authenticated user
  // Note: Does NOT delete Storage objects automatically (duplicated resumes may share references).
  router.delete("/:id", async (req, res) => {
    const id = parseRecordId(req.params.id);
    const supabase = createUserClient(req.accessToken);

    const { data, error } = await supabase
      .from("resumes")
      .delete()
      .eq("id", id)
      .eq("user_id", req.user.id)
      .select("id")
      .maybeSingle();

    if (error) throw mapSupabaseError(error, NOT_FOUND_OPT);
    if (!data) throw new HttpError(404, NOT_FOUND_OPT.notFoundMessage, NOT_FOUND_OPT.notFoundCode);

    res.status(200).json({ success: true, data: { id: data.id, deleted: true } });
  });

  return router;
}
