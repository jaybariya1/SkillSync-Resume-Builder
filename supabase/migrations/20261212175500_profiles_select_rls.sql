-- =============================================================================
-- SkillSync AI — Incremental Migration: Add SELECT RLS Policy on public.profiles
--
-- Context:
--   The verified baseline audit confirmed `public.profiles` has RLS enabled
--   (`rls_enabled = true`) with zero policies, preventing authenticated users
--   from reading their own profile row (`AuthContext.jsx`).
--
-- Scope:
--   Adds ONLY a SELECT policy allowing an authenticated user to read their own
--   profile row (`auth.uid() = id`). No INSERT or UPDATE policies are added.
--   Do not apply remotely without explicit authorization.
-- =============================================================================

CREATE POLICY "Users can view own profile"
  ON public.profiles
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING ((auth.uid() = id));
