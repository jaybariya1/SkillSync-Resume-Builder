-- =============================================================================
-- SkillSync AI — Baseline Schema & RLS Migration
-- Source of truth: Read-only SQL audit of the live Supabase PostgreSQL database
-- Tables: public.profiles, public.resumes, public.skill_gap_analyses
--
-- IMPORTANT:
--   This baseline migration captures the EXISTING live database structure,
--   constraints, indexes, trigger function, triggers, and RLS policies verbatim.
--   Do not run `supabase db push` against the existing remote project without
--   first reconciling migration history.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables & Constraints
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid NOT NULL,
  full_name text,
  avatar_url text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  email text,
  CONSTRAINT profiles_pkey PRIMARY KEY (id),
  CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.resumes (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid,
  title text NOT NULL,
  content jsonb,
  updated_at timestamp without time zone,
  profile_photo text,
  full_name text,
  role text,
  email text,
  template_id text,
  accent_color text,
  step_order integer[] DEFAULT '{1,2,3,4,5}'::integer[],
  section_titles jsonb DEFAULT '{}'::jsonb,
  hide_skill_level boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT resumes_pkey PRIMARY KEY (id),
  CONSTRAINT resumes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.skill_gap_analyses (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  candidate_name text,
  candidate_role text,
  resume_snapshot jsonb DEFAULT '{}'::jsonb,
  job_title text,
  job_description text,
  match_score integer,
  matched_skills text[] DEFAULT '{}'::text[],
  missing_skills jsonb DEFAULT '[]'::jsonb,
  jd_required_skills text[] DEFAULT '{}'::text[],
  strengths text[] DEFAULT '{}'::text[],
  weaknesses text[] DEFAULT '{}'::text[],
  overall_assessment text,
  roadmap jsonb DEFAULT '[]'::jsonb,
  resume_tips text[] DEFAULT '{}'::text[],
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT skill_gap_analyses_pkey PRIMARY KEY (id),
  CONSTRAINT skill_gap_analyses_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT skill_gap_analyses_match_score_check CHECK (((match_score >= 0) AND (match_score <= 100)))
);

-- -----------------------------------------------------------------------------
-- 2. Indexes
--    (Primary key unique indexes `profiles_pkey`, `resumes_pkey`, and
--     `skill_gap_analyses_pkey` are created by the PRIMARY KEY constraints above.)
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS resumes_user_created
  ON public.resumes USING btree (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS resumes_user_updated
  ON public.resumes USING btree (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS skill_gap_analyses_created_at_idx
  ON public.skill_gap_analyses USING btree (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS skill_gap_analyses_user_id_idx
  ON public.skill_gap_analyses USING btree (user_id);

-- -----------------------------------------------------------------------------
-- 3. Trigger Function & Triggers
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

CREATE TRIGGER resumes_updated_at
  BEFORE UPDATE ON public.resumes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER skill_gap_analyses_updated_at
  BEFORE UPDATE ON public.skill_gap_analyses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Row Level Security (RLS)
--    All three tables have RLS enabled (`rls_enabled = true`) and
--    RLS forced disabled (`rls_forced = false`).
-- -----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resumes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skill_gap_analyses ENABLE ROW LEVEL SECURITY;

-- public.profiles: zero RLS policies exist in the live baseline audit (none invented).

-- public.resumes: exact 5 existing policies preserved verbatim
CREATE POLICY "Allow delete own resume"
  ON public.resumes
  AS PERMISSIVE
  FOR DELETE
  TO public
  USING ((auth.uid() = user_id));

CREATE POLICY "Allow insert own resume"
  ON public.resumes
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Allow read own resume"
  ON public.resumes
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((auth.uid() = user_id));

CREATE POLICY "Allow update own resume"
  ON public.resumes
  AS PERMISSIVE
  FOR UPDATE
  TO authenticated
  USING ((auth.uid() = user_id));

CREATE POLICY "Users manage own resumes"
  ON public.resumes
  AS PERMISSIVE
  FOR ALL
  TO public
  USING ((auth.uid() = user_id))
  WITH CHECK ((auth.uid() = user_id));

-- public.skill_gap_analyses: exact 4 existing policies preserved verbatim
CREATE POLICY "Users can delete their own analyses"
  ON public.skill_gap_analyses
  AS PERMISSIVE
  FOR DELETE
  TO public
  USING ((auth.uid() = user_id));

CREATE POLICY "Users can insert their own analyses"
  ON public.skill_gap_analyses
  AS PERMISSIVE
  FOR INSERT
  TO public
  WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Users can update their own analyses"
  ON public.skill_gap_analyses
  AS PERMISSIVE
  FOR UPDATE
  TO public
  USING ((auth.uid() = user_id));

CREATE POLICY "Users can view their own analyses"
  ON public.skill_gap_analyses
  AS PERMISSIVE
  FOR SELECT
  TO public
  USING ((auth.uid() = user_id));
