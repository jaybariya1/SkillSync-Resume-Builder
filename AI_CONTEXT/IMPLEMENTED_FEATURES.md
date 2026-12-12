# SkillSync AI — Feature Status Matrix (Post Phase 2)

Classification scale:
- **Complete**: Implemented end-to-end and covered by automated tests.
- **Partially Complete**: Core flow works, with known deferred scope or polish items.
- **Temporarily Disabled**: Intentionally gated pending a dedicated future implementation.

---

| # | Feature | Status | Summary of Current State |
| --- | --- | --- | --- |
| 1 | **Authentication & Authorization** | **Complete** | `Auth.jsx` (`SkillSync AI` branding, forgot-password flow), `ResetPassword.jsx`, `ProtectedRoute` recovery guard, Supabase JWT verification on Express, and per-user RLS + `user_id` ownership enforcement. |
| 2 | **User Profile Reading** | **Partially Complete** | `AuthContext.jsx` / `useUser.js` safely read `profiles` (`id, email, full_name, avatar_url`) with metadata fallback. Incremental `SELECT` RLS migration (`20261212175500_profiles_select_rls.sql`) is ready for remote application; no profile editing UI yet. |
| 3 | **Resume Creation & Parsing** | **Complete** | Scratch, PDF upload (`FormData` → Express `POST /api/ai/parse-resume` with `pdfjs-dist` + Gemini), and honest LinkedIn `422 LINKEDIN_UNAVAILABLE` with `"Upload PDF instead"` fallback. |
| 4 | **Resume Editing & Autosave** | **Complete** | Canonical schema (`resumeSchema.js`), DOMPurify XSS sanitization, serialized debounced autosave via Express (`POST`/`PATCH /api/resumes`), create-to-edit URL transition, and error/recovery handling. |
| 5 | **Resume Deletion & Duplication** | **Complete** | `Dashboard.jsx` via `DELETE /api/resumes/:id` (with `resume_draft` cleanup) and `POST /api/resumes` duplication preserving `step_order`, `section_titles`, `hide_skill_level`, and customizations. |
| 6 | **Resume Templates (1–9)** | **Complete** | All 9 templates render canonical/legacy fields safely, honor `stepOrder`, and wire `CustomizePanel` options (`compactSpacing`, `pageMargin`, `twoColumnSkills`, `showPhoto`, `supportsColor` for 6–9). |
| 7 | **Drag-and-Drop Section Ordering** | **Complete** | Item and section drag-and-drop persist `step_order` and render in order across all 9 templates (two-column Templates 2 & 8 preserve sidebar/main-column structure). |
| 8 | **PDF / DOCX / TXT Export** | **Complete** | Print/PDF cleanup fixed, Dashboard `"Open & Export"` action wired, duplicate `#resume-preview` IDs eliminated, and TXT/DOCX exports aligned with canonical schema. |
| 9 | **AI Summary, Experience, Project, Skills & Titles** | **Complete** | Migrated to Express (`/api/ai/*`) with backend-only Gemini SDK, strict Zod validation, `sanitize-html`, and dedicated per-user AI rate limiting. |
| 10 | **Education AI Optimization** | **Temporarily Disabled** | Intentionally disabled in `EducationStep.jsx` with clear UI notice until a dedicated `POST /api/ai/education` endpoint is approved. |
| 11 | **Skill Gap Analyzer & History** | **Complete** | Express `/api/ai/parse-resume` (`format=skill_gap`), `/api/skill-gap/analyze`, and `/api/skill-gap` CRUD (`GET`, `GET /:id`, `POST`, `DELETE /:id`). Shared `src/components/skill-gap/` components and honest `SkillBreakdownChart`. |
| 12 | **Dashboard Filters & History** | **Complete** | `"All Resumes"` dropdown (`All`, `Recently Updated`, `By Template`), search, `"History"` smooth scroll, and `"Open & Export"`. |
| 13 | **Responsive Design & Cleanup** | **Partially Complete** | Deferred to Phase 3 (landing `px-30` mobile padding, editor `< lg` layout, dead-code/unused-dependency removal, and remaining pre-existing ESLint warnings). |
