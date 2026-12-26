import { Router } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import { recordAuditLog, requireSupabaseAdmin, slugify } from '../helpers.ts';
import {
  createSupabaseServerAdminClient,
  createSupabaseServerAnonClient,
  getSupabaseServerConfig,
} from '../supabase.ts';
import { CURRENT_POLICY_VERSIONS } from '../../shared/types.ts';
import {
  clearSessionCookie,
  getAuthCookieOptions,
  getHydratedUser,
  requireActiveMember,
  requireAuth,
  setSupabaseSessionCookie,
  type AuthedRequest,
} from '../auth.ts';

const router = Router();

async function ensureUniqueUsername(base: string, userId: string): Promise<string> {
  const adminSb = createSupabaseServerAdminClient();
  const clean = slugify(base).replace(/-/g, '_').slice(0, 18) || 'dev';
  const suffix = userId.replace(/-/g, '').slice(0, 6).toLowerCase();
  let candidate = `${clean}_${suffix}`;
  if (!adminSb) return candidate;

  for (let i = 1; i <= 10; i++) {
    const { data } = await adminSb.from('profiles').select('user_id').eq('username', candidate).maybeSingle();
    if (!data) return candidate;
    candidate = `${clean.slice(0, 14)}_${suffix}_${i}`;
  }
  return `${clean.slice(0, 10)}_${suffix}_${Date.now().toString(36).slice(-4)}`;
}

async function ensureInitialSupabaseUserRecords(params: {
  userId: string;
  email: string;
  fullName?: string;
  avatarUrl?: string | null;
}): Promise<void> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) return;

  const { data: existingProfile } = await adminSb
    .from('profiles')
    .select('user_id')
    .eq('user_id', params.userId)
    .maybeSingle();

  if (!existingProfile) {
    const displayName = params.fullName?.trim() || params.email.split('@')[0] || 'Developer';
    const username = await ensureUniqueUsername(displayName, params.userId);
    await adminSb.from('profiles').insert({
      user_id: params.userId,
      email: params.email.trim().toLowerCase(),
      username,
      full_name: params.fullName?.trim() || '',
      display_name: displayName,
      avatar_url: params.avatarUrl ?? null,
      is_independent: true,
      account_state: 'onboarding_incomplete',
      onboarding_step: 1,
    });
  }

  const [roleRow, settingsRow, notifRow] = await Promise.all([
    adminSb.from('user_roles').select('user_id').eq('user_id', params.userId).maybeSingle(),
    adminSb.from('user_settings').select('user_id').eq('user_id', params.userId).maybeSingle(),
    adminSb.from('notification_preferences').select('user_id').eq('user_id', params.userId).maybeSingle(),
  ]);

  const ops: PromiseLike<unknown>[] = [];
  if (!roleRow.data) ops.push(adminSb.from('user_roles').insert({ user_id: params.userId, role: 'member' }));
  if (!settingsRow.data) ops.push(adminSb.from('user_settings').insert({ user_id: params.userId }));
  if (!notifRow.data) ops.push(adminSb.from('notification_preferences').insert({ user_id: params.userId }));
  if (ops.length > 0) await Promise.all(ops);
}

