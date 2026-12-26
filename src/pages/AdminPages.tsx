import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Search,
  Shield,
  Star,
  Trash2,
} from 'lucide-react';
import { apiFetch, ApiError, getSupabaseAccessToken } from '../client/api';
import { useAuth } from '../client/AuthContext';
import { AdminLayout } from '../components/Layouts';
import {
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  StatusLabel,
  SuccessBanner,
  formatRelativeDate,
} from '../components/ui';
import { PROJECT_CATEGORIES } from '../shared/types';
import { supabase } from '../lib/supabase';

// ==================== SHARED MINI BAR CHART (LIVE DB DATA) ====================

function HorizontalBarChart({
  title,
  items,
  color = '#1877F2',
  emptyText = 'No recorded activity yet.',
}: {
  title: string;
  items: Array<{ label: string; count: number }>;
  color?: string;
  emptyText?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <Card className="p-5 space-y-4">
      <h3 className="text-sm font-semibold text-[#111318]">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-[#697386] py-6 text-center">{emptyText}</p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#111318] font-medium truncate pr-2">{item.label}</span>
                <span className="text-[#697386] tabular-nums font-semibold">{item.count}</span>
              </div>
              <div className="h-2 bg-[#F5F7FA] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.max(item.count > 0 ? 6 : 0, Math.round((item.count / max) * 100))}%`,
                    backgroundColor: color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function TrendSparkChart({
  title,
  points,
  color = '#1877F2',
}: {
  title: string;
  points: Array<{ day: string; count: number }>;
  color?: string;
}) {
  const max = Math.max(1, ...points.map((p) => p.count));
  const total = points.reduce((s, p) => s + p.count, 0);

  return (
    <Card className="p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#111318]">{title}</h3>
        <span className="text-xs font-semibold text-[#697386] tabular-nums">Total: {total}</span>
      </div>
      {points.length === 0 ? (
        <p className="text-xs text-[#697386] py-6 text-center">No records in this timeframe yet.</p>
      ) : (
        <>
          <div className="h-24 flex items-end gap-1.5 pt-2">
            {points.slice(-14).map((p) => (
              <div key={p.day} className="flex-1 flex flex-col items-center gap-1 group">
                <div
                  className="w-full rounded-t transition-all"
                  title={`${p.day}: ${p.count}`}
                  style={{
                    height: `${Math.max(10, Math.round((p.count / max) * 100))}%`,
                    backgroundColor: color,
                  }}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-between text-[10px] text-[#697386] tabular-nums">
            <span>{points[Math.max(0, points.length - 14)]?.day}</span>
            <span>{points[points.length - 1]?.day}</span>
          </div>
        </>
      )}
    </Card>
  );
}

// ==================== A. ADMIN OVERVIEW ====================

interface AdminOverviewResponse {
  kpis: {
    totalUsers: number;
    activeMembers: number;
    incompleteProfiles: number;
    suspendedAccounts: number;
    verifiedMembers: number;
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    pendingApplications: number;
    totalConversations: number;
    communityDiscussions: number;
    pendingReports: number;
    publishedShowcase: number;
  };
  charts: {
    registrationTrends: Array<{ day: string; count: number }>;
    activeUserTrends: Array<{ day: string; count: number }>;
    projectCreationTrends: Array<{ day: string; count: number }>;
    projectCompletionTrends: Array<{ day: string; count: number }>;
    communityEngagement: Array<{ label: string; count: number }>;
    membersByInstitution: Array<{ label: string; count: number }>;
  };
}

export function AdminOverviewPage() {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<AdminOverviewResponse>('/api/admin/overview')
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load admin overview.'))
      .finally(() => setLoading(false));
  }, []);

  const kpiCards = data
    ? [
        { label: 'Total Registered Users', value: data.kpis.totalUsers, link: '/admin/users' },
        { label: 'Active Members', value: data.kpis.activeMembers, link: '/admin/users?state=active' },
        { label: 'Incomplete Profiles', value: data.kpis.incompleteProfiles, link: '/admin/users' },
        { label: 'Suspended Accounts', value: data.kpis.suspendedAccounts, link: '/admin/users', warn: data.kpis.suspendedAccounts > 0 },
        { label: 'Verified Members', value: data.kpis.verifiedMembers, link: '/admin/institutions' },
        { label: 'Total Projects', value: data.kpis.totalProjects, link: '/admin/projects' },
        { label: 'Active Projects', value: data.kpis.activeProjects, link: '/admin/projects' },
        { label: 'Completed Projects', value: data.kpis.completedProjects, link: '/admin/projects' },
        { label: 'Pending Applications', value: data.kpis.pendingApplications, link: '/admin/projects' },
        { label: 'Total Conversations', value: data.kpis.totalConversations, link: '/admin/analytics' },
        { label: 'Community Discussions', value: data.kpis.communityDiscussions, link: '/admin/discussions' },
        { label: 'Pending Reports', value: data.kpis.pendingReports, link: '/admin/reports', warn: data.kpis.pendingReports > 0 },
        { label: 'Published Showcase', value: data.kpis.publishedShowcase, link: '/admin/showcase' },
      ]
    : [];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">Platform Overview</h1>
            <p className="text-sm text-[#697386]">
              Live database metrics across DEVBUILD members, projects, discussions, and safety moderation.
            </p>
          </div>
          <Link
            to="/admin/analytics"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg self-start"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Reports</span>
          </Link>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        {loading || !data ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
              {kpiCards.map((k) => (
                <Link
                  key={k.label}
                  to={k.link}
                  className="bg-white border border-[#E5E7EB] hover:border-[#1877F2]/50 rounded-xl p-4 transition-colors"
                >
                  <div className="text-xs font-medium text-[#697386]">{k.label}</div>
                  <div
                    className={`mt-2 text-2xl font-bold tabular-nums ${
                      k.warn ? 'text-[#F27A21]' : 'text-[#111318]'
                    }`}
                  >
                    {k.value}
                  </div>
                </Link>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <TrendSparkChart title="Registration Trends" points={data.charts.registrationTrends} color="#1877F2" />
              <TrendSparkChart title="Active User Trends" points={data.charts.activeUserTrends} color="#15803D" />
              <TrendSparkChart title="Project Creation Trends" points={data.charts.projectCreationTrends} color="#F27A21" />
              <TrendSparkChart title="Project Completion Trends" points={data.charts.projectCompletionTrends} color="#111318" />
              <HorizontalBarChart
                title="Community Engagement by Category"
                items={data.charts.communityEngagement}
                color="#1877F2"
              />
              <HorizontalBarChart
                title="Members by Institution & Independent"
                items={data.charts.membersByInstitution}
                color="#F27A21"
              />
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}

interface SuperAdminShowcaseEntry {
  id: string;
  title: string;
  description: string;
  category: string;
  status: string;
  submitter_name: string;
}

interface SuperAdminDiscussion {
  id: string;
  title: string;
  created_at: string;
  category: string;
  author_name: string;
  comment_count: number;
}

interface SuperAdminConversation {
  id: string;
  type: string;
  label: string;
  member_count: number;
  message_count: number;
  last_activity: string;
}

interface SuperAdminDashboardResponse {
  kpis: {
    totalUsers: number;
    activeMembers: number;
    totalProjects: number;
    pendingReports: number;
    pendingShowcase: number;
    publishedShowcase: number;
    communityDiscussions: number;
    totalConversations: number;
    directConversations: number;
    groupConversations: number;
    projectConversations: number;
    totalMessages: number;
    suspendedUsers?: number;
    githubConnectedUsers?: number;
  };
  pendingShowcase: SuperAdminShowcaseEntry[];
  recentDiscussions: SuperAdminDiscussion[];
  recentConversations: SuperAdminConversation[];
}

export function SuperAdminEntryPage() {
  const { user, loading } = useAuth();
  if (loading) return <div className="mx-auto max-w-xl p-6"><LoadingSkeleton rows={2} /></div>;
  return user?.role === 'super_admin' ? <SuperAdminMfaGate /> : <SuperAdminLoginPage />;
}

export function SuperAdminMfaGate({ children }: { children?: React.ReactNode } = {}) {
  const { signOut } = useAuth();
  const [status, setStatus] = useState<{
    enabled: boolean;
    verified: boolean;
    remainingRecoveryCodes?: number;
    encryptionConfigured?: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const result = await apiFetch<{
        enabled: boolean;
        verified: boolean;
        remainingRecoveryCodes?: number;
        encryptionConfigured?: boolean;
      }>('/api/admin/super-mfa/status');
      setStatus({
        enabled: result.enabled,
        verified: Boolean(result.verified),
        remainingRecoveryCodes: result.remainingRecoveryCodes ?? 0,
        encryptionConfigured: result.encryptionConfigured,
      });
      setError(null);
      setNeedsReauth(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        // Attempt once to recover a Supabase client session into the HttpOnly server cookie
        const token = await getSupabaseAccessToken(true);
        if (token) {
          try {
            await apiFetch('/api/auth/session', {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
              body: '{}',
            });
            const retry = await apiFetch<{
              enabled: boolean;
              verified: boolean;
              remainingRecoveryCodes?: number;
              encryptionConfigured?: boolean;
            }>('/api/admin/super-mfa/status');
            setStatus({
              enabled: retry.enabled,
              verified: Boolean(retry.verified),
              remainingRecoveryCodes: retry.remainingRecoveryCodes ?? 0,
              encryptionConfigured: retry.encryptionConfigured,
            });
            setError(null);
            setNeedsReauth(false);
            return;
          } catch {
            // fall through to clean re-authentication prompt
          }
        }
        setNeedsReauth(true);
        setError('Your server session expired or could not be verified. Please sign in again.');
        return;
      }
      setNeedsReauth(false);
      setError(err instanceof ApiError ? err.message : 'Unable to check two-factor setup.');
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  if (error) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] px-4 py-12">
        <Card className="mx-auto max-w-md space-y-4 p-6">
          <ErrorBanner message={error} onDismiss={needsReauth ? undefined : () => setError(null)} />
          <div className="flex flex-wrap gap-2">
            {needsReauth ? (
              <button
                type="button"
                onClick={() => void signOut()}
                className="rounded-lg bg-[#111318] px-4 py-2 text-xs font-semibold text-white hover:bg-[#242A35]"
              >
                Sign in again
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void loadStatus()}
                className="rounded-lg bg-[#111318] px-4 py-2 text-xs font-semibold text-white hover:bg-[#242A35]"
              >
                Retry
              </button>
            )}
          </div>
        </Card>
      </div>
    );
  }
  if (status === null) return <div className="mx-auto max-w-xl p-6"><LoadingSkeleton rows={2} /></div>;
  if (!status.enabled) {
    return (
      <SuperAdminMfaSetup
        encryptionConfigured={status.encryptionConfigured}
        onComplete={() => void loadStatus()}
      />
    );
  }
  if (!status.verified) {
    return (
      <SuperAdminMfaChallenge
        onVerified={() => void loadStatus()}
      />
    );
  }
  if (children) return <>{children}</>;
  return (
    <SuperAdminDashboardPage
      remainingRecoveryCodes={status.remainingRecoveryCodes}
      onMfaStatusChanged={() => void loadStatus()}
      onRequireChallenge={() => setStatus((prev) => ({ enabled: true, verified: false, remainingRecoveryCodes: prev?.remainingRecoveryCodes, encryptionConfigured: prev?.encryptionConfigured }))}
    />
  );
}

function SuperAdminMfaChallenge({ onVerified }: { onVerified: () => void }) {
  const { user, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch<{ verified: boolean }>('/api/admin/super-mfa/challenge', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim(), clientTimeMs: Date.now() }),
      });
      setCode('');
      onVerified();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to verify authenticator code.');
    } finally {
      setBusy(false);
    }
  };

  const resetSql = user?.id
    ? `DELETE FROM public.super_admin_mfa_recovery_codes WHERE user_id = '${user.id}';\nDELETE FROM public.super_admin_mfa WHERE user_id = '${user.id}';`
    : `-- Replace <YOUR_USER_ID> with your Supabase Auth UUID\nDELETE FROM public.super_admin_mfa_recovery_codes WHERE user_id = '<YOUR_USER_ID>';\nDELETE FROM public.super_admin_mfa WHERE user_id = '<YOUR_USER_ID>';`;

  return (
    <div className="min-h-screen bg-[#F5F7FA] px-4 py-12">
      <Card className="mx-auto max-w-md space-y-4 p-6 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#F27A21]">Super Admin 2FA</p>
        <h1 className="text-2xl font-bold text-[#111318]">Verify your authenticator code</h1>
        <p className="text-sm text-[#697386]">
          Two-factor authentication is already enabled for <strong>{user?.email}</strong>. Enter the 6-digit code from your <strong>DEVBUILD</strong> authenticator entry or a 16-character one-time recovery code.
        </p>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="super-admin-challenge-code" className="mb-1.5 block text-xs font-semibold text-[#111318]">
              Authenticator or recovery code
            </label>
            <input
              id="super-admin-challenge-code"
              autoComplete="one-time-code"
              placeholder="6-digit code or 16-char recovery code"
              maxLength={20}
              required
              autoFocus
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/[^a-fA-F0-9]/g, '').slice(0, 16))}
              className="w-full rounded-lg border border-[#E5E7EB] px-3.5 py-2.5 font-mono text-sm tracking-widest"
            />
          </div>
          <button
            type="submit"
            disabled={busy || (code.length !== 6 && code.length !== 16)}
            className="w-full rounded-lg bg-[#111318] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#242A35] disabled:opacity-50"
          >
            {busy ? 'Verifying…' : 'Verify and open dashboard'}
          </button>
        </form>
        <div className="border-t border-[#E5E7EB] pt-3 space-y-2">
          <button
            type="button"
            onClick={() => setShowHelp((prev) => !prev)}
            className="w-full text-center text-xs font-semibold text-[#1877F2] hover:underline"
          >
            {showHelp ? 'Hide QR code re-enrollment instructions' : 'No QR code shown? Lost access to your authenticator app?'}
          </button>
          {showHelp && (
            <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs text-[#4B5563] space-y-2">
              <p>
                A QR code is only shown during first-time setup or after resetting 2FA. If you do not have your authenticator entry or a 16-character recovery code, run this in your <strong>Supabase Dashboard → SQL Editor</strong> and then refresh this page to scan a fresh QR code:
              </p>
              <pre className="overflow-x-auto rounded border border-[#E5E7EB] bg-white p-2 font-mono text-[11px] text-[#111318] whitespace-pre-wrap break-all">
                {resetSql}
              </pre>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="w-full text-center text-xs font-semibold text-[#697386] hover:text-[#111318]"
        >
          Sign out
        </button>
      </Card>
    </div>
  );
}

function formatTotpSecret(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

function SuperAdminMfaQrCanvas({ otpauthUrl, fallbackDataUrl }: { otpauthUrl: string; fallbackDataUrl?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !otpauthUrl) return;
    setCanvasReady(false);
    void QRCode.toCanvas(canvas, otpauthUrl, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#111318', light: '#FFFFFF' },
    })
      .then(() => setCanvasReady(true))
      .catch(() => setCanvasReady(false));
  }, [otpauthUrl]);

  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-white p-2 inline-flex items-center justify-center min-h-[236px] min-w-[236px]">
      <canvas ref={canvasRef} width={220} height={220} className={canvasReady ? 'block' : 'hidden'} aria-label="Super Admin authenticator QR code" />
      {!canvasReady && fallbackDataUrl ? (
        <img src={fallbackDataUrl} alt="Super Admin authenticator QR code" width={220} height={220} className="h-[220px] w-[220px]" />
      ) : null}
    </div>
  );
}

