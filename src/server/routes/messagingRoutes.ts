import { Router } from 'express';
import { z } from 'zod';
import { requireSupabaseAdmin } from '../helpers.ts';
import { requireActiveMember, type AuthedRequest } from '../auth.ts';
import { broadcastToConversation, broadcastToUser } from '../realtime.ts';
import { createSupabaseNotification, createSupabaseServerAdminClient } from '../supabase.ts';

const router = Router();

async function isSupabaseParticipant(
  conversationId: string,
  userId: string,
): Promise<{ is_admin: number } | null> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) return null;
  const { data } = await adminSb
    .from('conversation_members')
    .select('is_admin')
    .eq('conversation_id', conversationId)
    .eq('user_id', userId)
    .maybeSingle();
  return data ? { is_admin: data.is_admin ? 1 : 0 } : null;
}

// List conversations for active user (supports type filter: direct | group | project)
router.get('/conversations', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const typeFilter = String(req.query.type || '').trim();
  const includeArchived = req.query.archived === 'true';

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  try {
    let memQuery = adminSb
      .from('conversation_members')
      .select('conversation_id, is_admin, is_archived, last_read_at')
      .eq('user_id', userId);
    if (!includeArchived) memQuery = memQuery.eq('is_archived', false);
    const { data: myMems, error: memErr } = await memQuery;

    if (memErr) {
      res.status(500).json({ error: 'Unable to load conversations.' });
      return;
    }

    const convIds = (myMems || []).map((m) => String(m.conversation_id));
    if (convIds.length === 0) {
      res.json({ conversations: [] });
      return;
    }
    let convQuery = adminSb.from('conversations').select('*').in('id', convIds);
    if (['direct', 'group', 'project'].includes(typeFilter)) {
      convQuery = convQuery.eq('type', typeFilter);
    }
    const [convsRes, allMemsRes, mutesRes, msgsRes, projsRes, profilesRes] = await Promise.all([
      convQuery,
      adminSb
        .from('conversation_members')
        .select('conversation_id, user_id, is_admin')
        .in('conversation_id', convIds),
      adminSb.from('conversation_mutes').select('conversation_id').eq('user_id', userId),
      adminSb
        .from('messages')
        .select('conversation_id, sender_id, body, created_at')
        .in('conversation_id', convIds)
        .eq('is_deleted', false)
        .order('created_at', { ascending: false }),
      adminSb.from('projects').select('id, slug, title'),
      adminSb.from('profiles').select('user_id, username, display_name, full_name, avatar_url'),
    ]);

    const myMemMap = new Map((myMems || []).map((m) => [String(m.conversation_id), m]));
    const muteSet = new Set((mutesRes.data || []).map((m) => String(m.conversation_id)));
    const projMap = new Map((projsRes.data || []).map((p) => [String(p.id), p]));
    const profMap = new Map((profilesRes.data || []).map((p) => [String(p.user_id), p]));

    const membersByConv = new Map<
      string,
      Array<{ user_id: string; username: string; display_name: string; avatar_url: string | null; is_admin: number }>
    >();
    for (const m of allMemsRes.data || []) {
      const p = profMap.get(String(m.user_id));
      const k = String(m.conversation_id);
      const list = membersByConv.get(k) || [];
      list.push({
        user_id: String(m.user_id),
        username: String(p?.username || 'member'),
        display_name: String(p?.display_name || p?.full_name || 'Member'),
        avatar_url: (p?.avatar_url as string | null) || null,
        is_admin: m.is_admin ? 1 : 0,
      });
      membersByConv.set(k, list);
    }

    const lastMsgByConv = new Map<string, { body: string; created_at: string }>();
    const unreadByConv = new Map<string, number>();
    for (const msg of msgsRes.data || []) {
      const k = String(msg.conversation_id);
      if (!lastMsgByConv.has(k)) {
        lastMsgByConv.set(k, { body: String(msg.body), created_at: String(msg.created_at) });
      }
      const myMem = myMemMap.get(k);
      if (myMem && msg.sender_id !== userId && String(msg.created_at) > String(myMem.last_read_at || '')) {
        unreadByConv.set(k, (unreadByConv.get(k) || 0) + 1);
      }
    }

    const conversations = (convsRes.data || [])
      .map((c) => {
        const id = String(c.id);
        const myMem = myMemMap.get(id);
        const proj = c.project_id ? projMap.get(String(c.project_id)) : null;
        const members = membersByConv.get(id) || [];
        const peer = c.type === 'direct' ? members.find((m) => m.user_id !== userId) : null;
        const last = lastMsgByConv.get(id);
        return {
          id,
          type: c.type,
          name: c.name,
          project_id: c.project_id,
          created_at: c.created_at,
          is_admin: myMem?.is_admin ? 1 : 0,
          is_archived: myMem?.is_archived ? 1 : 0,
          last_read_at: myMem?.last_read_at || c.created_at,
          project_slug: proj?.slug || null,
          project_title: proj?.title || null,
          is_muted: muteSet.has(id) ? 1 : 0,
          last_message: last?.body || null,
          last_message_at: last?.created_at || null,
          unread_count: unreadByConv.get(id) || 0,
          displayTitle:
            c.type === 'direct'
              ? peer?.display_name || 'Direct Message'
              : c.type === 'project'
                ? String(proj?.title || c.name)
                : String(c.name),
          peer,
          members,
        };
      })
      .sort((a, b) =>
        String(b.last_message_at || b.created_at).localeCompare(String(a.last_message_at || a.created_at)),
      );

    res.json({ conversations });
  } catch (err) {
    console.error('[DEVBUILD Messaging] List error:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Unable to load conversations.' });
  }
});

