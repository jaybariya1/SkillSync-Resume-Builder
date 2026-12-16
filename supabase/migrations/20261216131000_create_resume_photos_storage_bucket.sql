-- =============================================================================
-- SkillSync AI — Incremental Migration: Create Private `resume-photos` Storage
-- Bucket and Initial User-Scoped RLS Policies
--
-- Scope:
--   1. Creates the private `resume-photos` bucket in `storage.buckets`:
--      - public: false
--      - file_size_limit: 2097152 bytes (2 MB)
--      - allowed_mime_types: image/png, image/jpeg, image/webp
--      - Uses `ON CONFLICT (id) DO NOTHING` to avoid overwriting existing config.
--   2. Adds ONLY SELECT and INSERT RLS policies on `storage.objects` for the
--      `authenticated` role, scoped to `bucket_id = 'resume-photos'` and
--      enforcing that the first folder segment of the object path matches
--      `auth.uid()::text` via `storage.foldername(name)`.
--
-- Notes:
--   - Does NOT create UPDATE or DELETE policies in this checkpoint.
--   - Does NOT drop or replace existing policies.
--   - Does NOT modify `public.resumes` or any unrelated schema objects.
--   - Do not apply remotely without explicit authorization.
-- =============================================================================

-- 1. Create private `resume-photos` bucket (idempotent; preserves existing config)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'resume-photos',
  'resume-photos',
  false,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- 2. Allow authenticated users to read (and sign URLs for) only their own objects
CREATE POLICY "Users can view own resume photos"
  ON storage.objects
  AS PERMISSIVE
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'resume-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

-- 3. Allow authenticated users to upload objects only under their own user-ID prefix
CREATE POLICY "Users can upload own resume photos"
  ON storage.objects
  AS PERMISSIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'resume-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );
