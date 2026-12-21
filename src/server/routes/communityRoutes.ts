import { Router } from 'express';
import { z } from 'zod';
import { createNotification, db, slugify, uid } from '../db.ts';
import { requireActiveMember, safeJsonArray, sanitizeUrl, type AuthedRequest } from '../auth.ts';
import { broadcastToUser } from '../realtime.ts';

const router = Router();

// ==================== COMMUNITY DISCUSSIONS ====================
router.get('/discussions/categories', requireActiveMember, (_req, res) => {
  const categories = db.prepare('SELECT * FROM discussion_categories ORDER BY sort_order ASC').all();
  res.json({ categories });
});

router.get('/discussions', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const q = String(req.query.q || '').trim().toLowerCase();
  const categoryId = String(req.query.categoryId || '').trim();
  const sort = String(req.query.sort || 'recent');
  const bookmarkedOnly = req.query.bookmarkedOnly === 'true';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(25, Math.max(5, Number(req.query.limit || 12)));
  const offset = (page - 1) * limit;

  const isMod = ['moderator', 'admin', 'super_admin'].includes(req.authUser!.role);

  let where = isMod ? 'd.is_deleted = 0' : 'd.is_deleted = 0 AND d.is_hidden = 0';
  const params: Array<string | number> = [];

  if (q) {
    where += ' AND (LOWER(d.title) LIKE ? OR LOWER(d.body) LIKE ? OR LOWER(d.tags) LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (categoryId) {
    where += ' AND d.category_id = ?';
    params.push(categoryId);
  }
  if (bookmarkedOnly) {
    where += ' AND EXISTS (SELECT 1 FROM discussion_bookmarks dbk WHERE dbk.discussion_id = d.id AND dbk.user_id = ?)';
    params.push(userId);
  }

  const total = (
    db.prepare(`SELECT COUNT(*) as c FROM discussions d WHERE ${where}`).get(...params) as { c: number }
  ).c;

  const orderClause =
    sort === 'popular'
      ? '(reaction_count + comment_count * 2) DESC, d.created_at DESC'
      : 'd.created_at DESC';

  const rows = db
    .prepare(
      `SELECT d.*, dc.name as category_name, dc.slug as category_slug,
              pr.username as author_username, pr.display_name as author_name, pr.avatar_url as author_avatar, pr.specialisation as author_specialisation,
              (SELECT COUNT(*) FROM discussion_reactions dr WHERE dr.discussion_id = d.id) as reaction_count,
              (SELECT COUNT(*) FROM discussion_comments dc2 WHERE dc2.discussion_id = d.id AND dc2.is_deleted = 0 AND dc2.is_hidden = 0) as comment_count,
              EXISTS(SELECT 1 FROM discussion_reactions dr WHERE dr.discussion_id = d.id AND dr.user_id = ?) as has_reacted,
              EXISTS(SELECT 1 FROM discussion_bookmarks dbk WHERE dbk.discussion_id = d.id AND dbk.user_id = ?) as is_bookmarked
       FROM discussions d
       JOIN discussion_categories dc ON dc.id = d.category_id
       JOIN profiles pr ON pr.user_id = d.author_id
       WHERE ${where}
       ORDER BY ${orderClause}
       LIMIT ? OFFSET ?`,
    )
    .all(userId, userId, ...params, limit, offset) as Array<Record<string, unknown>>;

  const discussions = rows.map((r) => ({
    ...r,
    tags: safeJsonArray(r.tags as string),
    isHidden: Boolean(r.is_hidden),
    hasReacted: Boolean(r.has_reacted),
    isBookmarked: Boolean(r.is_bookmarked),
  }));

  res.json({
    discussions,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});

const discussionSchema = z.object({
  title: z.string().min(4).max(180),
  categoryId: z.string().min(1),
  body: z.string().min(10).max(8000),
  tags: z.array(z.string()).max(8).optional().default([]),
});

router.post('/discussions', requireActiveMember, (req: AuthedRequest, res) => {
  const flag = db.prepare(`SELECT enabled FROM feature_flags WHERE key = 'community_discussions'`).get() as
    | { enabled: number }
    | undefined;
  if (flag && flag.enabled === 0) {
    res.status(403).json({ error: 'Community discussions are currently disabled.' });
    return;
  }

  const parsed = discussionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a discussion title, category, and body (min 10 chars).' });
    return;
  }

  const id = uid();
  db.prepare(`
    INSERT INTO discussions (id, author_id, category_id, title, body, tags)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    id,
    req.authUser!.id,
    parsed.data.categoryId,
    parsed.data.title.trim(),
    parsed.data.body.trim(),
    JSON.stringify(parsed.data.tags.map((t) => t.trim()).filter(Boolean)),
  );

  res.status(201).json({ id });
});

router.get('/discussions/:id', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const isMod = ['moderator', 'admin', 'super_admin'].includes(req.authUser!.role);

  const row = db
    .prepare(
      `SELECT d.*, dc.name as category_name,
              pr.username as author_username, pr.display_name as author_name, pr.avatar_url as author_avatar, pr.specialisation as author_specialisation,
              (SELECT COUNT(*) FROM discussion_reactions dr WHERE dr.discussion_id = d.id) as reaction_count,
              EXISTS(SELECT 1 FROM discussion_reactions dr WHERE dr.discussion_id = d.id AND dr.user_id = ?) as has_reacted,
              EXISTS(SELECT 1 FROM discussion_bookmarks dbk WHERE dbk.discussion_id = d.id AND dbk.user_id = ?) as is_bookmarked
       FROM discussions d
       JOIN discussion_categories dc ON dc.id = d.category_id
       JOIN profiles pr ON pr.user_id = d.author_id
       WHERE d.id = ? AND d.is_deleted = 0`,
    )
    .get(userId, userId, req.params.id) as Record<string, unknown> | undefined;

  if (!row || (row.is_hidden && !isMod && row.author_id !== userId)) {
    res.status(404).json({ error: 'Discussion not found.' });
    return;
  }

  const comments = db
    .prepare(
      `SELECT c.*, pr.username as author_username, pr.display_name as author_name, pr.avatar_url as author_avatar, pr.specialisation as author_specialisation
       FROM discussion_comments c
       JOIN profiles pr ON pr.user_id = c.author_id
       WHERE c.discussion_id = ? AND c.is_deleted = 0 ${isMod ? '' : 'AND c.is_hidden = 0'}
       ORDER BY c.created_at ASC`,
    )
    .all(req.params.id);

  res.json({
    discussion: {
      ...row,
      tags: safeJsonArray(row.tags as string),
      isHidden: Boolean(row.is_hidden),
      hasReacted: Boolean(row.has_reacted),
      isBookmarked: Boolean(row.is_bookmarked),
    },
    comments,
  });
});

router.patch('/discussions/:id', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const existing = db.prepare('SELECT author_id FROM discussions WHERE id = ? AND is_deleted = 0').get(req.params.id) as
    | { author_id: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Discussion not found.' });
    return;
  }
  if (existing.author_id !== userId) {
    res.status(403).json({ error: 'You can only edit your own discussions.' });
    return;
  }
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  if (title.length < 4 || body.length < 10) {
    res.status(400).json({ error: 'Invalid title or body.' });
    return;
  }
  db.prepare(`UPDATE discussions SET title = ?, body = ?, updated_at = datetime('now') WHERE id = ?`).run(
    title,
    body,
    req.params.id,
  );
  res.json({ ok: true });
});

router.delete('/discussions/:id', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const isMod = ['moderator', 'admin', 'super_admin'].includes(req.authUser!.role);
  const existing = db.prepare('SELECT author_id FROM discussions WHERE id = ?').get(req.params.id) as
    | { author_id: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Discussion not found.' });
    return;
  }
  if (existing.author_id !== userId && !isMod) {
    res.status(403).json({ error: 'Not authorized to delete this discussion.' });
    return;
  }
  db.prepare(`UPDATE discussions SET is_deleted = 1, updated_at = datetime('now') WHERE id = ?`).run(req.params.id);
  res.json({ ok: true });
});

router.post('/discussions/:id/comments', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const disc = db.prepare('SELECT id, author_id, title FROM discussions WHERE id = ? AND is_deleted = 0 AND is_hidden = 0').get(
    req.params.id,
  ) as { id: string; author_id: string; title: string } | undefined;
  if (!disc) {
    res.status(404).json({ error: 'Discussion not found.' });
    return;
  }
  const body = String(req.body?.body || '').trim();
  const parentCommentId = req.body?.parentCommentId ? String(req.body.parentCommentId) : null;
  if (body.length < 2) {
    res.status(400).json({ error: 'Comment cannot be empty.' });
    return;
  }
  const commentId = uid();
  db.prepare(`
    INSERT INTO discussion_comments (id, discussion_id, author_id, parent_comment_id, body)
    VALUES (?, ?, ?, ?, ?)
  `).run(commentId, disc.id, userId, parentCommentId, body);

  if (disc.author_id !== userId) {
    const notifId = createNotification({
      userId: disc.author_id,
      type: 'discussion_reply',
      title: `New reply on "${disc.title}"`,
      body: body.slice(0, 120),
      linkUrl: `/app/discussions/${disc.id}`,
      dedupeKey: `disc_reply:${commentId}`,
    });
    if (notifId) broadcastToUser(disc.author_id, 'notification:new', { id: notifId });
  }

  if (parentCommentId) {
    const parent = db.prepare('SELECT author_id FROM discussion_comments WHERE id = ?').get(parentCommentId) as
      | { author_id: string }
      | undefined;
    if (parent && parent.author_id !== userId && parent.author_id !== disc.author_id) {
      const notifId = createNotification({
        userId: parent.author_id,
        type: 'discussion_reply',
        title: `Reply to your comment on "${disc.title}"`,
        body: body.slice(0, 120),
        linkUrl: `/app/discussions/${disc.id}`,
        dedupeKey: `comment_reply:${commentId}`,
      });
      if (notifId) broadcastToUser(parent.author_id, 'notification:new', { id: notifId });
    }
  }

  res.status(201).json({ id: commentId });
});

router.post('/discussions/:id/react', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const disc = db.prepare('SELECT id, author_id, title FROM discussions WHERE id = ?').get(req.params.id) as
    | { id: string; author_id: string; title: string }
    | undefined;
  if (!disc) {
    res.status(404).json({ error: 'Discussion not found.' });
    return;
  }
  const existing = db
    .prepare('SELECT 1 FROM discussion_reactions WHERE discussion_id = ? AND user_id = ?')
    .get(disc.id, userId);

  if (existing) {
    db.prepare('DELETE FROM discussion_reactions WHERE discussion_id = ? AND user_id = ?').run(disc.id, userId);
    res.json({ reacted: false });
  } else {
    db.prepare('INSERT INTO discussion_reactions (discussion_id, user_id, reaction_type) VALUES (?, ?, ?)').run(
      disc.id,
      userId,
      'helpful',
    );
    if (disc.author_id !== userId) {
      const notifId = createNotification({
        userId: disc.author_id,
        type: 'discussion_reaction',
        title: `New reaction on "${disc.title}"`,
        body: `${req.authUser!.profile?.displayName || 'A developer'} marked your discussion helpful.`,
        linkUrl: `/app/discussions/${disc.id}`,
        dedupeKey: `disc_react:${disc.id}:${userId}`,
      });
      if (notifId) broadcastToUser(disc.author_id, 'notification:new', { id: notifId });
    }
    res.json({ reacted: true });
  }
});

router.post('/discussions/:id/bookmark', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const existing = db
    .prepare('SELECT 1 FROM discussion_bookmarks WHERE discussion_id = ? AND user_id = ?')
    .get(req.params.id, userId);
  if (existing) {
    db.prepare('DELETE FROM discussion_bookmarks WHERE discussion_id = ? AND user_id = ?').run(req.params.id, userId);
    res.json({ bookmarked: false });
  } else {
    db.prepare('INSERT INTO discussion_bookmarks (discussion_id, user_id) VALUES (?, ?)').run(req.params.id, userId);
    res.json({ bookmarked: true });
  }
});

// Report Discussion / Comment / User / Project
router.post('/reports', requireActiveMember, (req: AuthedRequest, res) => {
  const schema = z.object({
    targetType: z.enum(['discussion', 'comment', 'user', 'message', 'project']),
    targetId: z.string().min(1),
    reason: z.string().min(3).max(200),
    details: z.string().max(1000).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid report reason is required.' });
    return;
  }
  const id = uid();
  db.prepare(`
    INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, req.authUser!.id, parsed.data.targetType, parsed.data.targetId, parsed.data.reason.trim(), parsed.data.details.trim());
  res.status(201).json({ id });
});

