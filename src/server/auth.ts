import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { slugify } from './helpers.ts';
import {
  createSupabaseServerAdminClient,
  createSupabaseServerAnonClient,
  createSupabaseServerUserClient,
  getSupabaseServerConfig,
  toStringArray,
} from './supabase.ts';
import type { AccountState, AuthenticatedUser, PlatformRole, UserProfile } from '../shared/types.ts';

export const SESSION_COOKIE_NAME = 'devguild_session';
export const SUPER_ADMIN_MFA_COOKIE_NAME = 'devbuild_super_mfa';
const SESSION_TTL_DAYS = 14;
const MFA_COOKIE_TTL_MS = 12 * 60 * 60 * 1000;

const VALID_ROLES = new Set<PlatformRole>(['member', 'moderator', 'admin', 'super_admin']);

export interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
  sessionToken?: string;
  supabaseUser?: SupabaseUser;
  supabaseAccessToken?: string;
  authErrorCode?: 'SESSION_EXPIRED' | 'AUTH_NOT_CONFIGURED' | 'ACCOUNT_EMAIL_CONFLICT';
  authErrorMessage?: string;
}

export function isSecureRequest(req?: Request): boolean {
  if (!req) return process.env.NODE_ENV === 'production';
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  if (host.startsWith('localhost') || host.startsWith('127.0.0.1')) return false;
  return process.env.NODE_ENV === 'production';
}

