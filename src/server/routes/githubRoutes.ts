import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireSupabaseAdmin, uid } from '../helpers.ts';
import { parseCookies, requireActiveMember, type AuthedRequest } from '../auth.ts';
import { broadcastToUser } from '../realtime.ts';
import {
  createSupabaseNotification,
  createSupabaseServerAdminClient,
  writeSupabaseAuditLog,
} from '../supabase.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const router = Router();

const GITHUB_STATE_COOKIE = 'github_oauth_nonce';
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_SCOPES = 'read:user repo read:org';

interface OAuthStatePayload {
  userId: string;
  nonceHash: string;
  issuedAt: number;
}

function getAppUrl(): string {
  const raw = (process.env.APP_URL || '').trim();
  if (!raw || /your[-_ ]actual[-_ ]domain|example\.(com|org)|placeholder/i.test(raw)) return '';
  try {
    const url = new URL(raw);
    if (url.username || url.password || url.search || url.hash || (url.pathname && url.pathname !== '/')) return '';
    const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !localHttp) return '';
    return url.origin;
  } catch {
    return '';
  }
}

function getCallbackUrl(): string {
  const appUrl = getAppUrl();
  return appUrl ? `${appUrl}/api/github/callback` : '';
}

function getGithubOAuthConfig() {
  const clientId = (process.env.GITHUB_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GITHUB_CLIENT_SECRET || '').trim();
  const orgName = (process.env.GITHUB_ORG_NAME || '').trim();
  const webhookSecret = (process.env.GITHUB_WEBHOOK_SECRET || '').trim();
  const encryptionKeyConfigured = Boolean((process.env.TOKEN_ENCRYPTION_KEY || '').trim());
  const callbackUrl = getCallbackUrl();
  return {
    configured: Boolean(clientId && clientSecret && callbackUrl && encryptionKeyConfigured),
    clientId,
    clientSecret,
    orgName,
    webhookSecret,
    encryptionKeyConfigured,
    callbackUrl,
  };
}

function getEncryptionKey(): Buffer {
  const envKey = (process.env.TOKEN_ENCRYPTION_KEY || '').trim();
  if (!envKey) throw new Error('Persistent GitHub token encryption is not configured.');
  return crypto.createHash('sha256').update(envKey).digest();
}

function encryptToken(plaintext: string): { ciphertext: string; iv: string; tag: string } {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
  };
}

function decryptToken(ciphertext: string, iv: string, tag: string): string | null {
  try {
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(ciphertext, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signOAuthState(payload: OAuthStatePayload, clientSecret: string): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', clientSecret).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}

function verifyOAuthState(state: string, clientSecret: string): OAuthStatePayload | null {
  if (state.length > 2048) return null;
  const [encoded, signature, extra] = state.split('.');
  if (!encoded || !signature || extra !== undefined) return null;
  const expected = crypto.createHmac('sha256', clientSecret).update(encoded).digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(signature, 'base64url');
  } catch {
    return null;
  }
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<OAuthStatePayload>;
    const now = Date.now();
    if (
      typeof payload.userId !== 'string' || !payload.userId ||
      typeof payload.nonceHash !== 'string' || !/^[a-f0-9]{64}$/.test(payload.nonceHash) ||
      typeof payload.issuedAt !== 'number' || payload.issuedAt > now + 30_000 ||
      now - payload.issuedAt > OAUTH_STATE_TTL_MS
    ) return null;
    return payload as OAuthStatePayload;
  } catch {
    return null;
  }
}

function oauthCookieOptions(req: Request) {
  const secure = req.secure;
  return {
    httpOnly: true,
    secure,
    sameSite: (secure ? 'none' : 'lax') as 'none' | 'lax',
    maxAge: OAUTH_STATE_TTL_MS,
    path: '/api/github/callback',
  };
}

function renderPopupResultHtml(type: 'GITHUB_OAUTH_SUCCESS' | 'GITHUB_OAUTH_ERROR', message: string): string {
  const safePayload = JSON.stringify({ type, message }).replace(/</g, '\\u003c');
  const safeMessage = message
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>DEVBUILD GitHub Connection</title></head>
  <body style="font-family:Inter,system-ui,sans-serif;background:#F4F6F9;color:#0F141C;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
    <div style="background:#fff;border:1px solid #E4E7EC;border-radius:12px;padding:28px;max-width:400px;text-align:center;">
      <p style="font-size:15px;font-weight:600;margin:0 0 8px;">${type === 'GITHUB_OAUTH_SUCCESS' ? 'GitHub Connected' : 'GitHub Connection Error'}</p>
      <p style="font-size:13px;color:#5B6472;margin:0 0 16px;">${safeMessage}</p>
      <p style="font-size:12px;color:#5B6472;margin:0;">This window will close automatically.</p>
    </div>
    <script>
      (function () {
        var payload = ${safePayload};
        if (window.opener) {
          try {
            window.opener.postMessage(payload, window.location.origin);
          } catch (e) {}
          setTimeout(function () { window.close(); }, 300);
        } else {
          window.location.href = '/app/settings';
        }
      })();
    </script>
  </body>
</html>`;
}

interface StoredGitHubConnection {
  user_id: string;
  github_user_id: number;
  github_username: string;
  avatar_url: string;
  profile_url: string;
  token_ciphertext: string;
  token_iv: string;
  token_tag: string;
  scopes: string;
  connected_at: string;
  updated_at: string;
}

async function getUserGitHubConnection(userId: string): Promise<StoredGitHubConnection | undefined> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb || !UUID_RE.test(userId)) return undefined;
  const { data, error } = await adminSb
    .from('github_connections')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return undefined;
  return (data as StoredGitHubConnection | null) || undefined;
}

async function getDecryptedTokenForUser(
  userId: string,
): Promise<{ connection: StoredGitHubConnection; token: string } | null> {
  const conn = await getUserGitHubConnection(userId);
  if (!conn) return null;
  const token = decryptToken(conn.token_ciphertext, conn.token_iv, conn.token_tag);
  if (!token) return null;
  return { connection: conn, token };
}

async function githubFetch(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<{ ok: boolean; status: number; data: unknown; error?: string; rateRemaining?: number; rateReset?: number }> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'DEVBUILD-Platform',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (init.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  try {
    const res = await fetch(`${GITHUB_API_BASE}${path}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(12_000),
    });

    const rateRemainingHeader = res.headers.get('x-ratelimit-remaining');
    const rateResetHeader = res.headers.get('x-ratelimit-reset');
    const rateRemaining = rateRemainingHeader !== null ? Number(rateRemainingHeader) : undefined;
    const rateReset = rateResetHeader !== null ? Number(rateResetHeader) : undefined;

    if (res.status === 204) {
      return { ok: true, status: 204, data: null, rateRemaining, rateReset };
    }

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { message: text.slice(0, 240) };
      }
    }

    if (!res.ok) {
      const ghMessage =
        parsed && typeof parsed === 'object' && 'message' in parsed
          ? String((parsed as { message: unknown }).message)
          : `GitHub API returned status ${res.status}.`;
      let friendly = ghMessage;
      if (res.status === 401) {
        friendly = 'Your GitHub authorization has expired or was revoked. Please reconnect GitHub in Settings.';
      } else if (res.status === 403 && rateRemaining === 0) {
        friendly = 'GitHub API rate limit reached. Please wait a few minutes and try again.';
      } else if (res.status === 403) {
        friendly = `GitHub denied permission: ${ghMessage}`;
      } else if (res.status === 404) {
        friendly = 'Repository or resource not found on GitHub, or you do not have access to it.';
      }
      return { ok: false, status: res.status, data: parsed, error: friendly, rateRemaining, rateReset };
    }

    return { ok: true, status: res.status, data: parsed, rateRemaining, rateReset };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? `Network error reaching GitHub: ${err.message}` : 'Network error reaching GitHub.',
    };
  }
}

