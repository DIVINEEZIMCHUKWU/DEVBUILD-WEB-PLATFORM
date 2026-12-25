# DEVBUILD SQLite to Supabase Migration ? Stage A Inventory

Generated: 2026-12-23T20:23:46.440Z

## Scope and access

- Runtime/source inventory: 57 SQLite tables; 325 static database API references across server files (prepare/exec/transaction).
- Supabase counts and table/column resolution were checked through the server-side service-role PostgREST client. No row values or credentials were emitted.
- Direct PostgreSQL catalog access is not configured in the local environment. This prevents verifying actual PostgreSQL indexes, constraints, triggers, functions, policies, and schema-only columns for empty tables.
- No SQL was executed, no application runtime files were changed, no records were migrated, and no SQLite files were deleted.

## Table-by-table row counts and local columns

| Table | SQLite rows | Supabase rows | Local columns |
|---|---:|---:|---|
| `assistant_query_logs` | 5 | 0 | id, user_id, question, answer_preview, matched_article_ids, was_unanswered, confidence, source_type, feedback, feedback_note, created_at |
| `audit_logs` | 3 | 0 | id, actor_id, action, target_type, target_id, metadata, created_at |
| `blocked_users` | 0 | 0 | blocker_id, blocked_id, created_at |
| `code_review_comments` | 0 | 0 | id, review_id, author_id, body, line_reference, created_at |
| `code_reviews` | 0 | 0 | id, author_id, project_id, title, repository_url, pull_request_url, code_references, description, feedback_areas, status, created_at, updated_at |
| `connections` | 1 | 0 | id, requester_id, recipient_id, pair_key, status, created_at, updated_at |
| `conversation_members` | 4 | 0 | conversation_id, user_id, is_admin, is_archived, last_read_at, joined_at |
| `conversation_mutes` | 0 | 0 | conversation_id, user_id, muted_until |
| `conversations` | 2 | 0 | id, type, name, project_id, direct_pair_key, created_by, created_at, updated_at |
| `discussion_bookmarks` | 0 | 0 | discussion_id, user_id, created_at |
| `discussion_categories` | 14 | 0 | id, name, slug, sort_order |
| `discussion_comments` | 0 | 0 | id, discussion_id, author_id, parent_comment_id, body, is_hidden, is_deleted, created_at, updated_at |
| `discussion_reactions` | 0 | 0 | discussion_id, user_id, reaction_type, created_at |
| `discussions` | 0 | 0 | id, author_id, category_id, title, body, tags, is_hidden, is_deleted, created_at, updated_at |
| `feature_flags` | 7 | 0 | key, enabled, description, updated_at |
| `github_activity` | 0 | 0 | id, project_id, repo_id, event_type, external_id, title, author_login, branch, url, summary, occurred_at, created_at |
| `github_collaborator_invites` | 0 | 0 | id, project_id, user_id, github_username, permission, status, last_error, updated_at |
| `github_connections` | 0 | 0 | user_id, github_user_id, github_username, avatar_url, profile_url, token_ciphertext, token_iv, token_tag, scopes, connected_at, updated_at |
| `institution_verifications` | 2 | 0 | id, user_id, institution_id, institutional_email, evidence_note, status, reviewed_by, review_note, created_at, updated_at |
| `institutions` | 315 | 0 | id, name, short_code, country, verification_domain, verification_method, is_active, created_at |
| `knowledge_article_versions` | 0 | 0 | id, article_id, version, title, category, content, status, edited_by, created_at |
| `knowledge_articles` | 25 | 0 | id, slug, title, category, content, status, version, updated_by, created_at, updated_at |
| `message_attachments` | 0 | 0 | id, message_id, file_name, file_url, mime_type, size_bytes |
| `message_read_receipts` | 0 | 0 | message_id, user_id, read_at |
| `messages` | 7 | 0 | id, conversation_id, sender_id, body, message_type, reply_to_id, is_deleted, created_at |
| `milestones` | 0 | 0 | id, project_id, title, description, start_date, due_date, is_completed, created_by, created_at, updated_at |
| `moderation_actions` | 0 | 0 | id, moderator_id, target_type, target_id, action, reason, created_at |
| `notification_preferences` | 3 | 3 | user_id, connections, messages, projects, tasks, discussions, code_reviews, showcase, admin_notices |
| `notifications` | 12 | 0 | id, user_id, type, title, body, link_url, dedupe_key, is_read, created_at |
| `platform_settings` | 10 | 0 | key, value, updated_at |
| `policy_acceptances` | 0 | 6 | id, user_id, policy_type, policy_version, accepted_at |
| `profile_skills` | 0 | 0 | id, user_id, skill_id, proficiency, experience_type, created_at |
| `profiles` | 3 | 3 | user_id, username, full_name, display_name, avatar_url, country, city, bio, is_independent, institution_id, programme_id, academic_level, experience_level, specialisation, areas_of_interest, github_url, linkedin_url, portfolio_url, preferred_categories, availability, collaboration_arrangement, project_intent, professional_interests, achievements, institution_verified, created_at, updated_at |
| `programmes` | 0 | 0 | id, institution_id, name, degree_type, is_active, created_at |
| `project_applications` | 1 | 0 | id, project_id, applicant_id, relevant_skills, experience_summary, reason, message, preferred_role, status, reviewed_by, created_at, updated_at |
| `project_attachments` | 0 | 0 | id, project_id, uploaded_by, label, url, created_at |
| `project_bookmarks` | 0 | 0 | user_id, project_id, created_at |
| `project_members` | 2 | 0 | id, project_id, user_id, role, is_admin, joined_at |
| `project_repositories` | 0 | 0 | id, project_id, github_repo_id, owner_login, repo_name, full_name, repo_url, ownership_type, default_branch, is_private, webhook_id, webhook_status, last_synced_at, last_sync_error, connected_by, created_at, updated_at |
| `project_skills` | 10 | 0 | project_id, skill_id |
| `project_updates` | 0 | 0 | id, project_id, author_id, title, body, created_at |
| `projects` | 1 | 0 | id, slug, owner_id, title, summary, description, problem_statement, objectives, category, difficulty, tech_stack, expected_team_size, required_roles, estimated_duration, recruitment_status, visibility, is_featured, is_hidden, is_completed, github_repo_url, github_pr_urls, live_deployment_url, docs_url, created_at, updated_at |
| `reports` | 0 | 0 | id, reporter_id, target_type, target_id, reason, details, status, reviewed_by, resolution_note, created_at, updated_at |
| `sessions` | 1 | 0 | id, user_id, token_hash, expires_at, created_at |
| `showcase_contributors` | 1 | 0 | id, showcase_id, display_name, contribution_role, user_id |
| `showcase_entries` | 1 | 0 | id, slug, project_id, submitted_by, title, description, problem_solved, category, tech_stack, images, github_url, live_url, completion_date, status, is_featured, reviewed_by, review_note, created_at, updated_at |
| `skill_categories` | 12 | 0 | id, name, slug, description, sort_order, created_at |
| `skills` | 111 | 0 | id, category_id, name, slug, is_active, created_at, updated_at |
| `suggested_skills` | 0 | 0 | id, user_id, name, category_id, reason, status, reviewed_by, created_at |
| `super_admin_mfa` | 1 | 0 | user_id, secret_ciphertext, secret_iv, secret_tag, enabled_at, last_used_step, created_at |
| `super_admin_mfa_recovery_codes` | 10 | 0 | user_id, code_hash, used_at, created_at |
| `task_comments` | 0 | 0 | id, task_id, author_id, body, created_at |
| `tasks` | 0 | 0 | id, project_id, milestone_id, title, description, assigned_to, priority, status, due_date, created_by, created_at, updated_at |
| `uploaded_assets` | 1 | 0 | id, owner_id, mime_type, data_base64, size_bytes, purpose, created_at |
| `user_roles` | 3 | 2 | user_id, role, assigned_by, updated_at |
| `user_settings` | 3 | 3 | user_id, show_location, show_institution, show_links, allow_direct_messages, updated_at |
| `users` | 3 | 0 | id, email, password_hash, auth_provider, google_sub, account_state, onboarding_step, terms_accepted_at, privacy_accepted_at, guidelines_accepted_at, created_at, updated_at |

