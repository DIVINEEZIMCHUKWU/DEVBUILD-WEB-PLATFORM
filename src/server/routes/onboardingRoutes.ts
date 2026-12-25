import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import { findOrCreateCustomInstitution, requireSupabaseAdmin, uid } from '../helpers.ts';
import { getHydratedUser, requireAuth, sanitizeUrl, type AuthedRequest } from '../auth.ts';
import { createSupabaseServerAdminClient, createSupabaseServerUserClient } from '../supabase.ts';
import { avatarStoragePathFromUrl, deletePrivateAvatar, readPrivateAvatar, uploadPrivateAvatar } from '../avatarStorage.ts';
import { CURRENT_POLICY_VERSIONS } from '../../shared/types.ts';
import { OTHER_INSTITUTION_VALUE } from '../../shared/nigerianInstitutions.ts';

const router = Router();

function formatZodError(error: z.ZodError, fallback: string): string {
  const first = error.issues[0];
  if (!first) return fallback;
  const field = first.path.join('.');
  return field ? `${field}: ${first.message}` : first.message;
}

function requireOnboardingAccess(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (req.authUser?.accountState === 'suspended') {
      res.status(403).json({
        error: 'Your account is currently suspended. Onboarding and community actions are disabled.',
        code: 'ACCOUNT_SUSPENDED',
      });
      return;
    }
    if (req.authUser?.accountState === 'deactivated') {
      res.status(403).json({
        error: 'Your account has been deactivated.',
        code: 'ACCOUNT_DEACTIVATED',
      });
      return;
    }
    next();
  });
}

/**
 * Syncs permitted non-privileged profile fields to Supabase `public.profiles`
 * using the request-scoped user client so PostgreSQL RLS (`auth.uid() = user_id`)
 * and `protect_profile_restricted_fields()` remain enforced.
 */
async function syncSupabaseProfileFields(
  req: AuthedRequest,
  patch: Record<string, unknown>,
  minOnboardingStep?: number,
): Promise<{ ok: boolean; error?: string }> {
  if (!req.supabaseAccessToken || !req.supabaseUser) return { ok: true };
  const userSb = createSupabaseServerUserClient(req.supabaseAccessToken);
  if (!userSb) return { ok: true };

  const updatePayload: Record<string, unknown> = { ...patch };
  if (minOnboardingStep !== undefined) {
    const { data: currentRow } = await userSb
      .from('profiles')
      .select('onboarding_step')
      .eq('user_id', req.supabaseUser.id)
      .maybeSingle();
    const currentStep = Number(currentRow?.onboarding_step || 1);
    updatePayload.onboarding_step = Math.max(currentStep, minOnboardingStep);
  }

  const { error } = await userSb
    .from('profiles')
    .update(updatePayload)
    .eq('user_id', req.supabaseUser.id);

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

// Validated image upload (profile photo / project cover / showcase image)
const uploadSchema = z.object({
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  dataBase64: z.string().min(10).max(2_800_000), // ~2MB limit
  purpose: z.enum(['avatar', 'project_cover', 'showcase']).default('avatar'),
});

function imageBytesMatchMime(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimeType === 'image/png') return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === 'image/webp') return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  return false;
}

router.post('/uploads/image', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid image. Use PNG, JPEG, or WebP under 2MB.' });
    return;
  }
  const buffer = Buffer.from(parsed.data.dataBase64, 'base64');
  if (buffer.length > 2 * 1024 * 1024) {
    res.status(400).json({ error: 'File size exceeds 2MB limit.' });
    return;
  }
  if (!imageBytesMatchMime(buffer, parsed.data.mimeType)) {
    res.status(400).json({ error: 'The file contents do not match the selected image type.' });
    return;
  }

  if (parsed.data.purpose === 'avatar') {
    try {
      const url = await uploadPrivateAvatar(req.authUser!.id, buffer, parsed.data.mimeType);
      res.status(201).json({ url });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Avatar upload failed.';
      const notConfigured = message.includes('not configured');
      res.status(notConfigured ? 503 : 502).json({ error: message });
    }
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const assetId = uid();
  const { error } = await adminSb.from('uploaded_assets').insert({
    id: assetId,
    owner_id: req.authUser!.id,
    mime_type: parsed.data.mimeType,
    data_base64: parsed.data.dataBase64,
    size_bytes: buffer.length,
    purpose: parsed.data.purpose,
  });
  if (error) {
    console.error('[DEVBUILD Upload] Supabase insert failed:', error.message);
    res.status(500).json({ error: 'Unable to save uploaded image.' });
    return;
  }

  res.status(201).json({ url: `/api/uploads/${assetId}` });
});

