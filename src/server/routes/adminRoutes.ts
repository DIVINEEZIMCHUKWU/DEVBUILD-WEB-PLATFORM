import { Router, type Response } from 'express';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { z } from 'zod';
import { requireSupabaseAdmin, slugify } from '../helpers.ts';
import {
  clearSuperAdminMfaCookie,
  getHydratedUser,
  hasValidSuperAdminMfaCookie,
  issueSuperAdminMfaCookie,
  requireRole,
  setSupabaseSessionCookie,
  type AuthedRequest,
} from '../auth.ts';
import { broadcastToUser } from '../realtime.ts';
import {
  createSupabaseNotification,
  createSupabaseServerAdminClient,
  createSupabaseServerAnonClient,
  writeSupabaseAuditLog,
} from '../supabase.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const router = Router();

// All admin routes require at minimum Moderator, Admin, or Super Admin
const requireMfaSetupRole = requireRole(['super_admin']);

async function isSuperAdminMfaEnabled(userId: string): Promise<boolean> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) {
    throw new Error('Database service (Supabase) is not configured on the server.');
  }
  const { data, error } = await adminSb
    .from('super_admin_mfa')
    .select('enabled_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return Boolean(data?.enabled_at);
}

function requireMfaEnrolled(roles: Array<'moderator' | 'admin' | 'super_admin'>) {
  const requireAllowedRole = requireRole(roles);
  return (req: AuthedRequest, res: Response, next: (error?: unknown) => void): void => {
    void requireAllowedRole(req, res, () => {
      if (req.authUser?.role === 'super_admin') {
        void isSuperAdminMfaEnabled(req.authUser.id)
          .then((enabled) => {
            if (!enabled) {
              res.status(403).json({
                error: 'Set up two-factor authentication to continue.',
                code: 'MFA_SETUP_REQUIRED',
              });
              return;
            }
            if (!hasValidSuperAdminMfaCookie(req, req.authUser!.id)) {
              res.status(403).json({
                error: 'Enter your authenticator code to unlock the Super Admin Dashboard.',
                code: 'MFA_VERIFICATION_REQUIRED',
              });
              return;
            }
            next();
          })
          .catch(() => {
            res.status(503).json({ error: 'Unable to verify two-factor authentication status.' });
          });
        return;
      }
      next();
    });
  };
}

const requireStaff = requireMfaEnrolled(['moderator', 'admin', 'super_admin']);
const requireAdmin = requireMfaEnrolled(['admin', 'super_admin']);
const requireSuperAdmin = requireMfaEnrolled(['super_admin']);

const superAdminLoginAttempts = new Map<string, { count: number; firstAttemptAt: number }>();
const superAdminMfaAttempts = new Map<string, { count: number; firstAttemptAt: number; lastAttemptAt: number }>();
const SUPER_ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const SUPER_ADMIN_LOGIN_MAX_ATTEMPTS = 5;
const SUPER_ADMIN_MFA_SETUP_WINDOW_MS = 2 * 60 * 1000;
const SUPER_ADMIN_MFA_SETUP_MAX_ATTEMPTS = 8;
const SUPER_ADMIN_MFA_CHALLENGE_WINDOW_MS = 5 * 60 * 1000;
const SUPER_ADMIN_MFA_CHALLENGE_MAX_ATTEMPTS = 5;

function failSuperAdminLogin(res: Response, ip: string): void {
  const now = Date.now();
  const previous = superAdminLoginAttempts.get(ip);
  const current = !previous || now - previous.firstAttemptAt > SUPER_ADMIN_LOGIN_WINDOW_MS
    ? { count: 1, firstAttemptAt: now }
    : { count: previous.count + 1, firstAttemptAt: previous.firstAttemptAt };
  superAdminLoginAttempts.set(ip, current);
  res.status(401).json({ error: 'Super-admin email or password is incorrect.' });
}

interface MfaRateLimitResult {
  limited: boolean;
  retryAfterSeconds: number;
}

async function checkMfaRateLimit(
  key: string,
  bucket: 'mfa_setup_rate_limit' | 'mfa_challenge_rate_limit',
  windowMs: number,
  maxAttempts: number,
): Promise<MfaRateLimitResult> {
  const now = Date.now();
  const windowStartIso = new Date(now - windowMs).toISOString();
  const adminSb = createSupabaseServerAdminClient();
  if (adminSb) {
    try {
      const [failRes, okRes] = await Promise.all([
        adminSb
          .from('audit_logs')
          .select('created_at')
          .eq('action', 'SUPER_ADMIN_MFA_FAILED')
          .eq('target_type', bucket)
          .eq('target_id', key)
          .gte('created_at', windowStartIso)
          .order('created_at', { ascending: false })
          .limit(maxAttempts + 1),
        adminSb
          .from('audit_logs')
          .select('created_at')
          .eq('action', 'SUPER_ADMIN_MFA_RESET')
          .eq('target_type', bucket)
          .eq('target_id', key)
          .gte('created_at', windowStartIso)
          .order('created_at', { ascending: false })
          .limit(1),
      ]);
      if (!failRes.error && !okRes.error) {
        const resetAt = okRes.data?.[0]?.created_at ? new Date(String(okRes.data[0].created_at)).getTime() : 0;
        const recentFails = (failRes.data || [])
          .map((r) => new Date(String(r.created_at)).getTime())
          .filter((t) => t > resetAt)
          .sort((a, b) => a - b);
        if (recentFails.length >= maxAttempts) {
          const oldest = recentFails[recentFails.length - maxAttempts];
          const remainingMs = Math.max(1000, windowMs - (now - oldest));
          return { limited: true, retryAfterSeconds: Math.ceil(remainingMs / 1000) };
        }
        return { limited: false, retryAfterSeconds: 0 };
      }
    } catch {
      // fall through to in-memory limiter
    }
  }
  const mapKey = `${bucket}:${key}`;
  const previous = superAdminMfaAttempts.get(mapKey);
  if (previous && now - previous.firstAttemptAt <= windowMs && previous.count >= maxAttempts) {
    const remainingMs = Math.max(1000, windowMs - (now - previous.firstAttemptAt));
    return { limited: true, retryAfterSeconds: Math.ceil(remainingMs / 1000) };
  }
  return { limited: false, retryAfterSeconds: 0 };
}