function parseRepoInput(raw: string): { owner: string; repo: string } | null {
  const trimmed = raw.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const u = new URL(trimmed);
      if (u.hostname.toLowerCase() !== 'github.com' && u.hostname.toLowerCase() !== 'www.github.com') {
        return null;
      }
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length < 2) return null;
      const [owner, repo] = parts;
      if (!/^[A-Za-z0-9._-]+$/.test(owner) || !/^[A-Za-z0-9._-]+$/.test(repo)) return null;
      return { owner, repo };
    } catch {
      return null;
    }
  }
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length !== 2) return null;
  const [owner, repo] = parts;
  if (!/^[A-Za-z0-9._-]+$/.test(owner) || !/^[A-Za-z0-9._-]+$/.test(repo)) return null;
  return { owner, repo };
}

async function getProjectAndMembership(slug: string, userId: string) {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) return { project: null, membership: null };
  const { data: project, error } = await adminSb
    .from('projects')
    .select('id, slug, title, owner_id, visibility')
    .eq('slug', slug)
    .maybeSingle();
  if (error || !project) return { project: null, membership: null };
  const { data: mem } = UUID_RE.test(userId)
    ? await adminSb
        .from('project_members')
        .select('id, role, is_admin')
        .eq('project_id', project.id)
        .eq('user_id', userId)
        .maybeSingle()
    : { data: null };
  return {
    project: {
      id: String(project.id),
      slug: String(project.slug),
      title: String(project.title),
      owner_id: String(project.owner_id),
      visibility: String(project.visibility || 'members_only'),
    },
    membership: mem
      ? {
          id: String(mem.id),
          role: String(mem.role),
          is_admin: mem.is_admin ? 1 : 0,
        }
      : null,
  };
}

function isProjectOwnerOrAdmin(
  project: { owner_id: string },
  membership: { role: string; is_admin: number } | null,
  platformRole: string,
  userId: string,
): boolean {
  if (platformRole === 'admin' || platformRole === 'super_admin') return true;
  if (project.owner_id === userId) return true;
  if (membership && membership.is_admin === 1) return true;
  return false;
}

// ==================== STATUS & OAUTH ====================
router.get('/github/status', async (req: AuthedRequest, res) => {
  const cfg = getGithubOAuthConfig();
  const userId = req.authUser?.id;
  let connected = false;
  let tokenValid = false;
  let account: {
    githubUsername: string;
    avatarUrl: string;
    profileUrl: string;
    scopes: string;
    connectedAt: string;
  } | null = null;

  if (userId) {
    const conn = await getUserGitHubConnection(userId);
    if (conn) {
      connected = true;
      tokenValid = Boolean(decryptToken(conn.token_ciphertext, conn.token_iv, conn.token_tag));
      account = {
        githubUsername: conn.github_username,
        avatarUrl: conn.avatar_url,
        profileUrl: conn.profile_url,
        scopes: conn.scopes,
        connectedAt: conn.connected_at,
      };
    }
  }

  res.json({
    configured: cfg.configured,
    orgName: cfg.orgName || null,
    webhookConfigured: Boolean(cfg.webhookSecret && cfg.callbackUrl),
    callbackUrl: cfg.callbackUrl || null,
    encryptionKeyConfigured: cfg.encryptionKeyConfigured,
    connected,
    tokenValid,
    account,
  });
});

router.get('/github/oauth/url', requireActiveMember, (req: AuthedRequest, res) => {
  const cfg = getGithubOAuthConfig();
  if (!cfg.configured) {
    res.status(503).json({
      code: 'GITHUB_NOT_CONFIGURED',
      error:
        'GitHub OAuth needs valid GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, APP_URL, and TOKEN_ENCRYPTION_KEY values on the server.',
    });
    return;
  }

  const nonce = crypto.randomBytes(24).toString('hex');
  const state = signOAuthState({
    userId: req.authUser!.id,
    nonceHash: sha256Hex(nonce),
    issuedAt: Date.now(),
  }, cfg.clientSecret);

  // Lax permits GitHub's top-level GET callback on localhost; HTTPS uses Secure cookies.
  res.cookie(GITHUB_STATE_COOKIE, nonce, oauthCookieOptions(req));

  const authorizeUrl = new URL('https://github.com/login/oauth/authorize');
  authorizeUrl.searchParams.set('client_id', cfg.clientId);
  authorizeUrl.searchParams.set('redirect_uri', cfg.callbackUrl);
  authorizeUrl.searchParams.set('scope', GITHUB_SCOPES);
  authorizeUrl.searchParams.set('state', state);

  res.json({ url: authorizeUrl.toString() });
});

