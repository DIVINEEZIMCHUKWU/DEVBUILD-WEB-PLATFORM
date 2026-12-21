-- DevGuild — Idempotent Auth, Profiles & Onboarding Schema Migration
-- Migration: 003_ensure_profiles_and_auth_schema.sql
--
-- Purpose:
--   Safely creates or updates the core Supabase tables required by:
--     - Google OAuth authentication & `handle_new_user()` trigger
--     - `loadOrCreateSupabaseUser(authUser)` in `src/lib/supabaseProfile.ts`
--     - Mandatory onboarding, policy acceptances, skills, and account states
--     - Strict Row Level Security (RLS) preventing privilege escalation,
--       self-verification, reactivating suspended accounts, or onboarding bypass
--
-- Safety guarantees:
--   - Does NOT drop, truncate, or reset any existing table or user data.
--   - Safe to re-run (idempotent enums, tables, columns, indexes, policies, triggers).
--   - Refreshes the PostgREST schema cache at the end.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. ENUMS (Idempotent)
-- ============================================================================
DO $$ BEGIN
  CREATE TYPE public.account_state AS ENUM (
    'registered',
    'onboarding_incomplete',
    'active',
    'suspended',
    'deactivated'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.platform_role AS ENUM (
    'super_admin',
    'admin',
    'moderator',
    'member'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.skill_proficiency AS ENUM (
    'Beginner',
    'Intermediate',
    'Advanced',
    'Expert'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.skill_experience_type AS ENUM (
    'practical',
    'learning'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 2. CORE REFERENCE & AUTH/PROFILE TABLES (Dependency Order)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.institutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  short_code text NOT NULL,
  country text NOT NULL DEFAULT '',
  verification_domain text,
  verification_method text NOT NULL DEFAULT 'admin_assisted'
    CHECK (verification_method IN ('email_domain', 'admin_assisted')),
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
  project_intent text NOT NULL DEFAULT 'both'
    CHECK (project_intent IN ('join', 'lead', 'both')),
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

-- Ensure any pre-existing partial public.profiles table has every expected column
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS full_name text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS city text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_independent boolean NOT NULL DEFAULT true;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS institution_id uuid REFERENCES public.institutions(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS programme_id uuid REFERENCES public.programmes(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS academic_level text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS experience_level text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS specialisation text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS areas_of_interest jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS github_url text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS linkedin_url text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS portfolio_url text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS preferred_categories jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS availability text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS collaboration_arrangement text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS project_intent text NOT NULL DEFAULT 'both';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS professional_interests jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS achievements jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS institution_verified boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS account_state public.account_state NOT NULL DEFAULT 'onboarding_incomplete';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS onboarding_step integer NOT NULL DEFAULT 1;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS privacy_accepted_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS guidelines_accepted_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.platform_role NOT NULL DEFAULT 'member',
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  show_location boolean NOT NULL DEFAULT true,
  show_institution boolean NOT NULL DEFAULT true,
  show_links boolean NOT NULL DEFAULT true,
  allow_direct_messages text NOT NULL DEFAULT 'everyone'
    CHECK (allow_direct_messages IN ('everyone', 'connections_only')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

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
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'verified', 'rejected')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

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
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 3. INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_profiles_state ON public.profiles(account_state);
CREATE INDEX IF NOT EXISTS idx_profiles_institution ON public.profiles(institution_id);
CREATE INDEX IF NOT EXISTS idx_policy_acceptances_user ON public.policy_acceptances(user_id, policy_type);

-- ============================================================================
-- 4. SECURITY HELPER FUNCTIONS (SECURITY DEFINER)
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

-- Prevent ordinary authenticated users from altering privileged profile columns
-- (cannot bypass onboarding, activate suspended accounts, self-verify, or spoof user_id/email)
CREATE OR REPLACE FUNCTION public.protect_profile_restricted_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Cannot change profile user_id';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Cannot change profile email directly';
    END IF;
    IF NEW.account_state IS DISTINCT FROM OLD.account_state THEN
      RAISE EXCEPTION 'Cannot change account_state directly';
    END IF;
    IF NEW.institution_verified IS DISTINCT FROM OLD.institution_verified THEN
      RAISE EXCEPTION 'Cannot change institution_verified directly';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_restricted_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_restricted_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_restricted_fields();

-- ============================================================================
-- 5. AUTOMATIC PROFILE CREATION ON SIGN-UP (Hardened for Google OAuth)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_email text;
  v_local text;
  v_full_name text;
  v_display text;
  v_username text;
  v_avatar text;
BEGIN
  v_email := lower(COALESCE(NULLIF(trim(NEW.email), ''), NEW.id::text || '@no-email.local'));
  v_local := COALESCE(NULLIF(regexp_replace(split_part(v_email, '@', 1), '[^a-z0-9_]', '_', 'g'), ''), 'dev');
  v_full_name := trim(COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', ''));
  v_display := COALESCE(NULLIF(v_full_name, ''), split_part(v_email, '@', 1), 'Developer');
  v_username := left(v_local, 18) || '_' || left(replace(NEW.id::text, '-', ''), 6);
  v_avatar := COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture');

  INSERT INTO public.profiles (
    user_id, email, username, full_name, display_name, avatar_url, account_state, onboarding_step
  )
  VALUES (
    NEW.id, v_email, v_username, v_full_name, v_display, v_avatar, 'onboarding_incomplete', 1
  )
  ON CONFLICT DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'member')
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.user_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.notification_preferences (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Safely backfill any existing auth.users rows that signed up before this migration ran
INSERT INTO public.profiles (
  user_id, email, username, full_name, display_name, avatar_url, account_state, onboarding_step
)
SELECT
  u.id,
  lower(COALESCE(NULLIF(trim(u.email), ''), u.id::text || '@no-email.local')),
  left(COALESCE(NULLIF(regexp_replace(split_part(lower(COALESCE(u.email, 'dev')), '@', 1), '[^a-z0-9_]', '_', 'g'), ''), 'dev'), 18)
    || '_' || left(replace(u.id::text, '-', ''), 6),
  trim(COALESCE(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', '')),
  COALESCE(NULLIF(trim(COALESCE(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', '')), ''), split_part(COALESCE(u.email, 'Developer'), '@', 1)),
  COALESCE(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture'),
  'onboarding_incomplete'::public.account_state,
  1
FROM auth.users u
WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = u.id)
ON CONFLICT DO NOTHING;

INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'member'::public.platform_role
FROM auth.users u
WHERE NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id)
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.user_settings (user_id)
SELECT u.id
FROM auth.users u
WHERE NOT EXISTS (SELECT 1 FROM public.user_settings s WHERE s.user_id = u.id)
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.notification_preferences (user_id)
SELECT u.id
FROM auth.users u
WHERE NOT EXISTS (SELECT 1 FROM public.notification_preferences np WHERE np.user_id = u.id)
ON CONFLICT (user_id) DO NOTHING;

-- ============================================================================
-- 6. ENABLE ROW LEVEL SECURITY & IDEMPOTENT POLICIES
-- ============================================================================
ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programmes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.policy_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institution_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skill_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suggested_skills ENABLE ROW LEVEL SECURITY;

-- Reference directories
DROP POLICY IF EXISTS "Read active institutions" ON public.institutions;
CREATE POLICY "Read active institutions" ON public.institutions FOR SELECT USING (is_active = true OR public.is_admin());
DROP POLICY IF EXISTS "Manage institutions" ON public.institutions;
CREATE POLICY "Manage institutions" ON public.institutions FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Read active programmes" ON public.programmes;
CREATE POLICY "Read active programmes" ON public.programmes FOR SELECT USING (is_active = true OR public.is_admin());
DROP POLICY IF EXISTS "Manage programmes" ON public.programmes;
CREATE POLICY "Manage programmes" ON public.programmes FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Read skill categories" ON public.skill_categories;
CREATE POLICY "Read skill categories" ON public.skill_categories FOR SELECT USING (true);
DROP POLICY IF EXISTS "Manage skill categories" ON public.skill_categories;
CREATE POLICY "Manage skill categories" ON public.skill_categories FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Read active skills" ON public.skills;
CREATE POLICY "Read active skills" ON public.skills FOR SELECT USING (is_active = true OR public.is_admin());
DROP POLICY IF EXISTS "Manage skills" ON public.skills;
CREATE POLICY "Manage skills" ON public.skills FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Profiles: Strictly self, active authenticated members, or staff
DROP POLICY IF EXISTS "Read own profile" ON public.profiles;
CREATE POLICY "Read own profile" ON public.profiles FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Active members read active profiles" ON public.profiles;
CREATE POLICY "Active members read active profiles" ON public.profiles FOR SELECT USING (public.is_active_member() AND account_state = 'active');

DROP POLICY IF EXISTS "Staff read profiles" ON public.profiles;
CREATE POLICY "Staff read profiles" ON public.profiles FOR SELECT USING (public.is_staff());

DROP POLICY IF EXISTS "Insert own initial profile" ON public.profiles;
CREATE POLICY "Insert own initial profile" ON public.profiles FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND account_state = 'onboarding_incomplete'
    AND institution_verified = false
    AND onboarding_step = 1
  );

DROP POLICY IF EXISTS "Update own safe profile fields" ON public.profiles;
CREATE POLICY "Update own safe profile fields" ON public.profiles FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND account_state = (SELECT p.account_state FROM public.profiles p WHERE p.user_id = auth.uid())
    AND institution_verified = (SELECT p.institution_verified FROM public.profiles p WHERE p.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Admins update profiles" ON public.profiles;
CREATE POLICY "Admins update profiles" ON public.profiles FOR UPDATE USING (public.is_admin());

-- Roles: Users can read own role; ONLY Super Admin can assign/modify roles
DROP POLICY IF EXISTS "Read own role" ON public.user_roles;
CREATE POLICY "Read own role" ON public.user_roles FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Super admins manage roles" ON public.user_roles;
CREATE POLICY "Super admins manage roles" ON public.user_roles FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- Policy acceptances
DROP POLICY IF EXISTS "Read own policy acceptances" ON public.policy_acceptances;
CREATE POLICY "Read own policy acceptances" ON public.policy_acceptances FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Insert own policy acceptance" ON public.policy_acceptances;
CREATE POLICY "Insert own policy acceptance" ON public.policy_acceptances FOR INSERT WITH CHECK (user_id = auth.uid());

-- Settings & notification preferences
DROP POLICY IF EXISTS "Manage own settings" ON public.user_settings;
CREATE POLICY "Manage own settings" ON public.user_settings FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Manage own notification prefs" ON public.notification_preferences;
CREATE POLICY "Manage own notification prefs" ON public.notification_preferences FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Institution verifications
DROP POLICY IF EXISTS "Read own institution verifications" ON public.institution_verifications;
CREATE POLICY "Read own institution verifications" ON public.institution_verifications FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Submit own institution verification" ON public.institution_verifications;
CREATE POLICY "Submit own institution verification" ON public.institution_verifications FOR INSERT
  WITH CHECK (user_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "Admins manage institution verifications" ON public.institution_verifications;
CREATE POLICY "Admins manage institution verifications" ON public.institution_verifications FOR UPDATE USING (public.is_admin());

-- Profile skills & suggested skills
DROP POLICY IF EXISTS "Read own or active member skills" ON public.profile_skills;
CREATE POLICY "Read own or active member skills" ON public.profile_skills FOR SELECT USING (user_id = auth.uid() OR public.is_active_member() OR public.is_staff());

DROP POLICY IF EXISTS "Manage own profile skills" ON public.profile_skills;
CREATE POLICY "Manage own profile skills" ON public.profile_skills FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Read own suggested skills" ON public.suggested_skills;
CREATE POLICY "Read own suggested skills" ON public.suggested_skills FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Insert own suggested skill" ON public.suggested_skills;
CREATE POLICY "Insert own suggested skill" ON public.suggested_skills FOR INSERT WITH CHECK (user_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "Admins manage suggested skills" ON public.suggested_skills;
CREATE POLICY "Admins manage suggested skills" ON public.suggested_skills FOR UPDATE USING (public.is_admin());

-- ============================================================================
-- 7. GRANTS & POSTGREST SCHEMA CACHE RELOAD
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.institutions, public.programmes, public.skill_categories, public.skills TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.user_roles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.user_settings, public.notification_preferences TO authenticated;
GRANT SELECT, INSERT ON public.policy_acceptances, public.institution_verifications, public.suggested_skills TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profile_skills TO authenticated;

NOTIFY pgrst, 'reload schema';
