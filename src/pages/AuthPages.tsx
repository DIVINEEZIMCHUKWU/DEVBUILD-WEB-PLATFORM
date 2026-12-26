import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Info } from 'lucide-react';
import { PublicLayout } from '../components/Layouts';
import { apiFetch } from '../client/api';
import { useAuth } from '../client/AuthContext';
import { ErrorBanner } from '../components/ui';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AuthenticatedUser } from '../shared/types';

const SUPER_ADMIN_BOOTSTRAP_CLAIM_KEY = 'devbuild.super-admin-bootstrap-requested';

async function claimSuperAdminIfRequested(): Promise<void> {
  if (sessionStorage.getItem(SUPER_ADMIN_BOOTSTRAP_CLAIM_KEY) !== 'true') return;
  sessionStorage.removeItem(SUPER_ADMIN_BOOTSTRAP_CLAIM_KEY);
  await apiFetch('/api/auth/claim-super-admin', { method: 'POST' });
}

function mapOAuthError(raw: string | null): string | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (lower.includes('access_denied')) {
    return 'Google sign-in was cancelled. You can try again whenever you are ready.';
  }
  if (lower.includes('redirect') || lower.includes('callback')) {
    return 'OAuth callback mismatch. Confirm your Redirect URL is added in Supabase Authentication settings and Google Cloud Console.';
  }
  if (lower.includes('provider') && lower.includes('not enabled')) {
    return 'Google provider is not enabled yet in your Supabase project Authentication → Providers settings.';
  }
  if (lower.includes('invalid') && lower.includes('state')) {
    return 'Sign-in session expired or state validation failed. Please start Google sign-in again.';
  }
  return raw;
}