function formatRetryWait(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`;
  const mins = Math.ceil(seconds / 60);
  return `${mins} minute${mins === 1 ? '' : 's'}`;
}

async function registerMfaFailure(
  key: string,
  bucket: 'mfa_setup_rate_limit' | 'mfa_challenge_rate_limit',
  windowMs: number,
  actorId: string | null = null,
): Promise<number> {
  const now = Date.now();
  const mapKey = `${bucket}:${key}`;
  const previous = superAdminMfaAttempts.get(mapKey);
  const current = !previous || now - previous.firstAttemptAt > windowMs
    ? { count: 1, firstAttemptAt: now, lastAttemptAt: now }
    : { count: previous.count + 1, firstAttemptAt: previous.firstAttemptAt, lastAttemptAt: now };
  superAdminMfaAttempts.set(mapKey, current);
  await writeSupabaseAuditLog(
    actorId && UUID_RE.test(actorId) ? actorId : null,
    'SUPER_ADMIN_MFA_FAILED',
    bucket,
    key,
    {},
  );
  return current.count;
}

async function clearMfaFailures(
  key: string,
  bucket: 'mfa_setup_rate_limit' | 'mfa_challenge_rate_limit',
  actorId: string | null = null,
): Promise<void> {
  superAdminMfaAttempts.delete(`${bucket}:${key}`);
  await writeSupabaseAuditLog(
    actorId && UUID_RE.test(actorId) ? actorId : null,
    'SUPER_ADMIN_MFA_RESET',
    bucket,
    key,
    {},
  );
}

const superAdminLoginSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  otp: z.string().regex(/^(\d{6}|[a-f0-9]{16})$/i).optional(),
});

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(value: string): Buffer {
  let bits = 0;
  let buffer = 0;
  const bytes: number[] = [];
  for (const char of value.toUpperCase().replace(/=+$/g, '')) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) throw new Error('Invalid TOTP secret.');
    buffer = (buffer << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((buffer >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function totpAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = crypto.createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  const binary = ((digest[offset] & 127) << 24) | ((digest[offset + 1] & 255) << 16) | ((digest[offset + 2] & 255) << 8) | (digest[offset + 3] & 255);
  return String(binary % 1_000_000).padStart(6, '0');
}

function getTotpStep(code: string, secret: string, lastUsedStep: number | null): number | null {
  const currentStep = Math.floor(Date.now() / 30_000);
  const supplied = Buffer.from(code);
  for (const step of [currentStep - 2, currentStep - 1, currentStep, currentStep + 1, currentStep + 2]) {
    if (lastUsedStep !== null && step <= lastUsedStep) continue;
    const expected = Buffer.from(totpAt(secret, step));
    if (supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected)) return step;
  }
  return null;
}

function encryptTotpSecret(secret: string): { ciphertext: string; iv: string; tag: string } {
  const envKey = (process.env.TOKEN_ENCRYPTION_KEY || '').trim();
  if (!envKey) throw new Error('The server encryption key is not configured.');
  const key = crypto.createHash('sha256').update(envKey).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return { ciphertext: ciphertext.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}

function decryptTotpSecret(row: { secret_ciphertext: string; secret_iv: string; secret_tag: string }): string {
  const envKey = (process.env.TOKEN_ENCRYPTION_KEY || '').trim();
  if (!envKey) throw new Error('The server encryption key is not configured.');
  const key = crypto.createHash('sha256').update(envKey).digest();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(row.secret_iv, 'base64'));
  decipher.setAuthTag(Buffer.from(row.secret_tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(row.secret_ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

async function verifyAndRecordTotp(userId: string, code: string): Promise<boolean> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) return false;
  const { data: row, error } = await adminSb
    .from('super_admin_mfa')
    .select('secret_ciphertext, secret_iv, secret_tag, last_used_step, enabled_at')
    .eq('user_id', userId)
    .not('enabled_at', 'is', null)
    .maybeSingle();
  if (error || !row) return false;
  try {
    const step = getTotpStep(
      code,
      decryptTotpSecret({
        secret_ciphertext: String(row.secret_ciphertext),
        secret_iv: String(row.secret_iv),
        secret_tag: String(row.secret_tag),
      }),
      row.last_used_step === null || row.last_used_step === undefined ? null : Number(row.last_used_step),
    );
    if (step === null) return false;
    const { error: updErr } = await adminSb
      .from('super_admin_mfa')
      .update({ last_used_step: step })
      .eq('user_id', userId);
    return !updErr;
  } catch {
    return false;
  }
}

async function consumeMfaRecoveryCode(userId: string, code: string): Promise<boolean> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) return false;
  const codeHash = crypto.createHash('sha256').update(code.toLowerCase()).digest('hex');
  const { data, error } = await adminSb
    .from('super_admin_mfa_recovery_codes')
    .update({ used_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('code_hash', codeHash)
    .is('used_at', null)
    .select('code_hash');
  return !error && Boolean(data && data.length === 1);
}

// Dedicated /admin/super login powered exclusively by Supabase Auth + user_roles + MFA.
router.post('/super-login', async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const sbAnon = createSupabaseServerAnonClient();
  if (!sbAnon) {
    res.status(503).json({ error: 'Authentication service (Supabase) is not configured on the server.' });
    return;
  }

  const ip = req.ip || 'unknown';
  const now = Date.now();
  const previous = superAdminLoginAttempts.get(ip);
  const mfaRate = await checkMfaRateLimit(
    ip,
    'mfa_challenge_rate_limit',
    SUPER_ADMIN_MFA_CHALLENGE_WINDOW_MS,
    SUPER_ADMIN_MFA_CHALLENGE_MAX_ATTEMPTS,
  );
  if (
    (previous && now - previous.firstAttemptAt <= SUPER_ADMIN_LOGIN_WINDOW_MS && previous.count >= SUPER_ADMIN_LOGIN_MAX_ATTEMPTS) ||
    mfaRate.limited
  ) {
    const waitText = mfaRate.limited ? formatRetryWait(mfaRate.retryAfterSeconds) : '15 minutes';
    res.status(429).json({ error: `Too many super-admin login attempts. Please wait ${waitText} and try again.` });
    return;
  }

  const parsed = superAdminLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    failSuperAdminLogin(res, ip);
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const { data, error } = await sbAnon.auth.signInWithPassword({
    email,
    password: parsed.data.password,
  });

  if (error || !data.user || !data.session) {
    failSuperAdminLogin(res, ip);
    return;
  }

  const userId = data.user.id;
  const { data: roleRow } = await adminSb
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .maybeSingle();

  if (roleRow?.role !== 'super_admin') {
    failSuperAdminLogin(res, ip);
    return;
  }

  const mfaEnabled = await isSuperAdminMfaEnabled(userId);
  if (mfaEnabled) {
    if (!parsed.data.otp) {
      res.status(401).json({ error: 'Enter the six-digit authenticator code.', code: 'MFA_REQUIRED' });
      return;
    }
    const validOtp = /^\d{6}$/.test(parsed.data.otp)
      ? await verifyAndRecordTotp(userId, parsed.data.otp)
      : /^[a-f0-9]{16}$/i.test(parsed.data.otp) && (await consumeMfaRecoveryCode(userId, parsed.data.otp));
    if (!validOtp) {
      await registerMfaFailure(ip, 'mfa_challenge_rate_limit', SUPER_ADMIN_MFA_CHALLENGE_WINDOW_MS, userId);
      res.status(401).json({
        error: 'Authenticator code is invalid, expired, or already used. Wait for a fresh code and try again.',
        code: 'MFA_INVALID',
      });
      return;
    }
    issueSuperAdminMfaCookie(res, userId, req);
  }

  superAdminLoginAttempts.delete(ip);
  await clearMfaFailures(ip, 'mfa_challenge_rate_limit', userId);
  setSupabaseSessionCookie(res, data.session.access_token, req);

  const user = await getHydratedUser(userId, {
    email: data.user.email || email,
    authProvider: 'email',
    accessToken: data.session.access_token,
  });

  res.json({
    user,
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
  });
});

const superAccountEmailSchema = z.object({
  email: z.string().trim().email().max(180),
});

const superAccountPasswordSchema = z.object({
  newPassword: z.string().min(8).max(128),
});

// Update the authenticated Super Admin's login email via Supabase Admin API (requires active 2FA session)
router.post('/super-account/email', requireSuperAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const parsed = superAccountEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }

  const userId = req.authUser!.id;
  const nextEmail = parsed.data.email.trim().toLowerCase();
  const currentEmail = req.authUser!.email.trim().toLowerCase();

  if (nextEmail === currentEmail) {
    res.status(400).json({ error: 'Enter a different email address than your current login email.' });
    return;
  }

  const { error: authUpdateErr } = await adminSb.auth.admin.updateUserById(userId, {
    email: nextEmail,
    email_confirm: true,
  });
  if (authUpdateErr) {
    const status = /already registered|already exists|duplicate/i.test(authUpdateErr.message) ? 409 : 400;
    res.status(status).json({ error: authUpdateErr.message || 'Could not update Super Admin email.' });
    return;
  }

  const { error: profileErr } = await adminSb
    .from('profiles')
    .update({ email: nextEmail, updated_at: new Date().toISOString() })
    .eq('user_id', userId);
  if (profileErr) {
    console.error('[DEVBUILD Super Account Email] Profile email sync failed:', profileErr.message);
  }

  await writeSupabaseAuditLog(userId, 'SUPER_ADMIN_EMAIL_UPDATED', 'user', userId, {
    previousEmail: currentEmail,
    newEmail: nextEmail,
  });

  const user = await getHydratedUser(userId, {
    email: nextEmail,
    authProvider: req.authUser!.authProvider,
    accessToken: req.supabaseAccessToken,
  });

  res.json({ user });
});

// Update the authenticated Super Admin's password via Supabase Admin API (requires active 2FA session)
router.post('/super-account/password', requireSuperAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const parsed = superAccountPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }

  const userId = req.authUser!.id;
  const { error: authUpdateErr } = await adminSb.auth.admin.updateUserById(userId, {
    password: parsed.data.newPassword,
  });
  if (authUpdateErr) {
    res.status(400).json({ error: authUpdateErr.message || 'Could not update Super Admin password.' });
    return;
  }

  await writeSupabaseAuditLog(userId, 'SUPER_ADMIN_PASSWORD_UPDATED', 'user', userId, {});
  res.json({ ok: true });
});

router.get('/super-mfa/status', requireMfaSetupRole, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  try {
    const enabled = await isSuperAdminMfaEnabled(req.authUser!.id);
    const verified = enabled && hasValidSuperAdminMfaCookie(req, req.authUser!.id);
    let remainingRecoveryCodes = 0;
    if (enabled) {
      const { count } = await adminSb
        .from('super_admin_mfa_recovery_codes')
        .select('code_hash', { count: 'exact', head: true })
        .eq('user_id', req.authUser!.id)
        .is('used_at', null);
      remainingRecoveryCodes = count || 0;
    }
    res.json({
      enabled,
      verified,
      remainingRecoveryCodes,
      encryptionConfigured: Boolean((process.env.TOKEN_ENCRYPTION_KEY || '').trim()),
      serverTimeMs: Date.now(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/super_admin_mfa/i.test(msg) && /schema cache|does not exist|PGRST205/i.test(msg)) {
      res.status(503).json({
        error: 'Table public.super_admin_mfa is missing in Supabase. Run SUPABASE_MISSING_TABLES.sql in the Supabase SQL Editor.',
      });
      return;
    }
    res.status(503).json({ error: msg || 'Unable to check two-factor authentication status.' });
  }
});

router.post('/super-mfa/challenge', requireMfaSetupRole, async (req: AuthedRequest, res) => {
  const ip = `${req.authUser!.id}:${req.ip || 'unknown'}`;
  const rate = await checkMfaRateLimit(
    ip,
    'mfa_challenge_rate_limit',
    SUPER_ADMIN_MFA_CHALLENGE_WINDOW_MS,
    SUPER_ADMIN_MFA_CHALLENGE_MAX_ATTEMPTS,
  );
  if (rate.limited) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    res.status(429).json({
      error: `Too many authenticator attempts. Please wait ${formatRetryWait(rate.retryAfterSeconds)} and try again.`,
      retryAfterSeconds: rate.retryAfterSeconds,
    });
    return;
  }

  const code = String(req.body?.code || '').trim().replace(/\s+/g, '');
  const isTotp = /^\d{6}$/.test(code);
  const isRecovery = /^[a-f0-9]{16}$/i.test(code);
  if (!isTotp && !isRecovery) {
    await registerMfaFailure(ip, 'mfa_challenge_rate_limit', SUPER_ADMIN_MFA_CHALLENGE_WINDOW_MS, req.authUser!.id);
    res.status(400).json({ error: 'Enter a valid 6-digit authenticator code or 16-character recovery code.' });
    return;
  }

  let enabled = false;
  try {
    enabled = await isSuperAdminMfaEnabled(req.authUser!.id);
  } catch {
    res.status(503).json({ error: 'Unable to verify two-factor authentication status.' });
    return;
  }
  if (!enabled) {
    res.status(400).json({ error: 'Two-factor authentication is not enrolled yet.', code: 'MFA_SETUP_REQUIRED' });
    return;
  }

  const serverNow = Date.now();
  const valid = isTotp
    ? await verifyAndRecordTotp(req.authUser!.id, code)
    : await consumeMfaRecoveryCode(req.authUser!.id, code);

  if (!valid) {
    await registerMfaFailure(ip, 'mfa_challenge_rate_limit', SUPER_ADMIN_MFA_CHALLENGE_WINDOW_MS, req.authUser!.id);
    const rawClientMs = typeof req.body?.clientTimeMs === 'number' ? req.body.clientTimeMs : NaN;
    const clockDiffSeconds = Number.isFinite(rawClientMs) ? Math.round((rawClientMs - serverNow) / 1000) : null;
    let message = 'Authenticator code did not match, expired, or was already used. Enter a fresh 6-digit code or a 16-character recovery code.';
    if (isTotp && clockDiffSeconds !== null && Math.abs(clockDiffSeconds) > 60) {
      const abs = Math.abs(clockDiffSeconds);
      const dir = clockDiffSeconds > 0 ? 'ahead of' : 'behind';
      const amount =
        abs >= 86400
          ? `${Math.round(abs / 86400)} day(s)`
          : abs >= 3600
            ? `${Math.round(abs / 3600)} hour(s)`
            : `${Math.round(abs / 60)} minute(s)`;
      message = `Your device clock is about ${amount} ${dir} the server clock. Turn on automatic Date & Time and enter a fresh code.`;
    }
    res.status(401).json({
      error: message,
      code: 'MFA_INVALID',
      serverTimeMs: serverNow,
      clockDiffSeconds,
    });
    return;
  }

  const issued = issueSuperAdminMfaCookie(res, req.authUser!.id, req);
  if (!issued) {
    res.status(503).json({ error: 'Server encryption key is not configured for two-factor sessions.' });
    return;
  }

  await clearMfaFailures(ip, 'mfa_challenge_rate_limit', req.authUser!.id);
  await writeSupabaseAuditLog(
    req.authUser!.id,
    isTotp ? 'SUPER_ADMIN_MFA_VERIFIED' : 'SUPER_ADMIN_MFA_RECOVERY_USED',
    'user',
    req.authUser!.id,
    { method: isTotp ? 'totp' : 'recovery_code' },
  );
  res.json({ verified: true });
});

router.post('/super-mfa/lock', requireMfaSetupRole, (req: AuthedRequest, res) => {
  clearSuperAdminMfaCookie(res, req);
  res.json({ verified: false });
});

async function buildTotpSetupPayload(email: string, secret: string) {
  const issuer = 'DEVBUILD';
  const otpauthUrl = `otpauth://totp/${issuer}:${encodeURIComponent(email)}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, {
    width: 220,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
  return { secret, otpauthUrl, qrCodeDataUrl, serverTimeMs: Date.now() };
}

router.post('/super-mfa/setup', requireMfaSetupRole, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  if (!(process.env.TOKEN_ENCRYPTION_KEY || '').trim()) {
    res.status(503).json({
      error: 'TOKEN_ENCRYPTION_KEY is not configured on the server. Add it to your environment (.env or Secrets) and restart.',
    });
    return;
  }

  try {
    const { data: existingRow, error: existingErr } = await adminSb
      .from('super_admin_mfa')
      .select('secret_ciphertext, secret_iv, secret_tag, enabled_at')
      .eq('user_id', req.authUser!.id)
      .maybeSingle();

    if (existingErr) {
      if (/super_admin_mfa/i.test(existingErr.message) && /schema cache|does not exist|PGRST205/i.test(existingErr.message)) {
        res.status(503).json({
          error: 'Table public.super_admin_mfa is missing in Supabase. Run SUPABASE_MISSING_TABLES.sql in the Supabase SQL Editor.',
        });
        return;
      }
      res.status(500).json({ error: existingErr.message || 'Unable to read two-factor setup state.' });
      return;
    }

    if (existingRow?.enabled_at) {
      res.status(409).json({ error: 'Two-factor authentication is already enabled.' });
      return;
    }

    const forceRegenerate = Boolean(req.body?.regenerate);
    let secret = '';

    // Reuse an existing pending (un-enabled) secret so React StrictMode double-mounts
    // or page refreshes never invalidate the key already scanned into an authenticator app.
    if (existingRow && !existingRow.enabled_at && !forceRegenerate) {
      try {
        secret = decryptTotpSecret({
          secret_ciphertext: String(existingRow.secret_ciphertext),
          secret_iv: String(existingRow.secret_iv),
          secret_tag: String(existingRow.secret_tag),
        });
      } catch {
        // Encryption key changed — fall through to generate a fresh pending secret.
        secret = '';
      }
    }

    if (!secret) {
      secret = base32Encode(crypto.randomBytes(20));
      const encrypted = encryptTotpSecret(secret);
      const { error: upsertErr } = await adminSb.from('super_admin_mfa').upsert(
        {
          user_id: req.authUser!.id,
          secret_ciphertext: encrypted.ciphertext,
          secret_iv: encrypted.iv,
          secret_tag: encrypted.tag,
          enabled_at: null,
          last_used_step: null,
        },
        { onConflict: 'user_id' },
      );
      if (upsertErr) {
        res.status(500).json({ error: upsertErr.message || 'Unable to persist two-factor setup secret.' });
        return;
      }
    }

    const payload = await buildTotpSetupPayload(req.authUser!.email, secret);
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to start two-factor setup.' });
  }
});

