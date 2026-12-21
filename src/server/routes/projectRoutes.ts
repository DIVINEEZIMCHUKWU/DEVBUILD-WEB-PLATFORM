import { Router } from 'express';
import { z } from 'zod';
import { createNotification, db, slugify, uid } from '../db.ts';
import { requireActiveMember, safeJsonArray, sanitizeUrl, type AuthedRequest } from '../auth.ts';
import { broadcastToUser } from '../realtime.ts';

const router = Router();

function uniqueProjectSlug(title: string): string {
  const base = slugify(title) || 'project';
  let slug = base;
  let i = 1;
  while (db.prepare('SELECT 1 FROM projects WHERE slug = ?').get(slug)) {
    slug = `${base}-${i++}`;
  }
  return slug;
}

function getMembership(projectId: string, userId: string): { id: string; role: string; is_admin: number } | undefined {
  return db
    .prepare('SELECT id, role, is_admin FROM project_members WHERE project_id = ? AND user_id = ?')
    .get(projectId, userId) as { id: string; role: string; is_admin: number } | undefined;
}

// Public summary list for Landing Page Featured Projects (safe fields only — no private member details)
router.get('/public/projects', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT p.id, p.slug, p.title, p.summary, p.category, p.difficulty, p.expected_team_size,
              p.estimated_duration, p.recruitment_status, p.is_featured, p.created_at,
              (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) as member_count
       FROM projects p
       WHERE p.is_hidden = 0 AND p.visibility = 'public_summary' AND p.recruitment_status != 'archived'
       ORDER BY p.is_featured DESC, p.created_at DESC
       LIMIT 6`,
    )
    .all();

  const skillStmt = db.prepare(`
    SELECT s.name FROM project_skills ps JOIN skills s ON s.id = ps.skill_id WHERE ps.project_id = ?
  `);

  const projects = (rows as Array<Record<string, unknown>>).map((r) => ({
    ...r,
    skills: (skillStmt.all(String(r.id)) as Array<{ name: string }>).map((s) => s.name),
  }));

  res.json({ projects });
});

// Explore Projects (Active Members)
router.get('/projects', requireActiveMember, (req: AuthedRequest, res) => {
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

  let where = `p.is_hidden = 0 AND p.recruitment_status != 'archived'`;
  const params: Array<string | number> = [];

  if (q) {
    where += ` AND (LOWER(p.title) LIKE ? OR LOWER(p.summary) LIKE ? OR LOWER(p.tech_stack) LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (category) {
    where += ` AND p.category = ?`;
    params.push(category);
  }
  if (difficulty) {
    where += ` AND p.difficulty = ?`;
    params.push(difficulty);
  }
  if (openOnly) {
    where += ` AND p.recruitment_status = 'open'`;
  }
  if (skillId) {
    where += ` AND EXISTS (SELECT 1 FROM project_skills ps WHERE ps.project_id = p.id AND ps.skill_id = ?)`;
    params.push(skillId);
  }
  if (bookmarkedOnly) {
    where += ` AND EXISTS (SELECT 1 FROM project_bookmarks pb WHERE pb.project_id = p.id AND pb.user_id = ?)`;
    params.push(userId);
  }

  const total = (
    db.prepare(`SELECT COUNT(*) as c FROM projects p WHERE ${where}`).get(...params) as { c: number }
  ).c;

  const rows = db
    .prepare(
      `SELECT p.*, pr.display_name as owner_name, pr.username as owner_username,
              (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) as member_count,
              EXISTS(SELECT 1 FROM project_bookmarks pb WHERE pb.project_id = p.id AND pb.user_id = ?) as is_bookmarked
       FROM projects p
       JOIN profiles pr ON pr.user_id = p.owner_id
       WHERE ${where}
       ORDER BY p.is_featured DESC, p.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(userId, ...params, limit, offset) as Array<Record<string, unknown>>;

  const skillStmt = db.prepare(`
    SELECT s.id, s.name FROM project_skills ps JOIN skills s ON s.id = ps.skill_id WHERE ps.project_id = ?
  `);

  const projects = rows.map((r) => ({
    id: String(r.id),
    slug: String(r.slug),
    title: String(r.title),
    summary: String(r.summary),
    category: String(r.category),
    difficulty: String(r.difficulty),
    expectedTeamSize: Number(r.expected_team_size),
    memberCount: Number(r.member_count),
    estimatedDuration: String(r.estimated_duration),
    recruitmentStatus: String(r.recruitment_status),
    visibility: String(r.visibility),
    isFeatured: Boolean(r.is_featured),
    isCompleted: Boolean(r.is_completed),
    ownerId: String(r.owner_id),
    ownerName: String(r.owner_name),
    ownerUsername: String(r.owner_username),
    techStack: safeJsonArray(r.tech_stack as string),
    requiredRoles: safeJsonArray(r.required_roles as string),
    skills: (skillStmt.all(String(r.id)) as Array<{ name: string }>).map((s) => s.name),
    isBookmarked: Boolean(r.is_bookmarked),
    createdAt: String(r.created_at),
  }));

  res.json({
    projects,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});

// My Teams & Applications Hub
router.get('/teams', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const createdProjects = db
    .prepare(
      `SELECT p.id, p.slug, p.title, p.category, p.difficulty, p.recruitment_status, p.expected_team_size, p.is_completed,
              (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) as member_count,
              (SELECT COUNT(*) FROM project_applications pa WHERE pa.project_id = p.id AND pa.status = 'pending') as pending_applications
       FROM projects p
       WHERE p.owner_id = ? AND p.is_hidden = 0
       ORDER BY p.created_at DESC`,
    )
    .all(userId);

  const joinedProjects = db
    .prepare(
      `SELECT p.id, p.slug, p.title, p.category, p.difficulty, p.recruitment_status, p.is_completed, pm.role,
              pr.display_name as owner_name,
              (SELECT COUNT(*) FROM project_members pm2 WHERE pm2.project_id = p.id) as member_count
       FROM project_members pm
       JOIN projects p ON p.id = pm.project_id
       JOIN profiles pr ON pr.user_id = p.owner_id
       WHERE pm.user_id = ? AND p.owner_id != ? AND p.is_hidden = 0
       ORDER BY pm.joined_at DESC`,
    )
    .all(userId, userId);

  const myApplications = db
    .prepare(
      `SELECT pa.*, p.title as project_title, p.slug as project_slug, p.category
       FROM project_applications pa
       JOIN projects p ON p.id = pa.project_id
       WHERE pa.applicant_id = ?
       ORDER BY pa.created_at DESC`,
    )
    .all(userId);

  res.json({ createdProjects, joinedProjects, myApplications });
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
  requiredSkillIds: z.array(z.string()).min(1).max(20),
  techStack: z.array(z.string()).min(1).max(20),
  expectedTeamSize: z.number().int().min(1).max(30),
  requiredRoles: z.array(z.string()).min(1).max(15),
  estimatedDuration: z.string().min(2).max(60),
  recruitmentStatus: z.enum(['open', 'paused', 'closed']).default('open'),
  visibility: z.enum(['members_only', 'public_summary']).default('members_only'),
  githubRepoUrl: z.string().max(300).optional().default(''),
});

router.post('/projects', requireActiveMember, (req: AuthedRequest, res) => {
  const flag = db.prepare(`SELECT enabled FROM feature_flags WHERE key = 'project_creation'`).get() as
    | { enabled: number }
    | undefined;
  if (flag && flag.enabled === 0) {
    res.status(403).json({ error: 'Project creation is currently disabled by administrators.' });
    return;
  }

  const parsed = createProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required project fields.' });
    return;
  }

  const d = parsed.data;
  const userId = req.authUser!.id;
  const projectId = uid();
  const slug = uniqueProjectSlug(d.title);

  db.prepare(`
    INSERT INTO projects (
      id, slug, owner_id, title, summary, description, problem_statement, objectives,
      category, difficulty, tech_stack, expected_team_size, required_roles,
      estimated_duration, recruitment_status, visibility, github_repo_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    projectId,
    slug,
    userId,
    d.title.trim(),
    d.summary.trim(),
    d.description.trim(),
    d.problemStatement.trim(),
    d.objectives.trim(),
    d.category,
    d.difficulty,
    JSON.stringify(d.techStack),
    d.expectedTeamSize,
    JSON.stringify(d.requiredRoles),
    d.estimatedDuration.trim(),
    d.recruitmentStatus,
    d.visibility,
    sanitizeUrl(d.githubRepoUrl),
  );

  const insertSkill = db.prepare('INSERT OR IGNORE INTO project_skills (project_id, skill_id) VALUES (?, ?)');
  for (const sId of d.requiredSkillIds) {
    insertSkill.run(projectId, sId);
  }

  // Add owner to project_members
  db.prepare(`
    INSERT INTO project_members (id, project_id, user_id, role, is_admin)
    VALUES (?, ?, ?, 'Project Owner', 1)
  `).run(uid(), projectId, userId);

  // Automatically create dedicated private project conversation
  const convId = uid();
  db.prepare(`
    INSERT INTO conversations (id, type, name, project_id, created_by)
    VALUES (?, 'project', ?, ?, ?)
  `).run(convId, `${d.title.trim()} — Team Chat`, projectId, userId);

  db.prepare(`
    INSERT INTO conversation_members (conversation_id, user_id, is_admin)
    VALUES (?, ?, 1)
  `).run(convId, userId);

  res.status(201).json({ id: projectId, slug });
});

// Get Project Details (Active Members)
router.get('/projects/:slug', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const row = db
    .prepare(
      `SELECT p.*, pr.display_name as owner_name, pr.username as owner_username, pr.avatar_url as owner_avatar,
              pr.specialisation as owner_specialisation,
              EXISTS(SELECT 1 FROM project_bookmarks pb WHERE pb.project_id = p.id AND pb.user_id = ?) as is_bookmarked
       FROM projects p
       JOIN profiles pr ON pr.user_id = p.owner_id
       WHERE p.slug = ? AND p.is_hidden = 0`,
    )
    .get(userId, req.params.slug) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const projectId = String(row.id);
  const skills = db
    .prepare('SELECT s.id, s.name FROM project_skills ps JOIN skills s ON s.id = ps.skill_id WHERE ps.project_id = ?')
    .all(projectId);

  const members = db
    .prepare(
      `SELECT pm.id, pm.user_id, pm.role, pm.is_admin, pm.joined_at,
              pr.username, pr.display_name, pr.avatar_url, pr.specialisation
       FROM project_members pm
       JOIN profiles pr ON pr.user_id = pm.user_id
       WHERE pm.project_id = ?
       ORDER BY pm.is_admin DESC, pm.joined_at ASC`,
    )
    .all(projectId);

  const myMembership = getMembership(projectId, userId) ?? null;
  const myApplication =
    db
      .prepare('SELECT * FROM project_applications WHERE project_id = ? AND applicant_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(projectId, userId) ?? null;

  res.json({
    project: {
      id: projectId,
      slug: String(row.slug),
      ownerId: String(row.owner_id),
      ownerName: String(row.owner_name),
      ownerUsername: String(row.owner_username),
      ownerAvatar: row.owner_avatar ?? null,
      ownerSpecialisation: String(row.owner_specialisation || ''),
      title: String(row.title),
      summary: String(row.summary),
      description: String(row.description),
      problemStatement: String(row.problem_statement || ''),
      objectives: String(row.objectives || ''),
      category: String(row.category),
      difficulty: String(row.difficulty),
      techStack: safeJsonArray(row.tech_stack as string),
      expectedTeamSize: Number(row.expected_team_size),
      requiredRoles: safeJsonArray(row.required_roles as string),
      estimatedDuration: String(row.estimated_duration),
      recruitmentStatus: String(row.recruitment_status),
      visibility: String(row.visibility),
      isFeatured: Boolean(row.is_featured),
      isCompleted: Boolean(row.is_completed),
      isBookmarked: Boolean(row.is_bookmarked),
      skills,
      members,
      createdAt: String(row.created_at),
    },
    myMembership,
    myApplication,
  });
});

// Toggle Project Bookmark
router.post('/projects/:slug/bookmark', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const proj = db.prepare('SELECT id FROM projects WHERE slug = ?').get(req.params.slug) as { id: string } | undefined;
  if (!proj) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const existing = db
    .prepare('SELECT 1 FROM project_bookmarks WHERE user_id = ? AND project_id = ?')
    .get(userId, proj.id);

  if (existing) {
    db.prepare('DELETE FROM project_bookmarks WHERE user_id = ? AND project_id = ?').run(userId, proj.id);
    res.json({ bookmarked: false });
  } else {
    db.prepare('INSERT INTO project_bookmarks (user_id, project_id) VALUES (?, ?)').run(userId, proj.id);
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

router.post('/projects/:slug/apply', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const proj = db
    .prepare('SELECT id, owner_id, title, slug, recruitment_status FROM projects WHERE slug = ? AND is_hidden = 0')
    .get(req.params.slug) as
    | { id: string; owner_id: string; title: string; slug: string; recruitment_status: string }
    | undefined;

  if (!proj) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  if (proj.recruitment_status !== 'open') {
    res.status(400).json({ error: 'Recruitment is not currently open for this project.' });
    return;
  }
  if (getMembership(proj.id, userId)) {
    res.status(400).json({ error: 'You are already a member of this project.' });
    return;
  }

  const existingPending = db
    .prepare(`SELECT id FROM project_applications WHERE project_id = ? AND applicant_id = ? AND status = 'pending'`)
    .get(proj.id, userId);
  if (existingPending) {
    res.status(409).json({ error: 'You already have a pending application for this project.' });
    return;
  }

  const parsed = applySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Complete your relevant skills, experience, role, and reason for applying.' });
    return;
  }

  const appId = uid();
  db.prepare(`
    INSERT INTO project_applications (id, project_id, applicant_id, relevant_skills, experience_summary, reason, message, preferred_role, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
  `).run(
    appId,
    proj.id,
    userId,
    JSON.stringify(parsed.data.relevantSkills),
    parsed.data.experienceSummary.trim(),
    parsed.data.reason.trim(),
    parsed.data.message.trim(),
    parsed.data.preferredRole.trim(),
  );

  const notifId = createNotification({
    userId: proj.owner_id,
    type: 'application_update',
    title: `New application for ${proj.title}`,
    body: `${req.authUser!.profile?.displayName || 'A developer'} applied for ${parsed.data.preferredRole}.`,
    linkUrl: `/app/projects/${proj.slug}/workspace`,
    dedupeKey: `proj_app:${appId}`,
  });
  if (notifId) broadcastToUser(proj.owner_id, 'notification:new', { id: notifId });

  res.status(201).json({ id: appId, status: 'pending' });
});

router.post('/applications/:id/withdraw', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const app = db.prepare('SELECT * FROM project_applications WHERE id = ?').get(req.params.id) as
    | { id: string; applicant_id: string; status: string }
    | undefined;
  if (!app || app.applicant_id !== userId) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }
  if (app.status !== 'pending') {
    res.status(400).json({ error: 'Only pending applications can be withdrawn.' });
    return;
  }
  db.prepare(`UPDATE project_applications SET status = 'withdrawn', updated_at = datetime('now') WHERE id = ?`).run(app.id);
  res.json({ status: 'withdrawn' });
});

