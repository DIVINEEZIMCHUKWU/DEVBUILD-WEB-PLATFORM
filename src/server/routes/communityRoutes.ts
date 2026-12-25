import { Router } from 'express';
import { z } from 'zod';
import { requireSupabaseAdmin, slugify } from '../helpers.ts';
import { requireActiveMember, sanitizeUrl, type AuthedRequest } from '../auth.ts';
import { broadcastToUser } from '../realtime.ts';
import {
  createSupabaseNotification,
  toStringArray,
} from '../supabase.ts';

async function notifyUser(params: {
  userId: string;
  type: string;
  title: string;
  body: string;
  linkUrl?: string;
  dedupeKey?: string;
}): Promise<void> {
  const id = await createSupabaseNotification(params);
  if (id) {
    broadcastToUser(params.userId, 'notification:new', { id, type: params.type });
  }
}

const router = Router();

// ==================== COMMUNITY DISCUSSIONS ====================
router.get('/discussions/categories', requireActiveMember, async (_req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  try {
    const { data, error } = await adminSb
      .from('discussion_categories')
      .select('*')
      .order('sort_order', { ascending: true });
    if (error) {
      res.status(500).json({ error: 'Unable to load discussion categories.' });
      return;
    }
    res.json({ categories: data || [] });
  } catch {
    res.status(500).json({ error: 'Unable to load discussion categories.' });
  }
});