router.post('/super-mfa/verify', requireMfaSetupRole, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const ip = `${req.authUser!.id}:${req.ip || 'unknown'}`;
  const rate = await checkMfaRateLimit(
    ip,
    'mfa_setup_rate_limit',
    SUPER_ADMIN_MFA_SETUP_WINDOW_MS,
    SUPER_ADMIN_MFA_SETUP_MAX_ATTEMPTS,
  );
  if (rate.limited) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    res.status(429).json({
      error: `Too many setup attempts. Please wait ${formatRetryWait(rate.retryAfterSeconds)} and try again.`,
      retryAfterSeconds: rate.retryAfterSeconds,
    });
    return;
  }
  const code = String(req.body?.code || '').trim().replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) {
    await registerMfaFailure(ip, 'mfa_setup_rate_limit', SUPER_ADMIN_MFA_SETUP_WINDOW_MS, req.authUser!.id);
    res.status(400).json({ error: 'Enter the current six-digit authenticator code.' });
    return;
  }

  const { data, error: fetchErr } = await adminSb
    .from('super_admin_mfa')
    .select('secret_ciphertext, secret_iv, secret_tag')
    .eq('user_id', req.authUser!.id)
    .is('enabled_at', null)
    .maybeSingle();

  if (fetchErr) {
    res.status(500).json({ error: fetchErr.message || 'Unable to verify two-factor setup.' });
    return;
  }
  if (!data) {
    res.status(400).json({ error: 'Start two-factor setup first.' });
    return;
  }
  const row = {
    secret_ciphertext: String(data.secret_ciphertext),
    secret_iv: String(data.secret_iv),
    secret_tag: String(data.secret_tag),
  };

  try {
    const serverNow = Date.now();
    const step = getTotpStep(code, decryptTotpSecret(row), null);
    if (step === null) {
      await registerMfaFailure(ip, 'mfa_setup_rate_limit', SUPER_ADMIN_MFA_SETUP_WINDOW_MS, req.authUser!.id);
      const rawClientMs = typeof req.body?.clientTimeMs === 'number' ? req.body.clientTimeMs : NaN;
      const clockDiffSeconds = Number.isFinite(rawClientMs) ? Math.round((rawClientMs - serverNow) / 1000) : null;
      let message =
        'That 6-digit code did not match this setup key. If you already added a DEVBUILD entry in your authenticator app before, delete the old entry, scan the QR code above again, and enter the fresh code.';
      if (clockDiffSeconds !== null && Math.abs(clockDiffSeconds) > 60) {
        const abs = Math.abs(clockDiffSeconds);
        const dir = clockDiffSeconds > 0 ? 'ahead of' : 'behind';
        const amount =
          abs >= 86400
            ? `${Math.round(abs / 86400)} day(s)`
            : abs >= 3600
              ? `${Math.round(abs / 3600)} hour(s)`
              : `${Math.round(abs / 60)} minute(s)`;
        message = `Your device clock is about ${amount} ${dir} the server clock. Turn on automatic Date & Time on both your computer and phone, then enter a fresh code.`;
      }
      res.status(401).json({
        error: message,
        serverTimeMs: serverNow,
        clockDiffSeconds,
      });
      return;
    }
    const recoveryCodes = Array.from({ length: 10 }, () => crypto.randomBytes(8).toString('hex'));
    const { error: enableErr } = await adminSb
      .from('super_admin_mfa')
      .update({ enabled_at: new Date().toISOString(), last_used_step: step })
      .eq('user_id', req.authUser!.id)
      .is('enabled_at', null);
    if (enableErr) throw new Error(enableErr.message);

    await adminSb.from('super_admin_mfa_recovery_codes').delete().eq('user_id', req.authUser!.id);
    const codeRows = recoveryCodes.map((rc) => ({
      user_id: req.authUser!.id,
      code_hash: crypto.createHash('sha256').update(rc).digest('hex'),
    }));
    const { error: codesErr } = await adminSb.from('super_admin_mfa_recovery_codes').insert(codeRows);
    if (codesErr) throw new Error(codesErr.message);
    await writeSupabaseAuditLog(req.authUser!.id, 'SUPER_ADMIN_MFA_ENABLED', 'user', req.authUser!.id, {
      method: 'totp',
    });
    await clearMfaFailures(ip, 'mfa_setup_rate_limit', req.authUser!.id);
    const issued = issueSuperAdminMfaCookie(res, req.authUser!.id, req);
    if (!issued) {
      res.status(503).json({ error: 'Two-factor authentication was enabled, but TOKEN_ENCRYPTION_KEY is missing for issuing session cookies.' });
      return;
    }
    res.json({ enabled: true, verified: true, recoveryCodes });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to verify two-factor setup.' });
  }
});

// Regenerate 10 single-use recovery codes (requires active verified 2FA session)
router.post('/super-mfa/recovery-codes/regenerate', requireSuperAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const recoveryCodes = Array.from({ length: 10 }, () => crypto.randomBytes(8).toString('hex'));

  await adminSb.from('super_admin_mfa_recovery_codes').delete().eq('user_id', userId);
  const codeRows = recoveryCodes.map((rc) => ({
    user_id: userId,
    code_hash: crypto.createHash('sha256').update(rc).digest('hex'),
  }));
  const { error: insertErr } = await adminSb.from('super_admin_mfa_recovery_codes').insert(codeRows);
  if (insertErr) {
    res.status(500).json({ error: insertErr.message || 'Could not regenerate recovery codes.' });
    return;
  }

  await writeSupabaseAuditLog(userId, 'SUPER_ADMIN_MFA_RECOVERY_REGENERATED', 'user', userId, {
    count: recoveryCodes.length,
  });
  res.json({ recoveryCodes });
});

// Remove current 2FA enrollment so the Super Admin can re-enroll a new authenticator app
router.post('/super-mfa/reset', requireSuperAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  await adminSb.from('super_admin_mfa_recovery_codes').delete().eq('user_id', userId);
  const { error: delErr } = await adminSb.from('super_admin_mfa').delete().eq('user_id', userId);
  if (delErr) {
    res.status(500).json({ error: delErr.message || 'Could not reset two-factor authentication.' });
    return;
  }
  clearSuperAdminMfaCookie(res, req);
  await writeSupabaseAuditLog(userId, 'SUPER_ADMIN_MFA_RESET_ENROLLMENT', 'user', userId, {});
  res.json({ enabled: false, verified: false });
});

function groupCountsByDay(dates: Array<string | null | undefined>): Array<{ day: string; count: number }> {
  const map = new Map<string, number>();
  for (const raw of dates) {
    if (!raw) continue;
    const day = String(raw).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    map.set(day, (map.get(day) || 0) + 1);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-30)
    .map(([day, count]) => ({ day, count }));
}

// ==================== A. ADMIN OVERVIEW & REAL METRICS ====================
router.get('/overview', requireStaff, async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [
      profilesRes,
      projectsRes,
      appsRes,
      convsRes,
      discRes,
      discCatsRes,
      reportsRes,
      showcaseRes,
      instRes,
    ] = await Promise.all([
      adminSb.from('profiles').select('user_id, account_state, institution_verified, is_independent, institution_id, created_at, updated_at'),
      adminSb.from('projects').select('id, is_hidden, is_completed, recruitment_status, created_at, updated_at'),
      adminSb.from('project_applications').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      adminSb.from('conversations').select('id', { count: 'exact', head: true }),
      adminSb.from('discussions').select('id, category_id').eq('is_deleted', false),
      adminSb.from('discussion_categories').select('id, name'),
      adminSb.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      adminSb.from('showcase_entries').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
      adminSb.from('institutions').select('id, name'),
    ]);

    if (profilesRes.error || projectsRes.error) {
      res.status(500).json({ error: profilesRes.error?.message || projectsRes.error?.message || 'Unable to load admin overview.' });
      return;
    }

    const profiles = profilesRes.data || [];
    const projects = projectsRes.data || [];
    const visibleProjects = projects.filter((p) => !p.is_hidden);
    const discCats = new Map((discCatsRes.data || []).map((c) => [String(c.id), String(c.name)]));
    const instMap = new Map((instRes.data || []).map((i) => [String(i.id), String(i.name)]));

    const engagementMap = new Map<string, number>();
    for (const d of discRes.data || []) {
      const label = discCats.get(String(d.category_id)) || 'General';
      engagementMap.set(label, (engagementMap.get(label) || 0) + 1);
    }

    const instCountMap = new Map<string, number>();
    for (const pr of profiles) {
      const label = pr.is_independent
        ? 'Independent Developers'
        : instMap.get(String(pr.institution_id || '')) || 'Unassigned';
      instCountMap.set(label, (instCountMap.get(label) || 0) + 1);
    }

    res.json({
      kpis: {
        totalUsers: profiles.length,
        activeMembers: profiles.filter((p) => p.account_state === 'active').length,
        incompleteProfiles: profiles.filter((p) =>
          ['registered', 'onboarding_incomplete'].includes(String(p.account_state)),
        ).length,
        suspendedAccounts: profiles.filter((p) => p.account_state === 'suspended').length,
        verifiedMembers: profiles.filter((p) => p.institution_verified).length,
        totalProjects: visibleProjects.length,
        activeProjects: visibleProjects.filter(
          (p) => !p.is_completed && p.recruitment_status !== 'archived',
        ).length,
        completedProjects: projects.filter((p) => p.is_completed).length,
        pendingApplications: appsRes.count || 0,
        totalConversations: convsRes.count || 0,
        communityDiscussions: (discRes.data || []).length,
        pendingReports: reportsRes.count || 0,
        publishedShowcase: showcaseRes.count || 0,
      },
      charts: {
        registrationTrends: groupCountsByDay(profiles.map((p) => p.created_at)),
        activeUserTrends: groupCountsByDay(
          profiles.filter((p) => p.account_state === 'active').map((p) => p.updated_at),
        ),
        projectCreationTrends: groupCountsByDay(projects.map((p) => p.created_at)),
        projectCompletionTrends: groupCountsByDay(
          projects.filter((p) => p.is_completed).map((p) => p.updated_at),
        ),
        communityEngagement: Array.from(engagementMap.entries())
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, 8)
          .map(([label, count]) => ({ label, count })),
        membersByInstitution: Array.from(instCountMap.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([label, count]) => ({ label, count })),
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load admin overview.' });
  }
});

