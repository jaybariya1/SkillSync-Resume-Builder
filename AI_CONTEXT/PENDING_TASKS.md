# SkillSync AI — Pending Tasks & Development Roadmap

## Completed Phases

- **Phase 0 (Complete):** Vitest setup, DOMPurify HTML sanitization, local-worker `pdfjs-dist` extraction, `aiGenerator.js` argument forwarding + `EducationStep` AI safely disabled, `ResumeEditor` autosave/lifecycle & duplicate `#resume-preview` fixes.
- **Phase 1 (Complete):** Canonical resume schema across Templates 1–9 and exporters, `stepOrder` & `CustomizePanel` wiring, Auth UX & password recovery & ownership checks, shared Skill Gap components + honest `SkillBreakdownChart` + Dashboard filters/History/`Open & Export`.
- **Phase 2 (Complete):**
  - **Task 2.1:** Express 5 API scaffold, Helmet, CORS, rate limiting, Supabase JWT `requireAuth` middleware, backend ESLint & tests.
  - **Task 2.2:** Migrated all Gemini AI & PDF parsing endpoints to Express + `src/services/apiClient.js`.
  - **Task 2.3:** Migrated Resume & Skill Gap CRUD to Express using per-request JWT-forwarding Supabase clients (preserving RLS) + created verified local baseline migration (`supabase/migrations/20261212165500_baseline_schema_and_rls.sql`).
  - **Task 2.4:** Tightened UUID & PostgreSQL `text[]` validation, added incremental `profiles` `SELECT` RLS migration (`20261212175500_profiles_select_rls.sql`), added root convenience scripts, updated `README.md` and `AI_CONTEXT/` docs.

---

## Remaining Roadmap — Phase 3 (Responsive Design, Cleanup & Production Readiness)

1. **Task 3.1 — Mobile Responsiveness Across Landing & Editor**
   - Replace fixed `px-30` / `px-15` in `Features.jsx`, `Footer.jsx`, `HowItWorks.jsx`, `Hero.jsx` with responsive padding (`px-4 sm:px-8 lg:px-16`).
   - Fix `ResumeEditor.jsx` header widths and `< lg` edit/preview visibility, plus `TemplateShowcase.jsx` mobile responsiveness.
   - **Complexity:** Medium

2. **Task 3.2 — Dependency, Dead-Code, Legacy Edge Function & ESLint Cleanup**
   - Audit and remove unused dependencies (`html2pdf.js`, `html2canvas`, `html2canvas-pro`, `jspdf`, `react-to-print`, `@tinymce/tinymce-react`, `react-icons`) after verifying zero active usage.
   - Remove verified dead files and legacy local `supabase/functions/generate-resume-text/` (and plan remote Edge Function decommissioning separately).
   - Resolve pre-existing frontend ESLint errors (`Dashboard.jsx`, `SkillGapAnalyzer.jsx`, `ResumeStartModal.jsx`, etc.) and add a `*` 404 fallback route in `src/main.jsx`.
   - **Complexity:** Low–Medium

3. **Task 3.3 — Optional Feature & Production Enhancements (User-Approved)**
   - Implement dedicated `POST /api/ai/education` endpoint and re-enable `EducationStep` AI Optimize.
   - Apply `supabase/migrations/20261212175500_profiles_select_rls.sql` (and optionally consolidate overlapping `resumes` policies) after explicit remote DB approval.
   - Add CI workflow running `npm run lint:all`, `npm run test:all`, and `npm run build`.
   - **Complexity:** Medium
