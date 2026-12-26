-- ============================================================================
-- DEVBUILD Consolidation Script 5/8: SUPABASE_RLS_POLICIES.sql
-- Purpose: Enable Row Level Security (RLS) and install least-privilege policies
--          plus `service_role` grants across all 43 newly created tables.
--          Leaves existing live policies on the 12 original tables untouched.
-- Safe to run: YES (idempotent: DROP POLICY IF EXISTS + CREATE POLICY).
-- Prerequisite: Run Scripts 1/8, 2/8, 3/8, and 4/8 first.
-- Security:
--   - Zero `USING (true)` write policies.
--   - `super_admin_mfa` & `super_admin_mfa_recovery_codes`: strictly service_role.
--   - `github_connections`: encrypted token columns revoked from anon/authenticated.
--   - `audit_logs`: append-only; no UPDATE/DELETE for anon or authenticated.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 0. Enable RLS and grant service_role access on all 43 new tables
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
  new_tables text[] := ARRAY[
    'projects', 'project_skills', 'project_members', 'project_applications',
    'milestones', 'tasks', 'task_comments', 'project_updates',
    'project_attachments', 'project_bookmarks',
    'connections', 'blocked_users', 'conversations', 'conversation_members',
    'messages', 'message_attachments', 'message_read_receipts', 'conversation_mutes',
    'discussion_categories', 'discussions', 'discussion_comments',
    'discussion_reactions', 'discussion_bookmarks', 'code_reviews', 'code_review_comments',
    'showcase_entries', 'showcase_contributors',
    'notifications', 'reports', 'moderation_actions', 'audit_logs',
    'platform_settings', 'feature_flags',
    'github_connections', 'project_repositories', 'github_activity', 'github_collaborator_invites',
    'knowledge_articles', 'knowledge_article_versions', 'assistant_query_logs',
    'super_admin_mfa', 'super_admin_mfa_recovery_codes',
    'media_assets', 'uploaded_assets'
  ];
BEGIN
  FOREACH t IN ARRAY new_tables LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', t);
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- A. PROJECTS & WORKSPACES
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.projects, public.project_skills, public.project_members,
  public.project_applications, public.milestones, public.tasks,
  public.task_comments, public.project_updates, public.project_attachments,
  public.project_bookmarks
TO authenticated;

GRANT SELECT ON TABLE public.projects TO anon;

-- projects
DROP POLICY IF EXISTS "Public read public summary projects" ON public.projects;
CREATE POLICY "Public read public summary projects"
  ON public.projects FOR SELECT TO anon
  USING (visibility = 'public_summary' AND is_hidden = false);

DROP POLICY IF EXISTS "Active members read projects" ON public.projects;
CREATE POLICY "Active members read projects"
  ON public.projects FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR public.is_project_member(id)
    OR (public.is_active_member() AND is_hidden = false)
    OR public.is_staff()
  );

DROP POLICY IF EXISTS "Active members create projects" ON public.projects;
CREATE POLICY "Active members create projects"
  ON public.projects FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND owner_id = auth.uid());

DROP POLICY IF EXISTS "Owners or admins update projects" ON public.projects;
CREATE POLICY "Owners or admins update projects"
  ON public.projects FOR UPDATE TO authenticated
  USING (owner_id = auth.uid() OR public.is_project_admin(id) OR public.is_admin())
  WITH CHECK (owner_id = auth.uid() OR public.is_project_admin(id) OR public.is_admin());

DROP POLICY IF EXISTS "Owners or admins delete projects" ON public.projects;
CREATE POLICY "Owners or admins delete projects"
  ON public.projects FOR DELETE TO authenticated
  USING (owner_id = auth.uid() OR public.is_admin());

-- project_skills
DROP POLICY IF EXISTS "Read project skills" ON public.project_skills;
CREATE POLICY "Read project skills"
  ON public.project_skills FOR SELECT TO authenticated
  USING (
    public.is_active_member()
    OR public.is_staff()
    OR EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS "Manage project skills" ON public.project_skills;
CREATE POLICY "Manage project skills"
  ON public.project_skills FOR ALL TO authenticated
  USING (public.is_project_admin(project_id) OR public.is_admin())
  WITH CHECK (public.is_project_admin(project_id) OR public.is_admin());

-- project_members
DROP POLICY IF EXISTS "Read project membership" ON public.project_members;
CREATE POLICY "Read project membership"
  ON public.project_members FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_project_member(project_id)
    OR public.is_project_admin(project_id)
    OR public.is_staff()
  );

