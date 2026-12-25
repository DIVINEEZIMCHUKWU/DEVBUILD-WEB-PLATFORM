-- ============================================================================
-- DEVBUILD Consolidation Script 6/8: SUPABASE_STORAGE_CONFIGURATION.sql
-- Purpose: Idempotently create and secure Supabase Storage buckets to replace
--          base64 blobs (`uploaded_assets`) with proper Storage objects.
-- Safe to run: YES (ON CONFLICT DO UPDATE + DROP POLICY IF EXISTS).
-- Prerequisite: Run Scripts 1/8 through 5/8 first (needs project/conversation helpers).
--
-- Buckets:
--   1. avatars             (private, 2 MiB)  — path: <user_id>/<file>
--   2. project-covers      (private, 4 MiB)  — path: <project_id>/<file>
--   3. showcase-images     (public,  4 MiB)  — path: <owner_user_id>/<file>
--   4. message-attachments (private, 5 MiB)  — path: <conversation_id>/<file>
-- ============================================================================

BEGIN;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'avatars',
    'avatars',
    false,
    2097152,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'project-covers',
    'project-covers',
    false,
    4194304,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'showcase-images',
    'showcase-images',
    true,
    4194304,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'message-attachments',
    'message-attachments',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain']
  )
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ----------------------------------------------------------------------------
-- 1. avatars (matches supabase/manual/007_private_avatar_storage.sql)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated users upload own avatar" ON storage.objects;
CREATE POLICY "Authenticated users upload own avatar"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Users update own avatar" ON storage.objects;
CREATE POLICY "Users update own avatar"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Users delete own avatar" ON storage.objects;
CREATE POLICY "Users delete own avatar"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Active members view avatars" ON storage.objects;
CREATE POLICY "Active members view avatars"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_active_member()
      OR public.is_staff()
    )
  );

-- ----------------------------------------------------------------------------
-- 2. project-covers (path: <project_id>/<filename>)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Project members view project covers" ON storage.objects;
CREATE POLICY "Project members view project covers"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'project-covers'
    AND (
      public.is_staff()
      OR (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        AND (
          public.is_project_member(((storage.foldername(name))[1])::uuid)
          OR public.is_project_admin(((storage.foldername(name))[1])::uuid)
        )
      )
    )
  );

DROP POLICY IF EXISTS "Project admins upload project covers" ON storage.objects;
CREATE POLICY "Project admins upload project covers"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'project-covers'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND (
      public.is_project_admin(((storage.foldername(name))[1])::uuid)
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS "Project admins update project covers" ON storage.objects;
CREATE POLICY "Project admins update project covers"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'project-covers'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND (
      public.is_project_admin(((storage.foldername(name))[1])::uuid)
      OR public.is_admin()
    )
  )
  WITH CHECK (
    bucket_id = 'project-covers'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND (
      public.is_project_admin(((storage.foldername(name))[1])::uuid)
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS "Project admins delete project covers" ON storage.objects;
CREATE POLICY "Project admins delete project covers"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'project-covers'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND (
      public.is_project_admin(((storage.foldername(name))[1])::uuid)
      OR public.is_admin()
    )
  );

-- ----------------------------------------------------------------------------
-- 3. showcase-images (public read; path: <owner_user_id>/<filename>)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public view showcase images" ON storage.objects;
CREATE POLICY "Public view showcase images"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'showcase-images');

DROP POLICY IF EXISTS "Active members upload own showcase images" ON storage.objects;
CREATE POLICY "Active members upload own showcase images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'showcase-images'
    AND public.is_active_member()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Owners or admins update showcase images" ON storage.objects;
CREATE POLICY "Owners or admins update showcase images"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'showcase-images'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
  )
  WITH CHECK (
    bucket_id = 'showcase-images'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
  );

DROP POLICY IF EXISTS "Owners or admins delete showcase images" ON storage.objects;
CREATE POLICY "Owners or admins delete showcase images"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'showcase-images'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin())
  );

-- ----------------------------------------------------------------------------
-- 4. message-attachments (private; path: <conversation_id>/<filename>)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Conversation members read message attachments" ON storage.objects;
CREATE POLICY "Conversation members read message attachments"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'message-attachments'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND public.is_conversation_member(((storage.foldername(name))[1])::uuid)
  );

DROP POLICY IF EXISTS "Conversation members upload message attachments" ON storage.objects;
CREATE POLICY "Conversation members upload message attachments"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'message-attachments'
    AND public.is_active_member()
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    AND public.is_conversation_member(((storage.foldername(name))[1])::uuid)
  );

DROP POLICY IF EXISTS "Uploaders or admins delete message attachments" ON storage.objects;
CREATE POLICY "Uploaders or admins delete message attachments"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'message-attachments'
    AND (owner = auth.uid() OR public.is_admin())
  );

COMMIT;