## Discovered local-to-Supabase column mismatches

- `institution_verifications`: local columns `evidence_note` and `review_note` are rejected by the live Supabase API.
- `skills`: local column `updated_at` is rejected by the live Supabase API.
- The REST API resolves the other local columns, but this does not establish exact types, defaults, unique constraints, foreign keys, indexes, triggers, RLS rules, or columns present only in Supabase. Those require PostgreSQL catalog access.

## SQLite foreign keys and indexes

### assistant_query_logs
- FK: user_id ? users.id; on delete SET NULL; on update NO ACTION.
- Index: idx_assistant_logs_created (created_at); unique=false; origin=c; partial=false.
- Index: sqlite_autoindex_assistant_query_logs_1 (id); unique=true; origin=pk; partial=false.

### audit_logs
- FK: actor_id ? users.id; on delete SET NULL; on update NO ACTION.
- Index: idx_audit_logs_created (created_at); unique=false; origin=c; partial=false.
- Index: sqlite_autoindex_audit_logs_1 (id); unique=true; origin=pk; partial=false.

### blocked_users
- FK: blocked_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: blocker_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_blocked_users_1 (blocker_id, blocked_id); unique=true; origin=pk; partial=false.

### code_review_comments
- FK: author_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: review_id ? code_reviews.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_code_review_comments_1 (id); unique=true; origin=pk; partial=false.

