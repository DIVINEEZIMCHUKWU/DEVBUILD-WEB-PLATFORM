# DEVBUILD — Super Admin Dashboard Audit (Stage A)

- **Generated:** 2026-12-25
- **Intended Super Admin Email:** `azudiarutony@gmail.com`
- **Scope:** Root-cause analysis of why the Super Admin Dashboard fails to open or function correctly in Google AI Studio and production. Read-only audit — no runtime code was modified in Stage A.

---

## Executive Summary: Why the Super Admin Dashboard Fails to Open

There are **seven compounding root causes** preventing `/admin/super` and `/admin/*` from opening and functioning reliably in Google AI Studio:

1. **First-run Super Admin creation is hard-blocked outside `http://localhost`:**
   `src/server/routes/adminRoutes.ts:46-58` (`isLocalSuperAdminBootstrapRequest`) rejects any request unless `APP_URL` uses `http:` **and** the hostname is `localhost`, `127.0.0.1`, or `[::1]`. In Google AI Studio (`https://ais-dev-...run.app` and `https://ais-pre-...run.app`), first-run Super Admin setup **always returns `401 Unauthorized`**.
2. **Ephemeral SQLite wiped the Super Admin account on container restart:**
   Inspecting the current AI Studio container's `data/devguild.db` confirmed **`users: 0`**, **`user_roles: 0`**, **`super_admin_mfa: 0`**, **`super_admin_mfa_recovery_codes: 0`** — only the 7 auto-seeded reference tables survived. `/api/public/config` returns `"superAdminExists": false`.
3. **Authoritative role checks read SQLite instead of Supabase:**
   - `src/server/auth.ts:542-545` (`requireRole`) queries **SQLite** `user_roles`, ignoring Supabase `public.user_roles`.
   - `src/client/AuthContext.tsx:62-72` (`hydrateSupabaseSessionUser`) calls `/api/auth/me` which overrides the Supabase user's role with SQLite's `user_roles`.
   - Even once `azudiarutony@gmail.com` is promoted to `super_admin` in Supabase, the Express server will continue returning `member` until Stage C switches role hydration to Supabase.
4. **In Supabase itself, `azudiarutony@gmail.com` is still `member`:**
   Per `docs/SUPABASE_MIGRATION_STAGE_A_FINAL.md`, a matching Supabase Auth identity exists for the Super Admin account, but `public.user_roles.role` is still `member` and no identity mapping write has been performed.
5. **Super Admin login uses a separate SQLite password instead of Supabase Auth:**
   `POST /api/admin/super-login` (`adminRoutes.ts:184-297`) checks `process.env.SUPER_ADMIN_BOOTSTRAP_EMAIL` and verifies a local SQLite `users.password_hash` via `scrypt`, completely bypassing Supabase Auth. Worse, `SuperAdminLoginPage` (`AdminPages.tsx:401`) calls `supabase.auth.signOut()` after login!
6. **Mandatory TOTP MFA gate blocks every `/api/admin/*` route without an enrollment path if `super_admin` isn't signed into SQLite:**
   `requireMfaEnrolled` (`adminRoutes.ts:24-35`) returns `403 { code: 'MFA_SETUP_REQUIRED' }` on every admin endpoint until SQLite `super_admin_mfa.enabled_at` is non-null. Because the AI Studio container's SQLite resets on boot, MFA state is wiped every restart.
7. **Missing Supabase tables break every Admin Dashboard endpoint once migrated:**
   Live Supabase `public` has only 12 tables. The Admin Overview, Super Dashboard, Projects, Discussions, Reports, Moderation, Showcase, Analytics, Knowledge Base, Audit Logs, Settings, and Feature Flags endpoints reference **43 tables that do not yet exist in Supabase**.

---

## Route & Guard Audit

