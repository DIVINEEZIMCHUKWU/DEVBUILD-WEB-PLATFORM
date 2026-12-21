-- DevGuild — Complete Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Migration: 001_initial_schema.sql
--
-- Notes:
-- - Institution-independent by design (institutions are optional).
-- - Zero mock users, zero fake projects, zero mandatory university affiliation.
-- - Enforces active-member profile visibility, onboarding restrictions,
--   project-member workspace isolation, conversation participant privacy,
--   public-showcase-only unauthenticated browsing, super-admin role protection,
--   and policy version acceptance auditing.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. ENUMS & HELPER TYPES
-- ============================================================================
DO $$ BEGIN
  CREATE TYPE public.account_state AS ENUM ('registered', 'onboarding_incomplete', 'active', 'suspended', 'deactivated');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.platform_role AS ENUM ('super_admin', 'admin', 'moderator', 'member');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.skill_proficiency AS ENUM ('Beginner', 'Intermediate', 'Advanced', 'Expert');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.skill_experience_type AS ENUM ('practical', 'learning');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.project_difficulty AS ENUM ('Beginner', 'Intermediate', 'Advanced');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.project_recruitment_status AS ENUM ('open', 'paused', 'closed', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.project_visibility AS ENUM ('members_only', 'public_summary');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.application_status AS ENUM ('pending', 'accepted', 'declined', 'withdrawn');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.task_status AS ENUM ('Backlog', 'To Do', 'In Progress', 'In Review', 'Completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.task_priority AS ENUM ('Low', 'Medium', 'High', 'Urgent');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.conversation_type AS ENUM ('direct', 'group', 'project');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.showcase_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 2. AUTHENTICATION, ROLES, INSTITUTIONS & PROFILES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.institutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  short_code text NOT NULL,
  country text NOT NULL DEFAULT '',
  verification_domain text,
  verification_method text NOT NULL DEFAULT 'admin_assisted' CHECK (verification_method IN ('email_domain', 'admin_assisted')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.programmes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
  name text NOT NULL,
  degree_type text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institution_id, name)
);

CREATE TABLE IF NOT EXISTS public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL DEFAULT '',
  display_name text NOT NULL DEFAULT '',
  avatar_url text,
  country text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  bio text NOT NULL DEFAULT '',
  is_independent boolean NOT NULL DEFAULT true,
  institution_id uuid REFERENCES public.institutions(id) ON DELETE SET NULL,
  programme_id uuid REFERENCES public.programmes(id) ON DELETE SET NULL,
  academic_level text NOT NULL DEFAULT '',
  experience_level text NOT NULL DEFAULT '',
  specialisation text NOT NULL DEFAULT '',
  areas_of_interest jsonb NOT NULL DEFAULT '[]'::jsonb,
  github_url text NOT NULL DEFAULT '',
  linkedin_url text NOT NULL DEFAULT '',
  portfolio_url text NOT NULL DEFAULT '',
  preferred_categories jsonb NOT NULL DEFAULT '[]'::jsonb,
  availability text NOT NULL DEFAULT '',
  collaboration_arrangement text NOT NULL DEFAULT '',
  project_intent text NOT NULL DEFAULT 'both' CHECK (project_intent IN ('join', 'lead', 'both')),
  professional_interests jsonb NOT NULL DEFAULT '[]'::jsonb,
  achievements jsonb NOT NULL DEFAULT '[]'::jsonb,
  institution_verified boolean NOT NULL DEFAULT false,
  account_state public.account_state NOT NULL DEFAULT 'onboarding_incomplete',
  onboarding_step integer NOT NULL DEFAULT 1,
  terms_accepted_at timestamptz,
  privacy_accepted_at timestamptz,
  guidelines_accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.platform_role NOT NULL DEFAULT 'member',
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.policy_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  policy_type text NOT NULL CHECK (policy_type IN ('terms', 'privacy', 'guidelines')),
  policy_version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, policy_type, policy_version)
);