// PRIVATE PROJECT WORKSPACE (Strictly Authorized Project Members Only)
function getAuthorizedWorkspaceProject(
  slug: string,
  userId: string,
):
  | { errorStatus: number; error: string }
  | { proj: Record<string, unknown>; membership: { id: string; role: string; is_admin: number } } {
  const proj = db.prepare('SELECT * FROM projects WHERE slug = ? AND is_hidden = 0').get(slug) as
    | Record<string, unknown>
    | undefined;
  if (!proj) return { errorStatus: 404, error: 'Project not found.' };
  const membership = getMembership(String(proj.id), userId);
  if (!membership) {
    return { errorStatus: 403, error: 'Access denied. Only authorized project members may access this workspace.' };
  }
  return { proj, membership };
}

router.get('/projects/:slug/workspace', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const authz = getAuthorizedWorkspaceProject(req.params.slug, userId);
  if ('error' in authz) {
    res.status(authz.errorStatus).json({ error: authz.error });
    return;
  }
  const { proj, membership } = authz;
  const projectId = String(proj.id);

  const members = db
    .prepare(
      `SELECT pm.id, pm.user_id, pm.role, pm.is_admin, pm.joined_at,
              pr.username, pr.display_name, pr.avatar_url, pr.specialisation, pr.experience_level
       FROM project_members pm
       JOIN profiles pr ON pr.user_id = pm.user_id
       WHERE pm.project_id = ?
       ORDER BY pm.is_admin DESC, pm.joined_at ASC`,
    )
    .all(projectId);

  const applications =
    proj.owner_id === userId || membership.is_admin
      ? db
          .prepare(
            `SELECT pa.*, pr.username, pr.display_name, pr.avatar_url, pr.specialisation, pr.experience_level
             FROM project_applications pa
             JOIN profiles pr ON pr.user_id = pa.applicant_id
             WHERE pa.project_id = ?
             ORDER BY CASE pa.status WHEN 'pending' THEN 1 ELSE 2 END, pa.created_at DESC`,
          )
          .all(projectId)
      : [];

  const milestones = db
    .prepare(
      `SELECT m.*,
              (SELECT COUNT(*) FROM tasks t WHERE t.milestone_id = m.id) as total_tasks,
              (SELECT COUNT(*) FROM tasks t WHERE t.milestone_id = m.id AND t.status = 'Completed') as completed_tasks
       FROM milestones m
       WHERE m.project_id = ?
       ORDER BY m.due_date ASC, m.created_at ASC`,
    )
    .all(projectId);

  const tasks = db
    .prepare(
      `SELECT t.*, pr.display_name as assignee_name, pr.username as assignee_username,
              cpr.display_name as creator_name, m.title as milestone_title
       FROM tasks t
       LEFT JOIN profiles pr ON pr.user_id = t.assigned_to
       JOIN profiles cpr ON cpr.user_id = t.created_by
       LEFT JOIN milestones m ON m.id = t.milestone_id
       WHERE t.project_id = ?
       ORDER BY CASE t.priority WHEN 'Urgent' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END, t.created_at DESC`,
    )
    .all(projectId);

  const updates = db
    .prepare(
      `SELECT pu.*, pr.display_name as author_name, pr.username as author_username
       FROM project_updates pu
       JOIN profiles pr ON pr.user_id = pu.author_id
       WHERE pu.project_id = ?
       ORDER BY pu.created_at DESC`,
    )
    .all(projectId);

  const codeReviews = db
    .prepare(
      `SELECT cr.*, pr.display_name as author_name, pr.username as author_username,
              (SELECT COUNT(*) FROM code_review_comments crc WHERE crc.review_id = cr.id) as comment_count
       FROM code_reviews cr
       JOIN profiles pr ON pr.user_id = cr.author_id
       WHERE cr.project_id = ?
       ORDER BY cr.created_at DESC`,
    )
    .all(projectId);

  const conversation = db
    .prepare(`SELECT id FROM conversations WHERE project_id = ? AND type = 'project'`)
    .get(projectId) as { id: string } | undefined;

  const showcaseSubmission = db
    .prepare('SELECT id, slug, status, review_note FROM showcase_entries WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(projectId) ?? null;

  res.json({
    project: {
      ...proj,
      techStack: safeJsonArray(proj.tech_stack as string),
      requiredRoles: safeJsonArray(proj.required_roles as string),
      githubPrUrls: safeJsonArray(proj.github_pr_urls as string),
      isFeatured: Boolean(proj.is_featured),
      isCompleted: Boolean(proj.is_completed),
    },
    myMembership: membership,
    members,
    applications,
    milestones,
    tasks,
    updates,
    codeReviews,
    projectConversationId: conversation?.id ?? null,
    showcaseSubmission,
  });
});