// Start or fetch Direct Conversation
router.post('/conversations/direct', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const recipientId = String(req.body?.recipientId || '');
  if (!recipientId || recipientId === userId) {
    res.status(400).json({ error: 'Valid recipient is required.' });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: flag } = await adminSb
    .from('feature_flags')
    .select('enabled')
    .eq('key', 'direct_messaging')
    .maybeSingle();
  if (flag && flag.enabled === false) {
    res.status(403).json({ error: 'Direct messaging is currently disabled.' });
    return;
  }

  const [{ data: target }, { data: settings }, { data: blocked }] = await Promise.all([
    adminSb.from('profiles').select('user_id, account_state').eq('user_id', recipientId).maybeSingle(),
    adminSb.from('user_settings').select('allow_direct_messages').eq('user_id', recipientId).maybeSingle(),
    adminSb
      .from('blocked_users')
      .select('blocker_id')
      .or(`and(blocker_id.eq.${userId},blocked_id.eq.${recipientId}),and(blocker_id.eq.${recipientId},blocked_id.eq.${userId})`)
      .limit(1),
  ]);

  if (!target || target.account_state !== 'active') {
    res.status(404).json({ error: 'Recipient not found.' });
    return;
  }
  if (blocked && blocked.length > 0) {
    res.status(403).json({ error: 'Messaging is unavailable with this user.' });
    return;
  }

  const pairKey = [userId, recipientId].sort().join(':');
  const { data: existing } = await adminSb
    .from('conversations')
    .select('id')
    .eq('direct_pair_key', pairKey)
    .maybeSingle();

  if (existing?.id) {
    await adminSb
      .from('conversation_members')
      .update({ is_archived: false })
      .eq('conversation_id', existing.id)
      .eq('user_id', userId);
    res.json({ id: existing.id });
    return;
  }

  if (settings?.allow_direct_messages === 'connections_only') {
    const { data: conn } = await adminSb
      .from('connections')
      .select('id')
      .eq('pair_key', pairKey)
      .eq('status', 'accepted')
      .maybeSingle();
    if (!conn) {
      res.status(403).json({ error: 'This developer only accepts direct messages from accepted connections.' });
      return;
    }
  }

  const { data: created, error } = await adminSb
    .from('conversations')
    .insert({ type: 'direct', name: '', direct_pair_key: pairKey, created_by: userId })
    .select('id')
    .single();

  if (error || !created) {
    res.status(500).json({ error: error?.message || 'Unable to start conversation.' });
    return;
  }
  await adminSb.from('conversation_members').insert([
    { conversation_id: created.id, user_id: userId, is_admin: true },
    { conversation_id: created.id, user_id: recipientId, is_admin: true },
  ]);
  res.status(201).json({ id: created.id });
});

