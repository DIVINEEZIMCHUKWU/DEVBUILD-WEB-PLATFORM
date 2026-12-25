-- ============================================================================
-- DEVBUILD Consolidation Script 2/8: SUPABASE_MISSING_COLUMNS.sql
-- Purpose: Add confirmed missing columns to existing live Supabase tables
--          WITHOUT dropping or renaming existing data (`notes` is preserved).
-- Safe to run: YES (additive IF NOT EXISTS). Reversible: YES (DROP COLUMN if unused).
-- Prerequisite: Existing 12 public tables.
-- ============================================================================

BEGIN;

-- 1. institution_verifications: live table has `notes` (NOT NULL); runtime uses `evidence_note` & `review_note`
ALTER TABLE public.institution_verifications
  ADD COLUMN IF NOT EXISTS evidence_note text NOT NULL DEFAULT '';

ALTER TABLE public.institution_verifications
  ADD COLUMN IF NOT EXISTS review_note text NOT NULL DEFAULT '';

-- Backfill evidence_note from legacy `notes` ONLY where evidence_note is blank (non-destructive)
UPDATE public.institution_verifications
SET evidence_note = notes
WHERE evidence_note = '' AND notes <> '';

-- 2. skills: runtime adminRoutes.ts updates `skills.updated_at`
ALTER TABLE public.skills
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- 3. Ensure `review_note` exists if showcase_entries was previously created from 001 with `review_notes`
DO $$
BEGIN
  IF to_regclass('public.showcase_entries') IS NOT NULL THEN
    ALTER TABLE public.showcase_entries
      ADD COLUMN IF NOT EXISTS review_note text NOT NULL DEFAULT '';
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'showcase_entries' AND column_name = 'review_notes'
    ) THEN
      UPDATE public.showcase_entries
      SET review_note = review_notes
      WHERE review_note = '' AND review_notes <> '';
    END IF;
  END IF;
END $$;

-- 4. Ensure `approved_public` exists on showcase_contributors if created from SQLite parity DDL
DO $$
BEGIN
  IF to_regclass('public.showcase_contributors') IS NOT NULL THEN
    ALTER TABLE public.showcase_contributors
      ADD COLUMN IF NOT EXISTS approved_public boolean NOT NULL DEFAULT true;
  END IF;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
