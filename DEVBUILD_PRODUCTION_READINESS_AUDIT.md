# DEVBUILD — Production Readiness Audit (Stage A)

- **Generated:** 2026-12-25
- **Scope:** End-to-end architecture, persistence, multi-instance reliability, security, OAuth, storage, realtime, and Google AI Studio deployment verification.
- **Verdict:** **NOT YET PRODUCTION-READY** — blocked primarily by SQLite dependency (338 server references, 43 missing Supabase tables), process-local realtime/state, and ephemeral AI Studio container storage.

---

## Live AI Studio Runtime Check (Verified 2026-12-25)

| Check | Result | Notes |
|---|---|---|
| `GET /api/public/config` | HTTP 200 | `platform_name: "DEVBUILD"`, `supabaseConfigured: true`, `googleOAuthConfigured: true`, `superAdminExists: false`, `superAdminBootstrapAvailable: true` |
| `GET /api/github/status` | HTTP 200 | `configured: true`, `webhookConfigured: true`, `encryptionKeyConfigured: true`, callback `https://ais-dev-yove2os2iuikqggavjfnzx-342076804043.europe-west2.run.app/api/github/callback` |
| `GET /api/assistant/status` | HTTP 200 | `configured: true`, `publishedArticles: 25` |
| Local SQLite `data/devguild.db` | **Wiped to seed state** | 57 tables, only 7 reference tables populated (`0` users, `0` projects, `0` messages, `0` MFA rows) |
| Shell env vars vs server process | **Important difference** | AI Studio injects secrets into the running app process (`supabaseConfigured: true`, GitHub `configured: true`), not into raw bash subshells |

---

## Production Blockers

| # | Blocker | Severity | Evidence | Resolution Stage |
|---|---|---|---|---|
| 1 | **Persistent data stored in ephemeral SQLite** | Critical | 338 `db.prepare`/`db.exec`/`db.transaction` calls across 11 server files; container restart wiped all non-seed records | Stages B, C, D, G |
| 2 | **43 application tables missing in live Supabase `public`** | Critical | Only 12 tables exist in live Supabase (`docs/SUPABASE_MIGRATION_STAGE_A_FINAL.md`) | Stage B |
| 3 | **3 schema column mismatches** | High | `institution_verifications` (`evidence_note`, `review_note` vs `notes`), `skills.updated_at`, `showcase_entries.review_note` vs `review_notes` | Stage B |
| 4 | **Super Admin broken on HTTPS AI Studio origins** | Critical | `isLocalSuperAdminBootstrapRequest()` blocks non-`http://localhost`; `requireRole()` reads SQLite instead of Supabase | Stages B, C, D |
| 5 | **Process-local WebSocket server (`src/server/realtime.ts`)** | High | Uses in-memory `Map<string, Set<AuthedSocket>>` and only authenticates SQLite `devguild_session` cookie (rejects Supabase JWTs with `4001`); fails across multiple Cloud Run instances | Stage C (move to Supabase Realtime channels) |
| 6 | **Process-local security state (`Map`s)** | Medium | `pendingStates` in `githubRoutes.ts`, `superAdminLoginAttempts` / `superAdminMfaSetupAttempts` in `adminRoutes.ts`, `requestBuckets` in `assistantRoutes.ts` are in-memory | Stage C (HMAC stateless OAuth state already partially mitigated; persist rate-limit/lockout state in Postgres or edge gateway) |
| 7 | **Mixed upload storage** | Medium | Avatars have `src/server/avatarStorage.ts` (private `avatars` bucket), but `project_attachments`, `message_attachments`, `showcase_entries.images`, and legacy `uploaded_assets` still need Supabase Storage buckets (`project-covers`, `showcase-images`, `message-attachments`) | Stages B, E |
| 8 | **SQLite-specific SQL syntax across routes** | High | Uses `datetime('now')`, `strftime('%Y-%m-%d', ...)`, `INSERT OR IGNORE`, `1`/`0` booleans, `JSON` stored as `TEXT` | Stage C |
| 9 | **Mixed brand/placeholder text** | Low | Minor `DevBuild` casing in `src/App.tsx` lines 88–89 and `server.ts` log; zero `MIVA` references in active UI | Stage E |
| 10 | **Missing `SUPER_ADMIN_MFA` / Auth unification** | High | Separate SQLite password auth for `/admin/super` instead of unified Supabase Auth + persistent MFA | Stages C, D |

---

## SQLite Call-Site Inventory (338 Total Static References)

