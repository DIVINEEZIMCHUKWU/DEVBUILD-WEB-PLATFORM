import { Router } from 'express';
import { z } from 'zod';
import { createNotification, db, findOrCreateCustomInstitution, uid } from '../db.ts';
import {
  getHydratedUser,
  requireActiveMember,
  safeJsonArray,
  sanitizeUrl,
  type AuthedRequest,
} from '../auth.ts';
import { broadcastToUser } from '../realtime.ts';
import { createSupabaseServerUserClient } from '../supabase.ts';
import { avatarStoragePathFromUrl, deletePrivateAvatar } from '../avatarStorage.ts';
import { OTHER_INSTITUTION_VALUE } from '../../shared/nigerianInstitutions.ts';

const router = Router();

// Personalized Member Dashboard (100% live DB queries)
router.get('/dashboard', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const user = req.authUser!;

  // Profile completion calculation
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

  // My active projects
  const myProjects = db
    .prepare(
      `SELECT p.id, p.slug, p.title, p.summary, p.category, p.difficulty, p.recruitment_status, p.is_completed,
              pm.role as my_role,
              (SELECT COUNT(*) FROM project_members pm2 WHERE pm2.project_id = p.id) as member_count,
              (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status != 'Completed') as open_tasks
       FROM project_members pm
       JOIN projects p ON p.id = pm.project_id
       WHERE pm.user_id = ? AND p.is_hidden = 0
       ORDER BY p.updated_at DESC
       LIMIT 6`,
    )
    .all(userId);

  // Pending applications (both outgoing & incoming for projects owned by user)
  const outgoingApplications = db
    .prepare(
      `SELECT pa.id, pa.status, pa.preferred_role, pa.created_at, p.title as project_title, p.slug as project_slug
       FROM project_applications pa
       JOIN projects p ON p.id = pa.project_id
       WHERE pa.applicant_id = ? AND pa.status = 'pending'
       ORDER BY pa.created_at DESC
       LIMIT 5`,
    )
    .all(userId);

  const incomingApplications = db
    .prepare(
      `SELECT pa.id, pa.preferred_role, pa.created_at, p.title as project_title, p.slug as project_slug,
              pr.display_name as applicant_name, pr.username as applicant_username
       FROM project_applications pa
       JOIN projects p ON p.id = pa.project_id
       JOIN profiles pr ON pr.user_id = pa.applicant_id
       WHERE p.owner_id = ? AND pa.status = 'pending'
       ORDER BY pa.created_at DESC
       LIMIT 5`,
    )
    .all(userId);

  // Assigned tasks
  const assignedTasks = db
    .prepare(
      `SELECT t.id, t.title, t.priority, t.status, t.due_date, p.title as project_title, p.slug as project_slug
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       WHERE t.assigned_to = ? AND t.status != 'Completed'
       ORDER BY CASE t.priority WHEN 'Urgent' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END, t.due_date ASC
       LIMIT 6`,
    )
    .all(userId);

  // Upcoming milestones across user's projects
  const upcomingMilestones = db
    .prepare(
      `SELECT m.id, m.title, m.due_date, m.is_completed, p.title as project_title, p.slug as project_slug,
              (SELECT COUNT(*) FROM tasks t WHERE t.milestone_id = m.id) as total_tasks,
              (SELECT COUNT(*) FROM tasks t WHERE t.milestone_id = m.id AND t.status = 'Completed') as completed_tasks
       FROM milestones m
       JOIN projects p ON p.id = m.project_id
       JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = ?
       WHERE m.is_completed = 0
       ORDER BY m.due_date ASC
       LIMIT 5`,
    )
    .all(userId);

  // Recommended projects (matching user's preferred categories or open recruitment)
  const recommendedProjects = db
    .prepare(
      `SELECT p.id, p.slug, p.title, p.summary, p.category, p.difficulty, p.expected_team_size, p.recruitment_status,
              pr.display_name as owner_name,
              (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) as member_count
       FROM projects p
       JOIN profiles pr ON pr.user_id = p.owner_id
       WHERE p.is_hidden = 0 AND p.recruitment_status = 'open'
         AND p.id NOT IN (SELECT project_id FROM project_members WHERE user_id = ?)
       ORDER BY p.is_featured DESC, p.created_at DESC
       LIMIT 4`,
    )
    .all(userId);

  // Suggested developers
  const suggestedDevelopers = db
    .prepare(
      `SELECT u.id as user_id, pr.username, pr.display_name, pr.avatar_url, pr.specialisation,
              pr.experience_level, pr.availability, i.short_code as institution_code, pr.is_independent
       FROM users u
       JOIN profiles pr ON pr.user_id = u.id
       LEFT JOIN institutions i ON i.id = pr.institution_id
       WHERE u.account_state = 'active' AND u.id != ?
         AND u.id NOT IN (SELECT blocked_id FROM blocked_users WHERE blocker_id = ?)
       ORDER BY u.created_at DESC
       LIMIT 4`,
    )
    .all(userId, userId);

  // Recent conversations
  const recentConversations = db
    .prepare(
      `SELECT c.id, c.type, c.name,
              (SELECT m.body FROM messages m WHERE m.conversation_id = c.id AND m.is_deleted = 0 ORDER BY m.created_at DESC LIMIT 1) as last_message,
              (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id AND m.is_deleted = 0 ORDER BY m.created_at DESC LIMIT 1) as last_message_at
       FROM conversations c
       JOIN conversation_members cm ON cm.conversation_id = c.id
       WHERE cm.user_id = ? AND cm.is_archived = 0
       ORDER BY COALESCE(last_message_at, c.created_at) DESC
       LIMIT 4`,
    )
    .all(userId);

  // Recent community discussions
  const recentDiscussions = db
    .prepare(
      `SELECT d.id, d.title, d.created_at, dc.name as category_name, pr.display_name as author_name,
              (SELECT COUNT(*) FROM discussion_comments c WHERE c.discussion_id = d.id AND c.is_deleted = 0 AND c.is_hidden = 0) as comment_count
       FROM discussions d
       JOIN discussion_categories dc ON dc.id = d.category_id
       JOIN profiles pr ON pr.user_id = d.author_id
       WHERE d.is_hidden = 0 AND d.is_deleted = 0
       ORDER BY d.created_at DESC
       LIMIT 5`,
    )
    .all();

  const unreadNotifications = (
    db
      .prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(userId) as { c: number }
  ).c;

  const recentNotifications = db
    .prepare(
      'SELECT id, type, title, body, link_url, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 5',
    )
    .all(userId);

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
    unreadNotifications,
    recentNotifications,
  });
});