router.get('/storage/avatar/:userId/:fileName', requireAuth, async (req: AuthedRequest, res) => {
  const viewer = req.authUser!;
  const ownerId = String(req.params.userId || '');
  const fileName = String(req.params.fileName || '');
  const path = avatarStoragePathFromUrl(`/api/storage/avatar/${encodeURIComponent(ownerId)}/${encodeURIComponent(fileName)}`);
  if (!path) {
    res.status(404).json({ error: 'Avatar not found.' });
    return;
  }

  const adminSb = createSupabaseServerAdminClient();
  let ownerState: string | null = null;
  let isBlocked = false;
  if (!adminSb) {
    res.status(503).json({ error: 'Database service (Supabase) is not configured.' });
    return;
  }
  const [{ data: sbOwner }, { data: sbBlocked }] = await Promise.all([
    adminSb.from('profiles').select('account_state').eq('user_id', ownerId).maybeSingle(),
    viewer.id !== ownerId
      ? adminSb
          .from('blocked_users')
          .select('blocker_id')
          .or(`and(blocker_id.eq.${viewer.id},blocked_id.eq.${ownerId}),and(blocker_id.eq.${ownerId},blocked_id.eq.${viewer.id})`)
          .limit(1)
      : Promise.resolve({ data: [] }),
  ]);
  if (sbOwner) {
    ownerState = String(sbOwner.account_state);
    isBlocked = Boolean(sbBlocked && sbBlocked.length > 0);
  }
  if (!ownerState || isBlocked || (viewer.id !== ownerId && (viewer.accountState !== 'active' || ownerState !== 'active'))) {
    res.status(404).json({ error: 'Avatar not found.' });
    return;
  }

  const image = await readPrivateAvatar(path);
  if (!image) {
    res.status(404).json({ error: 'Avatar not found.' });
    return;
  }
  res.setHeader('Content-Type', image.mimeType);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(image.buffer);
});

router.delete('/uploads/avatar', requireAuth, async (req: AuthedRequest, res) => {
  const url = typeof req.body?.url === 'string' ? req.body.url : '';
  const path = avatarStoragePathFromUrl(url, req.authUser!.id);
  if (!path) {
    res.status(400).json({ error: 'The avatar URL does not belong to your account.' });
    return;
  }
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: profile } = await adminSb
    .from('profiles')
    .select('avatar_url')
    .eq('user_id', req.authUser!.id)
    .maybeSingle();
  if (profile?.avatar_url === url) {
    res.status(409).json({ error: 'Save a different profile photo before removing the current one.' });
    return;
  }
  const deleted = await deletePrivateAvatar(url, req.authUser!.id);
  if (!deleted) {
    res.status(502).json({ error: 'Could not remove the uploaded avatar. Please retry.' });
    return;
  }
  res.json({ ok: true });
});

router.get('/uploads/:id', async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: row } = await adminSb
    .from('uploaded_assets')
    .select('mime_type, data_base64, purpose')
    .eq('id', req.params.id)
    .maybeSingle();

  if (!row) {
    res.status(404).json({ error: 'Asset not found.' });
    return;
  }

  // Private avatars/project covers require authenticated session unless used in approved showcase
  if (row.purpose !== 'showcase' && !req.authUser) {
    res.status(401).json({ error: 'Authentication required to view private media.' });
    return;
  }

  const buffer = Buffer.from(String(row.data_base64), 'base64');
  res.setHeader('Content-Type', String(row.mime_type));
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.send(buffer);
});

