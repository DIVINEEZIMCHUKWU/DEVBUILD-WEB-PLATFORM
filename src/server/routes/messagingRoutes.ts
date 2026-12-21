import { Router } from 'express';
import { z } from 'zod';
import { createNotification, db, uid } from '../db.ts';
import { requireActiveMember, type AuthedRequest } from '../auth.ts';
import { broadcastToConversation, broadcastToUser } from '../realtime.ts';

const router = Router();

function isConversationParticipant(conversationId: string, userId: string): { is_admin: number } | undefined {
  return db
    .prepare('SELECT is_admin FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(conversationId, userId) as { is_admin: number } | undefined;
}

// List conversations for active user (supports type filter: direct | group | project)
router.get('/conversations', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const typeFilter = String(req.query.type || '').trim();
  const includeArchived = req.query.archived === 'true';

  let sql = `
    SELECT c.id, c.type, c.name, c.project_id, c.created_at,
           cm.is_admin, cm.is_archived, cm.last_read_at,
           p.slug as project_slug, p.title as project_title,
           EXISTS(SELECT 1 FROM conversation_mutes m WHERE m.conversation_id = c.id AND m.user_id = ?) as is_muted,
           (SELECT msg.body FROM messages msg WHERE msg.conversation_id = c.id AND msg.is_deleted = 0 ORDER BY msg.created_at DESC LIMIT 1) as last_message,
           (SELECT msg.created_at FROM messages msg WHERE msg.conversation_id = c.id AND msg.is_deleted = 0 ORDER BY msg.created_at DESC LIMIT 1) as last_message_at,
           (SELECT COUNT(*) FROM messages msg
            WHERE msg.conversation_id = c.id AND msg.is_deleted = 0
              AND msg.sender_id != ?
              AND msg.created_at > cm.last_read_at) as unread_count
    FROM conversations c
    JOIN conversation_members cm ON cm.conversation_id = c.id
    LEFT JOIN projects p ON p.id = c.project_id
    WHERE cm.user_id = ?
  `;
  const params: Array<string | number> = [userId, userId, userId];

  if (!includeArchived) {
    sql += ' AND cm.is_archived = 0';
  }
  if (['direct', 'group', 'project'].includes(typeFilter)) {
    sql += ' AND c.type = ?';
    params.push(typeFilter);
  }

  sql += ' ORDER BY COALESCE(last_message_at, c.created_at) DESC';

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

  const membersStmt = db.prepare(`
    SELECT pr.user_id, pr.username, pr.display_name, pr.avatar_url, cm.is_admin
    FROM conversation_members cm
    JOIN profiles pr ON pr.user_id = cm.user_id
    WHERE cm.conversation_id = ?
  `);

  const conversations = rows.map((r) => {
    const members = membersStmt.all(String(r.id)) as Array<{
      user_id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
      is_admin: number;
    }>;
    const peer = r.type === 'direct' ? members.find((m) => m.user_id !== userId) : null;
    return {
      ...r,
      displayTitle:
        r.type === 'direct'
          ? peer?.display_name || 'Direct Message'
          : r.type === 'project'
            ? String(r.project_title || r.name)
            : String(r.name),
      peer,
      members,
    };
  });

  res.json({ conversations });
});