// Owner/Admin responds to application -> creates membership + adds to private project chat
router.post('/projects/:slug/applications/:appId/decide', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const authz = getAuthorizedWorkspaceProject(req.params.slug, userId);
  if ('error' in authz) {
    res.status(authz.errorStatus).json({ error: authz.error });
    return;
  }
  if (authz.proj.owner_id !== userId && !authz.membership.is_admin) {
    res.status(403).json({ error: 'Only project owners or team managers can review applications.' });
    return;
  }

  const decision = String(req.body?.decision || '');
  const assignedRole = String(req.body?.role || '').trim();
  if (!['accepted', 'declined'].includes(decision)) {
    res.status(400).json({ error: 'Decision must be accepted or declined.' });
    return;
  }

  const projectId = String(authz.proj.id);
  const app = db
    .prepare('SELECT * FROM project_applications WHERE id = ? AND project_id = ?')
    .get(req.params.appId, projectId) as
    | { id: string; applicant_id: string; preferred_role: string; status: string }
    | undefined;

  if (!app || app.status !== 'pending') {
    res.status(404).json({ error: 'Pending application not found.' });
    return;
  }

  db.prepare(`UPDATE project_applications SET status = ?, reviewed_by = ?, updated_at = datetime('now') WHERE id = ?`).run(
    decision,
    userId,
    app.id,
  );

  if (decision === 'accepted') {
    const role = assignedRole || app.preferred_role || 'Member';
    db.prepare(`
      INSERT OR IGNORE INTO project_members (id, project_id, user_id, role, is_admin)
      VALUES (?, ?, ?, ?, ?)
    `).run(uid(), projectId, app.applicant_id, role, role === 'Project Manager' ? 1 : 0);

    // Grant access to dedicated project chat
    const conv = db.prepare(`SELECT id FROM conversations WHERE project_id = ? AND type = 'project'`).get(projectId) as
      | { id: string }
      | undefined;
    if (conv) {
      db.prepare(`INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, is_admin) VALUES (?, ?, 0)`).run(
        conv.id,
        app.applicant_id,
      );
    }

    const notifId = createNotification({
      userId: app.applicant_id,
      type: 'team_membership',
      title: `Welcome to ${authz.proj.title}`,
      body: `Your application was accepted as ${role}. You now have access to the project workspace.`,
      linkUrl: `/app/projects/${authz.proj.slug}/workspace`,
      dedupeKey: `team_join:${projectId}:${app.applicant_id}`,
    });
    if (notifId) broadcastToUser(app.applicant_id, 'notification:new', { id: notifId });
  } else {
    const notifId = createNotification({
      userId: app.applicant_id,
      type: 'application_update',
      title: `Application update for ${authz.proj.title}`,
      body: 'Your collaboration application was not accepted at this time.',
      linkUrl: `/app/projects/${authz.proj.slug}`,
      dedupeKey: `app_declined:${app.id}`,
    });
    if (notifId) broadcastToUser(app.applicant_id, 'notification:new', { id: notifId });
  }

  res.json({ status: decision });
});