// Super-admin command center data.
router.get('/super-dashboard', requireSuperAdmin, async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [
      totalUsersRes,
      activeMembersRes,
      totalProjectsRes,
      pendingReportsRes,
      pendingShowcaseCountRes,
      publishedShowcaseRes,
      discussionsCountRes,
      conversationsRes,
      messagesCountRes,
      pendingShowcaseListRes,
      recentDiscsRes,
      discCatsRes,
      profilesRes,
    ] = await Promise.all([
      adminSb.from('profiles').select('user_id', { count: 'exact', head: true }),
      adminSb.from('profiles').select('user_id', { count: 'exact', head: true }).eq('account_state', 'active'),
      adminSb.from('projects').select('id', { count: 'exact', head: true }).eq('is_hidden', false),
      adminSb.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      adminSb.from('showcase_entries').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      adminSb.from('showcase_entries').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
      adminSb.from('discussions').select('id', { count: 'exact', head: true }).eq('is_deleted', false),
      adminSb.from('conversations').select('id, type, name, project_id, updated_at, created_at').order('updated_at', { ascending: false }).limit(50),
      adminSb.from('messages').select('id', { count: 'exact', head: true }).eq('is_deleted', false),
      adminSb
        .from('showcase_entries')
        .select('id, title, description, category, status, created_at, submitted_by')
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
        .limit(8),
      adminSb
        .from('discussions')
        .select('id, title, created_at, category_id, author_id')
        .eq('is_deleted', false)
        .eq('is_hidden', false)
        .order('created_at', { ascending: false })
        .limit(8),
      adminSb.from('discussion_categories').select('id, name'),
      adminSb.from('profiles').select('user_id, display_name, full_name'),
    ]);

    const firstError =
      totalUsersRes.error ||
      activeMembersRes.error ||
      totalProjectsRes.error ||
      pendingReportsRes.error ||
      pendingShowcaseCountRes.error ||
      publishedShowcaseRes.error ||
      discussionsCountRes.error ||
      conversationsRes.error ||
      messagesCountRes.error;
    if (firstError) {
      res.status(500).json({ error: firstError.message || 'Unable to load super dashboard data.' });
      return;
    }

    const convs = conversationsRes.data || [];
    const recentConvsSlice = convs.slice(0, 8);
    const recentConvIds = recentConvsSlice.map((c) => String(c.id));
    const recentDiscList = recentDiscsRes.data || [];
    const recentDiscIds = recentDiscList.map((d) => String(d.id));

    const [suspendedRes, githubRes, commentsRes, convMembersRes, convMsgsRes] = await Promise.all([
      adminSb.from('profiles').select('user_id', { count: 'exact', head: true }).eq('account_state', 'suspended'),
      adminSb.from('github_connections').select('user_id', { count: 'exact', head: true }),
      recentDiscIds.length > 0
        ? adminSb.from('discussion_comments').select('discussion_id').in('discussion_id', recentDiscIds).eq('is_deleted', false)
        : Promise.resolve({ data: [] as Array<{ discussion_id: string }> }),
      recentConvIds.length > 0
        ? adminSb.from('conversation_members').select('conversation_id').in('conversation_id', recentConvIds)
        : Promise.resolve({ data: [] as Array<{ conversation_id: string }> }),
      recentConvIds.length > 0
        ? adminSb.from('messages').select('conversation_id').in('conversation_id', recentConvIds).eq('is_deleted', false)
        : Promise.resolve({ data: [] as Array<{ conversation_id: string }> }),
    ]);

    const commentCountMap = new Map<string, number>();
    for (const c of commentsRes.data || []) {
      const id = String(c.discussion_id);
      commentCountMap.set(id, (commentCountMap.get(id) || 0) + 1);
    }
    const memberCountMap = new Map<string, number>();
    for (const m of convMembersRes.data || []) {
      const id = String(m.conversation_id);
      memberCountMap.set(id, (memberCountMap.get(id) || 0) + 1);
    }
    const msgCountMap = new Map<string, number>();
    for (const m of convMsgsRes.data || []) {
      const id = String(m.conversation_id);
      msgCountMap.set(id, (msgCountMap.get(id) || 0) + 1);
    }

    const profileName = new Map(
      (profilesRes.data || []).map((p) => [String(p.user_id), String(p.display_name || p.full_name || 'Member')]),
    );
    const catName = new Map((discCatsRes.data || []).map((c) => [String(c.id), String(c.name)]));

    const pendingShowcase = (pendingShowcaseListRes.data || []).map((se) => ({
      id: se.id,
      title: se.title,
      description: se.description,
      category: se.category,
      status: se.status,
      created_at: se.created_at,
      submitter_name: profileName.get(String(se.submitted_by)) || 'Member',
    }));

    const recentDiscussions = recentDiscList.map((d) => ({
      id: d.id,
      title: d.title,
      created_at: d.created_at,
      category: catName.get(String(d.category_id)) || 'General',
      author_name: profileName.get(String(d.author_id)) || 'Member',
      comment_count: commentCountMap.get(String(d.id)) || 0,
    }));

    const recentConversations = recentConvsSlice.map((c) => ({
      id: c.id,
      type: c.type,
      label:
        c.type === 'direct'
          ? 'Private direct conversation'
          : String(c.name || '').trim() || (c.type === 'project' ? 'Project conversation' : 'Group conversation'),
      member_count: memberCountMap.get(String(c.id)) || 0,
      message_count: msgCountMap.get(String(c.id)) || 0,
      last_activity: c.updated_at || c.created_at,
    }));

    res.json({
      kpis: {
        totalUsers: totalUsersRes.count || 0,
        activeMembers: activeMembersRes.count || 0,
        suspendedUsers: suspendedRes.count || 0,
        githubConnectedUsers: githubRes.count || 0,
        totalProjects: totalProjectsRes.count || 0,
        pendingReports: pendingReportsRes.count || 0,
        pendingShowcase: pendingShowcaseCountRes.count || 0,
        publishedShowcase: publishedShowcaseRes.count || 0,
        communityDiscussions: discussionsCountRes.count || 0,
        totalConversations: convs.length,
        directConversations: convs.filter((c) => c.type === 'direct').length,
        groupConversations: convs.filter((c) => c.type === 'group').length,
        projectConversations: convs.filter((c) => c.type === 'project').length,
        totalMessages: messagesCountRes.count || 0,
      },
      pendingShowcase,
      recentDiscussions,
      recentConversations,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load super dashboard.' });
  }
});