// ==================== CODE REVIEWS & PEER LEARNING ====================
router.get('/code-reviews', requireActiveMember, (req: AuthedRequest, res) => {
  const status = String(req.query.status || '').trim();
  const projectId = String(req.query.projectId || '').trim();

  let where = '1=1';
  const params: string[] = [];
  if (status) {
    where += ' AND cr.status = ?';
    params.push(status);
  }
  if (projectId) {
    where += ' AND cr.project_id = ?';
    params.push(projectId);
  }

  const reviews = db
    .prepare(
      `SELECT cr.*, pr.username as author_username, pr.display_name as author_name, pr.avatar_url as author_avatar,
              p.title as project_title, p.slug as project_slug,
              (SELECT COUNT(*) FROM code_review_comments crc WHERE crc.review_id = cr.id) as comment_count
       FROM code_reviews cr
       JOIN profiles pr ON pr.user_id = cr.author_id
       LEFT JOIN projects p ON p.id = cr.project_id
       WHERE ${where}
       ORDER BY CASE cr.status WHEN 'open' THEN 1 WHEN 'in_review' THEN 2 ELSE 3 END, cr.created_at DESC`,
    )
    .all(...params);

  res.json({ reviews });
});

const createReviewSchema = z.object({
  title: z.string().min(4).max(160),
  repositoryUrl: z.string().url(),
  pullRequestUrl: z.string().optional().default(''),
  codeReferences: z.string().max(500).optional().default(''),
  description: z.string().min(10).max(4000),
  feedbackAreas: z.string().min(5).max(1000),
  projectId: z.string().nullable().optional(),
});

