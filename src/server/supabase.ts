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

/**
 * Records an append-only audit event in Supabase `public.audit_logs` using the
 * server-side service_role client. Never throws so business actions remain resilient.
 */
export async function writeSupabaseAuditLog(
  actorId: string | null,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  try {
    const adminSb = createSupabaseServerAdminClient();
    if (!adminSb) return;
    await adminSb.from('audit_logs').insert({
      actor_id: actorId,
      action,
      target_type: targetType,
      target_id: targetId,
      metadata,
    });
  } catch {
    // Non-fatal fallback; caller may still log locally if needed.
  }
}

/**
 * Inserts a notification record in Supabase `public.notifications` strictly via
 * server-side service_role. Returns the created notification id or null.
 */
export async function createSupabaseNotification(params: {
  userId: string;
  type: string;
  title: string;
  body: string;
  linkUrl?: string;
}): Promise<string | null> {
  try {
    const adminSb = createSupabaseServerAdminClient();
    if (!adminSb) return null;
    const { data, error } = await adminSb
      .from('notifications')
      .insert({
        user_id: params.userId,
        type: params.type,
        title: params.title,
        body: params.body,
        link_url: params.linkUrl || '',
      })
      .select('id')
      .single();
    if (error || !data) return null;
    return String(data.id);
  } catch {
    return null;
  }
}

export function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v));
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map((v) => String(v)) : [];
    } catch {
      return [];
    }
  }
  return [];
}


