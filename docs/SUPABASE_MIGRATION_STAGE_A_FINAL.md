# DEVBUILD SQLite to Supabase Migration — Stage A Final Inspection

Generated: 2026-12-25 (Africa/Lagos)

## Scope and access

- This final report combines the existing local SQLite inventory (57 tables and 325 static database call sites) with PostgreSQL catalog results supplied from Supabase SQL Editor.
- The catalog SELECT queries inspect schema metadata only. They did not return application row contents, function source code, or credentials. String literals in defaults, predicates and policy expressions were redacted by the inspection queries.
- No migration SQL, DDL, DML, role/policy changes, SQLite changes, or application source changes were performed for this report. The Super Admin role remains unchanged (`member` in Supabase); no identity mapping write was made.
- SQL Editor executed the catalog queries under its own authorized session. The results do not establish that a direct connection as `devbuild_schema_inspector` can see every catalog object. Role-specific effective-privilege checks were included and are summarized below.
- The root `DATABASE_URL` was not used for these inspections. No database credentials or function definitions are included in this report.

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

- `institution_verifications`: local SQLite columns `evidence_note` and `review_note` do not exist in Supabase `public.institution_verifications`, which instead has required `notes`.
- `skills`: local SQLite `updated_at` does not exist in Supabase `public.skills`.
- The initial REST checks found the incompatibility; the final catalog comparison is recorded below with PostgreSQL types, defaults, nullability, constraints, indexes, triggers and RLS metadata.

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

- Historical Supabase API snapshot from the earlier Stage A inventory: non-zero rows in `profiles` (2), `user_roles` (1), `user_settings` (2), `notification_preferences` (2), and `policy_acceptances` (6). Other checked app tables returned zero rows. This metadata-only catalog stage did not re-count application records.
- Local SQLite currently has 3 users, 3 profiles, 1 project, 2 conversations, 7 messages, 1 Showcase entry, 12 notifications and additional reference/operational records (full counts are in the table above).
- Two local user IDs match Supabase profiles. The local Super Admin now has a matching Supabase Auth identity; no role/data mapping has been performed yet.
- Counts show the source and destination contain different data. Migration must merge by Supabase Auth UUID and preserve destination records; it must not replace tables wholesale.

## Final PostgreSQL catalog inspection

### Scope and relation counts

The supplied PostgreSQL catalog output covered `public`, `auth` and `storage`:

| Schema | Relations with columns | Column rows |
|---|---:|---:|
| `public` | 12 | 106 |
| `auth` | 27 | 275 |
| `storage` | 10 | 91 |
| **Total** | **49** | **472** |

The schema-list query also showed `extensions`, `graphql`, `graphql_public`, `pgbouncer`, `realtime` and `vault`. Their relation definitions were outside the 1B/constraint/index/trigger/RLS query scope and are not treated as inspected here.

### Complete supplied column metadata

The table below reproduces the 1B catalog export: exact reported PostgreSQL type, nullability, redacted default expression, and identity/generated markers. It contains schema metadata only.

