-- DevGuild — Secure Onboarding Activation & Least-Privilege Grants
-- Migration: 004_secure_onboarding_activation.sql
--
-- Fixes:
--   "Could not activate your Supabase profile: permission denied for table profiles"
--
-- What this migration does (without disabling RLS or widening user access):
--   1. Explicitly grants required table privileges to `service_role` on the
--      auth/onboarding tables (safe and idempotent).
--   2. Hardens `public.protect_profile_restricted_fields()` so ordinary users
--      still cannot directly change `user_id`, `email`, `institution_verified`,
--      or `account_state` via PostgREST UPDATEs, while allowing a validated
--      one-way transition (`registered`/`onboarding_incomplete` -> `active`)
--      exclusively from inside the SECURITY DEFINER `complete_onboarding()` RPC.
--   3. Creates `public.complete_onboarding(...)` (SECURITY DEFINER, safe search_path)
--      which strictly checks `auth.uid()`, blocks suspended/deactivated accounts,
--      validates Personal Identity, Background, Collaboration preferences, and
--      policy acceptances, then atomically activates the caller's own profile.
--   4. Revokes execution from PUBLIC/anon and grants EXECUTE only to authenticated
--      and service_role.
--   5. Reloads PostgREST schema cache.

-- ============================================================================
-- 1. EXPLICIT LEAST-PRIVILEGE GRANTS FOR `service_role` (Idempotent & Safe)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO service_role;
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles',
    'user_roles',
    'user_settings',
    'notification_preferences',
    'policy_acceptances',
    'institution_verifications',
    'institutions',
    'programmes',
    'skill_categories',
    'skills',
    'profile_skills',
    'suggested_skills'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', t);
    END IF;
  END LOOP;
END $$;

-- Keep `authenticated` restricted (no DELETE on profiles, no write on user_roles)
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT ON TABLE public.user_roles TO authenticated;
GRANT SELECT, INSERT ON TABLE public.policy_acceptances TO authenticated;

