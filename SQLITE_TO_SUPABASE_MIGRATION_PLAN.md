# DEVBUILD — SQLite to Supabase Migration Plan (Stage A)

- **Generated:** 2026-12-25
- **Canonical Identity Provider:** Supabase Auth (`auth.users.id`)
- **Primary Super Admin Email:** `azudiarutony@gmail.com`
- **Status:** Plan only — **no data has been overwritten and SQLite has NOT been deleted.**

---

## 1. Critical Finding: Two Different SQLite Sources Exist

| Source | `users` | `profiles` | `projects` | `messages` | `super_admin_mfa` | Reference Seed Rows |
|---|---:|---:|---:|---:|---:|---|
| **Earlier Local Dev SQLite** (from `docs/SUPABASE_MIGRATION_STAGE_A.md`) | 3 | 3 | 1 | 7 | 1 (+10 codes) | 315 institutions, 111 skills, 12 skill cats, 14 disc cats, 25 KB articles, 10 settings, 7 flags |
| **Current AI Studio Container `data/devguild.db`** (inspected 2026-12-25) | **0** | **0** | **0** | **0** | **0** | 315 institutions, 111 skills, 12 skill cats, 14 disc cats, 25 KB articles, 10 settings, 7 flags |
| **Live Supabase `public`** (from `docs/SUPABASE_MIGRATION_STAGE_A_FINAL.md`) | N/A (`auth.users`) | **3** | *(table missing)* | *(table missing)* | *(table missing)* | `user_roles: 2`, `user_settings: 3`, `notification_preferences: 3`, `policy_acceptances: 6`, others `0` or missing |

> **Action Required Before Any Data Import:** Because the AI Studio container's `data/devguild.db` was reset to seed-only state, any non-seed user/project/message/Showcase records must be exported from the **previous local machine's `data/devguild.db` backup** (if you want to preserve them) and reconciled via UUID mapping against Supabase `auth.users`.

---

## 2. Canonical UUID Mapping & Identity Rules

1. **Supabase `auth.users.id` is the ONLY canonical user UUID.**
2. **Never migrate:**
   - `users.password_hash` (Supabase Auth manages password hashes securely)
   - `sessions` / `token_hash` (Supabase Auth issues JWT sessions)
   - `uploaded_assets.data_base64` (upload decoded files to Supabase Storage buckets instead)
   - `github_connections.token_ciphertext/iv/tag` **unless** the exact same `TOKEN_ENCRYPTION_KEY` is confirmed in both environments (otherwise users safely reconnect GitHub via OAuth)
   - `super_admin_mfa` / `super_admin_mfa_recovery_codes` **unless** the exact same `TOKEN_ENCRYPTION_KEY` is confirmed (otherwise re-enroll TOTP MFA after promotion)
3. **Matching Identities:**
   - Two local user IDs already match `public.profiles.user_id`.
   - The intended Super Admin (`azudiarutony@gmail.com`) already has a Supabase Auth identity (currently role `member` in `public.user_roles`). Promote it via `supabase/consolidation/SUPABASE_SUPER_ADMIN_SETUP.sql` — never create a second conflicting user row.
   - Any SQLite FK pointing to a legacy local UUID (`owner_id`, `author_id`, `sender_id`, `user_id`, `applicant_id`, `actor_id`, `moderator_id`, `reviewed_by`, `submitted_by`, `created_by`, `assigned_to`, `connected_by`, `updated_by`, `edited_by`) must be remapped through an explicit `uuid_map(old_id -> auth_user_id)` during import.

---

## 3. Source-to-Destination Table Mapping & Import Order

Run strictly in foreign-key dependency order using `INSERT ... ON CONFLICT DO NOTHING` (never overwrite existing Supabase rows without explicit review):

