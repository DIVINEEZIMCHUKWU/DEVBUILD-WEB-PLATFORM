import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { AuthenticatedUser } from '../shared/types';
import { apiFetch, getSupabaseAccessToken } from './api';

import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { loadOrCreateSupabaseUser } from '../lib/supabaseProfile';

interface PlatformConfig {
  settings: Record<string, string>;
  flags: Record<string, boolean>;
  superAdminExists: boolean;
  googleOAuthConfigured: boolean;
  superAdminBootstrapAvailable?: boolean;
  supabaseConfigured?: boolean;
  policyVersions?: { terms: string; privacy: string; guidelines: string };
}

interface AuthContextValue {
  user: AuthenticatedUser | null;
  loading: boolean;
  config: PlatformConfig | null;
  unreadNotifications: number;
  refreshUser: () => Promise<AuthenticatedUser | null>;
  refreshConfig: () => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<AuthenticatedUser | null>>;
  signOut: () => Promise<void>;
  subscribeWs: (listener: (msg: { event: string; conversationId?: string; data?: unknown }) => void) => () => void;
  sendWs: (payload: unknown) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<PlatformConfig | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef<Set<(msg: { event: string; conversationId?: string; data?: unknown }) => void>>(
    new Set(),
  );

  const refreshConfig = useCallback(async () => {
    try {
      const data = await apiFetch<PlatformConfig>('/api/public/config');
      setConfig(data);
    } catch {
      // ignore transient error
    }
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const data = await apiFetch<{ unreadCount: number }>('/api/notifications');
      setUnreadNotifications(data.unreadCount);
    } catch {
      // Keep the last known count on a transient auth/network failure.
    }
  }, []);

  const hydrateSupabaseSessionUser = useCallback(
    async (authUser: Parameters<typeof loadOrCreateSupabaseUser>[0], accessToken?: string) => {
      const supabaseUser = await loadOrCreateSupabaseUser(authUser);
      try {
        const headers: HeadersInit | undefined = accessToken
          ? { Authorization: `Bearer ${accessToken}` }
          : undefined;
        // Sync verified Supabase JWT into the HttpOnly server session cookie and fetch
        // the authoritative server-hydrated user (including role).
        const response = await apiFetch<{ user: AuthenticatedUser | null }>('/api/auth/session', {
          method: 'POST',
          headers,
          body: '{}',
        });
        return response.user || supabaseUser;
      } catch {
        try {
          const fallback = await apiFetch<{ user: AuthenticatedUser | null }>('/api/auth/me');
          return fallback.user || supabaseUser;
        } catch {
          return supabaseUser;
        }
      }
    },
    [],
  );

  const refreshUser = useCallback(async () => {
    try {
      // 1. Check active Supabase Auth session first (source of truth when configured)
      if (isSupabaseConfigured && supabase) {
        const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
        if (!sessionErr && sessionData.session?.user) {
          const hydrated = await hydrateSupabaseSessionUser(
            sessionData.session.user,
            sessionData.session.access_token,
          );
          setUser(hydrated);
          return hydrated;
        }
      }

      // 2. Otherwise check existing server session (e.g. email/password or direct OAuth)
      const data = await apiFetch<{ user: AuthenticatedUser | null }>('/api/auth/me');
      setUser(data.user);
      return data.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [hydrateSupabaseSessionUser]);

  // Load the badge count whenever an authenticated active user becomes available,
  // including Supabase sign-in events that do not pass through refreshUser.
  useEffect(() => {
    if (!user || user.accountState !== 'active') {
      setUnreadNotifications(0);
      return;
    }
    void refreshUnreadCount();
  }, [user?.id, user?.accountState, refreshUnreadCount]);

  useEffect(() => {
    void refreshConfig();
    void refreshUser();

    if (!isSupabaseConfigured || !supabase) return;

    let disposed = false;
    let hydrationTimer: number | undefined;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        if (hydrationTimer !== undefined) window.clearTimeout(hydrationTimer);
        setUser(null);
        setUnreadNotifications(0);
        return;
      }
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') && session?.user) {
<<<<<<< HEAD
        // Supabase holds an auth lock while notifying listeners. Defer profile/API
        // hydration until after the callback returns so getSession and PostgREST
        // calls do not race the PKCE exchange or token refresh.
        if (hydrationTimer !== undefined) window.clearTimeout(hydrationTimer);
        hydrationTimer = window.setTimeout(() => {
          if (disposed) return;
          void hydrateSupabaseSessionUser(session.user)
            .then((sbUser) => {
              if (disposed) return;
              setUser(sbUser);
              setLoading(false);
            })
            .catch(() => {
              if (!disposed) setLoading(false);
            });
        }, 0);
=======
        void hydrateSupabaseSessionUser(session.user, session.access_token)
          .then((sbUser) => {
            setUser(sbUser);
            setLoading(false);
          })
          .catch(() => {
            setLoading(false);
          });
>>>>>>> 55d63e09b01ee486cf68d2e6287712fb2140e7ab
      }
    });

    return () => {
      disposed = true;
      if (hydrationTimer !== undefined) window.clearTimeout(hydrationTimer);
      listener.subscription.unsubscribe();
    };
  }, [refreshConfig, refreshUser, hydrateSupabaseSessionUser]);

  // Real-time WebSocket connection for active authenticated users
  useEffect(() => {
    if (!user || user.accountState !== 'active') {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let closed = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        void getSupabaseAccessToken().then((token) => {
          if (token && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'auth', token }));
          }
        });
      };

      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as {
            event: string;
            conversationId?: string;
            data?: unknown;
          };
          if (parsed.event === 'notification:new') {
            setUnreadNotifications((c) => c + 1);
          }
          for (const fn of listenersRef.current) {
            fn(parsed);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();

    // Multi-instance Supabase Realtime sync for RLS-protected notifications
    let notifChannel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (isSupabaseConfigured && supabase) {
      notifChannel = supabase
        .channel(`notifications:${user.id}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            setUnreadNotifications((c) => c + 1);
            for (const fn of listenersRef.current) {
              fn({ event: 'notification:new', data: payload.new });
            }
          },
        )
        .subscribe();
    }

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
      if (notifChannel && supabase) {
        void supabase.removeChannel(notifChannel);
      }
    };
  }, [user]);

  const signOut = useCallback(async () => {
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // ignore client sign-out error
      }
    }
    try {
      await apiFetch('/api/auth/sign-out', { method: 'POST' });
    } catch {
      // ignore if backend session already cleared
    }
    setUser(null);
    setUnreadNotifications(0);
  }, []);

  const subscribeWs = useCallback(
    (listener: (msg: { event: string; conversationId?: string; data?: unknown }) => void) => {
      listenersRef.current.add(listener);
      return () => {
        listenersRef.current.delete(listener);
      };
    },
    [],
  );

  const sendWs = useCallback((payload: unknown) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        config,
        unreadNotifications,
        refreshUser,
        refreshConfig,
        refreshUnreadCount,
        setUser,
        signOut,
        subscribeWs,
        sendWs,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
