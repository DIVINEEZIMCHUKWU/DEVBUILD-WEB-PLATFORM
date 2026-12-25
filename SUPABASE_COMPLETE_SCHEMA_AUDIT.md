# DEVBUILD — Complete Supabase Schema Audit (Stage A)

- **Generated:** 2026-12-25
- **Project:** DEVBUILD (*"Build together. Learn together. Ship real products."*)
- **Builder:** Comr. Divine Ezimchukwu
- **Primary Super Admin Email:** `azudiarutony@gmail.com`
- **Source of Truth:** Combined live PostgreSQL catalog export recorded in `docs/SUPABASE_MIGRATION_STAGE_A_FINAL.md` (covering `public`, `auth`, and `storage`), local migration files `supabase/migrations/001`–`006` + `supabase/manual/007`, and local SQLite schema `src/server/db.ts` (57 tables, 338 static DB references across `server.ts` and `src/server/`).
- **Safety Note:** Read-only inspection only. Zero DDL/DML was executed against Supabase. Zero passwords, API keys, service-role keys, tokens, recovery codes, or function source bodies are exposed in this report.

---

## Executive Summary

1. **The live Supabase `public` schema contains ONLY 12 of the 57 application tables** required by DEVBUILD. Local migration files (`001_initial_schema.sql` and `006_devbuild_github_and_knowledge.sql`) were **never fully applied** to the live Supabase database.
2. **43 application tables are missing from `public`** (plus 2 auth-only tables `users` and `sessions` that must **not** be copied because `auth.users` / `auth.sessions` handle them, and `uploaded_assets` which should migrate to Supabase Storage rather than storing base64 binaries in PostgreSQL).
3. **3 confirmed column incompatibilities** exist between SQLite/app code and live Supabase:
   - `public.institution_verifications` has `notes` (NOT NULL) and is missing `evidence_note` and `review_note`.
   - `public.skills` is missing `updated_at`.
   - `supabase/migrations/001_initial_schema.sql` defines `showcase_entries.review_notes` (plural), whereas runtime code (`adminRoutes.ts`, `projectRoutes.ts`, `db.ts`) uses `review_note` (singular).
4. **`public.profiles` is the canonical identity/state table in Supabase** (holding `email`, `account_state`, `onboarding_step`, `terms_accepted_at`, `privacy_accepted_at`, `guidelines_accepted_at`) — whereas SQLite splits those onto `users`.
5. **100% of existing `public` (12) and `storage` (10) relations have RLS enabled** (not forced), with 8 `SECURITY DEFINER` public functions and 32 permissive policies. Function source bodies were intentionally excluded from the catalog dump and must be audited in Supabase SQL Editor for fixed `search_path = public`.

---

## A. Schemas Observed

| Schema | Role | Inspected? |
|---|---|---|
| `public` | DEVBUILD application tables (12 tables, 106 columns) | Yes |
| `auth` | Supabase-managed authentication (27 tables, 275 columns) | Yes (read-only metadata) |
| `storage` | Supabase-managed object storage (10 tables, 91 columns) | Yes (read-only metadata) |
| `extensions`, `graphql`, `graphql_public`, `pgbouncer`, `realtime`, `vault` | Platform-managed schemas | Listed only; outside catalog dump scope |

---

## B. Existing Live `public` Tables (12) vs Missing Tables (45)

### Existing in Live Supabase `public` (12 tables)

| Table | Columns | PK | FKs | RLS Enabled | Notable Live Notes |
|---|---:|---|---:|---|---|
| `profiles` | 33 | `user_id` | 3 (`auth.users`, `institutions`, `programmes`) | Yes | Contains `email`, `account_state`, `onboarding_step`, policy timestamps |
| `user_roles` | 4 | `user_id` | 2 (`auth.users`) | Yes | Enum `platform_role` (`super_admin`, `admin`, `moderator`, `member`); Super Admin currently `member` |
| `user_settings` | 6 | `user_id` | 1 (`auth.users`) | Yes | Privacy & DM preferences |
| `notification_preferences` | 9 | `user_id` | 1 (`auth.users`) | Yes | Per-channel notification flags |
| `policy_acceptances` | 5 | `id` | 1 (`auth.users`) | Yes | UNIQUE `(user_id, policy_type, policy_version)` |
| `institutions` | 8 | `id` | 0 | Yes | UNIQUE `name`; check on `verification_method` |
| `programmes` | 6 | `id` | 1 (`institutions`) | Yes | UNIQUE `(institution_id, name)` |
| `institution_verifications` | 9 | `id` | 3 (`auth.users`, `institutions`) | Yes | **Has `notes` NOT NULL; missing `evidence_note`, `review_note`** |
| `skill_categories` | 6 | `id` | 0 | Yes | UNIQUE `name`, `slug` |
| `skills` | 6 | `id` | 1 (`skill_categories` ON DELETE RESTRICT) | Yes | **Missing `updated_at`** |
| `profile_skills` | 6 | `id` | 2 (`auth.users`, `skills`) | Yes | UNIQUE `(user_id, skill_id)`; enums `skill_proficiency`, `skill_experience_type` |
| `suggested_skills` | 8 | `id` | 3 (`auth.users`, `skill_categories`) | Yes | Check on `status` |