function SuperAdminMfaSetup({
  onComplete,
  encryptionConfigured,
}: {
  onComplete: () => void;
  encryptionConfigured?: boolean;
}) {
  const [setup, setSetup] = useState<{
    secret: string;
    otpauthUrl: string;
    qrCodeDataUrl?: string;
    serverTimeMs?: number;
  } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [clockDiffSeconds, setClockDiffSeconds] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [complete, setComplete] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const startedRef = useRef(false);

  const fetchSetup = useCallback(async (regenerate = false) => {
    setError(null);
    setCopied(false);
    if (regenerate) {
      setRegenerating(true);
      setCode('');
    }
    try {
      const payload = await apiFetch<{
        secret: string;
        otpauthUrl: string;
        qrCodeDataUrl?: string;
        serverTimeMs?: number;
      }>(
        '/api/admin/super-mfa/setup',
        { method: 'POST', body: JSON.stringify({ regenerate }) },
      );
      setSetup(payload);
      if (typeof payload.serverTimeMs === 'number') {
        setClockDiffSeconds(Math.round((Date.now() - payload.serverTimeMs) / 1000));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start two-factor setup.');
    } finally {
      setRegenerating(false);
    }
  }, []);

  useEffect(() => {
    // Guard against React StrictMode double-mounting
    if (startedRef.current) return;
    startedRef.current = true;
    void fetchSetup(false);
  }, [fetchSetup]);

  const copySecret = async () => {
    if (!setup?.secret) return;
    try {
      await navigator.clipboard.writeText(setup.secret);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Unable to copy automatically. Select and copy the manual setup key below.');
    }
  };

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanCode = code.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setError('Enter the current 6-digit code from your authenticator app.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await apiFetch<{ recoveryCodes: string[] }>('/api/admin/super-mfa/verify', {
        method: 'POST',
        body: JSON.stringify({ code: cleanCode, clientTimeMs: Date.now() }),
      });
      setRecoveryCodes(result.recoveryCodes);
      setComplete(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to verify the authenticator code.');
    } finally {
      setBusy(false);
    }
  };

  if (complete) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] px-4 py-12">
        <Card className="mx-auto max-w-lg space-y-4 p-6 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#F27A21]">Setup complete</p>
          <h1 className="text-2xl font-bold text-[#111318]">Save your recovery codes</h1>
          <p className="text-sm text-[#697386]">Each code works once if you lose your authenticator. They will not be shown again.</p>
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
            {(recoveryCodes || []).map((recoveryCode) => <code key={recoveryCode} className="font-mono text-sm text-[#111318]">{recoveryCode}</code>)}
          </div>
          <button type="button" onClick={onComplete} className="w-full rounded-lg bg-[#111318] px-4 py-2.5 text-sm font-semibold text-white">I saved my codes · Open dashboard</button>
        </Card>
      </div>
    );
  }

  const clockOutOfSync = clockDiffSeconds !== null && Math.abs(clockDiffSeconds) > 60;

  return (
    <div className="min-h-screen bg-[#F5F7FA] px-4 py-12">
      <Card className="mx-auto max-w-lg space-y-4 p-6 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#F27A21]">Super Admin Security</p>
        <h1 className="text-2xl font-bold text-[#111318]">Set up two-factor authentication</h1>
        <p className="text-sm text-[#697386]">
          Scan this QR code with Google Authenticator, Authy, 1Password, or Microsoft Authenticator, then enter the fresh 6-digit code.
        </p>
        <div className="rounded-lg border border-[#E5E7EB] bg-[#F5F7FA] p-3 text-xs text-[#4B5563]">
          <strong>Important:</strong> If you added a <strong>DEVBUILD</strong> entry during an earlier attempt, delete the old entry in your authenticator app first so you do not read an outdated code.
        </div>
        {clockOutOfSync && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Clock mismatch detected:</strong> Your browser clock differs from the server by{' '}
            {Math.abs(clockDiffSeconds) >= 3600
              ? `${Math.round(Math.abs(clockDiffSeconds) / 3600)} hour(s)`
              : `${Math.round(Math.abs(clockDiffSeconds) / 60)} minute(s)`}
            . Turn on automatic Date &amp; Time on your computer and phone so authenticator codes match.
          </div>
        )}
        {encryptionConfigured === false && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Server configuration required:</strong> Add <code className="font-mono">TOKEN_ENCRYPTION_KEY</code> to your server environment (<code>.env</code> or host secrets) and restart the server before enrolling 2FA.
          </div>
        )}
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {setup ? (
          <>
            <div className="flex flex-col items-center gap-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4">
              <SuperAdminMfaQrCanvas otpauthUrl={setup.otpauthUrl} fallbackDataUrl={setup.qrCodeDataUrl} />
              <div className="flex flex-wrap items-center justify-center gap-2">
                <a href={setup.otpauthUrl} className="inline-flex rounded-lg bg-[#111318] px-3.5 py-2 text-xs font-semibold text-white">Open authenticator app</a>
                <button
                  type="button"
                  disabled={regenerating}
                  onClick={() => void fetchSetup(true)}
                  className="inline-flex rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-xs font-semibold text-[#111318] hover:bg-[#F3F4F6] disabled:opacity-50"
                >
                  {regenerating ? 'Generating…' : 'Generate new key'}
                </button>
              </div>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#697386]">Manual setup key (active key ends in {setup.secret.slice(-4)})</p>
                <button
                  type="button"
                  onClick={() => void copySecret()}
                  className="text-xs font-semibold text-[#1877F2] hover:underline"
                >
                  {copied ? 'Copied' : 'Copy key'}
                </button>
              </div>
              <code className="mt-1.5 block break-all font-mono text-sm font-semibold tracking-wider text-[#111318]">
                {formatTotpSecret(setup.secret)}
              </code>
            </div>
            <form onSubmit={verify} className="space-y-3">
              <label htmlFor="super-admin-totp" className="block text-xs font-semibold text-[#111318]">Authenticator code</label>
              <input
                id="super-admin-totp"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={12}
                required
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full rounded-lg border border-[#E5E7EB] px-3.5 py-2.5 font-mono text-sm tracking-widest"
              />
              <button type="submit" disabled={busy || code.length !== 6} className="w-full rounded-lg bg-[#111318] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                {busy ? 'Verifying…' : 'Verify and enable'}
              </button>
            </form>
            {typeof setup.serverTimeMs === 'number' && !clockOutOfSync && (
              <p className="text-center text-[11px] text-[#697386]">
                Server UTC clock: {new Date(setup.serverTimeMs).toISOString().replace('T', ' ').slice(0, 19)} UTC · Device clock synced
              </p>
            )}
          </>
        ) : error ? (
          <button
            type="button"
            onClick={() => void fetchSetup(false)}
            className="w-full rounded-lg bg-[#111318] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#242A35]"
          >
            Retry two-factor setup
          </button>
        ) : <LoadingSkeleton rows={2} />}
      </Card>
    </div>
  );
}