router.get('/discussions', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const q = String(req.query.q || '').trim().toLowerCase();
  const categoryId = String(req.query.categoryId || '').trim();
  const sort = String(req.query.sort || 'recent');
  const bookmarkedOnly = req.query.bookmarkedOnly === 'true';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(25, Math.max(5, Number(req.query.limit || 12)));
  const offset = (page - 1) * limit;
  const isMod = ['moderator', 'admin', 'super_admin'].includes(req.authUser!.role);

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  try {
    let query = adminSb.from('discussions').select('*').eq('is_deleted', false);
    if (!isMod) query = query.eq('is_hidden', false);
    if (categoryId) query = query.eq('category_id', categoryId);

    const [discRes, catsRes, profilesRes, reactsRes, commentsRes, bookmarksRes] = await Promise.all([
      query.order('created_at', { ascending: false }),
      adminSb.from('discussion_categories').select('id, name, slug'),
      adminSb.from('profiles').select('user_id, username, display_name, full_name, avatar_url, specialisation'),
      adminSb.from('discussion_reactions').select('discussion_id, user_id'),
      adminSb.from('discussion_comments').select('discussion_id, is_deleted, is_hidden').eq('is_deleted', false).eq('is_hidden', false),
      adminSb.from('discussion_bookmarks').select('discussion_id').eq('user_id', userId),
    ]);

    if (discRes.error) {
      res.status(500).json({ error: 'Unable to load discussions.' });
      return;
    }

    const catMap = new Map((catsRes.data || []).map((c) => [String(c.id), c]));
    const profMap = new Map((profilesRes.data || []).map((p) => [String(p.user_id), p]));
    const bookmarkSet = new Set((bookmarksRes.data || []).map((b) => String(b.discussion_id)));
    const reactCounts = new Map<string, number>();
    const myReacts = new Set<string>();
    for (const r of reactsRes.data || []) {
      const k = String(r.discussion_id);
      reactCounts.set(k, (reactCounts.get(k) || 0) + 1);
      if (String(r.user_id) === userId) myReacts.add(k);
    }
    const commentCounts = new Map<string, number>();
    for (const c of commentsRes.data || []) {
      const k = String(c.discussion_id);
      commentCounts.set(k, (commentCounts.get(k) || 0) + 1);
    }

    const filtered = (discRes.data || []).filter((d) => {
      const id = String(d.id);
      if (bookmarkedOnly && !bookmarkSet.has(id)) return false;
      if (q) {
        const tags = toStringArray(d.tags).join(' ').toLowerCase();
        const hay = `${String(d.title || '').toLowerCase()} ${String(d.body || '').toLowerCase()} ${tags}`;
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const enriched = filtered.map((d) => {
      const id = String(d.id);
      const cat = catMap.get(String(d.category_id));
      const author = profMap.get(String(d.author_id));
      return {
        ...d,
        tags: toStringArray(d.tags),
        category_name: cat?.name || 'General',
        category_slug: cat?.slug || 'general',
        author_username: author?.username || 'member',
        author_name: author?.display_name || author?.full_name || 'Member',
        author_avatar: author?.avatar_url || null,
        author_specialisation: author?.specialisation || '',
        reaction_count: reactCounts.get(id) || 0,
        comment_count: commentCounts.get(id) || 0,
        isHidden: Boolean(d.is_hidden),
        hasReacted: myReacts.has(id),
        isBookmarked: bookmarkSet.has(id),
      };
    });

    if (sort === 'popular') {
      enriched.sort((a, b) => {
        const sa = a.reaction_count + a.comment_count * 2;
        const sb = b.reaction_count + b.comment_count * 2;
        if (sb !== sa) return sb - sa;
        return String(b.created_at).localeCompare(String(a.created_at));
      });
    }

    const total = enriched.length;
    res.json({
      discussions: enriched.slice(offset, offset + limit),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch {
    res.status(500).json({ error: 'Unable to load discussions.' });
  }
});

const discussionSchema = z.object({
  title: z.string().min(4).max(180),
  categoryId: z.string().min(1),
  body: z.string().min(10).max(8000),
  tags: z.array(z.string()).max(8).optional().default([]),
});

router.post('/discussions', requireActiveMember, async (req: AuthedRequest, res) => {
  const parsed = discussionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a discussion title, category, and body (min 10 chars).' });
    return;
  }
  const cleanTags = parsed.data.tags.map((t) => t.trim()).filter(Boolean);
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: flag } = await adminSb
    .from('feature_flags')
    .select('enabled')
    .eq('key', 'community_discussions')
    .maybeSingle();
  if (flag && flag.enabled === false) {
    res.status(403).json({ error: 'Community discussions are currently disabled.' });
    return;
  }
  const { data: created, error } = await adminSb
    .from('discussions')
    .insert({
      author_id: req.authUser!.id,
      category_id: parsed.data.categoryId,
      title: parsed.data.title.trim(),
      body: parsed.data.body.trim(),
      tags: cleanTags,
    })
    .select('id')
    .single();
  if (error || !created) {
    res.status(500).json({ error: error?.message || 'Unable to create discussion.' });
    return;
  }
  res.status(201).json({ id: created.id });
});

router.get('/discussions/:id', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const isMod = ['moderator', 'admin', 'super_admin'].includes(req.authUser!.role);
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  try {
    const { data: row, error } = await adminSb
      .from('discussions')
      .select('*')
      .eq('id', req.params.id)
      .eq('is_deleted', false)
      .maybeSingle();
    if (error) {
      res.status(500).json({ error: 'Unable to load discussion.' });
      return;
    }
    if (!row || (row.is_hidden && !isMod && row.author_id !== userId)) {
      res.status(404).json({ error: 'Discussion not found.' });
      return;
    }
    let commentsQuery = adminSb
      .from('discussion_comments')
      .select('*')
      .eq('discussion_id', row.id)
      .eq('is_deleted', false)
      .order('created_at', { ascending: true });
    if (!isMod) commentsQuery = commentsQuery.eq('is_hidden', false);

    const [catRes, reactsRes, myBookmarkRes, commentsRes, profilesRes] = await Promise.all([
      adminSb.from('discussion_categories').select('name').eq('id', row.category_id).maybeSingle(),
      adminSb.from('discussion_reactions').select('user_id').eq('discussion_id', row.id),
      adminSb
        .from('discussion_bookmarks')
        .select('discussion_id')
        .eq('discussion_id', row.id)
        .eq('user_id', userId)
        .maybeSingle(),
      commentsQuery,
      adminSb.from('profiles').select('user_id, username, display_name, full_name, avatar_url, specialisation'),
    ]);
    const profMap = new Map((profilesRes.data || []).map((p) => [String(p.user_id), p]));
    const author = profMap.get(String(row.author_id));
    const reacts = reactsRes.data || [];

    res.json({
      discussion: {
        ...row,
        tags: toStringArray(row.tags),
        category_name: catRes.data?.name || 'General',
        author_username: author?.username || 'member',
        author_name: author?.display_name || author?.full_name || 'Member',
        author_avatar: author?.avatar_url || null,
        author_specialisation: author?.specialisation || '',
        reaction_count: reacts.length,
        isHidden: Boolean(row.is_hidden),
        hasReacted: reacts.some((r) => String(r.user_id) === userId),
        isBookmarked: Boolean(myBookmarkRes.data),
      },
      comments: (commentsRes.data || []).map((c) => {
        const cp = profMap.get(String(c.author_id));
        return {
          ...c,
          author_username: cp?.username || 'member',
          author_name: cp?.display_name || cp?.full_name || 'Member',
          author_avatar: cp?.avatar_url || null,
          author_specialisation: cp?.specialisation || '',
        };
      }),
    });
  } catch {
    res.status(500).json({ error: 'Unable to load discussion.' });
  }
});

router.patch('/discussions/:id', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  if (title.length < 4 || body.length < 10) {
    res.status(400).json({ error: 'Invalid title or body.' });
    return;
  }
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: existing } = await adminSb
    .from('discussions')
    .select('author_id')
    .eq('id', req.params.id)
    .eq('is_deleted', false)
    .maybeSingle();
  if (!existing) {
    res.status(404).json({ error: 'Discussion not found.' });
    return;
  }
  if (existing.author_id !== userId) {
    res.status(403).json({ error: 'You can only edit your own discussions.' });
    return;
  }
  await adminSb
    .from('discussions')
    .update({ title, body, updated_at: new Date().toISOString() })
    .eq('id', req.params.id);
  res.json({ ok: true });
});

