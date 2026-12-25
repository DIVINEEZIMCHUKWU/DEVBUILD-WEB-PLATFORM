-- ============================================================================
-- DEVBUILD Consolidation Script 7/8: SUPABASE_SUPER_ADMIN_SETUP.sql
-- Purpose: Safely promote the existing Supabase Auth identity for
--          `azudiarutony@gmail.com` to `super_admin` in `public.user_roles`.
-- Security Rules:
--   - NEVER inserts passwords, hashes, or secrets into SQL.
--   - NEVER creates a duplicate `auth.users` identity.
--   - Password/sign-in MUST be configured via Supabase Auth (Google OAuth or
--     official password reset email).
--   - Writes an append-only audit log entry (`SUPER_ADMIN_ROLE_PROMOTED`).
-- Safe to run: YES (idempotent upsert). Prerequisite: Scripts 1/8–5/8 run first.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_email       constant text := 'azudiarutony@gmail.com';
  v_user_id     uuid;
  v_prev_role   text;
  v_username    text;
BEGIN
  -- 1. Look up existing Auth user by email (abort cleanly if missing)
  SELECT id
    INTO v_user_id
    FROM auth.users
   WHERE LOWER(email) = LOWER(v_email)
   LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION
      'Supabase Auth user "%" not found in auth.users. Sign in once with Google OAuth or invite this user via Supabase Auth Dashboard before re-running.',
      v_email;
  END IF;

  -- 2. Capture previous role (if any) for the audit trail
  SELECT role::text
    INTO v_prev_role
    FROM public.user_roles
   WHERE user_id = v_user_id;

  -- 3. Ensure `public.profiles` row exists (using live PK column `user_id`)
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = v_user_id) THEN
    v_username := 'devbuild_owner_' || LEFT(REPLACE(v_user_id::text, '-', ''), 8);
    INSERT INTO public.profiles (
      user_id,
      username,
      email,
      full_name,
      display_name,
      account_state,
      onboarding_step,
      updated_at
    ) VALUES (
      v_user_id,
      v_username,
      LOWER(v_email),
      'DEVBUILD Super Admin',
      'DEVBUILD Super Admin',
      'active'::public.account_state,
      5,
      now()
    );
  ELSE
    UPDATE public.profiles
       SET account_state   = 'active'::public.account_state,
           onboarding_step = GREATEST(onboarding_step, 5),
           updated_at      = now()
     WHERE user_id = v_user_id;
  END IF;

  -- 4. Ensure default settings & notification preference rows exist
  INSERT INTO public.user_settings (user_id)
  VALUES (v_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.notification_preferences (user_id)
  VALUES (v_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  -- 5. Promote canonical identity to `super_admin`
  INSERT INTO public.user_roles (user_id, role, assigned_by, updated_at)
  VALUES (v_user_id, 'super_admin'::public.platform_role, v_user_id, now())
  ON CONFLICT (user_id) DO UPDATE
  SET role       = 'super_admin'::public.platform_role,
      updated_at = now();

  -- 6. Record persistent append-only audit entry (if audit_logs exists)
  IF to_regclass('public.audit_logs') IS NOT NULL THEN
    INSERT INTO public.audit_logs (
      actor_id,
      action,
      target_type,
      target_id,
      metadata
    ) VALUES (
      v_user_id,
      'SUPER_ADMIN_ROLE_PROMOTED',
      'user',
      v_user_id::text,
      jsonb_build_object(
        'email', LOWER(v_email),
        'previous_role', COALESCE(v_prev_role, 'none'),
        'new_role', 'super_admin',
        'source', 'SUPABASE_SUPER_ADMIN_SETUP.sql'
      )
    );
  END IF;
END $$;

COMMIT;

-- Read-only verification (no secrets exposed)
SELECT
  u.id AS auth_user_id,
  u.email,
  p.username,
  p.account_state,
  p.onboarding_step,
  r.role,
  r.updated_at AS role_updated_at
FROM auth.users u
LEFT JOIN public.profiles p ON p.user_id = u.id
LEFT JOIN public.user_roles r ON r.user_id = u.id
WHERE LOWER(u.email) = 'azudiarutony@gmail.com';