CREATE TABLE IF NOT EXISTS public.institution_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
  institutional_email text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  show_location boolean NOT NULL DEFAULT true,
  show_institution boolean NOT NULL DEFAULT true,
  show_links boolean NOT NULL DEFAULT true,
  allow_direct_messages text NOT NULL DEFAULT 'everyone' CHECK (allow_direct_messages IN ('everyone', 'connections_only')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 3. SKILLS DIRECTORY
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.skill_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.skills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.skill_categories(id) ON DELETE RESTRICT,
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profile_skills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  skill_id uuid NOT NULL REFERENCES public.skills(id) ON DELETE CASCADE,
  proficiency public.skill_proficiency NOT NULL,
  experience_type public.skill_experience_type NOT NULL DEFAULT 'practical',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, skill_id)
);

CREATE TABLE IF NOT EXISTS public.suggested_skills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.skill_categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  reason text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 4. PROJECTS & COLLABORATION WORKSPACES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  summary text NOT NULL,
  description text NOT NULL,
  problem_statement text NOT NULL,
  objectives text NOT NULL,
  category text NOT NULL,
  difficulty public.project_difficulty NOT NULL,
  tech_stack jsonb NOT NULL DEFAULT '[]'::jsonb,
  expected_team_size integer NOT NULL DEFAULT 5 CHECK (expected_team_size BETWEEN 1 AND 50),
  required_roles jsonb NOT NULL DEFAULT '[]'::jsonb,
  estimated_duration text NOT NULL,
  recruitment_status public.project_recruitment_status NOT NULL DEFAULT 'open',
  visibility public.project_visibility NOT NULL DEFAULT 'members_only',
  is_featured boolean NOT NULL DEFAULT false,
  is_hidden boolean NOT NULL DEFAULT false,
  is_completed boolean NOT NULL DEFAULT false,
  cover_image_url text,
  github_repo_url text NOT NULL DEFAULT '',
  github_pr_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  live_deployment_url text NOT NULL DEFAULT '',
  docs_url text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_skills (
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  skill_id uuid NOT NULL REFERENCES public.skills(id) ON DELETE CASCADE,
  PRIMARY KEY (project_id, skill_id)
);

CREATE TABLE IF NOT EXISTS public.project_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_role text NOT NULL,
  is_manager boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.project_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  applicant_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  relevant_skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  experience text NOT NULL,
  reason text NOT NULL,
  optional_message text NOT NULL DEFAULT '',
  preferred_role text NOT NULL DEFAULT 'Other',
  status public.application_status NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  start_date date,
  due_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('planned', 'active', 'completed')),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  milestone_id uuid REFERENCES public.milestones(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  priority public.task_priority NOT NULL DEFAULT 'Medium',
  status public.task_status NOT NULL DEFAULT 'To Do',
  due_date date,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.task_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  uploader_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  storage_path text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_bookmarks (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, project_id)
);