| Schema | Relation | Kind | Pos. | Column | PostgreSQL type | Nullable | Default (redacted) | Identity | Generated |
|---|---|---|---:|---|---|---|---|---|---|
| auth | audit_log_entries | table | 1 | instance_id | uuid | true | — | — | — |
| auth | audit_log_entries | table | 2 | id | uuid | false | — | — | — |
| auth | audit_log_entries | table | 3 | payload | json | true | — | — | — |
| auth | audit_log_entries | table | 4 | created_at | timestamp with time zone | true | — | — | — |
| auth | audit_log_entries | table | 5 | ip_address | character varying(64) | false | '[REDACTED]'::character varying | — | — |
| auth | custom_oauth_providers | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| auth | custom_oauth_providers | table | 2 | provider_type | text | false | — | — | — |
| auth | custom_oauth_providers | table | 3 | identifier | text | false | — | — | — |
| auth | custom_oauth_providers | table | 4 | name | text | false | — | — | — |
| auth | custom_oauth_providers | table | 5 | client_id | text | false | — | — | — |
| auth | custom_oauth_providers | table | 6 | client_secret | text | false | — | — | — |
| auth | custom_oauth_providers | table | 7 | acceptable_client_ids | text[] | false | '[REDACTED]'::text[] | — | — |
| auth | custom_oauth_providers | table | 8 | scopes | text[] | false | '[REDACTED]'::text[] | — | — |
| auth | custom_oauth_providers | table | 9 | pkce_enabled | boolean | false | true | — | — |
| auth | custom_oauth_providers | table | 10 | attribute_mapping | jsonb | false | '[REDACTED]'::jsonb | — | — |
| auth | custom_oauth_providers | table | 11 | authorization_params | jsonb | false | '[REDACTED]'::jsonb | — | — |
| auth | custom_oauth_providers | table | 12 | enabled | boolean | false | true | — | — |
| auth | custom_oauth_providers | table | 13 | email_optional | boolean | false | false | — | — |
| auth | custom_oauth_providers | table | 14 | issuer | text | true | — | — | — |
| auth | custom_oauth_providers | table | 15 | discovery_url | text | true | — | — | — |
| auth | custom_oauth_providers | table | 16 | skip_nonce_check | boolean | false | false | — | — |
| auth | custom_oauth_providers | table | 17 | cached_discovery | jsonb | true | — | — | — |
| auth | custom_oauth_providers | table | 18 | discovery_cached_at | timestamp with time zone | true | — | — | — |
| auth | custom_oauth_providers | table | 19 | authorization_url | text | true | — | — | — |
| auth | custom_oauth_providers | table | 20 | token_url | text | true | — | — | — |
| auth | custom_oauth_providers | table | 21 | userinfo_url | text | true | — | — | — |
| auth | custom_oauth_providers | table | 22 | jwks_uri | text | true | — | — | — |
| auth | custom_oauth_providers | table | 23 | created_at | timestamp with time zone | false | now() | — | — |
| auth | custom_oauth_providers | table | 24 | updated_at | timestamp with time zone | false | now() | — | — |
| auth | custom_oauth_providers | table | 25 | custom_claims_allowlist | text[] | false | '[REDACTED]'::text[] | — | — |
| auth | custom_oauth_providers | table | 26 | client_auth_method | text | false | '[REDACTED]'::text | — | — |
| auth | custom_oauth_providers | table | 27 | client_assertion_audience | text | true | — | — | — |
| auth | flow_state | table | 1 | id | uuid | false | — | — | — |
| auth | flow_state | table | 2 | user_id | uuid | true | — | — | — |
| auth | flow_state | table | 3 | auth_code | text | true | — | — | — |
| auth | flow_state | table | 4 | code_challenge_method | auth.code_challenge_method | true | — | — | — |
| auth | flow_state | table | 5 | code_challenge | text | true | — | — | — |
| auth | flow_state | table | 6 | provider_type | text | false | — | — | — |
| auth | flow_state | table | 7 | provider_access_token | text | true | — | — | — |
| auth | flow_state | table | 8 | provider_refresh_token | text | true | — | — | — |
| auth | flow_state | table | 9 | created_at | timestamp with time zone | true | — | — | — |
| auth | flow_state | table | 10 | updated_at | timestamp with time zone | true | — | — | — |
| auth | flow_state | table | 11 | authentication_method | text | false | — | — | — |
| auth | flow_state | table | 12 | auth_code_issued_at | timestamp with time zone | true | — | — | — |
| auth | flow_state | table | 13 | invite_token | text | true | — | — | — |
| auth | flow_state | table | 14 | referrer | text | true | — | — | — |
| auth | flow_state | table | 15 | oauth_client_state_id | uuid | true | — | — | — |
| auth | flow_state | table | 16 | linking_target_id | uuid | true | — | — | — |
| auth | flow_state | table | 17 | email_optional | boolean | false | false | — | — |
| auth | identities | table | 1 | provider_id | text | false | — | — | — |
| auth | identities | table | 2 | user_id | uuid | false | — | — | — |
| auth | identities | table | 3 | identity_data | jsonb | false | — | — | — |
| auth | identities | table | 4 | provider | text | false | — | — | — |
| auth | identities | table | 5 | last_sign_in_at | timestamp with time zone | true | — | — | — |
| auth | identities | table | 6 | created_at | timestamp with time zone | true | — | — | — |
| auth | identities | table | 7 | updated_at | timestamp with time zone | true | — | — | — |
| auth | identities | table | 8 | email | text | true | lower((identity_data ->> '[REDACTED]'::text)) | — | s |
| auth | identities | table | 9 | id | uuid | false | gen_random_uuid() | — | — |
| auth | instances | table | 1 | id | uuid | false | — | — | — |
| auth | instances | table | 2 | uuid | uuid | true | — | — | — |
| auth | instances | table | 3 | raw_base_config | text | true | — | — | — |
| auth | instances | table | 4 | created_at | timestamp with time zone | true | — | — | — |
| auth | instances | table | 5 | updated_at | timestamp with time zone | true | — | — | — |
| auth | mfa_amr_claims | table | 1 | session_id | uuid | false | — | — | — |
| auth | mfa_amr_claims | table | 2 | created_at | timestamp with time zone | false | — | — | — |
| auth | mfa_amr_claims | table | 3 | updated_at | timestamp with time zone | false | — | — | — |
| auth | mfa_amr_claims | table | 4 | authentication_method | text | false | — | — | — |
| auth | mfa_amr_claims | table | 5 | id | uuid | false | — | — | — |
| auth | mfa_challenges | table | 1 | id | uuid | false | — | — | — |
| auth | mfa_challenges | table | 2 | factor_id | uuid | false | — | — | — |
| auth | mfa_challenges | table | 3 | created_at | timestamp with time zone | false | — | — | — |
| auth | mfa_challenges | table | 4 | verified_at | timestamp with time zone | true | — | — | — |
| auth | mfa_challenges | table | 5 | ip_address | inet | false | — | — | — |
| auth | mfa_challenges | table | 6 | otp_code | text | true | — | — | — |
| auth | mfa_challenges | table | 7 | web_authn_session_data | jsonb | true | — | — | — |
| auth | mfa_factors | table | 1 | id | uuid | false | — | — | — |
| auth | mfa_factors | table | 2 | user_id | uuid | false | — | — | — |
| auth | mfa_factors | table | 3 | friendly_name | text | true | — | — | — |
| auth | mfa_factors | table | 4 | factor_type | auth.factor_type | false | — | — | — |
| auth | mfa_factors | table | 5 | status | auth.factor_status | false | — | — | — |
| auth | mfa_factors | table | 6 | created_at | timestamp with time zone | false | — | — | — |
| auth | mfa_factors | table | 7 | updated_at | timestamp with time zone | false | — | — | — |
| auth | mfa_factors | table | 8 | secret | text | true | — | — | — |
| auth | mfa_factors | table | 9 | phone | text | true | — | — | — |
| auth | mfa_factors | table | 10 | last_challenged_at | timestamp with time zone | true | — | — | — |
| auth | mfa_factors | table | 11 | web_authn_credential | jsonb | true | — | — | — |
| auth | mfa_factors | table | 12 | web_authn_aaguid | uuid | true | — | — | — |
| auth | mfa_factors | table | 13 | last_webauthn_challenge_data | jsonb | true | — | — | — |
| auth | mfa_recovery_code_sets | table | 1 | id | uuid | false | — | — | — |
| auth | mfa_recovery_code_sets | table | 2 | user_id | uuid | false | — | — | — |
| auth | mfa_recovery_code_sets | table | 3 | mfa_factor_id | uuid | false | — | — | — |
| auth | mfa_recovery_code_sets | table | 4 | failed_verification_count | integer | false | 0 | — | — |
| auth | mfa_recovery_code_sets | table | 5 | verification_locked_until | timestamp with time zone | true | — | — | — |
| auth | mfa_recovery_code_sets | table | 6 | created_at | timestamp with time zone | false | now() | — | — |
| auth | mfa_recovery_code_sets | table | 7 | updated_at | timestamp with time zone | false | now() | — | — |
| auth | mfa_recovery_codes | table | 1 | id | uuid | false | — | — | — |
| auth | mfa_recovery_codes | table | 2 | mfa_recovery_code_set_id | uuid | false | — | — | — |
| auth | mfa_recovery_codes | table | 3 | code_hash | text | false | — | — | — |
| auth | mfa_recovery_codes | table | 4 | consumed_at | timestamp with time zone | true | — | — | — |
| auth | mfa_recovery_codes | table | 5 | created_at | timestamp with time zone | false | now() | — | — |
| auth | oauth_authorizations | table | 1 | id | uuid | false | — | — | — |
| auth | oauth_authorizations | table | 2 | authorization_id | text | false | — | — | — |
| auth | oauth_authorizations | table | 3 | client_id | uuid | false | — | — | — |
| auth | oauth_authorizations | table | 4 | user_id | uuid | true | — | — | — |
| auth | oauth_authorizations | table | 5 | redirect_uri | text | false | — | — | — |
| auth | oauth_authorizations | table | 6 | scope | text | false | — | — | — |
| auth | oauth_authorizations | table | 7 | state | text | true | — | — | — |
| auth | oauth_authorizations | table | 8 | resource | text | true | — | — | — |
| auth | oauth_authorizations | table | 9 | code_challenge | text | true | — | — | — |
| auth | oauth_authorizations | table | 10 | code_challenge_method | auth.code_challenge_method | true | — | — | — |
| auth | oauth_authorizations | table | 11 | response_type | auth.oauth_response_type | false | '[REDACTED]'::auth.oauth_response_type | — | — |
| auth | oauth_authorizations | table | 12 | status | auth.oauth_authorization_status | false | '[REDACTED]'::auth.oauth_authorization_status | — | — |
| auth | oauth_authorizations | table | 13 | authorization_code | text | true | — | — | — |
| auth | oauth_authorizations | table | 14 | created_at | timestamp with time zone | false | now() | — | — |
| auth | oauth_authorizations | table | 15 | expires_at | timestamp with time zone | false | (now() + '[REDACTED]'::interval) | — | — |
| auth | oauth_authorizations | table | 16 | approved_at | timestamp with time zone | true | — | — | — |
| auth | oauth_authorizations | table | 17 | nonce | text | true | — | — | — |
| auth | oauth_client_states | table | 1 | id | uuid | false | — | — | — |
| auth | oauth_client_states | table | 2 | provider_type | text | false | — | — | — |
| auth | oauth_client_states | table | 3 | code_verifier | text | true | — | — | — |
| auth | oauth_client_states | table | 4 | created_at | timestamp with time zone | false | — | — | — |
| auth | oauth_clients | table | 1 | id | uuid | false | — | — | — |
| auth | oauth_clients | table | 3 | client_secret_hash | text | true | — | — | — |
| auth | oauth_clients | table | 4 | registration_type | auth.oauth_registration_type | false | — | — | — |
| auth | oauth_clients | table | 5 | redirect_uris | text | false | — | — | — |
| auth | oauth_clients | table | 6 | grant_types | text | false | — | — | — |
| auth | oauth_clients | table | 7 | client_name | text | true | — | — | — |
| auth | oauth_clients | table | 8 | client_uri | text | true | — | — | — |
| auth | oauth_clients | table | 9 | logo_uri | text | true | — | — | — |
| auth | oauth_clients | table | 10 | created_at | timestamp with time zone | false | now() | — | — |
| auth | oauth_clients | table | 11 | updated_at | timestamp with time zone | false | now() | — | — |
| auth | oauth_clients | table | 12 | deleted_at | timestamp with time zone | true | — | — | — |
| auth | oauth_clients | table | 13 | client_type | auth.oauth_client_type | false | '[REDACTED]'::auth.oauth_client_type | — | — |
| auth | oauth_clients | table | 14 | token_endpoint_auth_method | text | false | — | — | — |
| auth | oauth_consents | table | 1 | id | uuid | false | — | — | — |
| auth | oauth_consents | table | 2 | user_id | uuid | false | — | — | — |
| auth | oauth_consents | table | 3 | client_id | uuid | false | — | — | — |
| auth | oauth_consents | table | 4 | scopes | text | false | — | — | — |
| auth | oauth_consents | table | 5 | granted_at | timestamp with time zone | false | now() | — | — |
| auth | oauth_consents | table | 6 | revoked_at | timestamp with time zone | true | — | — | — |
| auth | one_time_tokens | table | 1 | id | uuid | false | — | — | — |
| auth | one_time_tokens | table | 2 | user_id | uuid | false | — | — | — |
| auth | one_time_tokens | table | 3 | token_type | auth.one_time_token_type | false | — | — | — |
| auth | one_time_tokens | table | 4 | token_hash | text | false | — | — | — |
| auth | one_time_tokens | table | 5 | relates_to | text | false | — | — | — |
| auth | one_time_tokens | table | 6 | created_at | timestamp without time zone | false | now() | — | — |
| auth | one_time_tokens | table | 7 | updated_at | timestamp without time zone | false | now() | — | — |
| auth | one_time_tokens | table | 8 | expires_at | timestamp with time zone | true | — | — | — |
| auth | one_time_tokens | table | 9 | link_token_hash | text | true | — | — | — |
| auth | refresh_tokens | table | 1 | instance_id | uuid | true | — | — | — |
| auth | refresh_tokens | table | 2 | id | bigint | false | nextval('[REDACTED]'::regclass) | — | — |
| auth | refresh_tokens | table | 3 | token | character varying(255) | true | — | — | — |
| auth | refresh_tokens | table | 4 | user_id | character varying(255) | true | — | — | — |
| auth | refresh_tokens | table | 5 | revoked | boolean | true | — | — | — |
| auth | refresh_tokens | table | 6 | created_at | timestamp with time zone | true | — | — | — |
| auth | refresh_tokens | table | 7 | updated_at | timestamp with time zone | true | — | — | — |
| auth | refresh_tokens | table | 8 | parent | character varying(255) | true | — | — | — |
| auth | refresh_tokens | table | 9 | session_id | uuid | true | — | — | — |
| auth | saml_providers | table | 1 | id | uuid | false | — | — | — |
| auth | saml_providers | table | 2 | sso_provider_id | uuid | false | — | — | — |
| auth | saml_providers | table | 3 | entity_id | text | false | — | — | — |
| auth | saml_providers | table | 4 | metadata_xml | text | false | — | — | — |
| auth | saml_providers | table | 5 | metadata_url | text | true | — | — | — |
| auth | saml_providers | table | 6 | attribute_mapping | jsonb | true | — | — | — |
| auth | saml_providers | table | 7 | created_at | timestamp with time zone | true | — | — | — |
| auth | saml_providers | table | 8 | updated_at | timestamp with time zone | true | — | — | — |
| auth | saml_providers | table | 9 | name_id_format | text | true | — | — | — |
| auth | saml_providers | table | 10 | dedicated_scope | boolean | true | — | — | — |
| auth | saml_relay_states | table | 1 | id | uuid | false | — | — | — |
| auth | saml_relay_states | table | 2 | sso_provider_id | uuid | false | — | — | — |
| auth | saml_relay_states | table | 3 | request_id | text | false | — | — | — |
| auth | saml_relay_states | table | 4 | for_email | text | true | — | — | — |
| auth | saml_relay_states | table | 5 | redirect_to | text | true | — | — | — |
| auth | saml_relay_states | table | 7 | created_at | timestamp with time zone | true | — | — | — |
| auth | saml_relay_states | table | 8 | updated_at | timestamp with time zone | true | — | — | — |
| auth | saml_relay_states | table | 9 | flow_state_id | uuid | true | — | — | — |
| auth | schema_migrations | table | 1 | version | character varying(255) | false | — | — | — |
| auth | scim_tokens | table | 1 | id | uuid | false | — | — | — |
| auth | scim_tokens | table | 2 | sso_provider_id | uuid | false | — | — | — |
| auth | scim_tokens | table | 3 | token_hash | text | false | — | — | — |
| auth | scim_tokens | table | 4 | prefix | text | false | — | — | — |
| auth | scim_tokens | table | 5 | created_at | timestamp with time zone | false | now() | — | — |
| auth | scim_tokens | table | 6 | expires_at | timestamp with time zone | true | — | — | — |
| auth | scim_tokens | table | 7 | revoked_at | timestamp with time zone | true | — | — | — |
| auth | scim_tokens | table | 8 | last_used_at | timestamp with time zone | true | — | — | — |
| auth | scim_users | table | 1 | id | uuid | false | — | — | — |
| auth | scim_users | table | 2 | sso_provider_id | uuid | false | — | — | — |
| auth | scim_users | table | 3 | user_id | uuid | true | — | — | — |
| auth | scim_users | table | 4 | resource | jsonb | false | — | — | — |
| auth | scim_users | table | 5 | user_name | text | false | lower((resource ->> '[REDACTED]'::text)) | — | s |
| auth | scim_users | table | 6 | external_id | text | true | (resource ->> '[REDACTED]'::text) | — | s |
| auth | scim_users | table | 7 | active | boolean | false | COALESCE(((resource ->> '[REDACTED]'::text))::boolean, true) | — | s |
| auth | scim_users | table | 8 | created_at | timestamp with time zone | false | now() | — | — |
| auth | scim_users | table | 9 | updated_at | timestamp with time zone | false | now() | — | — |
| auth | scim_users | table | 10 | deleted_at | timestamp with time zone | true | — | — | — |
| auth | sessions | table | 1 | id | uuid | false | — | — | — |
| auth | sessions | table | 2 | user_id | uuid | false | — | — | — |
| auth | sessions | table | 3 | created_at | timestamp with time zone | true | — | — | — |
| auth | sessions | table | 4 | updated_at | timestamp with time zone | true | — | — | — |
| auth | sessions | table | 5 | factor_id | uuid | true | — | — | — |
| auth | sessions | table | 6 | aal | auth.aal_level | true | — | — | — |
| auth | sessions | table | 7 | not_after | timestamp with time zone | true | — | — | — |
| auth | sessions | table | 8 | refreshed_at | timestamp without time zone | true | — | — | — |
| auth | sessions | table | 9 | user_agent | text | true | — | — | — |
| auth | sessions | table | 10 | ip | inet | true | — | — | — |
| auth | sessions | table | 11 | tag | text | true | — | — | — |
| auth | sessions | table | 12 | oauth_client_id | uuid | true | — | — | — |
| auth | sessions | table | 13 | refresh_token_hmac_key | text | true | — | — | — |
| auth | sessions | table | 14 | refresh_token_counter | bigint | true | — | — | — |
| auth | sessions | table | 15 | scopes | text | true | — | — | — |
| auth | sso_domains | table | 1 | id | uuid | false | — | — | — |
| auth | sso_domains | table | 2 | sso_provider_id | uuid | false | — | — | — |
| auth | sso_domains | table | 3 | domain | text | false | — | — | — |
| auth | sso_domains | table | 4 | created_at | timestamp with time zone | true | — | — | — |
| auth | sso_domains | table | 5 | updated_at | timestamp with time zone | true | — | — | — |
| auth | sso_providers | table | 1 | id | uuid | false | — | — | — |
| auth | sso_providers | table | 2 | resource_id | text | true | — | — | — |
| auth | sso_providers | table | 3 | created_at | timestamp with time zone | true | — | — | — |
| auth | sso_providers | table | 4 | updated_at | timestamp with time zone | true | — | — | — |
| auth | sso_providers | table | 5 | disabled | boolean | true | — | — | — |
| auth | users | table | 1 | instance_id | uuid | true | — | — | — |
| auth | users | table | 2 | id | uuid | false | — | — | — |
| auth | users | table | 3 | aud | character varying(255) | true | — | — | — |
| auth | users | table | 4 | role | character varying(255) | true | — | — | — |
| auth | users | table | 5 | email | character varying(255) | true | — | — | — |
| auth | users | table | 6 | encrypted_password | character varying(255) | true | — | — | — |
| auth | users | table | 7 | email_confirmed_at | timestamp with time zone | true | — | — | — |
| auth | users | table | 8 | invited_at | timestamp with time zone | true | — | — | — |
| auth | users | table | 9 | confirmation_token | character varying(255) | true | — | — | — |
| auth | users | table | 10 | confirmation_sent_at | timestamp with time zone | true | — | — | — |
| auth | users | table | 11 | recovery_token | character varying(255) | true | — | — | — |
| auth | users | table | 12 | recovery_sent_at | timestamp with time zone | true | — | — | — |
| auth | users | table | 13 | email_change_token_new | character varying(255) | true | — | — | — |
| auth | users | table | 14 | email_change | character varying(255) | true | — | — | — |
| auth | users | table | 15 | email_change_sent_at | timestamp with time zone | true | — | — | — |
| auth | users | table | 16 | last_sign_in_at | timestamp with time zone | true | — | — | — |
| auth | users | table | 17 | raw_app_meta_data | jsonb | true | — | — | — |
| auth | users | table | 18 | raw_user_meta_data | jsonb | true | — | — | — |
| auth | users | table | 19 | is_super_admin | boolean | true | — | — | — |
| auth | users | table | 20 | created_at | timestamp with time zone | true | — | — | — |
| auth | users | table | 21 | updated_at | timestamp with time zone | true | — | — | — |
| auth | users | table | 22 | phone | text | true | NULL::character varying | — | — |
| auth | users | table | 23 | phone_confirmed_at | timestamp with time zone | true | — | — | — |
| auth | users | table | 24 | phone_change | text | true | '[REDACTED]'::character varying | — | — |
| auth | users | table | 25 | phone_change_token | character varying(255) | true | '[REDACTED]'::character varying | — | — |
| auth | users | table | 26 | phone_change_sent_at | timestamp with time zone | true | — | — | — |
| auth | users | table | 27 | confirmed_at | timestamp with time zone | true | LEAST(email_confirmed_at, phone_confirmed_at) | — | s |
| auth | users | table | 28 | email_change_token_current | character varying(255) | true | '[REDACTED]'::character varying | — | — |
| auth | users | table | 29 | email_change_confirm_status | smallint | true | 0 | — | — |
| auth | users | table | 30 | banned_until | timestamp with time zone | true | — | — | — |
| auth | users | table | 31 | reauthentication_token | character varying(255) | true | '[REDACTED]'::character varying | — | — |
| auth | users | table | 32 | reauthentication_sent_at | timestamp with time zone | true | — | — | — |
| auth | users | table | 33 | is_sso_user | boolean | false | false | — | — |
| auth | users | table | 34 | deleted_at | timestamp with time zone | true | — | — | — |
| auth | users | table | 35 | is_anonymous | boolean | false | false | — | — |
| auth | webauthn_challenges | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| auth | webauthn_challenges | table | 2 | user_id | uuid | true | — | — | — |
| auth | webauthn_challenges | table | 3 | challenge_type | text | false | — | — | — |
| auth | webauthn_challenges | table | 4 | session_data | jsonb | false | — | — | — |
| auth | webauthn_challenges | table | 5 | created_at | timestamp with time zone | false | now() | — | — |
| auth | webauthn_challenges | table | 6 | expires_at | timestamp with time zone | false | — | — | — |
| auth | webauthn_credentials | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| auth | webauthn_credentials | table | 2 | user_id | uuid | false | — | — | — |
| auth | webauthn_credentials | table | 3 | credential_id | bytea | false | — | — | — |
| auth | webauthn_credentials | table | 4 | public_key | bytea | false | — | — | — |
| auth | webauthn_credentials | table | 5 | attestation_type | text | false | '[REDACTED]'::text | — | — |
| auth | webauthn_credentials | table | 6 | aaguid | uuid | true | — | — | — |
| auth | webauthn_credentials | table | 7 | sign_count | bigint | false | 0 | — | — |
| auth | webauthn_credentials | table | 8 | transports | jsonb | false | '[REDACTED]'::jsonb | — | — |
| auth | webauthn_credentials | table | 9 | backup_eligible | boolean | false | false | — | — |
| auth | webauthn_credentials | table | 10 | backed_up | boolean | false | false | — | — |
| auth | webauthn_credentials | table | 11 | friendly_name | text | false | '[REDACTED]'::text | — | — |
| auth | webauthn_credentials | table | 12 | created_at | timestamp with time zone | false | now() | — | — |
| auth | webauthn_credentials | table | 13 | updated_at | timestamp with time zone | false | now() | — | — |
| auth | webauthn_credentials | table | 14 | last_used_at | timestamp with time zone | true | — | — | — |
| public | institution_verifications | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| public | institution_verifications | table | 2 | user_id | uuid | false | — | — | — |
| public | institution_verifications | table | 3 | institution_id | uuid | false | — | — | — |
| public | institution_verifications | table | 4 | institutional_email | text | false | — | — | — |
| public | institution_verifications | table | 5 | status | text | false | '[REDACTED]'::text | — | — |
| public | institution_verifications | table | 6 | reviewed_by | uuid | true | — | — | — |
| public | institution_verifications | table | 7 | notes | text | false | '[REDACTED]'::text | — | — |
| public | institution_verifications | table | 8 | created_at | timestamp with time zone | false | now() | — | — |
| public | institution_verifications | table | 9 | updated_at | timestamp with time zone | false | now() | — | — |
| public | institutions | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| public | institutions | table | 2 | name | text | false | — | — | — |
| public | institutions | table | 3 | short_code | text | false | — | — | — |
| public | institutions | table | 4 | country | text | false | '[REDACTED]'::text | — | — |
| public | institutions | table | 5 | verification_domain | text | true | — | — | — |
| public | institutions | table | 6 | verification_method | text | false | '[REDACTED]'::text | — | — |
| public | institutions | table | 7 | is_active | boolean | false | true | — | — |
| public | institutions | table | 8 | created_at | timestamp with time zone | false | now() | — | — |
| public | notification_preferences | table | 1 | user_id | uuid | false | — | — | — |
| public | notification_preferences | table | 2 | connections | boolean | false | true | — | — |
| public | notification_preferences | table | 3 | messages | boolean | false | true | — | — |
| public | notification_preferences | table | 4 | projects | boolean | false | true | — | — |
| public | notification_preferences | table | 5 | tasks | boolean | false | true | — | — |
| public | notification_preferences | table | 6 | discussions | boolean | false | true | — | — |
| public | notification_preferences | table | 7 | code_reviews | boolean | false | true | — | — |
| public | notification_preferences | table | 8 | showcase | boolean | false | true | — | — |
| public | notification_preferences | table | 9 | admin_notices | boolean | false | true | — | — |
| public | policy_acceptances | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| public | policy_acceptances | table | 2 | user_id | uuid | false | — | — | — |
| public | policy_acceptances | table | 3 | policy_type | text | false | — | — | — |
| public | policy_acceptances | table | 4 | policy_version | text | false | — | — | — |
| public | policy_acceptances | table | 5 | accepted_at | timestamp with time zone | false | now() | — | — |
| public | profile_skills | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| public | profile_skills | table | 2 | user_id | uuid | false | — | — | — |
| public | profile_skills | table | 3 | skill_id | uuid | false | — | — | — |
| public | profile_skills | table | 4 | proficiency | skill_proficiency | false | — | — | — |
| public | profile_skills | table | 5 | experience_type | skill_experience_type | false | '[REDACTED]'::skill_experience_type | — | — |
| public | profile_skills | table | 6 | created_at | timestamp with time zone | false | now() | — | — |
| public | profiles | table | 1 | user_id | uuid | false | — | — | — |
| public | profiles | table | 2 | username | text | false | — | — | — |
| public | profiles | table | 3 | email | text | false | — | — | — |
| public | profiles | table | 4 | full_name | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 5 | display_name | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 6 | avatar_url | text | true | — | — | — |
| public | profiles | table | 7 | country | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 8 | city | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 9 | bio | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 10 | is_independent | boolean | false | true | — | — |
| public | profiles | table | 11 | institution_id | uuid | true | — | — | — |
| public | profiles | table | 12 | programme_id | uuid | true | — | — | — |
| public | profiles | table | 13 | academic_level | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 14 | experience_level | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 15 | specialisation | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 16 | areas_of_interest | jsonb | false | '[REDACTED]'::jsonb | — | — |
| public | profiles | table | 17 | github_url | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 18 | linkedin_url | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 19 | portfolio_url | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 20 | preferred_categories | jsonb | false | '[REDACTED]'::jsonb | — | — |
| public | profiles | table | 21 | availability | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 22 | collaboration_arrangement | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 23 | project_intent | text | false | '[REDACTED]'::text | — | — |
| public | profiles | table | 24 | professional_interests | jsonb | false | '[REDACTED]'::jsonb | — | — |
| public | profiles | table | 25 | achievements | jsonb | false | '[REDACTED]'::jsonb | — | — |
| public | profiles | table | 26 | institution_verified | boolean | false | false | — | — |
| public | profiles | table | 27 | account_state | account_state | false | '[REDACTED]'::account_state | — | — |
| public | profiles | table | 28 | onboarding_step | integer | false | 1 | — | — |
| public | profiles | table | 29 | terms_accepted_at | timestamp with time zone | true | — | — | — |
| public | profiles | table | 30 | privacy_accepted_at | timestamp with time zone | true | — | — | — |
| public | profiles | table | 31 | guidelines_accepted_at | timestamp with time zone | true | — | — | — |
| public | profiles | table | 32 | created_at | timestamp with time zone | false | now() | — | — |
| public | profiles | table | 33 | updated_at | timestamp with time zone | false | now() | — | — |
| public | programmes | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| public | programmes | table | 2 | institution_id | uuid | false | — | — | — |
| public | programmes | table | 3 | name | text | false | — | — | — |
| public | programmes | table | 4 | degree_type | text | false | '[REDACTED]'::text | — | — |
| public | programmes | table | 5 | is_active | boolean | false | true | — | — |
| public | programmes | table | 6 | created_at | timestamp with time zone | false | now() | — | — |
| public | skill_categories | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| public | skill_categories | table | 2 | name | text | false | — | — | — |
| public | skill_categories | table | 3 | slug | text | false | — | — | — |
| public | skill_categories | table | 4 | description | text | false | '[REDACTED]'::text | — | — |
| public | skill_categories | table | 5 | sort_order | integer | false | 0 | — | — |
| public | skill_categories | table | 6 | created_at | timestamp with time zone | false | now() | — | — |
| public | skills | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| public | skills | table | 2 | category_id | uuid | false | — | — | — |
| public | skills | table | 3 | name | text | false | — | — | — |
| public | skills | table | 4 | slug | text | false | — | — | — |
| public | skills | table | 5 | is_active | boolean | false | true | — | — |
| public | skills | table | 6 | created_at | timestamp with time zone | false | now() | — | — |
| public | suggested_skills | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| public | suggested_skills | table | 2 | user_id | uuid | false | — | — | — |
| public | suggested_skills | table | 3 | category_id | uuid | true | — | — | — |
| public | suggested_skills | table | 4 | name | text | false | — | — | — |
| public | suggested_skills | table | 5 | reason | text | false | '[REDACTED]'::text | — | — |
| public | suggested_skills | table | 6 | status | text | false | '[REDACTED]'::text | — | — |
| public | suggested_skills | table | 7 | reviewed_by | uuid | true | — | — | — |
| public | suggested_skills | table | 8 | created_at | timestamp with time zone | false | now() | — | — |
| public | user_roles | table | 1 | user_id | uuid | false | — | — | — |
| public | user_roles | table | 2 | role | platform_role | false | '[REDACTED]'::platform_role | — | — |
| public | user_roles | table | 3 | assigned_by | uuid | true | — | — | — |
| public | user_roles | table | 4 | updated_at | timestamp with time zone | false | now() | — | — |
| public | user_settings | table | 1 | user_id | uuid | false | — | — | — |
| public | user_settings | table | 2 | show_location | boolean | false | true | — | — |
| public | user_settings | table | 3 | show_institution | boolean | false | true | — | — |
| public | user_settings | table | 4 | show_links | boolean | false | true | — | — |
| public | user_settings | table | 5 | allow_direct_messages | text | false | '[REDACTED]'::text | — | — |
| public | user_settings | table | 6 | updated_at | timestamp with time zone | false | now() | — | — |
| storage | bucket_lifecycle_states | table | 1 | bucket_id | text | false | — | — | — |
| storage | bucket_lifecycle_states | table | 2 | generation | uuid | true | — | — | — |
| storage | bucket_lifecycle_states | table | 3 | next_run_at | timestamp with time zone | true | — | — | — |
| storage | bucket_lifecycle_states | table | 4 | claim_id | uuid | true | — | — | — |
| storage | bucket_lifecycle_states | table | 5 | claim_until | timestamp with time zone | true | — | — | — |
| storage | bucket_lifecycle_states | table | 6 | continuation | jsonb | true | — | — | — |
| storage | bucket_lifecycle_states | table | 7 | last_started_at | timestamp with time zone | true | — | — | — |
| storage | bucket_lifecycle_states | table | 8 | last_completed_at | timestamp with time zone | true | — | — | — |
| storage | bucket_lifecycle_states | table | 9 | last_success_at | timestamp with time zone | true | — | — | — |
| storage | bucket_lifecycle_states | table | 10 | last_result | jsonb | true | — | — | — |
| storage | bucket_lifecycle_states | table | 11 | failure_count | integer | false | 0 | — | — |
| storage | bucket_lifecycle_states | table | 12 | last_error | jsonb | true | — | — | — |
| storage | bucket_lifecycle_states | table | 13 | updated_at | timestamp with time zone | false | now() | — | — |
| storage | buckets | table | 1 | id | text | false | — | — | — |
| storage | buckets | table | 2 | name | text | false | — | — | — |
| storage | buckets | table | 3 | owner | uuid | true | — | — | — |
| storage | buckets | table | 4 | created_at | timestamp with time zone | true | now() | — | — |
| storage | buckets | table | 5 | updated_at | timestamp with time zone | true | now() | — | — |
| storage | buckets | table | 6 | public | boolean | true | false | — | — |
| storage | buckets | table | 7 | avif_autodetection | boolean | true | false | — | — |
| storage | buckets | table | 8 | file_size_limit | bigint | true | — | — | — |
| storage | buckets | table | 9 | allowed_mime_types | text[] | true | — | — | — |
| storage | buckets | table | 10 | owner_id | text | true | — | — | — |
| storage | buckets | table | 11 | type | storage.buckettype | false | '[REDACTED]'::storage.buckettype | — | — |
| storage | buckets | table | 12 | versioning_status | text | false | '[REDACTED]'::text | — | — |
| storage | buckets | table | 13 | lifecycle_configuration | jsonb | true | — | — | — |
| storage | buckets | table | 14 | lifecycle_configuration_generation | uuid | true | — | — | — |
| storage | buckets_analytics | table | 1 | name | text | false | — | — | — |
| storage | buckets_analytics | table | 2 | type | storage.buckettype | false | '[REDACTED]'::storage.buckettype | — | — |
| storage | buckets_analytics | table | 3 | format | text | false | '[REDACTED]'::text | — | — |
| storage | buckets_analytics | table | 4 | created_at | timestamp with time zone | false | now() | — | — |
| storage | buckets_analytics | table | 5 | updated_at | timestamp with time zone | false | now() | — | — |
| storage | buckets_analytics | table | 6 | id | uuid | false | gen_random_uuid() | — | — |
| storage | buckets_analytics | table | 7 | deleted_at | timestamp with time zone | true | — | — | — |
| storage | buckets_vectors | table | 1 | id | text | false | — | — | — |
| storage | buckets_vectors | table | 2 | type | storage.buckettype | false | '[REDACTED]'::storage.buckettype | — | — |
| storage | buckets_vectors | table | 3 | created_at | timestamp with time zone | false | now() | — | — |
| storage | buckets_vectors | table | 4 | updated_at | timestamp with time zone | false | now() | — | — |
| storage | lifecycle_abandoned_artifacts | table | 1 | bucket_id | text | false | — | — | — |
| storage | lifecycle_abandoned_artifacts | table | 2 | key | text | false | — | — | — |
| storage | lifecycle_abandoned_artifacts | table | 3 | name | text | false | — | — | — |
| storage | lifecycle_abandoned_artifacts | table | 4 | version | text | true | — | — | — |
| storage | lifecycle_abandoned_artifacts | table | 5 | attempted_at | timestamp with time zone | false | now() | — | — |
| storage | migrations | table | 1 | id | integer | false | — | — | — |
| storage | migrations | table | 2 | name | character varying(100) | false | — | — | — |
| storage | migrations | table | 3 | hash | character varying(40) | false | — | — | — |
| storage | migrations | table | 4 | executed_at | timestamp without time zone | true | CURRENT_TIMESTAMP | — | — |
| storage | objects | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| storage | objects | table | 2 | bucket_id | text | true | — | — | — |
| storage | objects | table | 3 | name | text | true | — | — | — |
| storage | objects | table | 4 | owner | uuid | true | — | — | — |
| storage | objects | table | 5 | created_at | timestamp with time zone | true | now() | — | — |
| storage | objects | table | 6 | updated_at | timestamp with time zone | true | now() | — | — |
| storage | objects | table | 7 | last_accessed_at | timestamp with time zone | true | now() | — | — |
| storage | objects | table | 8 | metadata | jsonb | true | — | — | — |
| storage | objects | table | 9 | path_tokens | text[] | true | string_to_array(name, '[REDACTED]'::text) | — | s |
| storage | objects | table | 10 | version | text | true | — | — | — |
| storage | objects | table | 11 | owner_id | text | true | — | — | — |
| storage | objects | table | 12 | user_metadata | jsonb | true | — | — | — |
| storage | objects | table | 13 | archived_at | timestamp with time zone | true | — | — | — |
| storage | objects | table | 14 | is_delete_marker | boolean | false | false | — | — |
| storage | objects | table | 15 | is_versioned | boolean | false | false | — | — |
| storage | s3_multipart_uploads | table | 1 | id | text | false | — | — | — |
| storage | s3_multipart_uploads | table | 2 | in_progress_size | bigint | false | 0 | — | — |
| storage | s3_multipart_uploads | table | 3 | upload_signature | text | false | — | — | — |
| storage | s3_multipart_uploads | table | 4 | bucket_id | text | false | — | — | — |
| storage | s3_multipart_uploads | table | 5 | key | text | false | — | — | — |
| storage | s3_multipart_uploads | table | 6 | version | text | false | — | — | — |
| storage | s3_multipart_uploads | table | 7 | owner_id | text | true | — | — | — |
| storage | s3_multipart_uploads | table | 8 | created_at | timestamp with time zone | false | now() | — | — |
| storage | s3_multipart_uploads | table | 9 | user_metadata | jsonb | true | — | — | — |
| storage | s3_multipart_uploads | table | 10 | metadata | jsonb | true | — | — | — |
| storage | s3_multipart_uploads_parts | table | 1 | id | uuid | false | gen_random_uuid() | — | — |
| storage | s3_multipart_uploads_parts | table | 2 | upload_id | text | false | — | — | — |
| storage | s3_multipart_uploads_parts | table | 3 | size | bigint | false | 0 | — | — |
| storage | s3_multipart_uploads_parts | table | 4 | part_number | integer | false | — | — | — |
| storage | s3_multipart_uploads_parts | table | 5 | bucket_id | text | false | — | — | — |
| storage | s3_multipart_uploads_parts | table | 6 | key | text | false | — | — | — |
| storage | s3_multipart_uploads_parts | table | 7 | etag | text | false | — | — | — |
| storage | s3_multipart_uploads_parts | table | 8 | owner_id | text | true | — | — | — |
| storage | s3_multipart_uploads_parts | table | 9 | version | text | false | — | — | — |
| storage | s3_multipart_uploads_parts | table | 10 | created_at | timestamp with time zone | false | now() | — | — |
| storage | vector_indexes | table | 1 | id | text | false | gen_random_uuid() | — | — |
| storage | vector_indexes | table | 2 | name | text | false | — | — | — |
| storage | vector_indexes | table | 3 | bucket_id | text | false | — | — | — |
| storage | vector_indexes | table | 4 | data_type | text | false | — | — | — |
| storage | vector_indexes | table | 5 | dimension | integer | false | — | — | — |
| storage | vector_indexes | table | 6 | distance_metric | text | false | — | — | — |
| storage | vector_indexes | table | 7 | metadata_configuration | jsonb | true | — | — | — |
| storage | vector_indexes | table | 8 | created_at | timestamp with time zone | false | now() | — | — |
| storage | vector_indexes | table | 9 | updated_at | timestamp with time zone | false | now() | — | — |
### Constraints and relationships