1. **Phase 1 — Reference Data (idempotent upserts by `slug`/`name`/`key`):**
   - `skill_categories` (12) → `skills` (111, populate `updated_at`)
   - `institutions` (315) → `programmes` (0)
   - `discussion_categories` (14)
   - `platform_settings` (10)
   - `feature_flags` (7)
   - `knowledge_articles` (25) → `knowledge_article_versions` (0)
2. **Phase 2 — Identities & Roles (preserve existing Supabase rows):**
   - `profiles` (merge only missing fields where Supabase is blank; **never overwrite `account_state` or `onboarding_step`**)
   - `user_roles` (promote `azudiarutony@gmail.com` via `SUPABASE_SUPER_ADMIN_SETUP.sql`)
   - `user_settings`, `notification_preferences`, `policy_acceptances` (**preserve Supabase's 6 existing policy acceptances!**)
   - `profile_skills`, `suggested_skills`, `institution_verifications` (map `evidence_note` / `review_note`, preserve existing `notes`)
3. **Phase 3 — Projects & Workspaces:**
   - `projects` → `project_skills` → `project_members` → `project_applications` → `milestones` → `tasks` → `task_comments` → `project_updates` → `project_attachments` → `project_bookmarks`
4. **Phase 4 — Connections & Messaging:**
   - `connections`, `blocked_users`
   - `conversations` → `conversation_members` → `messages` (import `reply_to_id IS NULL` first, then update replies) → `message_attachments` → `message_read_receipts` → `conversation_mutes`
5. **Phase 5 — Community & Showcase:**
   - `discussions` → `discussion_comments` (`parent_comment_id` second pass) → `discussion_reactions`, `discussion_bookmarks`
   - `code_reviews` → `code_review_comments`
   - `showcase_entries` (map `review_note`) → `showcase_contributors`
6. **Phase 6 — Operational, GitHub & Logs:**
   - `notifications`, `reports`, `moderation_actions`, `audit_logs`, `assistant_query_logs`
   - `github_connections`, `project_repositories`, `github_activity`, `github_collaborator_invites` (only if encryption key matches; otherwise re-connect via OAuth)

---

## 4. Conflict & Orphan Report Requirements (Pre-Import Dry Run)

Before executing any data import script, run a dry-run check that outputs:
- Row counts per table (local export vs Supabase live)
- Duplicate `email`, `username`, `slug`, `pair_key`, `direct_pair_key`, `github_user_id`, `github_repo_id`
- Orphaned foreign keys where `old_user_id` has no matching `auth.users.id`
- `institution_verifications` rows containing non-empty `notes` vs `evidence_note`/`review_note`
- Booleans (`0`/`1` → `false`/`true`), timestamps (`YYYY-MM-DD HH:MM:SS` → UTC `timestamptz`), and JSON text columns (`'[]'`/`'{}'` → `jsonb`)

---

## 5. Backup & Rollback Plan

1. **Before running Stage B SQL:** Take a Supabase database backup/snapshot (Dashboard → Database → Backups) and archive any local `data/devguild.db` + `-wal` + `-shm` as a read-only timestamped copy.
2. **All Stage B SQL scripts are additive & idempotent** (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`, `ADD COLUMN IF NOT EXISTS`) — zero `DROP TABLE` or `TRUNCATE`.
3. **Rollback:** Because existing Supabase tables/rows are preserved and SQLite remains untouched until Stage G, any code rollback simply restores the previous deployment; any new empty tables added in Stage B are harmless and can be rolled back only after explicit approval.

---

## 6. Verification Checklist Before Stage G (SQLite Retirement)

- [ ] Every non-seed row count reconciled (Source vs Supabase destination)
- [ ] All 338 SQLite references converted to async Supabase queries
- [ ] Zero imports of `node:sqlite` or `./db.ts` remaining in runtime server routes
- [ ] Full 30-scenario test matrix passing on live Supabase + Google AI Studio deployment
- [ ] Container restart test confirms 100% of users, projects, messages, Showcase, KB articles, and Super Admin MFA persist