-- ============================================================================
-- 2. HARDENED RESTRICTED-FIELD TRIGGER
-- ============================================================================
CREATE OR REPLACE FUNCTION public.protect_profile_restricted_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_allow_activation boolean := false;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Cannot change profile user_id';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Cannot change profile email directly';
    END IF;
    IF NEW.institution_verified IS DISTINCT FROM OLD.institution_verified THEN
      RAISE EXCEPTION 'Cannot change institution_verified directly';
    END IF;

    -- Allow one-way onboarding completion ONLY when executed inside SECURITY DEFINER
    -- `complete_onboarding()` (transaction-local flag cannot be set directly via PostgREST).
    v_allow_activation := (
      current_setting('devguild.activating_onboarding', true) = 'true'
      AND OLD.account_state IN ('registered', 'onboarding_incomplete')
      AND NEW.account_state = 'active'
    );

    IF NEW.account_state IS DISTINCT FROM OLD.account_state AND NOT v_allow_activation THEN
      RAISE EXCEPTION 'Cannot change account_state directly';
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
-- 3. SECURE ONBOARDING COMPLETION RPC (SECURITY DEFINER)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.complete_onboarding(
  p_preferred_categories jsonb,
  p_availability text,
  p_collaboration_arrangement text,
  p_project_intent text,
  p_professional_interests jsonb,
  p_terms_version text,
  p_privacy_version text,
  p_guidelines_version text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '28000';
  END IF;

  SELECT *
    INTO v_profile
    FROM public.profiles
   WHERE user_id = v_uid
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found for authenticated user.' USING ERRCODE = 'P0002';
  END IF;

  -- Never allow suspended or deactivated accounts to reactivate themselves
  IF v_profile.account_state = 'suspended' THEN
    RAISE EXCEPTION 'Your account is currently suspended and cannot be activated.' USING ERRCODE = '42501';
  END IF;

  IF v_profile.account_state = 'deactivated' THEN
    RAISE EXCEPTION 'Your account has been deactivated and cannot be activated.' USING ERRCODE = '42501';
  END IF;

  -- Validate Personal Identity completion
  IF length(trim(COALESCE(v_profile.full_name, ''))) < 2
     OR length(trim(COALESCE(v_profile.display_name, ''))) < 2
     OR length(trim(COALESCE(v_profile.country, ''))) < 2
     OR length(trim(COALESCE(v_profile.city, ''))) < 2
     OR length(trim(COALESCE(v_profile.bio, ''))) < 10 THEN
    RAISE EXCEPTION 'Personal Identity must be completed before activating your account.' USING ERRCODE = '22023';
  END IF;

  -- Validate Academic & Professional Background completion
  IF length(trim(COALESCE(v_profile.experience_level, ''))) < 2
     OR length(trim(COALESCE(v_profile.specialisation, ''))) < 2 THEN
    RAISE EXCEPTION 'Academic and professional background must be completed before activating your account.' USING ERRCODE = '22023';
  END IF;

  -- Validate Collaboration preferences
  IF p_preferred_categories IS NULL
     OR jsonb_typeof(p_preferred_categories) <> 'array'
     OR jsonb_array_length(p_preferred_categories) < 1 THEN
    RAISE EXCEPTION 'Select at least one preferred project category.' USING ERRCODE = '22023';
  END IF;

  IF length(trim(COALESCE(p_availability, ''))) < 2
     OR length(trim(COALESCE(p_collaboration_arrangement, ''))) < 2 THEN
    RAISE EXCEPTION 'Availability and collaboration arrangement are required.' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_project_intent, '') NOT IN ('join', 'lead', 'both') THEN
    RAISE EXCEPTION 'Invalid project intent.' USING ERRCODE = '22023';
  END IF;

  IF p_professional_interests IS NULL
     OR jsonb_typeof(p_professional_interests) <> 'array'
     OR jsonb_array_length(p_professional_interests) < 1 THEN
    RAISE EXCEPTION 'Provide at least one professional interest.' USING ERRCODE = '22023';
  END IF;

  IF length(trim(COALESCE(p_terms_version, ''))) < 1
     OR length(trim(COALESCE(p_privacy_version, ''))) < 1
     OR length(trim(COALESCE(p_guidelines_version, ''))) < 1 THEN
    RAISE EXCEPTION 'Terms, Privacy Policy, and Community Guidelines must be accepted.' USING ERRCODE = '22023';
  END IF;

  -- Record versioned policy acceptances (append-only, idempotent)
  INSERT INTO public.policy_acceptances (user_id, policy_type, policy_version, accepted_at)
  VALUES
    (v_uid, 'terms', trim(p_terms_version), v_now),
    (v_uid, 'privacy', trim(p_privacy_version), v_now),
    (v_uid, 'guidelines', trim(p_guidelines_version), v_now)
  ON CONFLICT (user_id, policy_type, policy_version) DO NOTHING;

  -- Enable transaction-local flag for the hardened trigger, update ONLY permitted fields, then reset
  PERFORM set_config('devguild.activating_onboarding', 'true', true);

  UPDATE public.profiles
     SET preferred_categories = p_preferred_categories,
         availability = trim(p_availability),
         collaboration_arrangement = trim(p_collaboration_arrangement),
         project_intent = p_project_intent,
         professional_interests = p_professional_interests,
         terms_accepted_at = COALESCE(terms_accepted_at, v_now),
         privacy_accepted_at = COALESCE(privacy_accepted_at, v_now),
         guidelines_accepted_at = COALESCE(guidelines_accepted_at, v_now),
         account_state = 'active',
         onboarding_step = 5,
         updated_at = v_now
   WHERE user_id = v_uid;

  PERFORM set_config('devguild.activating_onboarding', 'false', true);

  RETURN jsonb_build_object(
    'user_id', v_uid,
    'account_state', 'active',
    'onboarding_step', 5,
    'activated_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_onboarding(jsonb, text, text, text, jsonb, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_onboarding(jsonb, text, text, text, jsonb, text, text, text) TO authenticated, service_role;

-- Refresh PostgREST schema cache so the new RPC and grants take effect immediately
NOTIFY pgrst, 'reload schema';