The catalog export contains 182 constraints, all marked validated. Counts by schema/type:

| Schema | Primary key | Foreign key | Unique | Check | Exclusion |
|---|---:|---:|---:|---:|---:|
| `auth` | 27 | 24 | 12 | 47 | 0 |
| `public` | 12 | 18 | 10 | 6 | 0 |
| `storage` | 10 | 6 | 1 | 9 | 0 |

All supplied constraint rows are listed below. Check and constraint literals were redacted in the SQL Editor query.

| Schema | Table | Constraint | Type | References | Deferrable | Initially deferred | Validated | Definition (redacted) |
|---|---|---|---|---|---|---|---|---|
| auth | audit_log_entries | audit_log_entries_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | custom_oauth_providers | custom_oauth_providers_authorization_url_https | check | null | false | false | true | CHECK (authorization_url IS NULL OR authorization_url ~~ '[REDACTED]'::text) |
| auth | custom_oauth_providers | custom_oauth_providers_authorization_url_length | check | null | false | false | true | CHECK (authorization_url IS NULL OR char_length(authorization_url) <= 2048) |
| auth | custom_oauth_providers | custom_oauth_providers_client_id_length | check | null | false | false | true | CHECK (char_length(client_id) >= 1 AND char_length(client_id) <= 512) |
| auth | custom_oauth_providers | custom_oauth_providers_discovery_url_length | check | null | false | false | true | CHECK (discovery_url IS NULL OR char_length(discovery_url) <= 2048) |
| auth | custom_oauth_providers | custom_oauth_providers_identifier_format | check | null | false | false | true | CHECK (identifier ~ '[REDACTED]'::text) |
| auth | custom_oauth_providers | custom_oauth_providers_identifier_key | unique | null | false | false | true | UNIQUE (identifier) |
| auth | custom_oauth_providers | custom_oauth_providers_issuer_length | check | null | false | false | true | CHECK (issuer IS NULL OR char_length(issuer) >= 1 AND char_length(issuer) <= 2048) |
| auth | custom_oauth_providers | custom_oauth_providers_jwks_uri_https | check | null | false | false | true | CHECK (jwks_uri IS NULL OR jwks_uri ~~ '[REDACTED]'::text) |
| auth | custom_oauth_providers | custom_oauth_providers_jwks_uri_length | check | null | false | false | true | CHECK (jwks_uri IS NULL OR char_length(jwks_uri) <= 2048) |
| auth | custom_oauth_providers | custom_oauth_providers_name_length | check | null | false | false | true | CHECK (char_length(name) >= 1 AND char_length(name) <= 100) |
| auth | custom_oauth_providers | custom_oauth_providers_oauth2_requires_endpoints | check | null | false | false | true | CHECK (provider_type <> '[REDACTED]'::text OR authorization_url IS NOT NULL AND token_url IS NOT NULL AND userinfo_url IS NOT NULL) |
| auth | custom_oauth_providers | custom_oauth_providers_oidc_discovery_url_https | check | null | false | false | true | CHECK (provider_type <> '[REDACTED]'::text OR discovery_url IS NULL OR discovery_url ~~ '[REDACTED]'::text) |
| auth | custom_oauth_providers | custom_oauth_providers_oidc_issuer_https | check | null | false | false | true | CHECK (provider_type <> '[REDACTED]'::text OR issuer IS NULL OR issuer ~~ '[REDACTED]'::text) |
| auth | custom_oauth_providers | custom_oauth_providers_oidc_requires_issuer | check | null | false | false | true | CHECK (provider_type <> '[REDACTED]'::text OR issuer IS NOT NULL) |
| auth | custom_oauth_providers | custom_oauth_providers_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | custom_oauth_providers | custom_oauth_providers_provider_type_check | check | null | false | false | true | CHECK (provider_type = ANY (ARRAY['[REDACTED]'::text, '[REDACTED]'::text])) |
| auth | custom_oauth_providers | custom_oauth_providers_token_url_https | check | null | false | false | true | CHECK (token_url IS NULL OR token_url ~~ '[REDACTED]'::text) |
| auth | custom_oauth_providers | custom_oauth_providers_token_url_length | check | null | false | false | true | CHECK (token_url IS NULL OR char_length(token_url) <= 2048) |
| auth | custom_oauth_providers | custom_oauth_providers_userinfo_url_https | check | null | false | false | true | CHECK (userinfo_url IS NULL OR userinfo_url ~~ '[REDACTED]'::text) |
| auth | custom_oauth_providers | custom_oauth_providers_userinfo_url_length | check | null | false | false | true | CHECK (userinfo_url IS NULL OR char_length(userinfo_url) <= 2048) |
| auth | flow_state | flow_state_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | identities | identities_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | identities | identities_provider_id_provider_unique | unique | null | false | false | true | UNIQUE (provider_id, provider) |
| auth | identities | identities_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| auth | instances | instances_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | mfa_amr_claims | amr_id_pk | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | mfa_amr_claims | mfa_amr_claims_session_id_authentication_method_pkey | unique | null | false | false | true | UNIQUE (session_id, authentication_method) |
| auth | mfa_amr_claims | mfa_amr_claims_session_id_fkey | foreign key | auth.sessions | false | false | true | FOREIGN KEY (session_id) REFERENCES auth.sessions(id) ON DELETE CASCADE |
| auth | mfa_challenges | mfa_challenges_auth_factor_id_fkey | foreign key | auth.mfa_factors | false | false | true | FOREIGN KEY (factor_id) REFERENCES auth.mfa_factors(id) ON DELETE CASCADE |
| auth | mfa_challenges | mfa_challenges_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | mfa_factors | mfa_factors_last_challenged_at_key | unique | null | false | false | true | UNIQUE (last_challenged_at) |
| auth | mfa_factors | mfa_factors_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | mfa_factors | mfa_factors_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| auth | mfa_recovery_code_sets | mfa_recovery_code_sets_failed_verification_count_check | check | null | false | false | true | CHECK (failed_verification_count >= 0) |
| auth | mfa_recovery_code_sets | mfa_recovery_code_sets_mfa_factor_id_fkey | foreign key | auth.mfa_factors | false | false | true | FOREIGN KEY (mfa_factor_id) REFERENCES auth.mfa_factors(id) ON DELETE CASCADE |
| auth | mfa_recovery_code_sets | mfa_recovery_code_sets_mfa_factor_id_key | unique | null | false | false | true | UNIQUE (mfa_factor_id) |
| auth | mfa_recovery_code_sets | mfa_recovery_code_sets_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | mfa_recovery_code_sets | mfa_recovery_code_sets_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| auth | mfa_recovery_code_sets | mfa_recovery_code_sets_user_id_key | unique | null | false | false | true | UNIQUE (user_id) |
| auth | mfa_recovery_codes | mfa_recovery_codes_mfa_recovery_code_set_id_fkey | foreign key | auth.mfa_recovery_code_sets | false | false | true | FOREIGN KEY (mfa_recovery_code_set_id) REFERENCES auth.mfa_recovery_code_sets(id) ON DELETE CASCADE |
| auth | mfa_recovery_codes | mfa_recovery_codes_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | oauth_authorizations | oauth_authorizations_authorization_code_key | unique | null | false | false | true | UNIQUE (authorization_code) |
| auth | oauth_authorizations | oauth_authorizations_authorization_code_length | check | null | false | false | true | CHECK (char_length(authorization_code) <= 255) |
| auth | oauth_authorizations | oauth_authorizations_authorization_id_key | unique | null | false | false | true | UNIQUE (authorization_id) |
| auth | oauth_authorizations | oauth_authorizations_client_id_fkey | foreign key | auth.oauth_clients | false | false | true | FOREIGN KEY (client_id) REFERENCES auth.oauth_clients(id) ON DELETE CASCADE |
| auth | oauth_authorizations | oauth_authorizations_code_challenge_length | check | null | false | false | true | CHECK (char_length(code_challenge) <= 128) |
| auth | oauth_authorizations | oauth_authorizations_expires_at_future | check | null | false | false | true | CHECK (expires_at > created_at) |
| auth | oauth_authorizations | oauth_authorizations_nonce_length | check | null | false | false | true | CHECK (char_length(nonce) <= 255) |
| auth | oauth_authorizations | oauth_authorizations_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | oauth_authorizations | oauth_authorizations_redirect_uri_length | check | null | false | false | true | CHECK (char_length(redirect_uri) <= 2048) |
| auth | oauth_authorizations | oauth_authorizations_resource_length | check | null | false | false | true | CHECK (char_length(resource) <= 2048) |
| auth | oauth_authorizations | oauth_authorizations_scope_length | check | null | false | false | true | CHECK (char_length(scope) <= 4096) |
| auth | oauth_authorizations | oauth_authorizations_state_length | check | null | false | false | true | CHECK (char_length(state) <= 4096) |
| auth | oauth_authorizations | oauth_authorizations_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| auth | oauth_client_states | oauth_client_states_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | oauth_clients | oauth_clients_client_name_length | check | null | false | false | true | CHECK (char_length(client_name) <= 1024) |
| auth | oauth_clients | oauth_clients_client_uri_length | check | null | false | false | true | CHECK (char_length(client_uri) <= 2048) |
| auth | oauth_clients | oauth_clients_logo_uri_length | check | null | false | false | true | CHECK (char_length(logo_uri) <= 2048) |
| auth | oauth_clients | oauth_clients_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | oauth_clients | oauth_clients_token_endpoint_auth_method_check | check | null | false | false | true | CHECK (token_endpoint_auth_method = ANY (ARRAY['[REDACTED]'::text, '[REDACTED]'::text, '[REDACTED]'::text])) |
| auth | oauth_consents | oauth_consents_client_id_fkey | foreign key | auth.oauth_clients | false | false | true | FOREIGN KEY (client_id) REFERENCES auth.oauth_clients(id) ON DELETE CASCADE |
| auth | oauth_consents | oauth_consents_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | oauth_consents | oauth_consents_revoked_after_granted | check | null | false | false | true | CHECK (revoked_at IS NULL OR revoked_at >= granted_at) |
| auth | oauth_consents | oauth_consents_scopes_length | check | null | false | false | true | CHECK (char_length(scopes) <= 2048) |
| auth | oauth_consents | oauth_consents_scopes_not_empty | check | null | false | false | true | CHECK (char_length(TRIM(BOTH FROM scopes)) > 0) |
| auth | oauth_consents | oauth_consents_user_client_unique | unique | null | false | false | true | UNIQUE (user_id, client_id) |
| auth | oauth_consents | oauth_consents_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| auth | one_time_tokens | one_time_tokens_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | one_time_tokens | one_time_tokens_token_hash_check | check | null | false | false | true | CHECK (char_length(token_hash) > 0) |
| auth | one_time_tokens | one_time_tokens_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| auth | refresh_tokens | refresh_tokens_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | refresh_tokens | refresh_tokens_session_id_fkey | foreign key | auth.sessions | false | false | true | FOREIGN KEY (session_id) REFERENCES auth.sessions(id) ON DELETE CASCADE |
| auth | refresh_tokens | refresh_tokens_token_unique | unique | null | false | false | true | UNIQUE (token) |
| auth | saml_providers | entity_id not empty | check | null | false | false | true | CHECK (char_length(entity_id) > 0) |
| auth | saml_providers | metadata_url not empty | check | null | false | false | true | CHECK (metadata_url = NULL::text OR char_length(metadata_url) > 0) |
| auth | saml_providers | metadata_xml not empty | check | null | false | false | true | CHECK (char_length(metadata_xml) > 0) |
| auth | saml_providers | saml_providers_entity_id_key | unique | null | false | false | true | UNIQUE (entity_id) |
| auth | saml_providers | saml_providers_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | saml_providers | saml_providers_sso_provider_id_fkey | foreign key | auth.sso_providers | false | false | true | FOREIGN KEY (sso_provider_id) REFERENCES auth.sso_providers(id) ON DELETE CASCADE |
| auth | saml_relay_states | request_id not empty | check | null | false | false | true | CHECK (char_length(request_id) > 0) |
| auth | saml_relay_states | saml_relay_states_flow_state_id_fkey | foreign key | auth.flow_state | false | false | true | FOREIGN KEY (flow_state_id) REFERENCES auth.flow_state(id) ON DELETE CASCADE |
| auth | saml_relay_states | saml_relay_states_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | saml_relay_states | saml_relay_states_sso_provider_id_fkey | foreign key | auth.sso_providers | false | false | true | FOREIGN KEY (sso_provider_id) REFERENCES auth.sso_providers(id) ON DELETE CASCADE |
| auth | schema_migrations | schema_migrations_pkey | primary key | null | false | false | true | PRIMARY KEY (version) |
| auth | scim_tokens | scim_tokens_expires_at_future | check | null | false | false | true | CHECK (expires_at IS NULL OR expires_at > created_at) |
| auth | scim_tokens | scim_tokens_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | scim_tokens | scim_tokens_revoked_after_created | check | null | false | false | true | CHECK (revoked_at IS NULL OR revoked_at >= created_at) |
| auth | scim_tokens | scim_tokens_sso_provider_id_fkey | foreign key | auth.sso_providers | false | false | true | FOREIGN KEY (sso_provider_id) REFERENCES auth.sso_providers(id) ON DELETE CASCADE |
| auth | scim_tokens | scim_tokens_token_hash_check | check | null | false | false | true | CHECK (token_hash ~ '[REDACTED]'::text) |
| auth | scim_users | scim_users_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | scim_users | scim_users_sso_provider_id_fkey | foreign key | auth.sso_providers | false | false | true | FOREIGN KEY (sso_provider_id) REFERENCES auth.sso_providers(id) ON DELETE CASCADE |
| auth | scim_users | scim_users_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL |
| auth | sessions | sessions_oauth_client_id_fkey | foreign key | auth.oauth_clients | false | false | true | FOREIGN KEY (oauth_client_id) REFERENCES auth.oauth_clients(id) ON DELETE CASCADE |
| auth | sessions | sessions_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | sessions | sessions_scopes_length | check | null | false | false | true | CHECK (char_length(scopes) <= 4096) |
| auth | sessions | sessions_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| auth | sso_domains | domain not empty | check | null | false | false | true | CHECK (char_length(domain) > 0) |
| auth | sso_domains | sso_domains_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | sso_domains | sso_domains_sso_provider_id_fkey | foreign key | auth.sso_providers | false | false | true | FOREIGN KEY (sso_provider_id) REFERENCES auth.sso_providers(id) ON DELETE CASCADE |
| auth | sso_providers | resource_id not empty | check | null | false | false | true | CHECK (resource_id = NULL::text OR char_length(resource_id) > 0) |
| auth | sso_providers | sso_providers_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | users | users_email_change_confirm_status_check | check | null | false | false | true | CHECK (email_change_confirm_status >= 0 AND email_change_confirm_status <= 2) |
| auth | users | users_phone_key | unique | null | false | false | true | UNIQUE (phone) |
| auth | users | users_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | webauthn_challenges | webauthn_challenges_challenge_type_check | check | null | false | false | true | CHECK (challenge_type = ANY (ARRAY['[REDACTED]'::text, '[REDACTED]'::text, '[REDACTED]'::text])) |
| auth | webauthn_challenges | webauthn_challenges_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | webauthn_challenges | webauthn_challenges_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| auth | webauthn_credentials | webauthn_credentials_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| auth | webauthn_credentials | webauthn_credentials_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| public | institution_verifications | institution_verifications_institution_id_fkey | foreign key | public.institutions | false | false | true | FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE |
| public | institution_verifications | institution_verifications_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| public | institution_verifications | institution_verifications_reviewed_by_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL |
| public | institution_verifications | institution_verifications_status_check | check | null | false | false | true | CHECK (status = ANY (ARRAY['[REDACTED]'::text, '[REDACTED]'::text, '[REDACTED]'::text])) |
| public | institution_verifications | institution_verifications_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| public | institutions | institutions_name_key | unique | null | false | false | true | UNIQUE (name) |
| public | institutions | institutions_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| public | institutions | institutions_verification_method_check | check | null | false | false | true | CHECK (verification_method = ANY (ARRAY['[REDACTED]'::text, '[REDACTED]'::text])) |
| public | notification_preferences | notification_preferences_pkey | primary key | null | false | false | true | PRIMARY KEY (user_id) |
| public | notification_preferences | notification_preferences_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| public | policy_acceptances | policy_acceptances_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| public | policy_acceptances | policy_acceptances_policy_type_check | check | null | false | false | true | CHECK (policy_type = ANY (ARRAY['[REDACTED]'::text, '[REDACTED]'::text, '[REDACTED]'::text])) |
| public | policy_acceptances | policy_acceptances_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| public | policy_acceptances | policy_acceptances_user_id_policy_type_policy_version_key | unique | null | false | false | true | UNIQUE (user_id, policy_type, policy_version) |
| public | profile_skills | profile_skills_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| public | profile_skills | profile_skills_skill_id_fkey | foreign key | public.skills | false | false | true | FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE |
| public | profile_skills | profile_skills_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| public | profile_skills | profile_skills_user_id_skill_id_key | unique | null | false | false | true | UNIQUE (user_id, skill_id) |
| public | profiles | profiles_email_key | unique | null | false | false | true | UNIQUE (email) |
| public | profiles | profiles_institution_id_fkey | foreign key | public.institutions | false | false | true | FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE SET NULL |
| public | profiles | profiles_pkey | primary key | null | false | false | true | PRIMARY KEY (user_id) |
| public | profiles | profiles_programme_id_fkey | foreign key | public.programmes | false | false | true | FOREIGN KEY (programme_id) REFERENCES programmes(id) ON DELETE SET NULL |
| public | profiles | profiles_project_intent_check | check | null | false | false | true | CHECK (project_intent = ANY (ARRAY['[REDACTED]'::text, '[REDACTED]'::text, '[REDACTED]'::text])) |
| public | profiles | profiles_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| public | profiles | profiles_username_key | unique | null | false | false | true | UNIQUE (username) |
| public | programmes | programmes_institution_id_fkey | foreign key | public.institutions | false | false | true | FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE |
| public | programmes | programmes_institution_id_name_key | unique | null | false | false | true | UNIQUE (institution_id, name) |
| public | programmes | programmes_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| public | skill_categories | skill_categories_name_key | unique | null | false | false | true | UNIQUE (name) |
| public | skill_categories | skill_categories_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| public | skill_categories | skill_categories_slug_key | unique | null | false | false | true | UNIQUE (slug) |
| public | skills | skills_category_id_fkey | foreign key | public.skill_categories | false | false | true | FOREIGN KEY (category_id) REFERENCES skill_categories(id) ON DELETE RESTRICT |
| public | skills | skills_name_key | unique | null | false | false | true | UNIQUE (name) |
| public | skills | skills_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| public | skills | skills_slug_key | unique | null | false | false | true | UNIQUE (slug) |
| public | suggested_skills | suggested_skills_category_id_fkey | foreign key | public.skill_categories | false | false | true | FOREIGN KEY (category_id) REFERENCES skill_categories(id) ON DELETE SET NULL |
| public | suggested_skills | suggested_skills_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| public | suggested_skills | suggested_skills_reviewed_by_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL |
| public | suggested_skills | suggested_skills_status_check | check | null | false | false | true | CHECK (status = ANY (ARRAY['[REDACTED]'::text, '[REDACTED]'::text, '[REDACTED]'::text])) |
| public | suggested_skills | suggested_skills_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| public | user_roles | user_roles_assigned_by_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (assigned_by) REFERENCES auth.users(id) ON DELETE SET NULL |
| public | user_roles | user_roles_pkey | primary key | null | false | false | true | PRIMARY KEY (user_id) |
| public | user_roles | user_roles_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| public | user_settings | user_settings_allow_direct_messages_check | check | null | false | false | true | CHECK (allow_direct_messages = ANY (ARRAY['[REDACTED]'::text, '[REDACTED]'::text])) |
| public | user_settings | user_settings_pkey | primary key | null | false | false | true | PRIMARY KEY (user_id) |
| public | user_settings | user_settings_user_id_fkey | foreign key | auth.users | false | false | true | FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE |
| storage | bucket_lifecycle_states | bucket_lifecycle_continuation_object_check | check | null | false | false | true | CHECK (continuation IS NULL OR jsonb_typeof(continuation) = '[REDACTED]'::text) |
| storage | bucket_lifecycle_states | bucket_lifecycle_failure_count_check | check | null | false | false | true | CHECK (failure_count >= 0) |
| storage | bucket_lifecycle_states | bucket_lifecycle_last_result_object_check | check | null | false | false | true | CHECK (last_result IS NULL OR jsonb_typeof(last_result) = '[REDACTED]'::text) |
| storage | bucket_lifecycle_states | bucket_lifecycle_recovery_due_check | check | null | false | false | true | CHECK (next_run_at IS NOT NULL OR NOT jsonb_path_exists(COALESCE(continuation, '[REDACTED]'::jsonb), '[REDACTED]'::jsonpath)) |
| storage | bucket_lifecycle_states | bucket_lifecycle_states_bucket_id_fkey | foreign key | storage.buckets | false | false | true | FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id) ON DELETE CASCADE |
| storage | bucket_lifecycle_states | bucket_lifecycle_states_pkey | primary key | null | false | false | true | PRIMARY KEY (bucket_id) |
| storage | buckets | buckets_lifecycle_configuration_pair_check | check | null | false | false | true | CHECK ((lifecycle_configuration IS NULL) = (lifecycle_configuration_generation IS NULL)) |
| storage | buckets | buckets_lifecycle_configuration_shape_check | check | null | false | false | true | CHECK (lifecycle_configuration IS NULL OR jsonb_typeof(lifecycle_configuration) = '[REDACTED]'::text AND lifecycle_configuration ? '[REDACTED]'::text AND
CASE
    WHEN jsonb_typeof(lifecycle_configuration -> '[REDACTED]'::text) = '[REDACTED]'::text THEN jsonb_array_length(lifecycle_configuration -> '[REDACTED]'::text) >= 1 AND jsonb_array_length(lifecycle_configuration -> '[REDACTED]'::text) <= 1000
    ELSE false
END) |
| storage | buckets | buckets_lifecycle_configuration_standard_only_check | check | null | false | false | true | CHECK (type = '[REDACTED]'::storage.buckettype OR lifecycle_configuration IS NULL AND lifecycle_configuration_generation IS NULL) |
| storage | buckets | buckets_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| storage | buckets | buckets_versioning_standard_only_check | check | null | false | false | true | CHECK (type = '[REDACTED]'::storage.buckettype OR versioning_status = '[REDACTED]'::text) |
| storage | buckets | buckets_versioning_status_check | check | null | false | false | true | CHECK (versioning_status = ANY (ARRAY['[REDACTED]'::text, '[REDACTED]'::text, '[REDACTED]'::text])) |
| storage | buckets_analytics | buckets_analytics_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| storage | buckets_vectors | buckets_vectors_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| storage | lifecycle_abandoned_artifacts | lifecycle_abandoned_artifacts_pkey | primary key | null | false | false | true | PRIMARY KEY (bucket_id, key) |
| storage | migrations | migrations_name_key | unique | null | false | false | true | UNIQUE (name) |
| storage | migrations | migrations_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| storage | objects | objects_bucketId_fkey | foreign key | storage.buckets | false | false | true | FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id) |
| storage | objects | objects_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| storage | s3_multipart_uploads | s3_multipart_uploads_bucket_id_fkey | foreign key | storage.buckets | false | false | true | FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id) |
| storage | s3_multipart_uploads | s3_multipart_uploads_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| storage | s3_multipart_uploads_parts | s3_multipart_uploads_parts_bucket_id_fkey | foreign key | storage.buckets | false | false | true | FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id) |
| storage | s3_multipart_uploads_parts | s3_multipart_uploads_parts_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
| storage | s3_multipart_uploads_parts | s3_multipart_uploads_parts_upload_id_fkey | foreign key | storage.s3_multipart_uploads | false | false | true | FOREIGN KEY (upload_id) REFERENCES storage.s3_multipart_uploads(id) ON DELETE CASCADE |
| storage | vector_indexes | vector_indexes_bucket_id_fkey | foreign key | storage.buckets_vectors | false | false | true | FOREIGN KEY (bucket_id) REFERENCES storage.buckets_vectors(id) |
| storage | vector_indexes | vector_indexes_pkey | primary key | null | false | false | true | PRIMARY KEY (id) |
### Indexes