// Public platform config (safe fields only — never expose secrets or user PII)
router.get('/public/config', async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [settingsRes, flagsRes, saRes] = await Promise.all([
      adminSb.from('platform_settings').select('key, value'),
      adminSb.from('feature_flags').select('key, enabled'),
      adminSb.from('user_roles').select('user_id').eq('role', 'super_admin').limit(1),
    ]);

    if (settingsRes.error || flagsRes.error || saRes.error) {
      console.error(
        '[DEVBUILD Public Config] Supabase query failed:',
        settingsRes.error?.message || flagsRes.error?.message || saRes.error?.message,
      );
      res.status(500).json({ error: 'Unable to load platform configuration.' });
      return;
    }

    const settings: Record<string, string> = {};
    for (const s of settingsRes.data || []) settings[String(s.key)] = String(s.value);

    const flags: Record<string, boolean> = {};
    for (const f of flagsRes.data || []) flags[String(f.key)] = Boolean(f.enabled);

    const superAdminExists = Boolean(saRes.data && saRes.data.length > 0);
    const supabaseCfg = getSupabaseServerConfig();
    const googleOAuthConfigured = Boolean(
      (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) || supabaseCfg.configured,
    );
    const superAdminBootstrapAvailable = Boolean(process.env.SUPER_ADMIN_BOOTSTRAP_EMAIL?.trim());

    res.json({
      settings,
      flags,
      superAdminExists,
      googleOAuthConfigured,
      superAdminBootstrapAvailable,
      supabaseConfigured: supabaseCfg.configured,
      policyVersions: CURRENT_POLICY_VERSIONS,
    });
  } catch (err) {
    console.error('[DEVBUILD Public Config] Unexpected error:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Unable to load platform configuration.' });
  }
});

// Public institutions & programmes (needed during onboarding and settings)
router.get('/institutions', async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [instRes, progRes] = await Promise.all([
      adminSb.from('institutions').select('*').eq('is_active', true).order('name', { ascending: true }),
      adminSb.from('programmes').select('*').eq('is_active', true).order('name', { ascending: true }),
    ]);

    if (instRes.error || progRes.error) {
      console.error('[DEVBUILD Institutions] Query failed:', instRes.error?.message || progRes.error?.message);
      res.status(500).json({ error: 'Unable to load institutions.' });
      return;
    }

    res.json({
      institutions: instRes.data || [],
      programmes: progRes.data || [],
    });
  } catch (err) {
    console.error('[DEVBUILD Institutions] Unexpected error:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Unable to load institutions.' });
  }
});

// Public / authenticated skills directory
router.get('/skills', async (req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const categoryId = String(req.query.categoryId || '').trim();

    const [catRes, skillRes] = await Promise.all([
      adminSb
        .from('skill_categories')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      adminSb.from('skills').select('id, category_id, name, slug, is_active').eq('is_active', true),
    ]);

    if (catRes.error || skillRes.error) {
      console.error('[DEVBUILD Skills] Query failed:', catRes.error?.message || skillRes.error?.message);
      res.status(500).json({ error: 'Unable to load skills.' });
      return;
    }

    const categories = catRes.data || [];
    const catMap = new Map(
      categories.map((c) => [
        String(c.id),
        { name: String(c.name), sortOrder: Number(c.sort_order || 0) },
      ]),
    );

    const skills = (skillRes.data || [])
      .map((s) => {
        const cat = catMap.get(String(s.category_id));
        if (!cat) return null;
        return {
          id: String(s.id),
          category_id: String(s.category_id),
          category_name: cat.name,
          name: String(s.name),
          slug: String(s.slug),
          is_active: Boolean(s.is_active),
          _sort: cat.sortOrder,
        };
      })
      .filter((s): s is NonNullable<typeof s> => Boolean(s))
      .filter((s) => (!categoryId || s.category_id === categoryId))
      .filter(
        (s) =>
          !q || s.name.toLowerCase().includes(q) || s.category_name.toLowerCase().includes(q),
      )
      .sort((a, b) => a._sort - b._sort || a.name.localeCompare(b.name))
      .map(({ _sort: _ignored, ...rest }) => rest);

    res.json({ categories, skills });
  } catch (err) {
    console.error('[DEVBUILD Skills] Unexpected error:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Unable to load skills.' });
  }
});

// Session restoration
router.get('/auth/me', (req: AuthedRequest, res) => {
  if (!req.authUser) {
    res.json({ user: null });
    return;
  }
  res.json({ user: req.authUser });
});