// Create Group Conversation
const groupSchema = z.object({
  name: z.string().min(2).max(100),
  memberIds: z.array(z.string()).min(1).max(50),
});

router.post('/conversations/group', requireActiveMember, async (req: AuthedRequest, res) => {
  const parsed = groupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a group name and at least one active member.' });
    return;
  }
  const userId = req.authUser!.id;
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: flag } = await adminSb
    .from('feature_flags')
    .select('enabled')
    .eq('key', 'group_conversations')
    .maybeSingle();
  if (flag && flag.enabled === false) {
    res.status(403).json({ error: 'Group conversations are currently disabled.' });
    return;
  }
  const { data: created, error } = await adminSb
    .from('conversations')
    .insert({ type: 'group', name: parsed.data.name.trim(), created_by: userId })
    .select('id')
    .single();
  if (error || !created) {
    res.status(500).json({ error: error?.message || 'Unable to create group.' });
    return;
  }
  const others = Array.from(new Set(parsed.data.memberIds.filter((id) => id !== userId)));
  const { data: activeProfiles } = others.length
    ? await adminSb.from('profiles').select('user_id').in('user_id', others).eq('account_state', 'active')
    : { data: [] };

  const rows = [
    { conversation_id: created.id, user_id: userId, is_admin: true },
    ...(activeProfiles || []).map((p) => ({
      conversation_id: created.id,
      user_id: String(p.user_id),
      is_admin: false,
    })),
  ];
  await adminSb.from('conversation_members').insert(rows);
  res.status(201).json({ id: created.id });
});

// Group member management
router.post('/conversations/:id/members', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const targetId = String(req.body?.userId || '');
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: conv } = await adminSb.from('conversations').select('id, type').eq('id', req.params.id).maybeSingle();
  if (!conv || conv.type !== 'group') {
    res.status(400).json({ error: 'Group conversation not found.' });
    return;
  }
  const membership = await isSupabaseParticipant(String(conv.id), userId);
  if (!membership?.is_admin) {
    res.status(403).json({ error: 'Only group administrators can add members.' });
    return;
  }
  const { data: active } = await adminSb
    .from('profiles')
    .select('user_id')
    .eq('user_id', targetId)
    .eq('account_state', 'active')
    .maybeSingle();
  if (!active) {
    res.status(404).json({ error: 'Active member not found.' });
    return;
  }
  await adminSb.from('conversation_members').upsert(
    { conversation_id: conv.id, user_id: targetId, is_admin: false },
    { onConflict: 'conversation_id,user_id', ignoreDuplicates: true },
  );
  res.json({ ok: true });
});

router.patch('/conversations/:id/members/:memberId', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: conv } = await adminSb.from('conversations').select('id, type').eq('id', req.params.id).maybeSingle();
  if (!conv || conv.type !== 'group') {
    res.status(400).json({ error: 'Group conversation not found.' });
    return;
  }
  const membership = await isSupabaseParticipant(String(conv.id), userId);
  if (!membership?.is_admin) {
    res.status(403).json({ error: 'Only group administrators can change member permissions.' });
    return;
  }
  await adminSb
    .from('conversation_members')
    .update({ is_admin: Boolean(req.body.isAdmin) })
    .eq('conversation_id', conv.id)
    .eq('user_id', req.params.memberId);
  res.json({ ok: true });
});

router.delete('/conversations/:id/members/:memberId', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const targetId = req.params.memberId;
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: conv } = await adminSb.from('conversations').select('id, type').eq('id', req.params.id).maybeSingle();
  if (!conv || conv.type !== 'group') {
    res.status(400).json({ error: 'Group conversation not found.' });
    return;
  }
  const membership = await isSupabaseParticipant(String(conv.id), userId);
  if (targetId !== userId && !membership?.is_admin) {
    res.status(403).json({ error: 'Only group administrators can remove other members.' });
    return;
  }
  await adminSb
    .from('conversation_members')
    .delete()
    .eq('conversation_id', conv.id)
    .eq('user_id', targetId);
  res.json({ ok: true });
});