DROP POLICY IF EXISTS "Manage project membership" ON public.project_members;
CREATE POLICY "Manage project membership"
  ON public.project_members FOR ALL TO authenticated
  USING (public.is_project_admin(project_id) OR public.is_admin())
  WITH CHECK (public.is_project_admin(project_id) OR public.is_admin());

-- project_applications
DROP POLICY IF EXISTS "Read own or project applications" ON public.project_applications;
CREATE POLICY "Read own or project applications"
  ON public.project_applications FOR SELECT TO authenticated
  USING (
    applicant_id = auth.uid()
    OR public.is_project_admin(project_id)
    OR public.is_staff()
  );

DROP POLICY IF EXISTS "Active members apply to projects" ON public.project_applications;
CREATE POLICY "Active members apply to projects"
  ON public.project_applications FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND applicant_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "Applicants withdraw or admins review applications" ON public.project_applications;
CREATE POLICY "Applicants withdraw or admins review applications"
  ON public.project_applications FOR UPDATE TO authenticated
  USING (applicant_id = auth.uid() OR public.is_project_admin(project_id) OR public.is_admin())
  WITH CHECK (
    (applicant_id = auth.uid() AND status = 'withdrawn')
    OR public.is_project_admin(project_id)
    OR public.is_admin()
  );

-- milestones
DROP POLICY IF EXISTS "Project members read milestones" ON public.milestones;
CREATE POLICY "Project members read milestones"
  ON public.milestones FOR SELECT TO authenticated
  USING (public.is_project_member(project_id) OR public.is_project_admin(project_id) OR public.is_staff());

DROP POLICY IF EXISTS "Project members write milestones" ON public.milestones;
CREATE POLICY "Project members write milestones"
  ON public.milestones FOR INSERT TO authenticated
  WITH CHECK ((public.is_project_member(project_id) OR public.is_project_admin(project_id) OR public.is_admin()) AND created_by = auth.uid());

DROP POLICY IF EXISTS "Project members update milestones" ON public.milestones;
CREATE POLICY "Project members update milestones"
  ON public.milestones FOR UPDATE TO authenticated
  USING (public.is_project_member(project_id) OR public.is_project_admin(project_id) OR public.is_admin())
  WITH CHECK (public.is_project_member(project_id) OR public.is_project_admin(project_id) OR public.is_admin());

DROP POLICY IF EXISTS "Project admins delete milestones" ON public.milestones;
CREATE POLICY "Project admins delete milestones"
  ON public.milestones FOR DELETE TO authenticated
  USING (public.is_project_admin(project_id) OR public.is_admin());

-- tasks
DROP POLICY IF EXISTS "Project members read tasks" ON public.tasks;
CREATE POLICY "Project members read tasks"
  ON public.tasks FOR SELECT TO authenticated
  USING (public.is_project_member(project_id) OR public.is_project_admin(project_id) OR public.is_staff());

DROP POLICY IF EXISTS "Project members create tasks" ON public.tasks;
CREATE POLICY "Project members create tasks"
  ON public.tasks FOR INSERT TO authenticated
  WITH CHECK ((public.is_project_member(project_id) OR public.is_project_admin(project_id) OR public.is_admin()) AND created_by = auth.uid());

DROP POLICY IF EXISTS "Project members update tasks" ON public.tasks;
CREATE POLICY "Project members update tasks"
  ON public.tasks FOR UPDATE TO authenticated
  USING (public.is_project_member(project_id) OR public.is_project_admin(project_id) OR public.is_admin())
  WITH CHECK (public.is_project_member(project_id) OR public.is_project_admin(project_id) OR public.is_admin());

DROP POLICY IF EXISTS "Project admins delete tasks" ON public.tasks;
CREATE POLICY "Project admins delete tasks"
  ON public.tasks FOR DELETE TO authenticated
  USING (public.is_project_admin(project_id) OR public.is_admin());

