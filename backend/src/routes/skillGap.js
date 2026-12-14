import { Router } from "express";
import { validateBody } from "../middleware/validate.js";
import { HttpError } from "../middleware/errorHandler.js";
import { mapSupabaseError } from "../lib/supabaseUserClient.js";
import { skillGapAnalyzeSchema } from "../schemas/aiSchemas.js";
import { parseRecordId, skillGapSaveSchema } from "../schemas/crudSchemas.js";
import { buildSkillGapPrompt } from "../services/aiPrompts.js";
import { normalizeSkillGapResult } from "../services/aiNormalizers.js";

const NOT_FOUND_OPT = {
  notFoundCode: "ANALYSIS_NOT_FOUND",
  notFoundMessage: "Skill gap analysis not found",
};

export function createSkillGapRouter({ requireAuth, aiRateLimiter, gemini, createUserClient }) {
  const router = Router();

  // Authentication applies to all Skill Gap routes; aiRateLimiter applies ONLY to POST /analyze.
  router.use(requireAuth);

  // POST /api/skill-gap/analyze — AI analysis (dedicated AI rate limit)
  router.post("/analyze", aiRateLimiter, validateBody(skillGapAnalyzeSchema), async (req, res) => {
    const raw = await gemini.generateJson(buildSkillGapPrompt(req.body));
    res.status(200).json({ success: true, data: normalizeSkillGapResult(raw) });
  });

  // GET /api/skill-gap — list authenticated user's saved analyses ordered by created_at DESC
  router.get("/", async (req, res) => {
    const supabase = createUserClient(req.accessToken);
    const { data, error } = await supabase
      .from("skill_gap_analyses")
      .select("*")
      .eq("user_id", req.user.id)
      .order("created_at", { ascending: false });

    if (error) throw mapSupabaseError(error, NOT_FOUND_OPT);
    res.status(200).json({ success: true, data: data || [] });
  });

  // GET /api/skill-gap/:id — retrieve a single analysis owned by the authenticated user
  router.get("/:id", async (req, res) => {
    const id = parseRecordId(req.params.id);
    const supabase = createUserClient(req.accessToken);

    const { data, error } = await supabase
      .from("skill_gap_analyses")
      .select("*")
      .eq("id", id)
      .eq("user_id", req.user.id)
      .maybeSingle();

    if (error) throw mapSupabaseError(error, NOT_FOUND_OPT);
    if (!data) throw new HttpError(404, NOT_FOUND_OPT.notFoundMessage, NOT_FOUND_OPT.notFoundCode);

    res.status(200).json({ success: true, data });
  });

  // POST /api/skill-gap — save an analysis to history owned by the authenticated user
  router.post("/", validateBody(skillGapSaveSchema), async (req, res) => {
    const supabase = createUserClient(req.accessToken);
    const { resumeData, jobDescription, result } = req.body;

    const candidateName = typeof resumeData?.name === "string" && resumeData.name.trim() ? resumeData.name.trim() : null;
    const candidateRole = typeof resumeData?.role === "string" && resumeData.role.trim() ? resumeData.role.trim() : null;

    const record = {
      user_id: req.user.id,
      candidate_name: candidateName,
      candidate_role: candidateRole,
      job_title: result?.job_title || null,
      job_description: jobDescription,
      match_score: result?.match_score ?? null,
      missing_skills: result?.missing_skills || [],
      overall_assessment: result?.overall_assessment || null,
      roadmap: result?.roadmap || [],
      resume_snapshot: resumeData || {},
    };

    // Preserve explicit null values and omit undefined properties so PostgreSQL
    // column defaults (`'{}'::text[]`) apply naturally when fields are omitted.
    for (const field of ["matched_skills", "jd_required_skills", "strengths", "weaknesses", "resume_tips"]) {
      if (result && Object.prototype.hasOwnProperty.call(result, field) && result[field] !== undefined) {
        record[field] = result[field];
      }
    }

    const { data, error } = await supabase
      .from("skill_gap_analyses")
      .insert(record)
      .select("*")
      .single();

    if (error) throw mapSupabaseError(error, NOT_FOUND_OPT);
    res.status(201).json({ success: true, data });
  });

  // DELETE /api/skill-gap/:id — delete an analysis owned by the authenticated user
  router.delete("/:id", async (req, res) => {
    const id = parseRecordId(req.params.id);
    const supabase = createUserClient(req.accessToken);

    const { data, error } = await supabase
      .from("skill_gap_analyses")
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
