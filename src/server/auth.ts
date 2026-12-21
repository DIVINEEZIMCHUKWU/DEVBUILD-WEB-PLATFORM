import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { db, slugify, uid } from './db.ts';
import {
  createSupabaseServerAnonClient,
  createSupabaseServerUserClient,
  getSupabaseServerConfig,
} from './supabase.ts';
import type { AccountState, AuthenticatedUser, PlatformRole, UserProfile } from '../shared/types.ts';

export const SESSION_COOKIE_NAME = 'devguild_session';
const SESSION_TTL_DAYS = 14;

export interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
  sessionToken?: string;
  supabaseUser?: SupabaseUser;
  supabaseAccessToken?: string;
  authErrorCode?: 'SESSION_EXPIRED' | 'AUTH_NOT_CONFIGURED' | 'ACCOUNT_EMAIL_CONFLICT';
  authErrorMessage?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, originalHex] = storedHash.split(':');
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

export function createSessionCookie(res: Response, userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400 * 1000).toISOString();

  db.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(uid(), userId, tokenHash, expiresAt);

  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: SESSION_TTL_DAYS * 86400 * 1000,
    path: '/',
  });

  return rawToken;
}

export function clearSessionCookie(res: Response, rawToken?: string): void {
  if (rawToken) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(rawToken));
  }
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

export function getHydratedUser(userId: string): AuthenticatedUser | null {
  const userRow = db
    .prepare(
      `SELECT u.id, u.email, u.account_state, u.auth_provider, u.onboarding_step, COALESCE(r.role, 'member') as role
       FROM users u
       LEFT JOIN user_roles r ON r.user_id = u.id
       WHERE u.id = ?`,
    )
    .get(userId) as
    | {
        id: string;
        email: string;
        account_state: AccountState;
        auth_provider: 'google' | 'email';
        onboarding_step: number;
        role: PlatformRole;
      }
    | undefined;

  if (!userRow) return null;

  const profileRow = db
    .prepare(
      `SELECT p.*, i.name as institution_name, pr.name as programme_name,
              s.show_location, s.show_institution, s.show_links, s.allow_direct_messages,
              (SELECT status FROM institution_verifications iv WHERE iv.user_id = p.user_id ORDER BY iv.created_at DESC LIMIT 1) as verification_status
       FROM profiles p
       LEFT JOIN institutions i ON i.id = p.institution_id
       LEFT JOIN programmes pr ON pr.id = p.programme_id
       LEFT JOIN user_settings s ON s.user_id = p.user_id
       WHERE p.user_id = ?`,
    )
    .get(userId) as Record<string, unknown> | undefined;

  let profile: UserProfile | null = null;
  if (profileRow) {
    const skills = db
      .prepare(
        `SELECT ps.skill_id, sk.name as skill_name, sc.name as category_name, ps.proficiency, ps.experience_type
         FROM profile_skills ps
         JOIN skills sk ON sk.id = ps.skill_id
         JOIN skill_categories sc ON sc.id = sk.category_id
         WHERE ps.user_id = ?
         ORDER BY sc.sort_order, sk.name`,
      )
      .all(userId) as Array<{
      skill_id: string;
      skill_name: string;
      category_name: string;
      proficiency: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
      experience_type: 'practical' | 'learning';
    }>;

    profile = {
      userId: String(profileRow.user_id),
      username: String(profileRow.username),
      fullName: String(profileRow.full_name || ''),
      displayName: String(profileRow.display_name || ''),
      avatarUrl: (profileRow.avatar_url as string | null) ?? null,
      country: String(profileRow.country || ''),
      city: String(profileRow.city || ''),
      bio: String(profileRow.bio || ''),
      isIndependent: Boolean(profileRow.is_independent),
      institutionId: (profileRow.institution_id as string | null) ?? null,
      institutionName: (profileRow.institution_name as string | null) ?? null,
      programmeId: (profileRow.programme_id as string | null) ?? null,
      programmeName: (profileRow.programme_name as string | null) ?? null,
      academicLevel: String(profileRow.academic_level || ''),
      experienceLevel: String(profileRow.experience_level || ''),
      specialisation: String(profileRow.specialisation || ''),
      areasOfInterest: safeJsonArray(profileRow.areas_of_interest as string),
      githubUrl: String(profileRow.github_url || ''),
      linkedinUrl: String(profileRow.linkedin_url || ''),
      portfolioUrl: String(profileRow.portfolio_url || ''),
      preferredCategories: safeJsonArray(profileRow.preferred_categories as string),
      availability: String(profileRow.availability || ''),
      collaborationArrangement: String(profileRow.collaboration_arrangement || ''),
      projectIntent: (profileRow.project_intent as 'join' | 'lead' | 'both') || 'both',
      professionalInterests: safeJsonArray(profileRow.professional_interests as string),
      achievements: safeJsonArray(profileRow.achievements as string),
      institutionVerified: Boolean(profileRow.institution_verified),
      verificationStatus:
        (profileRow.verification_status as 'unverified' | 'pending' | 'verified' | 'rejected') ||
        (profileRow.institution_verified ? 'verified' : 'unverified'),
      showLocation: profileRow.show_location === undefined ? true : Boolean(profileRow.show_location),
      showInstitution: profileRow.show_institution === undefined ? true : Boolean(profileRow.show_institution),
      showLinks: profileRow.show_links === undefined ? true : Boolean(profileRow.show_links),
      allowDirectMessages:
        (profileRow.allow_direct_messages as 'everyone' | 'connections_only') || 'everyone',
      skills: skills.map((s) => ({
        skillId: s.skill_id,
        skillName: s.skill_name,
        categoryName: s.category_name,
        proficiency: s.proficiency,
        experienceType: s.experience_type,
      })),
      createdAt: String(profileRow.created_at),
    };
  }

  return {
    id: userRow.id,
    email: userRow.email,
    accountState: userRow.account_state,
    role: userRow.role,
    authProvider: userRow.auth_provider,
    onboardingStep: userRow.onboarding_step,
    profile,
  };
}

