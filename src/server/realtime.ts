import type { Server as HttpServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { db } from './db.ts';
import crypto from 'node:crypto';

interface AuthedSocket extends WebSocket {
  userId?: string;
  accountState?: string;
  subscribedConversations?: Set<string>;
}

const userSockets = new Map<string, Set<AuthedSocket>>();

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function authenticateUpgrade(req: IncomingMessage): { userId: string; accountState: string } | null {
  const cookies = parseCookies(req.headers.cookie);
  const url = new URL(req.url || '/', 'http://localhost');
  const rawToken = cookies['devguild_session'] || url.searchParams.get('token') || '';
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.id as user_id, u.account_state
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > datetime('now')`,
    )
    .get(tokenHash) as { user_id: string; account_state: string } | undefined;

  if (!row) return null;
  return { userId: row.user_id, accountState: row.account_state };
}

export function setupWebSocketServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws: AuthedSocket, req) => {
    const auth = authenticateUpgrade(req);
    if (!auth) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    ws.userId = auth.userId;
    ws.accountState = auth.accountState;
    ws.subscribedConversations = new Set();

    let set = userSockets.get(auth.userId);
    if (!set) {
      set = new Set();
      userSockets.set(auth.userId, set);
    }
    set.add(ws);

    ws.send(JSON.stringify({ event: 'connected', userId: auth.userId }));

    ws.on('message', (raw) => {
      try {
        const payload = JSON.parse(raw.toString()) as { type?: string; conversationId?: string };
        if (payload.type === 'subscribe_conversation' && payload.conversationId && ws.userId) {
          // Verify participant membership before subscribing
          const member = db
            .prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
            .get(payload.conversationId, ws.userId);
          if (member) {
            ws.subscribedConversations?.add(payload.conversationId);
          }
        } else if (payload.type === 'unsubscribe_conversation' && payload.conversationId) {
          ws.subscribedConversations?.delete(payload.conversationId);
        } else if (payload.type === 'ping') {
          ws.send(JSON.stringify({ event: 'pong' }));
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      if (ws.userId) {
        const sockets = userSockets.get(ws.userId);
        if (sockets) {
          sockets.delete(ws);
          if (sockets.size === 0) {
            userSockets.delete(ws.userId);
          }
        }
      }
    });
  });
}

export function broadcastToUser(userId: string, event: string, data: unknown): void {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  const msg = JSON.stringify({ event, data });
  for (const sock of sockets) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(msg);
    }
  }
}

export function broadcastToConversation(conversationId: string, event: string, data: unknown): void {
  const members = db
    .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ?')
    .all(conversationId) as Array<{ user_id: string }>;

  const msg = JSON.stringify({ event, conversationId, data });
  for (const m of members) {
    const sockets = userSockets.get(m.user_id);
    if (!sockets) continue;
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(msg);
      }
    }
  }
}