function SuperAdminLoginPage() {
  const { user, refreshUser, signOut } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    if (!supabase) {
      setError('Supabase Auth is not configured on this environment.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      sessionStorage.setItem('devbuild_auth_next', '/admin/super');
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });
      if (oauthErr) setError(oauthErr.message);
    } catch {
      setError('Unable to start Google sign-in right now.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase) {
      setError('Supabase Auth is not configured on this environment.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authErr || !authData.session?.access_token) {
        setError(authErr?.message || 'Unable to establish an authentication session.');
        return;
      }
      await apiFetch('/api/auth/session', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authData.session.access_token}`,
        },
        body: '{}',
      });
      setPassword('');
      const hydrated = await refreshUser();
      if (!hydrated || hydrated.role !== 'super_admin') {
        setError('This account is signed in, but it does not hold Super Admin privileges in Supabase.');
        return;
      }
      navigate('/admin/super', { replace: true });
    } catch {
      setError('Super-admin sign-in failed. Verify your Supabase Auth credentials and try again.');
    } finally {
      setBusy(false);
    }
  };

  const [resetSent, setResetSent] = useState<string | null>(null);

  const handlePasswordReset = async () => {
    if (!supabase) {
      setError('Supabase Auth is not configured on this environment.');
      return;
    }
    const targetEmail = email.trim();
    if (!targetEmail) {
      setError('Enter your Super Admin email address above first, then click Forgot / Set password.');
      return;
    }
    setBusy(true);
    setError(null);
    setResetSent(null);
    try {
      sessionStorage.setItem('devbuild_auth_next', '/admin/super');
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: `${window.location.origin}/auth/reset-password`,
      });
      if (resetErr) {
        setError(resetErr.message);
        return;
      }
      setResetSent(`Password setup/reset email sent to ${targetEmail}. Check your inbox and spam folder.`);
    } catch {
      setError('Unable to send password reset email right now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] px-4 py-12">
      <div className="mx-auto max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#F27A21]">DEVBUILD</p>
        <h1 className="mt-2 text-2xl font-bold text-[#111318]">Super Admin Sign In</h1>
        <p className="mt-2 text-sm text-[#697386]">
          Sign in with your Supabase Auth Super Admin account. Two-factor authentication (TOTP) is required to access the command center.
        </p>

        {user && user.role !== 'super_admin' && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 space-y-2">
            <p>
              Currently signed in as <strong>{user.email}</strong> (role: <strong>{user.role}</strong>). Only a verified <code className="font-mono text-xs">super_admin</code> can access this console.
            </p>
            <button
              type="button"
              onClick={() => void signOut()}
              className="text-xs font-semibold underline hover:text-amber-950"
            >
              Sign out and switch account
            </button>
          </div>
        )}

        <div className="mt-4 space-y-2">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          <SuccessBanner message={resetSent} onDismiss={() => setResetSent(null)} />
        </div>

        <button
          type="button"
          onClick={() => void handleGoogleSignIn()}
          disabled={busy}
          className="mt-5 w-full rounded-lg border border-[#D1D5DB] bg-white px-4 py-2.5 text-sm font-semibold text-[#111318] hover:bg-[#F9FAFB] disabled:opacity-50"
        >
          Continue with Google
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-[#697386]">
          <span className="h-px flex-1 bg-[#E5E7EB]" />
          <span>or sign in with email</span>
          <span className="h-px flex-1 bg-[#E5E7EB]" />
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="super-admin-email" className="mb-1.5 block text-xs font-semibold text-[#111318]">Super Admin Email</label>
            <input
              id="super-admin-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="super-admin-password" className="block text-xs font-semibold text-[#111318]">Password</label>
              <button
                type="button"
                onClick={() => void handlePasswordReset()}
                disabled={busy}
                className="text-xs font-semibold text-[#1652C8] hover:underline disabled:opacity-50"
              >
                Forgot / Set password?
              </button>
            </div>
            <div className="relative">
              <input
                id="super-admin-password"
                type={showPassword ? 'text' : 'password'}
                required
                maxLength={128}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] py-2.5 pl-3.5 pr-11 text-sm"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-[#697386] hover:text-[#111318]"
              >
                {showPassword ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-[#111318] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#242A35] disabled:opacity-50">
            {busy ? 'Signing in…' : 'Sign in to Super Admin'}
          </button>
        </form>
      </div>
    </div>
  );
}

/** Super-admin command center built on the existing platform controls and review APIs. */
export function SuperAdminDashboardPage({
  onRequireChallenge,
  onMfaStatusChanged,
  remainingRecoveryCodes,
}: {
  onRequireChallenge?: () => void;
  onMfaStatusChanged?: () => void;
  remainingRecoveryCodes?: number;
} = {}) {
  const [data, setData] = useState<SuperAdminDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<SuperAdminDashboardResponse>('/api/admin/super-dashboard'));
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MFA_VERIFICATION_REQUIRED' && onRequireChallenge) {
        onRequireChallenge();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Unable to load super-admin dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [onRequireChallenge]);

  const lockTwoFactor = async () => {
    try {
      await apiFetch('/api/admin/super-mfa/lock', { method: 'POST', body: '{}' });
      onRequireChallenge?.();
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    void load();
    const refreshTimer = window.setInterval(() => void load(), 15_000);
    return () => window.clearInterval(refreshTimer);
  }, [load]);

  const decideShowcase = async (entry: SuperAdminShowcaseEntry, status: 'approved' | 'rejected') => {
    setBusyId(entry.id);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/admin/showcase/${entry.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          reviewNote: status === 'rejected' ? 'Please address the review feedback and resubmit.' : '',
        }),
      });
      setSuccess(`“${entry.title}” ${status === 'approved' ? 'approved for' : 'declined from'} the public Showcase.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update this Showcase submission.');
    } finally {
      setBusyId(null);
    }
  };

  const controls = [
    ['Users & roles', '/admin/users'],
    ['Projects', '/admin/projects'],
    ['Reports & moderation', '/admin/reports'],
    ['Institutions', '/admin/institutions'],
    ['Skills directory', '/admin/skills'],
    ['Platform settings', '/admin/settings'],
    ['Analytics', '/admin/analytics'],
    ['Audit logs', '/admin/audit-logs'],
    ['Assistant knowledge', '/admin/knowledge'],
  ];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#F27A21]">Super Admin</p>
            <h1 className="mt-1 text-2xl font-bold text-[#111318]">Platform Command Center</h1>
            <p className="text-sm text-[#697386]">Review platform health, govern Showcase publishing, and open any management area.</p>
          </div>
          {onRequireChallenge && (
            <button
              type="button"
              onClick={() => void lockTwoFactor()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-3.5 py-2 text-xs font-semibold text-[#111318] hover:bg-[#F9FAFB]"
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              Lock 2FA session
            </button>
          )}
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        {loading || !data ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-3">
              {[
                ['Registered users', data.kpis.totalUsers],
                ['Active members', data.kpis.activeMembers],
                ['Projects', data.kpis.totalProjects],
                ['Pending reports', data.kpis.pendingReports],
                ['Awaiting Showcase review', data.kpis.pendingShowcase],
                ['Published Showcase', data.kpis.publishedShowcase],
                ['Community discussions', data.kpis.communityDiscussions],
                ['Chat conversations', data.kpis.totalConversations],
                ['Direct chats', data.kpis.directConversations],
                ['Group chats', data.kpis.groupConversations],
                ['Project chats', data.kpis.projectConversations],
                ['Chat messages', data.kpis.totalMessages],
                ['Suspended accounts', data.kpis.suspendedUsers ?? 0],
                ['GitHub connected', data.kpis.githubConnectedUsers ?? 0],
              ].map(([label, value]) => (
                <Card key={String(label)} className="p-4">
                  <div className="text-xs font-medium text-[#697386]">{label}</div>
                  <div className="mt-2 text-2xl font-bold tabular-nums text-[#111318]">{value}</div>
                </Card>
              ))}
            </div>

            <Card className="p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#111318]">Showcase review queue</h2>
                  <p className="text-xs text-[#697386]">Approvals publish submissions on the public Showcase.</p>
                </div>
                <Link to="/admin/showcase" className="text-xs font-semibold text-[#1877F2] hover:underline">
                  Open full queue
                </Link>
              </div>
              {data.pendingShowcase.length === 0 ? (
                <p className="py-5 text-center text-sm text-[#697386]">No Showcase submissions need review.</p>
              ) : (
                <div className="space-y-3">
                  {data.pendingShowcase.map((entry) => (
                    <div key={entry.id} className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="text-xs text-[#697386]">{entry.category} · submitted by {entry.submitter_name}</div>
                        <h3 className="mt-1 font-semibold text-[#111318]">{entry.title}</h3>
                        <p className="mt-1 line-clamp-2 text-sm text-[#697386]">{entry.description}</p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <button type="button" disabled={busyId === entry.id} onClick={() => void decideShowcase(entry, 'approved')} className="rounded-lg bg-[#15803D] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                          {busyId === entry.id ? 'Saving…' : 'Approve'}
                        </button>
                        <button type="button" disabled={busyId === entry.id} onClick={() => void decideShowcase(entry, 'rejected')} className="rounded-lg bg-[#F27A21] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              <Card className="p-5 sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#111318]">Community discussions</h2>
                    <p className="text-xs text-[#697386]">Recent visible topics and comment counts.</p>
                  </div>
                  <Link to="/admin/discussions" className="shrink-0 text-xs font-semibold text-[#1877F2] hover:underline">Moderate discussions</Link>
                </div>
                {data.recentDiscussions.length === 0 ? (
                  <p className="py-5 text-center text-sm text-[#697386]">No discussions yet.</p>
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {data.recentDiscussions.map((discussion) => (
                      <div key={discussion.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#111318]">{discussion.title}</p>
                            <p className="mt-1 text-xs text-[#697386]">{discussion.category} · {discussion.author_name}</p>
                          </div>
                          <span className="shrink-0 text-xs text-[#697386]">{discussion.comment_count} comments</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-5 sm:p-6">
                <div className="mb-4">
                  <h2 className="text-base font-bold text-[#111318]">Chat activity</h2>
                  <p className="text-xs text-[#697386]">Direct, group, and project activity. Read private message text only when a member has reported it in the safety queue.</p>
                </div>
                {data.recentConversations.length === 0 ? (
                  <p className="py-5 text-center text-sm text-[#697386]">No chat activity yet.</p>
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {data.recentConversations.map((conversation) => (
                      <div key={conversation.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#111318]">{conversation.label}</p>
                          <p className="mt-1 text-xs text-[#697386]">{conversation.type} · {conversation.member_count} members</p>
                        </div>
                        <span className="shrink-0 text-xs text-[#697386]">{conversation.message_count} messages</span>
                      </div>
                    ))}
                  </div>
                )}
                <Link to="/admin/reports" className="mt-4 inline-flex text-xs font-semibold text-[#1877F2] hover:underline">Review reported chat messages and safety reports</Link>
              </Card>
            </div>

            <section>
              <h2 className="mb-3 text-base font-bold text-[#111318]">Platform controls</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {controls.map(([label, href]) => (
                  <Link key={href} to={href} className="rounded-xl border border-[#E5E7EB] bg-white p-4 text-sm font-semibold text-[#111318] transition-colors hover:border-[#1877F2]/50 hover:text-[#1877F2]">
                    {label} <span aria-hidden="true">→</span>
                  </Link>
                ))}
              </div>
            </section>

            <SuperAdminAccountCard />
            <SuperAdminMfaManagementCard
              initialRemainingCodes={remainingRecoveryCodes}
              onResetComplete={onMfaStatusChanged}
              onLock={onRequireChallenge ? () => void lockTwoFactor() : undefined}
            />
          </>
        )}
      </div>
    </AdminLayout>
  );
}

function SuperAdminMfaManagementCard({
  initialRemainingCodes,
  onResetComplete,
  onLock,
}: {
  initialRemainingCodes?: number;
  onResetComplete?: () => void;
  onLock?: () => void;
}) {
  const [remainingCodes, setRemainingCodes] = useState<number | null>(
    typeof initialRemainingCodes === 'number' ? initialRemainingCodes : null,
  );
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (typeof initialRemainingCodes === 'number') {
      setRemainingCodes(initialRemainingCodes);
    } else {
      void apiFetch<{ remainingRecoveryCodes?: number }>('/api/admin/super-mfa/status')
        .then((res) => setRemainingCodes(res.remainingRecoveryCodes ?? 0))
        .catch(() => undefined);
    }
  }, [initialRemainingCodes]);

  const handleRegenerate = async () => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<{ recoveryCodes: string[] }>('/api/admin/super-mfa/recovery-codes/regenerate', {
        method: 'POST',
        body: '{}',
      });
      setNewCodes(res.recoveryCodes);
      setRemainingCodes(res.recoveryCodes.length);
      setSuccess('Generated 10 new single-use recovery codes. Save them somewhere safe now — they will not be shown again.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to regenerate recovery codes.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/admin/super-mfa/reset', { method: 'POST', body: '{}' });
      setConfirmReset(false);
      onResetComplete?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset two-factor authentication.');
      setConfirmReset(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#111318]">Two-Factor Authentication (2FA) Controls</h2>
          <p className="mt-1 text-xs text-[#697386]">
            Manage single-use recovery codes or reset your authenticator app to re-enroll a new device.
          </p>
        </div>
        <span className="rounded-full bg-[#F5F7FA] border border-[#E5E7EB] px-3 py-1 text-xs font-semibold text-[#111318]">
          {remainingCodes === null ? 'Checking codes…' : `${remainingCodes} unused recovery codes`}
        </span>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

      {newCodes && (
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#111318]">New recovery codes (shown once)</span>
            <button
              type="button"
              onClick={() => setNewCodes(null)}
              className="text-xs font-semibold text-[#697386] hover:text-[#111318]"
            >
              Hide
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {newCodes.map((c) => (
              <code key={c} className="rounded border border-[#E5E7EB] bg-white px-2 py-1 text-center font-mono text-xs text-[#111318]">
                {c}
              </code>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleRegenerate()}
          className="rounded-lg bg-[#111318] px-4 py-2 text-xs font-semibold text-white hover:bg-[#242A35] disabled:opacity-50"
        >
          Regenerate recovery codes
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirmReset(true)}
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
        >
          Reset &amp; re-enroll 2FA
        </button>
        {onLock && (
          <button
            type="button"
            disabled={busy}
            onClick={onLock}
            className="rounded-lg border border-[#D1D5DB] bg-white px-4 py-2 text-xs font-semibold text-[#111318] hover:bg-[#F9FAFB] disabled:opacity-50"
          >
            Lock 2FA session
          </button>
        )}
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Reset and re-enroll 2FA?"
        description="This removes your current authenticator secret and invalidates all existing recovery codes. You will be prompted immediately to scan a new QR code."
        confirmLabel="Reset 2FA"
        danger
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => void handleReset()}
      />
    </Card>
  );
}

function SuperAdminAccountCard() {
  const { user, setUser } = useAuth();
  const [newEmail, setNewEmail] = useState(user?.email || '');
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailSuccess, setEmailSuccess] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (user?.email) setNewEmail(user.email);
  }, [user?.email]);

  const handleEmailSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setEmailError(null);
    setEmailSuccess(null);

    const trimmed = newEmail.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailError('Enter a valid email address.');
      return;
    }
    if (trimmed === (user?.email || '').trim().toLowerCase()) {
      setEmailError('Enter a different email address than your current one.');
      return;
    }

    setEmailSaving(true);
    try {
      const res = await apiFetch<{ user: typeof user }>('/api/admin/super-account/email', {
        method: 'POST',
        body: JSON.stringify({ email: trimmed }),
      });
      if (res.user) {
        setUser(res.user);
      }
      setEmailSuccess(
        `Your Super Admin login email has been updated to ${trimmed} in Supabase Auth. Your Super Admin role and 2FA remain linked to your account.`,
      );
    } catch (err) {
      setEmailError(
        err instanceof ApiError
          ? err.message
          : 'Could not update your email. Please try again.',
      );
    } finally {
      setEmailSaving(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The two passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      await apiFetch<{ ok: boolean }>('/api/admin/super-account/password', {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Your Super Admin password has been updated in Supabase Auth.');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not update your password. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1877F2]/10 text-[#1877F2]">
          <Shield className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1 space-y-6">
          <div>
            <h2 className="text-base font-bold text-[#111318]">Super Admin Account (Email &amp; Password)</h2>
            <p className="mt-1 text-xs text-[#697386]">
              Manage your login email and password directly in Supabase Auth. Credentials are never stored in application tables.
            </p>
          </div>

          <form onSubmit={handleEmailSubmit} className="max-w-xl space-y-3 border-b border-[#E5E7EB] pb-6">
            <div className="text-xs font-semibold uppercase tracking-wide text-[#697386]">Login Email</div>
            {emailError && <ErrorBanner message={emailError} onDismiss={() => setEmailError(null)} />}
            {emailSuccess && <SuccessBanner message={emailSuccess} />}
            <div className="flex flex-col sm:flex-row gap-2.5 sm:items-end">
              <label className="block flex-1 space-y-1">
                <span className="text-xs font-semibold text-[#111318]">Super Admin Email</span>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  autoComplete="email"
                  required
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111318] focus:border-[#1877F2] focus:outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={emailSaving}
                className="rounded-lg border border-[#1877F2] bg-white px-4 py-2 text-xs font-semibold text-[#1877F2] transition-colors hover:bg-[#1877F2]/5 disabled:opacity-50 whitespace-nowrap"
              >
                {emailSaving ? 'Updating email…' : 'Update email'}
              </button>
            </div>
            <p className="text-[11px] text-[#697386]">
              Current login: <span className="font-medium text-[#111318]">{user?.email || '—'}</span>. Updates your Supabase Auth login email immediately while keeping your Super Admin role and 2FA intact.
            </p>
          </form>

          <form onSubmit={handleSubmit} className="max-w-xl space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-[#697386]">Account Password</div>
            {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
            {success && <SuccessBanner message={success} />}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#111318]">New password</span>
                <div className="relative">
                  <input
                    type={showNew ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    placeholder="At least 8 characters"
                    className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 pr-10 text-sm text-[#111318] focus:border-[#1877F2] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? 'Hide new password' : 'Show new password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#697386] hover:text-[#111318]"
                  >
                    {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#111318]">Confirm password</span>
                <div className="relative">
                  <input
                    type={showConfirm ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    placeholder="Repeat new password"
                    className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 pr-10 text-sm text-[#111318] focus:border-[#1877F2] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#697386] hover:text-[#111318]"
                  >
                    {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#1877F2] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1565D8] disabled:opacity-50"
            >
              {saving ? 'Updating password…' : 'Update password'}
            </button>
          </form>
        </div>
      </div>
    </Card>
  );
}

// ==================== B. USER MANAGEMENT ====================

interface AdminUserRow {
  id: string;
  email: string;
  auth_provider: string;
  account_state: string;
  onboarding_step: number;
  role: string;
  username: string | null;
  full_name: string | null;
  display_name: string | null;
  is_independent: number | null;
  institution_verified: number | null;
  institution_name: string | null;
  specialisation: string | null;
  report_count: number;
  created_at: string;
}

export function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [q, setQ] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (stateFilter) qs.set('state', stateFilter);
      if (roleFilter) qs.set('role', roleFilter);
      const data = await apiFetch<{ users: AdminUserRow[] }>(`/api/admin/users?${qs.toString()}`);
      setUsers(data.users);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [q, roleFilter, stateFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadUsers(), 200);
    return () => window.clearTimeout(t);
  }, [loadUsers]);

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">User Management</h1>
          <p className="text-sm text-[#697386]">
            Inspect accounts, onboarding progress, institution verification, and account statuses.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        <Card className="p-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2 relative">
              <Search className="w-4 h-4 text-[#697386] absolute left-3 top-2.5" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by email, name, or username..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <select
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="">All Account States</option>
              <option value="registered">Registered</option>
              <option value="onboarding_incomplete">Onboarding Incomplete</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="deactivated">Deactivated</option>
            </select>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="">All Roles</option>
              <option value="member">Member</option>
              <option value="moderator">Moderator</option>
              <option value="admin">Administrator</option>
              <option value="super_admin">Super Administrator</option>
            </select>
          </div>
        </Card>

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Account State</th>
                  <th className="px-4 py-3">Institution</th>
                  <th className="px-4 py-3">Reports</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F5F7FA]/60">
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#111318]">
                        {u.display_name || u.full_name || 'Unfinished Profile'}
                      </div>
                      <div className="text-xs text-[#697386]">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel tone={u.role === 'super_admin' ? 'orange' : u.role === 'member' ? 'neutral' : 'blue'}>
                        {u.role.replace('_', ' ').toUpperCase()}
                      </StatusLabel>
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel
                        tone={
                          u.account_state === 'active'
                            ? 'green'
                            : u.account_state === 'suspended' || u.account_state === 'deactivated'
                              ? 'red'
                              : 'orange'
                        }
                      >
                        {u.account_state}
                      </StatusLabel>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#697386]">
                      {u.is_independent
                        ? 'Independent'
                        : u.institution_name
                          ? `${u.institution_name}${u.institution_verified ? ' (Verified)' : ''}`
                          : '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-xs">
                      {u.report_count > 0 ? (
                        <span className="text-[#DC2626] font-semibold">{u.report_count}</span>
                      ) : (
                        '0'
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#697386] whitespace-nowrap">
                      {formatRelativeDate(u.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/admin/users/${u.id}`}
                        className="text-xs font-semibold text-[#1877F2] hover:underline"
                      >
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}

export function AdminUserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user: currentStaff } = useAuth();
  const [detail, setDetail] = useState<{
    user: Record<string, unknown>;
    activity: {
      projectsOwned: Array<{ id: string; title: string; slug: string; recruitment_status: string }>;
      discussionsCount: number;
      reportsAgainst: Array<{ id: string; reason: string; status: string; created_at: string }>;
    };
  } | null>(null);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const d = await apiFetch<typeof detail>(`/api/admin/users/${id}`);
      setDetail(d);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load user.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const updateState = async (accountState: 'active' | 'suspended' | 'deactivated') => {
    if (!id) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${id}/state`, {
        method: 'PATCH',
        body: JSON.stringify({ accountState, reason }),
      });
      setSuccess(`Account state updated to ${accountState}.`);
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update account state.');
    }
  };

  const toggleVerify = async (verified: boolean) => {
    if (!id) return;
    try {
      await apiFetch(`/api/admin/users/${id}/verify-institution`, {
        method: 'POST',
        body: JSON.stringify({ verified }),
      });
      setSuccess(verified ? 'Institution verified.' : 'Institution verification removed.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update verification.');
    }
  };

  const updateRole = async (role: string) => {
    if (!id) return;
    try {
      await apiFetch(`/api/admin/roles/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setSuccess(`Role updated to ${role}.`);
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to change role.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6 max-w-4xl">
        <Link to="/admin/users" className="text-sm font-medium text-[#1877F2] hover:underline">
          ← Back to Users
        </Link>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        {loading || !detail ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <>
            <Card className="p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-[#111318]">
                    {String(detail.user.display_name || detail.user.full_name || detail.user.email)}
                  </h1>
                  <p className="text-sm text-[#697386]">
                    {String(detail.user.email)} · @{String(detail.user.username || 'unassigned')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusLabel tone="blue">{String(detail.user.role).toUpperCase()}</StatusLabel>
                  <StatusLabel
                    tone={detail.user.account_state === 'active' ? 'green' : 'orange'}
                  >
                    {String(detail.user.account_state)}
                  </StatusLabel>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#E5E7EB] text-sm">
                <div>
                  <div className="text-xs text-[#697386]">Institution</div>
                  <div className="font-medium text-[#111318]">
                    {detail.user.is_independent
                      ? 'Independent Developer'
                      : String(detail.user.institution_name || 'Not specified')}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#697386]">Onboarding Step</div>
                  <div className="font-medium text-[#111318] tabular-nums">
                    {String(detail.user.onboarding_step)} / 5
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#697386]">Created</div>
                  <div className="font-medium text-[#111318]">
                    {formatRelativeDate(String(detail.user.created_at))}
                  </div>
                </div>
              </div>

              {['admin', 'super_admin'].includes(currentStaff?.role || '') && (
                <div className="pt-4 border-t border-[#E5E7EB] space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#111318] mb-1">
                        Account Action Reason (recorded in audit log)
                      </label>
                      <input
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Optional audit note..."
                        className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#111318] mb-1">Assign Platform Role</label>
                      <select
                        value={String(detail.user.role)}
                        onChange={(e) => updateRole(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                      >
                        <option value="member">Member</option>
                        <option value="moderator">Moderator</option>
                        {currentStaff?.role === 'super_admin' && (
                          <>
                            <option value="admin">Administrator</option>
                            <option value="super_admin">Super Administrator</option>
                          </>
                        )}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => updateState('active')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
                    >
                      Activate / Reactivate
                    </button>
                    <button
                      type="button"
                      onClick={() => updateState('suspended')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#F27A21] rounded-lg"
                    >
                      Suspend Account
                    </button>
                    <button
                      type="button"
                      onClick={() => updateState('deactivated')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#DC2626] rounded-lg"
                    >
                      Deactivate Account
                    </button>
                    {!detail.user.is_independent && (
                      <button
                        type="button"
                        onClick={() => toggleVerify(!detail.user.institution_verified)}
                        className="px-3.5 py-2 text-xs font-semibold text-[#1877F2] border border-[#1877F2] rounded-lg"
                      >
                        {detail.user.institution_verified ? 'Revoke Verification' : 'Verify Institution'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#111318]">
                  Projects Owned ({detail.activity.projectsOwned.length})
                </h2>
                {detail.activity.projectsOwned.length === 0 ? (
                  <p className="text-xs text-[#697386]">No projects owned.</p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {detail.activity.projectsOwned.map((p) => (
                      <li key={p.id} className="flex items-center justify-between">
                        <span className="font-medium">{p.title}</span>
                        <StatusLabel tone="neutral">{p.recruitment_status}</StatusLabel>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#111318]">
                  Reports Against Account ({detail.activity.reportsAgainst.length})
                </h2>
                {detail.activity.reportsAgainst.length === 0 ? (
                  <p className="text-xs text-[#697386]">No reports recorded against this user.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {detail.activity.reportsAgainst.map((r) => (
                      <li key={r.id} className="p-2 bg-[#F5F7FA] rounded">
                        <div className="font-medium text-[#111318]">{r.reason}</div>
                        <div className="text-[#697386]">
                          {r.status} · {formatRelativeDate(r.created_at)}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}

// ==================== C. PROJECT MANAGEMENT ====================

interface AdminProjectRow {
  id: string;
  slug: string;
  title: string;
  category: string;
  difficulty: string;
  recruitment_status: string;
  visibility?: 'members_only' | 'public_summary';
  is_featured: number | boolean;
  is_hidden: number | boolean;
  is_completed: number | boolean;
  showcase_id?: string | null;
  showcase_slug?: string | null;
  showcase_status?: string | null;
  owner_name: string;
  member_count: number;
  task_count: number;
  created_at: string;
}

export function AdminProjectsPage() {
  const [projects, setProjects] = useState<AdminProjectRow[]>([]);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AdminProjectRow | null>(null);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (category) qs.set('category', category);
      if (status) qs.set('status', status);
      const data = await apiFetch<{ projects: AdminProjectRow[] }>(`/api/admin/projects?${qs.toString()}`);
      setProjects(data.projects);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load projects.');
    } finally {
      setLoading(false);
    }
  }, [category, q, status]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadProjects(), 200);
    return () => window.clearTimeout(t);
  }, [loadProjects]);

  const patchProject = async (
    id: string,
    body: { isFeatured?: boolean; isHidden?: boolean; recruitmentStatus?: string; visibility?: 'members_only' | 'public_summary' },
  ) => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/admin/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      await loadProjects();
      if (body.isFeatured === true) {
        setSuccess('Project featured and set to Public Summary so it now appears on the Homepage.');
      } else if (body.visibility === 'public_summary') {
        setSuccess('Project visibility set to Public Summary (visible on the Homepage).');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update project.');
    }
  };

  const publishToShowcase = async (project: AdminProjectRow) => {
    setPublishingId(project.id);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch<{ id: string; slug: string; status: string }>(
        `/api/admin/projects/${project.id}/publish-showcase`,
        { method: 'POST' },
      );
      setSuccess(`“${project.title}” is now approved and live on both the Homepage and public Showcase page.`);
      await loadProjects();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to publish project to Showcase.');
    } finally {
      setPublishingId(null);
    }
  };

  const deleteProject = async () => {
    if (!confirmDelete) return;
    try {
      await apiFetch(`/api/admin/projects/${confirmDelete.id}`, { method: 'DELETE' });
      setConfirmDelete(null);
      await loadProjects();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete project.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Project Management</h1>
          <p className="text-sm text-[#697386]">
            Feature projects on the Homepage, publish them directly to the public Showcase, moderate listings, or archive teams.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} />

        <Card className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by project title or owner..."
            className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
          >
            <option value="">All Categories</option>
            {PROJECT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
          >
            <option value="">All Recruitment Statuses</option>
            <option value="open">Open</option>
            <option value="paused">Paused</option>
            <option value="closed">Closed</option>
            <option value="archived">Archived</option>
          </select>
        </Card>

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
                <tr>
                  <th className="px-4 py-3">Project</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Members / Tasks</th>
                  <th className="px-4 py-3">Status &amp; Visibility</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {projects.map((p) => {
                  const isFeatured = Boolean(p.is_featured);
                  const isHidden = Boolean(p.is_hidden);
                  const isPublic = p.visibility === 'public_summary';
                  const inShowcase = p.showcase_status === 'approved';
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#111318]">{p.title}</div>
                        <div className="text-xs text-[#697386]">{p.category}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#111318]">{p.owner_name}</td>
                      <td className="px-4 py-3 text-xs tabular-nums text-[#697386]">
                        {p.member_count} members · {p.task_count} tasks
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusLabel tone={isHidden ? 'red' : p.recruitment_status === 'open' ? 'green' : 'neutral'}>
                            {isHidden ? 'HIDDEN' : p.recruitment_status}
                          </StatusLabel>
                          <StatusLabel tone={isPublic ? 'blue' : 'neutral'}>
                            {isPublic ? 'PUBLIC' : 'MEMBERS ONLY'}
                          </StatusLabel>
                          {isFeatured && <StatusLabel tone="orange">FEATURED</StatusLabel>}
                          {inShowcase && p.showcase_slug && (
                            <Link
                              to={`/showcase/${p.showcase_slug}`}
                              className="inline-flex items-center text-[11px] font-semibold text-[#15803D] hover:underline"
                            >
                              IN SHOWCASE ↗
                            </Link>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        {!inShowcase && (
                          <button
                            type="button"
                            disabled={publishingId === p.id}
                            onClick={() => void publishToShowcase(p)}
                            className="text-xs font-semibold text-[#15803D] hover:underline disabled:opacity-50"
                          >
                            {publishingId === p.id ? 'Publishing…' : 'Publish to Showcase'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            patchProject(p.id, {
                              visibility: isPublic ? 'members_only' : 'public_summary',
                            })
                          }
                          className="text-xs font-medium text-[#111318] hover:underline"
                        >
                          {isPublic ? 'Make private' : 'Make public'}
                        </button>
                        <button
                          type="button"
                          onClick={() => patchProject(p.id, { isFeatured: !isFeatured })}
                          className="text-xs font-medium text-[#F27A21] hover:underline"
                        >
                          {isFeatured ? 'Unfeature' : 'Feature'}
                        </button>
                        <button
                          type="button"
                          onClick={() => patchProject(p.id, { isHidden: !isHidden })}
                          className="text-xs font-medium text-[#1877F2] hover:underline"
                        >
                          {isHidden ? 'Restore' : 'Hide'}
                        </button>
                        <button
                          type="button"
                          onClick={() => patchProject(p.id, { recruitmentStatus: 'archived' })}
                          className="text-xs font-medium text-[#697386] hover:underline"
                        >
                          Archive
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(p)}
                          className="text-xs font-medium text-[#DC2626] hover:underline"
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={`Remove project "${confirmDelete?.title}"?`}
        description="This permanently deletes the project and records the removal in the immutable audit log."
        confirmLabel="Remove Project"
        danger
        onConfirm={deleteProject}
        onCancel={() => setConfirmDelete(null)}
      />
    </AdminLayout>
  );
}

// ==================== D. DISCUSSIONS, MODERATION & REPORTS ====================

export function AdminDiscussionsPage() {
  const [discussions, setDiscussions] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDiscussions = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ discussions: Array<Record<string, unknown>> }>('/api/admin/discussions');
      setDiscussions(data.discussions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load discussions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiscussions();
  }, [loadDiscussions]);

  const act = async (id: string, action: 'hide' | 'restore' | 'delete') => {
    try {
      await apiFetch('/api/moderation/action', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'discussion',
          targetId: id,
          action,
          reason: `Administrator ${action} via discussion oversight`,
        }),
      });
      await loadDiscussions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Moderation failed.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Community Discussions Oversight</h1>
          <p className="text-sm text-[#697386]">Hide, restore, or remove discussions across all categories.</p>
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
                <tr>
                  <th className="px-4 py-3">Discussion</th>
                  <th className="px-4 py-3">Author</th>
                  <th className="px-4 py-3">Visibility</th>
                  <th className="px-4 py-3 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {discussions.map((d) => (
                  <tr key={String(d.id)}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#111318]">{String(d.title)}</div>
                      <div className="text-xs text-[#697386]">
                        {String(d.category_name)} · {String(d.comment_count)} replies
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">{String(d.author_name)}</td>
                    <td className="px-4 py-3">
                      <StatusLabel tone={d.is_deleted ? 'red' : d.is_hidden ? 'orange' : 'green'}>
                        {d.is_deleted ? 'Deleted' : d.is_hidden ? 'Hidden' : 'Visible'}
                      </StatusLabel>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {!d.is_hidden ? (
                        <button
                          type="button"
                          onClick={() => act(String(d.id), 'hide')}
                          className="text-xs font-medium text-[#F27A21] hover:underline"
                        >
                          Hide
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => act(String(d.id), 'restore')}
                          className="text-xs font-medium text-[#15803D] hover:underline"
                        >
                          Restore
                        </button>
                      )}
                      {!d.is_deleted && (
                        <button
                          type="button"
                          onClick={() => act(String(d.id), 'delete')}
                          className="text-xs font-medium text-[#DC2626] hover:underline"
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}

interface ReportRow {
  id: string;
  target_type: 'discussion' | 'comment' | 'user' | 'message' | 'project';
  target_id: string;
  reason: string;
  details: string;
  status: string;
  reporter_name: string;
  reviewer_name: string | null;
  resolution_note: string;
  created_at: string;
}

export function AdminModerationConsole({ mode }: { mode: 'moderation' | 'reports' }) {
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [inspected, setInspected] = useState<{ report: ReportRow; content: Record<string, unknown> | null } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ reports: ReportRow[]; moderationHistory: Array<Record<string, unknown>> }>(
        '/api/admin/reports',
      );
      setReports(data.reports);
      setHistory(data.moderationHistory);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const inspectReport = async (id: string) => {
    setError(null);
    try {
      const data = await apiFetch<{ report: ReportRow; content: Record<string, unknown> | null }>(
        `/api/admin/reports/${id}/inspect`,
      );
      setInspected(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to inspect reported item.');
    }
  };

  const applyAction = async (
    report: ReportRow,
    action: 'hide' | 'restore' | 'delete' | 'suspend_user' | 'dismiss_report' | 'resolve_report',
  ) => {
    const reason = actionReason.trim() || `Moderation action (${action}) on report ${report.id}`;
    try {
      await apiFetch('/api/moderation/action', {
        method: 'POST',
        body: JSON.stringify({
          reportId: report.id,
          targetType: report.target_type,
          targetId: report.target_id,
          action,
          reason,
        }),
      });
      setInspected(null);
      setActionReason('');
      setSuccess(`Recorded moderation action: ${action}.`);
      await loadReports();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to apply moderation action.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">
            {mode === 'moderation' ? 'Community Moderation Queue' : 'Safety & Content Reports'}
          </h1>
          <p className="text-sm text-[#697386]">
            Review reported discussions, comments, projects, users, and safety-flagged messages. Private message
            inspection is strictly restricted to active reports and recorded in audit logs.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-3">
              <h2 className="text-sm font-semibold text-[#111318]">Reports ({reports.length})</h2>
              {reports.length === 0 ? (
                <EmptyState title="No reports submitted" description="All community content is currently clear." />
              ) : (
                reports.map((r) => (
                  <Card key={r.id} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <StatusLabel tone={r.status === 'pending' ? 'orange' : 'green'}>
                          {r.status.toUpperCase()}
                        </StatusLabel>
                        <span className="font-semibold text-[#111318] uppercase">{r.target_type}</span>
                      </div>
                      <span className="text-[#697386]">{formatRelativeDate(r.created_at)}</span>
                    </div>
                    <div className="text-sm font-semibold text-[#111318]">{r.reason}</div>
                    {r.details && <p className="text-xs text-[#697386]">{r.details}</p>}
                    <div className="flex items-center justify-between pt-2 border-t border-[#E5E7EB] text-xs">
                      <span className="text-[#697386]">Reported by {r.reporter_name}</span>
                      <button
                        type="button"
                        onClick={() => inspectReport(r.id)}
                        className="font-semibold text-[#1877F2] hover:underline"
                      >
                        Inspect &amp; Decide
                      </button>
                    </div>
                  </Card>
                ))
              )}
            </div>

            <div className="lg:col-span-5 space-y-5">
              {inspected && (
                <Card className="p-5 space-y-4 border-[#1877F2]">
                  <h3 className="text-sm font-semibold text-[#111318]">
                    Inspecting Reported {inspected.report.target_type}
                  </h3>
                  <div className="p-3 rounded-lg bg-[#F5F7FA] text-xs space-y-1">
                    {inspected.content ? (
                      Object.entries(inspected.content).map(([k, v]) => (
                        <div key={k}>
                          <span className="font-semibold text-[#111318]">{k}:</span>{' '}
                          <span className="text-[#697386] break-words">{String(v ?? '')}</span>
                        </div>
                      ))
                    ) : (
                      <span className="text-[#697386]">Target record unavailable or removed.</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={actionReason}
                    onChange={(e) => setActionReason(e.target.value)}
                    placeholder="Moderation decision note..."
                    className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                  />
                  <div className="flex flex-wrap gap-2">
                    {['discussion', 'comment', 'project'].includes(inspected.report.target_type) && (
                      <>
                        <button
                          type="button"
                          onClick={() => applyAction(inspected.report, 'hide')}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#F27A21] rounded-lg"
                        >
                          Hide Content
                        </button>
                        <button
                          type="button"
                          onClick={() => applyAction(inspected.report, 'restore')}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
                        >
                          Restore
                        </button>
                      </>
                    )}
                    {inspected.report.target_type === 'user' && (
                      <button
                        type="button"
                        onClick={() => applyAction(inspected.report, 'suspend_user')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#DC2626] rounded-lg"
                      >
                        Suspend User
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => applyAction(inspected.report, 'resolve_report')}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1877F2] rounded-lg"
                    >
                      Mark Resolved
                    </button>
                    <button
                      type="button"
                      onClick={() => applyAction(inspected.report, 'dismiss_report')}
                      className="px-3 py-1.5 text-xs font-medium bg-[#F5F7FA] rounded-lg"
                    >
                      Dismiss
                    </button>
                  </div>
                </Card>
              )}

              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#111318]">Recent Moderation History</h2>
                {history.length === 0 ? (
                  <p className="text-xs text-[#697386]">No moderation actions recorded yet.</p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto">
                    {history.map((h) => (
                      <div key={String(h.id)} className="text-xs p-2.5 bg-[#F5F7FA] rounded-lg space-y-0.5">
                        <div className="flex items-center justify-between font-semibold text-[#111318]">
                          <span>
                            {String(h.action).toUpperCase()} ({String(h.target_type)})
                          </span>
                          <span className="text-[#697386] font-normal">
                            {formatRelativeDate(String(h.created_at))}
                          </span>
                        </div>
                        <div className="text-[#697386]">{String(h.reason)}</div>
                        <div className="text-[11px] text-[#697386]">By {String(h.moderator_name)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

// ==================== E. SKILLS DIRECTORY MANAGEMENT ====================

export function AdminSkillsPage() {
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [skills, setSkills] = useState<
    Array<{ id: string; name: string; category_id: string; category_name: string; is_active: number; member_count: number }>
  >([]);
  const [suggestions, setSuggestions] = useState<
    Array<{ id: string; name: string; category_id: string | null; category_name: string | null; suggester_name: string; status: string }>
  >([]);

  const [newCatName, setNewCatName] = useState('');
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillCatId, setNewSkillCatId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadSkills = useCallback(async () => {
    try {
      const data = await apiFetch<{
        categories: typeof categories;
        skills: typeof skills;
        suggestions: typeof suggestions;
      }>('/api/admin/skills');
      setCategories(data.categories);
      setSkills(data.skills);
      setSuggestions(data.suggestions);
      if (!newSkillCatId && data.categories[0]) setNewSkillCatId(data.categories[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load skills directory.');
    }
  }, [newSkillCatId]);

  useEffect(() => {
    void loadSkills();
  }, [loadSkills]);

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/skill-categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName }),
      });
      setNewCatName('');
      setSuccess('Skill category created.');
      await loadSkills();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create category.');
    }
  };

  const addSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/skills', {
        method: 'POST',
        body: JSON.stringify({ name: newSkillName, categoryId: newSkillCatId }),
      });
      setNewSkillName('');
      setSuccess('Skill added to directory.');
      await loadSkills();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create skill.');
    }
  };

  const toggleSkill = async (id: string, isActive: boolean) => {
    try {
      await apiFetch(`/api/admin/skills/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      });
      await loadSkills();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update skill.');
    }
  };

  const reassignSkill = async (id: string, categoryId: string) => {
    try {
      await apiFetch(`/api/admin/skills/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ categoryId }),
      });
      await loadSkills();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reassign skill.');
    }
  };

  const decideSuggestion = async (id: string, decision: 'approved' | 'rejected') => {
    try {
      await apiFetch(`/api/admin/suggested-skills/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setSuccess(`Skill suggestion ${decision}.`);
      await loadSkills();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to process suggestion.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Skills Directory Management</h1>
          <p className="text-sm text-[#697386]">
            Manage categories, add skills, reassign groupings, deactivate obsolete tags, and review member suggestions.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111318]">Create Skill Category</h2>
            <form onSubmit={addCategory} className="flex gap-2">
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Category name..."
                className="flex-1 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
              >
                Add
              </button>
            </form>
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111318]">Add Skill</h2>
            <form onSubmit={addSkill} className="flex flex-wrap gap-2">
              <input
                type="text"
                required
                value={newSkillName}
                onChange={(e) => setNewSkillName(e.target.value)}
                placeholder="Skill name..."
                className="flex-1 min-w-[140px] px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
              <select
                value={newSkillCatId}
                onChange={(e) => setNewSkillCatId(e.target.value)}
                className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
              >
                Create
              </button>
            </form>
          </Card>
        </div>

        {suggestions.length > 0 && (
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111318]">User-Suggested Skills</h2>
            <div className="divide-y divide-[#E5E7EB]">
              {suggestions.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <span className="font-medium text-[#111318]">{s.name}</span>
                    <span className="text-xs text-[#697386] ml-2">
                      suggested by {s.suggester_name} {s.category_name ? `(${s.category_name})` : ''}
                    </span>
                  </div>
                  {s.status === 'pending' ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => decideSuggestion(s.id, 'approved')}
                        className="text-xs font-semibold text-[#15803D] hover:underline"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => decideSuggestion(s.id, 'rejected')}
                        className="text-xs font-semibold text-[#DC2626] hover:underline"
                      >
                        Reject
                      </button>
                    </div>
                  ) : (
                    <StatusLabel tone={s.status === 'approved' ? 'green' : 'red'}>{s.status}</StatusLabel>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}

        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
              <tr>
                <th className="px-4 py-3">Skill</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Members</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {skills.map((sk) => (
                <tr key={sk.id}>
                  <td className="px-4 py-2.5 font-medium text-[#111318]">{sk.name}</td>
                  <td className="px-4 py-2.5">
                    <select
                      value={sk.category_id}
                      onChange={(e) => reassignSkill(sk.id, e.target.value)}
                      className="px-2 py-1 text-xs border border-[#E5E7EB] rounded bg-white"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2.5 text-xs tabular-nums text-[#697386]">{sk.member_count}</td>
                  <td className="px-4 py-2.5">
                    <StatusLabel tone={sk.is_active ? 'green' : 'neutral'}>
                      {sk.is_active ? 'Active' : 'Inactive'}
                    </StatusLabel>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSkill(sk.id, !sk.is_active)}
                      className="text-xs font-medium text-[#1877F2] hover:underline"
                    >
                      {sk.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </AdminLayout>
  );
}

// ==================== F. INSTITUTIONS & PROGRAMMES ====================

export function AdminInstitutionsPage() {
  const [institutions, setInstitutions] = useState<Array<Record<string, unknown>>>([]);
  const [verifications, setVerifications] = useState<Array<Record<string, unknown>>>([]);
  const [name, setName] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [country, setCountry] = useState('');
  const [verificationDomain, setVerificationDomain] = useState('');
  const [verificationMethod, setVerificationMethod] = useState<'email_domain' | 'admin_assisted'>('admin_assisted');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const data = await apiFetch<{
        institutions: Array<Record<string, unknown>>;
        verificationRequests: Array<Record<string, unknown>>;
      }>('/api/admin/institutions');
      setInstitutions(data.institutions);
      setVerifications(data.verificationRequests);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load institutions.');
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const createInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/institutions', {
        method: 'POST',
        body: JSON.stringify({ name, shortCode, country, verificationDomain, verificationMethod }),
      });
      setName('');
      setShortCode('');
      setCountry('');
      setVerificationDomain('');
      setSuccess('Institution created.');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add institution.');
    }
  };

  const decideVerification = async (id: string, decision: 'verified' | 'rejected') => {
    try {
      await apiFetch(`/api/admin/institution-verifications/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setSuccess(`Verification ${decision}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to process verification.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Institution Management</h1>
          <p className="text-sm text-[#697386]">
            Optionally manage partner institutions and verify institutional affiliations. Independent developers require no institution.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-[#111318] mb-3">Add Partner Institution</h2>
          <form onSubmit={createInstitution} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Institution Name"
              className="sm:col-span-2 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
            <input
              type="text"
              required
              value={shortCode}
              onChange={(e) => setShortCode(e.target.value)}
              placeholder="Short code (e.g. UNI)"
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
            <input
              type="text"
              required
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Country"
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
            <select
              value={verificationMethod}
              onChange={(e) => setVerificationMethod(e.target.value as 'email_domain' | 'admin_assisted')}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="admin_assisted">Admin Assisted</option>
              <option value="email_domain">Email Domain</option>
            </select>
            <input
              type="text"
              value={verificationDomain}
              onChange={(e) => setVerificationDomain(e.target.value)}
              placeholder="Optional domain (e.g. institution.edu)"
              className="sm:col-span-4 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
            >
              Add Institution
            </button>
          </form>
        </Card>

        {verifications.length > 0 && (
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111318]">Verification Requests</h2>
            <div className="divide-y divide-[#E5E7EB]">
              {verifications.map((v) => (
                <div key={String(v.id)} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div>
                    <div className="font-medium text-[#111318]">
                      {String(v.display_name)} · {String(v.institution_name)}
                    </div>
                    <div className="text-xs text-[#697386]">
                      Submitted email: {String(v.submitted_email || v.email)}
                    </div>
                  </div>
                  {v.status === 'pending' ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => decideVerification(String(v.id), 'verified')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
                      >
                        Verify
                      </button>
                      <button
                        type="button"
                        onClick={() => decideVerification(String(v.id), 'rejected')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#DC2626] rounded-lg"
                      >
                        Reject
                      </button>
                    </div>
                  ) : (
                    <StatusLabel tone={v.status === 'verified' ? 'green' : 'red'}>
                      {String(v.status).toUpperCase()}
                    </StatusLabel>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}

        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
              <tr>
                <th className="px-4 py-3">Institution</th>
                <th className="px-4 py-3">Country</th>
                <th className="px-4 py-3">Verification Method</th>
                <th className="px-4 py-3">Members</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {institutions.map((i) => (
                <tr key={String(i.id)}>
                  <td className="px-4 py-3 font-medium text-[#111318]">
                    {String(i.name)} ({String(i.short_code)})
                  </td>
                  <td className="px-4 py-3 text-xs text-[#697386]">{String(i.country)}</td>
                  <td className="px-4 py-3 text-xs text-[#697386]">
                    {String(i.verification_method)}
                    {i.verification_domain ? ` · @${String(i.verification_domain)}` : ''}
                  </td>
                  <td className="px-4 py-3 text-xs tabular-nums">{String(i.member_count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </AdminLayout>
  );
}

export function AdminProgrammesPage() {
  const [institutions, setInstitutions] = useState<Array<{ id: string; name: string }>>([]);
  const [programmes, setProgrammes] = useState<Array<Record<string, unknown>>>([]);
  const [institutionId, setInstitutionId] = useState('');
  const [name, setName] = useState('');
  const [degreeType, setDegreeType] = useState('B.Sc.');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const data = await apiFetch<{
        institutions: Array<{ id: string; name: string }>;
        programmes: Array<Record<string, unknown>>;
      }>('/api/admin/institutions');
      setInstitutions(data.institutions);
      setProgrammes(data.programmes);
      if (!institutionId && data.institutions[0]) setInstitutionId(data.institutions[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load programmes.');
    }
  }, [institutionId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/programmes', {
        method: 'POST',
        body: JSON.stringify({ institutionId, name, degreeType }),
      });
      setName('');
      setSuccess('Academic programme added.');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add programme.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Academic Programmes</h1>
          <p className="text-sm text-[#697386]">Manage fields of study associated with registered institutions.</p>
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        <Card className="p-5">
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={institutionId}
              onChange={(e) => setInstitutionId(e.target.value)}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              {institutions.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Programme Name (e.g. Software Engineering)"
              className="sm:col-span-2 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={degreeType}
                onChange={(e) => setDegreeType(e.target.value)}
                placeholder="B.Sc."
                className="w-24 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
              <button
                type="submit"
                className="flex-1 px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
              >
                Add
              </button>
            </div>
          </form>
        </Card>

        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
              <tr>
                <th className="px-4 py-3">Programme</th>
                <th className="px-4 py-3">Degree</th>
                <th className="px-4 py-3">Institution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {programmes.map((p) => (
                <tr key={String(p.id)}>
                  <td className="px-4 py-3 font-medium text-[#111318]">{String(p.name)}</td>
                  <td className="px-4 py-3 text-xs text-[#697386]">{String(p.degree_type)}</td>
                  <td className="px-4 py-3 text-xs text-[#697386]">{String(p.institution_name)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </AdminLayout>
  );
}

// ==================== G. SHOWCASE MANAGEMENT ====================

export function AdminShowcasePage() {
  const [entries, setEntries] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadEntries = useCallback(async () => {
    try {
      const data = await apiFetch<{ entries: Array<Record<string, unknown>> }>('/api/admin/showcase');
      setEntries(data.entries);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load showcase queue.');
    }
  }, []);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const updateEntry = async (id: string, body: { status?: string; isFeatured?: boolean; reviewNote?: string }) => {
    try {
      await apiFetch(`/api/admin/showcase/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setSuccess('Showcase entry updated.');
      await loadEntries();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update showcase entry.');
    }
  };

  const removeEntry = async (id: string) => {
    try {
      await apiFetch(`/api/admin/showcase/${id}`, { method: 'DELETE' });
      await loadEntries();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove entry.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Showcase Management</h1>
          <p className="text-sm text-[#697386]">Approve public showcase submissions and highlight featured builds.</p>
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        <div className="space-y-3">
          {entries.length === 0 ? (
            <EmptyState title="No showcase submissions" description="Member submissions awaiting approval appear here." />
          ) : (
            entries.map((e) => (
              <Card key={String(e.id)} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs">
                    <StatusLabel
                      tone={e.status === 'approved' ? 'green' : e.status === 'rejected' ? 'red' : 'orange'}
                    >
                      {String(e.status).toUpperCase()}
                    </StatusLabel>
                    {Boolean(e.is_featured) && <StatusLabel tone="blue">FEATURED</StatusLabel>}
                    <span className="text-[#697386]">{String(e.category)}</span>
                  </div>
                  <h3 className="font-semibold text-base text-[#111318]">{String(e.title)}</h3>
                  <p className="text-sm text-[#697386] line-clamp-2">{String(e.description)}</p>
                  <div className="text-xs text-[#697386]">Submitted by {String(e.submitter_name)}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {e.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => updateEntry(String(e.id), { status: 'approved' })}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
                    >
                      Approve
                    </button>
                  )}
                  {e.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => updateEntry(String(e.id), { status: 'rejected', reviewNote: 'Does not meet publication requirements.' })}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#F27A21] rounded-lg"
                    >
                      Reject
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => updateEntry(String(e.id), { isFeatured: !e.is_featured })}
                    className="px-3 py-1.5 text-xs font-medium border border-[#E5E7EB] rounded-lg inline-flex items-center gap-1"
                  >
                    <Star className="w-3.5 h-3.5 text-[#F27A21]" />
                    <span>{e.is_featured ? 'Unfeature' : 'Feature'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeEntry(String(e.id))}
                    className="p-1.5 text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg"
                    title="Delete entry"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </Card>
            ))
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

// ==================== H. ANALYTICS & CSV EXPORTS ====================

export function AdminAnalyticsPage() {
  const [data, setData] = useState<{
    skillsDistribution: Array<{ category: string; count: number }>;
    projectCategories: Array<{ category: string; total: number; completed: number }>;
    moderationStats: Array<{ status: string; count: number }>;
    institutionDist: Array<{ institution: string; count: number }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<NonNullable<typeof data>>('/api/admin/analytics')
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load analytics.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">Platform Analytics &amp; Reports</h1>
            <p className="text-sm text-[#697386]">
              Download real CSV exports and inspect skills, project completion, and institutional growth.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['users', 'projects', 'moderation'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={async () => {
                  try {
                    const headers = new Headers({ 'X-Requested-With': 'XMLHttpRequest' });
                    const token = await getSupabaseAccessToken();
                    if (token) headers.set('Authorization', `Bearer ${token}`);
                    const res = await fetch(`/api/admin/analytics/export?type=${type}`, {
                      headers,
                      credentials: 'include',
                    });
                    if (!res.ok) throw new Error(`Export failed (${res.status})`);
                    const blob = await res.blob();
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `devbuild-${type}-export.csv`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Unable to export CSV.');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#111318] bg-white border border-[#E5E7EB] hover:bg-[#F5F7FA] rounded-lg capitalize"
              >
                <Download className="w-3.5 h-3.5 text-[#1877F2]" />
                <span>{type} CSV</span>
              </button>
            ))}
          </div>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        {loading || !data ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <HorizontalBarChart
              title="Skills Distribution by Category"
              items={data.skillsDistribution.map((s) => ({ label: s.category, count: s.count }))}
              color="#1877F2"
            />
            <HorizontalBarChart
              title="Project Participation by Category"
              items={data.projectCategories.map((p) => ({
                label: `${p.category} (${p.completed} completed)`,
                count: p.total,
              }))}
              color="#F27A21"
            />
            <HorizontalBarChart
              title="Institution Distribution"
              items={data.institutionDist.map((i) => ({ label: i.institution, count: i.count }))}
              color="#15803D"
            />
            <HorizontalBarChart
              title="Moderation Statistics"
              items={data.moderationStats.map((m) => ({ label: m.status.toUpperCase(), count: m.count }))}
              color="#111318"
            />
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

// ==================== I & J. ROLES, AUDIT LOGS & PLATFORM SETTINGS ====================

export function AdminRolesPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    try {
      const data = await apiFetch<{ users: AdminUserRow[] }>('/api/admin/users');
      setUsers(data.users);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load roles.');
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const changeRole = async (userId: string, role: string) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/roles/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setSuccess('Platform role updated and logged.');
      await loadUsers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update role.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Role &amp; Permission Management</h1>
          <p className="text-sm text-[#697386]">
            Server-enforced RBAC. Only Super Administrators can grant or revoke Administrator and Super Administrator roles.
          </p>
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
              <tr>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Current Role</th>
                <th className="px-4 py-3">Assign Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#111318]">{u.display_name || u.email}</div>
                    <div className="text-xs text-[#697386]">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel tone={u.role === 'super_admin' ? 'orange' : u.role === 'member' ? 'neutral' : 'blue'}>
                      {u.role.replace('_', ' ').toUpperCase()}
                    </StatusLabel>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      disabled={
                        (u.role === 'super_admin' || u.role === 'admin') && currentUser?.role !== 'super_admin'
                      }
                      onChange={(e) => changeRole(u.id, e.target.value)}
                      className="px-3 py-1.5 text-xs border border-[#E5E7EB] rounded-lg bg-white disabled:opacity-50"
                    >
                      <option value="member">Member</option>
                      <option value="moderator">Moderator</option>
                      {currentUser?.role === 'super_admin' && (
                        <>
                          <option value="admin">Administrator</option>
                          <option value="super_admin">Super Administrator</option>
                        </>
                      )}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </AdminLayout>
  );
}

export function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<{ logs: Array<Record<string, unknown>> }>('/api/admin/audit-logs')
      .then((d) => setLogs(d.logs))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load audit logs.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Immutable Audit Logs</h1>
          <p className="text-sm text-[#697386]">
            Tracks role changes, account suspensions, project removals, moderation actions, settings updates, and private message safety inspections.
          </p>
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] font-semibold text-[#697386]">
                <tr>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Metadata</th>
                  <th className="px-4 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {logs.map((l) => (
                  <tr key={String(l.id)}>
                    <td className="px-4 py-3 font-mono font-semibold text-[#111318]">{String(l.action)}</td>
                    <td className="px-4 py-3 text-[#697386]">{String(l.actor_name || l.actor_email || l.actor_id)}</td>
                    <td className="px-4 py-3 text-[#697386]">
                      {String(l.target_type)}:{String(l.target_id).slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#697386] max-w-xs truncate">{String(l.metadata)}</td>
                    <td className="px-4 py-3 text-[#697386] whitespace-nowrap">
                      {formatRelativeDate(String(l.created_at))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}

export function AdminSettingsPage() {
  const { user, refreshConfig } = useAuth();
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [flags, setFlags] = useState<Array<{ key: string; description: string; enabled: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<{
      settings: Array<{ key: string; value: string }>;
      flags: Array<{ key: string; description: string; enabled: number }>;
    }>('/api/admin/settings')
      .then((d) => {
        const map: Record<string, string> = {};
        for (const s of d.settings) map[s.key] = s.value;
        setSettings(map);
        setFlags(d.flags);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load platform settings.'))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const flagMap: Record<string, boolean> = {};
    for (const f of flags) flagMap[f.key] = Boolean(f.enabled);

    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings, flags: flagMap }),
      });
      await refreshConfig();
      setSuccess('Platform configuration saved and audited.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Only Super Administrators can update global settings.');
    }
  };

  return (
    <AdminLayout>
      <div className="max-w-4xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Platform Settings &amp; Feature Flags</h1>
          <p className="text-sm text-[#697386]">
            Manage global branding, announcement banners, maintenance mode, registration controls, feature flags, and Super Admin login email or password.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        {user?.role === 'super_admin' && <SuperAdminAccountCard />}

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <form onSubmit={handleSave} className="space-y-6">
            <Card className="p-6 space-y-4">
              <h2 className="text-base font-semibold text-[#111318]">Identity &amp; Governance</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">Platform Name</label>
                  <input
                    type="text"
                    value={settings.platform_name || ''}
                    onChange={(e) => setSettings((s) => ({ ...s, platform_name: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">Platform Tagline</label>
                  <input
                    type="text"
                    value={settings.platform_tagline || ''}
                    onChange={(e) => setSettings((s) => ({ ...s, platform_tagline: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">Primary Brand Colour</label>
                  <input
                    type="text"
                    value={settings.primary_color || '#1877F2'}
                    onChange={(e) => setSettings((s) => ({ ...s, primary_color: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E5E7EB] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">Accent Colour</label>
                  <input
                    type="text"
                    value={settings.accent_color || '#F27A21'}
                    onChange={(e) => setSettings((s) => ({ ...s, accent_color: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E5E7EB] rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    Global Announcement Banner (leave blank to hide)
                  </label>
                  <input
                    type="text"
                    value={settings.announcement_banner || ''}
                    onChange={(e) => setSettings((s) => ({ ...s, announcement_banner: e.target.value }))}
                    placeholder="Optional notice displayed across public and member headers..."
                    className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                {[
                  { key: 'registration_open', label: 'New Registrations Open' },
                  { key: 'allow_independent_developers', label: 'Allow Independent Builders' },
                  { key: 'maintenance_mode', label: 'Maintenance Mode' },
                ].map((toggle) => (
                  <label
                    key={toggle.key}
                    className="flex items-center gap-2.5 p-3 border border-[#E5E7EB] rounded-lg cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={settings[toggle.key] === 'true'}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, [toggle.key]: e.target.checked ? 'true' : 'false' }))
                      }
                    />
                    <span className="text-xs font-medium text-[#111318]">{toggle.label}</span>
                  </label>
                ))}
              </div>
            </Card>

            <Card className="p-6 space-y-3">
              <h2 className="text-base font-semibold text-[#111318]">Feature Flags</h2>
              <div className="divide-y divide-[#E5E7EB]">
                {flags.map((f) => (
                  <label key={f.key} className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-[#111318] font-mono">{f.key}</div>
                      <div className="text-xs text-[#697386]">{f.description}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(f.enabled)}
                      onChange={(e) =>
                        setFlags((prev) =>
                          prev.map((item) =>
                            item.key === f.key ? { ...item, enabled: e.target.checked ? 1 : 0 } : item,
                          ),
                        )
                      }
                    />
                  </label>
                ))}
              </div>
            </Card>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs text-[#697386]">
                {user?.role === 'super_admin'
                  ? 'Changes are applied immediately and logged.'
                  : 'Super Administrator role required to modify global settings.'}
              </span>
              <button
                type="submit"
                disabled={user?.role !== 'super_admin'}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] disabled:opacity-50 rounded-lg"
              >
                Save Settings
              </button>
            </div>
          </form>
        )}
      </div>
    </AdminLayout>
  );
}