### Missing from Live Supabase `public` — Required Application Tables (43 tables)

| Domain | Missing Tables | Count |
|---|---|---:|
| **Projects & Workspaces** | `projects`, `project_skills`, `project_applications`, `project_members`, `milestones`, `tasks`, `task_comments`, `project_updates`, `project_attachments`, `project_bookmarks` | 10 |
| **Connections & Messaging** | `connections`, `blocked_users`, `conversations`, `conversation_members`, `messages`, `message_attachments`, `message_read_receipts`, `conversation_mutes` | 8 |
| **Community & Code Reviews** | `discussion_categories`, `discussions`, `discussion_comments`, `discussion_reactions`, `discussion_bookmarks`, `code_reviews`, `code_review_comments` | 7 |
| **Showcase** | `showcase_entries`, `showcase_contributors` | 2 |
| **Notifications** | `notifications` | 1 |
| **Moderation, Safety & Audit** | `reports`, `moderation_actions`, `audit_logs` | 3 |
| **Platform Configuration** | `platform_settings`, `feature_flags` | 2 |
| **GitHub Integration** | `github_connections`, `project_repositories`, `github_activity`, `github_collaborator_invites` | 4 |
| **AI Knowledge System** | `knowledge_articles`, `knowledge_article_versions`, `assistant_query_logs` | 3 |
| **Super Admin MFA (Server-Only)** | `super_admin_mfa`, `super_admin_mfa_recovery_codes` | 2 |
| **Storage Metadata (replaces base64 `uploaded_assets`)** | `media_assets` (optional metadata table for Storage object paths, avoiding binary blobs in Postgres) | 1 |
| **Total Missing** | | **43** |

*(Note: SQLite `users` and `sessions` are intentionally NOT recreated in `public` — `auth.users` and `auth.sessions` are the canonical replacements. Legacy `uploaded_assets` base64 blob table is replaced by Supabase Storage buckets + lightweight metadata.)*

---

## C. Missing / Mismatched Columns

| Table | Issue | Impact | Recommended Additive Fix |
|---|---|---|---|
| `public.institution_verifications` | SQLite/app uses `evidence_note` & `review_note`; live Supabase has `notes` (NOT NULL) | `INSERT`/`UPDATE` in `memberRoutes.ts:701` and `adminRoutes.ts:1125` will fail against Supabase | Add nullable/default-`''` columns `evidence_note text NOT NULL DEFAULT ''` and `review_note text NOT NULL DEFAULT ''`; preserve existing `notes` |
| `public.skills` | Missing `updated_at` | `adminRoutes.ts:965` updates `skills.updated_at` | Add `updated_at timestamptz NOT NULL DEFAULT now()` |
| `public.showcase_entries` (in `001` vs app code) | `001_initial_schema.sql` uses `review_notes`; code uses `review_note` | Showcase approve/reject fails if created from `001` | Create table with `review_note text NOT NULL DEFAULT ''` in `SUPABASE_MISSING_TABLES.sql` (and keep column alias documented) |
| `public.showcase_contributors` (in `001` vs app code) | `001_initial_schema.sql` includes `approved_public boolean`; SQLite doesn't | Policy must handle contributor visibility safely | Include `approved_public boolean NOT NULL DEFAULT true` |

---

## D–G. Keys, Foreign Keys, Unique & Check Constraints

- **Live `public` (12 tables):** 12 PKs, 18 FKs, 10 UNIQUE constraints, 6 CHECK constraints — all validated (`true`).
- **Missing on the 43 new tables:** All PKs, `auth.users(id)`/`public.profiles(user_id)` FKs, `UNIQUE` constraints (`projects.slug`, `project_members(project_id, user_id)`, `connections.pair_key`, `conversations.project_id`, `conversations.direct_pair_key`, `github_connections.github_user_id`, `project_repositories.project_id`, `project_repositories.github_repo_id`, `github_activity(repo_id, event_type, external_id)`, `github_collaborator_invites(project_id, github_username)`, `knowledge_articles.slug`, `showcase_entries.slug`, `discussion_categories.slug`), and domain CHECK constraints. Covered completely in `supabase/consolidation/SUPABASE_MISSING_TABLES.sql` and `supabase/consolidation/SUPABASE_CONSTRAINTS_AND_INDEXES.sql`.
- **Important FK rule:** Use `public.profiles(user_id)` or `auth.users(id)` consistently as canonical user UUID (never SQLite local UUIDs).

---

## H. Indexes

- **Live `public`:** 25 valid B-tree indexes (22 unique, 3 non-unique).
- **Missing:** Performance indexes across `projects`, `project_applications`, `project_members`, `tasks`, `milestones`, `messages`, `conversation_members`, `discussions`, `discussion_comments`, `notifications`, `reports`, `audit_logs`, `github_activity`, `knowledge_articles`, `assistant_query_logs`. Provided in `SUPABASE_CONSTRAINTS_AND_INDEXES.sql`.

