-- =============================================================================
-- SkillSync AI — Incremental Migration: Harden public.handle_new_user() and
-- Backfill Missing public.profiles Rows
--
-- Scope:
--   1. Hardens existing `public.handle_new_user()` trigger function:
--      - Preserves SECURITY DEFINER and existing function owner (postgres).
--      - Sets explicit `SET search_path = ''` with schema-qualified references.
--      - Safely extracts `full_name` (supporting both `full_name` and `name`)
--        and optional `avatar_url` from `NEW.raw_user_meta_data`.
--      - Adds `ON CONFLICT (id) DO NOTHING` for idempotency.
--      - Preserves compatibility with existing `on_auth_user_created` trigger.
--   2. Backfills `public.profiles` rows ONLY for `auth.users` rows that do not
--      already have a matching profile, without modifying existing profiles.
--
-- Notes:
--   - Does NOT duplicate the `profiles` SELECT RLS policy already defined in
--     `20261212175500_profiles_select_rls.sql`.
--   - Does NOT alter foreign keys, constraints, or unrelated tables.
-- =============================================================================

-- 1. Harden trigger function used by `auth.users` trigger `on_auth_user_created`
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(
      NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
      NULLIF(TRIM(NEW.raw_user_meta_data ->> 'name'), '')
    ),
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'avatar_url'), '')
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$function$;

-- 2. Idempotent backfill for existing auth.users rows missing a public.profiles row
INSERT INTO public.profiles (id, email, full_name, avatar_url)
SELECT
  u.id,
  u.email,
  COALESCE(
    NULLIF(TRIM(u.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(TRIM(u.raw_user_meta_data ->> 'name'), '')
  ) AS full_name,
  NULLIF(TRIM(u.raw_user_meta_data ->> 'avatar_url'), '') AS avatar_url
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;