// Start or fetch Direct Conversation (prevents duplicates via direct_pair_key)
router.post('/conversations/direct', requireActiveMember, (req: AuthedRequest, res) => {
  const flag = db.prepare(`SELECT enabled FROM feature_flags WHERE key = 'direct_messaging'`).get() as
    | { enabled: number }
    | undefined;
  if (flag && flag.enabled === 0) {
    res.status(403).json({ error: 'Direct messaging is currently disabled.' });
    return;
  }

  const userId = req.authUser!.id;
  const recipientId = String(req.body?.recipientId || '');
  if (!recipientId || recipientId === userId) {
    res.status(400).json({ error: 'Valid recipient is required.' });
    return;
  }

  const target = db
    .prepare(
      `SELECT u.id, u.account_state, us.allow_direct_messages
       FROM users u
       LEFT JOIN user_settings us ON us.user_id = u.id
       WHERE u.id = ? AND u.account_state = 'active'`,
    )
    .get(recipientId) as { id: string; allow_direct_messages: string | null } | undefined;

  if (!target) {
    res.status(404).json({ error: 'Recipient not found.' });
    return;
  }

  const blocked = db
    .prepare('SELECT 1 FROM blocked_users WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)')
    .get(userId, recipientId, recipientId, userId);
  if (blocked) {
    res.status(403).json({ error: 'Messaging is unavailable with this user.' });
    return;
  }

  const pairKey = [userId, recipientId].sort().join(':');
  const existing = db.prepare('SELECT id FROM conversations WHERE direct_pair_key = ?').get(pairKey) as
    | { id: string }
    | undefined;

  if (existing) {
    // Unarchive for initiator if previously archived
    db.prepare('UPDATE conversation_members SET is_archived = 0 WHERE conversation_id = ? AND user_id = ?').run(
      existing.id,
      userId,
    );
    res.json({ id: existing.id });
    return;
  }

  // Respect recipient messaging privacy setting
  if (target.allow_direct_messages === 'connections_only') {
    const conn = db
      .prepare(`SELECT 1 FROM connections WHERE pair_key = ? AND status = 'accepted'`)
      .get(pairKey);
    if (!conn) {
      res.status(403).json({ error: 'This developer only accepts direct messages from accepted connections.' });
      return;
    }
  }

  const convId = uid();
  db.prepare(`
    INSERT INTO conversations (id, type, name, direct_pair_key, created_by)
    VALUES (?, 'direct', '', ?, ?)
  `).run(convId, pairKey, userId);

  db.prepare('INSERT INTO conversation_members (conversation_id, user_id, is_admin) VALUES (?, ?, 1)').run(convId, userId);
  db.prepare('INSERT INTO conversation_members (conversation_id, user_id, is_admin) VALUES (?, ?, 1)').run(convId, recipientId);

  res.status(201).json({ id: convId });
});

// Create Group Conversation (distinct from direct messaging and project chat)
const groupSchema = z.object({
  name: z.string().min(2).max(100),
  memberIds: z.array(z.string()).min(1).max(50),
});

router.post('/conversations/group', requireActiveMember, (req: AuthedRequest, res) => {
  const flag = db.prepare(`SELECT enabled FROM feature_flags WHERE key = 'group_conversations'`).get() as
    | { enabled: number }
    | undefined;
  if (flag && flag.enabled === 0) {
    res.status(403).json({ error: 'Group conversations are currently disabled.' });
    return;
  }

  const parsed = groupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a group name and at least one active member.' });
    return;
  }

  const userId = req.authUser!.id;
  const convId = uid();
  db.prepare(`
    INSERT INTO conversations (id, type, name, created_by)
    VALUES (?, 'group', ?, ?)
  `).run(convId, parsed.data.name.trim(), userId);

  // Creator becomes group administrator
  db.prepare('INSERT INTO conversation_members (conversation_id, user_id, is_admin) VALUES (?, ?, 1)').run(convId, userId);

  const insertMem = db.prepare('INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, is_admin) VALUES (?, ?, 0)');
  for (const mId of parsed.data.memberIds) {
    if (mId === userId) continue;
    const active = db.prepare(`SELECT 1 FROM users WHERE id = ? AND account_state = 'active'`).get(mId);
    if (active) {
      insertMem.run(convId, mId);
    }
  }

  res.status(201).json({ id: convId });
});

// Group member management (add, remove, promote admin, leave)
router.post('/conversations/:id/members', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as
    | { id: string; type: string }
    | undefined;
  if (!conv || conv.type !== 'group') {
    res.status(400).json({ error: 'Group conversation not found.' });
    return;
  }
  const membership = isConversationParticipant(conv.id, userId);
  if (!membership?.is_admin) {
    res.status(403).json({ error: 'Only group administrators can add members.' });
    return;
  }
  const targetId = String(req.body?.userId || '');
  const active = db.prepare(`SELECT 1 FROM users WHERE id = ? AND account_state = 'active'`).get(targetId);
  if (!active) {
    res.status(404).json({ error: 'Active member not found.' });
    return;
  }
  db.prepare('INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, is_admin) VALUES (?, ?, 0)').run(
    conv.id,
    targetId,
  );
  res.json({ ok: true });
});

