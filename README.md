# DevBuild

**Build Together. Grow Together.**

DevBuild is an independent developer collaboration, project-building, and engineering community platform. It helps developers, designers, students, independent professionals, and technology enthusiasts connect, form teams, manage software projects, exchange technical knowledge, conduct peer code reviews, and showcase completed work.

DevBuild is **institution-independent**. No university, school, or employer affiliation is required to join.

---

## Architecture Overview

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, React Router
- **Backend Server**: Express (`server.ts`) hosting REST API routes and the server-side Gemini Assistant endpoint
- **Production Database & Auth Target**: **Supabase** (PostgreSQL, Auth, Storage, Realtime, Row Level Security)
  - Complete SQL migrations and RLS policies live in `/supabase/migrations/`
  - Browser Supabase client: `/src/lib/supabase.ts`
  - Server Supabase client helper: `/src/server/supabase.ts`
- **Local Development Fallback**: Existing `node:sqlite` (`data/devguild.db`) backend remains intact so non-Supabase local inspection continues to work without mock data while Supabase credentials are being provisioned.

---

## Environment Variables

Copy `.env.example` to your local environment or configure secrets in your hosting platform (e.g., AI Studio Secrets).

| Variable | Visibility | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | **Server-only Secret** | Powers the homepage DevBuild Assistant (`/api/assistant/chat`). Never expose in client code. |
| `APP_URL` | Server | Public base URL of the running application (injected automatically in AI Studio). |
| `VITE_SUPABASE_URL` | Public Client | Supabase project URL for browser auth/data (safe public URL). |
| `VITE_SUPABASE_ANON_KEY` | Public Client | Supabase anon/publishable key (safe for browsers when RLS is enabled). |
| `NEXT_PUBLIC_SUPABASE_URL` | Alias (Docs) | Compatibility alias checked by server helper if `SUPABASE_URL` is unset. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Alias (Docs) | Compatibility alias checked by server helper if `SUPABASE_ANON_KEY` is unset. |
| `SUPABASE_URL` | Server | Optional explicit server-side Supabase URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only Secret** | Privileged Supabase service-role key. **Never expose in `VITE_*` variables or client bundles.** |
| `GOOGLE_CLIENT_ID` | Server (Optional) | Only needed if using direct server Google OAuth instead of Supabase Auth. |
| `GOOGLE_CLIENT_SECRET` | **Server-only Secret** (Optional) | Only needed if using direct server Google OAuth instead of Supabase Auth. |

### Why `SESSION_SECRET` Is Not Required

Earlier versions of `.env.example` listed `SESSION_SECRET`, but the server never read it:
- With **Supabase Auth**, sessions are cryptographically signed JWTs managed and refreshed by Supabase automatically.
- In the local SQLite fallback (`/src/server/auth.ts`), session cookies use cryptographically random 32-byte tokens stored as SHA-256 hashes in the database.

Therefore `SESSION_SECRET` has been removed from `.env.example`.

---

## Supabase Setup

1. Create a project in the [Supabase Dashboard](https://supabase.com/dashboard).
2. Open the **SQL Editor** (or use the Supabase CLI) and run the migrations in order:
   - `supabase/migrations/001_initial_schema.sql` — creates all normalized tables, `policy_acceptances`, indexes, auth trigger, helper functions, **Row Level Security (RLS) policies**, and storage buckets.
   - `supabase/migrations/002_seed_reference_data.sql` — seeds **only** neutral reference taxonomy (12 skill categories + skills, 14 discussion categories, default settings & feature flags). Zero fake users, zero mock projects, zero mandatory institutions.
3. In **Project Settings → API**, copy:
   - **Project URL** → set as `VITE_SUPABASE_URL` (and optionally `SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL`).
   - **anon / publishable key** → set as `VITE_SUPABASE_ANON_KEY` (and optionally `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
   - **service_role key** → set as `SUPABASE_SERVICE_ROLE_KEY` (**server environment only**).
4. Enable **Realtime** replication in Supabase for `messages`, `conversations`, `conversation_members`, and `notifications` if you want live push updates via Supabase Realtime.

---

## Google Authentication Setup

DevBuild uses **Supabase Auth Google OAuth** (`supabase.auth.signInWithOAuth({ provider: 'google' })`) with PKCE callback handling at `/auth/callback`. Fake/mock Google sign-in bypasses have been completely removed.

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create or select your project.
2. Navigate to **APIs & Services → OAuth consent screen** and configure:
   - User Type: **External** (or Internal if workspace-restricted)
   - App name: **DevBuild**
   - Support email & developer contact email
   - Scopes: `openid`, `email`, `profile`
3. Navigate to **APIs & Services → Credentials → Create Credentials → OAuth client ID**.
4. Choose **Web application**.
5. Under **Authorized JavaScript origins**, add your app origin(s), e.g.:
   - `http://localhost:3000`
   - `https://<your-production-domain>`
6. Under **Authorized redirect URIs**, add your **Supabase Auth callback URL**:
   - `https://<YOUR-SUPABASE-PROJECT-REF>.supabase.co/auth/v1/callback`
7. Copy the generated **Client ID** and **Client Secret**.
8. Open your **Supabase Dashboard → Authentication → Providers → Google**:
   - Enable the **Google** provider.
   - Paste the **Client ID** and **Client Secret** from Google Cloud Console.
   - Save changes.
9. In **Supabase Dashboard → Authentication → URL Configuration**:
   - Set **Site URL** to your application base URL (e.g., `https://<your-production-domain>`).
   - Add **Redirect URLs**:
     - `http://localhost:3000/auth/callback`
     - `https://<your-production-domain>/auth/callback`
10. Restart or redeploy the app and verify:
    - Clicking **Continue with Google** redirects to Google consent.
    - Returning to `/auth/callback` exchanges the code for a Supabase session.
    - New users are routed to `/onboarding` until all mandatory steps and versioned policy acceptances are complete.
    - Active users are routed directly to `/app/dashboard`.

---

## AI Studio Secrets Configuration (`GEMINI_API_KEY`)

The homepage **DevBuild Guide** assistant calls the Gemini API exclusively from the server (`POST /api/assistant/chat`).

1. Open **AI Studio → Secrets** (or your host's environment secret manager).
2. Add the secret key:
   - Name: `GEMINI_API_KEY`
   - Value: your Gemini API key
3. Never place `GEMINI_API_KEY` in `VITE_*` variables or client-side code.
4. When `GEMINI_API_KEY` is absent, `/api/assistant/status` returns `{ configured: false }` and the widget displays a clear unavailability notice without fabricating answers.

---

## Privacy & Security Guarantees

- **Mandatory Onboarding Enforcement**: Incomplete and suspended accounts cannot access protected member APIs or community views.
- **Active-Member Profile Visibility**: Developer profiles, directory searches, discussions, and code reviews are restricted to authenticated active members (enforced both server-side and in Supabase RLS).
- **Private Messaging Isolation**: Direct messages, group rooms, and private project chats are strictly participant-only. Administrative inspection of a reported message for safety review is restricted and audit-logged.
- **Public Showcase Boundary**: Unauthenticated visitors may browse only moderator-approved showcase projects and explicitly approved contributor display names and roles—never private profiles or emails.
- **Versioned Policy Acceptance**: Onboarding writes explicit rows into `policy_acceptances` (`user_id`, `policy_type`, `policy_version`, `accepted_at`) so updated versions of the Terms, Privacy Policy, or 14-section Community Guidelines can require renewed acceptance.
