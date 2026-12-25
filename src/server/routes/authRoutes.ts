import { Router } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import { db, recordAuditLog, slugify, uid } from '../db.ts';
import { createSupabaseServerAnonClient, getSupabaseServerConfig } from '../supabase.ts';
import { CURRENT_POLICY_VERSIONS } from '../../shared/types.ts';
import {
  clearSessionCookie,
  createSessionCookie,
  getHydratedUser,
  hashPassword,
  requireActiveMember,
  requireAuth,
  verifyPassword,
  type AuthedRequest,
} from '../auth.ts';

const router = Router();

function ensureUniqueUsername(base: string): string {
  const clean = slugify(base).replace(/-/g, '_') || 'dev';
  let candidate = clean.slice(0, 24);
  let suffix = 1;
  while (db.prepare('SELECT 1 FROM profiles WHERE username = ?').get(candidate)) {
    candidate = `${clean.slice(0, 20)}_${suffix++}`;
  }
  return candidate;
}

function createInitialUserRecords(params: {
  email: string;
  passwordHash: string | null;
  authProvider: 'google' | 'email';
  googleSub?: string | null;
  fullName?: string;
  avatarUrl?: string | null;
}): string {
  const userId = uid();
  const displayName = params.fullName?.trim() || params.email.split('@')[0];
  const username = ensureUniqueUsername(displayName);

  // Check if this is the very first user on the platform — if so, allow super_admin claim or keep as member until claimed
  db.prepare(`
    INSERT INTO users (id, email, password_hash, auth_provider, google_sub, account_state, onboarding_step)
    VALUES (?, ?, ?, ?, ?, 'onboarding_incomplete', 1)
  `).run(userId, params.email.toLowerCase(), params.passwordHash, params.authProvider, params.googleSub ?? null);

  db.prepare(`INSERT INTO user_roles (user_id, role) VALUES (?, 'member')`).run(userId);

  db.prepare(`
    INSERT INTO profiles (user_id, username, full_name, display_name, avatar_url)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, username, params.fullName || '', displayName, params.avatarUrl ?? null);

  db.prepare(`INSERT INTO user_settings (user_id) VALUES (?)`).run(userId);
  db.prepare(`INSERT INTO notification_preferences (user_id) VALUES (?)`).run(userId);

  return userId;
}

// Public platform config (safe fields only — never expose secrets or user PII)
router.get('/public/config', (_req, res) => {
  const settingsRows = db.prepare('SELECT key, value FROM platform_settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const settings: Record<string, string> = {};
  for (const r of settingsRows) settings[r.key] = r.value;

  const flagRows = db.prepare('SELECT key, enabled FROM feature_flags').all() as Array<{
    key: string;
    enabled: number;
  }>;
  const flags: Record<string, boolean> = {};
  for (const f of flagRows) flags[f.key] = Boolean(f.enabled);

  const superAdminExists = Boolean(
    db.prepare(`SELECT 1 FROM user_roles WHERE role = 'super_admin' LIMIT 1`).get(),
  );

  const googleOAuthConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
  );
  const superAdminBootstrapAvailable = Boolean(process.env.SUPER_ADMIN_BOOTSTRAP_EMAIL?.trim());
  const supabaseCfg = getSupabaseServerConfig();

  res.json({
    settings,
    flags,
    superAdminExists,
    googleOAuthConfigured,
    superAdminBootstrapAvailable,
    supabaseConfigured: supabaseCfg.configured,
    policyVersions: CURRENT_POLICY_VERSIONS,
  });
});

// Public institutions & programmes (needed during onboarding and settings)
router.get('/institutions', (_req, res) => {
  const institutions = db
    .prepare('SELECT * FROM institutions WHERE is_active = 1 ORDER BY name ASC')
    .all();
  const programmes = db
    .prepare('SELECT * FROM programmes WHERE is_active = 1 ORDER BY name ASC')
    .all();
  res.json({ institutions, programmes });
});

// Public / authenticated skills directory
router.get('/skills', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const categoryId = String(req.query.categoryId || '').trim();
  const categories = db
    .prepare('SELECT * FROM skill_categories ORDER BY sort_order ASC, name ASC')
    .all();

  let sql = `
    SELECT s.id, s.category_id, sc.name as category_name, s.name, s.slug, s.is_active
    FROM skills s
    JOIN skill_categories sc ON sc.id = s.category_id
    WHERE s.is_active = 1
  `;
  const params: string[] = [];
  if (categoryId) {
    sql += ' AND s.category_id = ?';
    params.push(categoryId);
  }
  if (q) {
    sql += ' AND (LOWER(s.name) LIKE ? OR LOWER(sc.name) LIKE ?)';
    params.push(`%${q}%`, `%${q}%`);
  }
  sql += ' ORDER BY sc.sort_order ASC, s.name ASC';

  const skills = db.prepare(sql).all(...params);
  res.json({ categories, skills });
});

// Session restoration
router.get('/auth/me', (req: AuthedRequest, res) => {
  if (!req.authUser) {
    res.json({ user: null });
    return;
  }
  res.json({ user: req.authUser });
});

// Email + Password Registration
const registerSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(100),
});

router.post('/auth/register', (req, res) => {
  const regOpen = db
    .prepare(`SELECT value FROM platform_settings WHERE key = 'registration_open'`)
    .get() as { value: string } | undefined;
  if (regOpen?.value === 'false') {
    res.status(403).json({ error: 'New user registrations are currently paused by administrators.' });
    return;
  }

  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email, full name, and password (min 8 chars).' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    // Avoid explicit enumeration details while preventing duplicate account
    res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    return;
  }

  const userId = createInitialUserRecords({
    email,
    passwordHash: hashPassword(parsed.data.password),
    authProvider: 'email',
    fullName: parsed.data.fullName.trim(),
  });

  createSessionCookie(res, userId);
  const user = getHydratedUser(userId);
  res.status(201).json({ user });
});

// Email + Password Sign In
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post('/auth/sign-in', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const userRow = db
    .prepare('SELECT id, password_hash, auth_provider, account_state FROM users WHERE email = ?')
    .get(email) as
    | { id: string; password_hash: string | null; auth_provider: string; account_state: string }
    | undefined;

  if (!userRow || !userRow.password_hash || !verifyPassword(parsed.data.password, userRow.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (userRow.account_state === 'deactivated') {
    res.status(403).json({ error: 'This account has been deactivated.' });
    return;
  }

  createSessionCookie(res, userRow.id);
  const user = getHydratedUser(userRow.id);
  res.json({ user });
});

// Real Google OAuth 2.0 Initiation (when GOOGLE_CLIENT_ID is configured)
router.get('/auth/google/url', (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const appUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) {
    res.json({ configured: false });
    return;
  }
  const state = crypto.randomBytes(24).toString('hex');
  res.cookie('devguild_oauth_state', state, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 600_000,
    path: '/',
  });
  const redirectUri = `${appUrl.replace(/\/$/, '')}/auth/callback`;
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', state);
  res.json({ configured: true, url: url.toString() });
});

// Real Google OAuth Callback Exchange (strictly verifies authorization code — no mock bypass)
const googleCallbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().optional(),
});

router.post('/auth/google/callback', async (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    res.status(503).json({
      code: 'GOOGLE_NOT_CONFIGURED',
      error:
        'Google OAuth is not configured on this server. Configure Supabase Google OAuth (recommended) or server GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET credentials.',
    });
    return;
  }

  const parsed = googleCallbackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Missing or invalid Google authorization code.' });
    return;
  }

  // Validate CSRF state parameter against HttpOnly cookie
  const cookieHeader = String(req.headers.cookie || '');
  const stateMatch = cookieHeader.match(/(?:^|;\s*)devguild_oauth_state=([^;]+)/);
  const expectedState = stateMatch ? decodeURIComponent(stateMatch[1]) : '';
  if (!expectedState || !parsed.data.state || expectedState !== parsed.data.state) {
    res.status(403).json({ error: 'Invalid or missing OAuth state parameter. Please restart sign-in.' });
    return;
  }

  let email = '';
  let fullName = '';
  let googleSub: string | null = null;
  let avatarUrl: string | null = null;

  const appUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  const redirectUri = `${appUrl.replace(/\/$/, '')}/auth/callback`;
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: parsed.data.code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenRes.ok) {
    res.status(401).json({ error: 'Google token exchange failed. Verify your redirect URI and OAuth credentials.' });
    return;
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    res.status(401).json({ error: 'Google did not return an access token.' });
    return;
  }
  const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  if (!profileRes.ok) {
    res.status(401).json({ error: 'Failed to retrieve Google profile information.' });
    return;
  }
  const gProfile = (await profileRes.json()) as {
    sub: string;
    email: string;
    name?: string;
    picture?: string;
  };
  email = gProfile.email.toLowerCase();
  fullName = gProfile.name || email.split('@')[0];
  googleSub = gProfile.sub;
  avatarUrl = gProfile.picture ?? null;

  let existing = db
    .prepare('SELECT id, account_state FROM users WHERE email = ?')
    .get(email) as { id: string; account_state: string } | undefined;

  let userId: string;
  if (existing) {
    if (existing.account_state === 'deactivated') {
      res.status(403).json({ error: 'This account has been deactivated.' });
      return;
    }
    userId = existing.id;
  } else {
    const regOpen = db
      .prepare(`SELECT value FROM platform_settings WHERE key = 'registration_open'`)
      .get() as { value: string } | undefined;
    if (regOpen?.value === 'false') {
      res.status(403).json({ error: 'New user registrations are currently paused.' });
      return;
    }
    userId = createInitialUserRecords({
      email,
      passwordHash: null,
      authProvider: 'google',
      googleSub,
      fullName,
      avatarUrl,
    });
  }

  createSessionCookie(res, userId);
  const user = getHydratedUser(userId);
  res.json({ user });
});

// One-time owner-only bootstrap. The allowlisted address is configured server-side.
router.post('/auth/claim-super-admin', requireActiveMember, (req: AuthedRequest, res) => {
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

  let claimed = false;
  try {
    db.exec('BEGIN IMMEDIATE');
    const existingAdmin = db.prepare(`SELECT 1 FROM user_roles WHERE role = 'super_admin' LIMIT 1`).get();
    if (!existingAdmin) {
      const update = db.prepare(`
        UPDATE user_roles
        SET role = 'super_admin', assigned_by = ?, updated_at = datetime('now')
        WHERE user_id = ? AND role = 'member'
      `).run(user.id, user.id);
      claimed = Number(update.changes) === 1;
    }
    db.exec('COMMIT');
  } catch {
    try { db.exec('ROLLBACK'); } catch { /* transaction already closed */ }
    res.status(409).json({ error: 'Administrator setup could not be completed. Please retry or contact support.' });
    return;
  }
  if (!claimed) {
    res.status(403).json({ error: 'A Super Administrator is already configured for this platform.' });
    return;
  }
  recordAuditLog(user.id, 'SUPER_ADMIN_BOOTSTRAPPED', 'user', user.id, { email: user.email });

  res.json({ user: getHydratedUser(user.id) });
});

// Sign Out
router.post('/auth/sign-out', (req: AuthedRequest, res) => {
  clearSessionCookie(res, req.sessionToken);
  res.json({ ok: true });
});

// Update password / account access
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

  const row = db
    .prepare('SELECT password_hash FROM users WHERE id = ?')
    .get(req.authUser!.id) as { password_hash: string | null } | undefined;

  if (req.authUser!.authProvider !== 'email') {
    res.status(400).json({ error: 'Passwords for Google-authenticated accounts are managed by Google.' });
    return;
  }

  if (req.supabaseAccessToken) {
    if (!parsed.data.currentPassword) {
      res.status(400).json({ error: 'Enter your current password to verify this change.' });
      return;
    }
    const client = createSupabaseServerAnonClient();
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
    const { error: updateError } = await client.auth.updateUser({ password: parsed.data.newPassword });
    if (updateError) {
      res.status(400).json({ error: 'Supabase could not update the password. Please try again.' });
      return;
    }
  }

  if (row?.password_hash) {
    if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
  }

  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
    hashPassword(parsed.data.newPassword),
    req.authUser!.id,
  );
  res.json({ ok: true });
});

// Deactivate own account
router.post('/auth/deactivate', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  db.prepare(`UPDATE users SET account_state = 'deactivated', updated_at = datetime('now') WHERE id = ?`).run(userId);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  recordAuditLog(userId, 'USER_SELF_DEACTIVATED', 'user', userId, {});
  clearSessionCookie(res, req.sessionToken);
  res.json({ ok: true });
});

export default router;
