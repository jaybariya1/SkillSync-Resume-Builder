# SkillSync AI — Verified Database Schema & Migrations

> [!NOTE]
> Verified via read-only SQL audit of the live Supabase PostgreSQL database and captured in version-controlled migrations under `supabase/migrations/`:
> - Baseline (immutable): `supabase/migrations/20261212165500_baseline_schema_and_rls.sql`
> - Incremental (pending explicit remote apply): `supabase/migrations/20261212175500_profiles_select_rls.sql`

---

## 1. Tables

### 1.1 `public.profiles`
| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` (PK, FK → `auth.users(id) ON DELETE CASCADE`) | NO | — |
| `full_name` | `text` | YES | — |
| `avatar_url` | `text` | YES | — |
| `created_at` | `timestamptz` | YES | `now()` |
| `updated_at` | `timestamptz` | YES | `now()` |
| `email` | `text` | YES | — |

### 1.2 `public.resumes`
| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` (PK) | NO | `gen_random_uuid()` |
| `user_id` | `uuid` (FK → `public.profiles(id) ON DELETE CASCADE`) | YES | — |
| `title` | `text` | NO | — |
| `content` | `jsonb` | YES | — |
| `updated_at` | `timestamp without time zone` | YES | — |
| `profile_photo` | `text` | YES | — |
| `full_name` | `text` | YES | — |
| `role` | `text` | YES | — |
| `email` | `text` | YES | — |
| `template_id` | `text` | YES | — |
| `accent_color` | `text` | YES | — |
| `step_order` | `integer[]` | YES | `'{1,2,3,4,5}'::integer[]` |
| `section_titles` | `jsonb` | YES | `'{}'::jsonb` |
| `hide_skill_level` | `boolean` | YES | `false` |
| `created_at` | `timestamptz` | YES | `now()` |

### 1.3 `public.skill_gap_analyses`
| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` (PK) | NO | `gen_random_uuid()` |
| `user_id` | `uuid` (FK → `auth.users(id) ON DELETE CASCADE`) | NO | — |
| `candidate_name` | `text` | YES | — |
| `candidate_role` | `text` | YES | — |
| `resume_snapshot` | `jsonb` | YES | `'{}'::jsonb` |
| `job_title` | `text` | YES | — |
| `job_description` | `text` | YES | — |
| `match_score` | `integer` (`CHECK (match_score >= 0 AND match_score <= 100)`) | YES | — |
| `matched_skills` | `text[]` | YES | `'{}'::text[]` |
| `missing_skills` | `jsonb` | YES | `'[]'::jsonb` |
| `jd_required_skills` | `text[]` | YES | `'{}'::text[]` |
| `strengths` | `text[]` | YES | `'{}'::text[]` |
| `weaknesses` | `text[]` | YES | `'{}'::text[]` |
| `overall_assessment` | `text` | YES | — |
| `roadmap` | `jsonb` | YES | `'[]'::jsonb` |
| `resume_tips` | `text[]` | YES | `'{}'::text[]` |
| `created_at` | `timestamptz` | YES | `now()` |
| `updated_at` | `timestamptz` | YES | `now()` |

---

## 2. Indexes, Function & Triggers

- **Indexes (7):** `profiles_pkey`, `resumes_pkey`, `resumes_user_created` `(user_id, created_at DESC)`, `resumes_user_updated` `(user_id, updated_at DESC)`, `skill_gap_analyses_pkey`, `skill_gap_analyses_created_at_idx` `(user_id, created_at DESC)`, `skill_gap_analyses_user_id_idx` `(user_id)`.
- **Trigger function:** `public.set_updated_at()` sets `NEW.updated_at = now(); RETURN NEW;`.
- **Triggers:** `resumes_updated_at` (`BEFORE UPDATE ON public.resumes`), `skill_gap_analyses_updated_at` (`BEFORE UPDATE ON public.skill_gap_analyses`).

---

## 3. Row Level Security (RLS)

All 3 tables have `rls_enabled = true` and `rls_forced = false`:
- **`public.resumes` (5 baseline policies):** `"Allow delete own resume"` (`DELETE`, `public`), `"Allow insert own resume"` (`INSERT`, `authenticated`), `"Allow read own resume"` (`SELECT`, `authenticated`), `"Allow update own resume"` (`UPDATE`, `authenticated`), `"Users manage own resumes"` (`ALL`, `public`) — all enforcing `auth.uid() = user_id`.
- **`public.skill_gap_analyses` (4 baseline policies):** `"Users can delete/insert/update/view their own analyses"` (`public`, `auth.uid() = user_id`).
- **`public.profiles`:** 0 policies in the live baseline; incremental migration `20261212175500_profiles_select_rls.sql` defines `"Users can view own profile"` (`SELECT`, `authenticated`, `auth.uid() = id`) for future application.