### code_reviews
- FK: project_id ? projects.id; on delete SET NULL; on update NO ACTION.
- FK: author_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_code_reviews_1 (id); unique=true; origin=pk; partial=false.

### connections
- FK: recipient_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: requester_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_connections_2 (pair_key); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_connections_1 (id); unique=true; origin=pk; partial=false.

### conversation_members
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: conversation_id ? conversations.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_conversation_members_1 (conversation_id, user_id); unique=true; origin=pk; partial=false.

### conversation_mutes
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: conversation_id ? conversations.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_conversation_mutes_1 (conversation_id, user_id); unique=true; origin=pk; partial=false.

### conversations
- FK: created_by ? users.id; on delete CASCADE; on update NO ACTION.
- FK: project_id ? projects.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_conversations_3 (direct_pair_key); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_conversations_2 (project_id); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_conversations_1 (id); unique=true; origin=pk; partial=false.

### discussion_bookmarks
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: discussion_id ? discussions.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_discussion_bookmarks_1 (discussion_id, user_id); unique=true; origin=pk; partial=false.

### discussion_categories
- Index: sqlite_autoindex_discussion_categories_3 (slug); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_discussion_categories_2 (name); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_discussion_categories_1 (id); unique=true; origin=pk; partial=false.

### discussion_comments
- FK: parent_comment_id ? discussion_comments.id; on delete CASCADE; on update NO ACTION.
- FK: author_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: discussion_id ? discussions.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_discussion_comments_1 (id); unique=true; origin=pk; partial=false.

### discussion_reactions
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: discussion_id ? discussions.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_discussion_reactions_1 (discussion_id, user_id); unique=true; origin=pk; partial=false.

### discussions
- FK: category_id ? discussion_categories.id; on delete RESTRICT; on update NO ACTION.
- FK: author_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: idx_discussions_cat (category_id, created_at); unique=false; origin=c; partial=false.
- Index: sqlite_autoindex_discussions_1 (id); unique=true; origin=pk; partial=false.

### feature_flags
- Index: sqlite_autoindex_feature_flags_1 (key); unique=true; origin=pk; partial=false.

### github_activity
- FK: repo_id ? project_repositories.id; on delete CASCADE; on update NO ACTION.
- FK: project_id ? projects.id; on delete CASCADE; on update NO ACTION.
- Index: idx_github_activity_proj (project_id, occurred_at); unique=false; origin=c; partial=false.
- Index: sqlite_autoindex_github_activity_2 (repo_id, event_type, external_id); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_github_activity_1 (id); unique=true; origin=pk; partial=false.

### github_collaborator_invites
- FK: user_id ? users.id; on delete SET NULL; on update NO ACTION.
- FK: project_id ? projects.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_github_collaborator_invites_2 (project_id, github_username); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_github_collaborator_invites_1 (id); unique=true; origin=pk; partial=false.

### github_connections
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_github_connections_2 (github_user_id); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_github_connections_1 (user_id); unique=true; origin=pk; partial=false.

### institution_verifications
- FK: reviewed_by ? users.id; on delete SET NULL; on update NO ACTION.
- FK: institution_id ? institutions.id; on delete CASCADE; on update NO ACTION.
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_institution_verifications_1 (id); unique=true; origin=pk; partial=false.

### institutions
- Index: sqlite_autoindex_institutions_2 (name); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_institutions_1 (id); unique=true; origin=pk; partial=false.

