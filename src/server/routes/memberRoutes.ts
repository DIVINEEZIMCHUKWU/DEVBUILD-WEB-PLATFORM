import { Router } from 'express';
import { z } from 'zod';
import { findOrCreateCustomInstitution, requireSupabaseAdmin } from '../helpers.ts';
import {
  getHydratedUser,
  requireActiveMember,
  sanitizeUrl,
  type AuthedRequest,
} from '../auth.ts';
import { broadcastToUser } from '../realtime.ts';
import {
  createSupabaseNotification,
  createSupabaseServerAdminClient,
  createSupabaseServerUserClient,
  toStringArray,
} from '../supabase.ts';
import { avatarStoragePathFromUrl, deletePrivateAvatar } from '../avatarStorage.ts';
import { OTHER_INSTITUTION_VALUE } from '../../shared/nigerianInstitutions.ts';

const router = Router();

async function notifyUser(params: {
  userId: string;
  type: string;
  title: string;
  body: string;
  linkUrl?: string;
  dedupeKey?: string;
}): Promise<void> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) return;
  const id = await createSupabaseNotification(params);
  if (id) {
    broadcastToUser(params.userId, 'notification:new', { id, type: params.type });
  }
}

// Personalized Member Dashboard
router.get('/dashboard', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const user = req.authUser!;

  const p = user.profile;
  const checks = [
    Boolean(p?.fullName),
    Boolean(p?.bio),
    Boolean(p?.avatarUrl),
    Boolean(p?.githubUrl || p?.portfolioUrl || p?.linkedinUrl),
    Boolean((p?.skills?.length ?? 0) >= 3),
    Boolean(p?.institutionVerified || p?.isIndependent),
  ];
  const profileCompletion = Math.round((checks.filter(Boolean).length / checks.length) * 100);

  try {
    const [
      myMemRes,
      allProjsRes,
      allMembersRes,
      tasksRes,
      milestonesRes,
      outAppsRes,
      inAppsRes,
      profilesRes,
      blocksRes,
      instsRes,
      convMemRes,
      discsRes,
      discCatsRes,
      discCommentsRes,
      notifsRes,
      unreadNotifRes,
    ] = await Promise.all([
      adminSb.from('project_members').select('project_id, role').eq('user_id', userId),
      adminSb
        .from('projects')
        .select('*')
        .eq('is_hidden', false)
        .order('updated_at', { ascending: false }),
      adminSb.from('project_members').select('project_id'),
      adminSb.from('tasks').select('*').neq('status', 'Completed'),
      adminSb.from('milestones').select('*').eq('is_completed', false).order('due_date', { ascending: true }),
      adminSb
        .from('project_applications')
        .select('id, project_id, status, preferred_role, created_at')
        .eq('applicant_id', userId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(5),
      adminSb
        .from('project_applications')
        .select('id, project_id, applicant_id, preferred_role, created_at')
        .eq('status', 'pending')
        .order('created_at', { ascending: false }),
      adminSb
        .from('profiles')
        .select('user_id, username, display_name, full_name, avatar_url, specialisation, experience_level, availability, institution_id, is_independent, account_state, created_at'),
      adminSb.from('blocked_users').select('blocked_id').eq('blocker_id', userId),
      adminSb.from('institutions').select('id, short_code'),
      adminSb.from('conversation_members').select('conversation_id').eq('user_id', userId).eq('is_archived', false),
      adminSb
        .from('discussions')
        .select('id, title, category_id, author_id, created_at')
        .eq('is_hidden', false)
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })
        .limit(5),
      adminSb.from('discussion_categories').select('id, name'),
      adminSb.from('discussion_comments').select('discussion_id').eq('is_deleted', false).eq('is_hidden', false),
      adminSb
        .from('notifications')
        .select('id, type, title, body, link_url, is_read, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(5),
      adminSb
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('is_read', false),
    ]);

    if (allProjsRes.error || !allProjsRes.data) {
      res.status(500).json({ error: allProjsRes.error?.message || 'Unable to load dashboard.' });
      return;
    }

    const projMap = new Map(allProjsRes.data.map((pr) => [String(pr.id), pr]));
    const profMap = new Map((profilesRes.data || []).map((pr) => [String(pr.user_id), pr]));
    const instCode = new Map((instsRes.data || []).map((i) => [String(i.id), String(i.short_code || '')]));
    const memberCounts = new Map<string, number>();
    for (const m of allMembersRes.data || []) {
      const k = String(m.project_id);
      memberCounts.set(k, (memberCounts.get(k) || 0) + 1);
    }
    const openTasksByProj = new Map<string, number>();
    const allOpenTasks = tasksRes.data || [];
    for (const t of allOpenTasks) {
      const k = String(t.project_id);
      openTasksByProj.set(k, (openTasksByProj.get(k) || 0) + 1);
    }

    const myProjIds = new Set((myMemRes.data || []).map((m) => String(m.project_id)));
    const myProjects = (myMemRes.data || [])
      .map((m) => {
        const pr = projMap.get(String(m.project_id));
        if (!pr) return null;
        return {
          id: pr.id,
          slug: pr.slug,
          title: pr.title,
          summary: pr.summary,
          category: pr.category,
          difficulty: pr.difficulty,
          recruitment_status: pr.recruitment_status,
          is_completed: pr.is_completed,
          my_role: m.role,
          member_count: memberCounts.get(String(pr.id)) || 0,
          open_tasks: openTasksByProj.get(String(pr.id)) || 0,
        };
      })
      .filter(Boolean)
      .slice(0, 6);

    const outgoingApplications = (outAppsRes.data || []).map((a) => {
      const pr = projMap.get(String(a.project_id));
      return {
        ...a,
        project_title: pr?.title || 'Project',
        project_slug: pr?.slug || '',
      };
    });

    const ownedProjIds = new Set(
      allProjsRes.data.filter((pr) => String(pr.owner_id) === userId).map((pr) => String(pr.id)),
    );
    const incomingApplications = (inAppsRes.data || [])
      .filter((a) => ownedProjIds.has(String(a.project_id)))
      .slice(0, 5)
      .map((a) => {
        const pr = projMap.get(String(a.project_id));
        const ap = profMap.get(String(a.applicant_id));
        return {
          id: a.id,
          preferred_role: a.preferred_role,
          created_at: a.created_at,
          project_title: pr?.title || 'Project',
          project_slug: pr?.slug || '',
          applicant_name: ap?.display_name || ap?.full_name || 'Member',
          applicant_username: ap?.username || 'member',
        };
      });

    const pRank: Record<string, number> = { Urgent: 1, High: 2, Medium: 3, Low: 4 };
    const assignedTasks = allOpenTasks
      .filter((t) => String(t.assigned_to || '') === userId)
      .sort((a, b) => (pRank[String(a.priority)] || 4) - (pRank[String(b.priority)] || 4))
      .slice(0, 6)
      .map((t) => {
        const pr = projMap.get(String(t.project_id));
        return {
          id: t.id,
          title: t.title,
          priority: t.priority,
          status: t.status,
          due_date: t.due_date,
          project_title: pr?.title || 'Project',
          project_slug: pr?.slug || '',
        };
      });

    const upcomingMilestones = (milestonesRes.data || [])
      .filter((m) => myProjIds.has(String(m.project_id)))
      .slice(0, 5)
      .map((m) => {
        const pr = projMap.get(String(m.project_id));
        const mTasks = allOpenTasks.filter((t) => String(t.milestone_id || '') === String(m.id));
        return {
          id: m.id,
          title: m.title,
          due_date: m.due_date,
          is_completed: m.is_completed,
          project_title: pr?.title || 'Project',
          project_slug: pr?.slug || '',
          total_tasks: mTasks.length,
          completed_tasks: 0,
        };
      });

    const recommendedProjects = allProjsRes.data
      .filter((pr) => pr.recruitment_status === 'open' && !myProjIds.has(String(pr.id)))
      .sort((a, b) => Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured)))
      .slice(0, 4)
      .map((pr) => ({
        id: pr.id,
        slug: pr.slug,
        title: pr.title,
        summary: pr.summary,
        category: pr.category,
        difficulty: pr.difficulty,
        expected_team_size: pr.expected_team_size,
        recruitment_status: pr.recruitment_status,
        owner_name: profMap.get(String(pr.owner_id))?.display_name || profMap.get(String(pr.owner_id))?.full_name || 'Member',
        member_count: memberCounts.get(String(pr.id)) || 0,
      }));

    const blockedSet = new Set((blocksRes.data || []).map((b) => String(b.blocked_id)));
    const suggestedDevelopers = (profilesRes.data || [])
      .filter((pr) => pr.account_state === 'active' && String(pr.user_id) !== userId && !blockedSet.has(String(pr.user_id)))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 4)
      .map((pr) => ({
        user_id: pr.user_id,
        username: pr.username,
        display_name: pr.display_name || pr.full_name,
        avatar_url: pr.avatar_url,
        specialisation: pr.specialisation,
        experience_level: pr.experience_level,
        availability: pr.availability,
        institution_code: pr.institution_id ? instCode.get(String(pr.institution_id)) || null : null,
        is_independent: pr.is_independent,
      }));

    const myConvIds = (convMemRes.data || []).map((c) => String(c.conversation_id));
    const [convsRes, convMsgsRes] = myConvIds.length
      ? await Promise.all([
          adminSb.from('conversations').select('id, type, name, created_at').in('id', myConvIds),
          adminSb
            .from('messages')
            .select('conversation_id, body, created_at')
            .in('conversation_id', myConvIds)
            .eq('is_deleted', false)
            .order('created_at', { ascending: false }),
        ])
      : [{ data: [] }, { data: [] }];
    const lastMsg = new Map<string, { body: string; created_at: string }>();
    for (const msg of convMsgsRes.data || []) {
      const k = String(msg.conversation_id);
      if (!lastMsg.has(k)) lastMsg.set(k, { body: String(msg.body), created_at: String(msg.created_at) });
    }
    const recentConversations = (convsRes.data || [])
      .map((c) => {
        const lm = lastMsg.get(String(c.id));
        return {
          id: c.id,
          type: c.type,
          name: c.name,
          last_message: lm?.body || null,
          last_message_at: lm?.created_at || null,
          _sort: lm?.created_at || c.created_at,
        };
      })
      .sort((a, b) => String(b._sort).localeCompare(String(a._sort)))
      .slice(0, 4)
      .map(({ _sort: _ignored, ...rest }) => rest);

    const dCatMap = new Map((discCatsRes.data || []).map((c) => [String(c.id), String(c.name)]));
    const dcCounts = new Map<string, number>();
    for (const c of discCommentsRes.data || []) {
      const k = String(c.discussion_id);
      dcCounts.set(k, (dcCounts.get(k) || 0) + 1);
    }
    const recentDiscussions = (discsRes.data || []).map((d) => ({
      id: d.id,
      title: d.title,
      created_at: d.created_at,
      category_name: dCatMap.get(String(d.category_id)) || 'General',
      author_name: profMap.get(String(d.author_id))?.display_name || profMap.get(String(d.author_id))?.full_name || 'Member',
      comment_count: dcCounts.get(String(d.id)) || 0,
    }));

    res.json({
      profileCompletion,
      myProjects,
      outgoingApplications,
      incomingApplications,
      assignedTasks,
      upcomingMilestones,
      recommendedProjects,
      suggestedDevelopers,
      recentConversations,
      recentDiscussions,
      unreadNotifications: unreadNotifRes.count ?? 0,
      recentNotifications: notifsRes.data || [],
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load dashboard.' });
  }
});

