import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { createSupabaseServerAdminClient } from './supabase.ts';

interface AuthedSocket extends WebSocket {
  userId?: string;
  accountState?: string;
  subscribedConversations?: Set<string>;
  authenticated?: boolean;
}

const userSockets = new Map<string, Set<AuthedSocket>>();

async function authenticateSupabaseJwt(token: string): Promise<{ userId: string; accountState: string } | null> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb || !token) return null;
  try {
    const { data, error } = await adminSb.auth.getUser(token);
    if (error || !data?.user) return null;
    const { data: profile } = await adminSb
      .from('profiles')
      .select('account_state')
      .eq('user_id', data.user.id)
      .maybeSingle();
    return {
      userId: data.user.id,
      accountState: String(profile?.account_state || 'onboarding_incomplete'),
    };
  } catch {
    return null;
  }
}

function registerSocket(ws: AuthedSocket, auth: { userId: string; accountState: string }): void {
  if (ws.authenticated && ws.userId) {
    const prev = userSockets.get(ws.userId);
    prev?.delete(ws);
    if (prev && prev.size === 0) userSockets.delete(ws.userId);
  }
  ws.userId = auth.userId;
  ws.accountState = auth.accountState;
  ws.authenticated = true;
  ws.subscribedConversations = ws.subscribedConversations || new Set();

  let set = userSockets.get(auth.userId);
  if (!set) {
    set = new Set();
    userSockets.set(auth.userId, set);
  }
  set.add(ws);

  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ event: 'connected', userId: auth.userId }));
  }
}

async function isConversationMember(conversationId: string, userId: string): Promise<boolean> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) return false;
  try {
    const { data, error } = await adminSb
      .from('conversation_members')
      .select('user_id')
      .eq('conversation_id', conversationId)
      .eq('user_id', userId)
      .maybeSingle();
    return !error && Boolean(data);
  } catch {
    return false;
  }
}

export function setupWebSocketServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws: AuthedSocket) => {
    // Require Supabase JWT first-frame authentication within 6 seconds (no tokens in URLs or local cookies)
    const authTimer = setTimeout(() => {
      if (!ws.authenticated) {
        ws.close(4001, 'Unauthorized');
      }
    }, 6000);

    ws.on('message', (raw) => {
      void (async () => {
        try {
          const payload = JSON.parse(raw.toString()) as {
            type?: string;
            token?: string;
            conversationId?: string;
          };

          if (payload.type === 'auth' && typeof payload.token === 'string') {
            const sbAuth = await authenticateSupabaseJwt(payload.token);
            if (!sbAuth) {
              if (!ws.authenticated) ws.close(4001, 'Unauthorized');
              return;
            }
            clearTimeout(authTimer);
            registerSocket(ws, sbAuth);
            return;
          }

          if (!ws.authenticated || !ws.userId) {
            return;
          }

          if (payload.type === 'subscribe_conversation' && payload.conversationId) {
            const allowed = await isConversationMember(payload.conversationId, ws.userId);
            if (allowed) {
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
      })();
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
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
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) return;

  const msg = JSON.stringify({ event, conversationId, data });
  void Promise.resolve(
    adminSb
      .from('conversation_members')
      .select('user_id')
      .eq('conversation_id', conversationId),
  )
    .then(({ data: members, error }) => {
      if (error || !members) return;
      const seen = new Set<string>();
      for (const m of members) {
        const userId = String(m.user_id);
        if (seen.has(userId)) continue;
        seen.add(userId);
        const sockets = userSockets.get(userId);
        if (!sockets) continue;
        for (const sock of sockets) {
          if (sock.readyState === WebSocket.OPEN) {
            sock.send(msg);
          }
        }
      }
    })
    .catch(() => {
      // ignore transient broadcast lookup error
    });
}