// ==================== B. USER MANAGEMENT ====================
router.get('/users', requireStaff, async (req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const q = String(req.query.q || '').trim().toLowerCase();
  const state = String(req.query.state || '').trim();
  const role = String(req.query.role || '').trim();

  try {
    const [profilesRes, rolesRes, instRes, reportsRes] = await Promise.all([
      adminSb.from('profiles').select('*').order('created_at', { ascending: false }),
      adminSb.from('user_roles').select('user_id, role'),
      adminSb.from('institutions').select('id, name'),
      adminSb.from('reports').select('target_id').eq('target_type', 'user'),
    ]);

    if (profilesRes.error) {
      res.status(500).json({ error: profilesRes.error.message });
      return;
    }

    const roleMap = new Map((rolesRes.data || []).map((r) => [String(r.user_id), String(r.role)]));
    const instMap = new Map((instRes.data || []).map((i) => [String(i.id), String(i.name)]));
    const reportCounts = new Map<string, number>();
    for (const r of reportsRes.data || []) {
      const id = String(r.target_id);
      reportCounts.set(id, (reportCounts.get(id) || 0) + 1);
    }

    const users = (profilesRes.data || [])
      .map((pr) => {
        const uidStr = String(pr.user_id);
        const userRole = roleMap.get(uidStr) || 'member';
        return {
          id: uidStr,
          email: String(pr.email || ''),
          auth_provider: 'supabase',
          account_state: String(pr.account_state || 'onboarding_incomplete'),
          onboarding_step: Number(pr.onboarding_step || 1),
          created_at: String(pr.created_at || ''),
          role: userRole,
          username: String(pr.username || ''),
          full_name: String(pr.full_name || ''),
          display_name: String(pr.display_name || ''),
          is_independent: Boolean(pr.is_independent),
          institution_verified: Boolean(pr.institution_verified),
          specialisation: String(pr.specialisation || ''),
          experience_level: String(pr.experience_level || ''),
          institution_name: pr.institution_id ? instMap.get(String(pr.institution_id)) || null : null,
          report_count: reportCounts.get(uidStr) || 0,
        };
      })
      .filter((u) => {
        if (state && u.account_state !== state) return false;
        if (role && u.role !== role) return false;
        if (q) {
          const hay = `${u.email} ${u.full_name} ${u.username} ${u.display_name}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load users.' });
  }
});

router.get('/users/:id', requireStaff, async (req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  try {
    const [profRes, roleRes, projRes, discRes, repRes] = await Promise.all([
      adminSb.from('profiles').select('*').eq('user_id', req.params.id).maybeSingle(),
      adminSb.from('user_roles').select('role').eq('user_id', req.params.id).maybeSingle(),
      adminSb.from('projects').select('id, title, slug, recruitment_status').eq('owner_id', req.params.id),
      adminSb.from('discussions').select('id', { count: 'exact', head: true }).eq('author_id', req.params.id),
      adminSb.from('reports').select('*').eq('target_type', 'user').eq('target_id', req.params.id),
    ]);
    if (profRes.error) {
      res.status(500).json({ error: profRes.error.message });
      return;
    }
    if (!profRes.data) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const p = profRes.data as Record<string, unknown>;
    const [instRes, progRes] = await Promise.all([
      p.institution_id
        ? adminSb.from('institutions').select('name').eq('id', String(p.institution_id)).maybeSingle()
        : Promise.resolve({ data: null }),
      p.programme_id
        ? adminSb.from('programmes').select('name').eq('id', String(p.programme_id)).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    res.json({
      user: {
        ...p,
        id: p.user_id,
        role: roleRes.data?.role ? String(roleRes.data.role) : 'member',
        institution_name: instRes.data?.name || null,
        programme_name: progRes.data?.name || null,
      },
      activity: {
        projectsOwned: projRes.data || [],
        discussionsCount: discRes.count || 0,
        reportsAgainst: repRes.data || [],
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load user details.' });
  }
});

router.patch('/users/:id/state', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const targetId = req.params.id;
  const nextState = String(req.body?.accountState || '');
  const reason = String(req.body?.reason || '').trim();
  if (!['active', 'suspended', 'deactivated'].includes(nextState)) {
    res.status(400).json({ error: 'Invalid account state.' });
    return;
  }
  if (targetId === req.authUser!.id) {
    res.status(400).json({ error: 'You cannot suspend or deactivate your own admin account.' });
    return;
  }
  if (!UUID_RE.test(targetId)) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const { data } = await adminSb.from('user_roles').select('role').eq('user_id', targetId).maybeSingle();
  const targetRole = data?.role ? String(data.role) : undefined;

  if (targetRole === 'super_admin' && req.authUser!.role !== 'super_admin') {
    res.status(403).json({ error: 'Only a Super Administrator can modify another Super Administrator.' });
    return;
  }

  const action =
    nextState === 'suspended'
      ? 'USER_SUSPENDED'
      : nextState === 'deactivated'
        ? 'USER_DEACTIVATED'
        : 'USER_ACTIVATED';

  const { error } = await adminSb
    .from('profiles')
    .update({ account_state: nextState, updated_at: new Date().toISOString() })
    .eq('user_id', targetId);
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  await writeSupabaseAuditLog(req.authUser!.id, action, 'user', targetId, { reason });
  const sbNotifId = await createSupabaseNotification({
    userId: targetId,
    type: 'admin_notice',
    title: `Account status updated: ${nextState}`,
    body: reason || `Your account status has been set to ${nextState}.`,
    linkUrl: '/app/settings',
  });
  if (sbNotifId) broadcastToUser(targetId, 'notification:new', { id: sbNotifId });
  res.json({ accountState: nextState });
});

router.post('/users/:id/verify-institution', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const verified = Boolean(req.body?.verified);
  const nowIso = new Date().toISOString();
  await adminSb
    .from('profiles')
    .update({ institution_verified: verified, updated_at: nowIso })
    .eq('user_id', req.params.id);
  await adminSb
    .from('institution_verifications')
    .update({ status: verified ? 'verified' : 'rejected', reviewed_by: req.authUser!.id, updated_at: nowIso })
    .eq('user_id', req.params.id)
    .eq('status', 'pending');
  await writeSupabaseAuditLog(
    req.authUser!.id,
    verified ? 'INSTITUTION_VERIFIED' : 'INSTITUTION_UNVERIFIED',
    'user',
    req.params.id,
    {},
  );
  res.json({ verified });
});

// ==================== C. PROJECT MANAGEMENT ====================
router.get('/projects', requireStaff, async (req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim();
  const status = String(req.query.status || '').trim();

  try {
    let query = adminSb.from('projects').select('*').order('created_at', { ascending: false });
    if (category) query = query.eq('category', category);
    if (status) query = query.eq('recruitment_status', status);
    const [projRes, profRes, memRes, taskRes, showcaseRes] = await Promise.all([
      query,
      adminSb.from('profiles').select('user_id, display_name, full_name, username'),
      adminSb.from('project_members').select('project_id'),
      adminSb.from('tasks').select('project_id'),
      adminSb.from('showcase_entries').select('id, project_id, slug, status, is_featured'),
    ]);
    if (projRes.error) {
      res.status(500).json({ error: projRes.error.message });
      return;
    }
    const profMap = new Map(
      (profRes.data || []).map((p) => [
        String(p.user_id),
        {
          display_name: String(p.display_name || p.full_name || 'Member'),
          username: String(p.username || ''),
        },
      ]),
    );
    const memberCounts = new Map<string, number>();
    for (const m of memRes.data || []) {
      const pid = String(m.project_id);
      memberCounts.set(pid, (memberCounts.get(pid) || 0) + 1);
    }
    const taskCounts = new Map<string, number>();
    for (const t of taskRes.data || []) {
      const pid = String(t.project_id);
      taskCounts.set(pid, (taskCounts.get(pid) || 0) + 1);
    }
    const showcaseByProj = new Map<string, { id: string; slug: string; status: string; is_featured: boolean }>();
    for (const se of showcaseRes.data || []) {
      if (!se.project_id) continue;
      const pid = String(se.project_id);
      const existing = showcaseByProj.get(pid);
      if (!existing || se.status === 'approved') {
        showcaseByProj.set(pid, {
          id: String(se.id),
          slug: String(se.slug),
          status: String(se.status),
          is_featured: Boolean(se.is_featured),
        });
      }
    }
    let projects = (projRes.data || []).map((p) => {
      const owner = profMap.get(String(p.owner_id));
      const showcase = showcaseByProj.get(String(p.id));
      return {
        ...p,
        owner_name: owner?.display_name || 'Member',
        owner_username: owner?.username || '',
        member_count: memberCounts.get(String(p.id)) || 0,
        task_count: taskCounts.get(String(p.id)) || 0,
        showcase_id: showcase?.id || null,
        showcase_slug: showcase?.slug || null,
        showcase_status: showcase?.status || null,
      };
    });
    if (q) {
      projects = projects.filter(
        (p) =>
          String((p as Record<string, unknown>).title || '').toLowerCase().includes(q) ||
          p.owner_name.toLowerCase().includes(q),
      );
    }
    res.json({ projects });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load projects.' });
  }
});

router.patch('/projects/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const { isFeatured, isHidden, recruitmentStatus, visibility } = req.body as {
    isFeatured?: boolean;
    isHidden?: boolean;
    recruitmentStatus?: string;
    visibility?: 'members_only' | 'public_summary';
  };
  const validVisibility = visibility === 'public_summary' || visibility === 'members_only' ? visibility : undefined;
  const { data: proj } = await adminSb.from('projects').select('*').eq('id', req.params.id).maybeSingle();
  if (!proj) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const nextFeatured = isFeatured !== undefined ? Boolean(isFeatured) : Boolean(proj.is_featured);
  const nextVisibility =
    validVisibility || (isFeatured === true ? 'public_summary' : String(proj.visibility || 'members_only'));
  const { error } = await adminSb
    .from('projects')
    .update({
      is_featured: nextFeatured,
      is_hidden: isHidden !== undefined ? Boolean(isHidden) : Boolean(proj.is_hidden),
      recruitment_status: recruitmentStatus || String(proj.recruitment_status),
      visibility: nextVisibility,
      updated_at: new Date().toISOString(),
    })
    .eq('id', req.params.id);
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  await writeSupabaseAuditLog(req.authUser!.id, 'ADMIN_PROJECT_UPDATED', 'project', req.params.id, {
    isFeatured: nextFeatured,
    isHidden,
    recruitmentStatus,
    visibility: nextVisibility,
  });
  res.json({ ok: true, visibility: nextVisibility, isFeatured: nextFeatured });
});

// Publish or approve an existing project directly to the public Showcase and Homepage
router.post('/projects/:id/publish-showcase', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const { data: proj, error: projErr } = await adminSb
    .from('projects')
    .select('*')
    .eq('id', req.params.id)
    .maybeSingle();

  if (projErr || !proj) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const completionDate = nowIso.slice(0, 10);

  await adminSb
    .from('projects')
    .update({ visibility: 'public_summary', is_hidden: false, is_featured: true, updated_at: nowIso })
    .eq('id', String(proj.id));

  const { data: existing } = await adminSb
    .from('showcase_entries')
    .select('id, slug')
    .eq('project_id', String(proj.id))
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing) {
    const { error: updErr } = await adminSb
      .from('showcase_entries')
      .update({
        status: 'approved',
        is_featured: true,
        reviewed_by: req.authUser!.id,
        review_note: 'Approved and published from Project Management.',
        updated_at: nowIso,
      })
      .eq('id', String(existing.id));
    if (updErr) {
      res.status(500).json({ error: `Could not approve showcase entry: ${updErr.message}` });
      return;
    }
    await writeSupabaseAuditLog(req.authUser!.id, 'SHOWCASE_PUBLISHED_FROM_PROJECT', 'showcase', String(existing.id), {
      projectId: String(proj.id),
      title: String(proj.title),
    });
    res.json({ id: String(existing.id), slug: String(existing.slug), status: 'approved' });
    return;
  }

  const baseSlug = slugify(String(proj.slug || proj.title)) || 'showcase';
  let slug = baseSlug;
  let n = 1;
  while (true) {
    const { data: clash } = await adminSb.from('showcase_entries').select('id').eq('slug', slug).maybeSingle();
    if (!clash) break;
    slug = `${baseSlug}-${n++}`;
  }

  const rawTech = Array.isArray(proj.tech_stack) ? proj.tech_stack : [];
  const techStack = rawTech.length > 0 ? rawTech : [String(proj.category || 'Software')];
  const images = proj.cover_image_url ? [String(proj.cover_image_url)] : [];
  const description = String(proj.description || proj.summary || proj.title).trim();
  const problemSolved = String(proj.problem_statement || proj.summary || 'Built collaboratively on DEVBUILD.').trim();

  const { data: created, error: createErr } = await adminSb
    .from('showcase_entries')
    .insert({
      project_id: String(proj.id),
      slug,
      submitted_by: String(proj.owner_id),
      title: String(proj.title),
      description,
      problem_solved: problemSolved,
      category: String(proj.category || 'Web Development'),
      tech_stack: techStack,
      images,
      github_url: String(proj.github_repo_url || ''),
      live_url: String(proj.live_deployment_url || ''),
      completion_date: completionDate,
      status: 'approved',
      is_featured: true,
      reviewed_by: req.authUser!.id,
      review_note: 'Published directly by administrator.',
    })
    .select('id, slug')
    .single();

  if (createErr || !created) {
    res.status(500).json({ error: `Could not publish project to Showcase: ${createErr?.message || 'Database error.'}` });
    return;
  }

  const { data: members } = await adminSb
    .from('project_members')
    .select('user_id, role')
    .eq('project_id', String(proj.id));
  const memberIds = (members || []).map((m) => String(m.user_id));
  if (memberIds.length > 0) {
    const { data: profs } = await adminSb
      .from('profiles')
      .select('user_id, display_name, full_name')
      .in('user_id', memberIds);
    const nameMap = new Map(
      (profs || []).map((p) => [String(p.user_id), String(p.display_name || p.full_name || 'DEVBUILD Member')]),
    );
    await adminSb.from('showcase_contributors').insert(
      (members || []).map((m) => ({
        showcase_id: String(created.id),
        user_id: String(m.user_id),
        display_name: nameMap.get(String(m.user_id)) || 'DEVBUILD Member',
        contribution_role: String(m.role || 'Contributor'),
        approved_public: true,
      })),
    );
  }

  await writeSupabaseAuditLog(req.authUser!.id, 'SHOWCASE_PUBLISHED_FROM_PROJECT', 'showcase', String(created.id), {
    projectId: String(proj.id),
    title: String(proj.title),
  });
  res.status(201).json({ id: String(created.id), slug: String(created.slug), status: 'approved' });
});

router.delete('/projects/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const { data: proj } = await adminSb.from('projects').select('id, title').eq('id', req.params.id).maybeSingle();
  if (!proj) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  await adminSb.from('projects').delete().eq('id', String(proj.id));
  await writeSupabaseAuditLog(req.authUser!.id, 'PROJECT_REMOVED', 'project', String(proj.id), {
    title: String(proj.title),
  });
  res.json({ ok: true });
});

// ==================== D. COMMUNITY MODERATION & REPORTS ====================
router.get('/discussions', requireStaff, async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [discRes, catRes, profRes, comRes] = await Promise.all([
      adminSb.from('discussions').select('*').order('created_at', { ascending: false }),
      adminSb.from('discussion_categories').select('id, name'),
      adminSb.from('profiles').select('user_id, display_name, full_name, username'),
      adminSb.from('discussion_comments').select('discussion_id'),
    ]);
    if (discRes.error) {
      res.status(500).json({ error: discRes.error.message });
      return;
    }
    const catMap = new Map((catRes.data || []).map((c) => [String(c.id), String(c.name)]));
    const profMap = new Map(
      (profRes.data || []).map((p) => [
        String(p.user_id),
        {
          name: String(p.display_name || p.full_name || 'Member'),
          username: String(p.username || ''),
        },
      ]),
    );
    const comCounts = new Map<string, number>();
    for (const c of comRes.data || []) {
      const did = String(c.discussion_id);
      comCounts.set(did, (comCounts.get(did) || 0) + 1);
    }
    const discussions = (discRes.data || []).map((d) => {
      const author = profMap.get(String(d.author_id));
      return {
        ...d,
        category_name: catMap.get(String(d.category_id)) || 'General',
        author_name: author?.name || 'Member',
        author_username: author?.username || '',
        comment_count: comCounts.get(String(d.id)) || 0,
      };
    });
    res.json({ discussions });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load discussions.' });
  }
});

router.get('/reports', requireStaff, async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [repRes, modRes, profRes] = await Promise.all([
      adminSb.from('reports').select('*').order('created_at', { ascending: false }),
      adminSb.from('moderation_actions').select('*').order('created_at', { ascending: false }).limit(100),
      adminSb.from('profiles').select('user_id, display_name, full_name, username'),
    ]);
    if (repRes.error || modRes.error) {
      res.status(500).json({ error: repRes.error?.message || modRes.error?.message || 'Unable to load reports.' });
      return;
    }
    const profMap = new Map(
      (profRes.data || []).map((p) => [
        String(p.user_id),
        {
          name: String(p.display_name || p.full_name || 'Member'),
          username: String(p.username || ''),
        },
      ]),
    );
    const reports = (repRes.data || [])
      .map((r) => {
        const reporter = profMap.get(String(r.reporter_id));
        const reviewer = r.reviewed_by ? profMap.get(String(r.reviewed_by)) : undefined;
        return {
          ...r,
          reporter_name: reporter?.name || 'Member',
          reporter_username: reporter?.username || '',
          reviewer_name: reviewer?.name || null,
        };
      })
      .sort((a, b) => {
        const rankA = (a as Record<string, unknown>).status === 'pending' ? 0 : 1;
        const rankB = (b as Record<string, unknown>).status === 'pending' ? 0 : 1;
        return rankA - rankB;
      });
    const moderationHistory = (modRes.data || []).map((ma) => ({
      ...ma,
      moderator_name: profMap.get(String(ma.moderator_id))?.name || 'Staff',
    }));
    res.json({ reports, moderationHistory });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load reports.' });
  }
});

// Strictly audited access to reported private message content ONLY when tied to an active report
router.get('/reports/:id/inspect', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  const { data: report } = await adminSb.from('reports').select('*').eq('id', req.params.id).maybeSingle();
  if (!report) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  const targetType = String(report.target_type);
  const targetId = String(report.target_id);
  let content: unknown = null;
  if (UUID_RE.test(targetId)) {
    if (targetType === 'discussion') {
      const { data } = await adminSb
        .from('discussions')
        .select('id, title, body, is_hidden, is_deleted')
        .eq('id', targetId)
        .maybeSingle();
      content = data;
    } else if (targetType === 'comment') {
      const { data } = await adminSb
        .from('discussion_comments')
        .select('id, body, is_hidden, is_deleted')
        .eq('id', targetId)
        .maybeSingle();
      content = data;
    } else if (targetType === 'message') {
      const { data: msg } = await adminSb
        .from('messages')
        .select('id, body, created_at, sender_id')
        .eq('id', targetId)
        .maybeSingle();
      if (msg) {
        const { data: sender } = await adminSb
          .from('profiles')
          .select('display_name, full_name')
          .eq('user_id', String(msg.sender_id))
          .maybeSingle();
        content = {
          id: msg.id,
          body: msg.body,
          created_at: msg.created_at,
          sender_name: String(sender?.display_name || sender?.full_name || 'Member'),
        };
      }
      await writeSupabaseAuditLog(req.authUser!.id, 'ACCESSED_REPORTED_PRIVATE_MESSAGE', 'message', targetId, {
        reportId: String(report.id),
      });
    } else if (targetType === 'user') {
      const { data } = await adminSb
        .from('profiles')
        .select('user_id, username, display_name, bio')
        .eq('user_id', targetId)
        .maybeSingle();
      content = data;
    } else if (targetType === 'project') {
      const { data } = await adminSb
        .from('projects')
        .select('id, title, summary, is_hidden')
        .eq('id', targetId)
        .maybeSingle();
      content = data;
    }
  }
  res.json({ report, content });
});

router.post('/moderation/action', requireStaff, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const schema = z.object({
    reportId: z.string().optional(),
    targetType: z.enum(['discussion', 'comment', 'user', 'message', 'project']),
    targetId: z.string().min(1),
    action: z.enum(['hide', 'restore', 'delete', 'suspend_user', 'dismiss_report', 'resolve_report']),
    reason: z.string().min(3).max(500),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid moderation action and reason.' });
    return;
  }

  const { reportId, targetType, targetId, action, reason } = parsed.data;
  const modId = req.authUser!.id;
  const nowIso = new Date().toISOString();

  if (UUID_RE.test(targetId)) {
    if (targetType === 'discussion') {
      if (action === 'hide') await adminSb.from('discussions').update({ is_hidden: true, updated_at: nowIso }).eq('id', targetId);
      if (action === 'restore') await adminSb.from('discussions').update({ is_hidden: false, is_deleted: false, updated_at: nowIso }).eq('id', targetId);
      if (action === 'delete') await adminSb.from('discussions').update({ is_deleted: true, updated_at: nowIso }).eq('id', targetId);
    } else if (targetType === 'comment') {
      if (action === 'hide') await adminSb.from('discussion_comments').update({ is_hidden: true, updated_at: nowIso }).eq('id', targetId);
      if (action === 'restore') await adminSb.from('discussion_comments').update({ is_hidden: false, is_deleted: false, updated_at: nowIso }).eq('id', targetId);
      if (action === 'delete') await adminSb.from('discussion_comments').update({ is_deleted: true, updated_at: nowIso }).eq('id', targetId);
    } else if (targetType === 'project') {
      if (action === 'hide') await adminSb.from('projects').update({ is_hidden: true, updated_at: nowIso }).eq('id', targetId);
      if (action === 'restore') await adminSb.from('projects').update({ is_hidden: false, updated_at: nowIso }).eq('id', targetId);
    } else if (targetType === 'user' && action === 'suspend_user') {
      await adminSb.from('profiles').update({ account_state: 'suspended', updated_at: nowIso }).eq('user_id', targetId);
    }
  }

  if (reportId && UUID_RE.test(reportId)) {
    const nextStatus = action === 'dismiss_report' ? 'dismissed' : 'resolved';
    await adminSb
      .from('reports')
      .update({ status: nextStatus, reviewed_by: modId, resolution_note: reason, updated_at: nowIso })
      .eq('id', reportId);
  }

  await adminSb.from('moderation_actions').insert({
    moderator_id: modId,
    target_type: targetType,
    target_id: targetId,
    action,
    reason,
  });

  await writeSupabaseAuditLog(modId, `MODERATION_${action.toUpperCase()}`, targetType, targetId, { reason, reportId });
  res.json({ ok: true });
});

// ==================== E. SKILLS MANAGEMENT ====================
router.get('/skills', requireStaff, async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [catRes, skillRes, psRes, sugRes, profRes] = await Promise.all([
      adminSb.from('skill_categories').select('*').order('sort_order', { ascending: true }).order('name', { ascending: true }),
      adminSb.from('skills').select('*').order('name', { ascending: true }),
      adminSb.from('profile_skills').select('skill_id'),
      adminSb.from('suggested_skills').select('*').order('created_at', { ascending: false }),
      adminSb.from('profiles').select('user_id, display_name, full_name'),
    ]);
    if (catRes.error || skillRes.error || sugRes.error) {
      res.status(500).json({ error: catRes.error?.message || skillRes.error?.message || sugRes.error?.message || 'Unable to load skills.' });
      return;
    }
    const catMap = new Map((catRes.data || []).map((c) => [String(c.id), c]));
    const profMap = new Map(
      (profRes.data || []).map((p) => [String(p.user_id), String(p.display_name || p.full_name || 'Member')]),
    );
    const skillCounts = new Map<string, number>();
    for (const ps of psRes.data || []) {
      const sid = String(ps.skill_id);
      skillCounts.set(sid, (skillCounts.get(sid) || 0) + 1);
    }
    const skills = (skillRes.data || [])
      .map((s) => ({
        ...s,
        category_name: String(catMap.get(String(s.category_id))?.name || 'General'),
        _sort: Number(catMap.get(String(s.category_id))?.sort_order ?? 99),
        member_count: skillCounts.get(String(s.id)) || 0,
      }))
      .sort((a, b) => a._sort - b._sort || String((a as Record<string, unknown>).name || '').localeCompare(String((b as Record<string, unknown>).name || '')))
      .map(({ _sort: _omit, ...rest }) => rest);
    const suggestions = (sugRes.data || [])
      .map((ss) => ({
        ...ss,
        suggester_name: profMap.get(String(ss.user_id)) || 'Member',
        category_name: ss.category_id ? String(catMap.get(String(ss.category_id))?.name || '') : null,
      }))
      .sort((a, b) => {
        const rankA = (a as Record<string, unknown>).status === 'pending' ? 0 : 1;
        const rankB = (b as Record<string, unknown>).status === 'pending' ? 0 : 1;
        return rankA - rankB;
      });
    res.json({ categories: catRes.data || [], skills, suggestions });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load skills.' });
  }
});

router.post('/skill-categories', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();
  if (name.length < 2) {
    res.status(400).json({ error: 'Category name is required.' });
    return;
  }
  const { data, error } = await adminSb
    .from('skill_categories')
    .insert({ name, slug: slugify(name), description, sort_order: 99 })
    .select('id')
    .single();
  if (error || !data) {
    res.status(400).json({ error: error?.message || 'Could not create category.' });
    return;
  }
  await writeSupabaseAuditLog(req.authUser!.id, 'SKILL_CATEGORY_CREATED', 'skill_category', String(data.id), { name });
  res.status(201).json({ id: String(data.id) });
});

router.post('/skills', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const name = String(req.body?.name || '').trim();
  const categoryId = String(req.body?.categoryId || '').trim();
  if (name.length < 1 || !categoryId || !UUID_RE.test(categoryId)) {
    res.status(400).json({ error: 'Skill name and valid category are required.' });
    return;
  }
  const { data, error } = await adminSb
    .from('skills')
    .insert({ category_id: categoryId, name, slug: slugify(name), is_active: true })
    .select('id')
    .single();
  if (error || !data) {
    res.status(400).json({ error: error?.message || 'Could not create skill.' });
    return;
  }
  await writeSupabaseAuditLog(req.authUser!.id, 'SKILL_CREATED', 'skill', String(data.id), { name });
  res.status(201).json({ id: String(data.id) });
});

router.patch('/skills/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Skill not found.' });
    return;
  }
  const { data: skill } = await adminSb.from('skills').select('*').eq('id', req.params.id).maybeSingle();
  if (!skill) {
    res.status(404).json({ error: 'Skill not found.' });
    return;
  }
  const name = req.body.name ? String(req.body.name).trim() : String(skill.name);
  const categoryId = req.body.categoryId ? String(req.body.categoryId) : String(skill.category_id);
  const isActive = req.body.isActive !== undefined ? Boolean(req.body.isActive) : Boolean(skill.is_active);
  const { error } = await adminSb
    .from('skills')
    .update({
      name,
      slug: slugify(name),
      category_id: categoryId,
      is_active: isActive,
      updated_at: new Date().toISOString(),
    })
    .eq('id', req.params.id);
  if (error) {
    res.status(400).json({ error: error.message });
    return;
  }
  await writeSupabaseAuditLog(req.authUser!.id, 'SKILL_UPDATED', 'skill', req.params.id, { name, isActive });
  res.json({ ok: true });
});

router.post('/suggested-skills/:id/decide', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const decision = String(req.body?.decision || '');
  const categoryId = String(req.body?.categoryId || '');
  if (!['approved', 'rejected'].includes(decision)) {
    res.status(400).json({ error: 'Invalid decision.' });
    return;
  }
  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Suggestion not found.' });
    return;
  }
  const { data: sug } = await adminSb.from('suggested_skills').select('*').eq('id', req.params.id).maybeSingle();
  if (!sug) {
    res.status(404).json({ error: 'Suggestion not found.' });
    return;
  }
  await adminSb
    .from('suggested_skills')
    .update({ status: decision, reviewed_by: req.authUser!.id })
    .eq('id', String(sug.id));
  if (decision === 'approved') {
    let catId = (categoryId && UUID_RE.test(categoryId) ? categoryId : '') || (sug.category_id ? String(sug.category_id) : '');
    if (!catId) {
      const { data: firstCat } = await adminSb.from('skill_categories').select('id').limit(1).maybeSingle();
      catId = firstCat?.id ? String(firstCat.id) : '';
    }
    if (catId) {
      const { error: insErr } = await adminSb.from('skills').insert({
        category_id: catId,
        name: String(sug.name),
        slug: slugify(String(sug.name)),
        is_active: true,
      });
      if (insErr && insErr.code !== '23505') {
        console.error('[DEVBUILD Admin] Skill approval insert failed:', insErr.message);
      }
    }
  }
  await writeSupabaseAuditLog(req.authUser!.id, `SUGGESTED_SKILL_${decision.toUpperCase()}`, 'suggested_skill', String(sug.id), {
    name: String(sug.name),
  });
  res.json({ status: decision });
});

// ==================== F. INSTITUTION & PROGRAMME MANAGEMENT ====================
router.get('/institutions', requireStaff, async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [instRes, progRes, verRes, profRes] = await Promise.all([
      adminSb.from('institutions').select('*').order('name', { ascending: true }),
      adminSb.from('programmes').select('*').order('name', { ascending: true }),
      adminSb.from('institution_verifications').select('*').order('created_at', { ascending: false }),
      adminSb.from('profiles').select('user_id, display_name, full_name, username, email, institution_id'),
    ]);
    if (instRes.error || progRes.error || verRes.error) {
      res.status(500).json({ error: instRes.error?.message || progRes.error?.message || verRes.error?.message || 'Unable to load institutions.' });
      return;
    }
    const instMap = new Map((instRes.data || []).map((i) => [String(i.id), String(i.name)]));
    const profMap = new Map(
      (profRes.data || []).map((p) => [
        String(p.user_id),
        {
          display_name: String(p.display_name || p.full_name || 'Member'),
          username: String(p.username || ''),
          email: String(p.email || ''),
        },
      ]),
    );
    const memberCounts = new Map<string, number>();
    for (const p of profRes.data || []) {
      if (p.institution_id) {
        const iid = String(p.institution_id);
        memberCounts.set(iid, (memberCounts.get(iid) || 0) + 1);
      }
    }
    const institutions = (instRes.data || []).map((i) => ({
      ...i,
      member_count: memberCounts.get(String(i.id)) || 0,
    }));
    const programmes = (progRes.data || [])
      .map((p) => ({
        ...p,
        institution_name: instMap.get(String(p.institution_id)) || '',
      }))
      .sort((a, b) => a.institution_name.localeCompare(b.institution_name));
    const verificationRequests = (verRes.data || [])
      .map((iv) => {
        const p = profMap.get(String(iv.user_id));
        return {
          ...iv,
          display_name: p?.display_name || 'Member',
          username: p?.username || '',
          email: p?.email || '',
          institution_name: instMap.get(String(iv.institution_id)) || '',
        };
      })
      .sort((a, b) => {
        const rankA = (a as Record<string, unknown>).status === 'pending' ? 0 : 1;
        const rankB = (b as Record<string, unknown>).status === 'pending' ? 0 : 1;
        return rankA - rankB;
      });
    res.json({ institutions, programmes, verificationRequests });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load institutions.' });
  }
});

router.post('/institutions', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const schema = z.object({
    name: z.string().min(2).max(140),
    shortCode: z.string().min(2).max(20),
    country: z.string().min(2).max(80),
    verificationDomain: z.string().max(120).optional().default(''),
    verificationMethod: z.enum(['email_domain', 'admin_assisted']).default('admin_assisted'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid institution details required.' });
    return;
  }
  const { data, error } = await adminSb
    .from('institutions')
    .insert({
      name: parsed.data.name.trim(),
      short_code: parsed.data.shortCode.trim().toUpperCase(),
      country: parsed.data.country.trim(),
      verification_domain: parsed.data.verificationDomain.trim() || null,
      verification_method: parsed.data.verificationMethod,
    })
    .select('id')
    .single();
  if (error || !data) {
    res.status(400).json({ error: error?.message || 'Could not create institution.' });
    return;
  }
  await writeSupabaseAuditLog(req.authUser!.id, 'INSTITUTION_CREATED', 'institution', String(data.id), {
    name: parsed.data.name,
  });
  res.status(201).json({ id: String(data.id) });
});

router.patch('/institutions/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Institution not found.' });
    return;
  }
  const { data: inst } = await adminSb.from('institutions').select('*').eq('id', req.params.id).maybeSingle();
  if (!inst) {
    res.status(404).json({ error: 'Institution not found.' });
    return;
  }
  const { error } = await adminSb
    .from('institutions')
    .update({
      name: req.body.name ? String(req.body.name).trim() : String(inst.name),
      short_code: req.body.shortCode ? String(req.body.shortCode).trim().toUpperCase() : String(inst.short_code),
      country: req.body.country ? String(req.body.country).trim() : String(inst.country),
      verification_domain:
        req.body.verificationDomain !== undefined
          ? String(req.body.verificationDomain).trim() || null
          : inst.verification_domain,
      verification_method: String(req.body.verificationMethod || inst.verification_method),
      is_active: req.body.isActive !== undefined ? Boolean(req.body.isActive) : Boolean(inst.is_active),
    })
    .eq('id', req.params.id);
  if (error) {
    res.status(400).json({ error: error.message });
    return;
  }
  res.json({ ok: true });
});

router.post('/programmes', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const institutionId = String(req.body?.institutionId || '');
  const name = String(req.body?.name || '').trim();
  const degreeType = String(req.body?.degreeType || 'B.Sc.').trim();
  if (!institutionId || !UUID_RE.test(institutionId) || name.length < 2) {
    res.status(400).json({ error: 'Valid institution and programme name are required.' });
    return;
  }
  const { data, error } = await adminSb
    .from('programmes')
    .insert({ institution_id: institutionId, name, degree_type: degreeType })
    .select('id')
    .single();
  if (error || !data) {
    res.status(400).json({ error: error?.message || 'Could not create programme.' });
    return;
  }
  await writeSupabaseAuditLog(req.authUser!.id, 'PROGRAMME_CREATED', 'programme', String(data.id), { name });
  res.status(201).json({ id: String(data.id) });
});

router.post('/institution-verifications/:id/decide', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const decision = String(req.body?.decision || '');
  if (!['verified', 'rejected'].includes(decision)) {
    res.status(400).json({ error: 'Decision must be verified or rejected.' });
    return;
  }
  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Verification request not found.' });
    return;
  }
  const { data: reqRow } = await adminSb
    .from('institution_verifications')
    .select('id, user_id')
    .eq('id', req.params.id)
    .maybeSingle();
  if (!reqRow) {
    res.status(404).json({ error: 'Verification request not found.' });
    return;
  }
  const nowIso = new Date().toISOString();
  await adminSb
    .from('institution_verifications')
    .update({
      status: decision,
      reviewed_by: req.authUser!.id,
      review_note: String(req.body?.reviewNote || ''),
      updated_at: nowIso,
    })
    .eq('id', String(reqRow.id));
  await adminSb
    .from('profiles')
    .update({ institution_verified: decision === 'verified', updated_at: nowIso })
    .eq('user_id', String(reqRow.user_id));
  await writeSupabaseAuditLog(
    req.authUser!.id,
    `INSTITUTION_REQUEST_${decision.toUpperCase()}`,
    'user',
    String(reqRow.user_id),
    {},
  );
  res.json({ status: decision });
});

// ==================== G. SHOWCASE MANAGEMENT ====================
router.get('/showcase', requireStaff, async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [entriesRes, profilesRes] = await Promise.all([
      adminSb.from('showcase_entries').select('*').order('created_at', { ascending: false }),
      adminSb.from('profiles').select('user_id, display_name, full_name'),
    ]);
    if (entriesRes.error) {
      res.status(500).json({ error: entriesRes.error.message });
      return;
    }
    const names = new Map(
      (profilesRes.data || []).map((p) => [
        String(p.user_id),
        String(p.display_name || p.full_name || 'Member'),
      ]),
    );
    const entries = [...(entriesRes.data || [])]
      .sort((a, b) => {
        const rankA = a.status === 'pending' ? 1 : 2;
        const rankB = b.status === 'pending' ? 1 : 2;
        if (rankA !== rankB) return rankA - rankB;
        return String(b.created_at).localeCompare(String(a.created_at));
      })
      .map((e) => ({
        ...e,
        submitter_name: names.get(String(e.submitted_by)) || 'Member',
      }));
    res.json({ entries });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load showcase entries.' });
  }
});

router.patch('/showcase/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const parsed = z.object({
    status: z.enum(['pending', 'approved', 'rejected']).optional(),
    isFeatured: z.boolean().optional(),
    reviewNote: z.string().trim().max(1000).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success || (!parsed.data.status && parsed.data.isFeatured === undefined)) {
    res.status(400).json({ error: 'Choose a valid Showcase status or featured setting.' });
    return;
  }

  const { data: entry, error: fetchErr } = await adminSb
    .from('showcase_entries')
    .select('id, submitted_by, title, slug, status, is_featured')
    .eq('id', req.params.id)
    .maybeSingle();

  if (fetchErr || !entry) {
    res.status(404).json({ error: 'Showcase entry not found.' });
    return;
  }

  const status = parsed.data.status || String(entry.status);
  const isFeatured =
    parsed.data.isFeatured !== undefined ? parsed.data.isFeatured : Boolean(entry.is_featured);
  const reviewNote = parsed.data.reviewNote;

  const { error: updErr } = await adminSb
    .from('showcase_entries')
    .update({
      status,
      is_featured: isFeatured,
      reviewed_by: req.authUser!.id,
      review_note: reviewNote,
      updated_at: new Date().toISOString(),
    })
    .eq('id', entry.id);

  if (updErr) {
    res.status(500).json({ error: `Unable to update Showcase entry: ${updErr.message}` });
    return;
  }

  if (status !== entry.status && ['approved', 'rejected'].includes(status)) {
    const notifBody =
      status === 'approved'
        ? 'Your project is now published in the public DEVBUILD Showcase.'
        : reviewNote || 'Submission was not approved.';
    await adminSb.from('notifications').insert({
      user_id: entry.submitted_by,
      type: 'showcase_update',
      title: `Showcase submission ${status}: ${entry.title}`,
      body: notifBody,
      link_url: status === 'approved' ? `/showcase/${entry.slug}` : '/app/showcase',
    });
    broadcastToUser(String(entry.submitted_by), 'notification:new', { type: 'showcase_update' });
  }

  await writeSupabaseAuditLog(req.authUser!.id, 'SHOWCASE_UPDATED', 'showcase', String(entry.id), {
    status,
    isFeatured,
  });
  res.json({ ok: true });
});

router.delete('/showcase/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const { error } = await adminSb.from('showcase_entries').delete().eq('id', req.params.id);
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  await writeSupabaseAuditLog(req.authUser!.id, 'SHOWCASE_REMOVED', 'showcase', req.params.id, {});
  res.json({ ok: true });
});

// ==================== H. ANALYTICS & DOWNLOADABLE CSV REPORTS ====================
router.get('/analytics', requireStaff, async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [catRes, skillRes, psRes, projRes, repRes, profRes, instRes] = await Promise.all([
      adminSb.from('skill_categories').select('id, name'),
      adminSb.from('skills').select('id, category_id'),
      adminSb.from('profile_skills').select('skill_id'),
      adminSb.from('projects').select('category, is_completed, is_hidden'),
      adminSb.from('reports').select('status'),
      adminSb.from('profiles').select('is_independent, institution_id'),
      adminSb.from('institutions').select('id, name'),
    ]);
    if (catRes.error || projRes.error || repRes.error || profRes.error) {
      res.status(500).json({ error: 'Unable to load analytics.' });
      return;
    }
    const catName = new Map((catRes.data || []).map((c) => [String(c.id), String(c.name)]));
    const skillToCat = new Map((skillRes.data || []).map((s) => [String(s.id), String(s.category_id)]));
    const catCounts = new Map<string, number>();
    for (const c of catRes.data || []) catCounts.set(String(c.name), 0);
    for (const ps of psRes.data || []) {
      const cid = skillToCat.get(String(ps.skill_id));
      const cname = cid ? catName.get(cid) : undefined;
      if (cname) catCounts.set(cname, (catCounts.get(cname) || 0) + 1);
    }
    const skillsDistribution = Array.from(catCounts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);

    const projMap = new Map<string, { category: string; total: number; completed: number }>();
    for (const p of projRes.data || []) {
      if (p.is_hidden) continue;
      const cat = String(p.category || 'Other');
      const cur = projMap.get(cat) || { category: cat, total: 0, completed: 0 };
      cur.total += 1;
      if (p.is_completed) cur.completed += 1;
      projMap.set(cat, cur);
    }
    const projectCategories = Array.from(projMap.values()).sort((a, b) => b.total - a.total);

    const modMap = new Map<string, number>();
    for (const r of repRes.data || []) {
      const st = String(r.status || 'pending');
      modMap.set(st, (modMap.get(st) || 0) + 1);
    }
    const moderationStats = Array.from(modMap.entries()).map(([status, count]) => ({ status, count }));

    const instName = new Map((instRes.data || []).map((i) => [String(i.id), String(i.name)]));
    const instMap = new Map<string, number>();
    for (const pr of profRes.data || []) {
      const label = pr.is_independent
        ? 'Independent Developer'
        : (pr.institution_id ? instName.get(String(pr.institution_id)) : undefined) || 'Unspecified';
      instMap.set(label, (instMap.get(label) || 0) + 1);
    }
    const institutionDist = Array.from(instMap.entries())
      .map(([institution, count]) => ({ institution, count }))
      .sort((a, b) => b.count - a.count);

    res.json({ skillsDistribution, projectCategories, moderationStats, institutionDist });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load analytics.' });
  }
});

router.get('/analytics/export', requireAdmin, async (req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const reportType = String(req.query.type || 'users');
  let rows: Array<Record<string, unknown>> = [];

  try {
    if (reportType === 'projects') {
      const [projRes, memRes] = await Promise.all([
        adminSb.from('projects').select('id, title, category, difficulty, recruitment_status, is_completed, created_at'),
        adminSb.from('project_members').select('project_id'),
      ]);
      if (!projRes.error) {
        const memCounts = new Map<string, number>();
        for (const m of memRes.data || []) {
          const pid = String(m.project_id);
          memCounts.set(pid, (memCounts.get(pid) || 0) + 1);
        }
        rows = (projRes.data || []).map((p) => ({
          ...p,
          members: memCounts.get(String(p.id)) || 0,
        }));
      }
    } else if (reportType === 'moderation') {
      const { data, error } = await adminSb
        .from('reports')
        .select('id, target_type, target_id, reason, status, created_at');
      if (!error && data) rows = data;
    } else {
      const [profRes, roleRes] = await Promise.all([
        adminSb
          .from('profiles')
          .select('user_id, email, account_state, display_name, is_independent, institution_verified, created_at'),
        adminSb.from('user_roles').select('user_id, role'),
      ]);
      if (!profRes.error) {
        const roleMap = new Map((roleRes.data || []).map((r) => [String(r.user_id), String(r.role)]));
        rows = (profRes.data || []).map((p) => ({
          id: p.user_id,
          email: p.email,
          account_state: p.account_state,
          role: roleMap.get(String(p.user_id)) || 'member',
          display_name: p.display_name,
          is_independent: p.is_independent,
          institution_verified: p.institution_verified,
          created_at: p.created_at,
        }));
      }
    }
  } catch {
    res.status(500).json({ error: 'Unable to export report.' });
    return;
  }

  const headers = rows.length ? Object.keys(rows[0]) : ['empty'];
  const csvLines = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="devbuild-${reportType}-report.csv"`);
  res.send(csvLines.join('\n'));
});

// ==================== I & J. ROLES, AUDIT LOGS & PLATFORM SETTINGS ====================
router.patch('/roles/:userId', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const targetUserId = req.params.userId;
  const nextRole = String(req.body?.role || '');
  if (!['super_admin', 'admin', 'moderator', 'member'].includes(nextRole)) {
    res.status(400).json({ error: 'Invalid role.' });
    return;
  }

  const { data } = await adminSb.from('user_roles').select('role').eq('user_id', targetUserId).maybeSingle();
  const currentTargetRole = data?.role ? String(data.role) : undefined;

  if (
    (nextRole === 'super_admin' ||
      nextRole === 'admin' ||
      currentTargetRole === 'super_admin' ||
      currentTargetRole === 'admin') &&
    req.authUser!.role !== 'super_admin'
  ) {
    res.status(403).json({ error: 'Only a Super Administrator can grant or revoke Administrator privileges.' });
    return;
  }

  if (targetUserId === req.authUser!.id && nextRole !== 'super_admin') {
    res.status(400).json({ error: 'You cannot demote your own Super Administrator account.' });
    return;
  }

  const { error } = await adminSb.from('user_roles').upsert(
    {
      user_id: targetUserId,
      role: nextRole,
      assigned_by: req.authUser!.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) {
    res.status(500).json({ error: `Unable to update role: ${error.message}` });
    return;
  }
  await writeSupabaseAuditLog(req.authUser!.id, 'ROLE_CHANGED', 'user', targetUserId, {
    previousRole: currentTargetRole || 'member',
    newRole: nextRole,
  });

  res.json({ role: nextRole });
});

router.get('/audit-logs', requireAdmin, async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [logsRes, profilesRes] = await Promise.all([
      adminSb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
      adminSb.from('profiles').select('user_id, display_name, full_name, email'),
    ]);
    if (logsRes.error) {
      res.status(500).json({ error: logsRes.error.message });
      return;
    }
    const profilesMap = new Map(
      (profilesRes.data || []).map((p) => [
        String(p.user_id),
        { name: String(p.display_name || p.full_name || 'Member'), email: String(p.email || '') },
      ]),
    );
    const logs = (logsRes.data || []).map((row) => {
      const actor = row.actor_id ? profilesMap.get(String(row.actor_id)) : undefined;
      return {
        ...row,
        actor_name: actor?.name || 'System',
        actor_email: actor?.email || '',
      };
    });
    res.json({ logs });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load audit logs.' });
  }
});

router.get('/settings', requireAdmin, async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [settingsRes, flagsRes] = await Promise.all([
      adminSb.from('platform_settings').select('*').order('key', { ascending: true }),
      adminSb.from('feature_flags').select('*').order('key', { ascending: true }),
    ]);
    if (settingsRes.error || flagsRes.error) {
      res.status(500).json({ error: settingsRes.error?.message || flagsRes.error?.message || 'Unable to load settings.' });
      return;
    }
    res.json({
      settings: settingsRes.data || [],
      flags: flagsRes.data || [],
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load settings.' });
  }
});

router.put('/settings', requireSuperAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const updates = req.body?.settings as Record<string, string> | undefined;
  const flagUpdates = req.body?.flags as Record<string, boolean> | undefined;
  const nowIso = new Date().toISOString();

  if (updates && Object.keys(updates).length > 0) {
    const rows = Object.entries(updates).map(([key, value]) => ({
      key,
      value: String(value),
      updated_at: nowIso,
    }));
    const { error } = await adminSb.from('platform_settings').upsert(rows, { onConflict: 'key' });
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
  }
  if (flagUpdates && Object.keys(flagUpdates).length > 0) {
    const rows = Object.entries(flagUpdates).map(([key, enabled]) => ({
      key,
      enabled: Boolean(enabled),
      updated_at: nowIso,
    }));
    const { error } = await adminSb.from('feature_flags').upsert(rows, { onConflict: 'key' });
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
  }
  await writeSupabaseAuditLog(req.authUser!.id, 'PLATFORM_SETTINGS_UPDATED', 'platform_settings', 'global', {
    updatedKeys: Object.keys(updates || {}),
    updatedFlags: Object.keys(flagUpdates || {}),
  });

  res.json({ ok: true });
});