// Developer Discovery (Active Members Only)
router.get('/developers', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const q = String(req.query.q || '').trim().toLowerCase();
  const skillId = String(req.query.skillId || '').trim();
  const proficiency = String(req.query.proficiency || '').trim();
  const experienceLevel = String(req.query.experienceLevel || '').trim();
  const location = String(req.query.location || '').trim().toLowerCase();
  const institutionId = String(req.query.institutionId || '').trim();
  const availability = String(req.query.availability || '').trim();
  const specialisation = String(req.query.specialisation || '').trim().toLowerCase();
  const interest = String(req.query.interest || '').trim().toLowerCase();
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(24, Math.max(6, Number(req.query.limit || 12)));
  const offset = (page - 1) * limit;

  try {
    const [profilesRes, instsRes, settingsRes, blocksRes, pSkillsRes, skillsRes, connsRes] = await Promise.all([
      adminSb.from('profiles').select('*').eq('account_state', 'active').neq('user_id', userId),
      adminSb.from('institutions').select('id, name, short_code'),
      adminSb.from('user_settings').select('user_id, allow_direct_messages'),
      adminSb.from('blocked_users').select('blocker_id, blocked_id').or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`),
      adminSb.from('profile_skills').select('user_id, skill_id, proficiency, experience_type'),
      adminSb.from('skills').select('id, name'),
      adminSb.from('connections').select('id, pair_key, status, requester_id, recipient_id'),
    ]);

    if (profilesRes.error || !profilesRes.data) {
      res.status(500).json({ error: profilesRes.error?.message || 'Unable to load developers.' });
      return;
    }

    const blockedSet = new Set<string>();
    for (const b of blocksRes.data || []) {
      blockedSet.add(String(b.blocker_id) === userId ? String(b.blocked_id) : String(b.blocker_id));
    }
    const instMap = new Map((instsRes.data || []).map((i) => [String(i.id), i]));
    const settingsMap = new Map((settingsRes.data || []).map((s) => [String(s.user_id), String(s.allow_direct_messages || 'everyone')]));
    const skillName = new Map((skillsRes.data || []).map((s) => [String(s.id), String(s.name)]));
    const connByPair = new Map((connsRes.data || []).map((c) => [String(c.pair_key), c]));
    const skillsByUser = new Map<string, Array<{ skill_id: string; skill_name: string; proficiency: string; experience_type: string }>>();
    for (const ps of pSkillsRes.data || []) {
      const u = String(ps.user_id);
      const list = skillsByUser.get(u) || [];
      list.push({
        skill_id: String(ps.skill_id),
        skill_name: skillName.get(String(ps.skill_id)) || 'Skill',
        proficiency: String(ps.proficiency),
        experience_type: String(ps.experience_type),
      });
      skillsByUser.set(u, list);
    }

    const filtered = profilesRes.data.filter((pr) => {
      const devId = String(pr.user_id);
      if (blockedSet.has(devId)) return false;
      if (experienceLevel && String(pr.experience_level || '') !== experienceLevel) return false;
      if (availability && String(pr.availability || '') !== availability) return false;
      if (institutionId === 'independent' && !pr.is_independent) return false;
      if (institutionId && institutionId !== 'independent' && String(pr.institution_id || '') !== institutionId) return false;
      if (location) {
        const loc = `${String(pr.city || '')} ${String(pr.country || '')}`.toLowerCase();
        if (!loc.includes(location)) return false;
      }
      if (specialisation && !String(pr.specialisation || '').toLowerCase().includes(specialisation)) return false;
      if (interest) {
        const ints = `${toStringArray(pr.areas_of_interest).join(' ')} ${toStringArray(pr.professional_interests).join(' ')}`.toLowerCase();
        if (!ints.includes(interest)) return false;
      }
      if (q) {
        const hay = `${String(pr.display_name || '')} ${String(pr.full_name || '')} ${String(pr.username || '')} ${String(pr.specialisation || '')} ${String(pr.bio || '')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (skillId || proficiency) {
        const uSkills = skillsByUser.get(devId) || [];
        const match = uSkills.some(
          (s) => (!skillId || s.skill_id === skillId) && (!proficiency || s.proficiency === proficiency),
        );
        if (!match) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const vDiff = Number(Boolean(b.institution_verified)) - Number(Boolean(a.institution_verified));
      if (vDiff !== 0) return vDiff;
      return String(b.created_at).localeCompare(String(a.created_at));
    });

    const total = filtered.length;
    const developers = filtered.slice(offset, offset + limit).map((r) => {
      const devId = String(r.user_id);
      const pairKey = [userId, devId].sort().join(':');
      const inst = r.institution_id ? instMap.get(String(r.institution_id)) : undefined;
      const conn = connByPair.get(pairKey);
      return {
        userId: devId,
        username: String(r.username || 'member'),
        displayName: String(r.display_name || r.full_name || 'Member'),
        avatarUrl: (r.avatar_url as string | null) ?? null,
        bio: String(r.bio || ''),
        location: [r.city, r.country].filter(Boolean).join(', ') || null,
        isIndependent: Boolean(r.is_independent),
        institutionName: inst?.name ? String(inst.name) : null,
        institutionVerified: Boolean(r.institution_verified),
        experienceLevel: String(r.experience_level || ''),
        specialisation: String(r.specialisation || ''),
        availability: String(r.availability || ''),
        areasOfInterest: toStringArray(r.areas_of_interest),
        allowDirectMessages: settingsMap.get(devId) || 'everyone',
        skills: (skillsByUser.get(devId) || []).slice(0, 8),
        connection: conn
          ? {
              id: String(conn.id),
              status: String(conn.status),
              requester_id: String(conn.requester_id),
              recipient_id: String(conn.recipient_id),
            }
          : null,
      };
    });

    res.json({
      developers,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load developers.' });
  }
});

// View Individual Developer Profile
router.get('/developers/:username', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const viewerId = req.authUser!.id;
  try {
    const { data: row, error } = await adminSb
      .from('profiles')
      .select('*')
      .eq('username', req.params.username)
      .eq('account_state', 'active')
      .maybeSingle();

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    if (!row) {
      res.status(404).json({ error: 'Developer profile not found.' });
      return;
    }
    const targetId = String(row.user_id);
    if (viewerId !== targetId) {
      const { data: blocked } = await adminSb
        .from('blocked_users')
        .select('blocker_id')
        .or(`and(blocker_id.eq.${viewerId},blocked_id.eq.${targetId}),and(blocker_id.eq.${targetId},blocked_id.eq.${viewerId})`)
        .limit(1);
      if (blocked && blocked.length > 0) {
        res.status(403).json({ error: 'This profile is not accessible.' });
        return;
      }
    }
    const pairKey = [viewerId, targetId].sort().join(':');
    const [instRes, progRes, settingsRes, pSkillsRes, skillsRes, skillCatsRes, createdRes, memRes, connRes] =
      await Promise.all([
        row.institution_id ? adminSb.from('institutions').select('name').eq('id', row.institution_id).maybeSingle() : Promise.resolve({ data: null }),
        row.programme_id ? adminSb.from('programmes').select('name').eq('id', row.programme_id).maybeSingle() : Promise.resolve({ data: null }),
        adminSb.from('user_settings').select('allow_direct_messages').eq('user_id', targetId).maybeSingle(),
        adminSb.from('profile_skills').select('skill_id, proficiency, experience_type').eq('user_id', targetId),
        adminSb.from('skills').select('id, name, category_id'),
        adminSb.from('skill_categories').select('id, name'),
        adminSb
          .from('projects')
          .select('id, slug, title, category, difficulty, is_completed, recruitment_status')
          .eq('owner_id', targetId)
          .eq('is_hidden', false)
          .order('created_at', { ascending: false }),
        adminSb.from('project_members').select('project_id, role, joined_at').eq('user_id', targetId).order('joined_at', { ascending: false }),
        adminSb.from('connections').select('id, status, requester_id, recipient_id').eq('pair_key', pairKey).maybeSingle(),
      ]);

    const skMap = new Map((skillsRes.data || []).map((s) => [String(s.id), s]));
    const scMap = new Map((skillCatsRes.data || []).map((c) => [String(c.id), String(c.name)]));
    const skills = (pSkillsRes.data || []).map((ps) => {
      const sk = skMap.get(String(ps.skill_id));
      return {
        skill_id: ps.skill_id,
        skill_name: sk?.name || 'Skill',
        category_name: sk?.category_id ? scMap.get(String(sk.category_id)) || 'General' : 'General',
        proficiency: ps.proficiency,
        experience_type: ps.experience_type,
      };
    });

    const joinedIds = (memRes.data || []).map((m) => String(m.project_id));
    const joinedProjsRes = joinedIds.length
      ? await adminSb
          .from('projects')
          .select('id, slug, title, category, is_completed, owner_id, is_hidden')
          .in('id', joinedIds)
      : { data: [] };
    const jpMap = new Map((joinedProjsRes.data || []).map((p) => [String(p.id), p]));
    const projectsJoined = (memRes.data || [])
      .map((m) => {
        const p = jpMap.get(String(m.project_id));
        if (!p || String(p.owner_id) === targetId || p.is_hidden) return null;
        return {
          id: p.id,
          slug: p.slug,
          title: p.title,
          category: p.category,
          is_completed: p.is_completed,
          role: m.role,
        };
      })
      .filter(Boolean);

    res.json({
      profile: {
        userId: targetId,
        username: String(row.username),
        fullName: String(row.full_name || ''),
        displayName: String(row.display_name || ''),
        avatarUrl: (row.avatar_url as string | null) ?? null,
        bio: String(row.bio || ''),
        country: String(row.country || ''),
        city: String(row.city || ''),
        isIndependent: Boolean(row.is_independent),
        institutionName: instRes.data?.name ?? null,
        programmeName: progRes.data?.name ?? null,
        academicLevel: String(row.academic_level || ''),
        institutionVerified: Boolean(row.institution_verified),
        experienceLevel: String(row.experience_level || ''),
        specialisation: String(row.specialisation || ''),
        areasOfInterest: toStringArray(row.areas_of_interest),
        preferredCategories: toStringArray(row.preferred_categories),
        availability: String(row.availability || ''),
        collaborationArrangement: String(row.collaboration_arrangement || ''),
        projectIntent: String(row.project_intent || 'both'),
        professionalInterests: toStringArray(row.professional_interests),
        achievements: toStringArray(row.achievements),
        githubUrl: String(row.github_url || ''),
        linkedinUrl: String(row.linkedin_url || ''),
        portfolioUrl: String(row.portfolio_url || ''),
        allowDirectMessages: String(settingsRes.data?.allow_direct_messages || 'everyone'),
        skills,
        projectsCreated: createdRes.data || [],
        projectsJoined,
        createdAt: String(row.created_at),
      },
      connection: connRes.data || null,
      isOwn: viewerId === targetId,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load developer profile.' });
  }
});

// Update Own Profile (Supabase-only)
const updateProfileSchema = z.object({
  username: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().min(3).max(24).regex(/^[a-z0-9_]+$/i).optional(),
  ),
  fullName: z.string().min(2).max(100),
  displayName: z.string().min(2).max(60),
  avatarUrl: z.string().max(500).nullable().optional(),
  country: z.string().max(80).optional().default(''),
  city: z.string().max(80).optional().default(''),
  bio: z.string().min(10).max(1000),
  specialisation: z.string().max(100).optional().default(''),
  experienceLevel: z.string().max(80).optional().default(''),
  availability: z.string().max(80).optional().default(''),
  collaborationArrangement: z.string().max(80).optional().default(''),
  projectIntent: z.enum(['join', 'lead', 'both']).optional().default('both'),
  githubUrl: z.string().max(300).optional().default(''),
  linkedinUrl: z.string().max(300).optional().default(''),
  portfolioUrl: z.string().max(300).optional().default(''),
  areasOfInterest: z.array(z.string()).optional(),
  preferredCategories: z.array(z.string()).optional(),
  achievements: z.array(z.string()).optional(),
  skills: z
    .array(
      z.object({
        skillId: z.string(),
        proficiency: z.enum(['Beginner', 'Intermediate', 'Advanced', 'Expert']),
        experienceType: z.enum(['practical', 'learning']),
      }),
    )
    .optional(),
});

router.put('/profile', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join('.') || 'profile'}: ${issue.message}`).join('; ');
    res.status(400).json({ error: `Invalid profile update payload. ${details}` });
    return;
  }

  const userId = req.authUser!.id;
  const d = parsed.data;
  const username = d.username?.toLowerCase();

  if (username) {
    const { data: dup } = await adminSb
      .from('profiles')
      .select('user_id')
      .eq('username', username)
      .neq('user_id', userId)
      .maybeSingle();
    if (dup) {
      res.status(409).json({ error: 'That username is already in use.' });
      return;
    }
  }

  const avatarProvided = d.avatarUrl !== undefined;
  let avatar: string | null | undefined;
  if (!avatarProvided) avatar = undefined;
  else if (d.avatarUrl === null || d.avatarUrl === '') avatar = null;
  else if (avatarStoragePathFromUrl(d.avatarUrl!, userId)) avatar = d.avatarUrl;
  else if (d.avatarUrl!.startsWith('/api/storage/avatar/')) {
    res.status(400).json({ error: 'Avatar storage paths must belong to your account.' });
    return;
  } else if (d.avatarUrl!.startsWith('/api/uploads/')) {
    const assetId = d.avatarUrl!.slice('/api/uploads/'.length);
    const { data: asset } = await adminSb
      .from('uploaded_assets')
      .select('owner_id, purpose')
      .eq('id', assetId)
      .maybeSingle();
    if (!asset || String(asset.owner_id) !== userId || String(asset.purpose) !== 'avatar') {
      res.status(400).json({ error: 'The uploaded avatar does not belong to your account.' });
      return;
    }
    avatar = d.avatarUrl;
  } else {
    avatar = sanitizeUrl(d.avatarUrl!) || null;
  }

  const { data: prevRow } = await adminSb
    .from('profiles')
    .select('avatar_url')
    .eq('user_id', userId)
    .maybeSingle();
  const previousAvatar = (prevRow?.avatar_url as string | null) ?? null;

  const client = (req.supabaseAccessToken && createSupabaseServerUserClient(req.supabaseAccessToken)) || adminSb;
  const patch: Record<string, unknown> = {
    full_name: d.fullName.trim(),
    display_name: d.displayName.trim(),
    country: d.country.trim(),
    city: d.city.trim(),
    bio: d.bio.trim(),
    specialisation: d.specialisation.trim(),
    experience_level: d.experienceLevel,
    availability: d.availability,
    collaboration_arrangement: d.collaborationArrangement,
    project_intent: d.projectIntent,
    github_url: sanitizeUrl(d.githubUrl),
    linkedin_url: sanitizeUrl(d.linkedinUrl),
    portfolio_url: sanitizeUrl(d.portfolioUrl),
    updated_at: new Date().toISOString(),
  };
  if (username) patch.username = username;
  if (avatarProvided) patch.avatar_url = avatar;
  if (d.areasOfInterest) patch.areas_of_interest = d.areasOfInterest;
  if (d.preferredCategories) patch.preferred_categories = d.preferredCategories;
  if (d.achievements) patch.achievements = d.achievements;

  const { error: profileError } = await client.from('profiles').update(patch).eq('user_id', userId);
  if (profileError) {
    res.status(400).json({ error: `Could not save your profile: ${profileError.message}` });
    return;
  }

  if (d.skills) {
    const { error: deleteError } = await client.from('profile_skills').delete().eq('user_id', userId);
    if (deleteError) {
      res.status(400).json({ error: `Could not update your skills: ${deleteError.message}` });
      return;
    }
    if (d.skills.length) {
      const { error: insertError } = await client.from('profile_skills').insert(
        d.skills.map((skill) => ({
          user_id: userId,
          skill_id: skill.skillId,
          proficiency: skill.proficiency,
          experience_type: skill.experienceType,
        })),
      );
      if (insertError) {
        res.status(400).json({ error: `Could not save your skills: ${insertError.message}` });
        return;
      }
    }
  }

  if (avatarProvided && previousAvatar && previousAvatar !== avatar) {
    await deletePrivateAvatar(previousAvatar, userId);
  }

  res.json({ user: await getHydratedUser(userId, { email: req.authUser?.email, authProvider: req.authUser?.authProvider, accessToken: req.supabaseAccessToken }) });
});

// Privacy & User Settings
const settingsSchema = z.object({
  showLocation: z.boolean(),
  showInstitution: z.boolean(),
  showLinks: z.boolean(),
  allowDirectMessages: z.enum(['everyone', 'connections_only']),
});

router.put('/settings/privacy', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid privacy settings.' });
    return;
  }
  const userId = req.authUser!.id;
  const { error } = await adminSb.from('user_settings').upsert({
    user_id: userId,
    show_location: parsed.data.showLocation,
    show_institution: parsed.data.showInstitution,
    show_links: parsed.data.showLinks,
    allow_direct_messages: parsed.data.allowDirectMessages,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json({ user: await getHydratedUser(userId, { email: req.authUser?.email, authProvider: req.authUser?.authProvider, accessToken: req.supabaseAccessToken }) });
});

// Submit Institutional Verification Request
router.post('/profile/verify-institution', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const schema = z.object({
    institutionId: z.string().optional().default(''),
    customInstitutionName: z.string().trim().max(160).optional().default(''),
    institutionalEmail: z.string().email().optional().or(z.literal('')),
    evidenceNote: z.string().max(400).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid institution details are required.' });
    return;
  }

  const userId = req.authUser!.id;
  const rawInstId = parsed.data.institutionId.trim();
  const customSchool = parsed.data.customInstitutionName.trim();
  const wantsCustomSchool = rawInstId === OTHER_INSTITUTION_VALUE || (!rawInstId && customSchool.length > 0);

  let inst: { id: string; verification_domain: string | null; verification_method: string } | undefined;

  if (wantsCustomSchool) {
    if (customSchool.length < 2) {
      res.status(400).json({ error: 'Please enter your school or institution name (at least 2 characters).' });
      return;
    }
    try {
      inst = await findOrCreateCustomInstitution(customSchool);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to save institution.' });
      return;
    }
  } else if (rawInstId) {
    const { data } = await adminSb
      .from('institutions')
      .select('id, verification_domain, verification_method')
      .eq('id', rawInstId)
      .maybeSingle();
    if (data) {
      inst = {
        id: String(data.id),
        verification_domain: data.verification_domain ? String(data.verification_domain) : null,
        verification_method: String(data.verification_method || 'manual'),
      };
    }
  } else {
    res.status(400).json({ error: 'Please select an institution or enter your school name.' });
    return;
  }

  if (!inst) {
    res.status(404).json({ error: 'Institution not found.' });
    return;
  }

  const emailDomain = (parsed.data.institutionalEmail || '').split('@')[1]?.toLowerCase() || '';
  const autoApproved =
    inst.verification_method === 'email_domain' &&
    Boolean(inst.verification_domain) &&
    emailDomain.endsWith(inst.verification_domain!.toLowerCase());

  const { error: verErr } = await adminSb.from('institution_verifications').insert({
    user_id: userId,
    institution_id: inst.id,
    institutional_email: (parsed.data.institutionalEmail || '').toLowerCase(),
    evidence_note: parsed.data.evidenceNote,
    status: autoApproved ? 'verified' : 'pending',
  });
  if (verErr) {
    res.status(500).json({ error: verErr.message });
    return;
  }

  const { error: profErr } = await adminSb
    .from('profiles')
    .update({
      is_independent: false,
      institution_id: inst.id,
      institution_verified: autoApproved,
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', userId);
  if (profErr) {
    res.status(500).json({ error: profErr.message });
    return;
  }

  res.status(201).json({
    status: autoApproved ? 'verified' : 'pending',
    user: await getHydratedUser(userId, { email: req.authUser?.email, authProvider: req.authUser?.authProvider, accessToken: req.supabaseAccessToken }),
  });
});

// Connections Management
router.get('/connections', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  try {
    const [connsRes, profilesRes] = await Promise.all([
      adminSb
        .from('connections')
        .select('id, status, requester_id, recipient_id, created_at, updated_at')
        .or(`requester_id.eq.${userId},recipient_id.eq.${userId}`)
        .neq('status', 'declined')
        .order('updated_at', { ascending: false }),
      adminSb.from('profiles').select('user_id, username, display_name, full_name, avatar_url, specialisation, experience_level'),
    ]);
    if (connsRes.error) {
      res.status(500).json({ error: connsRes.error.message });
      return;
    }
    const pMap = new Map((profilesRes.data || []).map((pr) => [String(pr.user_id), pr]));
    const connections = (connsRes.data || []).map((c) => {
      const peerId = String(c.requester_id) === userId ? String(c.recipient_id) : String(c.requester_id);
      const pr = pMap.get(peerId);
      return {
        id: c.id,
        status: c.status,
        requester_id: c.requester_id,
        recipient_id: c.recipient_id,
        created_at: c.created_at,
        peer_id: peerId,
        username: pr?.username || 'member',
        display_name: pr?.display_name || pr?.full_name || 'Member',
        avatar_url: pr?.avatar_url || null,
        specialisation: pr?.specialisation || '',
        experience_level: pr?.experience_level || '',
      };
    });
    res.json({ connections });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load connections.' });
  }
});

router.post('/connections/request', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const recipientId = String(req.body?.recipientId || '');
  const senderId = req.authUser!.id;
  if (!recipientId || recipientId === senderId) {
    res.status(400).json({ error: 'Invalid recipient.' });
    return;
  }

  const { data: target } = await adminSb
    .from('profiles')
    .select('user_id, account_state')
    .eq('user_id', recipientId)
    .maybeSingle();
  if (!target || target.account_state !== 'active') {
    res.status(404).json({ error: 'Developer not found.' });
    return;
  }
  const { data: blocked } = await adminSb
    .from('blocked_users')
    .select('blocker_id')
    .or(`and(blocker_id.eq.${senderId},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${senderId})`)
    .limit(1);
  if (blocked && blocked.length > 0) {
    res.status(403).json({ error: 'Cannot connect with this user.' });
    return;
  }
  const pairKey = [senderId, recipientId].sort().join(':');
  const { data: existing } = await adminSb
    .from('connections')
    .select('id, status')
    .eq('pair_key', pairKey)
    .maybeSingle();
  if (existing && (existing.status === 'pending' || existing.status === 'accepted')) {
    res.status(409).json({ error: 'Connection request already exists or is already accepted.' });
    return;
  }
  let connId = '';
  if (existing) {
    connId = String(existing.id);
    const { error } = await adminSb
      .from('connections')
      .update({ requester_id: senderId, recipient_id: recipientId, status: 'pending', updated_at: new Date().toISOString() })
      .eq('id', connId);
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
  } else {
    const { data: created, error } = await adminSb
      .from('connections')
      .insert({ requester_id: senderId, recipient_id: recipientId, pair_key: pairKey, status: 'pending' })
      .select('id')
      .single();
    if (error || !created) {
      res.status(500).json({ error: error?.message || 'Unable to send connection request.' });
      return;
    }
    connId = String(created.id);
  }
  await notifyUser({
    userId: recipientId,
    type: 'connection_request',
    title: 'New connection request',
    body: `${req.authUser!.profile?.displayName || 'A developer'} wants to connect with you.`,
    linkUrl: '/app/developers',
    dedupeKey: `conn_req:${connId}`,
  });
  res.status(201).json({ id: connId, status: 'pending' });
});

router.post('/connections/:id/respond', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const action = String(req.body?.action || '');
  if (!['accept', 'decline'].includes(action)) {
    res.status(400).json({ error: 'Invalid action.' });
    return;
  }
  const userId = req.authUser!.id;
  const nextStatus = action === 'accept' ? 'accepted' : 'declined';

  const { data: conn } = await adminSb
    .from('connections')
    .select('id, requester_id, recipient_id, status')
    .eq('id', req.params.id)
    .maybeSingle();
  if (!conn || conn.recipient_id !== userId) {
    res.status(404).json({ error: 'Connection request not found.' });
    return;
  }
  const { error } = await adminSb
    .from('connections')
    .update({ status: nextStatus, updated_at: new Date().toISOString() })
    .eq('id', conn.id);
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  if (nextStatus === 'accepted') {
    await notifyUser({
      userId: String(conn.requester_id),
      type: 'connection_accepted',
      title: 'Connection accepted',
      body: `${req.authUser!.profile?.displayName || 'A developer'} accepted your connection request.`,
      linkUrl: `/app/developers/${req.authUser!.profile?.username}`,
      dedupeKey: `conn_acc:${conn.id}`,
    });
  }
  res.json({ status: nextStatus });
});

router.delete('/connections/:id', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const { error } = await adminSb
    .from('connections')
    .delete()
    .eq('id', req.params.id)
    .or(`requester_id.eq.${userId},recipient_id.eq.${userId}`);
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json({ ok: true });
});

// Block / Unblock user
router.post('/users/:id/block', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const targetId = req.params.id;
  if (userId === targetId) {
    res.status(400).json({ error: 'Cannot block yourself.' });
    return;
  }
  const pairKey = [userId, targetId].sort().join(':');
  await adminSb
    .from('blocked_users')
    .upsert({ blocker_id: userId, blocked_id: targetId }, { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true });
  await adminSb.from('connections').delete().eq('pair_key', pairKey);
  res.json({ ok: true });
});

router.delete('/users/:id/block', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  await adminSb.from('blocked_users').delete().eq('blocker_id', req.authUser!.id).eq('blocked_id', req.params.id);
  res.json({ ok: true });
});

// Notifications & Preferences
router.get('/notifications', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  try {
    const [notifsRes, unreadRes, prefsRes] = await Promise.all([
      adminSb
        .from('notifications')
        .select('id, type, title, body, link_url, is_read, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50),
      adminSb
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('is_read', false),
      adminSb.from('notification_preferences').select('*').eq('user_id', userId).maybeSingle(),
    ]);
    if (notifsRes.error) {
      res.status(500).json({ error: notifsRes.error.message });
      return;
    }
    res.json({
      notifications: notifsRes.data || [],
      unreadCount: unreadRes.count ?? 0,
      preferences: prefsRes.data || {
        user_id: userId,
        connections: true,
        messages: true,
        projects: true,
        tasks: true,
        discussions: true,
        code_reviews: true,
        showcase: true,
        admin_notices: true,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load notifications.' });
  }
});

router.post('/notifications/:id/read', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  await adminSb.from('notifications').update({ is_read: true }).eq('id', req.params.id).eq('user_id', req.authUser!.id);
  res.json({ ok: true });
});

router.post('/notifications/read-all', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  await adminSb.from('notifications').update({ is_read: true }).eq('user_id', req.authUser!.id);
  res.json({ ok: true });
});

router.delete('/notifications/:id', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const { data, error } = await adminSb
    .from('notifications')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', req.authUser!.id)
    .select('id');
  if (error || !data || data.length === 0) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  res.json({ ok: true });
});

router.put('/notifications/preferences', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const schema = z.object({
    connections: z.boolean(),
    messages: z.boolean(),
    projects: z.boolean(),
    tasks: z.boolean(),
    discussions: z.boolean(),
    code_reviews: z.boolean(),
    showcase: z.boolean(),
    admin_notices: z.boolean(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid notification preferences.' });
    return;
  }
  const d = parsed.data;
  const { error } = await adminSb.from('notification_preferences').upsert({
    user_id: req.authUser!.id,
    connections: d.connections,
    messages: d.messages,
    projects: d.projects,
    tasks: d.tasks,
    discussions: d.discussions,
    code_reviews: d.code_reviews,
    showcase: d.showcase,
    admin_notices: d.admin_notices,
  });
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json({ ok: true });
});

export default router;