// Step 1: Personal information
const personalSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(100),
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters.').max(60),
  avatarUrl: z.string().max(500).nullable().optional(),
  country: z.string().trim().min(2, 'Please enter your country.').max(80),
  city: z.string().trim().min(2, 'Please enter your city or location.').max(80),
  bio: z.string().trim().min(10, 'Professional biography must be at least 10 characters.').max(1000),
});

router.post('/onboarding/personal', requireOnboardingAccess, async (req: AuthedRequest, res) => {
  const parsed = personalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: formatZodError(parsed.error, 'Please complete all required personal fields (bio min 10 characters).'),
      code: 'VALIDATION_ERROR',
    });
    return;
  }
  const userId = req.authUser!.id;
  const suppliedAvatar = parsed.data.avatarUrl;
  let avatar: string | null | undefined;
  if (suppliedAvatar === undefined) {
    avatar = undefined;
  } else if (suppliedAvatar === null || suppliedAvatar === '') {
    avatar = null;
  } else if (avatarStoragePathFromUrl(suppliedAvatar, userId)) {
    avatar = suppliedAvatar;
  } else if (suppliedAvatar.startsWith('/api/storage/avatar/')) {
    res.status(400).json({ error: 'Avatar storage paths must belong to your account.' });
    return;
  } else if (!suppliedAvatar.startsWith('/api/uploads/')) {
    avatar = sanitizeUrl(suppliedAvatar) || null;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  if (suppliedAvatar && suppliedAvatar.startsWith('/api/uploads/')) {
    const assetId = suppliedAvatar.slice('/api/uploads/'.length);
    const { data: asset } = await adminSb
      .from('uploaded_assets')
      .select('owner_id, purpose')
      .eq('id', assetId)
      .maybeSingle();
    if (!asset || String(asset.owner_id) !== userId || String(asset.purpose) !== 'avatar') {
      res.status(400).json({ error: 'The uploaded avatar does not belong to your account.' });
      return;
    }
    avatar = suppliedAvatar;
  }

  const { data: prevProf } = await adminSb
    .from('profiles')
    .select('avatar_url')
    .eq('user_id', userId)
    .maybeSingle();
  const previousAvatar = (prevProf?.avatar_url as string | null) ?? null;

  const sbPatch: Record<string, unknown> = {
    full_name: parsed.data.fullName,
    display_name: parsed.data.displayName,
    country: parsed.data.country,
    city: parsed.data.city,
    bio: parsed.data.bio,
  };
  if (avatar !== undefined) sbPatch.avatar_url = avatar;

  const sbSync = await syncSupabaseProfileFields(req, sbPatch, 2);
  if (!sbSync.ok) {
    res.status(400).json({
      error: `Could not save your profile to Supabase: ${sbSync.error}`,
      code: 'PROFILE_UPDATE_FAILED',
    });
    return;
  }

  if (avatar !== undefined && previousAvatar && previousAvatar !== avatar) {
    const deleted = await deletePrivateAvatar(previousAvatar, userId);
    if (!deleted && avatarStoragePathFromUrl(previousAvatar, userId)) {
      console.warn('[DEVBUILD] Replaced avatar cleanup was unsuccessful.');
    }
  }

  res.json({
    user: await getHydratedUser(userId, {
      email: req.authUser!.email,
      authProvider: req.authUser!.authProvider,
      accessToken: req.supabaseAccessToken,
    }),
  });
});

