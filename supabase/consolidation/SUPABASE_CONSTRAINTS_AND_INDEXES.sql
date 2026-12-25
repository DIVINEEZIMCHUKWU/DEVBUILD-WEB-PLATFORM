-- ============================================================================
-- DEVBUILD Consolidation Script 3/8: SUPABASE_CONSTRAINTS_AND_INDEXES.sql
-- Purpose: Add performance indexes, uniqueness guards, and sanity checks
--          across all DEVBUILD tables.
-- Safe to run: YES (IF NOT EXISTS). Reversible: YES (DROP INDEX).
-- Prerequisite: Run Scripts 1/8 and 2/8 first.
-- ============================================================================

BEGIN;

-- Projects & Workspaces
CREATE INDEX IF NOT EXISTS idx_projects_owner ON public.projects(owner_id);
CREATE INDEX IF NOT EXISTS idx_projects_category ON public.projects(category);
CREATE INDEX IF NOT EXISTS idx_projects_recruitment ON public.projects(recruitment_status);
CREATE INDEX IF NOT EXISTS idx_projects_visibility_active ON public.projects(visibility, is_hidden, is_completed);
CREATE INDEX IF NOT EXISTS idx_project_members_user ON public.project_members(user_id);
CREATE INDEX IF NOT EXISTS idx_project_applications_proj_status ON public.project_applications(project_id, status);
CREATE INDEX IF NOT EXISTS idx_project_applications_applicant ON public.project_applications(applicant_id);
CREATE INDEX IF NOT EXISTS idx_milestones_project ON public.milestones(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON public.tasks(project_id, status);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned ON public.tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_task_comments_task ON public.task_comments(task_id, created_at);
CREATE INDEX IF NOT EXISTS idx_project_updates_proj ON public.project_updates(project_id, created_at DESC);

-- Connections & Messaging
CREATE INDEX IF NOT EXISTS idx_connections_requester ON public.connections(requester_id, status);
CREATE INDEX IF NOT EXISTS idx_connections_recipient ON public.connections(recipient_id, status);
CREATE INDEX IF NOT EXISTS idx_conv_members_user ON public.conversation_members(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON public.messages(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender ON public.messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_message_attachments_msg ON public.message_attachments(message_id);

-- Community & Code Reviews
CREATE INDEX IF NOT EXISTS idx_discussions_cat ON public.discussions(category_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_discussions_author ON public.discussions(author_id);
CREATE INDEX IF NOT EXISTS idx_discussion_comments_disc ON public.discussion_comments(discussion_id, created_at);
CREATE INDEX IF NOT EXISTS idx_code_reviews_status ON public.code_reviews(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_code_review_comments_rev ON public.code_review_comments(review_id, created_at);

-- Showcase
CREATE INDEX IF NOT EXISTS idx_showcase_status_featured ON public.showcase_entries(status, is_featured, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_showcase_submitter ON public.showcase_entries(submitted_by);
CREATE INDEX IF NOT EXISTS idx_showcase_contributors_entry ON public.showcase_contributors(showcase_id);

-- Notifications, Moderation, Audit & AI Knowledge
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, is_read, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_user_dedupe ON public.notifications(user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_reports_status_created ON public.reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_moderation_actions_target ON public.moderation_actions(target_type, target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_github_activity_proj ON public.github_activity(project_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_github_collab_proj ON public.github_collaborator_invites(project_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_status_cat ON public.knowledge_articles(status, category);
CREATE INDEX IF NOT EXISTS idx_knowledge_versions_art ON public.knowledge_article_versions(article_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_assistant_logs_created ON public.assistant_query_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assistant_logs_unanswered ON public.assistant_query_logs(was_unanswered, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_assets_owner ON public.media_assets(owner_id, purpose);

COMMIT;