| Schema | Index count | Access method | Valid and ready | Unique indexes | Notes |
|---|---:|---|---|---:|---|
| `public` | 25 | B-tree | All true | 22 | 3 non-unique indexes; no partial predicates in supplied public result. |
| `auth` | 112 | B-tree | All true | 53 | 59 non-unique; 17 partial indexes, including token/email predicates whose string constants were redacted. |
| `storage` | 27 | B-tree | All true | 18 | 9 non-unique; 7 partial indexes, with literal values redacted. |
| **Total** | **164** | | **All true** | **93** | **71 non-unique** |

The public result matched the separate count of 25. The auth result initially hit a 100-row export limit; the remaining 12 rows were then supplied with `OFFSET 100`, matching the count query of 112. The storage export contained 27 rows, matching its count. All reported index definitions were B-tree and valid/ready.

### Triggers and functions

The non-internal trigger export contained 13 enabled triggers (`O`, origin):

| Schema/table | Trigger | Function | Security definer |
|---|---|---|---|
| `auth.users` | `on_auth_user_created` | `public.handle_new_user()` | true |
| `public.profiles` | `trg_protect_profile_restricted_fields` | `public.protect_profile_restricted_fields()` | true |
| `storage.buckets` | `enforce_bucket_name_length_trigger` | `storage.enforce_bucket_name_length()` | false |
| `storage.buckets` | `enforce_versioning_status_transition` | `storage.enforce_versioning_status_transition()` | false |
| `storage.buckets` | `protect_active_lifecycle_states` | `storage.protect_active_lifecycle_states()` | true |
| `storage.buckets` | `protect_bucket_control_insert` | `storage.protect_bucket_control_columns()` | false |
| `storage.buckets` | `protect_bucket_control_update` | `storage.protect_bucket_control_columns()` | false |
| `storage.buckets` | `protect_bucket_control_update_role` | `storage.enforce_bucket_lifecycle_service_role()` | false |
| `storage.buckets` | `protect_buckets_delete` | `storage.protect_delete()` | false |
| `storage.buckets` | `wake_lifecycle_on_policy_write` | `storage.wake_lifecycle_state()` | true |
| `storage.buckets` | `wake_lifecycle_on_versioning_enable` | `storage.wake_lifecycle_state()` | true |
| `storage.objects` | `protect_objects_delete` | `storage.protect_delete()` | false |
| `storage.objects` | `update_objects_updated_at` | `storage.update_updated_at_column()` | false |

