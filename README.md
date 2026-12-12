# SkillSync AI

Full-stack AI Resume Builder and Skill Gap Analyzer built with **React 19 + Vite + Tailwind CSS v4**, a standalone **Node.js + Express 5** API backend, **Supabase** (Authentication & PostgreSQL with Row Level Security), and **Google Gemini** (`@google/genai`).

---

## Architecture

- **Frontend (`src/`):** React 19 SPA with Vite, Tailwind CSS v4, shadcn/ui, DOMPurify HTML sanitization, 9 customizable resume templates, drag-and-drop section ordering, print/PDF + DOCX + TXT export, and Skill Gap visualization.
  - Handles Supabase Authentication (`signIn`, `signUp`, password recovery, session management) and reads `public.profiles` in `AuthContext.jsx`.
  - Calls the Express backend via `src/services/apiClient.js`, attaching the active Supabase JWT (`Authorization: Bearer <access_token>`) on every request.
- **Backend (`backend/`):** Independently runnable Express 5 server with Helmet, strict CORS allowlisting, Zod validation, `sanitize-html`, `multer` + `pdfjs-dist` PDF extraction, and rate limiting.
  - Verifies Supabase JWTs via `supabase.auth.getUser(token)` using only `SUPABASE_URL` and `SUPABASE_ANON_KEY` (never uses the service-role key).
  - Creates a stateless per-request Supabase client forwarding the user's JWT so PostgreSQL RLS remains enforced, plus explicit `.eq("user_id", req.user.id)` defense-in-depth filters.
  - Keeps `GEMINI_API_KEY` and all AI prompt construction strictly server-side.
- **Database (`supabase/migrations/`):** Version-controlled baseline SQL migration (`20261212165500_baseline_schema_and_rls.sql`) and incremental migrations (such as `20261212175500_profiles_select_rls.sql`).

---

## Environment Setup

### 1. Frontend (`.env.local`)
Copy `.env.example` to `.env.local` (never put Gemini or service-role secrets here):

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_API_BASE_URL=http://localhost:4000
```

### 2. Backend (`backend/.env`)
Copy `backend/.env.example` to `backend/.env`:

```env
PORT=4000
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173,http://localhost:4173
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_ANON_KEY=your-supabase-anon-key
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-2.5-flash
JSON_BODY_LIMIT=1mb
RESUME_JSON_BODY_LIMIT=4mb
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=100
AI_RATE_LIMIT_WINDOW_MS=900000
AI_RATE_LIMIT_MAX=30
```

---

## Local Development

Install dependencies:

```bash
npm install
npm install --prefix backend
```

Start both servers (in two terminals):

```bash
# Terminal 1 — Express API (http://localhost:4000)
npm run backend:dev

# Terminal 2 — Vite Frontend (http://localhost:5173)
npm run dev
```

---

## Testing, Linting & Build

```bash
# Frontend
npm test
npm run lint
npm run build

# Backend
npm run backend:test
npm run backend:lint

# Combined
npm run test:all
npm run lint:all
```

---

## API Overview (Express)

- `GET /api/health`, `GET /api/auth/me`
- **AI & PDF:** `POST /api/ai/summary`, `/experience`, `/improve-experience`, `/project`, `/skills`, `/job-title`, `/parse-resume` (JSON or multipart PDF), `/parse-linkedin`
- **Resumes CRUD:** `GET /api/resumes`, `GET /api/resumes/:id`, `POST /api/resumes`, `PATCH /api/resumes/:id`, `DELETE /api/resumes/:id`
- **Skill Gap:** `POST /api/skill-gap/analyze`, `GET /api/skill-gap`, `GET /api/skill-gap/:id`, `POST /api/skill-gap`, `DELETE /api/skill-gap/:id`