// Step 2: Academic and professional information
const academicSchema = z.object({
  isIndependent: z.boolean(),
  institutionId: z.string().nullable().optional(),
  customInstitutionName: z.string().trim().max(160).optional().default(''),
  programmeId: z.string().nullable().optional(),
  academicLevel: z.string().max(60).optional().default(''),
  experienceLevel: z.string().min(2).max(80),
  specialisation: z.string().min(2).max(100),
  areasOfInterest: z.array(z.string()).min(1).max(15),
  institutionalEmail: z.string().email().optional().or(z.literal('')),
});

router.post('/onboarding/academic', requireOnboardingAccess, async (req: AuthedRequest, res) => {
  const parsed = academicSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: formatZodError(parsed.error, 'Please complete your professional level, specialisation, and areas of interest.'),
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  const userId = req.authUser!.id;
  const isIndependent = parsed.data.isIndependent;
  const rawInstId = parsed.data.institutionId?.trim() || '';
  const customSchool = parsed.data.customInstitutionName.trim();
  const wantsCustomSchool =
    !isIndependent && (rawInstId === OTHER_INSTITUTION_VALUE || (!rawInstId && customSchool.length > 0));

  if (wantsCustomSchool && customSchool.length < 2) {
    res.status(400).json({
      error: 'Please enter the name of your school or institution (at least 2 characters).',
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  let institutionId: string | null = null;
  if (!isIndependent) {
    if (wantsCustomSchool) {
      institutionId = (await findOrCreateCustomInstitution(customSchool)).id;
    } else if (rawInstId) {
      const { data: existingInst } = await adminSb
        .from('institutions')
        .select('id')
        .eq('id', rawInstId)
        .maybeSingle();
      if (!existingInst) {
        res.status(400).json({
          error: 'Selected institution could not be found. Please choose from the list or enter your school name.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      institutionId = String(existingInst.id);
    }
  }
  const programmeId = isIndependent || wantsCustomSchool ? null : parsed.data.programmeId || null;

  const sbSync = await syncSupabaseProfileFields(
    req,
    {
      is_independent: isIndependent,
      institution_id: institutionId,
      programme_id: programmeId,
      academic_level: isIndependent ? '' : parsed.data.academicLevel || '',
      experience_level: parsed.data.experienceLevel,
      specialisation: parsed.data.specialisation.trim(),
      areas_of_interest: parsed.data.areasOfInterest,
    },
    3,
  );
  if (!sbSync.ok) {
    res.status(400).json({
      error: `Could not save your background details to Supabase: ${sbSync.error}`,
      code: 'PROFILE_UPDATE_FAILED',
    });
    return;
  }

  if (institutionId && parsed.data.institutionalEmail) {
    const { data: inst } = await adminSb
      .from('institutions')
      .select('verification_domain, verification_method')
      .eq('id', institutionId)
      .maybeSingle();

    const emailDomain = parsed.data.institutionalEmail.split('@')[1]?.toLowerCase() || '';
    const autoApproved = Boolean(
      inst?.verification_method === 'email_domain' &&
        inst.verification_domain &&
        emailDomain.endsWith(String(inst.verification_domain).toLowerCase()),
    );

    await adminSb.from('institution_verifications').insert({
      id: uid(),
      user_id: userId,
      institution_id: institutionId,
      institutional_email: parsed.data.institutionalEmail.toLowerCase(),
      status: autoApproved ? 'verified' : 'pending',
    });
    if (autoApproved) {
      await adminSb
        .from('profiles')
        .update({ institution_verified: true, updated_at: new Date().toISOString() })
        .eq('user_id', userId);
    }
  }

  res.json({
    user: await getHydratedUser(userId, {
      email: req.authUser!.email,
      authProvider: req.authUser!.authProvider,
      accessToken: req.supabaseAccessToken,
    }),
  });
});

// Step 3: Developer skills & links
const skillsSchema = z.object({
  skills: z
    .array(
      z.object({
        skillId: z.string(),
        proficiency: z.enum(['Beginner', 'Intermediate', 'Advanced', 'Expert']),
        experienceType: z.enum(['practical', 'learning']),
      }),
    )
    .min(1, 'Select at least one technical skill'),
  githubUrl: z.string().max(300).optional().default(''),
  linkedinUrl: z.string().max(300).optional().default(''),
  portfolioUrl: z.string().max(300).optional().default(''),
});

router.post('/onboarding/skills', requireOnboardingAccess, async (req: AuthedRequest, res) => {
  const parsed = skillsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: formatZodError(parsed.error, 'Select at least one technical skill with proficiency.'),
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  const userId = req.authUser!.id;
  const safeGithub = sanitizeUrl(parsed.data.githubUrl);
  const safeLinkedin = sanitizeUrl(parsed.data.linkedinUrl);
  const safePortfolio = sanitizeUrl(parsed.data.portfolioUrl);

  const sbSync = await syncSupabaseProfileFields(
    req,
    {
      github_url: safeGithub,
      linkedin_url: safeLinkedin,
      portfolio_url: safePortfolio,
    },
    4,
  );
  if (!sbSync.ok) {
    res.status(400).json({
      error: `Could not save your developer links to Supabase: ${sbSync.error}`,
      code: 'PROFILE_UPDATE_FAILED',
    });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const validSkills = parsed.data.skills.filter((s) => uuidRe.test(s.skillId));
  if (validSkills.length > 0) {
    await adminSb.from('profile_skills').delete().eq('user_id', userId);
    const { error } = await adminSb.from('profile_skills').insert(
      validSkills.map((s) => ({
        user_id: userId,
        skill_id: s.skillId,
        proficiency: s.proficiency,
        experience_type: s.experienceType,
      })),
    );
    if (error) {
      res.status(500).json({ error: `Could not save your skills: ${error.message}` });
      return;
    }
  }

  res.json({
    user: await getHydratedUser(userId, {
      email: req.authUser!.email,
      authProvider: req.authUser!.authProvider,
      accessToken: req.supabaseAccessToken,
    }),
  });
});

// Suggest new skill to admins
const suggestSkillSchema = z.object({
  name: z.string().min(2).max(80),
  categoryId: z.string().optional(),
  reason: z.string().max(300).optional().default(''),
});

router.post('/skills/suggest', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = suggestSkillSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid skill name.' });
    return;
  }
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data, error } = await adminSb
    .from('suggested_skills')
    .insert({
      user_id: req.authUser!.id,
      name: parsed.data.name.trim(),
      category_id: parsed.data.categoryId || null,
      reason: parsed.data.reason.trim(),
    })
    .select('id')
    .single();
  if (error || !data?.id) {
    res.status(500).json({ error: 'Unable to submit skill suggestion right now.' });
    return;
  }
  res.status(201).json({ id: data.id, status: 'pending' });
});

// Step 4: Collaboration preferences & Community agreement -> Completes onboarding
const collaborationSchema = z.object({
  preferredCategories: z.array(z.string()).min(1),
  availability: z.string().min(2).max(80),
  collaborationArrangement: z.string().min(2).max(80),
  projectIntent: z.enum(['join', 'lead', 'both']),
  professionalInterests: z.array(z.string()).min(1),
  acceptTerms: z.literal(true),
  acceptPrivacy: z.literal(true),
  acceptGuidelines: z.literal(true),
});

router.post('/onboarding/complete', requireOnboardingAccess, async (req: AuthedRequest, res) => {
  const parsed = collaborationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: formatZodError(
        parsed.error,
        'Please complete collaboration preferences and accept Terms, Privacy Policy, and Community Guidelines.',
      ),
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  const userId = req.authUser!.id;
  // Verify previous steps are genuinely completed in DB (prevent API bypass!)
  let profile: Record<string, string> | undefined;
  let skillCount = 0;

  const adminSb = createSupabaseServerAdminClient();
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (adminSb && req.supabaseUser && uuidRe.test(userId)) {
    const [profRes, skillRes] = await Promise.all([
      adminSb
        .from('profiles')
        .select('full_name, display_name, bio, country, city, experience_level')
        .eq('user_id', userId)
        .maybeSingle(),
      adminSb
        .from('profile_skills')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId),
    ]);
    if (!profRes.error && profRes.data) {
      profile = {
        full_name: String(profRes.data.full_name || ''),
        display_name: String(profRes.data.display_name || ''),
        bio: String(profRes.data.bio || ''),
        country: String(profRes.data.country || ''),
        city: String(profRes.data.city || ''),
        experience_level: String(profRes.data.experience_level || ''),
      };
    }
    if (!skillRes.error && typeof skillRes.count === 'number') {
      skillCount = skillRes.count;
    }
  }

  if (!adminSb) {
    res.status(503).json({ error: 'Database service (Supabase) is not configured.' });
    return;
  }

  if (!profile?.full_name || !profile.bio || !profile.experience_level || skillCount < 1) {
    res.status(400).json({
      error: 'Previous onboarding steps (personal info, background, and at least one skill) must be completed first.',
      code: 'ONBOARDING_PREREQUISITE_MISSING',
    });
    return;
  }

  const now = new Date().toISOString();

  // Complete onboarding atomically in Supabase when authenticated via Supabase Auth
  if (req.supabaseAccessToken && req.supabaseUser) {
    const userSb = createSupabaseServerUserClient(req.supabaseAccessToken);
    if (!userSb) {
      res.status(503).json({
        error: 'Unable to initialize Supabase client for onboarding completion.',
        code: 'SUPABASE_UNAVAILABLE',
      });
      return;
    }

    // 1. Primary path: SECURITY DEFINER RPC validates caller identity (auth.uid()),
    //    blocks suspended/deactivated accounts, checks Personal Identity + Background +
    //    Collaboration fields, records policy acceptances, and activates atomically.
    const { error: rpcErr } = await userSb.rpc('complete_onboarding', {
      p_preferred_categories: parsed.data.preferredCategories,
      p_availability: parsed.data.availability,
      p_collaboration_arrangement: parsed.data.collaborationArrangement,
      p_project_intent: parsed.data.projectIntent,
      p_professional_interests: parsed.data.professionalInterests,
      p_terms_version: CURRENT_POLICY_VERSIONS.terms,
      p_privacy_version: CURRENT_POLICY_VERSIONS.privacy,
      p_guidelines_version: CURRENT_POLICY_VERSIONS.guidelines,
    });

    if (rpcErr) {
      const rpcMissing =
        rpcErr.code === 'PGRST202' ||
        rpcErr.code === '42883' ||
        rpcErr.message.includes('complete_onboarding');

      if (!rpcMissing) {
        const status =
          rpcErr.code === '42501' ? 403 : rpcErr.code === '28000' ? 401 : 400;
        res.status(status).json({
          error: rpcErr.message || 'Could not complete onboarding.',
          code: rpcErr.code === '42501' ? 'ACTIVATION_FORBIDDEN' : 'ACTIVATION_FAILED',
        });
        return;
      }

      // 2. Fallback only when 004_secure_onboarding_activation.sql hasn't been run yet:
      //    Save permitted preferences under user RLS first, verify state, then activate via service_role.
      const sbPrefSync = await syncSupabaseProfileFields(
        req,
        {
          preferred_categories: parsed.data.preferredCategories,
          availability: parsed.data.availability,
          collaboration_arrangement: parsed.data.collaborationArrangement,
          project_intent: parsed.data.projectIntent,
          professional_interests: parsed.data.professionalInterests,
          terms_accepted_at: now,
          privacy_accepted_at: now,
          guidelines_accepted_at: now,
        },
        5,
      );
      if (!sbPrefSync.ok) {
        res.status(400).json({
          error: `Could not save your collaboration preferences to Supabase: ${sbPrefSync.error}`,
          code: 'PROFILE_UPDATE_FAILED',
        });
        return;
      }

      const { error: policyErr } = await userSb.from('policy_acceptances').upsert(
        [
          { user_id: req.supabaseUser.id, policy_type: 'terms', policy_version: CURRENT_POLICY_VERSIONS.terms, accepted_at: now },
          { user_id: req.supabaseUser.id, policy_type: 'privacy', policy_version: CURRENT_POLICY_VERSIONS.privacy, accepted_at: now },
          { user_id: req.supabaseUser.id, policy_type: 'guidelines', policy_version: CURRENT_POLICY_VERSIONS.guidelines, accepted_at: now },
        ],
        { onConflict: 'user_id,policy_type,policy_version', ignoreDuplicates: true },
      );
      if (policyErr) {
        res.status(400).json({
          error: `Could not record your policy acceptance in Supabase: ${policyErr.message}`,
          code: 'POLICY_ACCEPTANCE_FAILED',
        });
        return;
      }

      // Re-check current account_state under caller's RLS before any admin-key activation
      const { data: currentSbProfile, error: readErr } = await userSb
        .from('profiles')
        .select('account_state')
        .eq('user_id', req.supabaseUser.id)
        .maybeSingle();

      if (readErr || !currentSbProfile) {
        res.status(400).json({
          error: 'Could not verify your Supabase profile status before activation.',
          code: 'PROFILE_LOOKUP_FAILED',
        });
        return;
      }

      if (
        currentSbProfile.account_state === 'suspended' ||
        currentSbProfile.account_state === 'deactivated'
      ) {
        res.status(403).json({
          error: 'Your account cannot be activated because it is suspended or deactivated.',
          code: 'ACTIVATION_FORBIDDEN',
        });
        return;
      }

      const sbAdmin = createSupabaseServerAdminClient();
      if (!sbAdmin) {
        res.status(503).json({
          error:
            'Database activation function is not installed yet. Run supabase/migrations/004_secure_onboarding_activation.sql in the Supabase SQL Editor to enable secure profile activation.',
          code: 'ACTIVATION_MIGRATION_REQUIRED',
        });
        return;
      }

      const { error: activateErr } = await sbAdmin
        .from('profiles')
        .update({ account_state: 'active', onboarding_step: 5 })
        .eq('user_id', req.supabaseUser.id)
        .in('account_state', ['registered', 'onboarding_incomplete', 'active']);

      if (activateErr) {
        const hint =
          activateErr.code === '42501' || activateErr.message.includes('permission denied')
            ? ' Run supabase/migrations/004_secure_onboarding_activation.sql in the Supabase SQL Editor to install the secure activation function and required service_role grants.'
            : '';
        res.status(500).json({
          error: `Could not activate your Supabase profile: ${activateErr.message}.${hint}`,
          code: 'ACTIVATION_FAILED',
        });
        return;
      }
    }
  }

  res.json({
    user: await getHydratedUser(userId, {
      email: req.authUser!.email,
      authProvider: req.authUser!.authProvider,
      accessToken: req.supabaseAccessToken,
    }),
    acceptedVersions: CURRENT_POLICY_VERSIONS,
  });
});

// Renewed acceptance endpoint for versioned policies
const acceptPolicySchema = z.object({
  policyType: z.enum(['terms', 'privacy', 'guidelines']),
  policyVersion: z.string().min(1).max(40),
});

router.post('/policies/accept', requireAuth, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const parsed = acceptPolicySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid policy acceptance payload.' });
    return;
  }
  const now = new Date().toISOString();
  const { error } = await adminSb.from('policy_acceptances').upsert(
    {
      user_id: req.authUser!.id,
      policy_type: parsed.data.policyType,
      policy_version: parsed.data.policyVersion,
      accepted_at: now,
    },
    { onConflict: 'user_id,policy_type,policy_version', ignoreDuplicates: true },
  );
  if (error) {
    res.status(500).json({ error: 'Unable to record policy acceptance.' });
    return;
  }
  res.json({ ok: true, acceptedAt: now });
});

export default router;