-- ============================================================================
-- 5. CONNECTIONS & MESSAGING (DIRECT / GROUP / PROJECT)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (requester_id <> recipient_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_connections_pair ON public.connections (LEAST(requester_id, recipient_id), GREATEST(requester_id, recipient_id));

CREATE TABLE IF NOT EXISTS public.blocked_users (
  blocker_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type public.conversation_type NOT NULL,
  name text NOT NULL DEFAULT '',
  project_id uuid UNIQUE REFERENCES public.projects(id) ON DELETE CASCADE,
  direct_key text UNIQUE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.conversation_members (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  is_admin boolean NOT NULL DEFAULT false,
  is_archived boolean NOT NULL DEFAULT false,
  last_read_at timestamptz,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  is_announcement boolean NOT NULL DEFAULT false,
  reply_to_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.message_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.message_read_receipts (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.conversation_mutes (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  muted_until timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);

-- ============================================================================
-- 6. COMMUNITY DISCUSSIONS, CODE REVIEWS & SHOWCASE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.discussion_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.discussions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.discussion_categories(id) ON DELETE RESTRICT,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  is_hidden boolean NOT NULL DEFAULT false,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.discussion_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  discussion_id uuid NOT NULL REFERENCES public.discussions(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES public.discussion_comments(id) ON DELETE CASCADE,
  body text NOT NULL,
  is_hidden boolean NOT NULL DEFAULT false,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.discussion_reactions (
  discussion_id uuid NOT NULL REFERENCES public.discussions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reaction_type text NOT NULL DEFAULT 'helpful',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (discussion_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.discussion_bookmarks (
  discussion_id uuid NOT NULL REFERENCES public.discussions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (discussion_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.code_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  title text NOT NULL,
  repo_url text NOT NULL DEFAULT '',
  pr_url text NOT NULL DEFAULT '',
  code_references text NOT NULL DEFAULT '',
  description text NOT NULL,
  feedback_focus text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.code_review_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_review_id uuid NOT NULL REFERENCES public.code_reviews(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.showcase_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text NOT NULL,
  problem_solved text NOT NULL,
  category text NOT NULL,
  tech_stack jsonb NOT NULL DEFAULT '[]'::jsonb,
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  github_url text NOT NULL DEFAULT '',
  live_url text NOT NULL DEFAULT '',
  completion_date text NOT NULL,
  submitted_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status public.showcase_status NOT NULL DEFAULT 'pending',
  is_featured boolean NOT NULL DEFAULT false,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  review_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.showcase_contributors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  showcase_id uuid NOT NULL REFERENCES public.showcase_entries(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  display_name text NOT NULL,
  contribution_role text NOT NULL,
  approved_public boolean NOT NULL DEFAULT true
);

-- ============================================================================
-- 7. NOTIFICATIONS, MODERATION, AUDIT LOGS & SETTINGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  link_url text NOT NULL DEFAULT '',
  dedupe_key text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe ON public.notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  connections boolean NOT NULL DEFAULT true,
  messages boolean NOT NULL DEFAULT true,
  projects boolean NOT NULL DEFAULT true,
  tasks boolean NOT NULL DEFAULT true,
  discussions boolean NOT NULL DEFAULT true,
  code_reviews boolean NOT NULL DEFAULT true,
  showcase boolean NOT NULL DEFAULT true,
  admin_notices boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('user', 'project', 'discussion', 'comment', 'message', 'showcase')),
  target_id uuid NOT NULL,
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'actioned', 'dismissed')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolution_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.moderation_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  moderator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  report_id uuid REFERENCES public.reports(id) ON DELETE SET NULL,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  action text NOT NULL,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.platform_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.feature_flags (
  key text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT true,
  description text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 8. PERFORMANCE INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_profiles_state ON public.profiles(account_state);
CREATE INDEX IF NOT EXISTS idx_profiles_institution ON public.profiles(institution_id);
CREATE INDEX IF NOT EXISTS idx_policy_acceptances_user ON public.policy_acceptances(user_id, policy_type);
CREATE INDEX IF NOT EXISTS idx_projects_owner ON public.projects(owner_id);
CREATE INDEX IF NOT EXISTS idx_projects_category ON public.projects(category);
CREATE INDEX IF NOT EXISTS idx_projects_recruitment ON public.projects(recruitment_status);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON public.tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned ON public.tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON public.messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_discussions_cat ON public.discussions(category_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, is_read, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at);

-- ============================================================================
-- 9. SECURITY HELPER FUNCTIONS (SECURITY DEFINER)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_active_member()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = auth.uid() AND account_state = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_platform_role()
RETURNS public.platform_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT role FROM public.user_roles WHERE user_id = auth.uid()),
    'member'::public.platform_role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.current_platform_role() IN ('moderator', 'admin', 'super_admin');
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.current_platform_role() IN ('admin', 'super_admin');
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.current_platform_role() = 'super_admin';
$$;

CREATE OR REPLACE FUNCTION public.is_project_member(p_project_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_members
    WHERE project_id = p_project_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_member(p_conversation_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = p_conversation_id AND user_id = auth.uid()
  );
$$;

-- Automatically create initial profile/role/settings rows when a new Supabase Auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_display text;
  v_username text;
BEGIN
  v_display := COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));
  v_username := lower(regexp_replace(split_part(NEW.email, '@', 1), '[^a-z0-9_]', '_', 'g')) || '_' || substr(NEW.id::text, 1, 6);

  INSERT INTO public.profiles (user_id, email, username, full_name, display_name, avatar_url, account_state, onboarding_step)
  VALUES (
    NEW.id,
    NEW.email,
    v_username,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    v_display,
    NEW.raw_user_meta_data->>'avatar_url',
    'onboarding_incomplete',
    1
  )
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'member')
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_settings (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO public.notification_preferences (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 10. ENABLE ROW LEVEL SECURITY ON ALL USER-FACING TABLES
-- ============================================================================
ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programmes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institution_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skill_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suggested_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_read_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_mutes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussion_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussion_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussion_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussion_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.code_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.code_review_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showcase_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showcase_contributors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;

-- Reference directories (read by public/auth; managed by admins)
CREATE POLICY "Read active institutions" ON public.institutions FOR SELECT USING (is_active = true OR public.is_admin());
CREATE POLICY "Manage institutions" ON public.institutions FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Read active programmes" ON public.programmes FOR SELECT USING (is_active = true OR public.is_admin());
CREATE POLICY "Manage programmes" ON public.programmes FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Read skill categories" ON public.skill_categories FOR SELECT USING (true);
CREATE POLICY "Manage skill categories" ON public.skill_categories FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Read active skills" ON public.skills FOR SELECT USING (is_active = true OR public.is_admin());
CREATE POLICY "Manage skills" ON public.skills FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Read discussion categories" ON public.discussion_categories FOR SELECT USING (true);
CREATE POLICY "Read public platform settings" ON public.platform_settings FOR SELECT USING (true);
CREATE POLICY "Admins manage settings" ON public.platform_settings FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Read feature flags" ON public.feature_flags FOR SELECT USING (true);
CREATE POLICY "Admins manage feature flags" ON public.feature_flags FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Profiles: Strictly self OR active authenticated members OR staff (NEVER unauthenticated or incomplete)
CREATE POLICY "Read own profile" ON public.profiles FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Active members read active profiles" ON public.profiles FOR SELECT USING (public.is_active_member() AND account_state = 'active');
CREATE POLICY "Staff read profiles" ON public.profiles FOR SELECT USING (public.is_staff());
CREATE POLICY "Insert own initial profile" ON public.profiles FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND account_state = 'onboarding_incomplete'
    AND institution_verified = false
    AND onboarding_step = 1
  );
CREATE POLICY "Update own safe profile fields" ON public.profiles FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND account_state = (SELECT p.account_state FROM public.profiles p WHERE p.user_id = auth.uid())
    AND institution_verified = (SELECT p.institution_verified FROM public.profiles p WHERE p.user_id = auth.uid())
  );
CREATE POLICY "Admins update profiles" ON public.profiles FOR UPDATE USING (public.is_admin());

-- Roles: Users can read own role; ONLY Super Admin can assign/modify super_admin or admin privileges
CREATE POLICY "Read own role" ON public.user_roles FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "Super admins manage roles" ON public.user_roles FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- Policy acceptances (append-only for users, readable by self and admins)
CREATE POLICY "Read own policy acceptances" ON public.policy_acceptances FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "Insert own policy acceptance" ON public.policy_acceptances FOR INSERT WITH CHECK (user_id = auth.uid());

-- Settings & Notification Preferences
CREATE POLICY "Manage own settings" ON public.user_settings FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Manage own notification prefs" ON public.notification_preferences FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Profile skills
CREATE POLICY "Read own or active member skills" ON public.profile_skills FOR SELECT USING (user_id = auth.uid() OR public.is_active_member() OR public.is_staff());
CREATE POLICY "Manage own profile skills" ON public.profile_skills FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Projects: public summaries visible on landing; full project list requires active member
CREATE POLICY "Read public summary projects" ON public.projects FOR SELECT USING (visibility = 'public_summary' AND is_hidden = false);
CREATE POLICY "Active members read projects" ON public.projects FOR SELECT USING (public.is_active_member() AND is_hidden = false);
CREATE POLICY "Staff read all projects" ON public.projects FOR SELECT USING (public.is_staff());
CREATE POLICY "Active members create projects" ON public.projects FOR INSERT WITH CHECK (public.is_active_member() AND owner_id = auth.uid());
CREATE POLICY "Owners or admins update projects" ON public.projects FOR UPDATE USING (owner_id = auth.uid() OR public.is_admin());

-- Private project workspace tables strictly restricted to authorised project members (or admins)
CREATE POLICY "Project members read membership" ON public.project_members FOR SELECT USING (public.is_project_member(project_id) OR user_id = auth.uid() OR public.is_admin());
CREATE POLICY "Project owners manage membership" ON public.project_members FOR ALL USING (
  EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.owner_id = auth.uid()) OR public.is_admin()
);
CREATE POLICY "Project members access milestones" ON public.milestones FOR ALL USING (public.is_project_member(project_id) OR public.is_admin());
CREATE POLICY "Project members access tasks" ON public.tasks FOR ALL USING (public.is_project_member(project_id) OR public.is_admin());
CREATE POLICY "Project members access task comments" ON public.task_comments FOR ALL USING (
  EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND public.is_project_member(t.project_id)) OR public.is_admin()
);
CREATE POLICY "Project members access updates" ON public.project_updates FOR ALL USING (public.is_project_member(project_id) OR public.is_admin());
CREATE POLICY "Project members access attachments" ON public.project_attachments FOR ALL USING (public.is_project_member(project_id) OR public.is_admin());
CREATE POLICY "Applicants or owners read applications" ON public.project_applications FOR SELECT USING (
  applicant_id = auth.uid() OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.owner_id = auth.uid()) OR public.is_admin()
);
CREATE POLICY "Active members apply to projects" ON public.project_applications FOR INSERT WITH CHECK (public.is_active_member() AND applicant_id = auth.uid());
CREATE POLICY "Manage own project bookmarks" ON public.project_bookmarks FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Conversations & Messages: STRICT participant-only access (NO broad admin browsing of private messages!)
CREATE POLICY "Participants read conversations" ON public.conversations FOR SELECT USING (public.is_conversation_member(id));
CREATE POLICY "Active members create conversations" ON public.conversations FOR INSERT WITH CHECK (public.is_active_member() AND created_by = auth.uid());
CREATE POLICY "Participants read conversation members" ON public.conversation_members FOR SELECT USING (public.is_conversation_member(conversation_id));
CREATE POLICY "Participants read messages" ON public.messages FOR SELECT USING (public.is_conversation_member(conversation_id));
CREATE POLICY "Participants send messages" ON public.messages FOR INSERT WITH CHECK (public.is_conversation_member(conversation_id) AND sender_id = auth.uid() AND public.is_active_member());
CREATE POLICY "Participants read message attachments" ON public.message_attachments FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.messages m WHERE m.id = message_id AND public.is_conversation_member(m.conversation_id))
);
CREATE POLICY "Participants manage read receipts" ON public.message_read_receipts FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Manage own conversation mutes" ON public.conversation_mutes FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Connections & Blocks
CREATE POLICY "Participants read connections" ON public.connections FOR SELECT USING (requester_id = auth.uid() OR recipient_id = auth.uid());
CREATE POLICY "Active members create connections" ON public.connections FOR INSERT WITH CHECK (public.is_active_member() AND requester_id = auth.uid());
CREATE POLICY "Participants update connections" ON public.connections FOR UPDATE USING (requester_id = auth.uid() OR recipient_id = auth.uid());
CREATE POLICY "Manage own blocks" ON public.blocked_users FOR ALL USING (blocker_id = auth.uid()) WITH CHECK (blocker_id = auth.uid());

-- Community Discussions & Code Reviews: Active members only
CREATE POLICY "Active members read discussions" ON public.discussions FOR SELECT USING ((public.is_active_member() AND is_hidden = false AND is_deleted = false) OR public.is_staff());
CREATE POLICY "Active members create discussions" ON public.discussions FOR INSERT WITH CHECK (public.is_active_member() AND author_id = auth.uid());
CREATE POLICY "Authors or staff update discussions" ON public.discussions FOR UPDATE USING (author_id = auth.uid() OR public.is_staff());
CREATE POLICY "Active members read comments" ON public.discussion_comments FOR SELECT USING ((public.is_active_member() AND is_hidden = false AND is_deleted = false) OR public.is_staff());
CREATE POLICY "Active members create comments" ON public.discussion_comments FOR INSERT WITH CHECK (public.is_active_member() AND author_id = auth.uid());
CREATE POLICY "Authors or staff update comments" ON public.discussion_comments FOR UPDATE USING (author_id = auth.uid() OR public.is_staff());
CREATE POLICY "Manage discussion reactions" ON public.discussion_reactions FOR ALL USING (public.is_active_member() AND user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Manage discussion bookmarks" ON public.discussion_bookmarks FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Active members access code reviews" ON public.code_reviews FOR SELECT USING (public.is_active_member());
CREATE POLICY "Active members create code reviews" ON public.code_reviews FOR INSERT WITH CHECK (public.is_active_member() AND author_id = auth.uid());
CREATE POLICY "Active members read code review comments" ON public.code_review_comments FOR SELECT USING (public.is_active_member());
CREATE POLICY "Active members create code review comments" ON public.code_review_comments FOR INSERT WITH CHECK (public.is_active_member() AND author_id = auth.uid());

-- Public Project Showcase: Approved entries readable publicly without exposing private profiles
CREATE POLICY "Public read approved showcase" ON public.showcase_entries FOR SELECT USING (status = 'approved' OR submitted_by = auth.uid() OR public.is_staff());
CREATE POLICY "Active members submit showcase" ON public.showcase_entries FOR INSERT WITH CHECK (public.is_active_member() AND submitted_by = auth.uid());
CREATE POLICY "Staff review showcase" ON public.showcase_entries FOR UPDATE USING (public.is_staff());
CREATE POLICY "Public read approved showcase contributors" ON public.showcase_contributors FOR SELECT USING (
  approved_public = true AND EXISTS (
    SELECT 1 FROM public.showcase_entries se
    WHERE se.id = showcase_id AND (se.status = 'approved' OR se.submitted_by = auth.uid() OR public.is_staff())
  )
);

-- Notifications, Reports, Moderation & Audit Logs
CREATE POLICY "Users read own notifications" ON public.notifications FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Users update own notifications" ON public.notifications FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Active members file reports" ON public.reports FOR INSERT WITH CHECK (public.is_active_member() AND reporter_id = auth.uid());
CREATE POLICY "Staff manage reports" ON public.reports FOR SELECT USING (public.is_staff());
CREATE POLICY "Staff update reports" ON public.reports FOR UPDATE USING (public.is_staff());
CREATE POLICY "Staff view moderation actions" ON public.moderation_actions FOR SELECT USING (public.is_staff());
CREATE POLICY "Staff insert moderation actions" ON public.moderation_actions FOR INSERT WITH CHECK (public.is_staff() AND moderator_id = auth.uid());
CREATE POLICY "Admins read audit logs" ON public.audit_logs FOR SELECT USING (public.is_admin());

-- ============================================================================
-- 11. SUPABASE STORAGE BUCKETS & POLICIES (Idempotent)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', false, 2097152, ARRAY['image/png','image/jpeg','image/webp']),
  ('project-covers', 'project-covers', false, 4194304, ARRAY['image/png','image/jpeg','image/webp']),
  ('showcase-images', 'showcase-images', true, 4194304, ARRAY['image/png','image/jpeg','image/webp']),
  ('message-attachments', 'message-attachments', false, 5242880, ARRAY['image/png','image/jpeg','image/webp','application/pdf'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated users upload own avatar" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Active members view avatars" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avatars' AND (public.is_active_member() OR (storage.foldername(name))[1] = auth.uid()::text));
CREATE POLICY "Public view approved showcase images" ON storage.objects FOR SELECT
  USING (bucket_id = 'showcase-images');

NOTIFY pgrst, 'reload schema';