export function safeJsonArray(val: string | null | undefined): string[] {
  if (!val) return [];
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function extractSessionToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice('Bearer '.length).trim();
  }
  const cookies = parseCookies(req);
  return cookies[SESSION_COOKIE_NAME];
}

export function verifyCsrf(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  // Allow Bearer-only API requests or same-origin / X-Requested-With requests
  const hasBearer = req.headers.authorization?.startsWith('Bearer ');
  const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;

  if (hasBearer || hasCustomHeader) {
    next();
    return;
  }
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through
    }
  }
  res.status(403).json({ error: 'Cross-site request blocked.' });
}

function makeUniqueLocalUsername(base: string, userId: string): string {
  const clean = slugify(base).replace(/-/g, '_').slice(0, 18) || 'dev';
  const suffix = userId.replace(/-/g, '').slice(0, 6).toLowerCase();
  let candidate = `${clean}_${suffix}`;
  let counter = 1;
  while (db.prepare('SELECT 1 FROM profiles WHERE username = ?').get(candidate)) {
    candidate = `${clean.slice(0, 14)}_${suffix}_${counter++}`;
  }
  return candidate;
}

/**
 * Ensures a local SQLite user/profile row exists for a verified Supabase Auth user,
 * strictly keyed by the verified `authUser.id`. Never bypasses onboarding, never
 * grants administrative roles, and never reactivates suspended/deactivated accounts.
 */