router.delete('/discussions/:id', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const isMod = ['moderator', 'admin', 'super_admin'].includes(req.authUser!.role);
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: existing } = await adminSb
    .from('discussions')
    .select('author_id')
    .eq('id', req.params.id)
    .maybeSingle();
  if (!existing) {
    res.status(404).json({ error: 'Discussion not found.' });
    return;
  }
  if (existing.author_id !== userId && !isMod) {
    res.status(403).json({ error: 'Not authorized to delete this discussion.' });
    return;
  }
  await adminSb
    .from('discussions')
    .update({ is_deleted: true, updated_at: new Date().toISOString() })
    .eq('id', req.params.id);
  res.json({ ok: true });
});

router.post('/discussions/:id/comments', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const body = String(req.body?.body || '').trim();
  const parentCommentId = req.body?.parentCommentId ? String(req.body.parentCommentId) : null;
  if (body.length < 2) {
    res.status(400).json({ error: 'Comment cannot be empty.' });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: disc } = await adminSb
    .from('discussions')
    .select('id, author_id, title')
    .eq('id', req.params.id)
    .eq('is_deleted', false)
    .eq('is_hidden', false)
    .maybeSingle();
  if (!disc) {
    res.status(404).json({ error: 'Discussion not found.' });
    return;
  }
  const { data: created, error } = await adminSb
    .from('discussion_comments')
    .insert({
      discussion_id: disc.id,
      author_id: userId,
      parent_comment_id: parentCommentId,
      body,
    })
    .select('id')
    .single();
  if (error || !created) {
    res.status(500).json({ error: error?.message || 'Unable to post comment.' });
    return;
  }
  if (disc.author_id !== userId) {
    await notifyUser({
      userId: String(disc.author_id),
      type: 'discussion_reply',
      title: `New reply on "${disc.title}"`,
      body: body.slice(0, 120),
      linkUrl: `/app/discussions/${disc.id}`,
      dedupeKey: `disc_reply:${created.id}`,
    });
  }
  if (parentCommentId) {
    const { data: parent } = await adminSb
      .from('discussion_comments')
      .select('author_id')
      .eq('id', parentCommentId)
      .maybeSingle();
    if (parent && parent.author_id !== userId && parent.author_id !== disc.author_id) {
      await notifyUser({
        userId: String(parent.author_id),
        type: 'discussion_reply',
        title: `Reply to your comment on "${disc.title}"`,
        body: body.slice(0, 120),
        linkUrl: `/app/discussions/${disc.id}`,
        dedupeKey: `comment_reply:${created.id}`,
      });
    }
  }
  res.status(201).json({ id: created.id });
});