<<<<<<< HEAD
// Persist a verified Supabase OAuth session in the same-origin HttpOnly cookie
// used by Express. The bearer token is verified by attachAuth before this route.
router.post('/auth/session', requireAuth, (req: AuthedRequest, res) => {
  if (!req.supabaseAccessToken) {
    res.status(401).json({ error: 'A verified Supabase Auth session is required.' });
    return;
  }
  setSupabaseSessionCookie(res, req.supabaseAccessToken, req);
=======
// Sync a verified Supabase Auth Bearer token into the HttpOnly server session cookie
router.post('/auth/session', requireAuth, (req: AuthedRequest, res) => {
  if (req.supabaseAccessToken) {
    setSupabaseSessionCookie(res, req.supabaseAccessToken, req);
  }
>>>>>>> 55d63e09b01ee486cf68d2e6287712fb2140e7ab
  res.json({ user: req.authUser });
});

// Email + Password Registration (Supabase Auth)
const registerSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(100),
});

router.post('/auth/register', async (req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  const sbAnon = createSupabaseServerAnonClient();
  if (!adminSb) return;
  if (!sbAnon) {
    res.status(503).json({ error: 'Supabase Auth is not configured on the server.' });
    return;
  }

  const { data: regSetting } = await adminSb
    .from('platform_settings')
    .select('value')
    .eq('key', 'registration_open')
    .maybeSingle();

  if (regSetting?.value === 'false') {
    res.status(403).json({ error: 'New user registrations are currently paused by administrators.' });
    return;
  }

  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email, full name, and password (min 8 chars).' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const fullName = parsed.data.fullName.trim();

  const { data: signUpData, error: signUpErr } = await sbAnon.auth.signUp({
    email,
    password: parsed.data.password,
    options: { data: { full_name: fullName } },
  });

  if (signUpErr || !signUpData.user) {
    const msg = signUpErr?.message || 'Unable to register account.';
    const status = /already registered|already exists/i.test(msg) ? 409 : 400;
    res.status(status).json({ error: msg });
    return;
  }

  await ensureInitialSupabaseUserRecords({
    userId: signUpData.user.id,
    email,
    fullName,
  });

  if (signUpData.session?.access_token) {
    setSupabaseSessionCookie(res, signUpData.session.access_token, req);
  }

  const user = await getHydratedUser(signUpData.user.id, {
    email,
    authProvider: 'email',
    accessToken: signUpData.session?.access_token,
  });

  res.status(201).json({
    user,
    emailConfirmationRequired: !signUpData.session,
    accessToken: signUpData.session?.access_token || null,
    refreshToken: signUpData.session?.refresh_token || null,
  });
});

// Email + Password Sign In (Supabase Auth)
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post('/auth/sign-in', async (req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  const sbAnon = createSupabaseServerAnonClient();
  if (!adminSb) return;
  if (!sbAnon) {
    res.status(503).json({ error: 'Supabase Auth is not configured on the server.' });
    return;
  }

  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const { data: authData, error: authErr } = await sbAnon.auth.signInWithPassword({
    email,
    password: parsed.data.password,
  });

  if (authErr || !authData.user || !authData.session?.access_token) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  await ensureInitialSupabaseUserRecords({
    userId: authData.user.id,
    email,
    fullName: String(authData.user.user_metadata?.full_name || ''),
  });

  const user = await getHydratedUser(authData.user.id, {
    email,
    authProvider: 'email',
    accessToken: authData.session.access_token,
  });

  if (user?.accountState === 'deactivated') {
    res.status(403).json({ error: 'This account has been deactivated.' });
    return;
  }

  setSupabaseSessionCookie(res, authData.session.access_token, req);
  res.json({
    user,
    accessToken: authData.session.access_token,
    refreshToken: authData.session.refresh_token,
  });
});

// Direct Google OAuth 2.0 Initiation (optional fallback when GOOGLE_CLIENT_ID is set)
router.get('/auth/google/url', (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const appUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) {
    res.json({ configured: false });
    return;
  }
  const state = crypto.randomBytes(24).toString('hex');
  res.cookie('devguild_oauth_state', state, getAuthCookieOptions(req, 600_000));
  const redirectUri = `${appUrl.replace(/\/$/, '')}/auth/callback`;
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', state);
  res.json({ configured: true, url: url.toString() });
});