router.post('/code-reviews', requireActiveMember, (req: AuthedRequest, res) => {
  const parsed = createReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid title, repository URL, description, and feedback areas.' });
    return;
  }
  const d = parsed.data;
  const repoUrl = sanitizeUrl(d.repositoryUrl);
  if (!repoUrl) {
    res.status(400).json({ error: 'Repository URL must be http or https.' });
    return;
  }

  const id = uid();
  db.prepare(`
    INSERT INTO code_reviews (id, author_id, project_id, title, repository_url, pull_request_url, code_references, description, feedback_areas)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    req.authUser!.id,
    d.projectId || null,
    d.title.trim(),
    repoUrl,
    sanitizeUrl(d.pullRequestUrl),
    d.codeReferences.trim(),
    d.description.trim(),
    d.feedbackAreas.trim(),
  );

  res.status(201).json({ id });
});

router.get('/code-reviews/:id', requireActiveMember, (req, res) => {
  const review = db
    .prepare(
      `SELECT cr.*, pr.username as author_username, pr.display_name as author_name, pr.avatar_url as author_avatar,
              p.title as project_title, p.slug as project_slug
       FROM code_reviews cr
       JOIN profiles pr ON pr.user_id = cr.author_id
       LEFT JOIN projects p ON p.id = cr.project_id
       WHERE cr.id = ?`,
    )
    .get(req.params.id);
  if (!review) {
    res.status(404).json({ error: 'Code review request not found.' });
    return;
  }
  const comments = db
    .prepare(
      `SELECT crc.*, pr.username as author_username, pr.display_name as author_name, pr.avatar_url as author_avatar
       FROM code_review_comments crc
       JOIN profiles pr ON pr.user_id = crc.author_id
       WHERE crc.review_id = ?
       ORDER BY crc.created_at ASC`,
    )
    .all(req.params.id);

  res.json({ review, comments });
});

router.post('/code-reviews/:id/comments', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const review = db.prepare('SELECT id, author_id, title, status FROM code_reviews WHERE id = ?').get(req.params.id) as
    | { id: string; author_id: string; title: string; status: string }
    | undefined;
  if (!review) {
    res.status(404).json({ error: 'Code review request not found.' });
    return;
  }
  const body = String(req.body?.body || '').trim();
  const lineReference = String(req.body?.lineReference || '').trim();
  if (body.length < 4) {
    res.status(400).json({ error: 'Provide constructive feedback (min 4 characters).' });
    return;
  }

  const commentId = uid();
  db.prepare(`
    INSERT INTO code_review_comments (id, review_id, author_id, body, line_reference)
    VALUES (?, ?, ?, ?, ?)
  `).run(commentId, review.id, userId, body, lineReference);

  if (review.status === 'open') {
    db.prepare(`UPDATE code_reviews SET status = 'in_review', updated_at = datetime('now') WHERE id = ?`).run(review.id);
  }

  if (review.author_id !== userId) {
    const notifId = createNotification({
      userId: review.author_id,
      type: 'code_review_feedback',
      title: `Code review feedback on "${review.title}"`,
      body: body.slice(0, 120),
      linkUrl: `/app/code-reviews`,
      dedupeKey: `cr_comment:${commentId}`,
    });
    if (notifId) broadcastToUser(review.author_id, 'notification:new', { id: notifId });
  }

  res.status(201).json({ id: commentId });
});

router.patch('/code-reviews/:id/status', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const review = db.prepare('SELECT author_id FROM code_reviews WHERE id = ?').get(req.params.id) as
    | { author_id: string }
    | undefined;
  if (!review) {
    res.status(404).json({ error: 'Review not found.' });
    return;
  }
  if (review.author_id !== userId && !['admin', 'super_admin', 'moderator'].includes(req.authUser!.role)) {
    res.status(403).json({ error: 'Only the author can update resolution status.' });
    return;
  }
  const status = String(req.body?.status || '');
  if (!['open', 'in_review', 'resolved'].includes(status)) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  db.prepare(`UPDATE code_reviews SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(status, req.params.id);
  res.json({ status });
});

