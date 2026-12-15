import { Router } from "express";
import { validateBody } from "../middleware/validate.js";
import { HttpError } from "../middleware/errorHandler.js";
import { mapSupabaseError } from "../lib/supabaseUserClient.js";
import {
  parseRecordId,
  resumeCreateSchema,
  resumeUpdateSchema,
} from "../schemas/crudSchemas.js";
import { sanitizeResumeContent } from "../services/resumeSanitizer.js";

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

const NOT_FOUND_OPT = {
  notFoundCode: "RESUME_NOT_FOUND",
  notFoundMessage: "Resume not found",
};

/**
 * Resume CRUD routes mounted under `/api/resumes`.
 * Expects `requireAuth` and the resume-specific JSON body parser to run before this router.
 */
export function createResumesRouter({ createUserClient }) {
  const router = Router();

  // GET /api/resumes — list authenticated user's resumes ordered by updated_at DESC
  router.get("/", async (req, res) => {
    const supabase = createUserClient(req.accessToken);
    const { data, error } = await supabase
      .from("resumes")
      .select(RESUME_LIST_COLUMNS)
      .eq("user_id", req.user.id)
      .order("updated_at", { ascending: false });

    if (error) throw mapSupabaseError(error, NOT_FOUND_OPT);
    res.status(200).json({ success: true, data: data || [] });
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

    res.status(200).json({ success: true, data });
  });

  // POST /api/resumes — create a new resume owned by the authenticated user
  router.post("/", validateBody(resumeCreateSchema), async (req, res) => {
    const supabase = createUserClient(req.accessToken);
    const body = req.body;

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
    res.status(201).json({ success: true, data });
  });

  // PATCH /api/resumes/:id — update an existing resume owned by the authenticated user
  router.patch("/:id", validateBody(resumeUpdateSchema), async (req, res) => {
    const id = parseRecordId(req.params.id);
    const supabase = createUserClient(req.accessToken);
    const { updated_at: _ignoredClientUpdatedAt, ...updates } = req.body;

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

    res.status(200).json({ success: true, data });
  });

  // DELETE /api/resumes/:id — delete an existing resume owned by the authenticated user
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