// ==================== K. VERIFIED AI KNOWLEDGE BASE & ASSISTANT LOGS ====================
router.get('/knowledge', requireStaff, async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const [artRes, verRes, logRes, profRes] = await Promise.all([
      adminSb.from('knowledge_articles').select('*').order('category', { ascending: true }).order('title', { ascending: true }),
      adminSb.from('knowledge_article_versions').select('article_id'),
      adminSb
        .from('assistant_query_logs')
        .select('id, question, answer_preview, was_unanswered, confidence, source_type, feedback, feedback_note, created_at')
        .order('created_at', { ascending: false })
        .limit(150),
      adminSb.from('profiles').select('user_id, display_name, full_name'),
    ]);
    if (artRes.error || logRes.error) {
      res.status(500).json({ error: artRes.error?.message || logRes.error?.message || 'Unable to load knowledge base.' });
      return;
    }
    const profMap = new Map(
      (profRes.data || []).map((p) => [String(p.user_id), String(p.display_name || p.full_name || 'Staff')]),
    );
    const verCounts = new Map<string, number>();
    for (const v of verRes.data || []) {
      const aid = String(v.article_id);
      verCounts.set(aid, (verCounts.get(aid) || 0) + 1);
    }
    const statusRank = (s: unknown) => (s === 'published' ? 0 : s === 'draft' ? 1 : 2);
    const articles = (artRes.data || [])
      .map((ka) => ({
        ...ka,
        updated_by_name: ka.updated_by ? profMap.get(String(ka.updated_by)) || 'Staff' : null,
        version_count: verCounts.get(String(ka.id)) || 1,
      }))
      .sort((a, b) => statusRank((a as Record<string, unknown>).status) - statusRank((b as Record<string, unknown>).status));
    const allLogs = logRes.data || [];
    const summary = {
      publishedCount: articles.filter((a) => (a as Record<string, unknown>).status === 'published').length,
      draftCount: articles.filter((a) => (a as Record<string, unknown>).status === 'draft').length,
      totalQueries: allLogs.length,
      unansweredCount: allLogs.filter((l) => Boolean(l.was_unanswered)).length,
      lowConfidenceCount: allLogs.filter((l) => l.confidence === 'low').length,
      unhelpfulCount: allLogs.filter((l) => l.feedback === 'unhelpful').length,
      helpfulCount: allLogs.filter((l) => l.feedback === 'helpful').length,
    };
    res.json({ articles, logs: allLogs, summary });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load knowledge base.' });
  }
});