export function SignInPage() {
  const { user, config, refreshUser, refreshConfig } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [claimSuperAdmin, setClaimSuperAdmin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    mapOAuthError(params.get('error_description') || params.get('error')),
  );
  const [setupNotice, setSetupNotice] = useState<string | null>(null);
  const [forgotMode, setForgotMode] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      if (user.accountState === 'active') navigate('/app/dashboard', { replace: true });
      else if (user.accountState === 'onboarding_incomplete' || user.accountState === 'registered') {
        navigate('/onboarding', { replace: true });
      }
    }
  }, [user, navigate]);

  const afterAuth = async (authedUser: AuthenticatedUser) => {
    if (claimSuperAdmin && !config?.superAdminExists) {
      try {
        await apiFetch('/api/auth/claim-super-admin', { method: 'POST' });
        await refreshConfig();
      } catch {
        // ignore if already claimed
      }
    }
    await refreshUser();
    if (authedUser.accountState === 'active') {
      navigate('/app/dashboard');
    } else {
      navigate('/onboarding');
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSetupNotice(null);
    setInfoNotice(null);
    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/sign-in';
      const payload = mode === 'register' ? { email, password, fullName } : { email, password };
      const res = await apiFetch<{
        user?: AuthenticatedUser;
        accessToken?: string | null;
        refreshToken?: string | null;
        emailConfirmationRequired?: boolean;
        message?: string;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (mode === 'register' && (res.emailConfirmationRequired || !res.accessToken)) {
        setPassword('');
        setInfoNotice(
          res.message ||
            'Account created. Check your inbox to confirm your email address before signing in.',
        );
        return;
      }
      if (isSupabaseConfigured && supabase && res.accessToken && res.refreshToken) {
        await supabase.auth.setSession({
          access_token: res.accessToken,
          refresh_token: res.refreshToken,
        });
      }
      if (res.user) {
        await afterAuth(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);
    setSetupNotice(null);
    if (!email.trim()) {
      setError('Enter the email address associated with your account.');
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      setError('Password recovery requires Supabase Auth to be configured.');
      return;
    }
    setResetBusy(true);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/reset-password`,
      });
      if (resetErr) {
        setError(resetErr.message);
        return;
      }
      setInfoNotice('If an account exists for that email, a password reset link has been sent. Open it on this device to choose a new password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send password reset email.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleGoogleClick = async () => {
    setError(null);
    setSetupNotice(null);
    setGoogleLoading(true);
    if (claimSuperAdmin && config?.superAdminBootstrapAvailable && !config.superAdminExists) {
      sessionStorage.setItem(SUPER_ADMIN_BOOTSTRAP_CLAIM_KEY, 'true');
    } else {
      sessionStorage.removeItem(SUPER_ADMIN_BOOTSTRAP_CLAIM_KEY);
    }

    try {
      // 1. Primary path: Supabase Auth Google OAuth
      if (isSupabaseConfigured && supabase) {
        const redirectTo = `${window.location.origin}/auth/callback`;
        const { error: oauthErr } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo,
            queryParams: {
              access_type: 'offline',
              prompt: 'select_account',
            },
          },
        });
        if (oauthErr) {
          sessionStorage.removeItem(SUPER_ADMIN_BOOTSTRAP_CLAIM_KEY);
          setError(mapOAuthError(oauthErr.message) || 'Unable to initiate Google sign-in via Supabase.');
        }
        return;
      }

      // 2. Fallback server-side Google OAuth only if explicitly configured with real credentials
      const data = await apiFetch<{ configured: boolean; url?: string }>('/api/auth/google/url');
      if (data.configured && data.url) {
        window.location.href = data.url;
        return;
      }

      // 3. Honest configuration notice — never simulate or bypass Google authentication
      setSetupNotice(
        'Google OAuth requires live credentials. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY with the Google provider enabled in Supabase (see README.md → Google Authentication Setup).',
      );
    } catch (err) {
      sessionStorage.removeItem(SUPER_ADMIN_BOOTSTRAP_CLAIM_KEY);
      setError(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const oauthAvailable = isSupabaseConfigured || Boolean(config?.googleOAuthConfigured);

  return (
    <PublicLayout>
      <div className="min-h-[calc(100vh-14rem)] flex items-center justify-center px-4 py-12 bg-[#F5F7FA]">
        <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-8 shadow-xs">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-[#111318]">
              {mode === 'signin' ? 'Sign in to DEVBUILD' : 'Create your DEVBUILD account'}
            </h1>
            <p className="mt-2 text-sm text-[#697386]">
              {mode === 'signin'
                ? 'Access your projects, developer network, and workspaces.'
                : 'Register with Google or email to begin mandatory onboarding.'}
            </p>
          </div>

          <div className="mt-6 space-y-3">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />

            {infoNotice && (
              <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] flex items-start gap-2.5 leading-relaxed">
                <Info className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                <span>{infoNotice}</span>
              </div>
            )}

            {setupNotice && (
              <div className="p-3.5 rounded-xl bg-[#1877F2]/6 border border-[#1877F2]/25 text-xs text-[#111318] flex items-start gap-2.5 leading-relaxed">
                <Info className="w-4 h-4 text-[#1877F2] shrink-0 mt-0.5" />
                <span>{setupNotice}</span>
              </div>
            )}

            {!oauthAvailable && !setupNotice && (
              <div className="p-3 rounded-xl bg-[#F5F7FA] border border-[#E5E7EB] text-xs text-[#697386] flex items-start gap-2 leading-relaxed">
                <Info className="w-4 h-4 text-[#F27A21] shrink-0 mt-0.5" />
                <span>
                  Supabase Google OAuth credentials are not configured in this environment yet. You can register or sign
                  in with email below, or follow <strong>Google Authentication Setup</strong> in{' '}
                  <code className="text-[#111318]">README.md</code>.
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleGoogleClick}
            disabled={googleLoading}
            className="mt-5 w-full flex items-center justify-center gap-3 px-4 py-2.5 text-sm font-semibold text-[#111318] bg-white border border-[#E5E7EB] hover:bg-[#F5F7FA] disabled:opacity-60 rounded-lg transition-colors"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            <span>{googleLoading ? 'Redirecting to Google...' : 'Continue with Google'}</span>
          </button>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#E5E7EB]" />
            <span className="text-xs text-[#697386]">or continue with email</span>
            <div className="h-px flex-1 bg-[#E5E7EB]" />
          </div>

          {forgotMode ? (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#111318] mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1877F2]/30 focus:border-[#1877F2]"
                />
              </div>
              <button
                type="submit"
                disabled={resetBusy}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] disabled:opacity-50 rounded-lg transition-colors"
              >
                {resetBusy ? 'Sending reset link...' : 'Send password reset link'}
              </button>
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setForgotMode(false);
                    setError(null);
                    setInfoNotice(null);
                  }}
                  className="text-xs font-semibold text-[#697386] hover:text-[#111318]"
                >
                  Back to sign in
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleEmailSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-[#111318] mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1877F2]/30 focus:border-[#1877F2]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#111318] mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1877F2]/30 focus:border-[#1877F2]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-[#111318]">Password</label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setForgotMode(true);
                        setError(null);
                        setInfoNotice(null);
                      }}
                      className="text-xs font-medium text-[#1877F2] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1877F2]/30 focus:border-[#1877F2]"
                />
              </div>

              {config?.superAdminBootstrapAvailable && !config.superAdminExists && (
                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F5F7FA] border border-[#E5E7EB] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={claimSuperAdmin}
                    onChange={(e) => setClaimSuperAdmin(e.target.checked)}
                    className="mt-0.5 rounded border-[#E5E7EB] text-[#1877F2]"
                  />
                  <span className="text-xs text-[#111318]">
                    <strong>First-run setup:</strong>{' '}
                    {mode === 'register'
                      ? 'Claim the initial Super Administrator role when creating the allow-listed owner account.'
                      : 'Claim the initial Super Administrator role after signing in to the allow-listed owner account.'}{' '}
                    This option locks once claimed.
                  </span>
                </label>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] disabled:opacity-50 rounded-lg transition-colors"
              >
                {submitting ? 'Please wait...' : mode === 'signin' ? 'Sign In' : 'Create Account'}
              </button>
            </form>
          )}

          <div className="mt-6 text-center text-sm text-[#697386]">
            {mode === 'signin' ? (
              <>
                New to DEVBUILD?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className="font-semibold text-[#1877F2] hover:underline"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                  }}
                  className="font-semibold text-[#1877F2] hover:underline"
                >
                  Sign in
                </button>
              </>
            )}
          </div>

          <p className="mt-6 text-center text-xs text-[#697386]">
            By continuing, you agree to our{' '}
            <Link to="/terms" className="underline">
              Terms
            </Link>{' '}
            and{' '}
            <Link to="/privacy" className="underline">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </div>
    </PublicLayout>
  );
}

export function OAuthCallbackPage() {
  const [params] = useSearchParams();
  const { refreshUser, setUser } = useAuth();
  const navigate = useNavigate();
  const processedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('Completing Google authentication...');

  useEffect(() => {
    // Prevent duplicate PKCE code exchanges under StrictMode or re-renders
    if (processedRef.current) return;
    processedRef.current = true;

    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const oauthErr =
      params.get('error_description') ||
      params.get('error') ||
      hashParams.get('error_description') ||
      hashParams.get('error');

    if (oauthErr) {
      window.history.replaceState({}, document.title, '/auth/callback');
      setError(mapOAuthError(oauthErr) || 'Google authentication failed.');
      return;
    }

    const code = params.get('code');
    const state = params.get('state');
    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    const flowType = params.get('type') || hashParams.get('type');

    const storedNext = sessionStorage.getItem('devbuild_auth_next') || '';
    const rawNext = params.get('next') || storedNext;
    const safeNext = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '';

    const routeByUserState = (hydrated: AuthenticatedUser) => {
      if (hydrated.accountState === 'suspended') {
        setError(
          'Your DEVBUILD account is currently suspended. Protected community features are disabled.',
        );
        return;
      }
      if (hydrated.accountState === 'deactivated') {
        setError(
          'Your DEVBUILD account has been deactivated. Contact platform administrators if you wish to restore access.',
        );
        return;
      }
      sessionStorage.removeItem('devbuild_auth_next');
      if (hydrated.accountState === 'active') {
        navigate(safeNext || '/app/dashboard', { replace: true });
      } else {
        navigate('/onboarding', { replace: true });
      }
    };

    const run = async () => {
      if (isSupabaseConfigured && supabase) {
        if (code) {
          setStatusMessage('Verifying authorization code...');
          // Immediately clear sensitive code from browser URL before async exchange
          window.history.replaceState({}, document.title, '/auth/callback');
          const { error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeErr) {
            setError(mapOAuthError(exchangeErr.message) || 'Failed to exchange authorization code.');
            return;
          }
        } else if (accessToken && refreshToken) {
          setStatusMessage('Establishing session...');
          window.history.replaceState({}, document.title, '/auth/callback');
          const { error: setErr } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (setErr) {
            setError(mapOAuthError(setErr.message) || 'Failed to establish authentication session.');
            return;
          }
        }

        const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
        if (sessionErr || !sessionData.session?.user || !sessionData.session.access_token) {
          setError('No active authentication session was returned. Please try signing in again.');
          return;
        }

        // Sync verified Google OAuth Supabase JWT into the server HttpOnly session cookie
        // before invoking any protected routes (like claim-super-admin or /admin/super).
        try {
          await apiFetch<{ user: AuthenticatedUser }>('/api/auth/session', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${sessionData.session.access_token}`,
            },
            body: '{}',
          });
        } catch (syncErr) {
          setError(
            syncErr instanceof Error
              ? syncErr.message
              : 'Unable to establish your server session after Google sign-in. Please try again.',
          );
          return;
        }

        if (flowType === 'recovery') {
          setStatusMessage('Redirecting to password reset...');
          navigate('/auth/reset-password', { replace: true });
          return;
        }

        await claimSuperAdminIfRequested();

        setStatusMessage('Loading your DEVBUILD profile...');
        const hydrated = await refreshUser();
        if (!hydrated) {
          setError('Unable to load your DEVBUILD profile after authentication. Please sign in again.');
          return;
        }
        setUser(hydrated);
        routeByUserState(hydrated);
        return;
      }

      if (!code) {
        setError('Missing authorization code from Google.');
        return;
      }

      window.history.replaceState({}, document.title, '/auth/callback');
      const res = await apiFetch<{ user: AuthenticatedUser }>('/api/auth/google/callback', {
        method: 'POST',
        body: JSON.stringify({ code, state }),
      });
      await claimSuperAdminIfRequested();
      const refreshed = await refreshUser();
      routeByUserState(refreshed || res.user);
    };

    run().catch((err: Error) => {
      setError(mapOAuthError(err.message) || 'Unable to complete Google authentication.');
    });
  }, [params, refreshUser, setUser, navigate]);

  return (
    <PublicLayout>
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E5E7EB] rounded-xl p-8 text-center">
          {error ? (
            <>
              <ErrorBanner message={error} />
              <div className="mt-5 flex items-center justify-center gap-4 text-sm">
                <Link to="/auth/sign-in" className="font-semibold text-[#1877F2] hover:underline">
                  Return to Sign In
                </Link>
                <Link to="/" className="font-medium text-[#697386] hover:text-[#111318]">
                  Home
                </Link>
              </div>
            </>
          ) : (
            <p className="text-sm text-[#697386]">{statusMessage}</p>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}

export function ResetPasswordPage() {
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!isSupabaseConfigured || !supabase) {
        if (active) {
          setError('Supabase Auth is not configured on this environment.');
          setReady(true);
        }
        return;
      }

      const code = params.get('code');
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');

      if (code) {
        window.history.replaceState({}, document.title, '/auth/reset-password');
        const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
        if (exErr && active) {
          setError(mapOAuthError(exErr.message) || 'This password reset link is invalid or has expired.');
          setReady(true);
          return;
        }
      } else if (accessToken && refreshToken) {
        window.history.replaceState({}, document.title, '/auth/reset-password');
        const { error: setErr } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (setErr && active) {
          setError(mapOAuthError(setErr.message) || 'This password reset link is invalid or has expired.');
          setReady(true);
          return;
        }
      }

      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        try {
          await apiFetch('/api/auth/session', {
            method: 'POST',
            headers: { Authorization: `Bearer ${data.session.access_token}` },
            body: '{}',
          });
        } catch {
          // continue; password update uses the verified recovery session directly
        }
        if (active) setHasSession(true);
      } else if (active) {
        setError('Your password reset link is missing or expired. Request a new reset link from the Sign In page.');
      }
      if (active) setReady(true);
    };

    void init();
    return () => {
      active = false;
    };
  }, [params]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
    if (!supabase) {
      setError('Supabase Auth is not configured.');
      return;
    }

    setBusy(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updateErr) {
        setError(updateErr.message);
        return;
      }
      const { data: refreshed } = await supabase.auth.getSession();
      if (refreshed.session?.access_token) {
        await apiFetch('/api/auth/session', {
          method: 'POST',
          headers: { Authorization: `Bearer ${refreshed.session.access_token}` },
          body: '{}',
        }).catch(() => undefined);
      }
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Your password has been updated. Redirecting you to your dashboard...');
      const hydrated = await refreshUser();
      window.setTimeout(() => {
        if (hydrated?.role === 'super_admin') navigate('/admin/super', { replace: true });
        else if (hydrated?.accountState === 'active') navigate('/app/dashboard', { replace: true });
        else navigate('/auth/sign-in', { replace: true });
      }, 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update your password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="min-h-[calc(100vh-14rem)] flex items-center justify-center px-4 py-12 bg-[#F5F7FA]">
        <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 shadow-xs space-y-5">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-[#111318]">Set a new password</h1>
            <p className="mt-2 text-sm text-[#697386]">Choose a strong password (at least 8 characters) for your DEVBUILD account.</p>
          </div>
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          {success && (
            <div className="p-3.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46]">
              {success}
            </div>
          )}
          {!ready ? (
            <p className="text-center text-sm text-[#697386]">Verifying your reset link...</p>
          ) : hasSession && !success ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#111318] mb-1.5">New Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1877F2]/30 focus:border-[#1877F2]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111318] mb-1.5">Confirm New Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat new password"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1877F2]/30 focus:border-[#1877F2]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] disabled:opacity-50 rounded-lg transition-colors"
              >
                {busy ? 'Updating password...' : 'Update Password'}
              </button>
            </form>
          ) : null}
          <div className="text-center">
            <Link to="/auth/sign-in" className="text-xs font-semibold text-[#1877F2] hover:underline">
              Return to Sign In
            </Link>
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}