-- task_comments
DROP POLICY IF EXISTS "Project members read task comments" ON public.task_comments;
CREATE POLICY "Project members read task comments"
  ON public.task_comments FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id AND (public.is_project_member(t.project_id) OR public.is_project_admin(t.project_id))
    )
    OR public.is_staff()
  );

DROP POLICY IF EXISTS "Project members create task comments" ON public.task_comments;
CREATE POLICY "Project members create task comments"
  ON public.task_comments FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id AND (public.is_project_member(t.project_id) OR public.is_project_admin(t.project_id))
    )
  );

DROP POLICY IF EXISTS "Authors or admins delete task comments" ON public.task_comments;
CREATE POLICY "Authors or admins delete task comments"
  ON public.task_comments FOR DELETE TO authenticated
  USING (author_id = auth.uid() OR public.is_admin());

-- project_updates
DROP POLICY IF EXISTS "Project members read updates" ON public.project_updates;
CREATE POLICY "Project members read updates"
  ON public.project_updates FOR SELECT TO authenticated
  USING (public.is_project_member(project_id) OR public.is_project_admin(project_id) OR public.is_staff());

DROP POLICY IF EXISTS "Project members post updates" ON public.project_updates;
CREATE POLICY "Project members post updates"
  ON public.project_updates FOR INSERT TO authenticated
  WITH CHECK ((public.is_project_member(project_id) OR public.is_project_admin(project_id)) AND author_id = auth.uid());

DROP POLICY IF EXISTS "Authors or admins delete updates" ON public.project_updates;
CREATE POLICY "Authors or admins delete updates"
  ON public.project_updates FOR DELETE TO authenticated
  USING (author_id = auth.uid() OR public.is_project_admin(project_id) OR public.is_admin());

-- project_attachments
DROP POLICY IF EXISTS "Project members read attachments" ON public.project_attachments;
CREATE POLICY "Project members read attachments"
  ON public.project_attachments FOR SELECT TO authenticated
  USING (public.is_project_member(project_id) OR public.is_project_admin(project_id) OR public.is_staff());

DROP POLICY IF EXISTS "Project members upload attachments" ON public.project_attachments;
CREATE POLICY "Project members upload attachments"
  ON public.project_attachments FOR INSERT TO authenticated
  WITH CHECK ((public.is_project_member(project_id) OR public.is_project_admin(project_id)) AND uploaded_by = auth.uid());

DROP POLICY IF EXISTS "Uploaders or project admins delete attachments" ON public.project_attachments;
CREATE POLICY "Uploaders or project admins delete attachments"
  ON public.project_attachments FOR DELETE TO authenticated
  USING (uploaded_by = auth.uid() OR public.is_project_admin(project_id) OR public.is_admin());

-- project_bookmarks
DROP POLICY IF EXISTS "Users manage own project bookmarks" ON public.project_bookmarks;
CREATE POLICY "Users manage own project bookmarks"
  ON public.project_bookmarks FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- B. CONNECTIONS & MESSAGING
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.connections, public.blocked_users, public.conversations,
  public.conversation_members, public.messages, public.message_attachments,
  public.message_read_receipts, public.conversation_mutes
TO authenticated;

-- connections
DROP POLICY IF EXISTS "Participants read connections" ON public.connections;
CREATE POLICY "Participants read connections"
  ON public.connections FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR recipient_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Active members request connections" ON public.connections;
CREATE POLICY "Active members request connections"
  ON public.connections FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND requester_id = auth.uid() AND requester_id <> recipient_id AND status = 'pending');

DROP POLICY IF EXISTS "Recipients update connections" ON public.connections;
CREATE POLICY "Recipients update connections"
  ON public.connections FOR UPDATE TO authenticated
  USING (recipient_id = auth.uid() OR requester_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid() OR (requester_id = auth.uid() AND status = 'declined'));

DROP POLICY IF EXISTS "Participants delete connections" ON public.connections;
CREATE POLICY "Participants delete connections"
  ON public.connections FOR DELETE TO authenticated
  USING (requester_id = auth.uid() OR recipient_id = auth.uid());