router.post('/knowledge', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const schema = z.object({
    title: z.string().trim().min(3).max(160),
    category: z.string().trim().min(2).max(60).default('General'),
    content: z.string().trim().min(10).max(8000),
    status: z.enum(['draft', 'published', 'archived']).default('published'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Provide a valid title, category, and content.' });
    return;
  }

  const baseSlug = slugify(parsed.data.title) || 'article';
  let slug = baseSlug;
  let n = 1;
  while (true) {
    const { data: exists } = await adminSb.from('knowledge_articles').select('id').eq('slug', slug).maybeSingle();
    if (!exists) break;
    slug = `${baseSlug}-${n++}`;
  }
  const { data: art, error } = await adminSb
    .from('knowledge_articles')
    .insert({
      slug,
      title: parsed.data.title,
      category: parsed.data.category,
      content: parsed.data.content,
      status: parsed.data.status,
      version: 1,
      updated_by: req.authUser!.id,
    })
    .select('id')
    .single();
  if (error || !art) {
    res.status(400).json({ error: error?.message || 'Could not create knowledge article.' });
    return;
  }
  await adminSb.from('knowledge_article_versions').insert({
    article_id: String(art.id),
    version: 1,
    title: parsed.data.title,
    category: parsed.data.category,
    content: parsed.data.content,
    status: parsed.data.status,
    edited_by: req.authUser!.id,
  });
  await writeSupabaseAuditLog(req.authUser!.id, 'KNOWLEDGE_ARTICLE_CREATED', 'knowledge_article', String(art.id), {
    title: parsed.data.title,
    status: parsed.data.status,
  });
  res.status(201).json({ id: String(art.id), slug });
});

router.put('/knowledge/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const schema = z.object({
    title: z.string().trim().min(3).max(160),
    category: z.string().trim().min(2).max(60),
    content: z.string().trim().min(10).max(8000),
    status: z.enum(['draft', 'published', 'archived']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Provide valid article details.' });
    return;
  }
  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Knowledge article not found.' });
    return;
  }
  const { data: existing } = await adminSb.from('knowledge_articles').select('*').eq('id', req.params.id).maybeSingle();
  if (!existing) {
    res.status(404).json({ error: 'Knowledge article not found.' });
    return;
  }
  const nextVersion = Number(existing.version || 1) + 1;
  await adminSb
    .from('knowledge_articles')
    .update({
      title: parsed.data.title,
      category: parsed.data.category,
      content: parsed.data.content,
      status: parsed.data.status,
      version: nextVersion,
      updated_by: req.authUser!.id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', String(existing.id));
  await adminSb.from('knowledge_article_versions').insert({
    article_id: String(existing.id),
    version: nextVersion,
    title: parsed.data.title,
    category: parsed.data.category,
    content: parsed.data.content,
    status: parsed.data.status,
    edited_by: req.authUser!.id,
  });
  await writeSupabaseAuditLog(req.authUser!.id, 'KNOWLEDGE_ARTICLE_UPDATED', 'knowledge_article', String(existing.id), {
    title: parsed.data.title,
    version: nextVersion,
    status: parsed.data.status,
  });
  res.json({ ok: true, version: nextVersion });
});

router.delete('/knowledge/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Knowledge article not found.' });
    return;
  }
  const { data: existing } = await adminSb.from('knowledge_articles').select('id, title').eq('id', req.params.id).maybeSingle();
  if (!existing) {
    res.status(404).json({ error: 'Knowledge article not found.' });
    return;
  }
  await adminSb.from('knowledge_articles').delete().eq('id', String(existing.id));
  await writeSupabaseAuditLog(req.authUser!.id, 'KNOWLEDGE_ARTICLE_DELETED', 'knowledge_article', String(existing.id), {
    title: String(existing.title),
  });
  res.json({ ok: true });
});

