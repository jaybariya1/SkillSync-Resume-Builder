# Supabase Baseline Migrations

This directory holds version-controlled SQL migrations for SkillSync AI's PostgreSQL schema and Row Level Security (RLS) policies.

## Migrations

- `20261212165500_baseline_schema_and_rls.sql` *(immutable baseline)*
  - Represents the verified existing baseline of `public.profiles`, `public.resumes`, and `public.skill_gap_analyses` captured from a read-only audit of the live Supabase database.
  - Preserves all verified column types, defaults, nullability, primary keys, foreign keys, `CHECK` constraints, all 7 indexes, `public.set_updated_at()`, both `BEFORE UPDATE` triggers, RLS enablement, and all 9 existing RLS policies verbatim (5 on `resumes`, 4 on `skill_gap_analyses`, 0 on `profiles`).
- `20261212175500_profiles_select_rls.sql` *(incremental, pending explicit remote application)*
  - Adds a single `SELECT` RLS policy (`"Users can view own profile"`, `auth.uid() = id` for `authenticated`) on `public.profiles` so authenticated users can read their own profile row in `AuthContext.jsx`. Does not add `INSERT` or `UPDATE` policies.

## Important Notes

- **Do not run `supabase db push` directly** against the existing remote Supabase project without first marking the baseline migration as applied in `supabase_migrations.schema_migrations` (e.g., via `supabase migration repair --status applied 20261212165500`) after explicit review.
- Future schema or RLS policy changes (such as adding `profiles` RLS policies or consolidating overlapping `resumes` policies) should be authored as **new incremental migrations** with higher timestamps, rather than editing this baseline file.