export function getAuthCookieOptions(req: Request | undefined, maxAgeMs?: number) {
  const secure = isSecureRequest(req);
  const base: {
    httpOnly: true;
    secure: boolean;
    sameSite: 'none' | 'lax';
    partitioned?: boolean;
    maxAge?: number;
    path: string;
  } = {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
  };
  if (secure) base.partitioned = true;
  if (typeof maxAgeMs === 'number') base.maxAge = maxAgeMs;
  return base;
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

/**
 * Stores the verified Supabase Auth access token in an HttpOnly cookie for
 * same-origin API compatibility.
 */
export function setSupabaseSessionCookie(res: Response, accessToken: string, req?: Request): void {
  res.cookie(SESSION_COOKIE_NAME, accessToken, getAuthCookieOptions(req, SESSION_TTL_DAYS * 86400 * 1000));
}

export function clearSessionCookie(res: Response, req?: Request): void {
  res.clearCookie(SESSION_COOKIE_NAME, getAuthCookieOptions(req));
  clearSuperAdminMfaCookie(res, req);
}

function getMfaCookieSigningKey(): Buffer | null {
  const envKey = (process.env.TOKEN_ENCRYPTION_KEY || '').trim();
  if (!envKey) return null;
  return crypto.createHash('sha256').update(`devbuild-mfa-cookie:${envKey}`).digest();
}

export function issueSuperAdminMfaCookie(res: Response, userId: string, req?: Request): boolean {
  const key = getMfaCookieSigningKey();
  if (!key) return false;
  const expiresAt = Date.now() + MFA_COOKIE_TTL_MS;
  const payload = `${userId}.${expiresAt}`;
  const sig = crypto.createHmac('sha256', key).update(payload).digest('base64url');
  res.cookie(SUPER_ADMIN_MFA_COOKIE_NAME, `${payload}.${sig}`, getAuthCookieOptions(req, MFA_COOKIE_TTL_MS));
  return true;
}

export function clearSuperAdminMfaCookie(res: Response, req?: Request): void {
  res.clearCookie(SUPER_ADMIN_MFA_COOKIE_NAME, getAuthCookieOptions(req));
}

export function hasValidSuperAdminMfaCookie(req: Request, userId: string): boolean {
  const key = getMfaCookieSigningKey();
  if (!key) return false;
  const raw = parseCookies(req)[SUPER_ADMIN_MFA_COOKIE_NAME];
  if (!raw) return false;
  const parts = raw.split('.');
  if (parts.length !== 3) return false;
  const [cookieUserId, expiresAtRaw, sig] = parts;
  if (cookieUserId !== userId) return false;
  const expiresAt = Number(expiresAtRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;
  const payload = `${cookieUserId}.${expiresAtRaw}`;
  const expectedSig = crypto.createHmac('sha256', key).update(payload).digest('base64url');
  const providedBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Hydrates an AuthenticatedUser directly from Supabase PostgreSQL and Supabase Auth.
 */
export async function getHydratedUser(
  userId: string,
  authMeta?: { email?: string; authProvider?: 'google' | 'email'; accessToken?: string },
): Promise<AuthenticatedUser | null> {
  const adminSb = createSupabaseServerAdminClient();
  const sb = adminSb || (authMeta?.accessToken ? createSupabaseServerUserClient(authMeta.accessToken) : null);
  if (!sb) return null;

  let email = authMeta?.email || '';
  let authProvider: 'google' | 'email' = authMeta?.authProvider || 'email';

  if (adminSb && !email) {
    try {
      const { data: authData } = await adminSb.auth.admin.getUserById(userId);
      if (authData?.user) {
        email = (authData.user.email || '').trim().toLowerCase();
        authProvider = authData.user.app_metadata?.provider === 'google' ? 'google' : 'email';
      }
    } catch {
      // ignore
    }
  }

  const [profileRes, roleRes, settingsRes, verificationRes, psRes] = await Promise.all([
    sb.from('profiles').select('*').eq('user_id', userId).maybeSingle(),
    sb.from('user_roles').select('role').eq('user_id', userId).maybeSingle(),
    sb
      .from('user_settings')
      .select('show_location, show_institution, show_links, allow_direct_messages')
      .eq('user_id', userId)
      .maybeSingle(),
    sb
      .from('institution_verifications')
      .select('status')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    sb
      .from('profile_skills')
      .select('skill_id, proficiency, experience_type')
      .eq('user_id', userId),
  ]);

  const profileRow = profileRes.data as Record<string, unknown> | null;
  const roleCandidate = String(roleRes.data?.role || 'member') as PlatformRole;
  const role: PlatformRole = VALID_ROLES.has(roleCandidate) ? roleCandidate : 'member';
  const accountState = (String(profileRow?.account_state || 'onboarding_incomplete') as AccountState);
  const onboardingStep = Number(profileRow?.onboarding_step || 1);

  if (!profileRow && !email) {
    return null;
  }

  let profile: UserProfile | null = null;
  if (profileRow) {
    const instId = (profileRow.institution_id as string | null) ?? null;
    const progId = (profileRow.programme_id as string | null) ?? null;

    const [instRes, progRes, skillsMetaRes, catsRes] = await Promise.all([
      instId ? sb.from('institutions').select('name').eq('id', instId).maybeSingle() : Promise.resolve({ data: null }),
      progId ? sb.from('programmes').select('name').eq('id', progId).maybeSingle() : Promise.resolve({ data: null }),
      (psRes.data || []).length > 0
        ? sb
            .from('skills')
            .select('id, name, category_id')
            .in(
              'id',
              (psRes.data || []).map((s) => String(s.skill_id)),
            )
        : Promise.resolve({ data: [] }),
      (psRes.data || []).length > 0
        ? sb.from('skill_categories').select('id, name, sort_order')
        : Promise.resolve({ data: [] }),
    ]);

    const catMap = new Map(
      (catsRes.data || []).map((c) => [
        String(c.id),
        { name: String(c.name), sortOrder: Number(c.sort_order || 0) },
      ]),
    );
    const skillMap = new Map(
      (skillsMetaRes.data || []).map((s) => [
        String(s.id),
        {
          name: String(s.name),
          categoryName: catMap.get(String(s.category_id))?.name || 'General',
          sortOrder: catMap.get(String(s.category_id))?.sortOrder || 0,
        },
      ]),
    );

    const skills = (psRes.data || [])
      .map((ps) => {
        const meta = skillMap.get(String(ps.skill_id));
        if (!meta) return null;
        return {
          skillId: String(ps.skill_id),
          skillName: meta.name,
          categoryName: meta.categoryName,
          proficiency: ps.proficiency as 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert',
          experienceType: ps.experience_type as 'practical' | 'learning',
          _sort: meta.sortOrder,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => a._sort - b._sort || a.skillName.localeCompare(b.skillName))
      .map(({ _sort: _ignored, ...rest }) => rest);

    const settingsRow = settingsRes.data as Record<string, unknown> | null;
    const verificationStatus =
      (verificationRes.data?.status as 'unverified' | 'pending' | 'verified' | 'rejected' | undefined) ||
      (profileRow.institution_verified ? 'verified' : 'unverified');

    profile = {
      userId: String(profileRow.user_id),
      username: String(profileRow.username || ''),
      fullName: String(profileRow.full_name || ''),
      displayName: String(profileRow.display_name || ''),
      avatarUrl: (profileRow.avatar_url as string | null) ?? null,
      country: String(profileRow.country || ''),
      city: String(profileRow.city || ''),
      bio: String(profileRow.bio || ''),
      isIndependent: Boolean(profileRow.is_independent),
      institutionId: instId,
      institutionName: (instRes.data?.name as string | null) ?? null,
      programmeId: progId,
      programmeName: (progRes.data?.name as string | null) ?? null,
      academicLevel: String(profileRow.academic_level || ''),
      experienceLevel: String(profileRow.experience_level || ''),
      specialisation: String(profileRow.specialisation || ''),
      areasOfInterest: toStringArray(profileRow.areas_of_interest),
      githubUrl: String(profileRow.github_url || ''),
      linkedinUrl: String(profileRow.linkedin_url || ''),
      portfolioUrl: String(profileRow.portfolio_url || ''),
      preferredCategories: toStringArray(profileRow.preferred_categories),
      availability: String(profileRow.availability || ''),
      collaborationArrangement: String(profileRow.collaboration_arrangement || ''),
      projectIntent: (profileRow.project_intent as 'join' | 'lead' | 'both') || 'both',
      professionalInterests: toStringArray(profileRow.professional_interests),
      achievements: toStringArray(profileRow.achievements),
      institutionVerified: Boolean(profileRow.institution_verified),
      verificationStatus,
      showLocation: settingsRow?.show_location !== undefined ? Boolean(settingsRow.show_location) : true,
      showInstitution:
        settingsRow?.show_institution !== undefined ? Boolean(settingsRow.show_institution) : true,
      showLinks: settingsRow?.show_links !== undefined ? Boolean(settingsRow.show_links) : true,
      allowDirectMessages:
        settingsRow?.allow_direct_messages === 'connections_only' ? 'connections_only' : 'everyone',
      skills,
      createdAt: String(profileRow.created_at || new Date().toISOString()),
    };
  }

  return {
    id: userId,
    email: email || `${userId}@no-email.local`,
    accountState,
    role,
    authProvider,
    onboardingStep,
    profile,
  };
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

async function makeUniqueSupabaseUsername(base: string, userId: string): Promise<string> {
  const adminSb = createSupabaseServerAdminClient();
  const clean = slugify(base).replace(/-/g, '_').slice(0, 18) || 'dev';
  const suffix = userId.replace(/-/g, '').slice(0, 6).toLowerCase();
  let candidate = `${clean}_${suffix}`;
  if (!adminSb) return candidate;

  for (let counter = 1; counter <= 10; counter++) {
    const { data } = await adminSb.from('profiles').select('user_id').eq('username', candidate).maybeSingle();
    if (!data) return candidate;
    candidate = `${clean.slice(0, 14)}_${suffix}_${counter}`;
  }
  return `${clean.slice(0, 10)}_${suffix}_${Date.now().toString(36).slice(-4)}`;
}

/**
 * Ensures initial Supabase `profiles`, `user_roles`, `user_settings`, and
 * `notification_preferences` rows exist for a verified Supabase Auth user.
 * Never grants elevated roles and never reactivates suspended/deactivated accounts.
 */
async function ensureSupabaseUserRows(
  authUser: SupabaseUser,
  accessToken: string,
): Promise<AuthenticatedUser | null> {
  const normalizedEmail = (authUser.email || `${authUser.id}@no-email.local`).trim().toLowerCase();
  const provider: 'google' | 'email' =
    authUser.app_metadata?.provider === 'google' ? 'google' : 'email';

  const adminSb = createSupabaseServerAdminClient();
  if (adminSb) {
    try {
      const { data: existingProfile } = await adminSb
        .from('profiles')
        .select('user_id')
        .eq('user_id', authUser.id)
        .maybeSingle();

      if (!existingProfile) {
        const meta = authUser.user_metadata || {};
        const fullName = String(meta.full_name || meta.name || '').trim();
        const displayName = fullName || normalizedEmail.split('@')[0] || 'Developer';
        const avatarUrl =
          typeof meta.avatar_url === 'string'
            ? meta.avatar_url
            : typeof meta.picture === 'string'
              ? meta.picture
              : null;
        const username = await makeUniqueSupabaseUsername(
          normalizedEmail.split('@')[0] || displayName,
          authUser.id,
        );

        await adminSb.from('profiles').insert({
          user_id: authUser.id,
          email: normalizedEmail,
          username,
          full_name: fullName,
          display_name: displayName,
          avatar_url: avatarUrl,
          is_independent: true,
          account_state: 'onboarding_incomplete',
          onboarding_step: 1,
        });
      }

      const [roleRow, settingsRow, notifRow] = await Promise.all([
        adminSb.from('user_roles').select('user_id').eq('user_id', authUser.id).maybeSingle(),
        adminSb.from('user_settings').select('user_id').eq('user_id', authUser.id).maybeSingle(),
        adminSb.from('notification_preferences').select('user_id').eq('user_id', authUser.id).maybeSingle(),
      ]);

      const inserts: PromiseLike<unknown>[] = [];
      if (!roleRow.data) {
        inserts.push(adminSb.from('user_roles').insert({ user_id: authUser.id, role: 'member' }));
      }
      if (!settingsRow.data) {
        inserts.push(adminSb.from('user_settings').insert({ user_id: authUser.id }));
      }
      if (!notifRow.data) {
        inserts.push(adminSb.from('notification_preferences').insert({ user_id: authUser.id }));
      }
      if (inserts.length > 0) await Promise.all(inserts);
    } catch {
      // Proceed to hydrate whatever exists in Supabase
    }
  }

  return getHydratedUser(authUser.id, {
    email: normalizedEmail,
    authProvider: provider,
    accessToken,
  });
}

export function attachAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const token = extractSessionToken(req);
  if (!token) {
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

      const user = await ensureSupabaseUserRows(data.user, token);
      if (user) {
        req.authUser = user;
        req.supabaseUser = data.user;
        req.supabaseAccessToken = token;
        req.sessionToken = token;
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
    if (req.authErrorCode === 'AUTH_NOT_CONFIGURED') {
      res.status(503).json({
        error: req.authErrorMessage || 'Authentication service is not configured on the server.',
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
  return async (req: AuthedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.authUser) {
      if (req.authErrorCode === 'AUTH_NOT_CONFIGURED') {
        res.status(503).json({
          error: req.authErrorMessage || 'Authentication service is not configured on the server.',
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
    if (req.authUser.accountState !== 'active') {
      res.status(403).json({ error: 'Account must be active.' });
      return;
    }

    const roleClient =
      createSupabaseServerAdminClient() ||
      (req.supabaseAccessToken ? createSupabaseServerUserClient(req.supabaseAccessToken) : null);

    if (!roleClient) {
      res.status(503).json({ error: 'Database service (Supabase) is not configured on the server.' });
      return;
    }

    try {
      const { data, error } = await roleClient
        .from('user_roles')
        .select('role')
        .eq('user_id', req.authUser.id)
        .maybeSingle();
      if (error) {
        res.status(500).json({ error: 'Unable to verify administrative permissions.' });
        return;
      }
      const candidate = data?.role as PlatformRole | undefined;
      const role: PlatformRole = candidate && VALID_ROLES.has(candidate) ? candidate : 'member';
      if (!allowedRoles.includes(role)) {
        res.status(403).json({ error: 'Insufficient administrative permissions.' });
        return;
      }
      req.authUser.role = role;
      next();
    } catch {
      res.status(500).json({ error: 'Unable to verify administrative permissions.' });
    }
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