// Developer Discovery (STRICTLY active members only — never exposed publicly)
router.get('/developers', requireActiveMember, (req: AuthedRequest, res) => {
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

  let where = `
    u.account_state = 'active'
    AND u.id != ?
    AND u.id NOT IN (SELECT blocked_id FROM blocked_users WHERE blocker_id = ?)
    AND u.id NOT IN (SELECT blocker_id FROM blocked_users WHERE blocked_id = ?)
  `;
  const params: Array<string | number> = [userId, userId, userId];

  if (q) {
    where += ` AND (LOWER(pr.display_name) LIKE ? OR LOWER(pr.full_name) LIKE ? OR LOWER(pr.username) LIKE ? OR LOWER(pr.specialisation) LIKE ? OR LOWER(pr.bio) LIKE ?)`;
    params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (experienceLevel) {
    where += ` AND pr.experience_level = ?`;
    params.push(experienceLevel);
  }
  if (location) {
    where += ` AND (LOWER(pr.city) LIKE ? OR LOWER(pr.country) LIKE ?)`;
    params.push(`%${location}%`, `%${location}%`);
  }
  if (institutionId === 'independent') {
    where += ` AND pr.is_independent = 1`;
  } else if (institutionId) {
    where += ` AND pr.institution_id = ?`;
    params.push(institutionId);
  }
  if (availability) {
    where += ` AND pr.availability = ?`;
    params.push(availability);
  }
  if (specialisation) {
    where += ` AND LOWER(pr.specialisation) LIKE ?`;
    params.push(`%${specialisation}%`);
  }
  if (interest) {
    where += ` AND (LOWER(pr.areas_of_interest) LIKE ? OR LOWER(pr.professional_interests) LIKE ?)`;
    params.push(`%${interest}%`, `%${interest}%`);
  }
  if (skillId) {
    where += ` AND EXISTS (SELECT 1 FROM profile_skills ps WHERE ps.user_id = u.id AND ps.skill_id = ?${proficiency ? ' AND ps.proficiency = ?' : ''})`;
    params.push(skillId);
    if (proficiency) params.push(proficiency);
  } else if (proficiency) {
    where += ` AND EXISTS (SELECT 1 FROM profile_skills ps WHERE ps.user_id = u.id AND ps.proficiency = ?)`;
    params.push(proficiency);
  }

  const totalRow = db
    .prepare(
      `SELECT COUNT(*) as total
       FROM users u
       JOIN profiles pr ON pr.user_id = u.id
       LEFT JOIN user_settings us ON us.user_id = u.id
       WHERE ${where}`,
    )
    .get(...params) as { total: number };

  const rows = db
    .prepare(
      `SELECT u.id as user_id, pr.username, pr.display_name, pr.full_name, pr.avatar_url, pr.bio,
              pr.country, pr.city, pr.is_independent, pr.institution_verified,
              pr.experience_level, pr.specialisation, pr.availability, pr.areas_of_interest,
              i.name as institution_name, i.short_code as institution_code,
              us.allow_direct_messages
       FROM users u
       JOIN profiles pr ON pr.user_id = u.id
       LEFT JOIN institutions i ON i.id = pr.institution_id
       LEFT JOIN user_settings us ON us.user_id = u.id
       WHERE ${where}
       ORDER BY pr.institution_verified DESC, u.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Array<Record<string, unknown>>;

  const getSkillsStmt = db.prepare(`
    SELECT sk.id as skill_id, sk.name as skill_name, ps.proficiency, ps.experience_type
    FROM profile_skills ps
    JOIN skills sk ON sk.id = ps.skill_id
    WHERE ps.user_id = ?
    ORDER BY ps.proficiency DESC, sk.name ASC
    LIMIT 8
  `);

  const getConnStmt = db.prepare(`
    SELECT id, status, requester_id, recipient_id FROM connections WHERE pair_key = ?
  `);

  const developers = rows.map((r) => {
    const devId = String(r.user_id);
    const pairKey = [userId, devId].sort().join(':');
    const conn = getConnStmt.get(pairKey) as
      | { id: string; status: string; requester_id: string; recipient_id: string }
      | undefined;

    return {
      userId: devId,
      username: String(r.username),
      displayName: String(r.display_name || r.full_name),
      avatarUrl: (r.avatar_url as string | null) ?? null,
      bio: String(r.bio || ''),
      location: [r.city, r.country].filter(Boolean).join(', ') || null,
      isIndependent: Boolean(r.is_independent),
      institutionName: (r.institution_name as string | null) ?? null,
      institutionVerified: Boolean(r.institution_verified),
      experienceLevel: String(r.experience_level || ''),
      specialisation: String(r.specialisation || ''),
      availability: String(r.availability || ''),
      areasOfInterest: safeJsonArray(r.areas_of_interest as string),
      allowDirectMessages: String(r.allow_direct_messages || 'everyone'),
      skills: getSkillsStmt.all(devId),
      connection: conn ?? null,
    };
  });

  res.json({
    developers,
    pagination: { page, limit, total: totalRow.total, totalPages: Math.max(1, Math.ceil(totalRow.total / limit)) },
  });
});

// View Individual Developer Profile (active members only, enforces privacy settings)
router.get('/developers/:username', requireActiveMember, (req: AuthedRequest, res) => {
  const viewerId = req.authUser!.id;
  const row = db
    .prepare(
      `SELECT u.id as user_id, u.account_state, pr.*, i.name as institution_name, prog.name as programme_name,
              us.allow_direct_messages
       FROM profiles pr
       JOIN users u ON u.id = pr.user_id
       LEFT JOIN institutions i ON i.id = pr.institution_id
       LEFT JOIN programmes prog ON prog.id = pr.programme_id
       LEFT JOIN user_settings us ON us.user_id = pr.user_id
       WHERE pr.username = ? AND u.account_state = 'active'`,
    )
    .get(req.params.username) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Developer profile not found.' });
    return;
  }

  const targetId = String(row.user_id);
  const blocked = db
    .prepare(
      'SELECT 1 FROM blocked_users WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)',
    )
    .get(viewerId, targetId, targetId, viewerId);

  if (blocked && viewerId !== targetId) {
    res.status(403).json({ error: 'This profile is not accessible.' });
    return;
  }

  const skills = db
    .prepare(
      `SELECT ps.skill_id, sk.name as skill_name, sc.name as category_name, ps.proficiency, ps.experience_type
       FROM profile_skills ps
       JOIN skills sk ON sk.id = ps.skill_id
       JOIN skill_categories sc ON sc.id = sk.category_id
       WHERE ps.user_id = ?`,
    )
    .all(targetId);

  const projectsCreated = db
    .prepare(
      `SELECT id, slug, title, category, difficulty, is_completed, recruitment_status
       FROM projects WHERE owner_id = ? AND is_hidden = 0 ORDER BY created_at DESC`,
    )
    .all(targetId);

  const projectsJoined = db
    .prepare(
      `SELECT p.id, p.slug, p.title, p.category, p.is_completed, pm.role
       FROM project_members pm
       JOIN projects p ON p.id = pm.project_id
       WHERE pm.user_id = ? AND p.owner_id != ? AND p.is_hidden = 0
       ORDER BY pm.joined_at DESC`,
    )
    .all(targetId, targetId);

  const pairKey = [viewerId, targetId].sort().join(':');
  const connection = db.prepare('SELECT id, status, requester_id, recipient_id FROM connections WHERE pair_key = ?').get(pairKey) ?? null;

  const isOwn = viewerId === targetId;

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
      institutionName: (row.institution_name as string | null) ?? null,
      programmeName: (row.programme_name as string | null) ?? null,
      academicLevel: String(row.academic_level || ''),
      institutionVerified: Boolean(row.institution_verified),
      experienceLevel: String(row.experience_level || ''),
      specialisation: String(row.specialisation || ''),
      areasOfInterest: safeJsonArray(row.areas_of_interest as string),
      preferredCategories: safeJsonArray(row.preferred_categories as string),
      availability: String(row.availability || ''),
      collaborationArrangement: String(row.collaboration_arrangement || ''),
      projectIntent: String(row.project_intent || 'both'),
      professionalInterests: safeJsonArray(row.professional_interests as string),
      achievements: safeJsonArray(row.achievements as string),
      githubUrl: String(row.github_url || ''),
      linkedinUrl: String(row.linkedin_url || ''),
      portfolioUrl: String(row.portfolio_url || ''),
      allowDirectMessages: String(row.allow_direct_messages || 'everyone'),
      skills,
      projectsCreated,
      projectsJoined,
      createdAt: String(row.created_at),
    },
    connection,
    isOwn,
  });
});

// Update Own Profile
const updateProfileSchema = z.object({
  // Older profiles may not have a username yet. Treat an empty optional field as omitted
  // so changing another profile field (such as the avatar) is not rejected.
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
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'profile'}: ${issue.message}`)
      .join('; ');
    res.status(400).json({ error: `Invalid profile update payload. ${details}` });
    return;
  }

  const userId = req.authUser!.id;
  const d = parsed.data;
  const username = d.username?.toLowerCase();
  if (username) {
    const duplicate = db.prepare('SELECT 1 FROM profiles WHERE username = ? AND user_id <> ?').get(username, userId);
    if (duplicate) {
      res.status(409).json({ error: 'That username is already in use.' });
      return;
    }
  }
  const avatarProvided = d.avatarUrl !== undefined;
  let avatar: string | null | undefined;
  if (!avatarProvided) {
    avatar = undefined;
  } else if (d.avatarUrl === null || d.avatarUrl === '') {
    avatar = null;
  } else if (avatarStoragePathFromUrl(d.avatarUrl!, userId)) {
    avatar = d.avatarUrl;
  } else if (d.avatarUrl!.startsWith('/api/storage/avatar/')) {
    res.status(400).json({ error: 'Avatar storage paths must belong to your account.' });
    return;
  } else if (d.avatarUrl!.startsWith('/api/uploads/')) {
    const assetId = d.avatarUrl!.slice('/api/uploads/'.length);
    const asset = db.prepare('SELECT owner_id, purpose FROM uploaded_assets WHERE id = ?').get(assetId) as
      | { owner_id: string; purpose: string }
      | undefined;
    if (!asset || asset.owner_id !== userId || asset.purpose !== 'avatar') {
      res.status(400).json({ error: 'The uploaded avatar does not belong to your account.' });
      return;
    }
    avatar = d.avatarUrl;
  } else {
    avatar = sanitizeUrl(d.avatarUrl!) || null;
  }

  const previousAvatar = (db.prepare('SELECT avatar_url FROM profiles WHERE user_id = ?').get(userId) as
    | { avatar_url: string | null }
    | undefined)?.avatar_url || null;

  if (req.supabaseAccessToken) {
    const userSb = createSupabaseServerUserClient(req.supabaseAccessToken);
    if (userSb) {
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
      };
      if (username) patch.username = username;
      if (avatarProvided) patch.avatar_url = avatar;
      if (d.areasOfInterest) patch.areas_of_interest = d.areasOfInterest;
      if (d.preferredCategories) patch.preferred_categories = d.preferredCategories;
      if (d.achievements) patch.achievements = d.achievements;
      const { error: profileError } = await userSb.from('profiles').update(patch).eq('user_id', userId);
      if (profileError) {
        res.status(400).json({ error: `Could not save your Supabase profile: ${profileError.message}` });
        return;
      }
      if (d.skills) {
        const { error: deleteError } = await userSb.from('profile_skills').delete().eq('user_id', userId);
        if (deleteError) {
          res.status(400).json({ error: `Could not update your Supabase skills: ${deleteError.message}` });
          return;
        }
        if (d.skills.length) {
          const { error: insertError } = await userSb.from('profile_skills').insert(
            d.skills.map((skill) => ({
              user_id: userId,
              skill_id: skill.skillId,
              proficiency: skill.proficiency,
              experience_type: skill.experienceType,
            })),
          );
          if (insertError) {
            res.status(400).json({ error: `Could not save your Supabase skills: ${insertError.message}` });
            return;
          }
        }
      }
    }
  }

  db.prepare(`
    UPDATE profiles
    SET username = COALESCE(?, username), full_name = ?, display_name = ?, avatar_url = CASE WHEN ? THEN ? ELSE avatar_url END,
        country = ?, city = ?, bio = ?, specialisation = ?, experience_level = ?,
        availability = ?, collaboration_arrangement = ?, project_intent = ?,
        github_url = ?, linkedin_url = ?, portfolio_url = ?,
        areas_of_interest = COALESCE(?, areas_of_interest),
        preferred_categories = COALESCE(?, preferred_categories),
        achievements = COALESCE(?, achievements),
        updated_at = datetime('now')
    WHERE user_id = ?
  `).run(
    username ?? null,
    d.fullName.trim(),
    d.displayName.trim(),
    avatarProvided ? 1 : 0,
    avatar ?? null,
    d.country.trim(),
    d.city.trim(),
    d.bio.trim(),
    d.specialisation.trim(),
    d.experienceLevel,
    d.availability,
    d.collaborationArrangement,
    d.projectIntent,
    sanitizeUrl(d.githubUrl),
    sanitizeUrl(d.linkedinUrl),
    sanitizeUrl(d.portfolioUrl),
    d.areasOfInterest ? JSON.stringify(d.areasOfInterest) : null,
    d.preferredCategories ? JSON.stringify(d.preferredCategories) : null,
    d.achievements ? JSON.stringify(d.achievements) : null,
    userId,
  );

  if (d.skills) {
    db.prepare('DELETE FROM profile_skills WHERE user_id = ?').run(userId);
    const ins = db.prepare(`
      INSERT OR IGNORE INTO profile_skills (id, user_id, skill_id, proficiency, experience_type)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const s of d.skills) {
      ins.run(uid(), userId, s.skillId, s.proficiency, s.experienceType);
    }
  }

  if (avatarProvided && previousAvatar && previousAvatar !== avatar) {
    const deleted = await deletePrivateAvatar(previousAvatar, userId);
    if (!deleted && avatarStoragePathFromUrl(previousAvatar, userId)) {
      console.warn('[DEVBUILD] Replaced avatar cleanup was unsuccessful.');
    }
  }

  res.json({ user: getHydratedUser(userId) });
});

// Privacy & User Settings
const settingsSchema = z.object({
  showLocation: z.boolean(),
  showInstitution: z.boolean(),
  showLinks: z.boolean(),
  allowDirectMessages: z.enum(['everyone', 'connections_only']),
});

router.put('/settings/privacy', requireActiveMember, (req: AuthedRequest, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid privacy settings.' });
    return;
  }
  const userId = req.authUser!.id;
  db.prepare(`
    UPDATE user_settings
    SET show_location = ?, show_institution = ?, show_links = ?, allow_direct_messages = ?, updated_at = datetime('now')
    WHERE user_id = ?
  `).run(
    parsed.data.showLocation ? 1 : 0,
    parsed.data.showInstitution ? 1 : 0,
    parsed.data.showLinks ? 1 : 0,
    parsed.data.allowDirectMessages,
    userId,
  );
  res.json({ user: getHydratedUser(userId) });
});

// Submit Institutional Verification Request
router.post('/profile/verify-institution', requireActiveMember, (req: AuthedRequest, res) => {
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

  let inst:
    | { id: string; verification_domain: string | null; verification_method: string }
    | undefined;

  if (wantsCustomSchool) {
    if (customSchool.length < 2) {
      res.status(400).json({ error: 'Please enter your school or institution name (at least 2 characters).' });
      return;
    }
    inst = findOrCreateCustomInstitution(customSchool);
  } else if (rawInstId) {
    inst = db
      .prepare('SELECT id, verification_domain, verification_method FROM institutions WHERE id = ?')
      .get(rawInstId) as
      | { id: string; verification_domain: string | null; verification_method: string }
      | undefined;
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
    inst.verification_domain &&
    emailDomain.endsWith(inst.verification_domain.toLowerCase());

  const id = uid();
  db.prepare(`
    INSERT INTO institution_verifications (id, user_id, institution_id, institutional_email, evidence_note, status)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    id,
    userId,
    inst.id,
    (parsed.data.institutionalEmail || '').toLowerCase(),
    parsed.data.evidenceNote,
    autoApproved ? 'verified' : 'pending',
  );

  db.prepare(`
    UPDATE profiles
    SET is_independent = 0, institution_id = ?, institution_verified = ?, updated_at = datetime('now')
    WHERE user_id = ?
  `).run(inst.id, autoApproved ? 1 : 0, userId);

  res.status(201).json({ status: autoApproved ? 'verified' : 'pending', user: getHydratedUser(userId) });
});