-- blocked_users
DROP POLICY IF EXISTS "Users manage own blocks" ON public.blocked_users;
CREATE POLICY "Users manage own blocks"
  ON public.blocked_users FOR ALL TO authenticated
  USING (blocker_id = auth.uid())
  WITH CHECK (blocker_id = auth.uid() AND blocker_id <> blocked_id);

-- conversations
DROP POLICY IF EXISTS "Participants read conversations" ON public.conversations;
CREATE POLICY "Participants read conversations"
  ON public.conversations FOR SELECT TO authenticated
  USING (public.is_conversation_member(id) OR created_by = auth.uid());

DROP POLICY IF EXISTS "Active members create conversations" ON public.conversations;
CREATE POLICY "Active members create conversations"
  ON public.conversations FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND created_by = auth.uid());

DROP POLICY IF EXISTS "Conversation creators update conversations" ON public.conversations;
CREATE POLICY "Conversation creators update conversations"
  ON public.conversations FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversation_members cm
      WHERE cm.conversation_id = id AND cm.user_id = auth.uid() AND cm.is_admin = true
    )
    OR created_by = auth.uid()
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.conversation_members cm
      WHERE cm.conversation_id = id AND cm.user_id = auth.uid() AND cm.is_admin = true
    )
    OR created_by = auth.uid()
  );

-- conversation_members
DROP POLICY IF EXISTS "Participants read conversation members" ON public.conversation_members;
CREATE POLICY "Participants read conversation members"
  ON public.conversation_members FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id) OR user_id = auth.uid());

DROP POLICY IF EXISTS "Users update own conversation state" ON public.conversation_members;
CREATE POLICY "Users update own conversation state"
  ON public.conversation_members FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- messages (strictly participant-only; staff CANNOT read private message bodies via RLS)
DROP POLICY IF EXISTS "Participants read messages" ON public.messages;
CREATE POLICY "Participants read messages"
  ON public.messages FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id));

DROP POLICY IF EXISTS "Participants send messages" ON public.messages;
CREATE POLICY "Participants send messages"
  ON public.messages FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND public.is_conversation_member(conversation_id) AND sender_id = auth.uid());

DROP POLICY IF EXISTS "Senders soft-delete own messages" ON public.messages;
CREATE POLICY "Senders soft-delete own messages"
  ON public.messages FOR UPDATE TO authenticated
  USING (sender_id = auth.uid() AND public.is_conversation_member(conversation_id))
  WITH CHECK (sender_id = auth.uid());

-- message_attachments
DROP POLICY IF EXISTS "Participants read message attachments" ON public.message_attachments;
CREATE POLICY "Participants read message attachments"
  ON public.message_attachments FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND public.is_conversation_member(m.conversation_id)
    )
  );

DROP POLICY IF EXISTS "Senders attach files to own messages" ON public.message_attachments;
CREATE POLICY "Senders attach files to own messages"
  ON public.message_attachments FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND m.sender_id = auth.uid() AND public.is_conversation_member(m.conversation_id)
    )
  );

-- message_read_receipts
DROP POLICY IF EXISTS "Participants read message receipts" ON public.message_read_receipts;
CREATE POLICY "Participants read message receipts"
  ON public.message_read_receipts FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND public.is_conversation_member(m.conversation_id)
    )
  );

DROP POLICY IF EXISTS "Users upsert own read receipts" ON public.message_read_receipts;
CREATE POLICY "Users upsert own read receipts"
  ON public.message_read_receipts FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND public.is_conversation_member(m.conversation_id)
    )
  );

-- conversation_mutes
DROP POLICY IF EXISTS "Users manage own conversation mutes" ON public.conversation_mutes;
CREATE POLICY "Users manage own conversation mutes"
  ON public.conversation_mutes FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- C. COMMUNITY DISCUSSIONS & CODE REVIEWS
-- ----------------------------------------------------------------------------
GRANT SELECT ON TABLE public.discussion_categories TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.discussion_categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.discussions, public.discussion_comments, public.discussion_reactions,
  public.discussion_bookmarks, public.code_reviews, public.code_review_comments
TO authenticated;

-- discussion_categories
DROP POLICY IF EXISTS "Read discussion categories" ON public.discussion_categories;
CREATE POLICY "Read discussion categories"
  ON public.discussion_categories FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins manage discussion categories" ON public.discussion_categories;
