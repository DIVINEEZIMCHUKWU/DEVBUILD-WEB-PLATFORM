import type { User as SupabaseUser } from '@supabase/supabase-js';
import type { AccountState, AuthenticatedUser, PlatformRole, UserProfile } from '../shared/types';
import { supabase } from './supabase';

function buildDefaultUsername(authUser: SupabaseUser): string {
  const emailLocal = (authUser.email || 'dev').split('@')[0];
  const clean = emailLocal.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').slice(0, 18) || 'dev';
  const suffix = authUser.id.replace(/-/g, '').slice(0, 6).toLowerCase();
  return `${clean}_${suffix}`;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  return [];
}

/**
 * Resolves the authenticated Supabase user's profile from `public.profiles`.
 * If the profile row does not exist yet, safely creates the initial incomplete
 * profile using the authenticated user's real ID (never bypasses onboarding).
 */
export async function loadOrCreateSupabaseUser(authUser: SupabaseUser): Promise<AuthenticatedUser> {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }

  let { data: profileRow, error: profileErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', authUser.id)
    .maybeSingle();

  if (profileErr) {
    if (profileErr.code === 'PGRST205' || profileErr.message.includes("public.profiles")) {
      throw new Error(
        'Database setup required: table public.profiles is missing in Supabase. Run supabase/migrations/003_ensure_profiles_and_auth_schema.sql in the Supabase SQL Editor.',
      );
    }
    throw new Error(`Unable to load your profile: ${profileErr.message}`);
  }

  if (!profileRow) {
    const meta = authUser.user_metadata || {};
    const safeEmail = (authUser.email || `${authUser.id}@no-email.local`).trim().toLowerCase();
    const fullName = String(meta.full_name || meta.name || '').trim();
    const displayName =
      fullName || (authUser.email ? authUser.email.split('@')[0] : 'Developer');
    const avatarUrl =
      typeof meta.avatar_url === 'string'
        ? meta.avatar_url
        : typeof meta.picture === 'string'
          ? meta.picture
          : null;

    const { data: created, error: insertErr } = await supabase
      .from('profiles')
      .insert({
        user_id: authUser.id,
        email: safeEmail,
        username: buildDefaultUsername(authUser),
        full_name: fullName,
        display_name: displayName,
        avatar_url: avatarUrl,
        account_state: 'onboarding_incomplete',
        onboarding_step: 1,
        institution_verified: false,
      })
      .select('*')
      .single();

    if (insertErr) {
      // Handle rare concurrent insert race (e.g. DB trigger created the row moments earlier)
      const { data: retryRow, error: retryErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', authUser.id)
        .maybeSingle();

      if (retryErr || !retryRow) {
        throw new Error(`Unable to initialize your DevBuild profile: ${insertErr.message}`);
      }
      profileRow = retryRow;
    } else {
      profileRow = created;
    }
  }

  // Ensure settings row query does not block sign-in if RLS/table isn't provisioned yet
  const [roleResult, settingsResult] = await Promise.allSettled([
    supabase.from('user_roles').select('role').eq('user_id', authUser.id).maybeSingle(),
    supabase.from('user_settings').select('*').eq('user_id', authUser.id).maybeSingle(),
  ]);

  const role: PlatformRole =
    roleResult.status === 'fulfilled' && roleResult.value.data?.role
      ? (roleResult.value.data.role as PlatformRole)
      : 'member';

  const settings =
    settingsResult.status === 'fulfilled' ? settingsResult.value.data : null;

  const accountState: AccountState =
    (profileRow.account_state as AccountState) || 'onboarding_incomplete';

  const profile: UserProfile = {
    userId: String(profileRow.user_id),
    username: String(profileRow.username || buildDefaultUsername(authUser)),
    fullName: String(profileRow.full_name || ''),
    displayName: String(profileRow.display_name || ''),
    avatarUrl: (profileRow.avatar_url as string | null) ?? null,
    country: String(profileRow.country || ''),
    city: String(profileRow.city || ''),
    bio: String(profileRow.bio || ''),
    isIndependent: profileRow.is_independent === undefined ? true : Boolean(profileRow.is_independent),
    institutionId: (profileRow.institution_id as string | null) ?? null,
    institutionName: null,
    programmeId: (profileRow.programme_id as string | null) ?? null,
    programmeName: null,
    academicLevel: String(profileRow.academic_level || ''),
    experienceLevel: String(profileRow.experience_level || ''),
    specialisation: String(profileRow.specialisation || ''),
    areasOfInterest: asStringArray(profileRow.areas_of_interest),
    githubUrl: String(profileRow.github_url || ''),
    linkedinUrl: String(profileRow.linkedin_url || ''),
    portfolioUrl: String(profileRow.portfolio_url || ''),
    preferredCategories: asStringArray(profileRow.preferred_categories),
    availability: String(profileRow.availability || ''),
    collaborationArrangement: String(profileRow.collaboration_arrangement || ''),
    projectIntent: (profileRow.project_intent as 'join' | 'lead' | 'both') || 'both',
    professionalInterests: asStringArray(profileRow.professional_interests),
    achievements: asStringArray(profileRow.achievements),
    institutionVerified: Boolean(profileRow.institution_verified),
    verificationStatus: profileRow.institution_verified ? 'verified' : 'unverified',
    showLocation: settings?.show_location === undefined ? true : Boolean(settings.show_location),
    showInstitution: settings?.show_institution === undefined ? true : Boolean(settings.show_institution),
    showLinks: settings?.show_links === undefined ? true : Boolean(settings.show_links),
    allowDirectMessages:
      (settings?.allow_direct_messages as 'everyone' | 'connections_only') || 'everyone',
    skills: [],
    createdAt: String(profileRow.created_at || new Date().toISOString()),
  };

  const provider = authUser.app_metadata?.provider === 'google' ? 'google' : 'email';

  return {
    id: authUser.id,
    email: authUser.email || String(profileRow.email || ''),
    accountState,
    role,
    authProvider: provider,
    onboardingStep: Number(profileRow.onboarding_step || 1),
    profile,
  };
}