Public routine metadata listed eight functions; all eight are `SECURITY DEFINER`: `complete_onboarding`, `current_platform_role`, `handle_new_user`, `is_active_member`, `is_admin`, `is_staff`, `is_super_admin`, and `protect_profile_restricted_fields`. Their source was deliberately not inspected or included. The role-execute check showed `devbuild_schema_inspector` can execute seven; `complete_onboarding` was false. Two of the seven are trigger functions and cannot ordinarily be invoked as regular functions. The behavior and `search_path` hardening of the remaining security-definer routines remain unverified.

### Row-level security and policies

RLS was enabled on all 12 `public` relations and all 10 `storage` relations; it was not forced on any listed relation. In `auth`, the export showed RLS enabled on 16 relations and disabled on 11; none was forced. These are Supabase-managed schemas and should not be migrated or modified by the DEVBUILD data migration.

The policy export contained 32 permissive policies: 28 for `public` and 4 for `storage.objects`. Public policies provide own-row access for profiles, user settings, notification preferences, policy acceptances and profile skills; active-member/staff/admin reads; and admin or super-admin management for reference data, institution verifications, suggested skills and roles. Storage policies allow authenticated avatar access/upload/update/delete under user-folder checks. Policy string literals were redacted in the supplied output.

The `user_roles` policy `Super admins manage roles` uses `is_super_admin()` for both `USING` and `WITH CHECK`. This is the observed RLS gate; it is not, by itself, proof that the security-definer helper is correctly implemented or that no other grant/route can assign roles.