CREATE POLICY "Admins manage discussion categories"
  ON public.discussion_categories FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- discussions
DROP POLICY IF EXISTS "Active members read discussions" ON public.discussions;
CREATE POLICY "Active members read discussions"
  ON public.discussions FOR SELECT TO authenticated
  USING ((public.is_active_member() AND is_hidden = false AND is_deleted = false) OR author_id = auth.uid() OR public.is_staff());

DROP POLICY IF EXISTS "Active members create discussions" ON public.discussions;
CREATE POLICY "Active members create discussions"
  ON public.discussions FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND author_id = auth.uid());

DROP POLICY IF EXISTS "Authors or staff update discussions" ON public.discussions;
CREATE POLICY "Authors or staff update discussions"
  ON public.discussions FOR UPDATE TO authenticated
  USING (author_id = auth.uid() OR public.is_staff())
  WITH CHECK (author_id = auth.uid() OR public.is_staff());

-- discussion_comments
DROP POLICY IF EXISTS "Active members read discussion comments" ON public.discussion_comments;
CREATE POLICY "Active members read discussion comments"
  ON public.discussion_comments FOR SELECT TO authenticated
  USING ((public.is_active_member() AND is_hidden = false AND is_deleted = false) OR author_id = auth.uid() OR public.is_staff());

DROP POLICY IF EXISTS "Active members create discussion comments" ON public.discussion_comments;
CREATE POLICY "Active members create discussion comments"
  ON public.discussion_comments FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND author_id = auth.uid());

DROP POLICY IF EXISTS "Authors or staff update discussion comments" ON public.discussion_comments;
CREATE POLICY "Authors or staff update discussion comments"
  ON public.discussion_comments FOR UPDATE TO authenticated
  USING (author_id = auth.uid() OR public.is_staff())
  WITH CHECK (author_id = auth.uid() OR public.is_staff());

-- discussion_reactions & discussion_bookmarks
DROP POLICY IF EXISTS "Users manage own discussion reactions" ON public.discussion_reactions;
CREATE POLICY "Users manage own discussion reactions"
  ON public.discussion_reactions FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (public.is_active_member() AND user_id = auth.uid());

DROP POLICY IF EXISTS "Users manage own discussion bookmarks" ON public.discussion_bookmarks;
CREATE POLICY "Users manage own discussion bookmarks"
  ON public.discussion_bookmarks FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (public.is_active_member() AND user_id = auth.uid());

-- code_reviews & code_review_comments
DROP POLICY IF EXISTS "Active members read code reviews" ON public.code_reviews;
CREATE POLICY "Active members read code reviews"
  ON public.code_reviews FOR SELECT TO authenticated
  USING (public.is_active_member() OR author_id = auth.uid() OR public.is_staff());

DROP POLICY IF EXISTS "Active members create code reviews" ON public.code_reviews;
CREATE POLICY "Active members create code reviews"
  ON public.code_reviews FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND author_id = auth.uid());

DROP POLICY IF EXISTS "Authors or staff update code reviews" ON public.code_reviews;
CREATE POLICY "Authors or staff update code reviews"
  ON public.code_reviews FOR UPDATE TO authenticated
  USING (author_id = auth.uid() OR public.is_staff())
  WITH CHECK (author_id = auth.uid() OR public.is_staff());

DROP POLICY IF EXISTS "Active members read code review comments" ON public.code_review_comments;
CREATE POLICY "Active members read code review comments"
  ON public.code_review_comments FOR SELECT TO authenticated
  USING (public.is_active_member() OR public.is_staff());

DROP POLICY IF EXISTS "Active members create code review comments" ON public.code_review_comments;
CREATE POLICY "Active members create code review comments"
  ON public.code_review_comments FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND author_id = auth.uid());

-- ----------------------------------------------------------------------------
-- D. SHOWCASE
-- ----------------------------------------------------------------------------
GRANT SELECT ON TABLE public.showcase_entries, public.showcase_contributors TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.showcase_entries, public.showcase_contributors TO authenticated;