### knowledge_article_versions
- FK: edited_by ? users.id; on delete SET NULL; on update NO ACTION.
- FK: article_id ? knowledge_articles.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_knowledge_article_versions_1 (id); unique=true; origin=pk; partial=false.

### knowledge_articles
- FK: updated_by ? users.id; on delete SET NULL; on update NO ACTION.
- Index: idx_knowledge_status_cat (status, category); unique=false; origin=c; partial=false.
- Index: sqlite_autoindex_knowledge_articles_2 (slug); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_knowledge_articles_1 (id); unique=true; origin=pk; partial=false.

### message_attachments
- FK: message_id ? messages.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_message_attachments_1 (id); unique=true; origin=pk; partial=false.

### message_read_receipts
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: message_id ? messages.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_message_read_receipts_1 (message_id, user_id); unique=true; origin=pk; partial=false.

### messages
- FK: reply_to_id ? messages.id; on delete SET NULL; on update NO ACTION.
- FK: sender_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: conversation_id ? conversations.id; on delete CASCADE; on update NO ACTION.
- Index: idx_messages_conv (conversation_id, created_at); unique=false; origin=c; partial=false.
- Index: sqlite_autoindex_messages_1 (id); unique=true; origin=pk; partial=false.

### milestones
- FK: created_by ? users.id; on delete CASCADE; on update NO ACTION.
- FK: project_id ? projects.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_milestones_1 (id); unique=true; origin=pk; partial=false.

### moderation_actions
- FK: moderator_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_moderation_actions_1 (id); unique=true; origin=pk; partial=false.

### notification_preferences
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_notification_preferences_1 (user_id); unique=true; origin=pk; partial=false.

### notifications
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: idx_notifications_user (user_id, is_read, created_at); unique=false; origin=c; partial=false.
- Index: sqlite_autoindex_notifications_1 (id); unique=true; origin=pk; partial=false.

### platform_settings
- Index: sqlite_autoindex_platform_settings_1 (key); unique=true; origin=pk; partial=false.

### policy_acceptances
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_policy_acceptances_2 (user_id, policy_type, policy_version); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_policy_acceptances_1 (id); unique=true; origin=pk; partial=false.

### profile_skills
- FK: skill_id ? skills.id; on delete CASCADE; on update NO ACTION.
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_profile_skills_2 (user_id, skill_id); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_profile_skills_1 (id); unique=true; origin=pk; partial=false.

### profiles
- FK: programme_id ? programmes.id; on delete SET NULL; on update NO ACTION.
- FK: institution_id ? institutions.id; on delete SET NULL; on update NO ACTION.
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: idx_profiles_institution (institution_id); unique=false; origin=c; partial=false.
- Index: idx_profiles_username (username); unique=false; origin=c; partial=false.
- Index: sqlite_autoindex_profiles_2 (username); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_profiles_1 (user_id); unique=true; origin=pk; partial=false.

### programmes
- FK: institution_id ? institutions.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_programmes_2 (institution_id, name); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_programmes_1 (id); unique=true; origin=pk; partial=false.

### project_applications
- FK: reviewed_by ? users.id; on delete SET NULL; on update NO ACTION.
- FK: applicant_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: project_id ? projects.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_project_applications_1 (id); unique=true; origin=pk; partial=false.

### project_attachments
- FK: uploaded_by ? users.id; on delete CASCADE; on update NO ACTION.
- FK: project_id ? projects.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_project_attachments_1 (id); unique=true; origin=pk; partial=false.

### project_bookmarks
- FK: project_id ? projects.id; on delete CASCADE; on update NO ACTION.
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_project_bookmarks_1 (user_id, project_id); unique=true; origin=pk; partial=false.

### project_members
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: project_id ? projects.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_project_members_2 (project_id, user_id); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_project_members_1 (id); unique=true; origin=pk; partial=false.

### project_repositories
- FK: connected_by ? users.id; on delete SET NULL; on update NO ACTION.
- FK: project_id ? projects.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_project_repositories_3 (github_repo_id); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_project_repositories_2 (project_id); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_project_repositories_1 (id); unique=true; origin=pk; partial=false.

### project_skills
- FK: skill_id ? skills.id; on delete CASCADE; on update NO ACTION.
- FK: project_id ? projects.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_project_skills_1 (project_id, skill_id); unique=true; origin=pk; partial=false.

### project_updates
- FK: author_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: project_id ? projects.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_project_updates_1 (id); unique=true; origin=pk; partial=false.