router.post('/discussions/:id/react', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: disc } = await adminSb
    .from('discussions')
    .select('id, author_id, title')
    .eq('id', req.params.id)
    .maybeSingle();
  if (!disc) {
    res.status(404).json({ error: 'Discussion not found.' });
    return;
  }
  const { data: existing } = await adminSb
    .from('discussion_reactions')
    .select('discussion_id')
    .eq('discussion_id', disc.id)
    .eq('user_id', userId)
    .maybeSingle();
  if (existing) {
    await adminSb
      .from('discussion_reactions')
      .delete()
      .eq('discussion_id', disc.id)
      .eq('user_id', userId);
    res.json({ reacted: false });
  } else {
    await adminSb
      .from('discussion_reactions')
      .insert({ discussion_id: disc.id, user_id: userId, reaction_type: 'helpful' });
    if (disc.author_id !== userId) {
      await notifyUser({
        userId: String(disc.author_id),
        type: 'discussion_reaction',
        title: `New reaction on "${disc.title}"`,
        body: `${req.authUser!.profile?.displayName || 'A developer'} marked your discussion helpful.`,
        linkUrl: `/app/discussions/${disc.id}`,
        dedupeKey: `disc_react:${disc.id}:${userId}`,
      });
    }
    res.json({ reacted: true });
  }
});

router.post('/discussions/:id/bookmark', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: existing } = await adminSb
    .from('discussion_bookmarks')
    .select('discussion_id')
    .eq('discussion_id', req.params.id)
    .eq('user_id', userId)
    .maybeSingle();
  if (existing) {
    await adminSb
      .from('discussion_bookmarks')
      .delete()
      .eq('discussion_id', req.params.id)
      .eq('user_id', userId);
    res.json({ bookmarked: false });
  } else {
    await adminSb
      .from('discussion_bookmarks')
      .insert({ discussion_id: req.params.id, user_id: userId });
    res.json({ bookmarked: true });
  }
});

// Report Discussion / Comment / User / Project
router.post('/reports', requireActiveMember, async (req: AuthedRequest, res) => {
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
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: rep, error } = await adminSb
    .from('reports')
    .insert({
      reporter_id: req.authUser!.id,
      target_type: parsed.data.targetType,
      target_id: parsed.data.targetId,
      reason: parsed.data.reason.trim(),
      details: parsed.data.details.trim(),
    })
    .select('id')
    .single();
  if (error || !rep) {
    res.status(500).json({ error: error?.message || 'Unable to submit report.' });
    return;
  }
  res.status(201).json({ id: rep.id });
});