// Update member role or remove member (revokes project chat access!)
router.patch('/projects/:slug/members/:memberId', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const authz = getAuthorizedWorkspaceProject(req.params.slug, userId);
  if ('error' in authz) {
    res.status(authz.errorStatus).json({ error: authz.error });
    return;
  }
  if (authz.proj.owner_id !== userId && !authz.membership.is_admin) {
    res.status(403).json({ error: 'Only project owners or managers can update team roles.' });
    return;
  }
  const role = String(req.body?.role || '').trim();
  if (!role) {
    res.status(400).json({ error: 'Role name is required.' });
    return;
  }
  const isAdmin = role === 'Project Manager' || role === 'Project Owner' ? 1 : 0;
  db.prepare('UPDATE project_members SET role = ?, is_admin = ? WHERE id = ? AND project_id = ?').run(
    role,
    isAdmin,
    req.params.memberId,
    String(authz.proj.id),
  );
  res.json({ ok: true });
});

router.delete('/projects/:slug/members/:memberId', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const authz = getAuthorizedWorkspaceProject(req.params.slug, userId);
  if ('error' in authz) {
    res.status(authz.errorStatus).json({ error: authz.error });
    return;
  }
  const projectId = String(authz.proj.id);
  const target = db
    .prepare('SELECT user_id FROM project_members WHERE id = ? AND project_id = ?')
    .get(req.params.memberId, projectId) as { user_id: string } | undefined;

  if (!target) {
    res.status(404).json({ error: 'Team member not found.' });
    return;
  }
  if (target.user_id === authz.proj.owner_id) {
    res.status(400).json({ error: 'Project owner cannot be removed.' });
    return;
  }
  if (authz.proj.owner_id !== userId && !authz.membership.is_admin && target.user_id !== userId) {
    res.status(403).json({ error: 'Not authorized to remove this member.' });
    return;
  }

  db.prepare('DELETE FROM project_members WHERE id = ?').run(req.params.memberId);

  // Immediately revoke private project chat access
  const conv = db.prepare(`SELECT id FROM conversations WHERE project_id = ? AND type = 'project'`).get(projectId) as
    | { id: string }
    | undefined;
  if (conv) {
    db.prepare('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?').run(conv.id, target.user_id);
  }

  res.json({ ok: true });
});