// Direct Google OAuth Callback (Supabase Auth is primary; direct endpoint requires real Google creds)
const googleCallbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().optional(),
});

router.post('/auth/google/callback', async (_req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    res.status(503).json({
      code: 'GOOGLE_NOT_CONFIGURED',
      error:
        'Use Supabase Google OAuth for sign-in (configured on the client with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).',
    });
    return;
  }

  const parsed = googleCallbackSchema.safeParse(_req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Missing or invalid Google authorization code.' });
    return;
  }

  res.status(501).json({
    error: 'Direct server-side Google OAuth exchange is deprecated. Please sign in using Supabase Auth Google OAuth.',
  });
});

// One-time owner-only bootstrap. The allowlisted address is configured server-side.
router.post('/auth/claim-super-admin', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const bootstrapEmail = (process.env.SUPER_ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
  if (!bootstrapEmail) {
    res.status(503).json({ error: 'First-run administrator setup is not configured on the server.' });
    return;
  }

  const user = req.authUser!;
  if (user.email.trim().toLowerCase() !== bootstrapEmail) {
    res.status(403).json({ error: 'This account is not authorised for first-run administrator setup.' });
    return;
  }

  const { data: existingAdmin } = await adminSb
    .from('user_roles')
    .select('user_id')
    .eq('role', 'super_admin')
    .limit(1);

  if (existingAdmin && existingAdmin.length > 0) {
    res.status(403).json({ error: 'A Super Administrator is already configured for this platform.' });
    return;
  }

  const { error: upsertErr } = await adminSb.from('user_roles').upsert(
    {
      user_id: user.id,
      role: 'super_admin',
      assigned_by: user.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );

  if (upsertErr) {
    res.status(500).json({ error: 'Administrator setup could not be completed. Please retry.' });
    return;
  }

  recordAuditLog(user.id, 'SUPER_ADMIN_BOOTSTRAPPED', 'user', user.id, { email: user.email });
  res.json({
    user: await getHydratedUser(user.id, {
      email: user.email,
      authProvider: user.authProvider,
      accessToken: req.supabaseAccessToken,
    }),
  });
});

// Sign Out
router.post('/auth/sign-out', (req: AuthedRequest, res) => {
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

// Update password / account access (Supabase Auth)
const updatePasswordSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8).max(128),
});

router.post('/auth/password', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = updatePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }

  if (req.authUser!.authProvider !== 'email') {
    res.status(400).json({ error: 'Passwords for Google-authenticated accounts are managed by Google.' });
    return;
  }

  if (!parsed.data.currentPassword) {
    res.status(400).json({ error: 'Enter your current password to verify this change.' });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  const client = createSupabaseServerAnonClient();
  if (!adminSb) return;
  if (!client) {
    res.status(503).json({ error: 'Supabase password updates are not configured on the server.' });
    return;
  }

  const { error: verifyError } = await client.auth.signInWithPassword({
    email: req.authUser!.email,
    password: parsed.data.currentPassword,
  });
  if (verifyError) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  const { error: updateError } = await adminSb.auth.admin.updateUserById(req.authUser!.id, {
    password: parsed.data.newPassword,
  });
  if (updateError) {
    res.status(400).json({ error: 'Supabase could not update the password. Please try again.' });
    return;
  }

  res.json({ ok: true });
});

// Deactivate own account (Supabase PostgreSQL)
router.post('/auth/deactivate', requireAuth, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const { error } = await adminSb
    .from('profiles')
    .update({ account_state: 'deactivated', updated_at: new Date().toISOString() })
    .eq('user_id', userId);

  if (error) {
    console.error('[DEVBUILD Deactivate] Supabase update failed:', error.message);
    res.status(500).json({ error: 'Unable to deactivate account right now.' });
    return;
  }

  recordAuditLog(userId, 'USER_SELF_DEACTIVATED', 'user', userId, {});
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

export default router;
