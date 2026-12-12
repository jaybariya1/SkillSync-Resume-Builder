# SkillSync AI — Current Architecture (Post Phase 2)

## 1. System Architecture

SkillSync AI runs a separated **React 19 + Vite SPA**, **Node.js + Express 5 API Backend**, and **Supabase (Auth + PostgreSQL with RLS)** architecture:

```text
[React 19 + Vite SPA (src/)]
   ├── Auth & Profile Read  ──▶ Supabase Auth + read-only `profiles` (`AuthContext.jsx`)
   ├── AI & PDF Processing  ──▶ Express API (`backend/src/routes/ai.js`, `skillGap.js`)
   │                              ├── JWT verification (`supabase.auth.getUser` via anon key)
   │                              ├── `multer` + `pdfjs-dist` PDF extraction (server-side)
   │                              ├── `@google/genai` Gemini SDK (API key server-side only)
   │                              └── `sanitize-html` HTML allowlist sanitizer
   ├── Resume & SG CRUD     ──▶ Express API (`backend/src/routes/resumes.js`, `skillGap.js`)
   │                              └── Per-request JWT-forwarding Supabase client (RLS active)
   │                                  + explicit `.eq("user_id", req.user.id)` filters
   └── Document Export      ──▶ Browser (`window.print()`, `docx` Packer, Blob `.txt`)
```

---

## 2. Frontend Architecture (`src/`)

- **Routing & Auth:** `src/main.jsx`, `src/context/AuthContext.jsx`, `src/auth/Auth.jsx`, `src/auth/ResetPassword.jsx`, `src/routes/ProtectedRoute.jsx` (including password-recovery route guard).
- **Shared API Client:** `src/services/apiClient.js` (`apiRequest`, `apiGet`, `apiPost`, `apiPatch`, `apiDelete`, `ApiError`) reads `VITE_API_BASE_URL`, fetches the active Supabase JWT via `supabase.auth.getSession()` per request, supports JSON and `FormData`, and unwraps `{ success: true, data }`.
- **Services:**
  - `src/services/aiGenerator.js` → `/api/ai/{summary,experience,improve-experience,project,skills,job-title}`
  - `src/services/resumeApi.js` → `/api/resumes` (`GET`, `GET /:id`, `POST`, `PATCH /:id`, `DELETE /:id`)
  - `src/services/skillGapAnalyzer.js` → `/api/ai/parse-resume`, `/api/skill-gap/analyze`, `/api/skill-gap` CRUD
- **Resume Builder:** `ResumeInfoContext.jsx` + `ResumeEditor.jsx` (serialized debounced autosave, create-to-PATCH URL transition, DOMPurify HTML sanitization, `stepOrder` & `CustomizePanel` wired into Templates 1–9).
- **Direct Supabase DB usage remaining in `src/`:** Only `AuthContext.jsx` reading `public.profiles` (`id, email, full_name, avatar_url`). Zero direct `resumes` or `skill_gap_analyses` queries or `supabase.functions.invoke()` calls remain in `src/`.

---

## 3. Backend Architecture (`backend/`)

- **Middleware order (`backend/src/app.js`):**
  1. `helmet()`, strict CORS allowlist, general `/api` rate limiter
  2. `/api/resumes` mounted with `requireAuth` → `express.json({ limit: RESUME_JSON_BODY_LIMIT /* 4mb */ })` → `createResumesRouter`
  3. Global `express.json({ limit: JSON_BODY_LIMIT /* 1mb */ })` for all other routes
  4. `/api/health`, `/api/auth/me`, `/api/ai`, `/api/skill-gap` (`aiRateLimiter` applied exclusively to `/api/ai/*` and `POST /api/skill-gap/analyze`, never CRUD)
  5. `notFoundHandler` & centralized `createErrorHandler`
- **Security & Validation:**
  - Strict Zod validation (`backend/src/schemas/aiSchemas.js`, `crudSchemas.js`) with UUID PK validation and PostgreSQL `text[]` array validation.
  - Per-request stateless Supabase user client (`backend/src/lib/supabaseUserClient.js`) using only `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `req.accessToken` — never uses the service-role key.
  - `backend/src/services/pdfParser.js`: 10 MB cap, magic-byte check before buffer copy, cooperative timeout abort + resource cleanup, in-process concurrency cap (`MAX_CONCURRENT_PDF_PARSES = 4`).
  - `backend/src/lib/geminiClient.js`: `AbortSignal` timeout mapped consistently to `504 AI_TIMEOUT`.

---

## 4. Legacy Edge Functions Status

- `supabase/functions/generate-resume-text/` remains archived in the repo (deferred to Phase 3 cleanup).
- Remote Edge Functions (`ai-resume`, `analysis-ai`) are no longer called by the frontend and have not been modified or deleted remotely.