// ==================== CODE REVIEWS & PEER LEARNING ====================
router.get('/code-reviews', requireActiveMember, async (req: AuthedRequest, res) => {
  const status = String(req.query.status || '').trim();
  const projectId = String(req.query.projectId || '').trim();

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  try {
    let query = adminSb.from('code_reviews').select('*').order('created_at', { ascending: false });
    if (status) query = query.eq('status', status);
    if (projectId) query = query.eq('project_id', projectId);

    const [reviewsRes, profilesRes, projectsRes, commentsRes] = await Promise.all([
      query,
      adminSb.from('profiles').select('user_id, username, display_name, full_name, avatar_url'),
      adminSb.from('projects').select('id, title, slug'),
      adminSb.from('code_review_comments').select('review_id'),
    ]);
    if (reviewsRes.error) {
      res.status(500).json({ error: 'Unable to load code reviews.' });
      return;
    }
    const profMap = new Map((profilesRes.data || []).map((p) => [String(p.user_id), p]));
    const projMap = new Map((projectsRes.data || []).map((p) => [String(p.id), p]));
    const cCounts = new Map<string, number>();
    for (const c of commentsRes.data || []) {
      const k = String(c.review_id);
      cCounts.set(k, (cCounts.get(k) || 0) + 1);
    }
    const rank: Record<string, number> = { open: 1, in_review: 2, resolved: 3 };
    const reviews = [...(reviewsRes.data || [])]
      .sort((a, b) => {
        const ra = rank[String(a.status)] || 3;
        const rb = rank[String(b.status)] || 3;
        if (ra !== rb) return ra - rb;
        return String(b.created_at).localeCompare(String(a.created_at));
      })
      .map((cr) => {
        const author = profMap.get(String(cr.author_id));
        const proj = cr.project_id ? projMap.get(String(cr.project_id)) : null;
        return {
          ...cr,
          author_username: author?.username || 'member',
          author_name: author?.display_name || author?.full_name || 'Member',
          author_avatar: author?.avatar_url || null,
          project_title: proj?.title || null,
          project_slug: proj?.slug || null,
          comment_count: cCounts.get(String(cr.id)) || 0,
        };
      });
    res.json({ reviews });
  } catch {
    res.status(500).json({ error: 'Unable to load code reviews.' });
  }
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

router.post('/code-reviews', requireActiveMember, async (req: AuthedRequest, res) => {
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

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: created, error } = await adminSb
    .from('code_reviews')
    .insert({
      author_id: req.authUser!.id,
      project_id: d.projectId || null,
      title: d.title.trim(),
      repository_url: repoUrl,
      pull_request_url: sanitizeUrl(d.pullRequestUrl),
      code_references: d.codeReferences.trim(),
      description: d.description.trim(),
      feedback_areas: d.feedbackAreas.trim(),
    })
    .select('id')
    .single();
  if (error || !created) {
    res.status(500).json({ error: error?.message || 'Unable to create code review request.' });
    return;
  }
  res.status(201).json({ id: created.id });
});

router.get('/code-reviews/:id', requireActiveMember, async (req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: review, error } = await adminSb
    .from('code_reviews')
    .select('*')
    .eq('id', req.params.id)
    .maybeSingle();
  if (error) {
    res.status(500).json({ error: 'Unable to load code review request.' });
    return;
  }
  if (!review) {
    res.status(404).json({ error: 'Code review request not found.' });
    return;
  }
  const [commentsRes, profilesRes, projRes] = await Promise.all([
    adminSb
      .from('code_review_comments')
      .select('*')
      .eq('review_id', review.id)
      .order('created_at', { ascending: true }),
    adminSb.from('profiles').select('user_id, username, display_name, full_name, avatar_url'),
    review.project_id
      ? adminSb.from('projects').select('title, slug').eq('id', review.project_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const profMap = new Map((profilesRes.data || []).map((p) => [String(p.user_id), p]));
  const author = profMap.get(String(review.author_id));
  res.json({
    review: {
      ...review,
      author_username: author?.username || 'member',
      author_name: author?.display_name || author?.full_name || 'Member',
      author_avatar: author?.avatar_url || null,
      project_title: projRes.data?.title || null,
      project_slug: projRes.data?.slug || null,
    },
    comments: (commentsRes.data || []).map((c) => {
      const cp = profMap.get(String(c.author_id));
      return {
        ...c,
        author_username: cp?.username || 'member',
        author_name: cp?.display_name || cp?.full_name || 'Member',
        author_avatar: cp?.avatar_url || null,
      };
    }),
  });
});

router.post('/code-reviews/:id/comments', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const body = String(req.body?.body || '').trim();
  const lineReference = String(req.body?.lineReference || '').trim();
  if (body.length < 4) {
    res.status(400).json({ error: 'Provide constructive feedback (min 4 characters).' });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: review } = await adminSb
    .from('code_reviews')
    .select('id, author_id, title, status')
    .eq('id', req.params.id)
    .maybeSingle();
  if (!review) {
    res.status(404).json({ error: 'Code review request not found.' });
    return;
  }
  const { data: created, error } = await adminSb
    .from('code_review_comments')
    .insert({
      review_id: review.id,
      author_id: userId,
      body,
      line_reference: lineReference,
    })
    .select('id')
    .single();
  if (error || !created) {
    res.status(500).json({ error: error?.message || 'Unable to post feedback.' });
    return;
  }
  if (review.status === 'open') {
    await adminSb
      .from('code_reviews')
      .update({ status: 'in_review', updated_at: new Date().toISOString() })
      .eq('id', review.id);
  }
  if (review.author_id !== userId) {
    await notifyUser({
      userId: String(review.author_id),
      type: 'code_review_feedback',
      title: `Code review feedback on "${review.title}"`,
      body: body.slice(0, 120),
      linkUrl: `/app/code-reviews`,
      dedupeKey: `cr_comment:${created.id}`,
    });
  }
  res.status(201).json({ id: created.id });
});

router.patch('/code-reviews/:id/status', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const status = String(req.body?.status || '');
  if (!['open', 'in_review', 'resolved'].includes(status)) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: review } = await adminSb
    .from('code_reviews')
    .select('author_id')
    .eq('id', req.params.id)
    .maybeSingle();
  if (!review) {
    res.status(404).json({ error: 'Review not found.' });
    return;
  }
  if (review.author_id !== userId && !['admin', 'super_admin', 'moderator'].includes(req.authUser!.role)) {
    res.status(403).json({ error: 'Only the author can update resolution status.' });
    return;
  }
  await adminSb
    .from('code_reviews')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', req.params.id);
  res.json({ status });
});