// Get Conversation Messages
router.get('/conversations/:id/messages', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const convId = req.params.id;
  const limit = Math.min(50, Math.max(10, Number(req.query.limit || 30)));
  const before = String(req.query.before || '').trim();

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const membership = await isSupabaseParticipant(convId, userId);
  if (!membership) {
    res.status(403).json({ error: 'You are not a participant of this conversation.' });
    return;
  }
  let msgQuery = adminSb
    .from('messages')
    .select('*')
    .eq('conversation_id', convId)
    .eq('is_deleted', false)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (before) msgQuery = msgQuery.lt('created_at', before);

  const [msgsRes, convRes, memsRes, profilesRes] = await Promise.all([
    msgQuery,
    adminSb.from('conversations').select('*').eq('id', convId).maybeSingle(),
    adminSb.from('conversation_members').select('user_id, is_admin').eq('conversation_id', convId),
    adminSb.from('profiles').select('user_id, username, display_name, full_name, avatar_url'),
  ]);

  const profMap = new Map((profilesRes.data || []).map((p) => [String(p.user_id), p]));
  const rawMsgs = [...(msgsRes.data || [])].reverse();
  const replyIds = rawMsgs.map((m) => m.reply_to_id).filter(Boolean).map(String);
  const replyMap = new Map<string, { body: string; sender_name: string }>();
  if (replyIds.length > 0) {
    const { data: replies } = await adminSb
      .from('messages')
      .select('id, body, sender_id')
      .in('id', replyIds);
    for (const rm of replies || []) {
      const rp = profMap.get(String(rm.sender_id));
      replyMap.set(String(rm.id), {
        body: String(rm.body),
        sender_name: String(rp?.display_name || rp?.full_name || 'Member'),
      });
    }
  }

  const messages = rawMsgs.map((m) => {
    const p = profMap.get(String(m.sender_id));
    const rep = m.reply_to_id ? replyMap.get(String(m.reply_to_id)) : undefined;
    return {
      ...m,
      sender_username: p?.username || 'member',
      sender_name: p?.display_name || p?.full_name || 'Member',
      sender_avatar: p?.avatar_url || null,
      reply_to_body: rep?.body || null,
      reply_to_sender: rep?.sender_name || null,
    };
  });

  const members = (memsRes.data || []).map((m) => {
    const p = profMap.get(String(m.user_id));
    return {
      user_id: m.user_id,
      username: p?.username || 'member',
      display_name: p?.display_name || p?.full_name || 'Member',
      avatar_url: p?.avatar_url || null,
      is_admin: m.is_admin ? 1 : 0,
    };
  });

  res.json({ conversation: convRes.data, members, messages, myMembership: membership });
});

// Send Message
const messageSchema = z.object({
  body: z.string().min(1).max(4000),
  messageType: z.enum(['text', 'announcement']).default('text'),
  replyToId: z.string().nullable().optional(),
});