async function handleGithubCallback(req: Request, res: Response) {
  const cfg = getGithubOAuthConfig();
  const clearNonceCookie = () => {
    const { maxAge: _maxAge, ...options } = oauthCookieOptions(req);
    res.clearCookie(GITHUB_STATE_COOKIE, options);
  };

  const errorParam = String(req.query.error || '').trim();
  if (errorParam) {
    clearNonceCookie();
    const desc = String(req.query.error_description || 'GitHub authorization was cancelled.').trim();
    res.status(400).type('html').send(renderPopupResultHtml('GITHUB_OAUTH_ERROR', desc));
    return;
  }

  const code = String(req.query.code || '').trim();
  const state = String(req.query.state || '').trim();
  const cookies = parseCookies(req);
  const nonce = cookies[GITHUB_STATE_COOKIE] || '';
  clearNonceCookie();

  if (!code || !state) {
    res.status(400).type('html').send(renderPopupResultHtml('GITHUB_OAUTH_ERROR', 'Missing authorization code or state parameter.'));
    return;
  }

  const stored = cfg.clientSecret ? verifyOAuthState(state, cfg.clientSecret) : null;

  if (!stored) {
    res.status(400).type('html').send(renderPopupResultHtml('GITHUB_OAUTH_ERROR', 'OAuth session expired. Please try connecting GitHub again.'));
    return;
  }

  if (!nonce || !timingSafeHexEqual(sha256Hex(nonce), stored.nonceHash)) {
    res.status(400).type('html').send(
      renderPopupResultHtml(
        'GITHUB_OAUTH_ERROR',
        'Security verification failed (CSRF nonce mismatch). Ensure your browser allows cookies for this preview and try again.',
      ),
    );
    return;
  }

  const adminSb = createSupabaseServerAdminClient();
  let stateAccountState: string | undefined;
  if (adminSb && UUID_RE.test(stored.userId)) {
    const { data: sbProfile } = await adminSb
      .from('profiles')
      .select('account_state')
      .eq('user_id', stored.userId)
      .maybeSingle();
    if (sbProfile) stateAccountState = String(sbProfile.account_state || 'active');
  }
  if (!stateAccountState || stateAccountState !== 'active') {
    res.status(403).type('html').send(renderPopupResultHtml('GITHUB_OAUTH_ERROR', 'This DEVBUILD account is not active.'));
    return;
  }

  if (!cfg.configured) {
    res.status(503).type('html').send(renderPopupResultHtml('GITHUB_OAUTH_ERROR', 'GitHub OAuth server configuration is incomplete.'));
    return;
  }

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'DEVBUILD-Platform',
      },
      body: JSON.stringify({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        code,
        redirect_uri: cfg.callbackUrl,
      }),
      signal: AbortSignal.timeout(12_000),
    });

    const tokenJson = (await tokenRes.json().catch(() => null)) as
      | { access_token?: string; scope?: string; error?: string; error_description?: string }
      | null;

    if (!tokenRes.ok || !tokenJson?.access_token) {
      const msg = tokenJson?.error_description || tokenJson?.error || 'Could not exchange GitHub authorization code.';
      res.status(400).type('html').send(renderPopupResultHtml('GITHUB_OAUTH_ERROR', msg));
      return;
    }

    const userInfo = await githubFetch('/user', tokenJson.access_token);
    if (!userInfo.ok || !userInfo.data || typeof userInfo.data !== 'object') {
      res.status(500).type('html').send(
        renderPopupResultHtml('GITHUB_OAUTH_ERROR', userInfo.error || 'Could not verify your GitHub profile.'),
      );
      return;
    }

    const ghUser = userInfo.data as {
      id: number;
      login: string;
      avatar_url?: string;
      html_url?: string;
    };

    if (!adminSb) {
      res.status(503).type('html').send(
        renderPopupResultHtml('GITHUB_OAUTH_ERROR', 'Database service (Supabase) is not configured on the server.'),
      );
      return;
    }

    let existingOwner: { user_id: string } | undefined;
    const { data: ownerData } = await adminSb
      .from('github_connections')
      .select('user_id')
      .eq('github_user_id', ghUser.id)
      .neq('user_id', stored.userId)
      .maybeSingle();
    if (ownerData) existingOwner = { user_id: String(ownerData.user_id) };

    if (existingOwner) {
      res.status(409).type('html').send(
        renderPopupResultHtml(
          'GITHUB_OAUTH_ERROR',
          `The GitHub account @${ghUser.login} is already connected to another DEVBUILD member.`,
        ),
      );
      return;
    }

    const encrypted = encryptToken(tokenJson.access_token);
    const nowIso = new Date().toISOString();
    const ghProfileUrl = ghUser.html_url || `https://github.com/${ghUser.login}`;

    if (adminSb) {
      const { error: upsertErr } = await adminSb.from('github_connections').upsert(
        {
          user_id: stored.userId,
          github_user_id: ghUser.id,
          github_username: ghUser.login,
          avatar_url: ghUser.avatar_url || '',
          profile_url: ghProfileUrl,
          token_ciphertext: encrypted.ciphertext,
          token_iv: encrypted.iv,
          token_tag: encrypted.tag,
          scopes: tokenJson.scope || GITHUB_SCOPES,
          updated_at: nowIso,
        },
        { onConflict: 'user_id' },
      );
      if (upsertErr) throw new Error(upsertErr.message);

      await adminSb
        .from('profiles')
        .update({ github_url: ghProfileUrl, updated_at: nowIso })
        .eq('user_id', stored.userId);

      await writeSupabaseAuditLog(stored.userId, 'GITHUB_CONNECTED', 'user', stored.userId, {
        githubUsername: ghUser.login,
        githubUserId: ghUser.id,
      });
    } else {
      res.status(503).type('html').send(
        renderPopupResultHtml('GITHUB_OAUTH_ERROR', 'Database service (Supabase) is not configured on the server.'),
      );
      return;
    }

    res.type('html').send(renderPopupResultHtml('GITHUB_OAUTH_SUCCESS', `Connected as @${ghUser.login}.`));
  } catch (err) {
    console.error('[DEVBUILD GitHub OAuth] Callback failed:', err instanceof Error ? err.message : 'Unknown error');
    res.status(500).type('html').send(
      renderPopupResultHtml('GITHUB_OAUTH_ERROR', 'Unexpected error completing GitHub sign-in. Please try again.'),
    );
  }
}

router.get('/github/callback', handleGithubCallback);
router.get('/github/callback/', handleGithubCallback);

router.delete('/github/disconnect', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const userId = req.authUser!.id;
  await adminSb.from('github_connections').delete().eq('user_id', userId);
  await writeSupabaseAuditLog(userId, 'GITHUB_DISCONNECTED', 'user', userId, {});
  res.json({ disconnected: true });
});

// ==================== USER REPOSITORIES ====================
router.get('/github/my-repos', requireActiveMember, async (req: AuthedRequest, res) => {
  const creds = await getDecryptedTokenForUser(req.authUser!.id);
  if (!creds) {
    res.status(400).json({ code: 'GITHUB_NOT_CONNECTED', error: 'Connect your GitHub account in Settings first.' });
    return;
  }

  const page = Math.max(1, Number(req.query.page || 1));
  const result = await githubFetch(
    `/user/repos?sort=updated&per_page=30&page=${page}&affiliation=owner,collaborator,organization_member`,
    creds.token,
  );
  if (!result.ok) {
    res.status(result.status === 401 ? 401 : 400).json({ error: result.error || 'Could not fetch GitHub repositories.' });
    return;
  }

  const repos = (Array.isArray(result.data) ? result.data : []).map((r: Record<string, unknown>) => ({
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    ownerLogin: (r.owner as { login?: string } | undefined)?.login || '',
    htmlUrl: r.html_url,
    description: r.description || '',
    isPrivate: Boolean(r.private),
    defaultBranch: r.default_branch || 'main',
    updatedAt: r.updated_at,
    permissions: r.permissions || {},
  }));

  res.json({ repos, page, rateRemaining: result.rateRemaining });
});