### projects
- FK: owner_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: idx_projects_recruitment (recruitment_status); unique=false; origin=c; partial=false.
- Index: idx_projects_category (category); unique=false; origin=c; partial=false.
- Index: idx_projects_owner (owner_id); unique=false; origin=c; partial=false.
- Index: sqlite_autoindex_projects_2 (slug); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_projects_1 (id); unique=true; origin=pk; partial=false.

### reports
- FK: reviewed_by ? users.id; on delete SET NULL; on update NO ACTION.
- FK: reporter_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_reports_1 (id); unique=true; origin=pk; partial=false.

### sessions
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_sessions_2 (token_hash); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_sessions_1 (id); unique=true; origin=pk; partial=false.

### showcase_contributors
- FK: user_id ? users.id; on delete SET NULL; on update NO ACTION.
- FK: showcase_id ? showcase_entries.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_showcase_contributors_1 (id); unique=true; origin=pk; partial=false.

### showcase_entries
- FK: reviewed_by ? users.id; on delete SET NULL; on update NO ACTION.
- FK: submitted_by ? users.id; on delete CASCADE; on update NO ACTION.
- FK: project_id ? projects.id; on delete SET NULL; on update NO ACTION.
- Index: sqlite_autoindex_showcase_entries_2 (slug); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_showcase_entries_1 (id); unique=true; origin=pk; partial=false.

### skill_categories
- Index: sqlite_autoindex_skill_categories_3 (slug); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_skill_categories_2 (name); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_skill_categories_1 (id); unique=true; origin=pk; partial=false.

### skills
- FK: category_id ? skill_categories.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_skills_3 (slug); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_skills_2 (name); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_skills_1 (id); unique=true; origin=pk; partial=false.

### suggested_skills
- FK: reviewed_by ? users.id; on delete SET NULL; on update NO ACTION.
- FK: category_id ? skill_categories.id; on delete SET NULL; on update NO ACTION.
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_suggested_skills_1 (id); unique=true; origin=pk; partial=false.

### super_admin_mfa
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_super_admin_mfa_1 (user_id); unique=true; origin=pk; partial=false.

### super_admin_mfa_recovery_codes
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_super_admin_mfa_recovery_codes_1 (user_id, code_hash); unique=true; origin=pk; partial=false.

### task_comments
- FK: author_id ? users.id; on delete CASCADE; on update NO ACTION.
- FK: task_id ? tasks.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_task_comments_1 (id); unique=true; origin=pk; partial=false.

### tasks
- FK: created_by ? users.id; on delete CASCADE; on update NO ACTION.
- FK: assigned_to ? users.id; on delete SET NULL; on update NO ACTION.
- FK: milestone_id ? milestones.id; on delete SET NULL; on update NO ACTION.
- FK: project_id ? projects.id; on delete CASCADE; on update NO ACTION.
- Index: idx_tasks_assigned (assigned_to); unique=false; origin=c; partial=false.
- Index: idx_tasks_project (project_id); unique=false; origin=c; partial=false.
- Index: sqlite_autoindex_tasks_1 (id); unique=true; origin=pk; partial=false.

### uploaded_assets
- FK: owner_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_uploaded_assets_1 (id); unique=true; origin=pk; partial=false.

### user_roles
- FK: assigned_by ? users.id; on delete SET NULL; on update NO ACTION.
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_user_roles_1 (user_id); unique=true; origin=pk; partial=false.

### user_settings
- FK: user_id ? users.id; on delete CASCADE; on update NO ACTION.
- Index: sqlite_autoindex_user_settings_1 (user_id); unique=true; origin=pk; partial=false.

### users
- Index: sqlite_autoindex_users_3 (google_sub); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_users_2 (email); unique=true; origin=u; partial=false.
- Index: sqlite_autoindex_users_1 (id); unique=true; origin=pk; partial=false.

## Database call sites

| Server file | `db.prepare` / `db.exec` / `db.transaction` references |
|---|---:|
| `src/server/routes/adminRoutes.ts` | 121 |
| `src/server/routes/projectRoutes.ts` | 33 |
| `src/server/routes/messagingRoutes.ts` | 30 |
| `src/server/routes/memberRoutes.ts` | 28 |
| `src/server/routes/communityRoutes.ts` | 28 |
| `src/server/routes/onboardingRoutes.ts` | 21 |
| `src/server/routes/authRoutes.ts` | 19 |
| `src/server/db.ts` | 18 |
| `src/server/routes/githubRoutes.ts` | 14 |
| `src/server/auth.ts` | 10 |
| `src/server/routes/assistantRoutes.ts` | 3 |