// Invite Developer to Project (Owner/Manager)
router.post('/projects/:slug/invite', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const authz = getAuthorizedWorkspaceProject(req.params.slug, userId);
  if ('error' in authz) {
    res.status(authz.errorStatus).json({ error: authz.error });
    return;
  }
  const targetUserId = String(req.body?.userId || '');
  if (!targetUserId) {
    res.status(400).json({ error: 'Target developer is required.' });
    return;
  }
  const notifId = createNotification({
    userId: targetUserId,
    type: 'application_update',
    title: `Project invitation: ${authz.proj.title}`,
    body: `${req.authUser!.profile?.displayName || 'A project lead'} invited you to collaborate on ${authz.proj.title}.`,
    linkUrl: `/app/projects/${authz.proj.slug}`,
    dedupeKey: `proj_invite:${authz.proj.id}:${targetUserId}`,
  });
  if (notifId) broadcastToUser(targetUserId, 'notification:new', { id: notifId });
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

router.post('/projects/:slug/tasks', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const authz = getAuthorizedWorkspaceProject(req.params.slug, userId);
  if ('error' in authz) {
    res.status(authz.errorStatus).json({ error: authz.error });
    return;
  }
  const parsed = taskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid task title and fields are required.' });
    return;
  }
  const d = parsed.data;
  const taskId = uid();
  db.prepare(`
    INSERT INTO tasks (id, project_id, milestone_id, title, description, assigned_to, priority, status, due_date, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    taskId,
    String(authz.proj.id),
    d.milestoneId || null,
    d.title.trim(),
    d.description.trim(),
    d.assignedTo || null,
    d.priority,
    d.status,
    d.dueDate,
    userId,
  );

  if (d.assignedTo && d.assignedTo !== userId) {
    const notifId = createNotification({
      userId: d.assignedTo,
      type: 'task_assignment',
      title: `Task assigned in ${authz.proj.title}`,
      body: d.title.trim(),
      linkUrl: `/app/projects/${authz.proj.slug}/workspace`,
      dedupeKey: `task_assign:${taskId}:${d.assignedTo}`,
    });
    if (notifId) broadcastToUser(d.assignedTo, 'notification:new', { id: notifId });
  }

  res.status(201).json({ id: taskId });
});

router.patch('/projects/:slug/tasks/:taskId', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const authz = getAuthorizedWorkspaceProject(req.params.slug, userId);
  if ('error' in authz) {
    res.status(authz.errorStatus).json({ error: authz.error });
    return;
  }
  const projectId = String(authz.proj.id);
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND project_id = ?').get(req.params.taskId, projectId) as
    | Record<string, unknown>
    | undefined;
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

  db.prepare(`
    UPDATE tasks
    SET title = ?, description = ?, assigned_to = ?, priority = ?, status = ?, due_date = ?, milestone_id = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextTitle, nextDesc, nextAssignedTo || null, nextPriority, nextStatus, nextDue, nextMilestone || null, req.params.taskId);

  if (nextAssignedTo && nextAssignedTo !== existing.assigned_to && nextAssignedTo !== userId) {
    const notifId = createNotification({
      userId: String(nextAssignedTo),
      type: 'task_assignment',
      title: `Task assigned in ${authz.proj.title}`,
      body: nextTitle,
      linkUrl: `/app/projects/${authz.proj.slug}/workspace`,
    });
    if (notifId) broadcastToUser(String(nextAssignedTo), 'notification:new', { id: notifId });
  }

  res.json({ ok: true });
});