| Route | Component | Frontend Guard | Backend Endpoints Called | Current Failure Mode |
|---|---|---|---|---|
| `/admin/super` | `SuperAdminEntryPage` | None (renders `SuperAdminLoginPage` unless `user.role === 'super_admin'`) | `POST /api/admin/super-login`, `GET /api/admin/super-mfa/status`, `POST /api/admin/super-mfa/setup`, `POST /api/admin/super-mfa/verify`, `GET /api/admin/super-dashboard` | `super-login` returns `401` on `https://` AI Studio origins; SQLite has 0 users |
| `/admin` | `AdminOverviewPage` | `RequireStaff` (`moderator\|admin\|super_admin`) | `GET /api/admin/overview` | Redirects to `/app/dashboard` because role resolves to `member` |
| `/admin/users` | `AdminUsersPage` | `RequireStaff` | `GET /api/admin/users` | SQLite-only, `403` without SQLite role |
| `/admin/users/:id` | `AdminUserDetailPage` | `RequireStaff` | `GET /api/admin/users/:id`, `PATCH /api/admin/users/:id/state` | SQLite-only |
| `/admin/projects` | `AdminProjectsPage` | `RequireStaff` | `GET /api/admin/projects`, `PATCH/DELETE` | Table `projects` missing in Supabase |
| `/admin/discussions` | `AdminDiscussionsPage` | `RequireStaff` | `GET /api/admin/discussions` | Table `discussions` missing in Supabase |
| `/admin/moderation`, `/admin/reports` | `AdminModerationConsole` | `RequireStaff` | `GET /api/admin/reports`, `POST /api/admin/moderation/action` | Tables `reports`, `moderation_actions` missing in Supabase |
| `/admin/skills` | `AdminSkillsPage` | `RequireStaff` | `GET/POST/PATCH /api/admin/skills` | `public.skills` missing `updated_at` |
| `/admin/institutions` | `AdminInstitutionsPage` | `RequireStaff` | `GET/POST/PATCH /api/admin/institutions`, `institution-verifications/:id/decide` | `public.institution_verifications` missing `evidence_note`, `review_note` |
| `/admin/showcase` | `AdminShowcasePage` | `RequireAdmin` | `GET/PATCH/DELETE /api/admin/showcase` | Tables `showcase_entries`, `showcase_contributors` missing in Supabase |
| `/admin/analytics` | `AdminAnalyticsPage` | `RequireStaff` | `GET /api/admin/analytics`, `/export` | SQLite `strftime` syntax; needs Postgres `date_trunc` / `to_char` |
| `/admin/roles` | `AdminRolesPage` | `RequireStaff` | `PATCH /api/admin/roles/:userId` | Writes SQLite `user_roles`, not Supabase |
| `/admin/audit-logs` | `AdminAuditLogsPage` | `RequireStaff` (UI) vs `requireAdmin` (API!) | `GET /api/admin/audit-logs` | **Guard mismatch:** moderators can open page but get `403` from API; table missing in Supabase |
| `/admin/knowledge` | `AdminKnowledgePage` | `RequireStaff` | `GET/POST/PUT/DELETE /api/admin/knowledge` | Tables missing in Supabase |
| `/admin/settings` | `AdminSettingsPage` | `RequireStaff` (UI) vs `requireAdmin`/`requireSuperAdmin` (API!) | `GET/PUT /api/admin/settings` | **Guard mismatch:** moderators/admins see form they cannot save; tables missing in Supabase |

*(Additional finding: `SuperAdminDashboardPage` is exported in `src/pages/AdminPages.tsx:478` but only reachable indirectly through `/admin/super` after passing `SuperAdminMfaGate` — there is no link to `/admin/super` in `Layouts.tsx`!)*

---

## Security Findings (No Bypass Allowed)

