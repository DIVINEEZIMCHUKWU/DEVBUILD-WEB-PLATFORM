-- ============================================================================
-- DEVBUILD Consolidation Script 8/8: SUPABASE_BACKEND_HARDENING.sql
-- Purpose: Final least-privilege hardening across routines, sensitive tables,
--          and encrypted columns, followed by read-only verification queries.
-- Safe to run: YES (idempotent REVOKE/GRANT statements + read-only SELECTs).
-- Prerequisite: Run Scripts 1/8 through 7/8 first.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Lock down privileged SECURITY DEFINER routines from PUBLIC / anon
--    (Preserves EXECUTE for `authenticated` on RLS helpers & onboarding RPC)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  fn_rec record;
  lockdown_names text[] := ARRAY[
    'complete_onboarding',
    'current_platform_role',
    'handle_new_user',
    'protect_profile_restricted_fields',
    'is_project_member',
    'is_project_admin',
    'is_conversation_member'
  ];
  auth_allowed text[] := ARRAY[
    'complete_onboarding',
    'current_platform_role',
    'is_project_member',
    'is_project_admin',
    'is_conversation_member'
  ];
BEGIN
  FOR fn_rec IN
    SELECT p.oid::regprocedure AS sig, p.proname
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname = ANY(lockdown_names)
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon;', fn_rec.sig);
    IF fn_rec.proname = ANY(auth_allowed) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role;', fn_rec.sig);
    ELSE
      -- Trigger functions (handle_new_user, protect_profile_restricted_fields)
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated;', fn_rec.sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', fn_rec.sig);
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Re-assert zero client access to MFA tables & encrypted GitHub token cols
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.super_admin_mfa') IS NOT NULL THEN
    REVOKE ALL ON TABLE public.super_admin_mfa FROM PUBLIC, anon, authenticated;
    GRANT ALL ON TABLE public.super_admin_mfa TO service_role;
  END IF;

  IF to_regclass('public.super_admin_mfa_recovery_codes') IS NOT NULL THEN
    REVOKE ALL ON TABLE public.super_admin_mfa_recovery_codes FROM PUBLIC, anon, authenticated;
    GRANT ALL ON TABLE public.super_admin_mfa_recovery_codes TO service_role;
  END IF;

  IF to_regclass('public.github_connections') IS NOT NULL THEN
    REVOKE ALL ON TABLE public.github_connections FROM PUBLIC, anon, authenticated;
    GRANT SELECT (
      user_id, github_user_id, github_username, avatar_url, profile_url,
      scopes, connected_at, updated_at
    ) ON TABLE public.github_connections TO authenticated;
    GRANT ALL ON TABLE public.github_connections TO service_role;
  END IF;

  IF to_regclass('public.audit_logs') IS NOT NULL THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated;
    GRANT ALL ON TABLE public.audit_logs TO service_role;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. Default safety net: revoke TRUNCATE from anon/authenticated on all public tables
-- ----------------------------------------------------------------------------
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Pin search_path reminder for existing live SECURITY DEFINER functions
--    (We do NOT alter their bodies blindly since Stage A excluded source text.)
--    Manually review the 8 original functions in Supabase Dashboard if needed:
--      complete_onboarding, current_platform_role, handle_new_user,
--      is_active_member, is_admin, is_staff, is_super_admin,
--      protect_profile_restricted_fields
-- ----------------------------------------------------------------------------

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- READ-ONLY VERIFICATION QUERIES (inspect results after running 1/8–8/8)
-- ============================================================================

-- V1: Count total tables in public schema & confirm RLS status (expect 55 tables, all rowsecurity = true)
SELECT
  COUNT(*) AS total_public_tables,
  COUNT(*) FILTER (WHERE rowsecurity) AS rls_enabled_tables,
  COUNT(*) FILTER (WHERE NOT rowsecurity) AS rls_disabled_tables
FROM pg_tables
WHERE schemaname = 'public';

-- V2: List any public table missing RLS (expect 0 rows)
SELECT tablename
FROM pg_tables
WHERE schemaname = 'public' AND NOT rowsecurity
ORDER BY tablename;

-- V3: Confirm policy count per table across newly added sensitive tables
SELECT tablename, COUNT(*) AS policy_count
FROM pg_policies
WHERE schemaname = 'public'
GROUP BY tablename
ORDER BY tablename;

-- V4: Confirm storage buckets exist with expected public/private flags & limits
SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('avatars', 'project-covers', 'showcase-images', 'message-attachments')
ORDER BY id;

-- V5: Confirm column-level protections on github_connections (expect 0 rows for token_* cols)
SELECT grantee, column_name, privilege_type
FROM information_schema.column_privileges
WHERE table_schema = 'public'
  AND table_name = 'github_connections'
  AND grantee IN ('anon', 'authenticated')
  AND column_name IN ('token_ciphertext', 'token_iv', 'token_tag');

-- V6: Confirm canonical Super Admin role mapping
SELECT u.email, p.account_state, p.onboarding_step, r.role
FROM auth.users u
LEFT JOIN public.profiles p ON p.user_id = u.id
LEFT JOIN public.user_roles r ON r.user_id = u.id
WHERE LOWER(u.email) = 'azudiarutony@gmail.com';