router.patch('/conversations/:id/members/:memberId', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as
    | { id: string; type: string }
    | undefined;
  if (!conv || conv.type !== 'group') {
    res.status(400).json({ error: 'Group conversation not found.' });
    return;
  }
  const membership = isConversationParticipant(conv.id, userId);
  if (!membership?.is_admin) {
    res.status(403).json({ error: 'Only group administrators can change member permissions.' });
    return;
  }
  db.prepare('UPDATE conversation_members SET is_admin = ? WHERE conversation_id = ? AND user_id = ?').run(
    req.body.isAdmin ? 1 : 0,
    conv.id,
    req.params.memberId,
  );
  res.json({ ok: true });
});

router.delete('/conversations/:id/members/:memberId', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as
    | { id: string; type: string }
    | undefined;
  if (!conv || conv.type !== 'group') {
    res.status(400).json({ error: 'Group conversation not found.' });
    return;
  }
  const membership = isConversationParticipant(conv.id, userId);
  const targetId = req.params.memberId;
  if (targetId !== userId && !membership?.is_admin) {
    res.status(403).json({ error: 'Only group administrators can remove other members.' });
    return;
  }
  db.prepare('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?').run(conv.id, targetId);
  res.json({ ok: true });
});

// Get Conversation Messages (paginated, strictly participants only!)
router.get('/conversations/:id/messages', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const convId = req.params.id;
  const membership = isConversationParticipant(convId, userId);
  if (!membership) {
    res.status(403).json({ error: 'You are not a participant of this conversation.' });
    return;
  }

  const limit = Math.min(50, Math.max(10, Number(req.query.limit || 30)));
  const before = String(req.query.before || '').trim();

  let sql = `
    SELECT m.*, pr.username as sender_username, pr.display_name as sender_name, pr.avatar_url as sender_avatar,
           rm.body as reply_to_body, rpr.display_name as reply_to_sender
    FROM messages m
    JOIN profiles pr ON pr.user_id = m.sender_id
    LEFT JOIN messages rm ON rm.id = m.reply_to_id
    LEFT JOIN profiles rpr ON rpr.user_id = rm.sender_id
    WHERE m.conversation_id = ? AND m.is_deleted = 0
  `;
  const params: Array<string | number> = [convId];
  if (before) {
    sql += ' AND m.created_at < ?';
    params.push(before);
  }
  sql += ' ORDER BY m.created_at DESC LIMIT ?';
  params.push(limit);

  const messages = db.prepare(sql).all(...params).reverse();
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
  const members = db
    .prepare(
      `SELECT pr.user_id, pr.username, pr.display_name, pr.avatar_url, cm.is_admin
       FROM conversation_members cm
       JOIN profiles pr ON pr.user_id = cm.user_id
       WHERE cm.conversation_id = ?`,
    )
    .all(convId);

  res.json({ conversation: conv, members, messages, myMembership: membership });
});

// Send Message (broadcasts via WebSocket & notifies offline/other participants)
const messageSchema = z.object({
  body: z.string().min(1).max(4000),
  messageType: z.enum(['text', 'announcement']).default('text'),
  replyToId: z.string().nullable().optional(),
});