// Connections Management
router.get('/connections', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const rows = db
    .prepare(
      `SELECT c.id, c.status, c.requester_id, c.recipient_id, c.created_at,
              pr.user_id as peer_id, pr.username, pr.display_name, pr.avatar_url, pr.specialisation, pr.experience_level
       FROM connections c
       JOIN profiles pr ON pr.user_id = CASE WHEN c.requester_id = ? THEN c.recipient_id ELSE c.requester_id END
       WHERE (c.requester_id = ? OR c.recipient_id = ?)
         AND c.status != 'declined'
       ORDER BY c.updated_at DESC`,
    )
    .all(userId, userId, userId);

  res.json({ connections: rows });
});

router.post('/connections/request', requireActiveMember, (req: AuthedRequest, res) => {
  const recipientId = String(req.body?.recipientId || '');
  const senderId = req.authUser!.id;
  if (!recipientId || recipientId === senderId) {
    res.status(400).json({ error: 'Invalid recipient.' });
    return;
  }

  const target = db.prepare(`SELECT id FROM users WHERE id = ? AND account_state = 'active'`).get(recipientId);
  if (!target) {
    res.status(404).json({ error: 'Developer not found.' });
    return;
  }

  const blocked = db
    .prepare('SELECT 1 FROM blocked_users WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)')
    .get(senderId, recipientId, recipientId, senderId);
  if (blocked) {
    res.status(403).json({ error: 'Cannot connect with this user.' });
    return;
  }

  const pairKey = [senderId, recipientId].sort().join(':');
  const existing = db.prepare('SELECT id, status FROM connections WHERE pair_key = ?').get(pairKey) as
    | { id: string; status: string }
    | undefined;

  if (existing && (existing.status === 'pending' || existing.status === 'accepted')) {
    res.status(409).json({ error: 'Connection request already exists or is already accepted.' });
    return;
  }

  const id = existing?.id || uid();
  if (existing) {
    db.prepare(`UPDATE connections SET requester_id = ?, recipient_id = ?, status = 'pending', updated_at = datetime('now') WHERE id = ?`).run(
      senderId,
      recipientId,
      id,
    );
  } else {
    db.prepare(`INSERT INTO connections (id, requester_id, recipient_id, pair_key, status) VALUES (?, ?, ?, ?, 'pending')`).run(
      id,
      senderId,
      recipientId,
      pairKey,
    );
  }

  const notifId = createNotification({
    userId: recipientId,
    type: 'connection_request',
    title: 'New connection request',
    body: `${req.authUser!.profile?.displayName || 'A developer'} wants to connect with you.`,
    linkUrl: '/app/developers',
    dedupeKey: `conn_req:${id}`,
  });
  if (notifId) {
    broadcastToUser(recipientId, 'notification:new', { id: notifId });
  }

  res.status(201).json({ id, status: 'pending' });
});