DROP POLICY IF EXISTS "Public read approved showcase" ON public.showcase_entries;
CREATE POLICY "Public read approved showcase"
  ON public.showcase_entries FOR SELECT TO anon, authenticated
  USING (status = 'approved' OR submitted_by = auth.uid() OR public.is_staff());

DROP POLICY IF EXISTS "Active members submit showcase" ON public.showcase_entries;
CREATE POLICY "Active members submit showcase"
  ON public.showcase_entries FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND submitted_by = auth.uid() AND status = 'pending' AND is_featured = false);

DROP POLICY IF EXISTS "Staff review showcase" ON public.showcase_entries;
CREATE POLICY "Staff review showcase"
  ON public.showcase_entries FOR UPDATE TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

DROP POLICY IF EXISTS "Admins delete showcase" ON public.showcase_entries;
CREATE POLICY "Admins delete showcase"
  ON public.showcase_entries FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Read approved showcase contributors" ON public.showcase_contributors;
CREATE POLICY "Read approved showcase contributors"
  ON public.showcase_contributors FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.showcase_entries s
      WHERE s.id = showcase_id AND (s.status = 'approved' OR s.submitted_by = auth.uid() OR public.is_staff())
    )
    AND (approved_public = true OR public.is_staff())
  );

DROP POLICY IF EXISTS "Submitters or staff manage showcase contributors" ON public.showcase_contributors;
CREATE POLICY "Submitters or staff manage showcase contributors"
  ON public.showcase_contributors FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.showcase_entries s
      WHERE s.id = showcase_id AND (s.submitted_by = auth.uid() OR public.is_staff())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.showcase_entries s
      WHERE s.id = showcase_id AND (s.submitted_by = auth.uid() OR public.is_staff())
    )
  );

-- ----------------------------------------------------------------------------
-- E. NOTIFICATIONS, MODERATION, AUDIT & PLATFORM CONFIG
-- ----------------------------------------------------------------------------
GRANT SELECT, UPDATE, DELETE ON TABLE public.notifications TO authenticated;
GRANT SELECT, INSERT ON TABLE public.reports TO authenticated;
GRANT UPDATE ON TABLE public.reports TO authenticated;
GRANT SELECT ON TABLE public.moderation_actions, public.audit_logs TO authenticated;
GRANT SELECT ON TABLE public.feature_flags TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.feature_flags TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.platform_settings TO authenticated;

-- notifications
DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
CREATE POLICY "Users read own notifications"
  ON public.notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Users update own notifications"
  ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users delete own notifications" ON public.notifications;
CREATE POLICY "Users delete own notifications"
  ON public.notifications FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- reports
DROP POLICY IF EXISTS "Reporters or staff read reports" ON public.reports;
CREATE POLICY "Reporters or staff read reports"
  ON public.reports FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR public.is_staff());