| Server File | References | Primary Domain |
|---|---:|---|
| `src/server/routes/adminRoutes.ts` | 121 | Super Admin, users, projects, reports, moderation, showcase, settings, KB, audit logs, MFA |
| `src/server/routes/projectRoutes.ts` | 33 | Projects, applications, members, tasks, milestones, comments, updates, bookmarks |
| `src/server/routes/messagingRoutes.ts` | 30 | Conversations, messages, receipts, mutes, notifications |
| `src/server/routes/memberRoutes.ts` | 28 | Profiles, settings, skills, verification, discovery, avatar upload |
| `src/server/routes/communityRoutes.ts` | 28 | Discussions, comments, reactions, bookmarks, code reviews, reports |
| `src/server/routes/onboardingRoutes.ts` | 21 | Onboarding steps, institution/skill selection, activation |
| `src/server/db.ts` | 20 | Schema init & startup seeders |
| `src/server/routes/authRoutes.ts` | 19 | Public config, institutions, skills, auth/me, register/login/logout |
| `src/server/routes/githubRoutes.ts` | 14 | GitHub OAuth connections, repos, activity, invites, webhooks |
| `src/server/auth.ts` | 10 | Session lookup, Supabase user mirroring, `requireRole` |
| `src/server/routes/assistantRoutes.ts` | 3 | Verified KB lookup & query/feedback logs |
| `server.ts` / `realtime.ts` / `supabase.ts` / `avatarStorage.ts` | 0 *(note: `realtime.ts` imports `db` and calls `db.prepare`)* | Entry point, WS, Supabase clients, avatar Storage |

---

## OAuth & Environment Variable Separation Check

| Integration | Callback Endpoint | Auth Provider | Secret Exposure Check |
|---|---|---|---|
| **Google Sign-In** | `<origin>/auth/callback` (SPA route) | Supabase Auth | Browser uses `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` (publishable only) |
| **GitHub Integration** | `<APP_URL>/api/github/callback` (Express server route) | GitHub OAuth App | `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, `TOKEN_ENCRYPTION_KEY` strictly server-side |
| **GitHub Webhooks** | `<APP_URL>/api/github/webhook` (raw body before `express.json` & CSRF) | HMAC-SHA256 | Fails closed when secret missing; uses `crypto.timingSafeEqual` |
| **AI Assistant** | Server-side `/api/assistant/chat` | Gemini Interactions API | `GEMINI_API_KEY` strictly server-side |

- **Production Callback URLs:**
  - Development preview: `https://ais-dev-yove2os2iuikqggavjfnzx-342076804043.europe-west2.run.app/api/github/callback`
  - Shared/deployed preview: `https://ais-pre-yove2os2iuikqggavjfnzx-342076804043.europe-west2.run.app/api/github/callback`
  - Neither depends on `localhost` when `APP_URL` is set.

---

## Production Security Checklist (Current Status)

- [x] Private secrets kept server-side (`SUPABASE_SERVICE_ROLE_KEY`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, `TOKEN_ENCRYPTION_KEY`, `GEMINI_API_KEY`)
- [x] Parameterized SQL queries across server routes
- [x] AES-256-GCM encryption for GitHub tokens and TOTP secrets
- [x] Raw-body HMAC-SHA256 webhook verification with `timingSafeEqual`
- [x] CSRF verification (`verifyCsrf`) for cookie-authenticated mutations
- [x] Private `avatars` Storage bucket design with owner-folder RLS (`supabase/manual/007_private_avatar_storage.sql`)
- [ ] All 43 missing Supabase tables deployed with RLS & `service_role` grants
- [ ] `requireRole()` and `/api/auth/me` reading from Supabase `public.user_roles`
- [ ] Unified Supabase Auth login for Super Admin (`azudiarutony@gmail.com`)
- [ ] Persistent multi-instance rate limiting & Supabase Realtime replacing process-local WebSocket `Map`
- [ ] Storage buckets `project-covers`, `showcase-images`, `message-attachments` provisioned & tested
- [ ] Full 30-scenario QA test matrix executed against live Supabase after Stage C–E

---

## Recommended Rollout Sequence

1. **Review** the 8 generated SQL scripts in `supabase/consolidation/`.
2. **Stage B:** Execute scripts 1–8 in order in Supabase SQL Editor (additive & idempotent — zero destructive drops).
3. **Stage C:** Convert Express server modules to async Supabase PostgreSQL operations (starting with `auth.ts`, `authRoutes.ts`, `adminRoutes.ts`, then `onboarding`/`member`, `project`, `messaging`, `community`, `github`, `assistant`) + migrate realtime to Supabase Realtime channels.
4. **Stage D:** Complete Super Admin reconstruction (`azudiarutony@gmail.com`, GitHub Management panel, aligned route guards, persistent audit logs).
5. **Stage E–F:** Verify all user/admin flows & execute the 30-scenario test matrix.
6. **Stage G:** Archive backup and retire SQLite only after 100% parity is verified.