// ==================== PUBLIC & MEMBER PROJECT SHOWCASE ====================
// Public Showcase (NO private member profiles, emails, or personal contacts exposed!)
router.get('/public/showcase', (req, res) => {
  const category = String(req.query.category || '').trim();
  let where = `se.status = 'approved'`;
  const params: string[] = [];
  if (category) {
    where += ' AND se.category = ?';
    params.push(category);
  }

  const rows = db
    .prepare(
      `SELECT se.id, se.slug, se.title, se.description, se.problem_solved, se.category,
              se.tech_stack, se.images, se.github_url, se.live_url, se.completion_date, se.is_featured, se.created_at
       FROM showcase_entries se
       WHERE ${where}
       ORDER BY se.is_featured DESC, se.created_at DESC`,
    )
    .all(...params) as Array<Record<string, unknown>>;

  // Only explicitly approved contributor display_name and role (zero profile IDs/usernames/emails)
  const contribStmt = db.prepare(
    'SELECT display_name, contribution_role FROM showcase_contributors WHERE showcase_id = ?',
  );

  const entries = rows.map((r) => ({
    id: String(r.id),
    slug: String(r.slug),
    title: String(r.title),
    description: String(r.description),
    problemSolved: String(r.problem_solved),
    category: String(r.category),
    techStack: safeJsonArray(r.tech_stack as string),
    images: safeJsonArray(r.images as string),
    githubUrl: String(r.github_url || ''),
    liveUrl: String(r.live_url || ''),
    completionDate: String(r.completion_date || ''),
    isFeatured: Boolean(r.is_featured),
    contributors: contribStmt.all(String(r.id)),
    createdAt: String(r.created_at),
  }));

  res.json({ entries });
});

