-- ============================================================================
-- DEVBUILD Migration 006: GitHub Integration & AI Assistant Knowledge Base
-- Idempotent & non-destructive: preserves existing tables, rows, and RLS policies.
-- ============================================================================

-- 1. User GitHub OAuth connections (tokens encrypted server-side ONLY)
CREATE TABLE IF NOT EXISTS public.github_connections (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  github_user_id bigint NOT NULL UNIQUE,
  github_username text NOT NULL,
  avatar_url text NOT NULL DEFAULT '',
  profile_url text NOT NULL DEFAULT '',
  token_ciphertext text NOT NULL,
  token_iv text NOT NULL,
  token_tag text NOT NULL,
  scopes text NOT NULL DEFAULT '',
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.github_connections ENABLE ROW LEVEL SECURITY;

-- Users may read only non-secret connection metadata; tokens remain strictly server-side (service_role).
DROP POLICY IF EXISTS "github_connections_select_own" ON public.github_connections;
CREATE POLICY "github_connections_select_own"
  ON public.github_connections FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE SELECT (token_ciphertext, token_iv, token_tag) ON public.github_connections FROM anon, authenticated;

-- 2. Primary GitHub repository per DEVBUILD project (one-to-one enforced)
CREATE TABLE IF NOT EXISTS public.project_repositories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL UNIQUE REFERENCES public.projects(id) ON DELETE CASCADE,
  github_repo_id bigint NOT NULL UNIQUE,
  owner_login text NOT NULL,
  repo_name text NOT NULL,
  full_name text NOT NULL,
  repo_url text NOT NULL,
  ownership_type text NOT NULL DEFAULT 'creator' CHECK (ownership_type IN ('creator', 'organization')),
  default_branch text NOT NULL DEFAULT 'main',
  is_private boolean NOT NULL DEFAULT false,
  webhook_id bigint,
  webhook_status text NOT NULL DEFAULT 'unconfigured',
  last_synced_at timestamptz,
  last_sync_error text NOT NULL DEFAULT '',
  connected_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.project_repositories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "project_repositories_member_read" ON public.project_repositories;
CREATE POLICY "project_repositories_member_read"
  ON public.project_repositories FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.project_members pm
      WHERE pm.project_id = project_repositories.project_id
        AND pm.user_id = auth.uid()
    )
  );

-- 3. Verified GitHub webhook & development activity timeline
CREATE TABLE IF NOT EXISTS public.github_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  repo_id uuid NOT NULL REFERENCES public.project_repositories(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  external_id text NOT NULL,
  title text NOT NULL,
  author_login text NOT NULL DEFAULT '',
  branch text NOT NULL DEFAULT '',
  url text NOT NULL DEFAULT '',
  summary text NOT NULL DEFAULT '',
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (repo_id, event_type, external_id)
);

CREATE INDEX IF NOT EXISTS idx_github_activity_project ON public.github_activity(project_id, occurred_at DESC);
ALTER TABLE public.github_activity ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "github_activity_member_read" ON public.github_activity;
CREATE POLICY "github_activity_member_read"
  ON public.github_activity FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.project_members pm
      WHERE pm.project_id = github_activity.project_id
        AND pm.user_id = auth.uid()
    )
  );

-- 4. GitHub repository collaborator access records
CREATE TABLE IF NOT EXISTS public.github_collaborator_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  github_username text NOT NULL,
  permission text NOT NULL DEFAULT 'push' CHECK (permission IN ('pull', 'triage', 'push', 'maintain')),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'accepted', 'revoked', 'failed')),
  last_error text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, github_username)
);

ALTER TABLE public.github_collaborator_invites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "github_collab_member_read" ON public.github_collaborator_invites;
CREATE POLICY "github_collab_member_read"
  ON public.github_collaborator_invites FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.project_members pm
      WHERE pm.project_id = github_collaborator_invites.project_id
        AND pm.user_id = auth.uid()
    )
  );

-- 5. Verified AI Knowledge Base articles & version history
CREATE TABLE IF NOT EXISTS public.knowledge_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'General',
  content text NOT NULL,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
  version integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_status_cat ON public.knowledge_articles(status, category);
ALTER TABLE public.knowledge_articles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "knowledge_public_published" ON public.knowledge_articles;
CREATE POLICY "knowledge_public_published"
  ON public.knowledge_articles FOR SELECT
  USING (status = 'published');

CREATE TABLE IF NOT EXISTS public.knowledge_article_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES public.knowledge_articles(id) ON DELETE CASCADE,
  version integer NOT NULL,
  title text NOT NULL,
  category text NOT NULL,
  content text NOT NULL,
  status text NOT NULL,
  edited_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.knowledge_article_versions ENABLE ROW LEVEL SECURITY;

-- 6. AI Assistant query logs, unanswered questions & feedback
CREATE TABLE IF NOT EXISTS public.assistant_query_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  question text NOT NULL,
  answer_preview text NOT NULL DEFAULT '',
  matched_article_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  was_unanswered boolean NOT NULL DEFAULT false,
  confidence text NOT NULL DEFAULT 'high' CHECK (confidence IN ('high', 'low', 'unanswered')),
  source_type text NOT NULL DEFAULT 'kb' CHECK (source_type IN ('kb', 'live', 'fallback')),
  feedback text CHECK (feedback IN ('helpful', 'unhelpful')),
  feedback_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.assistant_query_logs ENABLE ROW LEVEL SECURITY;

-- Restrict service_role access explicitly where appropriate
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'github_connections',
    'project_repositories',
    'github_activity',
    'github_collaborator_invites',
    'knowledge_articles',
    'knowledge_article_versions',
    'assistant_query_logs'
  ]
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', t);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