DROP POLICY IF EXISTS "Active members create reports" ON public.reports;
CREATE POLICY "Active members create reports"
  ON public.reports FOR INSERT TO authenticated
  WITH CHECK (public.is_active_member() AND reporter_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "Staff update reports" ON public.reports;
CREATE POLICY "Staff update reports"
  ON public.reports FOR UPDATE TO authenticated
  USING (public.is_staff())
  WITH CHECK (public.is_staff());

-- moderation_actions (read by staff; writes strictly via service_role)
DROP POLICY IF EXISTS "Staff read moderation actions" ON public.moderation_actions;
CREATE POLICY "Staff read moderation actions"
  ON public.moderation_actions FOR SELECT TO authenticated
  USING (public.is_staff());

-- audit_logs (APPEND-ONLY: admin read only; NO anon/authenticated INSERT/UPDATE/DELETE)
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.audit_logs FROM anon, authenticated;
DROP POLICY IF EXISTS "Admins read audit logs" ON public.audit_logs;
CREATE POLICY "Admins read audit logs"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (public.is_admin());

-- platform_settings
DROP POLICY IF EXISTS "Members read platform settings" ON public.platform_settings;
CREATE POLICY "Members read platform settings"
  ON public.platform_settings FOR SELECT TO authenticated
  USING (public.is_active_member() OR public.is_admin());

DROP POLICY IF EXISTS "Super admins manage platform settings" ON public.platform_settings;
CREATE POLICY "Super admins manage platform settings"
  ON public.platform_settings FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- feature_flags
DROP POLICY IF EXISTS "Read feature flags" ON public.feature_flags;
CREATE POLICY "Read feature flags"
  ON public.feature_flags FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins manage feature flags" ON public.feature_flags;
CREATE POLICY "Admins manage feature flags"
  ON public.feature_flags FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- F. GITHUB INTEGRATION (Strict column-level protection for encrypted tokens)
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.github_connections FROM anon, authenticated;
GRANT SELECT (
  user_id, github_user_id, github_username, avatar_url, profile_url,
  scopes, connected_at, updated_at
) ON TABLE public.github_connections TO authenticated;

DROP POLICY IF EXISTS "Users read own github connection metadata" ON public.github_connections;
CREATE POLICY "Users read own github connection metadata"
  ON public.github_connections FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

GRANT SELECT ON TABLE public.project_repositories, public.github_activity, public.github_collaborator_invites TO authenticated;

DROP POLICY IF EXISTS "Read accessible project repositories" ON public.project_repositories;
CREATE POLICY "Read accessible project repositories"
  ON public.project_repositories FOR SELECT TO authenticated
  USING (public.is_project_member(project_id) OR public.is_project_admin(project_id) OR public.is_staff());

DROP POLICY IF EXISTS "Read accessible github activity" ON public.github_activity;
CREATE POLICY "Read accessible github activity"
  ON public.github_activity FOR SELECT TO authenticated
  USING (public.is_project_member(project_id) OR public.is_project_admin(project_id) OR public.is_staff());

DROP POLICY IF EXISTS "Read accessible github collaborator invites" ON public.github_collaborator_invites;
CREATE POLICY "Read accessible github collaborator invites"
  ON public.github_collaborator_invites FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_project_admin(project_id) OR public.is_admin());

-- ----------------------------------------------------------------------------
-- G. VERIFIED AI ASSISTANT KNOWLEDGE BASE
-- ----------------------------------------------------------------------------
GRANT SELECT ON TABLE public.knowledge_articles TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.knowledge_articles TO authenticated;
GRANT SELECT ON TABLE public.knowledge_article_versions, public.assistant_query_logs TO authenticated;

DROP POLICY IF EXISTS "Read published knowledge articles" ON public.knowledge_articles;
CREATE POLICY "Read published knowledge articles"
  ON public.knowledge_articles FOR SELECT TO anon, authenticated
  USING (status = 'published' OR public.is_staff());

DROP POLICY IF EXISTS "Admins manage knowledge articles" ON public.knowledge_articles;
CREATE POLICY "Admins manage knowledge articles"
  ON public.knowledge_articles FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Staff read knowledge article versions" ON public.knowledge_article_versions;
CREATE POLICY "Staff read knowledge article versions"
  ON public.knowledge_article_versions FOR SELECT TO authenticated
  USING (public.is_staff());

DROP POLICY IF EXISTS "Admins read assistant query logs" ON public.assistant_query_logs;
CREATE POLICY "Admins read assistant query logs"
  ON public.assistant_query_logs FOR SELECT TO authenticated
  USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- H. SUPER ADMIN MFA METADATA (STRICTLY service_role — ZERO client policies)
-- ----------------------------------------------------------------------------
REVOKE ALL ON TABLE public.super_admin_mfa FROM anon, authenticated;
REVOKE ALL ON TABLE public.super_admin_mfa_recovery_codes FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- I. MEDIA ASSET METADATA
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT, DELETE ON TABLE public.media_assets TO authenticated;

DROP POLICY IF EXISTS "Owners or admins read media assets" ON public.media_assets;
CREATE POLICY "Owners or admins read media assets"
  ON public.media_assets FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Users register own media assets" ON public.media_assets;
CREATE POLICY "Users register own media assets"
  ON public.media_assets FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "Owners or admins delete media assets" ON public.media_assets;
CREATE POLICY "Owners or admins delete media assets"
  ON public.media_assets FOR DELETE TO authenticated
  USING (owner_id = auth.uid() OR public.is_admin());

-- uploaded_assets (server-authorized via service_role only)
REVOKE ALL ON TABLE public.uploaded_assets FROM anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