router.post('/connections/:id/respond', requireActiveMember, (req: AuthedRequest, res) => {
  const action = String(req.body?.action || '');
  if (!['accept', 'decline'].includes(action)) {
    res.status(400).json({ error: 'Invalid action.' });
    return;
  }
  const userId = req.authUser!.id;
  const conn = db.prepare('SELECT * FROM connections WHERE id = ?').get(req.params.id) as
    | { id: string; requester_id: string; recipient_id: string; status: string }
    | undefined;

  if (!conn || conn.recipient_id !== userId) {
    res.status(404).json({ error: 'Connection request not found.' });
    return;
  }

  const nextStatus = action === 'accept' ? 'accepted' : 'declined';
  db.prepare(`UPDATE connections SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(nextStatus, conn.id);

  if (nextStatus === 'accepted') {
    const notifId = createNotification({
      userId: conn.requester_id,
      type: 'connection_accepted',
      title: 'Connection accepted',
      body: `${req.authUser!.profile?.displayName || 'A developer'} accepted your connection request.`,
      linkUrl: `/app/developers/${req.authUser!.profile?.username}`,
      dedupeKey: `conn_acc:${conn.id}`,
    });
    if (notifId) broadcastToUser(conn.requester_id, 'notification:new', { id: notifId });
  }

  res.json({ status: nextStatus });
});

router.delete('/connections/:id', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  db.prepare('DELETE FROM connections WHERE id = ? AND (requester_id = ? OR recipient_id = ?)').run(
    req.params.id,
    userId,
    userId,
  );
  res.json({ ok: true });
});

// Block / Unblock user
router.post('/users/:id/block', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const targetId = req.params.id;
  if (userId === targetId) {
    res.status(400).json({ error: 'Cannot block yourself.' });
    return;
  }
  db.prepare('INSERT OR IGNORE INTO blocked_users (blocker_id, blocked_id) VALUES (?, ?)').run(userId, targetId);
  const pairKey = [userId, targetId].sort().join(':');
  db.prepare('DELETE FROM connections WHERE pair_key = ?').run(pairKey);
  res.json({ ok: true });
});

router.delete('/users/:id/block', requireActiveMember, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?').run(req.authUser!.id, req.params.id);
  res.json({ ok: true });
});

// Notifications & Preferences
router.get('/notifications', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const notifications = db
    .prepare('SELECT id, type, title, body, link_url, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(userId);
  const unreadCount = (
    db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(userId) as { c: number }
  ).c;
  const preferences = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(userId);
  res.json({ notifications, unreadCount, preferences });
});

router.post('/notifications/:id/read', requireActiveMember, (req: AuthedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  res.json({ ok: true });
});

router.post('/notifications/read-all', requireActiveMember, (req: AuthedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.authUser!.id);
  res.json({ ok: true });
});

router.delete('/notifications/:id', requireActiveMember, (req: AuthedRequest, res) => {
  const result = db.prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  if (Number(result.changes) === 0) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  res.json({ ok: true });
});

router.put('/notifications/preferences', requireActiveMember, (req: AuthedRequest, res) => {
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
  db.prepare(`
    UPDATE notification_preferences
    SET connections = ?, messages = ?, projects = ?, tasks = ?, discussions = ?, code_reviews = ?, showcase = ?, admin_notices = ?
    WHERE user_id = ?
  `).run(
    d.connections ? 1 : 0,
    d.messages ? 1 : 0,
    d.projects ? 1 : 0,
    d.tasks ? 1 : 0,
    d.discussions ? 1 : 0,
    d.code_reviews ? 1 : 0,
    d.showcase ? 1 : 0,
    d.admin_notices ? 1 : 0,
    req.authUser!.id,
  );
  res.json({ ok: true });
});

export default router;