router.get('/public/showcase/:slug', (req, res) => {
  const row = db
    .prepare(
      `SELECT se.id, se.slug, se.title, se.description, se.problem_solved, se.category,
              se.tech_stack, se.images, se.github_url, se.live_url, se.completion_date, se.is_featured, se.created_at
       FROM showcase_entries se
       WHERE se.slug = ? AND se.status = 'approved'`,
    )
    .get(req.params.slug) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Showcase entry not found.' });
    return;
  }

  const contributors = db
    .prepare('SELECT display_name, contribution_role FROM showcase_contributors WHERE showcase_id = ?')
    .all(String(row.id));

  res.json({
    entry: {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title),
      description: String(row.description),
      problemSolved: String(row.problem_solved),
      category: String(row.category),
      techStack: safeJsonArray(row.tech_stack as string),
      images: safeJsonArray(row.images as string),
      githubUrl: String(row.github_url || ''),
      liveUrl: String(row.live_url || ''),
      completionDate: String(row.completion_date || ''),
      isFeatured: Boolean(row.is_featured),
      contributors,
      createdAt: String(row.created_at),
    },
  });
});

// Member Showcase Submissions
router.get('/showcase/my-submissions', requireActiveMember, (req: AuthedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM showcase_entries WHERE submitted_by = ? ORDER BY created_at DESC')
    .all(req.authUser!.id);
  res.json({ submissions: rows });
});