// ==================== PUBLIC & MEMBER PROJECT SHOWCASE ====================
// Public Showcase (NO private member profiles, emails, or personal contacts exposed!)
router.get('/public/showcase', async (req, res) => {
  const category = String(req.query.category || '').trim();
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  try {
    let query = adminSb
      .from('showcase_entries')
      .select(
        'id, slug, title, description, problem_solved, category, tech_stack, images, github_url, live_url, completion_date, is_featured, created_at',
      )
      .eq('status', 'approved')
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false });

    if (category) {
      query = query.eq('category', category);
    }

    const { data: rows, error } = await query;
    if (error) {
      console.error('[DEVBUILD Public Showcase] Supabase query failed:', error.message);
      res.status(500).json({ error: 'Unable to load public showcase right now.' });
      return;
    }

    const ids = (rows || []).map((r) => String(r.id));
    const contribByEntry = new Map<string, Array<{ display_name: string; contribution_role: string }>>();
    if (ids.length > 0) {
      const { data: contribs, error: contribErr } = await adminSb
        .from('showcase_contributors')
        .select('showcase_id, display_name, contribution_role, approved_public')
        .in('showcase_id', ids)
        .eq('approved_public', true);
      if (contribErr) {
        console.error('[DEVBUILD Public Showcase] Contributors query failed:', contribErr.message);
      }
      for (const c of contribs || []) {
        const key = String(c.showcase_id);
        const list = contribByEntry.get(key) || [];
        list.push({
          display_name: String(c.display_name),
          contribution_role: String(c.contribution_role),
        });
        contribByEntry.set(key, list);
      }
    }

    const entries = (rows || []).map((r) => ({
      id: String(r.id),
      slug: String(r.slug),
      title: String(r.title),
      description: String(r.description),
      problemSolved: String(r.problem_solved),
      category: String(r.category),
      techStack: toStringArray(r.tech_stack),
      images: toStringArray(r.images),
      githubUrl: String(r.github_url || ''),
      liveUrl: String(r.live_url || ''),
      completionDate: String(r.completion_date || ''),
      isFeatured: Boolean(r.is_featured),
      contributors: contribByEntry.get(String(r.id)) || [],
      createdAt: String(r.created_at),
    }));

    res.json({ entries });
  } catch (err) {
    console.error('[DEVBUILD Public Showcase] Unexpected error:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Unable to load public showcase right now.' });
  }
});

