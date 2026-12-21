import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-side Supabase helpers.
 * Supports SUPABASE_URL, NEXT_PUBLIC_SUPABASE_URL, or VITE_SUPABASE_URL.
 * SUPABASE_SERVICE_ROLE_KEY is read strictly on the server and never exposed to browsers.
 */
export function getSupabaseServerConfig() {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim();

  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  const configured = Boolean(
    url &&
      anonKey &&
      /^https?:\/\//i.test(url) &&
      !url.includes('MY_SUPABASE') &&
      !anonKey.includes('MY_SUPABASE'),
  );

  const hasValidServiceRole = Boolean(
    configured &&
      serviceRoleKey &&
      !serviceRoleKey.includes('MY_SUPABASE') &&
      serviceRoleKey !== anonKey,
  );

  return {
    url,
    anonKey,
    serviceRoleKey,
    configured,
    hasServiceRole: hasValidServiceRole,
  };
}

export function createSupabaseServerAdminClient(): SupabaseClient | null {
  const cfg = getSupabaseServerConfig();
  if (!cfg.hasServiceRole) return null;
  return createClient(cfg.url, cfg.serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createSupabaseServerAnonClient(): SupabaseClient | null {
  const cfg = getSupabaseServerConfig();
  if (!cfg.configured) return null;
  return createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Creates a request-scoped Supabase client acting strictly as the authenticated user
 * so PostgreSQL Row Level Security (RLS) policies remain enforced on every query/update.
 */
export function createSupabaseServerUserClient(accessToken: string): SupabaseClient | null {
  const cfg = getSupabaseServerConfig();
  if (!cfg.configured || !accessToken.trim()) return null;
  return createClient(cfg.url, cfg.anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken.trim()}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