router.post('/conversations/:id/messages', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const convId = req.params.id;
  const membership = isConversationParticipant(convId, userId);
  if (!membership) {
    res.status(403).json({ error: 'Only conversation participants can send messages.' });
    return;
  }

  const parsed = messageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const conv = db.prepare('SELECT id, type, name, project_id FROM conversations WHERE id = ?').get(convId) as {
    id: string;
    type: string;
    name: string;
    project_id: string | null;
  };

  // Check blocks for direct messages
  if (conv.type === 'direct') {
    const peer = db
      .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ?')
      .get(convId, userId) as { user_id: string } | undefined;
    if (peer) {
      const blocked = db
        .prepare('SELECT 1 FROM blocked_users WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)')
        .get(userId, peer.user_id, peer.user_id, userId);
      if (blocked) {
        res.status(403).json({ error: 'Cannot send messages to this user.' });
        return;
      }
    }
  }

  const msgId = uid();
  const createdAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO messages (id, conversation_id, sender_id, body, message_type, reply_to_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(msgId, convId, userId, parsed.data.body.trim(), parsed.data.messageType, parsed.data.replyToId || null, createdAt);

  db.prepare(`UPDATE conversations SET updated_at = ? WHERE id = ?`).run(createdAt, convId);
  db.prepare(`UPDATE conversation_members SET last_read_at = ? WHERE conversation_id = ? AND user_id = ?`).run(
    createdAt,
    convId,
    userId,
  );

  const fullMsg = db
    .prepare(
      `SELECT m.*, pr.username as sender_username, pr.display_name as sender_name, pr.avatar_url as sender_avatar,
              rm.body as reply_to_body, rpr.display_name as reply_to_sender
       FROM messages m
       JOIN profiles pr ON pr.user_id = m.sender_id
       LEFT JOIN messages rm ON rm.id = m.reply_to_id
       LEFT JOIN profiles rpr ON rpr.user_id = rm.sender_id
       WHERE m.id = ?`,
    )
    .get(msgId);

  broadcastToConversation(convId, 'message:new', fullMsg);

  // Notify other non-muted participants
  const others = db
    .prepare(
      `SELECT cm.user_id
       FROM conversation_members cm
       WHERE cm.conversation_id = ? AND cm.user_id != ?
         AND NOT EXISTS (SELECT 1 FROM conversation_mutes m WHERE m.conversation_id = cm.conversation_id AND m.user_id = cm.user_id)`,
    )
    .all(convId, userId) as Array<{ user_id: string }>;

  const notifType =
    conv.type === 'direct' ? 'direct_message' : conv.type === 'project' ? 'project_message' : 'group_message';
  const senderLabel = req.authUser!.profile?.displayName || 'New message';

  for (const o of others) {
    const notifId = createNotification({
      userId: o.user_id,
      type: notifType,
      title: conv.type === 'direct' ? `Message from ${senderLabel}` : `${senderLabel} in ${conv.name}`,
      body: parsed.data.body.trim().slice(0, 120),
      linkUrl: `/app/messages/${convId}`,
      dedupeKey: `msg:${msgId}:${o.user_id}`,
    });
    if (notifId) broadcastToUser(o.user_id, 'notification:new', { id: notifId });
  }

  res.status(201).json({ message: fullMsg });
});

// Mark conversation as read / archive / mute
router.post('/conversations/:id/read', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  db.prepare(`UPDATE conversation_members SET last_read_at = datetime('now') WHERE conversation_id = ? AND user_id = ?`).run(
    req.params.id,
    userId,
  );
  res.json({ ok: true });
});

router.post('/conversations/:id/archive', requireActiveMember, (req: AuthedRequest, res) => {
  db.prepare('UPDATE conversation_members SET is_archived = ? WHERE conversation_id = ? AND user_id = ?').run(
    req.body?.archived ? 1 : 0,
    req.params.id,
    req.authUser!.id,
  );
  res.json({ ok: true });
});

// Report inappropriate message
router.post('/messages/:id/report', requireActiveMember, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const msg = db.prepare('SELECT id, conversation_id FROM messages WHERE id = ?').get(req.params.id) as
    | { id: string; conversation_id: string }
    | undefined;
  if (!msg || !isConversationParticipant(msg.conversation_id, userId)) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  const reason = String(req.body?.reason || '').trim();
  if (!reason) {
    res.status(400).json({ error: 'Please specify a reason for reporting.' });
    return;
  }
  const id = uid();
  db.prepare(`
    INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details)
    VALUES (?, ?, 'message', ?, ?, ?)
  `).run(id, userId, msg.id, reason, String(req.body?.details || ''));

  res.status(201).json({ id });
});

export default router;