router.delete('/projects/:slug/tasks/:taskId', requireActiveMember, (req: AuthedRequest, res) => {
  const authz = getAuthorizedWorkspaceProject(req.params.slug, req.authUser!.id);
  if ('error' in authz) {
    res.status(authz.errorStatus).json({ error: authz.error });
    return;
  }
  db.prepare('DELETE FROM tasks WHERE id = ? AND project_id = ?').run(req.params.taskId, String(authz.proj.id));
  res.json({ ok: true });
});

// Milestones
router.post('/projects/:slug/milestones', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const authz = getAuthorizedWorkspaceProject(req.params.slug, userId);
  if ('error' in authz) {
    res.status(authz.errorStatus).json({ error: authz.error });
    return;
  }
  if (authz.proj.owner_id !== userId && !authz.membership.is_admin) {
    res.status(403).json({ error: 'Only project owners or managers can create milestones.' });
    return;
  }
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
  const id = uid();
  db.prepare(`
    INSERT INTO milestones (id, project_id, title, description, start_date, due_date, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(authz.proj.id),
    parsed.data.title.trim(),
    parsed.data.description.trim(),
    parsed.data.startDate,
    parsed.data.dueDate,
    userId,
  );
  res.status(201).json({ id });
});

router.patch('/projects/:slug/milestones/:id', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const authz = getAuthorizedWorkspaceProject(req.params.slug, userId);
  if ('error' in authz) {
    res.status(authz.errorStatus).json({ error: authz.error });
    return;
  }
  if (authz.proj.owner_id !== userId && !authz.membership.is_admin) {
    res.status(403).json({ error: 'Only project owners or managers can update milestones.' });
    return;
  }
  db.prepare(`UPDATE milestones SET is_completed = ?, updated_at = datetime('now') WHERE id = ? AND project_id = ?`).run(
    req.body.isCompleted ? 1 : 0,
    req.params.id,
    String(authz.proj.id),
  );
  res.json({ ok: true });
});

// Progress Updates
router.post('/projects/:slug/updates', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const authz = getAuthorizedWorkspaceProject(req.params.slug, userId);
  if ('error' in authz) {
    res.status(authz.errorStatus).json({ error: authz.error });
    return;
  }
  const schema = z.object({
    title: z.string().min(2).max(140),
    body: z.string().min(5).max(3000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide update title and body.' });
    return;
  }
  const id = uid();
  db.prepare(`INSERT INTO project_updates (id, project_id, author_id, title, body) VALUES (?, ?, ?, ?, ?)`).run(
    id,
    String(authz.proj.id),
    userId,
    parsed.data.title.trim(),
    parsed.data.body.trim(),
  );
  res.status(201).json({ id });
});

// Project Settings & Repository Links (Owner/Manager)
router.patch('/projects/:slug/settings', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const authz = getAuthorizedWorkspaceProject(req.params.slug, userId);
  if ('error' in authz) {
    res.status(authz.errorStatus).json({ error: authz.error });
    return;
  }
  if (authz.proj.owner_id !== userId && !authz.membership.is_admin) {
    res.status(403).json({ error: 'Only project owners or managers can modify project settings.' });
    return;
  }
  const p = authz.proj;
  const prUrls = Array.isArray(req.body.githubPrUrls)
    ? req.body.githubPrUrls.map((u: unknown) => sanitizeUrl(String(u))).filter(Boolean)
    : safeJsonArray(p.github_pr_urls as string);

  db.prepare(`
    UPDATE projects
    SET title = ?, summary = ?, recruitment_status = ?, visibility = ?, is_completed = ?,
        expected_team_size = ?, github_repo_url = ?, github_pr_urls = ?, live_deployment_url = ?, docs_url = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    req.body.title ? String(req.body.title).trim() : String(p.title),
    req.body.summary ? String(req.body.summary).trim() : String(p.summary),
    ['open', 'paused', 'closed', 'archived'].includes(req.body.recruitmentStatus)
      ? req.body.recruitmentStatus
      : String(p.recruitment_status),
    ['members_only', 'public_summary'].includes(req.body.visibility) ? req.body.visibility : String(p.visibility),
    req.body.isCompleted !== undefined ? (req.body.isCompleted ? 1 : 0) : Number(p.is_completed),
    req.body.expectedTeamSize ? Number(req.body.expectedTeamSize) : Number(p.expected_team_size),
    req.body.githubRepoUrl !== undefined ? sanitizeUrl(String(req.body.githubRepoUrl)) : String(p.github_repo_url),
    JSON.stringify(prUrls),
    req.body.liveDeploymentUrl !== undefined
      ? sanitizeUrl(String(req.body.liveDeploymentUrl))
      : String(p.live_deployment_url),
    req.body.docsUrl !== undefined ? sanitizeUrl(String(req.body.docsUrl)) : String(p.docs_url),
    String(p.id),
  );

  res.json({ ok: true });
});

export default router;