async function ensureLocalUserFromSupabase(
  authUser: SupabaseUser,
  accessToken: string,
): Promise<{ user: AuthenticatedUser | null; conflict?: boolean }> {
  const normalizedEmail = (authUser.email || `${authUser.id}@no-email.local`).trim().toLowerCase();
  const provider: 'google' | 'email' =
    authUser.app_metadata?.provider === 'google' ? 'google' : 'email';

  let existingById = db
    .prepare('SELECT id, email, account_state, onboarding_step FROM users WHERE id = ?')
    .get(authUser.id) as
    | { id: string; email: string; account_state: AccountState; onboarding_step: number }
    | undefined;

  if (!existingById) {
    const emailConflict = db
      .prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id <> ?')
      .get(normalizedEmail, authUser.id) as { id: string } | undefined;

    if (emailConflict) {
      return { user: null, conflict: true };
    }

    const meta = authUser.user_metadata || {};
    const fullName = String(meta.full_name || meta.name || '').trim();
    const displayName = fullName || normalizedEmail.split('@')[0] || 'Developer';
    const avatarUrl =
      typeof meta.avatar_url === 'string'
        ? meta.avatar_url
        : typeof meta.picture === 'string'
          ? meta.picture
          : null;
    const username = makeUniqueLocalUsername(normalizedEmail.split('@')[0] || displayName, authUser.id);

    db.prepare(`
      INSERT OR IGNORE INTO users (id, email, password_hash, auth_provider, account_state, onboarding_step)
      VALUES (?, ?, NULL, ?, 'onboarding_incomplete', 1)
    `).run(authUser.id, normalizedEmail, provider);

    db.prepare(`INSERT OR IGNORE INTO user_roles (user_id, role) VALUES (?, 'member')`).run(authUser.id);

    db.prepare(`
      INSERT OR IGNORE INTO profiles (user_id, username, full_name, display_name, avatar_url, is_independent)
      VALUES (?, ?, ?, ?, ?, 1)
    `).run(authUser.id, username, fullName, displayName, avatarUrl);

    db.prepare(`INSERT OR IGNORE INTO user_settings (user_id) VALUES (?)`).run(authUser.id);
    db.prepare(`INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)`).run(authUser.id);

    existingById = db
      .prepare('SELECT id, email, account_state, onboarding_step FROM users WHERE id = ?')
      .get(authUser.id) as
      | { id: string; email: string; account_state: AccountState; onboarding_step: number }
      | undefined;
  }

  // Reconcile authoritative state and profile fields from Supabase under RLS when available
  const userSb = createSupabaseServerUserClient(accessToken);
  if (userSb && existingById) {
    try {
      const { data: sbProfile } = await userSb
        .from('profiles')
        .select(
          'full_name, display_name, avatar_url, country, city, bio, is_independent, academic_level, experience_level, specialisation, areas_of_interest, github_url, linkedin_url, portfolio_url, preferred_categories, availability, collaboration_arrangement, project_intent, professional_interests, account_state, onboarding_step',
        )
        .eq('user_id', authUser.id)
        .maybeSingle();

      if (sbProfile) {
        const sbState = sbProfile.account_state as AccountState | undefined;
        // Always honour restricted states from either store (never auto-reactivate)
        let nextState: AccountState = existingById.account_state;
        if (sbState === 'suspended' || sbState === 'deactivated') {
          nextState = sbState;
        } else if (
          existingById.account_state !== 'suspended' &&
          existingById.account_state !== 'deactivated' &&
          sbState === 'active'
        ) {
          nextState = 'active';
        }

        const nextStep = Math.max(
          Number(existingById.onboarding_step || 1),
          Number(sbProfile.onboarding_step || 1),
        );

        if (nextState !== existingById.account_state || nextStep !== existingById.onboarding_step) {
          db.prepare(
            `UPDATE users SET account_state = ?, onboarding_step = ?, updated_at = datetime('now') WHERE id = ?`,
          ).run(nextState, nextStep, authUser.id);
        }

        // Fill empty local profile fields from Supabase profile so refresh/navigation stays consistent
        db.prepare(`
          UPDATE profiles
          SET full_name = CASE WHEN full_name = '' AND ? <> '' THEN ? ELSE full_name END,
              display_name = CASE WHEN display_name = '' AND ? <> '' THEN ? ELSE display_name END,
              avatar_url = COALESCE(avatar_url, ?),
              country = CASE WHEN country = '' AND ? <> '' THEN ? ELSE country END,
              city = CASE WHEN city = '' AND ? <> '' THEN ? ELSE city END,
              bio = CASE WHEN bio = '' AND ? <> '' THEN ? ELSE bio END,
              updated_at = datetime('now')
          WHERE user_id = ?
        `).run(
          String(sbProfile.full_name || ''),
          String(sbProfile.full_name || ''),
          String(sbProfile.display_name || ''),
          String(sbProfile.display_name || ''),
          (sbProfile.avatar_url as string | null) ?? null,
          String(sbProfile.country || ''),
          String(sbProfile.country || ''),
          String(sbProfile.city || ''),
          String(sbProfile.city || ''),
          String(sbProfile.bio || ''),
          String(sbProfile.bio || ''),
          authUser.id,
        );
      }
    } catch {
      // Do not fail auth resolution if profile sync query experiences a transient error
    }
  }

  return { user: getHydratedUser(authUser.id) };
}

