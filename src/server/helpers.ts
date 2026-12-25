import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Response } from 'express';
import { buildInstitutionShortCode } from '../shared/nigerianInstitutions.ts';
import { createSupabaseServerAdminClient, writeSupabaseAuditLog } from './supabase.ts';

export function uid(): string {
  return crypto.randomUUID();
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/**
 * Returns a configured server-side Supabase service_role client,
 * or sends HTTP 503 if Supabase is not configured in this environment.
 */
export function requireSupabaseAdmin(res: Response): SupabaseClient | null {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) {
    res.status(503).json({
      error: 'Database service (Supabase) is not configured on the server.',
      code: 'SUPABASE_NOT_CONFIGURED',
    });
    return null;
  }
  return adminSb;
}

/**
 * Records an append-only audit log entry directly in Supabase `public.audit_logs`.
 * Fire-and-forget safe so business operations never fail if logging experiences a transient issue.
 */
export function recordAuditLog(
  actorId: string | null,
  action: string,
  targetType: string,
  targetId = '',
  metadata: Record<string, unknown> = {},
): void {
  void writeSupabaseAuditLog(actorId, action, targetType, targetId, metadata);
}

const NOTIFICATION_PREF_MAP: Record<string, string> = {
  connection_request: 'connections',
  connection_accepted: 'connections',
  direct_message: 'messages',
  group_message: 'messages',
  project_message: 'messages',
  application_update: 'projects',
  team_membership: 'projects',
  project_update: 'projects',
  task_assignment: 'tasks',
  task_update: 'tasks',
  milestone_deadline: 'tasks',
  discussion_reply: 'discussions',
  discussion_reaction: 'discussions',
  code_review_feedback: 'code_reviews',
  showcase_update: 'showcase',
  admin_notice: 'admin_notices',
};

/**
 * Inserts a notification record in Supabase `public.notifications`, respecting
 * `dedupe_key` and the recipient's `notification_preferences`.
 */
export async function createNotification(params: {
  userId: string;
  type: string;
  title: string;
  body: string;
  linkUrl?: string;
  dedupeKey?: string;
}): Promise<string | null> {
  try {
    const adminSb = createSupabaseServerAdminClient();
    if (!adminSb) return null;

    if (params.dedupeKey) {
      const { data: existing } = await adminSb
        .from('notifications')
        .select('id')
        .eq('user_id', params.userId)
        .eq('dedupe_key', params.dedupeKey)
        .maybeSingle();
      if (existing) return null;
    }

    const prefCol = NOTIFICATION_PREF_MAP[params.type];
    if (prefCol) {
      const { data: prefs } = await adminSb
        .from('notification_preferences')
        .select(prefCol)
        .eq('user_id', params.userId)
        .maybeSingle();
      const prefRecord = prefs as Record<string, unknown> | null;
      if (prefRecord && (prefRecord[prefCol] === false || prefRecord[prefCol] === 0)) {
        return null;
      }
    }

    const id = uid();
    const { data, error } = await adminSb
      .from('notifications')
      .insert({
        id,
        user_id: params.userId,
        type: params.type,
        title: params.title,
        body: params.body,
        link_url: params.linkUrl ?? '',
        dedupe_key: params.dedupeKey ?? null,
      })
      .select('id')
      .single();

    if (error || !data) return null;
    return String(data.id);
  } catch {
    return null;
  }
}

/**
 * Finds an existing institution by case-insensitive name in Supabase `public.institutions`,
 * or creates a new custom institution entry marked for admin-assisted verification.
 */
export async function findOrCreateCustomInstitution(rawName: string): Promise<{
  id: string;
  name: string;
  verification_domain: string | null;
  verification_method: string;
}> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) {
    throw new Error('Supabase is not configured on the server.');
  }

  const cleanName = rawName.trim().replace(/\s+/g, ' ');
  const { data: existing, error: fetchErr } = await adminSb
    .from('institutions')
    .select('id, name, verification_domain, verification_method')
    .ilike('name', cleanName)
    .limit(1)
    .maybeSingle();

  if (!fetchErr && existing) {
    return {
      id: String(existing.id),
      name: String(existing.name),
      verification_domain: (existing.verification_domain as string | null) ?? null,
      verification_method: String(existing.verification_method || 'admin_assisted'),
    };
  }

  const newId = uid();
  const shortCode = buildInstitutionShortCode(cleanName);
  const { data: inserted, error: insertErr } = await adminSb
    .from('institutions')
    .insert({
      id: newId,
      name: cleanName,
      short_code: shortCode,
      country: '',
      verification_domain: null,
      verification_method: 'admin_assisted',
      is_active: true,
    })
    .select('id, name, verification_domain, verification_method')
    .single();

  if (insertErr || !inserted) {
    const { data: retry } = await adminSb
      .from('institutions')
      .select('id, name, verification_domain, verification_method')
      .ilike('name', cleanName)
      .limit(1)
      .maybeSingle();
    if (retry) {
      return {
        id: String(retry.id),
        name: String(retry.name),
        verification_domain: (retry.verification_domain as string | null) ?? null,
        verification_method: String(retry.verification_method || 'admin_assisted'),
      };
    }
    throw new Error(insertErr?.message || 'Unable to save institution.');
  }

  return {
    id: String(inserted.id),
    name: String(inserted.name),
    verification_domain: (inserted.verification_domain as string | null) ?? null,
    verification_method: String(inserted.verification_method || 'admin_assisted'),
  };
}
