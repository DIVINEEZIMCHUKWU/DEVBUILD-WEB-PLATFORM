-- ============================================================================
-- DEVBUILD Consolidation Script 4/8: SUPABASE_FUNCTIONS_AND_TRIGGERS.sql
-- Purpose: Add missing authorization helper functions and automatic `updated_at`
--          triggers. Preserves existing live functions unless safe replacement.
-- Safe to run: YES (CREATE OR REPLACE / DROP TRIGGER IF EXISTS).
-- Prerequisite: Run Scripts 1/8 and 2/8 first.
-- ============================================================================

BEGIN;

-- Generic updated_at trigger helper (invoker-safe, pinned search_path)
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Missing project & conversation membership helpers (SECURITY DEFINER + pinned search_path)
CREATE OR REPLACE FUNCTION public.is_project_member(p_project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_members
    WHERE project_id = p_project_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_project_admin(p_project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = p_project_id AND p.owner_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.project_members pm
    WHERE pm.project_id = p_project_id AND pm.user_id = auth.uid() AND pm.is_admin = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_member(p_conversation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = p_conversation_id AND user_id = auth.uid()
  );
$$;

-- Attach updated_at triggers idempotently on mutable tables
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'skills',
    'projects',
    'project_applications',
    'milestones',
    'tasks',
    'connections',
    'conversations',
    'discussions',
    'discussion_comments',
    'code_reviews',
    'showcase_entries',
    'reports',
    'platform_settings',
    'feature_flags',
    'github_connections',
    'project_repositories',
    'github_collaborator_invites',
    'knowledge_articles'
  ]
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
      EXECUTE format(
        'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
        t, t
      );
    END IF;
  END LOOP;
END $$;

COMMIT;