const submitShowcaseSchema = z.object({
  projectId: z.string().nullable().optional(),
  title: z.string().min(3).max(140),
  description: z.string().min(20).max(4000),
  problemSolved: z.string().min(10).max(2000),
  category: z.string().min(2).max(80),
  techStack: z.array(z.string()).min(1),
  images: z.array(z.string()).max(6).optional().default([]),
  githubUrl: z.string().max(300).optional().default(''),
  liveUrl: z.string().max(300).optional().default(''),
  completionDate: z.string().min(4).max(30),
  contributors: z
    .array(
      z.object({
        displayName: z.string().min(2).max(80),
        contributionRole: z.string().min(2).max(80),
      }),
    )
    .min(1),
});

router.post('/showcase', requireActiveMember, (req: AuthedRequest, res) => {
  const flag = db.prepare(`SELECT enabled FROM feature_flags WHERE key = 'showcase_submissions'`).get() as
    | { enabled: number }
    | undefined;
  if (flag && flag.enabled === 0) {
    res.status(403).json({ error: 'Showcase submissions are currently paused.' });
    return;
  }

  const parsed = submitShowcaseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required showcase fields and contributors.' });
    return;
  }
  const d = parsed.data;
  const baseSlug = slugify(d.title) || 'showcase';
  let slug = baseSlug;
  let i = 1;
  while (db.prepare('SELECT 1 FROM showcase_entries WHERE slug = ?').get(slug)) {
    slug = `${baseSlug}-${i++}`;
  }

  const id = uid();
  db.prepare(`
    INSERT INTO showcase_entries (
      id, slug, project_id, submitted_by, title, description, problem_solved, category,
      tech_stack, images, github_url, live_url, completion_date, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
  `).run(
    id,
    slug,
    d.projectId || null,
    req.authUser!.id,
    d.title.trim(),
    d.description.trim(),
    d.problemSolved.trim(),
    d.category,
    JSON.stringify(d.techStack),
    JSON.stringify(d.images),
    sanitizeUrl(d.githubUrl),
    sanitizeUrl(d.liveUrl),
    d.completionDate.trim(),
  );

  const insContrib = db.prepare(`
    INSERT INTO showcase_contributors (id, showcase_id, display_name, contribution_role)
    VALUES (?, ?, ?, ?)
  `);
  for (const c of d.contributors) {
    insContrib.run(uid(), id, c.displayName.trim(), c.contributionRole.trim());
  }

  res.status(201).json({ id, slug, status: 'pending' });
});

export default router;