### Inspector role and effective privileges

The role metadata supplied for `devbuild_schema_inspector` reports: `LOGIN`, `NOINHERIT`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`, and `NOBYPASSRLS`. The direct membership query returned no rows.

Effective checks reported:

- `CONNECT` on database `postgres`: true.
- `public` schema: `USAGE` true, `CREATE` false.
- `auth` and `storage`: `USAGE` false, `CREATE` false.
- Every listed `public`, `auth`, and `storage` table privilege checked (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `TRIGGER`): false.
- The listed sequence `auth.refresh_tokens_id_seq`: `USAGE`, `SELECT`, `UPDATE` all false.
- `devbuild_schema_inspector` can execute seven public security-definer routines as noted above.

This verifies absence of direct table/sequence grants and schema creation rights in the supplied checks. It does not prove that all indirect effects of executable security-definer functions are harmless, that the role's `default_transaction_read_only` setting is active, or that it can independently see all catalog metadata. The catalog queries were run by the user in SQL Editor; the SQL Editor execution identity was not included in the supplied results. Do not treat this as a direct restricted-role connection test.

### Catalog dependencies

The supplied dependency export contained 1,437 dependency rows involving `public`, `auth` or `storage`. It confirms, among other links, `public.profiles.user_id` → `auth.users.id`, `auth.users` trigger `on_auth_user_created` → `public.handle_new_user()`, and the profile protection trigger → `public.protect_profile_restricted_fields()`. Dependencies also include indexes, constraints, defaults, enum types and Supabase-managed storage/auth objects. No object source or record contents were part of this output.

### Confirmed SQLite-to-Supabase differences

- Local SQLite `institution_verifications` has `evidence_note` and `review_note`; Supabase `public.institution_verifications` instead has required `notes`. Neither local field is present in the inspected PostgreSQL columns. The runtime/API compatibility mismatch is confirmed; do not blindly rename or drop data fields before deciding how the two local notes map.
- Local SQLite `skills.updated_at` is absent from Supabase `public.skills`. The inspected Supabase `skills` columns end at `created_at` for timestamps.
- Supabase has only 12 application relations in `public`, while the local SQLite inventory has 57 tables. Many local project, messaging, discussion, showcase, moderation, GitHub, assistant and Super Admin persistence tables have no same-named relation in the inspected `public` schema. `users` must be handled through Supabase Auth rather than copied as a password-hash table. The SQLite rows and schema remain untouched.
- Supabase already has populated `profiles`, `user_roles`, `user_settings`, `notification_preferences` and `policy_acceptances`; preserve/merge these rows rather than replacing tables.

### Stage A conclusion and remaining risks

Stage A catalog inspection is complete for the supplied `public`, `auth` and `storage` query scope. The full comparison shows that the Supabase schema is not yet a destination for the complete SQLite application: substantial application tables are absent from `public`, and the two column incompatibilities above need an approved design.

1. Do not promote the Super Admin role yet. The verified matching Supabase Auth user exists, but no identity-map write or role change has been made; current Supabase `user_roles.role` remains `member`. Preserve existing Supabase profile/settings/preferences/policy rows during the later merge.
2. Keep SQLite as the source for unmigrated application records until a backup, dry-run merge plan, UUID mapping and rollback process are approved. Do not migrate local password hashes, session tokens, uploaded base64 binary data, encrypted GitHub/MFA secrets, or authentication sessions directly; use Supabase Auth/Storage and re-enrollment or secure reauthorization flows where applicable.
3. Review all executable `SECURITY DEFINER` routines for body behavior, fixed safe `search_path`, ownership and execute grants before relying on RLS as the only role boundary. Function bodies were intentionally excluded from the supplied report.
4. Verify `default_transaction_read_only` with a direct connection as the inspector if this role is used later. No direct inspector connection was supplied; no broader privileges should be requested automatically.
5. The PostgreSQL catalog inspection did not inspect table contents or reconcile local/Supabase row-level conflicts. The existing Stage A snapshot counts are historical and must be refreshed with a separate, approved data migration preflight.
6. The process-local WebSocket system remains unsuitable for multiple production server instances without a shared realtime/event mechanism.
7. Supabase service-role access bypasses RLS. Privileged server routes need server-side role checks; request-scoped user operations should use user-scoped Supabase clients where possible.
8. Inspecting the named `extensions`, `graphql`, `graphql_public`, `pgbouncer`, `realtime` and `vault` schemas was outside this export. No claim is made that every non-system schema object was inspected.
## Proposed stages

A. Complete schema comparison with a read-only PostgreSQL catalog dump.
B. Prepare additive, reviewed Supabase migrations only for confirmed missing/mismatched objects; do not execute them automatically.
C. Prepare a rerunnable SQLite export/import tool with a full backup, UUID mapping, dry-run conflict/orphan report and table-by-table reconciliation.
D. After review, migrate and reconcile records without overwriting existing Supabase rows.
E. Convert server data access in feature slices to async Supabase operations while keeping API contracts and server authorization.
F. Validate RLS, MFA, multi-instance realtime, concurrent writes and all user/admin flows.
G. Remove SQLite startup/seed/dependency only after parity is verified; retain backup and documented rollback.