router.get('/knowledge/:id/versions', requireStaff, async (req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  if (!UUID_RE.test(req.params.id)) {
    res.status(404).json({ error: 'Knowledge article not found.' });
    return;
  }
  const [verRes, profRes] = await Promise.all([
    adminSb
      .from('knowledge_article_versions')
      .select('*')
      .eq('article_id', req.params.id)
      .order('version', { ascending: false }),
    adminSb.from('profiles').select('user_id, display_name, full_name'),
  ]);
  if (verRes.error) {
    res.status(500).json({ error: verRes.error.message });
    return;
  }
  const profMap = new Map(
    (profRes.data || []).map((p) => [String(p.user_id), String(p.display_name || p.full_name || 'Staff')]),
  );
  const versions = (verRes.data || []).map((v) => ({
    ...v,
    editor_name: v.edited_by ? profMap.get(String(v.edited_by)) || 'Staff' : null,
  }));
  res.json({ versions });
});

router.delete('/knowledge/logs/:logId', requireAdmin, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  if (!UUID_RE.test(req.params.logId)) {
    res.status(404).json({ error: 'Log entry not found.' });
    return;
  }
  await adminSb.from('assistant_query_logs').delete().eq('id', req.params.logId);
  await writeSupabaseAuditLog(req.authUser!.id, 'ASSISTANT_LOG_DISMISSED', 'assistant_query_log', req.params.logId, {});
  res.json({ ok: true });
});

export default router;
