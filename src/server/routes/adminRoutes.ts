import { Router, type Response } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { createNotification, db, recordAuditLog, slugify, uid } from '../db.ts';
import {
  createSessionCookie,
  getHydratedUser,
  hashPassword,
  requireRole,
  verifyPassword,
  type AuthedRequest,
} from '../auth.ts';
import { broadcastToUser } from '../realtime.ts';

const router = Router();

// All admin routes require at minimum Moderator, Admin, or Super Admin
const requireMfaSetupRole = requireRole(['super_admin']);

function isSuperAdminMfaEnabled(userId: string): boolean {
  return Boolean((db.prepare('SELECT enabled_at FROM super_admin_mfa WHERE user_id = ?').get(userId) as { enabled_at: string | null } | undefined)?.enabled_at);
}

function requireMfaEnrolled(roles: Array<'moderator' | 'admin' | 'super_admin'>) {
  const requireAllowedRole = requireRole(roles);
  return (req: AuthedRequest, res: Response, next: (error?: unknown) => void): void => {
    requireAllowedRole(req, res, () => {
      if (req.authUser?.role === 'super_admin' && !isSuperAdminMfaEnabled(req.authUser.id)) {
        res.status(403).json({ error: 'Set up two-factor authentication to continue.', code: 'MFA_SETUP_REQUIRED' });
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
const superAdminMfaSetupAttempts = new Map<string, { count: number; firstAttemptAt: number }>();
const SUPER_ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const SUPER_ADMIN_LOGIN_MAX_ATTEMPTS = 5;

function isLocalSuperAdminBootstrapRequest(req: AuthedRequest): boolean {
  try {
    const configured = new URL(process.env.APP_URL || '');
    const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
    const origin = new URL(String(req.headers.origin || ''));
    return configured.protocol === 'http:' &&
      localHosts.has(configured.hostname) &&
      origin.origin === configured.origin &&
      localHosts.has(origin.hostname);
  } catch {
    return false;
  }
}

function failSuperAdminLogin(res: Response, ip: string): void {
  const now = Date.now();
  const previous = superAdminLoginAttempts.get(ip);
  const current = !previous || now - previous.firstAttemptAt > SUPER_ADMIN_LOGIN_WINDOW_MS
    ? { count: 1, firstAttemptAt: now }
    : { count: previous.count + 1, firstAttemptAt: previous.firstAttemptAt };
  superAdminLoginAttempts.set(ip, current);
  res.status(401).json({ error: 'Super-admin email or password is incorrect.' });
}

function registerMfaSetupFailure(ip: string): number {
  const now = Date.now();
  const previous = superAdminMfaSetupAttempts.get(ip);
  const current = !previous || now - previous.firstAttemptAt > SUPER_ADMIN_LOGIN_WINDOW_MS
    ? { count: 1, firstAttemptAt: now }
    : { count: previous.count + 1, firstAttemptAt: previous.firstAttemptAt };
  superAdminMfaSetupAttempts.set(ip, current);
  return current.count;
}

const superAdminLoginSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(12).max(128),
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

function verifyAndRecordTotp(userId: string, code: string): boolean {
  const row = db.prepare('SELECT secret_ciphertext, secret_iv, secret_tag, last_used_step FROM super_admin_mfa WHERE user_id = ? AND enabled_at IS NOT NULL').get(userId) as
    | { secret_ciphertext: string; secret_iv: string; secret_tag: string; last_used_step: number | null }
    | undefined;
  if (!row) return false;
  try {
    const step = getTotpStep(code, decryptTotpSecret(row), row.last_used_step);
    if (step === null) return false;
    const changed = db.prepare('UPDATE super_admin_mfa SET last_used_step = ? WHERE user_id = ? AND (last_used_step IS NULL OR last_used_step < ?)').run(step, userId, step);
    return changed.changes === 1;
  } catch {
    return false;
  }
}

function consumeMfaRecoveryCode(userId: string, code: string): boolean {
  const codeHash = crypto.createHash('sha256').update(code.toLowerCase()).digest('hex');
  const result = db.prepare(`UPDATE super_admin_mfa_recovery_codes SET used_at = datetime('now')
    WHERE user_id = ? AND code_hash = ? AND used_at IS NULL`).run(userId, codeHash);
  return result.changes === 1;
}

// Dedicated /admin/super login. Passwords are hashed using the platform's existing
// scrypt helper and never written to logs or returned to the browser.
router.post('/super-login', (req: AuthedRequest, res) => {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const previous = superAdminLoginAttempts.get(ip);
  const mfaPrevious = superAdminMfaSetupAttempts.get(ip);
  if ((previous && now - previous.firstAttemptAt <= SUPER_ADMIN_LOGIN_WINDOW_MS && previous.count >= SUPER_ADMIN_LOGIN_MAX_ATTEMPTS) ||
      (mfaPrevious && now - mfaPrevious.firstAttemptAt <= SUPER_ADMIN_LOGIN_WINDOW_MS && mfaPrevious.count >= SUPER_ADMIN_LOGIN_MAX_ATTEMPTS)) {
    res.status(429).json({ error: 'Too many super-admin login attempts. Try again in 15 minutes.' });
    return;
  }

  const parsed = superAdminLoginSchema.safeParse(req.body);
  const bootstrapEmail = (process.env.SUPER_ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
  if (!parsed.success || !bootstrapEmail) {
    failSuperAdminLogin(res, ip);
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  if (email !== bootstrapEmail) {
    failSuperAdminLogin(res, ip);
    return;
  }

  let userId = '';
  let firstRunCreated = false;
  try {
    db.exec('BEGIN IMMEDIATE');
    const existingSuperAdmin = db.prepare("SELECT user_id FROM user_roles WHERE role = 'super_admin' LIMIT 1").get() as
      | { user_id: string }
      | undefined;
    const existingUser = db.prepare('SELECT id, password_hash, account_state FROM users WHERE email = ?').get(email) as
      | { id: string; password_hash: string | null; account_state: string }
      | undefined;

    if (existingUser) {
      if (!existingUser.password_hash || !verifyPassword(parsed.data.password, existingUser.password_hash)) {
        db.exec('ROLLBACK');
        failSuperAdminLogin(res, ip);
        return;
      }
      const role = db.prepare('SELECT role FROM user_roles WHERE user_id = ?').get(existingUser.id) as
        | { role: string }
        | undefined;
      if (role?.role !== 'super_admin') {
        if (existingSuperAdmin || existingUser.account_state !== 'active') {
          db.exec('ROLLBACK');
          failSuperAdminLogin(res, ip);
          return;
        }
        db.prepare(`
          INSERT INTO user_roles (user_id, role, assigned_by, updated_at)
          VALUES (?, 'super_admin', ?, datetime('now'))
          ON CONFLICT (user_id) DO UPDATE SET role = 'super_admin', assigned_by = excluded.assigned_by, updated_at = datetime('now')
        `).run(existingUser.id, existingUser.id);
      }
      userId = existingUser.id;
    } else {
      if (existingSuperAdmin || !isLocalSuperAdminBootstrapRequest(req)) {
        db.exec('ROLLBACK');
        failSuperAdminLogin(res, ip);
        return;
      }

      userId = uid();
      const localPart = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 24) || 'super_admin';
      let username = localPart;
      let suffix = 1;
      while (db.prepare('SELECT 1 FROM profiles WHERE username = ?').get(username)) {
        const suffixText = `_${suffix++}`;
        username = `${localPart.slice(0, 24 - suffixText.length)}${suffixText}`;
      }
      db.prepare(`
        INSERT INTO users (id, email, password_hash, auth_provider, account_state, onboarding_step)
        VALUES (?, ?, ?, 'email', 'active', 5)
      `).run(userId, email, hashPassword(parsed.data.password));
      db.prepare("INSERT INTO user_roles (user_id, role, assigned_by) VALUES (?, 'super_admin', ?)").run(userId, userId);
      db.prepare(`
        INSERT INTO profiles (user_id, username, full_name, display_name)
        VALUES (?, ?, 'Super Administrator', 'Super Administrator')
      `).run(userId, username);
      db.prepare('INSERT OR IGNORE INTO user_settings (user_id) VALUES (?)').run(userId);
      db.prepare('INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)').run(userId);
      firstRunCreated = true;
    }

    db.exec('COMMIT');
  } catch {
    try { db.exec('ROLLBACK'); } catch { /* transaction already closed */ }
    res.status(409).json({ error: 'Super-admin sign-in could not be completed. Please try again.' });
    return;
  }

  if (firstRunCreated) {
    recordAuditLog(userId, 'SUPER_ADMIN_BOOTSTRAPPED', 'user', userId, { method: 'local-first-run-login' });
  }
  if (isSuperAdminMfaEnabled(userId)) {
    if (!parsed.data.otp) {
      res.status(401).json({ error: 'Enter the six-digit authenticator code.', code: 'MFA_REQUIRED' });
      return;
    }
    const validOtp = /^\d{6}$/.test(parsed.data.otp)
      ? verifyAndRecordTotp(userId, parsed.data.otp)
      : /^[a-f0-9]{16}$/i.test(parsed.data.otp) && consumeMfaRecoveryCode(userId, parsed.data.otp);
    if (!validOtp) {
      registerMfaSetupFailure(ip);
      res.status(401).json({ error: 'Authenticator code is invalid, expired, or already used. Wait for a fresh code and try again.', code: 'MFA_INVALID' });
      return;
    }
  }
  superAdminLoginAttempts.delete(ip);
  superAdminMfaSetupAttempts.delete(ip);
  createSessionCookie(res, userId);
  res.json({ user: getHydratedUser(userId) });
});

router.get('/super-mfa/status', requireMfaSetupRole, (req: AuthedRequest, res) => {
  res.json({ enabled: isSuperAdminMfaEnabled(req.authUser!.id) });
});

router.post('/super-mfa/setup', requireMfaSetupRole, (req: AuthedRequest, res) => {
  try {
    if (isSuperAdminMfaEnabled(req.authUser!.id)) {
      res.status(409).json({ error: 'Two-factor authentication is already enabled.' });
      return;
    }
    const secret = base32Encode(crypto.randomBytes(20));
    const encrypted = encryptTotpSecret(secret);
    db.prepare(`
      INSERT INTO super_admin_mfa (user_id, secret_ciphertext, secret_iv, secret_tag, enabled_at, last_used_step)
      VALUES (?, ?, ?, ?, NULL, NULL)
      ON CONFLICT(user_id) DO UPDATE SET secret_ciphertext = excluded.secret_ciphertext,
        secret_iv = excluded.secret_iv, secret_tag = excluded.secret_tag, enabled_at = NULL, last_used_step = NULL
    `).run(req.authUser!.id, encrypted.ciphertext, encrypted.iv, encrypted.tag);
    const accountLabel = encodeURIComponent(`DEVBUILD:${req.authUser!.email}`);
    const issuer = encodeURIComponent('DEVBUILD Super Admin');
    res.json({ secret, otpauthUrl: `otpauth://totp/${accountLabel}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30` });
  } catch {
    res.status(503).json({ error: 'Two-factor setup needs the server encryption key configured.' });
  }
});

router.post('/super-mfa/verify', requireMfaSetupRole, (req: AuthedRequest, res) => {
  const ip = req.ip || 'unknown';
  const previous = superAdminMfaSetupAttempts.get(ip);
  if (previous && Date.now() - previous.firstAttemptAt <= SUPER_ADMIN_LOGIN_WINDOW_MS && previous.count >= SUPER_ADMIN_LOGIN_MAX_ATTEMPTS) {
    res.status(429).json({ error: 'Too many authenticator attempts. Try again in 15 minutes.' });
    return;
  }
  const code = String(req.body?.code || '');
  if (!/^\d{6}$/.test(code)) {
    registerMfaSetupFailure(ip);
    res.status(400).json({ error: 'Enter the current six-digit authenticator code.' });
    return;
  }
  const row = db.prepare('SELECT secret_ciphertext, secret_iv, secret_tag FROM super_admin_mfa WHERE user_id = ? AND enabled_at IS NULL').get(req.authUser!.id) as
    | { secret_ciphertext: string; secret_iv: string; secret_tag: string }
    | undefined;
  if (!row) {
    res.status(400).json({ error: 'Start two-factor setup first.' });
    return;
  }
  try {
    const step = getTotpStep(code, decryptTotpSecret(row), null);
    if (step === null) {
      registerMfaSetupFailure(ip);
      res.status(401).json({ error: 'That authenticator code did not match. Check that your device time is automatic and enter a fresh code.' });
      return;
    }
    const recoveryCodes = Array.from({ length: 10 }, () => crypto.randomBytes(8).toString('hex'));
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE super_admin_mfa SET enabled_at = datetime(\'now\'), last_used_step = ? WHERE user_id = ? AND enabled_at IS NULL').run(step, req.authUser!.id);
      db.prepare('DELETE FROM super_admin_mfa_recovery_codes WHERE user_id = ?').run(req.authUser!.id);
      const insertRecoveryCode = db.prepare('INSERT INTO super_admin_mfa_recovery_codes (user_id, code_hash) VALUES (?, ?)');
      for (const recoveryCode of recoveryCodes) {
        insertRecoveryCode.run(req.authUser!.id, crypto.createHash('sha256').update(recoveryCode).digest('hex'));
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    recordAuditLog(req.authUser!.id, 'SUPER_ADMIN_MFA_ENABLED', 'user', req.authUser!.id, { method: 'totp' });
    superAdminMfaSetupAttempts.delete(ip);
    res.json({ enabled: true, recoveryCodes });
  } catch {
    res.status(503).json({ error: 'Unable to verify two-factor setup.' });
  }
});

// ==================== A. ADMIN OVERVIEW & REAL METRICS ====================
router.get('/overview', requireStaff, (_req, res) => {
  const kpis = {
    totalUsers: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
    activeMembers: (db.prepare(`SELECT COUNT(*) as c FROM users WHERE account_state = 'active'`).get() as { c: number }).c,
    incompleteProfiles: (
      db
        .prepare(`SELECT COUNT(*) as c FROM users WHERE account_state IN ('registered', 'onboarding_incomplete')`)
        .get() as { c: number }
    ).c,
    suspendedAccounts: (
      db.prepare(`SELECT COUNT(*) as c FROM users WHERE account_state = 'suspended'`).get() as { c: number }
    ).c,
    verifiedMembers: (
      db.prepare(`SELECT COUNT(*) as c FROM profiles WHERE institution_verified = 1`).get() as { c: number }
    ).c,
    totalProjects: (db.prepare('SELECT COUNT(*) as c FROM projects WHERE is_hidden = 0').get() as { c: number }).c,
    activeProjects: (
      db
        .prepare(`SELECT COUNT(*) as c FROM projects WHERE is_hidden = 0 AND is_completed = 0 AND recruitment_status != 'archived'`)
        .get() as { c: number }
    ).c,
    completedProjects: (
      db.prepare(`SELECT COUNT(*) as c FROM projects WHERE is_completed = 1`).get() as { c: number }
    ).c,
    pendingApplications: (
      db.prepare(`SELECT COUNT(*) as c FROM project_applications WHERE status = 'pending'`).get() as { c: number }
    ).c,
    totalConversations: (db.prepare('SELECT COUNT(*) as c FROM conversations').get() as { c: number }).c,
    communityDiscussions: (
      db.prepare('SELECT COUNT(*) as c FROM discussions WHERE is_deleted = 0').get() as { c: number }
    ).c,
    pendingReports: (
      db.prepare(`SELECT COUNT(*) as c FROM reports WHERE status = 'pending'`).get() as { c: number }
    ).c,
    publishedShowcase: (
      db.prepare(`SELECT COUNT(*) as c FROM showcase_entries WHERE status = 'approved'`).get() as { c: number }
    ).c,
  };

  const registrationTrends = db
    .prepare(
      `SELECT strftime('%Y-%m-%d', created_at) as day, COUNT(*) as count
       FROM users
       GROUP BY day
       ORDER BY day ASC
       LIMIT 30`,
    )
    .all();

  const activeUserTrends = db
    .prepare(
      `SELECT strftime('%Y-%m-%d', updated_at) as day, COUNT(*) as count
       FROM users
       WHERE account_state = 'active'
       GROUP BY day
       ORDER BY day ASC
       LIMIT 30`,
    )
    .all();

  const projectCreationTrends = db
    .prepare(
      `SELECT strftime('%Y-%m-%d', created_at) as day, COUNT(*) as count
       FROM projects
       GROUP BY day
       ORDER BY day ASC
       LIMIT 30`,
    )
    .all();

  const projectCompletionTrends = db
    .prepare(
      `SELECT strftime('%Y-%m-%d', updated_at) as day, COUNT(*) as count
       FROM projects
       WHERE is_completed = 1
       GROUP BY day
       ORDER BY day ASC
       LIMIT 30`,
    )
    .all();

  const communityEngagement = db
    .prepare(
      `SELECT dc.name as label, COUNT(d.id) as count
       FROM discussion_categories dc
       LEFT JOIN discussions d ON d.category_id = dc.id AND d.is_deleted = 0
       GROUP BY dc.id
       ORDER BY count DESC, dc.name ASC
       LIMIT 8`,
    )
    .all();

  const membersByInstitution = db
    .prepare(
      `SELECT CASE WHEN pr.is_independent = 1 THEN 'Independent Developers' ELSE COALESCE(i.name, 'Unassigned') END as label,
              COUNT(*) as count
       FROM profiles pr
       LEFT JOIN institutions i ON i.id = pr.institution_id
       GROUP BY label
       ORDER BY count DESC
       LIMIT 8`,
    )
    .all();

  res.json({
    kpis,
    charts: {
      registrationTrends,
      activeUserTrends,
      projectCreationTrends,
      projectCompletionTrends,
      communityEngagement,
      membersByInstitution,
    },
  });
});

// Super-admin command center data. Kept separate from the staff overview so this
// platform-wide snapshot is authorized only for the super_admin role.
router.get('/super-dashboard', requireSuperAdmin, (_req, res) => {
  const kpis = {
    totalUsers: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
    activeMembers: (db.prepare(`SELECT COUNT(*) as c FROM users WHERE account_state = 'active'`).get() as { c: number }).c,
    totalProjects: (db.prepare('SELECT COUNT(*) as c FROM projects WHERE is_hidden = 0').get() as { c: number }).c,
    pendingReports: (db.prepare(`SELECT COUNT(*) as c FROM reports WHERE status = 'pending'`).get() as { c: number }).c,
    pendingShowcase: (db.prepare(`SELECT COUNT(*) as c FROM showcase_entries WHERE status = 'pending'`).get() as { c: number }).c,
    publishedShowcase: (db.prepare(`SELECT COUNT(*) as c FROM showcase_entries WHERE status = 'approved'`).get() as { c: number }).c,
    communityDiscussions: (db.prepare('SELECT COUNT(*) as c FROM discussions WHERE is_deleted = 0').get() as { c: number }).c,
    totalConversations: (db.prepare('SELECT COUNT(*) as c FROM conversations').get() as { c: number }).c,
    directConversations: (db.prepare("SELECT COUNT(*) as c FROM conversations WHERE type = 'direct'").get() as { c: number }).c,
    groupConversations: (db.prepare("SELECT COUNT(*) as c FROM conversations WHERE type = 'group'").get() as { c: number }).c,
    projectConversations: (db.prepare("SELECT COUNT(*) as c FROM conversations WHERE type = 'project'").get() as { c: number }).c,
    totalMessages: (db.prepare('SELECT COUNT(*) as c FROM messages WHERE is_deleted = 0').get() as { c: number }).c,
  };
  const pendingShowcase = db
    .prepare(
      `SELECT se.id, se.title, se.description, se.category, se.status, se.created_at,
              pr.display_name as submitter_name
       FROM showcase_entries se
       JOIN profiles pr ON pr.user_id = se.submitted_by
       WHERE se.status = 'pending'
       ORDER BY se.created_at ASC
       LIMIT 8`,
    )
    .all();

  const recentDiscussions = db
    .prepare(
      `SELECT d.id, d.title, d.created_at, dc.name as category, pr.display_name as author_name,
              (SELECT COUNT(*) FROM discussion_comments comment
               WHERE comment.discussion_id = d.id AND comment.is_deleted = 0 AND comment.is_hidden = 0) as comment_count
       FROM discussions d
       JOIN discussion_categories dc ON dc.id = d.category_id
       JOIN profiles pr ON pr.user_id = d.author_id
       WHERE d.is_deleted = 0 AND d.is_hidden = 0
       ORDER BY d.created_at DESC
       LIMIT 8`,
    )
    .all();

  // Only aggregate and non-content metadata for private chats is returned here.
  const recentConversations = db
    .prepare(
      `SELECT c.id, c.type,
              CASE
                WHEN c.type = 'direct' THEN 'Private direct conversation'
                WHEN c.type = 'project' THEN COALESCE(p.title, c.name, 'Project conversation')
                ELSE COALESCE(NULLIF(c.name, ''), 'Group conversation')
              END as label,
              (SELECT COUNT(*) FROM conversation_members cm WHERE cm.conversation_id = c.id) as member_count,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.is_deleted = 0) as message_count,
              COALESCE((SELECT MAX(m.created_at) FROM messages m WHERE m.conversation_id = c.id AND m.is_deleted = 0), c.updated_at, c.created_at) as last_activity
       FROM conversations c
       LEFT JOIN projects p ON p.id = c.project_id
       ORDER BY last_activity DESC
       LIMIT 8`,
    )
    .all();

  res.json({ kpis, pendingShowcase, recentDiscussions, recentConversations });
});

// ==================== B. USER MANAGEMENT ====================
router.get('/users', requireStaff, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const state = String(req.query.state || '').trim();
  const role = String(req.query.role || '').trim();

  let where = '1=1';
  const params: string[] = [];
  if (q) {
    where += ' AND (LOWER(u.email) LIKE ? OR LOWER(pr.full_name) LIKE ? OR LOWER(pr.username) LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (state) {
    where += ' AND u.account_state = ?';
    params.push(state);
  }
  if (role) {
    where += ` AND COALESCE(ur.role, 'member') = ?`;
    params.push(role);
  }

  const users = db
    .prepare(
      `SELECT u.id, u.email, u.auth_provider, u.account_state, u.onboarding_step, u.created_at,
              COALESCE(ur.role, 'member') as role,
              pr.username, pr.full_name, pr.display_name, pr.is_independent, pr.institution_verified,
              pr.specialisation, pr.experience_level, i.name as institution_name,
              (SELECT COUNT(*) FROM reports r WHERE r.target_type = 'user' AND r.target_id = u.id) as report_count
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN profiles pr ON pr.user_id = u.id
       LEFT JOIN institutions i ON i.id = pr.institution_id
       WHERE ${where}
       ORDER BY u.created_at DESC`,
    )
    .all(...params);

  res.json({ users });
});

router.get('/users/:id', requireStaff, (req, res) => {
  const user = db
    .prepare(
      `SELECT u.id, u.email, u.auth_provider, u.account_state, u.onboarding_step, u.created_at,
              COALESCE(ur.role, 'member') as role,
              pr.*, i.name as institution_name, prog.name as programme_name
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN profiles pr ON pr.user_id = u.id
       LEFT JOIN institutions i ON i.id = pr.institution_id
       LEFT JOIN programmes prog ON prog.id = pr.programme_id
       WHERE u.id = ?`,
    )
    .get(req.params.id);

  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const activity = {
    projectsOwned: db.prepare('SELECT id, title, slug, recruitment_status FROM projects WHERE owner_id = ?').all(req.params.id),
    discussionsCount: (db.prepare('SELECT COUNT(*) as c FROM discussions WHERE author_id = ?').get(req.params.id) as { c: number }).c,
    reportsAgainst: db.prepare(`SELECT * FROM reports WHERE target_type = 'user' AND target_id = ?`).all(req.params.id),
  };

  res.json({ user, activity });
});

router.patch('/users/:id/state', requireAdmin, (req: AuthedRequest, res) => {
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

  const targetRole = (
    db.prepare(`SELECT role FROM user_roles WHERE user_id = ?`).get(targetId) as { role: string } | undefined
  )?.role;
  if (targetRole === 'super_admin' && req.authUser!.role !== 'super_admin') {
    res.status(403).json({ error: 'Only a Super Administrator can modify another Super Administrator.' });
    return;
  }

  db.prepare(`UPDATE users SET account_state = ?, updated_at = datetime('now') WHERE id = ?`).run(nextState, targetId);

  if (nextState === 'suspended' || nextState === 'deactivated') {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
  }

  const action =
    nextState === 'suspended'
      ? 'USER_SUSPENDED'
      : nextState === 'deactivated'
        ? 'USER_DEACTIVATED'
        : 'USER_ACTIVATED';
  recordAuditLog(req.authUser!.id, action, 'user', targetId, { reason });

  const notifId = createNotification({
    userId: targetId,
    type: 'admin_notice',
    title: `Account status updated: ${nextState}`,
    body: reason || `Your account status has been set to ${nextState}.`,
    linkUrl: '/app/settings',
  });
  if (notifId) broadcastToUser(targetId, 'notification:new', { id: notifId });

  res.json({ accountState: nextState });
});

router.post('/users/:id/verify-institution', requireAdmin, (req: AuthedRequest, res) => {
  const verified = Boolean(req.body?.verified);
  db.prepare(`UPDATE profiles SET institution_verified = ?, updated_at = datetime('now') WHERE user_id = ?`).run(
    verified ? 1 : 0,
    req.params.id,
  );
  db.prepare(
    `UPDATE institution_verifications SET status = ?, reviewed_by = ?, updated_at = datetime('now') WHERE user_id = ? AND status = 'pending'`,
  ).run(verified ? 'verified' : 'rejected', req.authUser!.id, req.params.id);

  recordAuditLog(req.authUser!.id, verified ? 'INSTITUTION_VERIFIED' : 'INSTITUTION_UNVERIFIED', 'user', req.params.id, {});
  res.json({ verified });
});

// ==================== C. PROJECT MANAGEMENT ====================
router.get('/projects', requireStaff, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim();
  const status = String(req.query.status || '').trim();

  let where = '1=1';
  const params: string[] = [];
  if (q) {
    where += ' AND (LOWER(p.title) LIKE ? OR LOWER(pr.display_name) LIKE ?)';
    params.push(`%${q}%`, `%${q}%`);
  }
  if (category) {
    where += ' AND p.category = ?';
    params.push(category);
  }
  if (status) {
    where += ' AND p.recruitment_status = ?';
    params.push(status);
  }

  const projects = db
    .prepare(
      `SELECT p.*, pr.display_name as owner_name, pr.username as owner_username,
              (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) as member_count,
              (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) as task_count
       FROM projects p
       JOIN profiles pr ON pr.user_id = p.owner_id
       WHERE ${where}
       ORDER BY p.created_at DESC`,
    )
    .all(...params);

  res.json({ projects });
});

router.patch('/projects/:id', requireAdmin, (req: AuthedRequest, res) => {
  const { isFeatured, isHidden, recruitmentStatus } = req.body as {
    isFeatured?: boolean;
    isHidden?: boolean;
    recruitmentStatus?: string;
  };
  const proj = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!proj) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  db.prepare(`
    UPDATE projects
    SET is_featured = ?, is_hidden = ?, recruitment_status = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    isFeatured !== undefined ? (isFeatured ? 1 : 0) : Number(proj.is_featured),
    isHidden !== undefined ? (isHidden ? 1 : 0) : Number(proj.is_hidden),
    recruitmentStatus || String(proj.recruitment_status),
    req.params.id,
  );

  recordAuditLog(req.authUser!.id, 'ADMIN_PROJECT_UPDATED', 'project', req.params.id, {
    isFeatured,
    isHidden,
    recruitmentStatus,
  });
  res.json({ ok: true });
});

router.delete('/projects/:id', requireAdmin, (req: AuthedRequest, res) => {
  const proj = db.prepare('SELECT id, title FROM projects WHERE id = ?').get(req.params.id) as
    | { id: string; title: string }
    | undefined;
  if (!proj) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  db.prepare('DELETE FROM projects WHERE id = ?').run(proj.id);
  recordAuditLog(req.authUser!.id, 'PROJECT_REMOVED', 'project', proj.id, { title: proj.title });
  res.json({ ok: true });
});

// ==================== D. COMMUNITY MODERATION & REPORTS ====================
router.get('/discussions', requireStaff, (_req, res) => {
  const discussions = db
    .prepare(
      `SELECT d.*, dc.name as category_name, pr.display_name as author_name, pr.username as author_username,
              (SELECT COUNT(*) FROM discussion_comments c WHERE c.discussion_id = d.id) as comment_count
       FROM discussions d
       JOIN discussion_categories dc ON dc.id = d.category_id
       JOIN profiles pr ON pr.user_id = d.author_id
       ORDER BY d.created_at DESC`,
    )
    .all();
  res.json({ discussions });
});

router.get('/reports', requireStaff, (_req, res) => {
  const reports = db
    .prepare(
      `SELECT r.*, rpr.display_name as reporter_name, rpr.username as reporter_username,
              rev.display_name as reviewer_name
       FROM reports r
       JOIN profiles rpr ON rpr.user_id = r.reporter_id
       LEFT JOIN profiles rev ON rev.user_id = r.reviewed_by
       ORDER BY CASE r.status WHEN 'pending' THEN 1 ELSE 2 END, r.created_at DESC`,
    )
    .all();

  const moderationHistory = db
    .prepare(
      `SELECT ma.*, pr.display_name as moderator_name
       FROM moderation_actions ma
       JOIN profiles pr ON pr.user_id = ma.moderator_id
       ORDER BY ma.created_at DESC
       LIMIT 100`,
    )
    .all();

  res.json({ reports, moderationHistory });
});

// Strictly audited access to reported private message content ONLY when tied to an active report
router.get('/reports/:id/inspect', requireAdmin, (req: AuthedRequest, res) => {
  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id) as
    | { id: string; target_type: string; target_id: string }
    | undefined;
  if (!report) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }

  let content: unknown = null;
  if (report.target_type === 'discussion') {
    content = db.prepare('SELECT id, title, body, is_hidden, is_deleted FROM discussions WHERE id = ?').get(report.target_id);
  } else if (report.target_type === 'comment') {
    content = db.prepare('SELECT id, body, is_hidden, is_deleted FROM discussion_comments WHERE id = ?').get(report.target_id);
  } else if (report.target_type === 'message') {
    content = db
      .prepare(
        `SELECT m.id, m.body, m.created_at, pr.display_name as sender_name
         FROM messages m JOIN profiles pr ON pr.user_id = m.sender_id WHERE m.id = ?`,
      )
      .get(report.target_id);
    // Mandatory audit log for accessing reported private message content
    recordAuditLog(req.authUser!.id, 'ACCESSED_REPORTED_PRIVATE_MESSAGE', 'message', report.target_id, {
      reportId: report.id,
    });
  } else if (report.target_type === 'user') {
    content = db.prepare('SELECT user_id, username, display_name, bio FROM profiles WHERE user_id = ?').get(report.target_id);
  } else if (report.target_type === 'project') {
    content = db.prepare('SELECT id, title, summary, is_hidden FROM projects WHERE id = ?').get(report.target_id);
  }

  res.json({ report, content });
});

router.post('/moderation/action', requireStaff, (req: AuthedRequest, res) => {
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

  if (targetType === 'discussion') {
    if (action === 'hide') db.prepare('UPDATE discussions SET is_hidden = 1 WHERE id = ?').run(targetId);
    if (action === 'restore') db.prepare('UPDATE discussions SET is_hidden = 0, is_deleted = 0 WHERE id = ?').run(targetId);
    if (action === 'delete') db.prepare('UPDATE discussions SET is_deleted = 1 WHERE id = ?').run(targetId);
  } else if (targetType === 'comment') {
    if (action === 'hide') db.prepare('UPDATE discussion_comments SET is_hidden = 1 WHERE id = ?').run(targetId);
    if (action === 'restore') db.prepare('UPDATE discussion_comments SET is_hidden = 0, is_deleted = 0 WHERE id = ?').run(targetId);
    if (action === 'delete') db.prepare('UPDATE discussion_comments SET is_deleted = 1 WHERE id = ?').run(targetId);
  } else if (targetType === 'project') {
    if (action === 'hide') db.prepare('UPDATE projects SET is_hidden = 1 WHERE id = ?').run(targetId);
    if (action === 'restore') db.prepare('UPDATE projects SET is_hidden = 0 WHERE id = ?').run(targetId);
  } else if (targetType === 'user' && action === 'suspend_user') {
    db.prepare(`UPDATE users SET account_state = 'suspended', updated_at = datetime('now') WHERE id = ?`).run(targetId);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
  }

  if (reportId) {
    const nextStatus = action === 'dismiss_report' ? 'dismissed' : 'resolved';
    db.prepare(`UPDATE reports SET status = ?, reviewed_by = ?, resolution_note = ?, updated_at = datetime('now') WHERE id = ?`).run(
      nextStatus,
      modId,
      reason,
      reportId,
    );
  }

  db.prepare(`
    INSERT INTO moderation_actions (id, moderator_id, target_type, target_id, action, reason)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(uid(), modId, targetType, targetId, action, reason);

  recordAuditLog(modId, `MODERATION_${action.toUpperCase()}`, targetType, targetId, { reason, reportId });
  res.json({ ok: true });
});

// ==================== E. SKILLS MANAGEMENT ====================
router.get('/skills', requireStaff, (_req, res) => {
  const categories = db.prepare('SELECT * FROM skill_categories ORDER BY sort_order ASC, name ASC').all();
  const skills = db
    .prepare(
      `SELECT s.*, sc.name as category_name,
              (SELECT COUNT(*) FROM profile_skills ps WHERE ps.skill_id = s.id) as member_count
       FROM skills s
       JOIN skill_categories sc ON sc.id = s.category_id
       ORDER BY sc.sort_order ASC, s.name ASC`,
    )
    .all();
  const suggestions = db
    .prepare(
      `SELECT ss.*, pr.display_name as suggester_name, sc.name as category_name
       FROM suggested_skills ss
       JOIN profiles pr ON pr.user_id = ss.user_id
       LEFT JOIN skill_categories sc ON sc.id = ss.category_id
       ORDER BY CASE ss.status WHEN 'pending' THEN 1 ELSE 2 END, ss.created_at DESC`,
    )
    .all();

  res.json({ categories, skills, suggestions });
});

router.post('/skill-categories', requireAdmin, (req: AuthedRequest, res) => {
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();
  if (name.length < 2) {
    res.status(400).json({ error: 'Category name is required.' });
    return;
  }
  const id = uid();
  db.prepare(`INSERT INTO skill_categories (id, name, slug, description, sort_order) VALUES (?, ?, ?, ?, 99)`).run(
    id,
    name,
    slugify(name),
    description,
  );
  recordAuditLog(req.authUser!.id, 'SKILL_CATEGORY_CREATED', 'skill_category', id, { name });
  res.status(201).json({ id });
});

router.post('/skills', requireAdmin, (req: AuthedRequest, res) => {
  const name = String(req.body?.name || '').trim();
  const categoryId = String(req.body?.categoryId || '').trim();
  if (name.length < 1 || !categoryId) {
    res.status(400).json({ error: 'Skill name and category are required.' });
    return;
  }
  const id = uid();
  db.prepare(`INSERT INTO skills (id, category_id, name, slug, is_active) VALUES (?, ?, ?, ?, 1)`).run(
    id,
    categoryId,
    name,
    slugify(name),
  );
  recordAuditLog(req.authUser!.id, 'SKILL_CREATED', 'skill', id, { name });
  res.status(201).json({ id });
});

router.patch('/skills/:id', requireAdmin, (req: AuthedRequest, res) => {
  const skill = db.prepare('SELECT * FROM skills WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!skill) {
    res.status(404).json({ error: 'Skill not found.' });
    return;
  }
  const name = req.body.name ? String(req.body.name).trim() : String(skill.name);
  const categoryId = req.body.categoryId ? String(req.body.categoryId) : String(skill.category_id);
  const isActive = req.body.isActive !== undefined ? (req.body.isActive ? 1 : 0) : Number(skill.is_active);

  db.prepare(`UPDATE skills SET name = ?, slug = ?, category_id = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?`).run(
    name,
    slugify(name),
    categoryId,
    isActive,
    req.params.id,
  );
  recordAuditLog(req.authUser!.id, 'SKILL_UPDATED', 'skill', req.params.id, { name, isActive });
  res.json({ ok: true });
});

router.post('/suggested-skills/:id/decide', requireAdmin, (req: AuthedRequest, res) => {
  const decision = String(req.body?.decision || '');
  const categoryId = String(req.body?.categoryId || '');
  if (!['approved', 'rejected'].includes(decision)) {
    res.status(400).json({ error: 'Invalid decision.' });
    return;
  }
  const sug = db.prepare('SELECT * FROM suggested_skills WHERE id = ?').get(req.params.id) as
    | { id: string; name: string; category_id: string | null }
    | undefined;
  if (!sug) {
    res.status(404).json({ error: 'Suggestion not found.' });
    return;
  }
  db.prepare(`UPDATE suggested_skills SET status = ?, reviewed_by = ? WHERE id = ?`).run(
    decision,
    req.authUser!.id,
    sug.id,
  );
  if (decision === 'approved') {
    const catId =
      categoryId ||
      sug.category_id ||
      (db.prepare('SELECT id FROM skill_categories LIMIT 1').get() as { id: string }).id;
    db.prepare(`INSERT OR IGNORE INTO skills (id, category_id, name, slug, is_active) VALUES (?, ?, ?, ?, 1)`).run(
      uid(),
      catId,
      sug.name,
      slugify(sug.name),
    );
  }
  res.json({ status: decision });
});

// ==================== F. INSTITUTION & PROGRAMME MANAGEMENT ====================
router.get('/institutions', requireStaff, (_req, res) => {
  const institutions = db
    .prepare(
      `SELECT i.*, (SELECT COUNT(*) FROM profiles pr WHERE pr.institution_id = i.id) as member_count
       FROM institutions i ORDER BY i.name ASC`,
    )
    .all();
  const programmes = db
    .prepare(
      `SELECT p.*, i.name as institution_name
       FROM programmes p JOIN institutions i ON i.id = p.institution_id ORDER BY i.name ASC, p.name ASC`,
    )
    .all();
  const verificationRequests = db
    .prepare(
      `SELECT iv.*, pr.display_name, pr.username, u.email, i.name as institution_name
       FROM institution_verifications iv
       JOIN users u ON u.id = iv.user_id
       JOIN profiles pr ON pr.user_id = iv.user_id
       JOIN institutions i ON i.id = iv.institution_id
       ORDER BY CASE iv.status WHEN 'pending' THEN 1 ELSE 2 END, iv.created_at DESC`,
    )
    .all();

  res.json({ institutions, programmes, verificationRequests });
});

router.post('/institutions', requireAdmin, (req: AuthedRequest, res) => {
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
  const id = uid();
  db.prepare(`
    INSERT INTO institutions (id, name, short_code, country, verification_domain, verification_method)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    id,
    parsed.data.name.trim(),
    parsed.data.shortCode.trim().toUpperCase(),
    parsed.data.country.trim(),
    parsed.data.verificationDomain.trim() || null,
    parsed.data.verificationMethod,
  );
  recordAuditLog(req.authUser!.id, 'INSTITUTION_CREATED', 'institution', id, { name: parsed.data.name });
  res.status(201).json({ id });
});

router.patch('/institutions/:id', requireAdmin, (req: AuthedRequest, res) => {
  const inst = db.prepare('SELECT * FROM institutions WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!inst) {
    res.status(404).json({ error: 'Institution not found.' });
    return;
  }
  db.prepare(`
    UPDATE institutions
    SET name = ?, short_code = ?, country = ?, verification_domain = ?, verification_method = ?, is_active = ?
    WHERE id = ?
  `).run(
    req.body.name ? String(req.body.name).trim() : String(inst.name),
    req.body.shortCode ? String(req.body.shortCode).trim().toUpperCase() : String(inst.short_code),
    req.body.country ? String(req.body.country).trim() : String(inst.country),
    req.body.verificationDomain !== undefined
      ? String(req.body.verificationDomain).trim() || null
      : (inst.verification_domain as string | null) ?? null,
    String(req.body.verificationMethod || inst.verification_method),
    req.body.isActive !== undefined ? (req.body.isActive ? 1 : 0) : Number(inst.is_active),
    req.params.id,
  );
  res.json({ ok: true });
});

router.post('/programmes', requireAdmin, (req: AuthedRequest, res) => {
  const institutionId = String(req.body?.institutionId || '');
  const name = String(req.body?.name || '').trim();
  const degreeType = String(req.body?.degreeType || 'B.Sc.').trim();
  if (!institutionId || name.length < 2) {
    res.status(400).json({ error: 'Institution and programme name are required.' });
    return;
  }
  const id = uid();
  db.prepare('INSERT INTO programmes (id, institution_id, name, degree_type) VALUES (?, ?, ?, ?)').run(
    id,
    institutionId,
    name,
    degreeType,
  );
  recordAuditLog(req.authUser!.id, 'PROGRAMME_CREATED', 'programme', id, { name });
  res.status(201).json({ id });
});

router.post('/institution-verifications/:id/decide', requireAdmin, (req: AuthedRequest, res) => {
  const decision = String(req.body?.decision || '');
  if (!['verified', 'rejected'].includes(decision)) {
    res.status(400).json({ error: 'Decision must be verified or rejected.' });
    return;
  }
  const reqRow = db.prepare('SELECT * FROM institution_verifications WHERE id = ?').get(req.params.id) as
    | { id: string; user_id: string }
    | undefined;
  if (!reqRow) {
    res.status(404).json({ error: 'Verification request not found.' });
    return;
  }
  db.prepare(`UPDATE institution_verifications SET status = ?, reviewed_by = ?, review_note = ?, updated_at = datetime('now') WHERE id = ?`).run(
    decision,
    req.authUser!.id,
    String(req.body?.reviewNote || ''),
    reqRow.id,
  );
  db.prepare(`UPDATE profiles SET institution_verified = ?, updated_at = datetime('now') WHERE user_id = ?`).run(
    decision === 'verified' ? 1 : 0,
    reqRow.user_id,
  );
  recordAuditLog(req.authUser!.id, `INSTITUTION_REQUEST_${decision.toUpperCase()}`, 'user', reqRow.user_id, {});
  res.json({ status: decision });
});

// ==================== G. SHOWCASE MANAGEMENT ====================
router.get('/showcase', requireStaff, (_req, res) => {
  const entries = db
    .prepare(
      `SELECT se.*, pr.display_name as submitter_name
       FROM showcase_entries se
       JOIN profiles pr ON pr.user_id = se.submitted_by
       ORDER BY CASE se.status WHEN 'pending' THEN 1 ELSE 2 END, se.created_at DESC`,
    )
    .all();
  res.json({ entries });
});

router.patch('/showcase/:id', requireAdmin, (req: AuthedRequest, res) => {
  const entry = db.prepare('SELECT * FROM showcase_entries WHERE id = ?').get(req.params.id) as
    | { id: string; submitted_by: string; title: string; slug: string; status: string; is_featured: number }
    | undefined;
  if (!entry) {
    res.status(404).json({ error: 'Showcase entry not found.' });
    return;
  }
  const parsed = z.object({
    status: z.enum(['pending', 'approved', 'rejected']).optional(),
    isFeatured: z.boolean().optional(),
    reviewNote: z.string().trim().max(1000).optional().default(''),
  }).safeParse(req.body);
  if (!parsed.success || (!parsed.data.status && parsed.data.isFeatured === undefined)) {
    res.status(400).json({ error: 'Choose a valid Showcase status or featured setting.' });
    return;
  }
  const status = parsed.data.status || entry.status;
  const isFeatured = parsed.data.isFeatured !== undefined ? (parsed.data.isFeatured ? 1 : 0) : entry.is_featured;
  const reviewNote = parsed.data.reviewNote;

  db.prepare(`
    UPDATE showcase_entries
    SET status = ?, is_featured = ?, reviewed_by = ?, review_note = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(status, isFeatured, req.authUser!.id, reviewNote, entry.id);

  if (status !== entry.status && ['approved', 'rejected'].includes(status)) {
    const notifId = createNotification({
      userId: entry.submitted_by,
      type: 'showcase_update',
      title: `Showcase submission ${status}: ${entry.title}`,
      body: status === 'approved' ? 'Your project is now published in the public DevBuild Showcase.' : reviewNote || 'Submission was not approved.',
      linkUrl: status === 'approved' ? `/showcase/${entry.slug}` : '/app/showcase',
    });
    if (notifId) broadcastToUser(entry.submitted_by, 'notification:new', { id: notifId });
  }

  recordAuditLog(req.authUser!.id, 'SHOWCASE_UPDATED', 'showcase', entry.id, { status, isFeatured });
  res.json({ ok: true });
});

router.delete('/showcase/:id', requireAdmin, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM showcase_entries WHERE id = ?').run(req.params.id);
  recordAuditLog(req.authUser!.id, 'SHOWCASE_REMOVED', 'showcase', req.params.id, {});
  res.json({ ok: true });
});

// ==================== H. ANALYTICS & DOWNLOADABLE CSV REPORTS ====================
router.get('/analytics', requireStaff, (_req, res) => {
  const skillsDistribution = db
    .prepare(
      `SELECT sc.name as category, COUNT(ps.id) as count
       FROM skill_categories sc
       LEFT JOIN skills sk ON sk.category_id = sc.id
       LEFT JOIN profile_skills ps ON ps.skill_id = sk.id
       GROUP BY sc.id
       ORDER BY count DESC`,
    )
    .all();

  const projectCategories = db
    .prepare(
      `SELECT category, COUNT(*) as total,
              SUM(CASE WHEN is_completed = 1 THEN 1 ELSE 0 END) as completed
       FROM projects
       WHERE is_hidden = 0
       GROUP BY category
       ORDER BY total DESC`,
    )
    .all();

  const moderationStats = db
    .prepare(
      `SELECT status, COUNT(*) as count FROM reports GROUP BY status`,
    )
    .all();

  const institutionDist = db
    .prepare(
      `SELECT CASE WHEN pr.is_independent = 1 THEN 'Independent Developer' ELSE COALESCE(i.name, 'Unspecified') END as institution,
              COUNT(*) as count
       FROM profiles pr
       LEFT JOIN institutions i ON i.id = pr.institution_id
       GROUP BY institution
       ORDER BY count DESC`,
    )
    .all();

  res.json({ skillsDistribution, projectCategories, moderationStats, institutionDist });
});

router.get('/analytics/export', requireAdmin, (req, res) => {
  const reportType = String(req.query.type || 'users');
  let rows: Array<Record<string, unknown>> = [];
  if (reportType === 'projects') {
    rows = db
      .prepare(
        `SELECT p.id, p.title, p.category, p.difficulty, p.recruitment_status, p.is_completed, p.created_at,
                (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) as members
         FROM projects p`,
      )
      .all() as Array<Record<string, unknown>>;
  } else if (reportType === 'moderation') {
    rows = db
      .prepare('SELECT id, target_type, target_id, reason, status, created_at FROM reports')
      .all() as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare(
        `SELECT u.id, u.email, u.account_state, COALESCE(ur.role, 'member') as role, pr.display_name, pr.is_independent, pr.institution_verified, u.created_at
         FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN profiles pr ON pr.user_id = u.id`,
      )
      .all() as Array<Record<string, unknown>>;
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
router.patch('/roles/:userId', requireAdmin, (req: AuthedRequest, res) => {
  const targetUserId = req.params.userId;
  const nextRole = String(req.body?.role || '');
  if (!['super_admin', 'admin', 'moderator', 'member'].includes(nextRole)) {
    res.status(400).json({ error: 'Invalid role.' });
    return;
  }

  const currentTargetRole = (
    db.prepare('SELECT role FROM user_roles WHERE user_id = ?').get(targetUserId) as { role: string } | undefined
  )?.role;

  // Strictly enforce: ONLY Super Administrator can grant/revoke Administrator or Super Administrator privileges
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

  db.prepare(`
    INSERT INTO user_roles (user_id, role, assigned_by, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET role = excluded.role, assigned_by = excluded.assigned_by, updated_at = datetime('now')
  `).run(targetUserId, nextRole, req.authUser!.id);

  recordAuditLog(req.authUser!.id, 'ROLE_CHANGED', 'user', targetUserId, {
    previousRole: currentTargetRole || 'member',
    newRole: nextRole,
  });

  res.json({ role: nextRole });
});

router.get('/audit-logs', requireAdmin, (_req, res) => {
  const logs = db
    .prepare(
      `SELECT al.*, pr.display_name as actor_name, u.email as actor_email
       FROM audit_logs al
       LEFT JOIN profiles pr ON pr.user_id = al.actor_id
       LEFT JOIN users u ON u.id = al.actor_id
       ORDER BY al.created_at DESC
       LIMIT 200`,
    )
    .all();
  res.json({ logs });
});

router.get('/settings', requireAdmin, (_req, res) => {
  const settings = db.prepare('SELECT * FROM platform_settings').all();
  const flags = db.prepare('SELECT * FROM feature_flags').all();
  res.json({ settings, flags });
});

router.put('/settings', requireSuperAdmin, (req: AuthedRequest, res) => {
  const updates = req.body?.settings as Record<string, string> | undefined;
  const flagUpdates = req.body?.flags as Record<string, boolean> | undefined;

  if (updates) {
    const stmt = db.prepare(`
      INSERT INTO platform_settings (key, value, updated_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
    `);
    for (const [k, v] of Object.entries(updates)) {
      stmt.run(k, String(v));
    }
  }
  if (flagUpdates) {
    const stmt = db.prepare(`UPDATE feature_flags SET enabled = ?, updated_at = datetime('now') WHERE key = ?`);
    for (const [k, v] of Object.entries(flagUpdates)) {
      stmt.run(v ? 1 : 0, k);
    }
  }

  recordAuditLog(req.authUser!.id, 'PLATFORM_SETTINGS_UPDATED', 'platform_settings', 'global', {
    updatedKeys: Object.keys(updates || {}),
    updatedFlags: Object.keys(flagUpdates || {}),
  });
  res.json({ ok: true });
});

// ==================== K. VERIFIED AI KNOWLEDGE BASE & ASSISTANT LOGS ====================
router.get('/knowledge', requireStaff, (_req, res) => {
  const articles = db
    .prepare(
      `SELECT ka.*, pr.display_name as updated_by_name,
              (SELECT COUNT(*) FROM knowledge_article_versions v WHERE v.article_id = ka.id) as version_count
       FROM knowledge_articles ka
       LEFT JOIN profiles pr ON pr.user_id = ka.updated_by
       ORDER BY CASE ka.status WHEN 'published' THEN 1 WHEN 'draft' THEN 2 ELSE 3 END, ka.category ASC, ka.title ASC`,
    )
    .all();

  // Do NOT expose private user identities on general query logs; return question text + aggregate signals only
  const logs = db
    .prepare(
      `SELECT id, question, answer_preview, was_unanswered, confidence, source_type, feedback, feedback_note, created_at
       FROM assistant_query_logs
       ORDER BY created_at DESC
       LIMIT 150`,
    )
    .all();

  const summary = {
    publishedCount: (db.prepare(`SELECT COUNT(*) as c FROM knowledge_articles WHERE status = 'published'`).get() as { c: number }).c,
    draftCount: (db.prepare(`SELECT COUNT(*) as c FROM knowledge_articles WHERE status = 'draft'`).get() as { c: number }).c,
    totalQueries: (db.prepare(`SELECT COUNT(*) as c FROM assistant_query_logs`).get() as { c: number }).c,
    unansweredCount: (db.prepare(`SELECT COUNT(*) as c FROM assistant_query_logs WHERE was_unanswered = 1`).get() as { c: number }).c,
    lowConfidenceCount: (db.prepare(`SELECT COUNT(*) as c FROM assistant_query_logs WHERE confidence = 'low'`).get() as { c: number }).c,
    unhelpfulCount: (db.prepare(`SELECT COUNT(*) as c FROM assistant_query_logs WHERE feedback = 'unhelpful'`).get() as { c: number }).c,
    helpfulCount: (db.prepare(`SELECT COUNT(*) as c FROM assistant_query_logs WHERE feedback = 'helpful'`).get() as { c: number }).c,
  };

  res.json({ articles, logs, summary });
});

router.post('/knowledge', requireAdmin, (req: AuthedRequest, res) => {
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
  while (db.prepare('SELECT 1 FROM knowledge_articles WHERE slug = ?').get(slug)) {
    slug = `${baseSlug}-${n++}`;
  }

  const id = uid();
  db.prepare(`
    INSERT INTO knowledge_articles (id, slug, title, category, content, status, version, updated_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, datetime('now'), datetime('now'))
  `).run(id, slug, parsed.data.title, parsed.data.category, parsed.data.content, parsed.data.status, req.authUser!.id);

  db.prepare(`
    INSERT INTO knowledge_article_versions (id, article_id, version, title, category, content, status, edited_by)
    VALUES (?, ?, 1, ?, ?, ?, ?, ?)
  `).run(uid(), id, parsed.data.title, parsed.data.category, parsed.data.content, parsed.data.status, req.authUser!.id);

  recordAuditLog(req.authUser!.id, 'KNOWLEDGE_ARTICLE_CREATED', 'knowledge_article', id, {
    title: parsed.data.title,
    status: parsed.data.status,
  });

  res.status(201).json({ id, slug });
});

router.put('/knowledge/:id', requireAdmin, (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT * FROM knowledge_articles WHERE id = ?').get(req.params.id) as
    | { id: string; title: string; category: string; content: string; status: string; version: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Knowledge article not found.' });
    return;
  }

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

  const nextVersion = Number(existing.version || 1) + 1;
  db.prepare(`
    UPDATE knowledge_articles
    SET title = ?, category = ?, content = ?, status = ?, version = ?, updated_by = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    parsed.data.title,
    parsed.data.category,
    parsed.data.content,
    parsed.data.status,
    nextVersion,
    req.authUser!.id,
    existing.id,
  );

  db.prepare(`
    INSERT INTO knowledge_article_versions (id, article_id, version, title, category, content, status, edited_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    uid(),
    existing.id,
    nextVersion,
    parsed.data.title,
    parsed.data.category,
    parsed.data.content,
    parsed.data.status,
    req.authUser!.id,
  );

  recordAuditLog(req.authUser!.id, 'KNOWLEDGE_ARTICLE_UPDATED', 'knowledge_article', existing.id, {
    title: parsed.data.title,
    version: nextVersion,
    status: parsed.data.status,
  });

  res.json({ ok: true, version: nextVersion });
});

router.delete('/knowledge/:id', requireAdmin, (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT id, title FROM knowledge_articles WHERE id = ?').get(req.params.id) as
    | { id: string; title: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Knowledge article not found.' });
    return;
  }
  db.prepare('DELETE FROM knowledge_articles WHERE id = ?').run(existing.id);
  recordAuditLog(req.authUser!.id, 'KNOWLEDGE_ARTICLE_DELETED', 'knowledge_article', existing.id, {
    title: existing.title,
  });
  res.json({ ok: true });
});

router.get('/knowledge/:id/versions', requireStaff, (req, res) => {
  const versions = db
    .prepare(
      `SELECT v.*, pr.display_name as editor_name
       FROM knowledge_article_versions v
       LEFT JOIN profiles pr ON pr.user_id = v.edited_by
       WHERE v.article_id = ?
       ORDER BY v.version DESC`,
    )
    .all(req.params.id);
  res.json({ versions });
});

router.delete('/knowledge/logs/:logId', requireAdmin, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM assistant_query_logs WHERE id = ?').run(req.params.logId);
  recordAuditLog(req.authUser!.id, 'ASSISTANT_LOG_DISMISSED', 'assistant_query_log', req.params.logId, {});
  res.json({ ok: true });
});

export default router;