1. **Good safeguards already present:**
   - Server-side `requireRole()` re-reads role from the DB on every request instead of trusting client state.
   - `PATCH /api/admin/roles/:userId` enforces that only `super_admin` can grant/revoke `admin` or `super_admin`, and prevents self-demotion.
   - `super_admin_mfa` secrets are encrypted with AES-256-GCM using `TOKEN_ENCRYPTION_KEY`, and recovery codes are SHA-256 hashed.
   - `GET /api/admin/super-dashboard` returns aggregate counts only for private conversations (never private message bodies).
2. **Gaps to fix in Stages C–D:**
   - Eliminate separate SQLite password auth for Super Admin — authenticate `azudiarutony@gmail.com` strictly through **Supabase Auth** (password set via Supabase invite/reset, never hardcoded in SQL or code).
   - Migrate `super_admin_mfa` and rate limiting (`superAdminLoginAttempts`, `superAdminMfaSetupAttempts` are currently in-memory `Map`s!) to persistent PostgreSQL storage / Supabase MFA (`auth.mfa_factors`).
   - Align frontend route guards (`RequireAdmin` / `RequireSuperAdmin`) with backend middleware on `/admin/audit-logs`, `/admin/settings`, and `/admin/roles`.
   - Fix `adminRoutes.ts` SQL queries that use SQLite-specific `strftime('%Y-%m-%d', ...)` and `datetime('now')` when migrating to PostgreSQL.
   - Add a clear **GitHub Integration Management** view (connection counts, webhook status, sync errors — never exposing secrets/tokens) to the Super Admin dashboard per Section 6G.

---

## Module Readiness vs Section 6 Requirements

| Super Admin Module | Current State | Supabase-Backed? | Missing Work |
|---|---|---|---|
| A. Overview | Implemented (SQLite) | No | Migrate KPIs to Supabase; add `banned`, `new registrations`, `total messages`, `pending showcase`, `github-connected accounts` |
| B. User Management | Implemented (SQLite) | No | Migrate to `public.profiles` + `public.user_roles`; add audit-logged ban/restore |
| C. Project Management | Implemented (SQLite) | No | Create `projects` & child tables in Supabase; migrate routes |
| D. Community Management | Implemented (SQLite) | No | Create discussions/comments/reactions/code_reviews/reports/moderation_actions in Supabase |
| E. Showcase Management | Implemented (SQLite) | No | Create `showcase_entries` & `showcase_contributors` in Supabase |
| F. Platform Settings | Implemented (SQLite) | No | Create `platform_settings` & `feature_flags` in Supabase; restrict UI to `super_admin` |
| G. GitHub Management | **Not yet built in Admin UI** | No | Create tables + add admin read-only status panel (no secrets/tokens) |
| H. AI Assistant Management | Implemented (`/admin/knowledge`, SQLite) | No | Create KB + version + log tables in Supabase; migrate routes |
| I. Audit Logs | Implemented (SQLite) | No | Create append-only `audit_logs` in Supabase; align UI guard |
| J. Super Admin Security | SQLite TOTP + in-memory rate limit | No | Transition to Supabase Auth + persistent MFA/audit logs |

---

## Canonical Super Admin Promotion Process (Safe & Passwordless in SQL)

1. Verify `azudiarutony@gmail.com` exists in Supabase `auth.users` (do **not** create a duplicate identity and do **not** insert a password in SQL).
2. Run `supabase/consolidation/SUPABASE_SUPER_ADMIN_SETUP.sql` in the Supabase SQL Editor after reviewing Stage A & B. It looks up the existing `auth.users.id` by email, ensures the `public.profiles` row exists and is `active`, sets `public.user_roles.role = 'super_admin'`, and inserts a persistent `SUPER_ADMIN_ROLE_PROMOTED` audit log row.
3. Have the owner set/confirm their password via **Supabase Auth** (reset link or Google OAuth sign-in).
4. In Stage C/D, switch Express auth (`attachAuth`, `requireRole`, `/api/auth/me`) to read `public.user_roles` from Supabase so the Super Admin dashboard opens directly on Google AI Studio and production.
