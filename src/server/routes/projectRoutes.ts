import { Router } from 'express';
import { z } from 'zod';
import { requireSupabaseAdmin, slugify } from '../helpers.ts';
import { requireActiveMember, sanitizeUrl, type AuthedRequest } from '../auth.ts';
import { broadcastToUser } from '../realtime.ts';
import {
  createSupabaseNotification,
  createSupabaseServerAdminClient,
  toStringArray,
} from '../supabase.ts';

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

async function uniqueProjectSlugSupabase(title: string): Promise<string> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) throw new Error('Supabase is not configured on the server.');
  const base = slugify(title) || 'project';
  let slug = base;
  for (let i = 1; i < 100; i += 1) {
    const { data } = await adminSb.from('projects').select('id').eq('slug', slug).maybeSingle();
    if (!data) return slug;
    slug = `${base}-${i}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

async function getSupabaseMembership(
  projectId: string,
  userId: string,
): Promise<{ id: string; role: string; is_admin: boolean } | null> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) return null;
  const { data } = await adminSb
    .from('project_members')
    .select('id, role, is_admin')
    .eq('project_id', projectId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!data) return null;
  return { id: String(data.id), role: String(data.role), is_admin: Boolean(data.is_admin) };
}

async function getAuthorizedWorkspaceProjectSupabase(
  slug: string,
  userId: string,
): Promise<
  | { errorStatus: number; error: string }
  | { proj: Record<string, unknown>; membership: { id: string; role: string; is_admin: boolean } }
> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) {
    return { errorStatus: 503, error: 'Database service (Supabase) is not configured on the server.' };
  }
  const { data: proj, error } = await adminSb
    .from('projects')
    .select('*')
    .eq('slug', slug)
    .eq('is_hidden', false)
    .maybeSingle();
  if (error) {
    return { errorStatus: 500, error: 'Unable to load project workspace.' };
  }
  if (!proj) return { errorStatus: 404, error: 'Project not found.' };
  const membership = await getSupabaseMembership(String(proj.id), userId);
  if (!membership) {
    return { errorStatus: 403, error: 'Access denied. Only authorized project members may access this workspace.' };
  }
  return { proj: proj as Record<string, unknown>, membership };
}

// Public summary list for Landing Page Featured Projects (safe fields only)
router.get('/public/projects', async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  try {
    const { data: rows, error } = await adminSb
      .from('projects')
      .select(
        'id, slug, title, summary, category, difficulty, expected_team_size, estimated_duration, recruitment_status, is_featured, created_at',
      )
      .eq('is_hidden', false)
      .eq('visibility', 'public_summary')
      .neq('recruitment_status', 'archived')
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(6);

    if (error) {
      console.error('[DEVBUILD Public Projects] Supabase query failed:', error.message);
      res.status(500).json({ error: 'Unable to load public projects right now.' });
      return;
    }

    const safeRows = rows || [];
    const ids = safeRows.map((r) => String(r.id));
    const memberCounts = new Map<string, number>();
    const skillsByProj = new Map<string, string[]>();

    if (ids.length > 0) {
      const [membersRes, projSkillsRes, skillsRes] = await Promise.all([
        adminSb.from('project_members').select('project_id').in('project_id', ids),
        adminSb.from('project_skills').select('project_id, skill_id').in('project_id', ids),
        adminSb.from('skills').select('id, name'),
      ]);
      for (const m of membersRes.data || []) {
        const key = String(m.project_id);
        memberCounts.set(key, (memberCounts.get(key) || 0) + 1);
      }
      const skillNames = new Map((skillsRes.data || []).map((s) => [String(s.id), String(s.name)]));
      for (const ps of projSkillsRes.data || []) {
        const name = skillNames.get(String(ps.skill_id));
        if (!name) continue;
        const key = String(ps.project_id);
        const list = skillsByProj.get(key) || [];
        list.push(name);
        skillsByProj.set(key, list);
      }
    }

    const projects = safeRows.map((r) => ({
      ...r,
      member_count: memberCounts.get(String(r.id)) || 0,
      skills: skillsByProj.get(String(r.id)) || [],
    }));
    res.json({ projects });
  } catch (err) {
    console.error('[DEVBUILD Public Projects] Unexpected error:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Unable to load public projects right now.' });
  }
});

// Explore Projects (Active Members)
router.get('/projects', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim();
  const difficulty = String(req.query.difficulty || '').trim();
  const skillId = String(req.query.skillId || '').trim();
  const openOnly = req.query.openOnly === 'true';
  const bookmarkedOnly = req.query.bookmarkedOnly === 'true';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(24, Math.max(6, Number(req.query.limit || 12)));
  const offset = (page - 1) * limit;

  try {
    let query = adminSb
      .from('projects')
      .select('*')
      .eq('is_hidden', false)
      .neq('recruitment_status', 'archived')
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false });

    if (category) query = query.eq('category', category);
    if (difficulty) query = query.eq('difficulty', difficulty);
    if (openOnly) query = query.eq('recruitment_status', 'open');

    const [projRes, profilesRes, membersRes, bookmarksRes, projSkillsRes, skillsRes] = await Promise.all([
      query,
      adminSb.from('profiles').select('user_id, display_name, full_name, username'),
      adminSb.from('project_members').select('project_id'),
      adminSb.from('project_bookmarks').select('project_id').eq('user_id', userId),
      adminSb.from('project_skills').select('project_id, skill_id'),
      adminSb.from('skills').select('id, name'),
    ]);

    if (projRes.error || !projRes.data) {
      res.status(500).json({ error: projRes.error?.message || 'Unable to load projects.' });
      return;
    }

    const profileMap = new Map(
      (profilesRes.data || []).map((p) => [
        String(p.user_id),
        {
          name: String(p.display_name || p.full_name || 'Member'),
          username: String(p.username || 'member'),
        },
      ]),
    );
    const memberCounts = new Map<string, number>();
    for (const m of membersRes.data || []) {
      const key = String(m.project_id);
      memberCounts.set(key, (memberCounts.get(key) || 0) + 1);
    }
    const bookmarkedSet = new Set((bookmarksRes.data || []).map((b) => String(b.project_id)));
    const skillNames = new Map((skillsRes.data || []).map((s) => [String(s.id), String(s.name)]));
    const skillIdsByProj = new Map<string, string[]>();
    const skillNamesByProj = new Map<string, string[]>();
    for (const ps of projSkillsRes.data || []) {
      const key = String(ps.project_id);
      const sId = String(ps.skill_id);
      skillIdsByProj.set(key, [...(skillIdsByProj.get(key) || []), sId]);
      const sName = skillNames.get(sId);
      if (sName) skillNamesByProj.set(key, [...(skillNamesByProj.get(key) || []), sName]);
    }

    const filtered = projRes.data.filter((r) => {
      const id = String(r.id);
      if (bookmarkedOnly && !bookmarkedSet.has(id)) return false;
      if (skillId && !(skillIdsByProj.get(id) || []).includes(skillId)) return false;
      if (q) {
        const tech = toStringArray(r.tech_stack).join(' ').toLowerCase();
        const hay = `${String(r.title || '').toLowerCase()} ${String(r.summary || '').toLowerCase()} ${tech}`;
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const slice = filtered.slice(offset, offset + limit);
    const projects = slice.map((r) => {
      const id = String(r.id);
      const owner = profileMap.get(String(r.owner_id)) || { name: 'Member', username: 'member' };
      return {
        id,
        slug: String(r.slug),
        title: String(r.title),
        summary: String(r.summary),
        category: String(r.category),
        difficulty: String(r.difficulty),
        expectedTeamSize: Number(r.expected_team_size),
        memberCount: memberCounts.get(id) || 0,
        estimatedDuration: String(r.estimated_duration),
        recruitmentStatus: String(r.recruitment_status),
        visibility: String(r.visibility),
        isFeatured: Boolean(r.is_featured),
        isCompleted: Boolean(r.is_completed),
        ownerId: String(r.owner_id),
        ownerName: owner.name,
        ownerUsername: owner.username,
        techStack: toStringArray(r.tech_stack),
        requiredRoles: toStringArray(r.required_roles),
        skills: skillNamesByProj.get(id) || [],
        isBookmarked: bookmarkedSet.has(id),
        createdAt: String(r.created_at),
      };
    });

    res.json({
      projects,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load projects.' });
  }
});

// My Teams & Applications Hub
router.get('/teams', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  try {
    const [ownedRes, membershipsRes, appsRes, profilesRes] = await Promise.all([
      adminSb
        .from('projects')
        .select('id, slug, title, category, difficulty, recruitment_status, expected_team_size, is_completed, created_at')
        .eq('owner_id', userId)
        .eq('is_hidden', false)
        .order('created_at', { ascending: false }),
      adminSb
        .from('project_members')
        .select('project_id, role, joined_at')
        .eq('user_id', userId)
        .order('joined_at', { ascending: false }),
      adminSb
        .from('project_applications')
        .select('*')
        .eq('applicant_id', userId)
        .order('created_at', { ascending: false }),
      adminSb.from('profiles').select('user_id, display_name, full_name'),
    ]);

    if (ownedRes.error || !ownedRes.data) {
      res.status(500).json({ error: ownedRes.error?.message || 'Unable to load teams.' });
      return;
    }

    const joinedIds = (membershipsRes.data || []).map((m) => String(m.project_id));
    const appProjIds = (appsRes.data || []).map((a) => String(a.project_id));
    const allProjIds = Array.from(
      new Set([
        ...ownedRes.data.map((p) => String(p.id)),
        ...joinedIds,
        ...appProjIds,
      ]),
    );

    const [allProjsRes, allMembersRes, pendingAppsRes] = allProjIds.length
      ? await Promise.all([
          adminSb
            .from('projects')
            .select('id, slug, title, owner_id, category, difficulty, recruitment_status, is_completed, is_hidden')
            .in('id', allProjIds),
          adminSb.from('project_members').select('project_id').in('project_id', allProjIds),
          ownedRes.data.length > 0
            ? adminSb
                .from('project_applications')
                .select('project_id')
                .in('project_id', ownedRes.data.map((p) => String(p.id)))
                .eq('status', 'pending')
            : Promise.resolve({ data: [] }),
        ])
      : [{ data: [] }, { data: [] }, { data: [] }];

    const projMap = new Map((allProjsRes.data || []).map((p) => [String(p.id), p]));
    const profileNames = new Map(
      (profilesRes.data || []).map((p) => [
        String(p.user_id),
        String(p.display_name || p.full_name || 'Member'),
      ]),
    );
    const memberCounts = new Map<string, number>();
    for (const m of allMembersRes.data || []) {
      const k = String(m.project_id);
      memberCounts.set(k, (memberCounts.get(k) || 0) + 1);
    }
    const pendingCounts = new Map<string, number>();
    for (const a of pendingAppsRes.data || []) {
      const k = String(a.project_id);
      pendingCounts.set(k, (pendingCounts.get(k) || 0) + 1);
    }

    const createdProjects = ownedRes.data.map((p) => ({
      ...p,
      member_count: memberCounts.get(String(p.id)) || 0,
      pending_applications: pendingCounts.get(String(p.id)) || 0,
    }));

    const joinedProjects = (membershipsRes.data || [])
      .map((m) => {
        const p = projMap.get(String(m.project_id));
        if (!p || p.owner_id === userId || p.is_hidden) return null;
        return {
          id: p.id,
          slug: p.slug,
          title: p.title,
          category: p.category,
          difficulty: p.difficulty,
          recruitment_status: p.recruitment_status,
          is_completed: p.is_completed,
          role: m.role,
          owner_name: profileNames.get(String(p.owner_id)) || 'Member',
          member_count: memberCounts.get(String(p.id)) || 0,
        };
      })
      .filter(Boolean);

    const myApplications = (appsRes.data || []).map((a) => {
      const p = projMap.get(String(a.project_id));
      return {
        ...a,
        relevant_skills: JSON.stringify(toStringArray(a.relevant_skills)),
        project_title: p?.title || 'Project',
        project_slug: p?.slug || '',
        category: p?.category || '',
      };
    });

    res.json({ createdProjects, joinedProjects, myApplications });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load teams.' });
  }
});

// Create Project
const createProjectSchema = z.object({
  title: z.string().min(3).max(120),
  summary: z.string().min(10).max(280),
  description: z.string().min(20).max(4000),
  problemStatement: z.string().min(10).max(2000),
  objectives: z.string().min(10).max(2000),
  category: z.string().min(2).max(80),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  requiredSkillIds: z.array(z.string()).max(20).optional().default([]),
  techStack: z.array(z.string()).min(1, 'Enter at least one technology in Preferred Tech Stack.').max(20),
  expectedTeamSize: z.number().int().min(1).max(30),
  requiredRoles: z.array(z.string()).min(1, 'Select at least one required team role.').max(15),
  estimatedDuration: z.string().min(2).max(60),
  recruitmentStatus: z.enum(['open', 'paused', 'closed']).default('open'),
  visibility: z.enum(['members_only', 'public_summary']).default('members_only'),
  githubRepoUrl: z.string().max(300).optional().default(''),
});

router.post('/projects', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const parsed = createProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const msg = firstIssue?.message || 'Please complete all required project fields.';
    res.status(400).json({ error: msg });
    return;
  }
  const d = parsed.data;
  const userId = req.authUser!.id;

  // Enforce selecting at least one directory skill when active skills exist in Supabase
  if (d.requiredSkillIds.length === 0) {
    const { count: activeSkillsCount } = await adminSb
      .from('skills')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', true);
    if ((activeSkillsCount || 0) > 0) {
      res.status(400).json({ error: 'Select at least one required technical skill.' });
      return;
    }
  }

  const { data: flag } = await adminSb
    .from('feature_flags')
    .select('enabled')
    .eq('key', 'project_creation')
    .maybeSingle();
  if (flag && flag.enabled === false) {
    res.status(403).json({ error: 'Project creation is currently disabled by administrators.' });
    return;
  }

  const slug = await uniqueProjectSlugSupabase(d.title);
  const { data: created, error } = await adminSb
    .from('projects')
    .insert({
      slug,
      owner_id: userId,
      title: d.title.trim(),
      summary: d.summary.trim(),
      description: d.description.trim(),
      problem_statement: d.problemStatement.trim(),
      objectives: d.objectives.trim(),
      category: d.category,
      difficulty: d.difficulty,
      tech_stack: d.techStack,
      expected_team_size: d.expectedTeamSize,
      required_roles: d.requiredRoles,
      estimated_duration: d.estimatedDuration.trim(),
      recruitment_status: d.recruitmentStatus,
      visibility: d.visibility,
      github_repo_url: sanitizeUrl(d.githubRepoUrl),
    })
    .select('id, slug')
    .single();

  if (error || !created) {
    res.status(500).json({ error: error?.message || 'Unable to create project.' });
    return;
  }

  const projectId = String(created.id);
  if (d.requiredSkillIds.length > 0) {
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const validSkillIds = Array.from(new Set(d.requiredSkillIds.filter((s) => uuidPattern.test(s))));
    if (validSkillIds.length > 0) {
      const { error: psErr } = await adminSb
        .from('project_skills')
        .upsert(validSkillIds.map((skill_id) => ({ project_id: projectId, skill_id })));
      if (psErr) {
        console.error('[DEVBUILD Create Project] project_skills insert failed:', psErr.message);
      }
    }
  }

  await adminSb.from('project_members').insert({
    project_id: projectId,
    user_id: userId,
    role: 'Project Owner',
    is_admin: true,
  });

  const { data: conv } = await adminSb
    .from('conversations')
    .insert({
      type: 'project',
      name: `${d.title.trim()} — Team Chat`,
      project_id: projectId,
      created_by: userId,
    })
    .select('id')
    .maybeSingle();

  if (conv?.id) {
    await adminSb.from('conversation_members').insert({
      conversation_id: conv.id,
      user_id: userId,
      is_admin: true,
    });
  }

  res.status(201).json({ id: projectId, slug: created.slug });
});

// Get Project Details (Active Members)
router.get('/projects/:slug', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  try {
    const { data: row, error } = await adminSb
      .from('projects')
      .select('*')
      .eq('slug', req.params.slug)
      .eq('is_hidden', false)
      .maybeSingle();

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const projectId = String(row.id);
    const [ownerRes, projSkillsRes, skillsRes, membersRes, bookmarkRes, myAppRes] = await Promise.all([
      adminSb
        .from('profiles')
        .select('user_id, display_name, full_name, username, avatar_url, specialisation')
        .eq('user_id', row.owner_id)
        .maybeSingle(),
      adminSb.from('project_skills').select('skill_id').eq('project_id', projectId),
      adminSb.from('skills').select('id, name'),
      adminSb
        .from('project_members')
        .select('id, user_id, role, is_admin, joined_at')
        .eq('project_id', projectId)
        .order('is_admin', { ascending: false })
        .order('joined_at', { ascending: true }),
      adminSb
        .from('project_bookmarks')
        .select('project_id')
        .eq('project_id', projectId)
        .eq('user_id', userId)
        .maybeSingle(),
      adminSb
        .from('project_applications')
        .select('*')
        .eq('project_id', projectId)
        .eq('applicant_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const memberIds = (membersRes.data || []).map((m) => String(m.user_id));
    const memberProfilesRes = memberIds.length
      ? await adminSb
          .from('profiles')
          .select('user_id, username, display_name, full_name, avatar_url, specialisation')
          .in('user_id', memberIds)
      : { data: [] };
    const mpMap = new Map((memberProfilesRes.data || []).map((p) => [String(p.user_id), p]));
    const skillMap = new Map((skillsRes.data || []).map((s) => [String(s.id), String(s.name)]));
    const skills = (projSkillsRes.data || [])
      .map((ps) => ({ id: String(ps.skill_id), name: skillMap.get(String(ps.skill_id)) || '' }))
      .filter((s) => Boolean(s.name));

    const members = (membersRes.data || []).map((m) => {
      const mp = mpMap.get(String(m.user_id));
      return {
        id: m.id,
        user_id: m.user_id,
        role: m.role,
        is_admin: m.is_admin ? 1 : 0,
        joined_at: m.joined_at,
        username: mp?.username || 'member',
        display_name: mp?.display_name || mp?.full_name || 'Member',
        avatar_url: mp?.avatar_url || null,
        specialisation: mp?.specialisation || '',
      };
    });

    const myMem = (membersRes.data || []).find((m) => String(m.user_id) === userId);
    const owner = ownerRes.data;
    res.json({
      project: {
        id: projectId,
        slug: String(row.slug),
        ownerId: String(row.owner_id),
        ownerName: String(owner?.display_name || owner?.full_name || 'Member'),
        ownerUsername: String(owner?.username || 'member'),
        ownerAvatar: owner?.avatar_url ?? null,
        ownerSpecialisation: String(owner?.specialisation || ''),
        title: String(row.title),
        summary: String(row.summary),
        description: String(row.description),
        problemStatement: String(row.problem_statement || ''),
        objectives: String(row.objectives || ''),
        category: String(row.category),
        difficulty: String(row.difficulty),
        techStack: toStringArray(row.tech_stack),
        expectedTeamSize: Number(row.expected_team_size),
        requiredRoles: toStringArray(row.required_roles),
        estimatedDuration: String(row.estimated_duration),
        recruitmentStatus: String(row.recruitment_status),
        visibility: String(row.visibility),
        isFeatured: Boolean(row.is_featured),
        isCompleted: Boolean(row.is_completed),
        isBookmarked: Boolean(bookmarkRes.data),
        skills,
        members,
        createdAt: String(row.created_at),
      },
      myMembership: myMem ? { id: String(myMem.id), role: String(myMem.role), is_admin: myMem.is_admin ? 1 : 0 } : null,
      myApplication: myAppRes.data || null,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load project.' });
  }
});

// Toggle Project Bookmark
router.post('/projects/:slug/bookmark', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const { data: proj } = await adminSb.from('projects').select('id').eq('slug', req.params.slug).maybeSingle();
  if (!proj) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const { data: existing } = await adminSb
    .from('project_bookmarks')
    .select('project_id')
    .eq('user_id', userId)
    .eq('project_id', proj.id)
    .maybeSingle();
  if (existing) {
    await adminSb.from('project_bookmarks').delete().eq('user_id', userId).eq('project_id', proj.id);
    res.json({ bookmarked: false });
  } else {
    await adminSb.from('project_bookmarks').insert({ user_id: userId, project_id: proj.id });
    res.json({ bookmarked: true });
  }
});

// Apply to Join Project
const applySchema = z.object({
  relevantSkills: z.array(z.string()).min(1),
  experienceSummary: z.string().min(10).max(1000),
  reason: z.string().min(10).max(1500),
  message: z.string().max(1000).optional().default(''),
  preferredRole: z.string().min(2).max(80),
});

router.post('/projects/:slug/apply', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const parsed = applySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Complete your relevant skills, experience, role, and reason for applying.' });
    return;
  }

  const { data: proj } = await adminSb
    .from('projects')
    .select('id, owner_id, title, slug, recruitment_status')
    .eq('slug', req.params.slug)
    .eq('is_hidden', false)
    .maybeSingle();

  if (!proj) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  if (proj.recruitment_status !== 'open') {
    res.status(400).json({ error: 'Recruitment is not currently open for this project.' });
    return;
  }
  if (await getSupabaseMembership(String(proj.id), userId)) {
    res.status(400).json({ error: 'You are already a member of this project.' });
    return;
  }
  const { data: existingPending } = await adminSb
    .from('project_applications')
    .select('id')
    .eq('project_id', proj.id)
    .eq('applicant_id', userId)
    .eq('status', 'pending')
    .maybeSingle();
  if (existingPending) {
    res.status(409).json({ error: 'You already have a pending application for this project.' });
    return;
  }

  const { data: inserted, error } = await adminSb
    .from('project_applications')
    .insert({
      project_id: proj.id,
      applicant_id: userId,
      relevant_skills: parsed.data.relevantSkills,
      experience_summary: parsed.data.experienceSummary.trim(),
      reason: parsed.data.reason.trim(),
      message: parsed.data.message.trim(),
      preferred_role: parsed.data.preferredRole.trim(),
      status: 'pending',
    })
    .select('id')
    .single();

  if (error || !inserted) {
    res.status(500).json({ error: error?.message || 'Unable to submit application.' });
    return;
  }

  await notifyUser({
    userId: String(proj.owner_id),
    type: 'application_update',
    title: `New application for ${proj.title}`,
    body: `${req.authUser!.profile?.displayName || 'A developer'} applied for ${parsed.data.preferredRole}.`,
    linkUrl: `/app/projects/${proj.slug}/workspace`,
    dedupeKey: `proj_app:${inserted.id}`,
  });

  res.status(201).json({ id: inserted.id, status: 'pending' });
});

router.post('/applications/:id/withdraw', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const { data: app } = await adminSb
    .from('project_applications')
    .select('id, applicant_id, status')
    .eq('id', req.params.id)
    .maybeSingle();
  if (!app || app.applicant_id !== userId) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }
  if (app.status !== 'pending') {
    res.status(400).json({ error: 'Only pending applications can be withdrawn.' });
    return;
  }
  await adminSb
    .from('project_applications')
    .update({ status: 'withdrawn', updated_at: new Date().toISOString() })
    .eq('id', app.id);
  res.json({ status: 'withdrawn' });
});

// PRIVATE PROJECT WORKSPACE
router.get('/projects/:slug/workspace', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const sbAuthz = await getAuthorizedWorkspaceProjectSupabase(req.params.slug, userId);
  if ('error' in sbAuthz) {
    res.status(sbAuthz.errorStatus).json({ error: sbAuthz.error });
    return;
  }
  const { proj, membership } = sbAuthz;
  const projectId = String(proj.id);

  const [membersRes, appsRes, milestonesRes, tasksRes, updatesRes, reviewsRes, convRes, showcaseRes, profilesRes] =
    await Promise.all([
      adminSb
        .from('project_members')
        .select('id, user_id, role, is_admin, joined_at')
        .eq('project_id', projectId)
        .order('is_admin', { ascending: false })
        .order('joined_at', { ascending: true }),
      proj.owner_id === userId || membership.is_admin
        ? adminSb
            .from('project_applications')
            .select('*')
            .eq('project_id', projectId)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [] }),
      adminSb
        .from('milestones')
        .select('*')
        .eq('project_id', projectId)
        .order('due_date', { ascending: true })
        .order('created_at', { ascending: true }),
      adminSb.from('tasks').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
      adminSb
        .from('project_updates')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false }),
      adminSb
        .from('code_reviews')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false }),
      adminSb
        .from('conversations')
        .select('id')
        .eq('project_id', projectId)
        .eq('type', 'project')
        .maybeSingle(),
      adminSb
        .from('showcase_entries')
        .select('id, slug, status, review_note')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      adminSb.from('profiles').select('user_id, username, display_name, full_name, avatar_url, specialisation, experience_level'),
    ]);

  const pMap = new Map((profilesRes.data || []).map((p) => [String(p.user_id), p]));
  const nameOf = (uidVal: unknown) => {
    const p = pMap.get(String(uidVal || ''));
    return String(p?.display_name || p?.full_name || 'Member');
  };

  const reviewIds = (reviewsRes.data || []).map((r) => String(r.id));
  const reviewCommentsRes = reviewIds.length
    ? await adminSb.from('code_review_comments').select('review_id').in('review_id', reviewIds)
    : { data: [] };
  const rcCounts = new Map<string, number>();
  for (const c of reviewCommentsRes.data || []) {
    const k = String(c.review_id);
    rcCounts.set(k, (rcCounts.get(k) || 0) + 1);
  }

  const members = (membersRes.data || []).map((m) => {
    const p = pMap.get(String(m.user_id));
    return {
      ...m,
      is_admin: m.is_admin ? 1 : 0,
      username: p?.username || 'member',
      display_name: p?.display_name || p?.full_name || 'Member',
      avatar_url: p?.avatar_url || null,
      specialisation: p?.specialisation || '',
      experience_level: p?.experience_level || '',
    };
  });

  const applications = [...(appsRes.data || [])]
    .sort((a, b) => {
      const ra = a.status === 'pending' ? 1 : 2;
      const rb = b.status === 'pending' ? 1 : 2;
      if (ra !== rb) return ra - rb;
      return String(b.created_at).localeCompare(String(a.created_at));
    })
    .map((a) => {
      const p = pMap.get(String(a.applicant_id));
      return {
        ...a,
        relevant_skills: JSON.stringify(toStringArray(a.relevant_skills)),
        username: p?.username || 'member',
        display_name: p?.display_name || p?.full_name || 'Member',
        avatar_url: p?.avatar_url || null,
        specialisation: p?.specialisation || '',
        experience_level: p?.experience_level || '',
      };
    });

  const rawTasks = tasksRes.data || [];
  const milestoneMap = new Map((milestonesRes.data || []).map((m) => [String(m.id), String(m.title)]));

  const milestones = (milestonesRes.data || []).map((m) => {
    const mTasks = rawTasks.filter((t) => String(t.milestone_id || '') === String(m.id));
    return {
      ...m,
      total_tasks: mTasks.length,
      completed_tasks: mTasks.filter((t) => t.status === 'Completed').length,
    };
  });

  const priorityRank: Record<string, number> = { Urgent: 1, High: 2, Medium: 3, Low: 4 };
  const tasks = [...rawTasks]
    .sort((a, b) => (priorityRank[String(a.priority)] || 4) - (priorityRank[String(b.priority)] || 4))
    .map((t) => ({
      ...t,
      assignee_name: t.assigned_to ? nameOf(t.assigned_to) : null,
      assignee_username: t.assigned_to ? pMap.get(String(t.assigned_to))?.username || null : null,
      creator_name: nameOf(t.created_by),
      milestone_title: t.milestone_id ? milestoneMap.get(String(t.milestone_id)) || null : null,
    }));

  const updates = (updatesRes.data || []).map((u) => ({
    ...u,
    author_name: nameOf(u.author_id),
    author_username: pMap.get(String(u.author_id))?.username || 'member',
  }));

  const codeReviews = (reviewsRes.data || []).map((r) => ({
    ...r,
    author_name: nameOf(r.author_id),
    author_username: pMap.get(String(r.author_id))?.username || 'member',
    comment_count: rcCounts.get(String(r.id)) || 0,
  }));

  res.json({
    project: {
      ...proj,
      techStack: toStringArray(proj.tech_stack),
      requiredRoles: toStringArray(proj.required_roles),
      githubPrUrls: toStringArray(proj.github_pr_urls),
      isFeatured: Boolean(proj.is_featured),
      isCompleted: Boolean(proj.is_completed),
    },
    myMembership: { ...membership, is_admin: membership.is_admin ? 1 : 0 },
    members,
    applications,
    milestones,
    tasks,
    updates,
    codeReviews,
    projectConversationId: convRes.data?.id ?? null,
    showcaseSubmission: showcaseRes.data ?? null,
  });
});

// Decide application
router.post('/projects/:slug/applications/:appId/decide', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const decision = String(req.body?.decision || '');
  const assignedRole = String(req.body?.role || '').trim();
  if (!['accepted', 'declined'].includes(decision)) {
    res.status(400).json({ error: 'Decision must be accepted or declined.' });
    return;
  }

  const sbAuthz = await getAuthorizedWorkspaceProjectSupabase(req.params.slug, userId);
  if ('error' in sbAuthz) {
    res.status(sbAuthz.errorStatus).json({ error: sbAuthz.error });
    return;
  }
  if (sbAuthz.proj.owner_id !== userId && !sbAuthz.membership.is_admin) {
    res.status(403).json({ error: 'Only project owners or team managers can review applications.' });
    return;
  }

  const projectId = String(sbAuthz.proj.id);
  const { data: app } = await adminSb
    .from('project_applications')
    .select('id, applicant_id, preferred_role, status')
    .eq('id', req.params.appId)
    .eq('project_id', projectId)
    .maybeSingle();

  if (!app || app.status !== 'pending') {
    res.status(404).json({ error: 'Pending application not found.' });
    return;
  }

  await adminSb
    .from('project_applications')
    .update({ status: decision, reviewed_by: userId, updated_at: new Date().toISOString() })
    .eq('id', app.id);

  if (decision === 'accepted') {
    const role = assignedRole || String(app.preferred_role || 'Member');
    await adminSb.from('project_members').upsert(
      {
        project_id: projectId,
        user_id: app.applicant_id,
        role,
        is_admin: role === 'Project Manager',
      },
      { onConflict: 'project_id,user_id', ignoreDuplicates: true },
    );

    const { data: conv } = await adminSb
      .from('conversations')
      .select('id')
      .eq('project_id', projectId)
      .eq('type', 'project')
      .maybeSingle();
    if (conv?.id) {
      await adminSb.from('conversation_members').upsert(
        { conversation_id: conv.id, user_id: app.applicant_id, is_admin: false },
        { onConflict: 'conversation_id,user_id', ignoreDuplicates: true },
      );
    }

    await notifyUser({
      userId: String(app.applicant_id),
      type: 'team_membership',
      title: `Welcome to ${sbAuthz.proj.title}`,
      body: `Your application was accepted as ${role}. You now have access to the project workspace.`,
      linkUrl: `/app/projects/${sbAuthz.proj.slug}/workspace`,
      dedupeKey: `team_join:${projectId}:${app.applicant_id}`,
    });
  } else {
    await notifyUser({
      userId: String(app.applicant_id),
      type: 'application_update',
      title: `Application update for ${sbAuthz.proj.title}`,
      body: 'Your collaboration application was not accepted at this time.',
      linkUrl: `/app/projects/${sbAuthz.proj.slug}`,
      dedupeKey: `app_declined:${app.id}`,
    });
  }

  res.json({ status: decision });
});

// Update member role
router.patch('/projects/:slug/members/:memberId', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const role = String(req.body?.role || '').trim();
  if (!role) {
    res.status(400).json({ error: 'Role name is required.' });
    return;
  }
  const isAdmin = role === 'Project Manager' || role === 'Project Owner';

  const sbAuthz = await getAuthorizedWorkspaceProjectSupabase(req.params.slug, userId);
  if ('error' in sbAuthz) {
    res.status(sbAuthz.errorStatus).json({ error: sbAuthz.error });
    return;
  }
  if (sbAuthz.proj.owner_id !== userId && !sbAuthz.membership.is_admin) {
    res.status(403).json({ error: 'Only project owners or managers can update team roles.' });
    return;
  }
  await adminSb
    .from('project_members')
    .update({ role, is_admin: isAdmin })
    .eq('id', req.params.memberId)
    .eq('project_id', String(sbAuthz.proj.id));
  res.json({ ok: true });
});

// Remove member (revokes private project chat access)
router.delete('/projects/:slug/members/:memberId', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const sbAuthz = await getAuthorizedWorkspaceProjectSupabase(req.params.slug, userId);
  if ('error' in sbAuthz) {
    res.status(sbAuthz.errorStatus).json({ error: sbAuthz.error });
    return;
  }
  const projectId = String(sbAuthz.proj.id);
  const { data: target } = await adminSb
    .from('project_members')
    .select('user_id')
    .eq('id', req.params.memberId)
    .eq('project_id', projectId)
    .maybeSingle();
  if (!target) {
    res.status(404).json({ error: 'Team member not found.' });
    return;
  }
  if (target.user_id === sbAuthz.proj.owner_id) {
    res.status(400).json({ error: 'Project owner cannot be removed.' });
    return;
  }
  if (sbAuthz.proj.owner_id !== userId && !sbAuthz.membership.is_admin && target.user_id !== userId) {
    res.status(403).json({ error: 'Not authorized to remove this member.' });
    return;
  }
  await adminSb.from('project_members').delete().eq('id', req.params.memberId);
  const { data: conv } = await adminSb
    .from('conversations')
    .select('id')
    .eq('project_id', projectId)
    .eq('type', 'project')
    .maybeSingle();
  if (conv?.id) {
    await adminSb
      .from('conversation_members')
      .delete()
      .eq('conversation_id', conv.id)
      .eq('user_id', target.user_id);
  }
  res.json({ ok: true });
});

// Invite Developer to Project
router.post('/projects/:slug/invite', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const targetUserId = String(req.body?.userId || '');
  if (!targetUserId) {
    res.status(400).json({ error: 'Target developer is required.' });
    return;
  }
  const sbAuthz = await getAuthorizedWorkspaceProjectSupabase(req.params.slug, userId);
  if ('error' in sbAuthz) {
    res.status(sbAuthz.errorStatus).json({ error: sbAuthz.error });
    return;
  }
  await notifyUser({
    userId: targetUserId,
    type: 'application_update',
    title: `Project invitation: ${sbAuthz.proj.title}`,
    body: `${req.authUser!.profile?.displayName || 'A project lead'} invited you to collaborate on ${sbAuthz.proj.title}.`,
    linkUrl: `/app/projects/${sbAuthz.proj.slug}`,
    dedupeKey: `proj_invite:${sbAuthz.proj.id}:${targetUserId}`,
  });
  res.json({ ok: true });
});

// Tasks CRUD
const taskSchema = z.object({
  title: z.string().min(2).max(160),
  description: z.string().max(2000).optional().default(''),
  assignedTo: z.string().nullable().optional(),
  priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).default('Medium'),
  status: z.enum(['Backlog', 'To Do', 'In Progress', 'In Review', 'Completed']).default('To Do'),
  dueDate: z.string().max(40).optional().default(''),
  milestoneId: z.string().nullable().optional(),
});

router.post('/projects/:slug/tasks', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const parsed = taskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid task title and fields are required.' });
    return;
  }
  const d = parsed.data;
  const sbAuthz = await getAuthorizedWorkspaceProjectSupabase(req.params.slug, userId);
  if ('error' in sbAuthz) {
    res.status(sbAuthz.errorStatus).json({ error: sbAuthz.error });
    return;
  }
  const { data: created, error } = await adminSb
    .from('tasks')
    .insert({
      project_id: String(sbAuthz.proj.id),
      milestone_id: d.milestoneId || null,
      title: d.title.trim(),
      description: d.description.trim(),
      assigned_to: d.assignedTo || null,
      priority: d.priority,
      status: d.status,
      due_date: d.dueDate,
      created_by: userId,
    })
    .select('id')
    .single();
  if (error || !created) {
    res.status(500).json({ error: error?.message || 'Unable to create task.' });
    return;
  }
  if (d.assignedTo && d.assignedTo !== userId) {
    await notifyUser({
      userId: d.assignedTo,
      type: 'task_assignment',
      title: `Task assigned in ${sbAuthz.proj.title}`,
      body: d.title.trim(),
      linkUrl: `/app/projects/${sbAuthz.proj.slug}/workspace`,
      dedupeKey: `task_assign:${created.id}:${d.assignedTo}`,
    });
  }
  res.status(201).json({ id: created.id });
});

router.patch('/projects/:slug/tasks/:taskId', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const sbAuthz = await getAuthorizedWorkspaceProjectSupabase(req.params.slug, userId);
  if ('error' in sbAuthz) {
    res.status(sbAuthz.errorStatus).json({ error: sbAuthz.error });
    return;
  }
  const projectId = String(sbAuthz.proj.id);
  const { data: existing } = await adminSb
    .from('tasks')
    .select('*')
    .eq('id', req.params.taskId)
    .eq('project_id', projectId)
    .maybeSingle();
  if (!existing) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  const nextStatus = req.body.status ?? existing.status;
  const nextPriority = req.body.priority ?? existing.priority;
  const nextAssignedTo = req.body.assignedTo !== undefined ? req.body.assignedTo : existing.assigned_to;
  const nextTitle = req.body.title ? String(req.body.title).trim() : String(existing.title);
  const nextDesc = req.body.description !== undefined ? String(req.body.description) : String(existing.description);
  const nextDue = req.body.dueDate !== undefined ? String(req.body.dueDate) : String(existing.due_date);
  const nextMilestone = req.body.milestoneId !== undefined ? req.body.milestoneId : existing.milestone_id;

  const { error } = await adminSb
    .from('tasks')
    .update({
      title: nextTitle,
      description: nextDesc,
      assigned_to: nextAssignedTo || null,
      priority: nextPriority,
      status: nextStatus,
      due_date: nextDue,
      milestone_id: nextMilestone || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', req.params.taskId);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  if (nextAssignedTo && nextAssignedTo !== existing.assigned_to && nextAssignedTo !== userId) {
    await notifyUser({
      userId: String(nextAssignedTo),
      type: 'task_assignment',
      title: `Task assigned in ${sbAuthz.proj.title}`,
      body: nextTitle,
      linkUrl: `/app/projects/${sbAuthz.proj.slug}/workspace`,
    });
  }
  res.json({ ok: true });
});

router.delete('/projects/:slug/tasks/:taskId', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const sbAuthz = await getAuthorizedWorkspaceProjectSupabase(req.params.slug, userId);
  if ('error' in sbAuthz) {
    res.status(sbAuthz.errorStatus).json({ error: sbAuthz.error });
    return;
  }
  await adminSb.from('tasks').delete().eq('id', req.params.taskId).eq('project_id', String(sbAuthz.proj.id));
  res.json({ ok: true });
});

// Milestones
router.post('/projects/:slug/milestones', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const schema = z.object({
    title: z.string().min(2).max(140),
    description: z.string().max(1000).optional().default(''),
    startDate: z.string().max(30).optional().default(''),
    dueDate: z.string().max(30).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid milestone title is required.' });
    return;
  }
  const sbAuthz = await getAuthorizedWorkspaceProjectSupabase(req.params.slug, userId);
  if ('error' in sbAuthz) {
    res.status(sbAuthz.errorStatus).json({ error: sbAuthz.error });
    return;
  }
  if (sbAuthz.proj.owner_id !== userId && !sbAuthz.membership.is_admin) {
    res.status(403).json({ error: 'Only project owners or managers can create milestones.' });
    return;
  }
  const { data: created, error } = await adminSb
    .from('milestones')
    .insert({
      project_id: String(sbAuthz.proj.id),
      title: parsed.data.title.trim(),
      description: parsed.data.description.trim(),
      start_date: parsed.data.startDate,
      due_date: parsed.data.dueDate,
      created_by: userId,
    })
    .select('id')
    .single();
  if (error || !created) {
    res.status(500).json({ error: error?.message || 'Unable to create milestone.' });
    return;
  }
  res.status(201).json({ id: created.id });
});

router.patch('/projects/:slug/milestones/:id', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const sbAuthz = await getAuthorizedWorkspaceProjectSupabase(req.params.slug, userId);
  if ('error' in sbAuthz) {
    res.status(sbAuthz.errorStatus).json({ error: sbAuthz.error });
    return;
  }
  if (sbAuthz.proj.owner_id !== userId && !sbAuthz.membership.is_admin) {
    res.status(403).json({ error: 'Only project owners or managers can update milestones.' });
    return;
  }
  await adminSb
    .from('milestones')
    .update({ is_completed: Boolean(req.body.isCompleted), updated_at: new Date().toISOString() })
    .eq('id', req.params.id)
    .eq('project_id', String(sbAuthz.proj.id));
  res.json({ ok: true });
});

// Progress Updates
router.post('/projects/:slug/updates', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const schema = z.object({
    title: z.string().min(2).max(140),
    body: z.string().min(5).max(3000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide update title and body.' });
    return;
  }
  const sbAuthz = await getAuthorizedWorkspaceProjectSupabase(req.params.slug, userId);
  if ('error' in sbAuthz) {
    res.status(sbAuthz.errorStatus).json({ error: sbAuthz.error });
    return;
  }
  const { data: created, error } = await adminSb
    .from('project_updates')
    .insert({
      project_id: String(sbAuthz.proj.id),
      author_id: userId,
      title: parsed.data.title.trim(),
      body: parsed.data.body.trim(),
    })
    .select('id')
    .single();
  if (error || !created) {
    res.status(500).json({ error: error?.message || 'Unable to post update.' });
    return;
  }
  res.status(201).json({ id: created.id });
});

// Project Settings & Repository Links
router.patch('/projects/:slug/settings', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const userId = req.authUser!.id;
  const sbAuthz = await getAuthorizedWorkspaceProjectSupabase(req.params.slug, userId);
  if ('error' in sbAuthz) {
    res.status(sbAuthz.errorStatus).json({ error: sbAuthz.error });
    return;
  }
  if (sbAuthz.proj.owner_id !== userId && !sbAuthz.membership.is_admin) {
    res.status(403).json({ error: 'Only project owners or managers can modify project settings.' });
    return;
  }
  const p = sbAuthz.proj;
  const prUrls = Array.isArray(req.body.githubPrUrls)
    ? req.body.githubPrUrls.map((u: unknown) => sanitizeUrl(String(u))).filter(Boolean)
    : toStringArray(p.github_pr_urls);

  const { error } = await adminSb
    .from('projects')
    .update({
      title: req.body.title ? String(req.body.title).trim() : String(p.title),
      summary: req.body.summary ? String(req.body.summary).trim() : String(p.summary),
      recruitment_status: ['open', 'paused', 'closed', 'archived'].includes(req.body.recruitmentStatus)
        ? req.body.recruitmentStatus
        : String(p.recruitment_status),
      visibility: ['members_only', 'public_summary'].includes(req.body.visibility)
        ? req.body.visibility
        : String(p.visibility),
      is_completed: req.body.isCompleted !== undefined ? Boolean(req.body.isCompleted) : Boolean(p.is_completed),
      expected_team_size: req.body.expectedTeamSize ? Number(req.body.expectedTeamSize) : Number(p.expected_team_size),
      github_repo_url:
        req.body.githubRepoUrl !== undefined
          ? sanitizeUrl(String(req.body.githubRepoUrl))
          : String(p.github_repo_url || ''),
      github_pr_urls: prUrls,
      live_deployment_url:
        req.body.liveDeploymentUrl !== undefined
          ? sanitizeUrl(String(req.body.liveDeploymentUrl))
          : String(p.live_deployment_url || ''),
      docs_url: req.body.docsUrl !== undefined ? sanitizeUrl(String(req.body.docsUrl)) : String(p.docs_url || ''),
      updated_at: new Date().toISOString(),
    })
    .eq('id', String(p.id));

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json({ ok: true });
});

export default router;