// ==================== PROJECT REPOSITORY MANAGEMENT ====================
async function tryRegisterWebhook(
  fullName: string,
  token: string,
): Promise<{ webhookId: number | null; status: string }> {
  const cfg = getGithubOAuthConfig();
  if (!cfg.webhookSecret || !getAppUrl()) {
    return { webhookId: null, status: 'unconfigured' };
  }
  const hookUrl = `${getAppUrl()}/api/github/webhook`;
  const res = await githubFetch(`/repos/${fullName}/hooks`, token, {
    method: 'POST',
    body: JSON.stringify({
      name: 'web',
      active: true,
      events: ['push', 'pull_request', 'pull_request_review', 'issues', 'release'],
      config: {
        url: hookUrl,
        content_type: 'json',
        secret: cfg.webhookSecret,
        insecure_ssl: '0',
      },
    }),
  });
  if (res.ok && res.data && typeof res.data === 'object' && 'id' in res.data) {
    return { webhookId: Number((res.data as { id: number }).id), status: 'active' };
  }
  return { webhookId: null, status: res.status === 403 || res.status === 404 ? 'permission_denied' : 'failed' };
}

async function saveProjectRepoRecord(params: {
  projectId: string;
  userId: string;
  githubRepoId: number;
  ownerLogin: string;
  repoName: string;
  fullName: string;
  repoUrl: string;
  ownershipType: 'creator' | 'organization';
  defaultBranch: string;
  isPrivate: boolean;
  webhookId: number | null;
  webhookStatus: string;
}): Promise<string> {
  const adminSb = createSupabaseServerAdminClient();
  if (adminSb) {
    const nowIso = new Date().toISOString();
    const { data, error } = await adminSb
      .from('project_repositories')
      .insert({
        project_id: params.projectId,
        github_repo_id: params.githubRepoId,
        owner_login: params.ownerLogin,
        repo_name: params.repoName,
        full_name: params.fullName,
        repo_url: params.repoUrl,
        ownership_type: params.ownershipType,
        default_branch: params.defaultBranch,
        is_private: params.isPrivate,
        webhook_id: params.webhookId,
        webhook_status: params.webhookStatus,
        last_synced_at: nowIso,
        last_sync_error: '',
        connected_by: UUID_RE.test(params.userId) ? params.userId : null,
        updated_at: nowIso,
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(error?.message || 'Failed to save repository record.');

    await adminSb
      .from('projects')
      .update({ github_repo_url: params.repoUrl, updated_at: nowIso })
      .eq('id', params.projectId);
    return String(data.id);
  }
  throw new Error('Database service (Supabase) is not configured.');
}

router.post('/projects/:slug/github/create', requireActiveMember, async (req: AuthedRequest, res) => {
  const { project, membership } = await getProjectAndMembership(req.params.slug, req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  if (!isProjectOwnerOrAdmin(project, membership, req.authUser!.role, req.authUser!.id)) {
    res.status(403).json({ error: 'Only the project owner or a project admin can create a repository.' });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  let existingForProject: { id: string; full_name: string } | undefined;
  const { data: existingCreateData } = await adminSb
    .from('project_repositories')
    .select('id, full_name')
    .eq('project_id', project.id)
    .maybeSingle();
  if (existingCreateData) existingForProject = { id: String(existingCreateData.id), full_name: String(existingCreateData.full_name) };
  if (existingForProject) {
    res.status(409).json({
      error: `This project is already connected to ${existingForProject.full_name}. Disconnect it first to replace it.`,
    });
    return;
  }

  const schema = z.object({
    name: z.string().trim().min(2).max(100).regex(/^[A-Za-z0-9._-]+$/, 'Repository name may only contain letters, numbers, hyphens, underscores, or periods.'),
    description: z.string().trim().max(350).optional().default(''),
    isPrivate: z.boolean().optional().default(false),
    ownershipType: z.enum(['creator', 'organization']).optional().default('creator'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid repository details.' });
    return;
  }

  const creds = await getDecryptedTokenForUser(req.authUser!.id);
  if (!creds) {
    res.status(400).json({ code: 'GITHUB_NOT_CONNECTED', error: 'Connect your GitHub account in Settings first.' });
    return;
  }

  const cfg = getGithubOAuthConfig();
  let endpoint = '/user/repos';
  if (parsed.data.ownershipType === 'organization') {
    if (!cfg.orgName) {
      res.status(400).json({
        error: 'DEVBUILD GitHub Organization is not configured (GITHUB_ORG_NAME is unset). Create the repository under your personal GitHub account instead.',
      });
      return;
    }
    endpoint = `/orgs/${encodeURIComponent(cfg.orgName)}/repos`;
  }

  const createRes = await githubFetch(endpoint, creds.token, {
    method: 'POST',
    body: JSON.stringify({
      name: parsed.data.name,
      description: parsed.data.description || `DEVBUILD project: ${project.title}`,
      private: parsed.data.isPrivate,
      auto_init: true,
    }),
  });

  if (!createRes.ok || !createRes.data || typeof createRes.data !== 'object') {
    res.status(createRes.status === 401 ? 401 : 400).json({
      error: createRes.error || 'Could not create GitHub repository.',
    });
    return;
  }

  const repo = createRes.data as {
    id: number;
    name: string;
    full_name: string;
    html_url: string;
    default_branch?: string;
    private?: boolean;
    owner?: { login?: string };
  };

  const webhook = await tryRegisterWebhook(repo.full_name, creds.token);
  const id = await saveProjectRepoRecord({
    projectId: project.id,
    userId: req.authUser!.id,
    githubRepoId: repo.id,
    ownerLogin: repo.owner?.login || '',
    repoName: repo.name,
    fullName: repo.full_name,
    repoUrl: repo.html_url,
    ownershipType: parsed.data.ownershipType,
    defaultBranch: repo.default_branch || 'main',
    isPrivate: Boolean(repo.private),
    webhookId: webhook.webhookId,
    webhookStatus: webhook.status,
  });

  if (adminSb) {
    await writeSupabaseAuditLog(req.authUser!.id, 'GITHUB_REPO_CREATED', 'project', project.id, {
      fullName: repo.full_name,
      ownershipType: parsed.data.ownershipType,
      webhookStatus: webhook.status,
    });
  } else {
    await writeSupabaseAuditLog(req.authUser!.id, 'GITHUB_REPO_CREATED', 'project', project.id, {
      fullName: repo.full_name,
      ownershipType: parsed.data.ownershipType,
      webhookStatus: webhook.status,
    });
  }

  res.status(201).json({
    id,
    fullName: repo.full_name,
    repoUrl: repo.html_url,
    webhookStatus: webhook.status,
  });
});

router.post('/projects/:slug/github/connect', requireActiveMember, async (req: AuthedRequest, res) => {
  const { project, membership } = await getProjectAndMembership(req.params.slug, req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  if (!isProjectOwnerOrAdmin(project, membership, req.authUser!.role, req.authUser!.id)) {
    res.status(403).json({ error: 'Only the project owner or a project admin can connect a repository.' });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  let existingForProject: { id: string; full_name: string } | undefined;
  const { data: existingConnData } = await adminSb
    .from('project_repositories')
    .select('id, full_name')
    .eq('project_id', project.id)
    .maybeSingle();
  if (existingConnData) existingForProject = { id: String(existingConnData.id), full_name: String(existingConnData.full_name) };
  if (existingForProject) {
    res.status(409).json({
      error: `This project is already connected to ${existingForProject.full_name}. Disconnect it first to replace it.`,
    });
    return;
  }

  const repoInput = String(req.body?.repo || '').trim();
  const parsedRepo = parseRepoInput(repoInput);
  if (!parsedRepo) {
    res.status(400).json({ error: 'Enter a valid GitHub repository (owner/repo or https://github.com/owner/repo).' });
    return;
  }

  const creds = await getDecryptedTokenForUser(req.authUser!.id);
  if (!creds) {
    res.status(400).json({ code: 'GITHUB_NOT_CONNECTED', error: 'Connect your GitHub account in Settings first.' });
    return;
  }

  const repoRes = await githubFetch(`/repos/${parsedRepo.owner}/${parsedRepo.repo}`, creds.token);
  if (!repoRes.ok || !repoRes.data || typeof repoRes.data !== 'object') {
    res.status(repoRes.status === 401 ? 401 : 400).json({
      error: repoRes.error || 'Could not verify access to that GitHub repository.',
    });
    return;
  }

  const repo = repoRes.data as {
    id: number;
    name: string;
    full_name: string;
    html_url: string;
    default_branch?: string;
    private?: boolean;
    owner?: { login?: string; type?: string };
  };

  let duplicateTitle: string | undefined;
  const { data: dupRepo } = await adminSb
    .from('project_repositories')
    .select('project_id')
    .eq('github_repo_id', repo.id)
    .maybeSingle();
  if (dupRepo?.project_id) {
    const { data: dupProj } = await adminSb
      .from('projects')
      .select('title')
      .eq('id', dupRepo.project_id)
      .maybeSingle();
    duplicateTitle = dupProj?.title ? String(dupProj.title) : 'another project';
  }
  if (duplicateTitle) {
    res.status(409).json({
      error: `${repo.full_name} is already linked to another DEVBUILD project (${duplicateTitle}). Each repository can only link to one primary project.`,
    });
    return;
  }

  const cfg = getGithubOAuthConfig();
  const ownershipType: 'creator' | 'organization' =
    cfg.orgName && repo.owner?.login?.toLowerCase() === cfg.orgName.toLowerCase()
      ? 'organization'
      : 'creator';

  const webhook = await tryRegisterWebhook(repo.full_name, creds.token);
  const id = await saveProjectRepoRecord({
    projectId: project.id,
    userId: req.authUser!.id,
    githubRepoId: repo.id,
    ownerLogin: repo.owner?.login || parsedRepo.owner,
    repoName: repo.name,
    fullName: repo.full_name,
    repoUrl: repo.html_url,
    ownershipType,
    defaultBranch: repo.default_branch || 'main',
    isPrivate: Boolean(repo.private),
    webhookId: webhook.webhookId,
    webhookStatus: webhook.status,
  });

  if (adminSb) {
    await writeSupabaseAuditLog(req.authUser!.id, 'GITHUB_REPO_CONNECTED', 'project', project.id, {
      fullName: repo.full_name,
      webhookStatus: webhook.status,
    });
  } else {
    await writeSupabaseAuditLog(req.authUser!.id, 'GITHUB_REPO_CONNECTED', 'project', project.id, {
      fullName: repo.full_name,
      webhookStatus: webhook.status,
    });
  }

  res.status(201).json({
    id,
    fullName: repo.full_name,
    repoUrl: repo.html_url,
    webhookStatus: webhook.status,
  });
});

router.delete('/projects/:slug/github', requireActiveMember, async (req: AuthedRequest, res) => {
  const { project, membership } = await getProjectAndMembership(req.params.slug, req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  if (!isProjectOwnerOrAdmin(project, membership, req.authUser!.role, req.authUser!.id)) {
    res.status(403).json({ error: 'Only the project owner or an administrator can disconnect this repository.' });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  let existing: { id: string; full_name: string } | undefined;
  const { data: existingDelData } = await adminSb
    .from('project_repositories')
    .select('id, full_name')
    .eq('project_id', project.id)
    .maybeSingle();
  if (existingDelData) existing = { id: String(existingDelData.id), full_name: String(existingDelData.full_name) };
  if (!existing) {
    res.status(404).json({ error: 'No GitHub repository is connected to this project.' });
    return;
  }

  if (!adminSb) {
    res.status(503).json({ error: 'Database service (Supabase) is not configured.' });
    return;
  }
  await adminSb.from('project_repositories').delete().eq('id', existing.id);
  await writeSupabaseAuditLog(req.authUser!.id, 'GITHUB_REPO_DISCONNECTED', 'project', project.id, {
    fullName: existing.full_name,
  });
  res.json({ disconnected: true });
});

// ==================== LIVE PROJECT GITHUB OVERVIEW ====================
router.get('/projects/:slug/github', requireActiveMember, async (req: AuthedRequest, res) => {
  const { project, membership } = await getProjectAndMembership(req.params.slug, req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  if (!membership && req.authUser!.role !== 'admin' && req.authUser!.role !== 'super_admin') {
    res.status(403).json({ error: 'Private GitHub workspace details are restricted to authorized project members.' });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  let repoRow:
    | {
        id: string;
        github_repo_id: number;
        owner_login: string;
        repo_name: string;
        full_name: string;
        repo_url: string;
        ownership_type: 'creator' | 'organization';
        default_branch: string;
        is_private: number | boolean;
        webhook_id: number | null;
        webhook_status: string;
        last_synced_at: string | null;
        last_sync_error: string;
        connected_by: string | null;
      }
    | undefined;

  const { data: repoRowData } = await adminSb
    .from('project_repositories')
    .select('*')
    .eq('project_id', project.id)
    .maybeSingle();
  if (repoRowData) repoRow = repoRowData as typeof repoRow;

  const cfg = getGithubOAuthConfig();
  const userCreds = await getDecryptedTokenForUser(req.authUser!.id);

  if (!repoRow) {
    res.json({
      oauthConfigured: cfg.configured,
      orgName: cfg.orgName || null,
      userConnected: Boolean(userCreds),
      canManage: isProjectOwnerOrAdmin(project, membership, req.authUser!.role, req.authUser!.id),
      repository: null,
    });
    return;
  }

  // Prefer the viewing member's GitHub token so GitHub's actual permission model is respected;
  // fall back to the connector's token ONLY for non-sensitive read when the project owner connected it.
  const connectorCreds = repoRow.connected_by ? await getDecryptedTokenForUser(repoRow.connected_by) : null;
  const activeToken = userCreds?.token || connectorCreds?.token || null;

  const [invRes, actRes] = await Promise.all([
    adminSb
      .from('github_collaborator_invites')
      .select('id, user_id, github_username, permission, status, last_error, updated_at')
      .eq('project_id', project.id)
      .order('updated_at', { ascending: false }),
    adminSb
      .from('github_activity')
      .select('id, event_type, external_id, title, author_login, branch, url, summary, occurred_at')
      .eq('project_id', project.id)
      .order('occurred_at', { ascending: false })
      .limit(30),
  ]);
  const storedInvites: unknown[] = invRes.data || [];
  const storedActivity: unknown[] = actRes.data || [];

  const baseResponse = {
    oauthConfigured: cfg.configured,
    orgName: cfg.orgName || null,
    userConnected: Boolean(userCreds),
    canManage: isProjectOwnerOrAdmin(project, membership, req.authUser!.role, req.authUser!.id),
    repository: {
      id: repoRow.id,
      githubRepoId: repoRow.github_repo_id,
      ownerLogin: repoRow.owner_login,
      repoName: repoRow.repo_name,
      fullName: repoRow.full_name,
      repoUrl: repoRow.repo_url,
      ownershipType: repoRow.ownership_type,
      defaultBranch: repoRow.default_branch,
      isPrivate: Boolean(repoRow.is_private),
      webhookStatus: repoRow.webhook_status,
      lastSyncedAt: repoRow.last_synced_at,
      lastSyncError: repoRow.last_sync_error,
    },
    collaborators: storedInvites,
    activity: storedActivity,
    live: null as null | {
      description: string;
      stars: number;
      forks: number;
      openIssuesCount: number;
      language: string | null;
      updatedAt: string;
      branches: Array<{ name: string; sha: string; protected: boolean }>;
      commits: Array<{ sha: string; message: string; author: string; date: string; url: string }>;
      pullRequests: Array<{
        number: number;
        title: string;
        body: string;
        state: string;
        merged: boolean;
        author: string;
        sourceBranch: string;
        targetBranch: string;
        reviewStatus: string;
        url: string;
        createdAt: string;
        updatedAt: string;
      }>;
      issues: Array<{
        number: number;
        title: string;
        state: string;
        author: string;
        labels: string[];
        comments: number;
        url: string;
        createdAt: string;
        closedAt: string | null;
      }>;
      releases: Array<{
        id: number;
        tagName: string;
        name: string;
        author: string;
        publishedAt: string;
        url: string;
        prerelease: boolean;
      }>;
      contributionOverview: Array<{
        login: string;
        commits: number;
        pullRequests: number;
        reviews: number;
        issuesResolved: number;
      }>;
      rateRemaining?: number;
    },
    syncError: '' as string,
  };

  if (!activeToken) {
    baseResponse.syncError = 'Connect your GitHub account in Settings to view live repository activity, branches, pull requests, and issues.';
    res.json(baseResponse);
    return;
  }

  const repoPath = `/repos/${repoRow.full_name}`;
  const [metaRes, branchesRes, commitsRes, prsRes, issuesRes, releasesRes] = await Promise.all([
    githubFetch(repoPath, activeToken),
    githubFetch(`${repoPath}/branches?per_page=20`, activeToken),
    githubFetch(`${repoPath}/commits?per_page=20`, activeToken),
    githubFetch(`${repoPath}/pulls?state=all&sort=updated&direction=desc&per_page=15`, activeToken),
    githubFetch(`${repoPath}/issues?state=all&sort=updated&direction=desc&per_page=20`, activeToken),
    githubFetch(`${repoPath}/releases?per_page=10`, activeToken),
  ]);

  if (!metaRes.ok) {
    const errMsg = metaRes.error || 'Could not synchronize with GitHub.';
    if (adminSb) {
      await adminSb
        .from('project_repositories')
        .update({ last_sync_error: errMsg, updated_at: new Date().toISOString() })
        .eq('id', repoRow.id);
    }
    baseResponse.syncError = errMsg;
    baseResponse.repository.lastSyncError = errMsg;
    res.json(baseResponse);
    return;
  }

  const meta = metaRes.data as Record<string, unknown>;
  const branches = (Array.isArray(branchesRes.data) ? branchesRes.data : []).map((b: Record<string, unknown>) => ({
    name: String(b.name || ''),
    sha: String((b.commit as { sha?: string } | undefined)?.sha || '').slice(0, 7),
    protected: Boolean(b.protected),
  }));

  const commits = (Array.isArray(commitsRes.data) ? commitsRes.data : []).map((c: Record<string, unknown>) => {
    const commitObj = (c.commit as Record<string, unknown> | undefined) || {};
    const authorObj = (commitObj.author as Record<string, unknown> | undefined) || {};
    const ghAuthor = (c.author as { login?: string } | undefined)?.login;
    return {
      sha: String(c.sha || '').slice(0, 7),
      message: String(commitObj.message || '').split('\n')[0],
      author: ghAuthor || String(authorObj.name || 'Unknown'),
      date: String(authorObj.date || ''),
      url: String(c.html_url || ''),
    };
  });

  const rawPrs = Array.isArray(prsRes.data) ? (prsRes.data as Array<Record<string, unknown>>) : [];
  // Fetch review summary for the first 8 PRs to stay gentle on GitHub API rate limits
  const pullRequests = await Promise.all(
    rawPrs.map(async (pr, idx) => {
      let reviewStatus = 'pending_review';
      const reviewsCountMap = new Map<string, number>();
      if (idx < 8 && pr.number) {
        const revRes = await githubFetch(`${repoPath}/pulls/${pr.number}/reviews?per_page=10`, activeToken);
        if (revRes.ok && Array.isArray(revRes.data) && revRes.data.length > 0) {
          const reviews = revRes.data as Array<{ state?: string; user?: { login?: string } }>;
          for (const rv of reviews) {
            const reviewer = rv.user?.login;
            if (reviewer) reviewsCountMap.set(reviewer, (reviewsCountMap.get(reviewer) || 0) + 1);
          }
          const latest = reviews[reviews.length - 1]?.state;
          if (latest === 'APPROVED') reviewStatus = 'approved';
          else if (latest === 'CHANGES_REQUESTED') reviewStatus = 'changes_requested';
          else if (latest === 'COMMENTED') reviewStatus = 'commented';
        }
      }
      if (pr.merged_at) reviewStatus = 'merged';
      return {
        number: Number(pr.number || 0),
        title: String(pr.title || ''),
        body: String(pr.body || '').slice(0, 280),
        state: String(pr.state || 'open'),
        merged: Boolean(pr.merged_at),
        author: String((pr.user as { login?: string } | undefined)?.login || 'unknown'),
        sourceBranch: String((pr.head as { ref?: string } | undefined)?.ref || ''),
        targetBranch: String((pr.base as { ref?: string } | undefined)?.ref || ''),
        reviewStatus,
        url: String(pr.html_url || ''),
        createdAt: String(pr.created_at || ''),
        updatedAt: String(pr.updated_at || ''),
        _reviewers: Array.from(reviewsCountMap.entries()),
      };
    }),
  );

  // Filter out PRs from /issues (GitHub returns PRs in /issues)
  const rawIssues = (Array.isArray(issuesRes.data) ? (issuesRes.data as Array<Record<string, unknown>>) : []).filter(
    (it) => !it.pull_request,
  );
  const issues = rawIssues.map((it) => ({
    number: Number(it.number || 0),
    title: String(it.title || ''),
    state: String(it.state || 'open'),
    author: String((it.user as { login?: string } | undefined)?.login || 'unknown'),
    labels: Array.isArray(it.labels)
      ? (it.labels as Array<{ name?: string }>).map((l) => String(l.name || '')).filter(Boolean)
      : [],
    comments: Number(it.comments || 0),
    url: String(it.html_url || ''),
    createdAt: String(it.created_at || ''),
    closedAt: it.closed_at ? String(it.closed_at) : null,
  }));

  const releases = (Array.isArray(releasesRes.data) ? (releasesRes.data as Array<Record<string, unknown>>) : []).map(
    (rel) => ({
      id: Number(rel.id || 0),
      tagName: String(rel.tag_name || ''),
      name: String(rel.name || rel.tag_name || ''),
      author: String((rel.author as { login?: string } | undefined)?.login || 'unknown'),
      publishedAt: String(rel.published_at || rel.created_at || ''),
      url: String(rel.html_url || ''),
      prerelease: Boolean(rel.prerelease),
    }),
  );

  // Build activity evidence overview (non-ranking, purely factual recent window)
  const contribMap = new Map<
    string,
    { login: string; commits: number; pullRequests: number; reviews: number; issuesResolved: number }
  >();
  const touch = (login: string) => {
    const clean = login.trim() || 'unknown';
    let row = contribMap.get(clean);
    if (!row) {
      row = { login: clean, commits: 0, pullRequests: 0, reviews: 0, issuesResolved: 0 };
      contribMap.set(clean, row);
    }
    return row;
  };
  for (const c of commits) touch(c.author).commits += 1;
  for (const pr of pullRequests) {
    touch(pr.author).pullRequests += 1;
    for (const [revLogin, cnt] of pr._reviewers) touch(revLogin).reviews += cnt;
  }
  for (const iss of issues) {
    if (iss.state === 'closed') touch(iss.author).issuesResolved += 1;
  }

  const nowIso = new Date().toISOString();
  if (adminSb) {
    await adminSb
      .from('project_repositories')
      .update({
        last_synced_at: nowIso,
        last_sync_error: '',
        default_branch: String(meta.default_branch || repoRow.default_branch),
        is_private: Boolean(meta.private),
        updated_at: nowIso,
      })
      .eq('id', repoRow.id);
  }

  baseResponse.repository.lastSyncedAt = nowIso;
  baseResponse.repository.lastSyncError = '';
  baseResponse.live = {
    description: String(meta.description || ''),
    stars: Number(meta.stargazers_count || 0),
    forks: Number(meta.forks_count || 0),
    openIssuesCount: Number(meta.open_issues_count || 0),
    language: meta.language ? String(meta.language) : null,
    updatedAt: String(meta.updated_at || ''),
    branches,
    commits,
    pullRequests: pullRequests.map(({ _reviewers: _omit, ...rest }) => rest),
    issues,
    releases,
    contributionOverview: Array.from(contribMap.values()),
    rateRemaining: metaRes.rateRemaining,
  };

  res.json(baseResponse);
});

// ==================== COLLABORATOR ACCESS ====================
router.post('/projects/:slug/github/collaborators', requireActiveMember, async (req: AuthedRequest, res) => {
  const { project, membership } = await getProjectAndMembership(req.params.slug, req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  if (!isProjectOwnerOrAdmin(project, membership, req.authUser!.role, req.authUser!.id)) {
    res.status(403).json({ error: 'Only the project owner or a project admin can manage GitHub collaborator access.' });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  let repoRow: { id: string; full_name: string } | undefined;
  const { data } = await adminSb
    .from('project_repositories')
    .select('id, full_name')
    .eq('project_id', project.id)
    .maybeSingle();
  if (data) repoRow = { id: String(data.id), full_name: String(data.full_name) };
  if (!repoRow) {
    res.status(400).json({ error: 'Connect a GitHub repository to this project first.' });
    return;
  }

  const schema = z.object({
    githubUsername: z.string().trim().min(1).max(39).regex(/^[A-Za-z0-9-]+$/, 'Enter a valid GitHub username.'),
    permission: z.enum(['pull', 'triage', 'push', 'maintain']).default('push'),
    userId: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid collaborator request.' });
    return;
  }

  const creds = await getDecryptedTokenForUser(req.authUser!.id);
  if (!creds) {
    res.status(400).json({ error: 'Connect your GitHub account in Settings first.' });
    return;
  }

  const safeTargetUserId = parsed.data.userId && UUID_RE.test(parsed.data.userId) ? parsed.data.userId : null;
  const ghRes = await githubFetch(
    `/repos/${repoRow.full_name}/collaborators/${encodeURIComponent(parsed.data.githubUsername)}`,
    creds.token,
    {
      method: 'PUT',
      body: JSON.stringify({ permission: parsed.data.permission }),
    },
  );

  if (!ghRes.ok) {
    await adminSb.from('github_collaborator_invites').upsert(
      {
        project_id: project.id,
        user_id: safeTargetUserId,
        github_username: parsed.data.githubUsername,
        permission: parsed.data.permission,
        status: 'failed',
        last_error: ghRes.error || 'Failed',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'project_id,github_username' },
    );

    res.status(ghRes.status === 401 ? 401 : 400).json({
      error: ghRes.error || 'GitHub rejected the collaborator invitation.',
    });
    return;
  }

  const inviteStatus = ghRes.status === 204 ? 'accepted' : 'invited';
  const payload: Record<string, unknown> = {
    project_id: project.id,
    github_username: parsed.data.githubUsername,
    permission: parsed.data.permission,
    status: inviteStatus,
    last_error: '',
    updated_at: new Date().toISOString(),
  };
  if (safeTargetUserId) payload.user_id = safeTargetUserId;
  await adminSb.from('github_collaborator_invites').upsert(payload, { onConflict: 'project_id,github_username' });
  await writeSupabaseAuditLog(req.authUser!.id, 'GITHUB_COLLABORATOR_INVITED', 'project', project.id, {
    githubUsername: parsed.data.githubUsername,
    permission: parsed.data.permission,
    status: inviteStatus,
  });

  res.json({
    status: inviteStatus,
    message:
      inviteStatus === 'invited'
        ? `GitHub invitation sent to @${parsed.data.githubUsername}. They must accept the invitation on GitHub (email or github.com/notifications) before repository permissions take effect.`
        : `@${parsed.data.githubUsername} already has repository access (permissions updated to ${parsed.data.permission}).`,
  });
});

router.delete('/projects/:slug/github/collaborators/:username', requireActiveMember, async (req: AuthedRequest, res) => {
  const { project, membership } = await getProjectAndMembership(req.params.slug, req.authUser!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  if (!isProjectOwnerOrAdmin(project, membership, req.authUser!.role, req.authUser!.id)) {
    res.status(403).json({ error: 'Only the project owner or a project admin can revoke collaborator access.' });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  let repoRow: { id: string; full_name: string } | undefined;
  const { data } = await adminSb
    .from('project_repositories')
    .select('id, full_name')
    .eq('project_id', project.id)
    .maybeSingle();
  if (data) repoRow = { id: String(data.id), full_name: String(data.full_name) };
  if (!repoRow) {
    res.status(404).json({ error: 'No connected repository.' });
    return;
  }

  const username = req.params.username.trim();
  const creds = await getDecryptedTokenForUser(req.authUser!.id);
  if (!creds) {
    res.status(400).json({ error: 'Connect your GitHub account in Settings first.' });
    return;
  }

  const ghRes = await githubFetch(`/repos/${repoRow.full_name}/collaborators/${encodeURIComponent(username)}`, creds.token, {
    method: 'DELETE',
  });
  if (!ghRes.ok && ghRes.status !== 404) {
    res.status(400).json({ error: ghRes.error || 'Could not revoke collaborator access on GitHub.' });
    return;
  }

  await adminSb
    .from('github_collaborator_invites')
    .update({ status: 'revoked', updated_at: new Date().toISOString() })
    .eq('project_id', project.id)
    .eq('github_username', username);
  await writeSupabaseAuditLog(req.authUser!.id, 'GITHUB_COLLABORATOR_REVOKED', 'project', project.id, {
    githubUsername: username,
  });
  res.json({ revoked: true });
});

// ==================== WEBHOOK HANDLER (RAW BODY, HMAC-SHA256) ====================
export async function handleGitHubWebhook(req: Request, res: Response): Promise<void> {
  const secret = (process.env.GITHUB_WEBHOOK_SECRET || '').trim();
  if (!secret) {
    res.status(503).json({ error: 'Webhook secret is not configured on the server.' });
    return;
  }

  const signature = String(req.headers['x-hub-signature-256'] || '');
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;

  if (!signature || !timingSafeHexEqual(signature, expected)) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  const eventType = String(req.headers['x-github-event'] || 'unknown');
  if (eventType === 'ping') {
    res.json({ ok: true, pong: true });
    return;
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
  } catch {
    res.status(400).json({ error: 'Invalid JSON webhook payload.' });
    return;
  }

  const repoPayload = payload.repository as { id?: number; full_name?: string } | undefined;
  const githubRepoId = Number(repoPayload?.id || 0);
  if (!githubRepoId) {
    res.status(202).json({ ignored: true });
    return;
  }

  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) {
    res.status(503).json({ error: 'Database service (Supabase) is not configured.' });
    return;
  }
  let linked: { id: string; project_id: string; slug: string; title: string } | undefined;
  const { data: pr } = await adminSb
    .from('project_repositories')
    .select('id, project_id')
    .eq('github_repo_id', githubRepoId)
    .maybeSingle();
  if (pr?.project_id) {
    const { data: proj } = await adminSb
      .from('projects')
      .select('slug, title')
      .eq('id', pr.project_id)
      .maybeSingle();
    if (proj) {
      linked = {
        id: String(pr.id),
        project_id: String(pr.project_id),
        slug: String(proj.slug),
        title: String(proj.title),
      };
    }
  }

  if (!linked) {
    res.status(202).json({ ignored: true });
    return;
  }

  const senderLogin = String((payload.sender as { login?: string } | undefined)?.login || '');
  let externalId = String(req.headers['x-github-delivery'] || uid());
  let title = '';
  let branch = '';
  let url = '';
  let summary = '';

  if (eventType === 'push') {
    const ref = String(payload.ref || '');
    branch = ref.replace(/^refs\/heads\//, '');
    const commits = Array.isArray(payload.commits) ? payload.commits : [];
    externalId = String(payload.after || externalId);
    title = `Pushed ${commits.length} commit${commits.length === 1 ? '' : 's'} to ${branch || 'repository'}`;
    const firstMsg = (commits[0] as { message?: string } | undefined)?.message?.split('\n')[0] || '';
    summary = firstMsg.slice(0, 220);
    url = String(payload.compare || '');
  } else if (eventType === 'pull_request') {
    const action = String(payload.action || '');
    const pr = payload.pull_request as {
      number?: number;
      title?: string;
      html_url?: string;
      merged?: boolean;
      head?: { ref?: string };
      base?: { ref?: string };
    };
    const label = action === 'closed' && pr?.merged ? 'merged' : action;
    externalId = `pr-${pr?.number}-${label}`;
    title = `PR #${pr?.number} ${label}: ${pr?.title || ''}`;
    branch = `${pr?.head?.ref || ''} → ${pr?.base?.ref || ''}`;
    url = String(pr?.html_url || '');
  } else if (eventType === 'pull_request_review') {
    const review = payload.review as { state?: string; html_url?: string };
    const pr = payload.pull_request as { number?: number; title?: string };
    title = `Review (${String(review?.state || 'commented').toLowerCase()}) on PR #${pr?.number}`;
    summary = String(pr?.title || '').slice(0, 220);
    url = String(review?.html_url || '');
  } else if (eventType === 'issues') {
    const action = String(payload.action || '');
    const issue = payload.issue as { number?: number; title?: string; html_url?: string };
    externalId = `issue-${issue?.number}-${action}`;
    title = `Issue #${issue?.number} ${action}: ${issue?.title || ''}`;
    url = String(issue?.html_url || '');
  } else if (eventType === 'release') {
    const action = String(payload.action || '');
    const rel = payload.release as { tag_name?: string; name?: string; html_url?: string };
    externalId = `release-${rel?.tag_name}-${action}`;
    title = `Release ${rel?.tag_name || ''} ${action}`;
    summary = String(rel?.name || '');
    url = String(rel?.html_url || '');
  } else {
    res.status(202).json({ ignored: true });
    return;
  }

  try {
    if (adminSb) {
      const nowIso = new Date().toISOString();
      const { error: actErr } = await adminSb.from('github_activity').insert({
        project_id: linked.project_id,
        repo_id: linked.id,
        event_type: eventType,
        external_id: externalId,
        title,
        author_login: senderLogin,
        branch,
        url,
        summary,
        occurred_at: nowIso,
      });
      if (actErr && actErr.code !== '23505') {
        console.error('[DEVBUILD GitHub Webhook] Activity insert failed:', actErr.message);
      }

      await adminSb
        .from('project_repositories')
        .update({ last_synced_at: nowIso, webhook_status: 'active', updated_at: nowIso })
        .eq('id', linked.id);

      const { data: members } = await adminSb
        .from('project_members')
        .select('user_id')
        .eq('project_id', linked.project_id);

      for (const m of members || []) {
        const memberId = String(m.user_id);
        const notifId = await createSupabaseNotification({
          userId: memberId,
          type: 'project_update',
          title: `[GitHub] ${linked.title}`,
          body: `${senderLogin ? `@${senderLogin}: ` : ''}${title}`,
          linkUrl: `/app/projects/${linked.slug}/workspace`,
        });
        if (notifId) broadcastToUser(memberId, 'notification:new', { id: notifId });
      }
    }
  } catch (err) {
    console.error('[DEVBUILD GitHub Webhook] Processing error:', err instanceof Error ? err.message : 'Unknown error');
    res.status(500).json({ error: 'Webhook processing failed.' });
    return;
  }

  res.json({ ok: true });
}

export default router;