### Feature mapping

- `db.ts`: schema creation and startup seeding for institutions, skills, discussion categories, platform settings/flags, and assistant knowledge.
- `auth.ts` / `authRoutes.ts`: local user/session records, role hydration, email registration/login, account updates/deactivation, Supabase-user mirroring.
- `onboardingRoutes.ts` / `memberRoutes.ts`: profiles, onboarding, user settings, skill links, uploaded asset metadata, verification and member directory.
- `projectRoutes.ts`: project CRUD, members/applications, tasks, milestones, comments, updates, bookmarks and project chat membership.
- `messagingRoutes.ts`: conversations, membership, messages, receipts, mutes and notifications.
- `communityRoutes.ts`: discussions, comments, reactions/bookmarks, code reviews and reports.
- `adminRoutes.ts`: all admin/super-admin reads and writes, moderation, role/state changes, showcase review, settings, metrics, logs, MFA records.
- `githubRoutes.ts`: encrypted GitHub connection state, repositories, activity, invites and webhook updates.
- `assistantRoutes.ts`: knowledge lookup and persistent query/feedback logs.

## Transactions and background/runtime behavior

- Explicit SQLite transactions occur in `authRoutes.ts` (bootstrap), `adminRoutes.ts` (Super Admin bootstrap and MFA enrollment). Multi-step project, moderation and messaging workflows also have dependent writes that need PostgreSQL transaction boundaries.
- Startup calls `initSchema()` and performs reference-data/knowledge seeding in `db.ts`. There is no scheduled server job found.
- WebSocket delivery is process-local in `src/server/realtime.ts`; multi-instance realtime must use Supabase Realtime or a shared event channel.
- GitHub OAuth state is signed and stateless; GitHub tokens and related records currently persist through SQLite-backed routes.

## Supabase data snapshot

- The live Supabase API currently returns non-zero rows for `profiles` (2), `user_roles` (1), `user_settings` (2), `notification_preferences` (2), and `policy_acceptances` (6). Other checked app tables returned zero rows.
- Local SQLite currently has 3 users, 3 profiles, 1 project, 2 conversations, 7 messages, 1 Showcase entry, 12 notifications and additional reference/operational records (full counts are in the table above).
- Two local user IDs match Supabase profiles. The local Super Admin now has a matching Supabase Auth identity; no role/data mapping has been performed yet.
- Counts show the source and destination contain different data. Migration must merge by Supabase Auth UUID and preserve destination records; it must not replace tables wholesale.

## Stage A risks and completion gap

1. The code uses synchronous SQLite APIs. Supabase/PostgREST operations are asynchronous, so the route handlers and transaction workflows must be migrated deliberately; replacing the `db` import alone cannot work.
2. The live Supabase REST surface shows two table-level column mismatches listed above. Exact types, extra columns and constraints are unknown without catalog access.
3. Some local-only authenticated user/session fields do not map directly to public Supabase tables; Supabase Auth must be canonical and the local Super Admin role must be remapped to its verified Auth UUID.
4. Data counts differ in both directions, including existing Supabase policy acceptances and profiles. A row-level merge and orphan/conflict report is required before any writes.
5. Current process-local WebSocket broadcasts will not propagate between multiple Express instances.
6. Supabase service-role access bypasses RLS. Every privileged route must retain server-side role checks; user-scoped operations should use the request-scoped Supabase client where possible.
7. Exact Supabase indexes, foreign keys, check constraints, triggers/functions and RLS policy definitions remain unverified because `DATABASE_URL`/schema dump is not available.

## Proposed stages

A. Complete schema comparison with a read-only PostgreSQL catalog dump.
B. Prepare additive, reviewed Supabase migrations only for confirmed missing/mismatched objects; do not execute them automatically.
C. Prepare a rerunnable SQLite export/import tool with a full backup, UUID mapping, dry-run conflict/orphan report and table-by-table reconciliation.
D. After review, migrate and reconcile records without overwriting existing Supabase rows.
E. Convert server data access in feature slices to async Supabase operations while keeping API contracts and server authorization.
F. Validate RLS, MFA, multi-instance realtime, concurrent writes and all user/admin flows.
G. Remove SQLite startup/seed/dependency only after parity is verified; retain backup and documented rollback.