router.get('/public/showcase/:slug', async (req, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  try {
    const { data: row, error } = await adminSb
      .from('showcase_entries')
      .select(
        'id, slug, title, description, problem_solved, category, tech_stack, images, github_url, live_url, completion_date, is_featured, created_at',
      )
      .eq('slug', req.params.slug)
      .eq('status', 'approved')
      .maybeSingle();

    if (error) {
      res.status(500).json({ error: 'Unable to load showcase entry.' });
      return;
    }
    if (!row) {
      res.status(404).json({ error: 'Showcase entry not found.' });
      return;
    }
    const { data: contributors } = await adminSb
      .from('showcase_contributors')
      .select('display_name, contribution_role')
      .eq('showcase_id', row.id)
      .eq('approved_public', true);

    res.json({
      entry: {
        id: String(row.id),
        slug: String(row.slug),
        title: String(row.title),
        description: String(row.description),
        problemSolved: String(row.problem_solved),
        category: String(row.category),
        techStack: toStringArray(row.tech_stack),
        images: toStringArray(row.images),
        githubUrl: String(row.github_url || ''),
        liveUrl: String(row.live_url || ''),
        completionDate: String(row.completion_date || ''),
        isFeatured: Boolean(row.is_featured),
        contributors: contributors || [],
        createdAt: String(row.created_at),
      },
    });
  } catch {
    res.status(500).json({ error: 'Unable to load showcase entry.' });
  }
});

// Member Showcase Submissions
router.get('/showcase/my-submissions', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  try {
    const { data, error } = await adminSb
      .from('showcase_entries')
      .select('*')
      .eq('submitted_by', req.authUser!.id)
      .order('created_at', { ascending: false });
    if (error) {
      res.status(500).json({ error: 'Unable to load showcase submissions.' });
      return;
    }
    res.json({ submissions: data || [] });
  } catch {
    res.status(500).json({ error: 'Unable to load showcase submissions.' });
  }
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

router.post('/showcase', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const { data: flagRow } = await adminSb
    .from('feature_flags')
    .select('enabled')
    .eq('key', 'showcase_submissions')
    .maybeSingle();
  if (flagRow && flagRow.enabled === false) {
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

  while (true) {
    const { data: existing } = await adminSb
      .from('showcase_entries')
      .select('id')
      .eq('slug', slug)
      .maybeSingle();
    if (!existing) break;
    slug = `${baseSlug}-${i++}`;
  }

  const { data: created, error: insertErr } = await adminSb
    .from('showcase_entries')
    .insert({
      slug,
      project_id: d.projectId || null,
      submitted_by: req.authUser!.id,
      title: d.title.trim(),
      description: d.description.trim(),
      problem_solved: d.problemSolved.trim(),
      category: d.category,
      tech_stack: d.techStack,
      images: d.images,
      github_url: sanitizeUrl(d.githubUrl),
      live_url: sanitizeUrl(d.liveUrl),
      completion_date: d.completionDate.trim(),
      status: 'pending',
    })
    .select('id, slug, status')
    .single();

  if (insertErr || !created) {
    res.status(500).json({ error: `Unable to submit showcase entry: ${insertErr?.message || 'Database error.'}` });
    return;
  }

  await adminSb.from('showcase_contributors').insert(
    d.contributors.map((c) => ({
      showcase_id: created.id,
      display_name: c.displayName.trim(),
      contribution_role: c.contributionRole.trim(),
      approved_public: true,
    })),
  );

  res.status(201).json({ id: created.id, slug: created.slug, status: created.status });
});

export default router;