router.post('/conversations/:id/messages', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const convId = req.params.id;
  const parsed = messageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const membership = await isSupabaseParticipant(convId, userId);
  if (!membership) {
    res.status(403).json({ error: 'Only conversation participants can send messages.' });
    return;
  }
  const { data: conv } = await adminSb
    .from('conversations')
    .select('id, type, name, project_id')
    .eq('id', convId)
    .maybeSingle();
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  if (conv.type === 'direct') {
    const { data: peer } = await adminSb
      .from('conversation_members')
      .select('user_id')
      .eq('conversation_id', convId)
      .neq('user_id', userId)
      .maybeSingle();
    if (peer?.user_id) {
      const { data: blocked } = await adminSb
        .from('blocked_users')
        .select('blocker_id')
        .or(`and(blocker_id.eq.${userId},blocked_id.eq.${peer.user_id}),and(blocker_id.eq.${peer.user_id},blocked_id.eq.${userId})`)
        .limit(1);
      if (blocked && blocked.length > 0) {
        res.status(403).json({ error: 'Cannot send messages to this user.' });
        return;
      }
    }
  }

  const createdAt = new Date().toISOString();
  const { data: msg, error } = await adminSb
    .from('messages')
    .insert({
      conversation_id: convId,
      sender_id: userId,
      body: parsed.data.body.trim(),
      message_type: parsed.data.messageType,
      reply_to_id: parsed.data.replyToId || null,
      created_at: createdAt,
    })
    .select('*')
    .single();

  if (error || !msg) {
    res.status(500).json({ error: error?.message || 'Unable to send message.' });
    return;
  }

  await Promise.all([
    adminSb.from('conversations').update({ updated_at: createdAt }).eq('id', convId),
    adminSb
      .from('conversation_members')
      .update({ last_read_at: createdAt })
      .eq('conversation_id', convId)
      .eq('user_id', userId),
  ]);

  const fullMsg = {
    ...msg,
    sender_username: req.authUser!.profile?.username || 'member',
    sender_name: req.authUser!.profile?.displayName || 'Member',
    sender_avatar: req.authUser!.profile?.avatarUrl || null,
    reply_to_body: null,
    reply_to_sender: null,
  };

  broadcastToConversation(convId, 'message:new', fullMsg);

  const [membersRes, mutesRes] = await Promise.all([
    adminSb.from('conversation_members').select('user_id').eq('conversation_id', convId).neq('user_id', userId),
    adminSb.from('conversation_mutes').select('user_id').eq('conversation_id', convId),
  ]);
  const mutedSet = new Set((mutesRes.data || []).map((m) => String(m.user_id)));
  const notifType =
    conv.type === 'direct' ? 'direct_message' : conv.type === 'project' ? 'project_message' : 'group_message';
  const senderLabel = req.authUser!.profile?.displayName || 'New message';

  for (const o of membersRes.data || []) {
    const uidTarget = String(o.user_id);
    if (mutedSet.has(uidTarget)) continue;
    const notifId = await createSupabaseNotification({
      userId: uidTarget,
      type: notifType,
      title: conv.type === 'direct' ? `Message from ${senderLabel}` : `${senderLabel} in ${conv.name}`,
      body: parsed.data.body.trim().slice(0, 120),
      linkUrl: `/app/messages/${convId}`,
    });
    if (notifId) broadcastToUser(uidTarget, 'notification:new', { id: notifId });
  }

  res.status(201).json({ message: fullMsg });
});

// Mark conversation read / archive
router.post('/conversations/:id/read', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  await adminSb
    .from('conversation_members')
    .update({ last_read_at: new Date().toISOString() })
    .eq('conversation_id', req.params.id)
    .eq('user_id', req.authUser!.id);
  res.json({ ok: true });
});

router.post('/conversations/:id/archive', requireActiveMember, async (req: AuthedRequest, res) => {
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  await adminSb
    .from('conversation_members')
    .update({ is_archived: Boolean(req.body?.archived) })
    .eq('conversation_id', req.params.id)
    .eq('user_id', req.authUser!.id);
  res.json({ ok: true });
});

// Report inappropriate message
router.post('/messages/:id/report', requireActiveMember, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const reason = String(req.body?.reason || '').trim();
  if (!reason) {
    res.status(400).json({ error: 'Please specify a reason for reporting.' });
    return;
  }
  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;
  const { data: msg } = await adminSb
    .from('messages')
    .select('id, conversation_id')
    .eq('id', req.params.id)
    .maybeSingle();
  if (!msg || !(await isSupabaseParticipant(String(msg.conversation_id), userId))) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  const { data: rep, error } = await adminSb
    .from('reports')
    .insert({
      reporter_id: userId,
      target_type: 'message',
      target_id: String(msg.id),
      reason,
      details: String(req.body?.details || ''),
    })
    .select('id')
    .single();
  if (error || !rep) {
    res.status(500).json({ error: error?.message || 'Unable to submit report.' });
    return;
  }
  res.status(201).json({ id: rep.id });
});

export default router;