export function attachAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const token = extractSessionToken(req);
  if (!token) {
    next();
    return;
  }

  // 1. Check local SQLite session token first (email/password cookie or bearer session)
  const localRow = db
    .prepare(
      `SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > datetime('now')`,
    )
    .get(hashSessionToken(token)) as { user_id: string } | undefined;

  if (localRow) {
    const user = getHydratedUser(localRow.user_id);
    if (user) {
      req.authUser = user;
      req.sessionToken = token;
    }
    next();
    return;
  }

  // 2. Otherwise verify Bearer token as a Supabase Auth JWT
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.authErrorCode = 'SESSION_EXPIRED';
    req.authErrorMessage = 'Your session has expired. Please sign in again.';
    next();
    return;
  }

  const supabaseCfg = getSupabaseServerConfig();
  if (!supabaseCfg.configured) {
    req.authErrorCode = 'AUTH_NOT_CONFIGURED';
    req.authErrorMessage =
      'Server authentication verification is not configured. Ensure SUPABASE_URL and SUPABASE_ANON_KEY (or VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) are set on the server.';
    next();
    return;
  }

  const sbAnon = createSupabaseServerAnonClient();
  if (!sbAnon) {
    req.authErrorCode = 'AUTH_NOT_CONFIGURED';
    req.authErrorMessage = 'Unable to initialize Supabase authentication verifier on the server.';
    next();
    return;
  }

  sbAnon.auth
    .getUser(token)
    .then(async ({ data, error }) => {
      if (error || !data.user) {
        req.authErrorCode = 'SESSION_EXPIRED';
        req.authErrorMessage = 'Your session has expired or is invalid. Please sign in again.';
        next();
        return;
      }

      const { user, conflict } = await ensureLocalUserFromSupabase(data.user, token);
      if (conflict) {
        req.authErrorCode = 'ACCOUNT_EMAIL_CONFLICT';
        req.authErrorMessage =
          'An account with this email already exists with a different authentication identity.';
        next();
        return;
      }
      if (user) {
        req.authUser = user;
        req.supabaseUser = data.user;
        req.supabaseAccessToken = token;
      }
      next();
    })
    .catch(() => {
      req.authErrorCode = 'SESSION_EXPIRED';
      req.authErrorMessage = 'Unable to verify your session right now. Please sign in again.';
      next();
    });
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    if (req.authErrorCode === 'AUTH_NOT_CONFIGURED') {
      res.status(503).json({
        error: req.authErrorMessage || 'Authentication service is not configured on the server.',
        code: req.authErrorCode,
      });
      return;
    }
    if (req.authErrorCode === 'ACCOUNT_EMAIL_CONFLICT') {
      res.status(409).json({
        error: req.authErrorMessage || 'Account identity conflict.',
        code: req.authErrorCode,
      });
      return;
    }
    res.status(401).json({
      error: req.authErrorMessage || 'Authentication required. Please sign in to continue.',
      code: req.authErrorCode || 'AUTH_REQUIRED',
    });
    return;
  }
  next();
}

export function requireActiveMember(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.accountState === 'registered' || req.authUser.accountState === 'onboarding_incomplete') {
    res.status(403).json({
      error: 'Complete mandatory onboarding before accessing community features.',
      code: 'ONBOARDING_INCOMPLETE',
      onboardingStep: req.authUser.onboardingStep,
    });
    return;
  }
  if (req.authUser.accountState === 'suspended') {
    res.status(403).json({
      error: 'Your account is currently suspended. Contact platform administration for assistance.',
      code: 'ACCOUNT_SUSPENDED',
    });
    return;
  }
  if (req.authUser.accountState === 'deactivated') {
    res.status(403).json({
      error: 'Your account has been deactivated.',
      code: 'ACCOUNT_DEACTIVATED',
    });
    return;
  }
  next();
}

export function requireRole(allowedRoles: PlatformRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.authUser.accountState !== 'active') {
      res.status(403).json({ error: 'Account must be active.' });
      return;
    }
    // Always re-read authoritative role from DB
    const roleRow = db
      .prepare('SELECT role FROM user_roles WHERE user_id = ?')
      .get(req.authUser.id) as { role: PlatformRole } | undefined;
    const role = roleRow?.role ?? 'member';
    if (!allowedRoles.includes(role)) {
      res.status(403).json({ error: 'Insufficient administrative permissions.' });
      return;
    }
    req.authUser.role = role;
    next();
  };
}

export function sanitizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}