---

## I–J. Database Functions & Triggers

### Observed Live in `public` (8 `SECURITY DEFINER` functions, 2 public triggers)
- Functions: `complete_onboarding`, `current_platform_role`, `handle_new_user`, `is_active_member`, `is_admin`, `is_staff`, `is_super_admin`, `protect_profile_restricted_fields`.
- Triggers:
  - `auth.users` → `on_auth_user_created` → `public.handle_new_user()`
  - `public.profiles` → `trg_protect_profile_restricted_fields` → `public.protect_profile_restricted_fields()`

### Missing Functions & Triggers
- `public.is_project_member(uuid)`
- `public.is_project_admin(uuid)`
- `public.is_conversation_member(uuid)`
- `public.set_updated_at()` generic trigger attached to mutable tables (`skills`, `projects`, `milestones`, `tasks`, `discussions`, `discussion_comments`, `code_reviews`, `showcase_entries`, `github_connections`, `project_repositories`, `github_collaborator_invites`, `knowledge_articles`, `platform_settings`, `feature_flags`, `reports`).
- `public.handle_new_user()` review: confirm `SET search_path = public` and `REVOKE EXECUTE FROM PUBLIC` on privileged functions (`complete_onboarding` already blocks `devbuild_schema_inspector`).

---

## K–L. RLS Status & Policy Findings

- **Live `public`:** All 12 tables have RLS enabled (`rowsecurity = true`), none forced; 28 permissive policies.
- **Live `storage`:** All 10 tables have RLS enabled; 4 policies on `storage.objects` for `avatars`.
- **Critical Policy Verification Items (do not assume safe without verifying SQL bodies):**
  1. Confirm `public.user_roles` has NO `INSERT`/`UPDATE` policy allowing non-`super_admin` users to self-promote.
  2. Confirm `public.github_connections` revokes `SELECT` on `(token_ciphertext, token_iv, token_tag)` from `anon, authenticated`.
  3. Confirm `public.super_admin_mfa` and `public.super_admin_mfa_recovery_codes` have **zero** `anon`/`authenticated` policies (strictly `service_role` only).
  4. Confirm `public.audit_logs` has **no** `UPDATE`/`DELETE` policies for `authenticated` or `anon` (append-only via `service_role`).
  5. Confirm `public.assistant_query_logs` restricts reads to `is_admin()`/`service_role` so user questions aren't leaked to ordinary members.

---

## M–N. Privileges & Sequences

- `devbuild_schema_inspector` has `LOGIN`, `NOINHERIT`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`, `NOBYPASSRLS`.
- Effective grants: `USAGE` on `public` only; **false** for `CREATE` on `public`, `auth`, `storage` and **false** for all table DML/DDL grants.
- Note: `devbuild_schema_inspector` can `EXECUTE` 7 of 8 `SECURITY DEFINER` routines — verify `REVOKE EXECUTE ... FROM PUBLIC` in `SUPABASE_BACKEND_HARDENING.sql`.
- `service_role` must receive explicit `GRANT ALL` on all 43 newly created tables.

---

## O. Storage Buckets & Policies

| Bucket | Public? | Size Limit | Allowed MIME Types | Live Status |
|---|---|---:|---|---|
| `avatars` | `false` (private) | 2 MiB | `image/jpeg`, `image/png`, `image/webp` | 4 owner-folder policies exist; confirm bucket row via `007_private_avatar_storage.sql` |
| `project-covers` | `false` (private) | 4 MiB | `image/jpeg`, `image/png`, `image/webp` | **Missing in live DB** (defined in `001_initial_schema.sql`) |
| `showcase-images` | `true` (public read for approved) | 4 MiB | `image/jpeg`, `image/png`, `image/webp` | **Missing in live DB** |
| `message-attachments` | `false` (private) | 5 MiB | `image/jpeg`, `image/png`, `image/webp`, `application/pdf` | **Missing in live DB** |

---

## P–R. Extensions, Dependencies & Inspection Limitations

- `pgcrypto` is required for `gen_random_uuid()`.
- 1,437 dependency entries confirm `public.profiles.user_id -> auth.users.id`, `on_auth_user_created`, and `trg_protect_profile_restricted_fields`.
- **Inspection Limitations (explicitly disclosed):**
  1. In the current AI Studio container shell, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `DATABASE_URL` are not exposed to bash subshells (though the running Express server reports `supabaseConfigured: true` via `/api/public/config`).
  2. Direct PostgreSQL catalog connection via `devbuild_schema_inspector` has not yet been tested with a password; live catalog facts above come from the user's Supabase SQL Editor catalog dump recorded in `docs/SUPABASE_MIGRATION_STAGE_A_FINAL.md` (2026-12-25).
  3. Function source code bodies and policy literal expressions were intentionally redacted for security.
  4. Schemas `extensions`, `graphql`, `graphql_public`, `pgbouncer`, `realtime`, and `vault` were outside the catalog export scope.
