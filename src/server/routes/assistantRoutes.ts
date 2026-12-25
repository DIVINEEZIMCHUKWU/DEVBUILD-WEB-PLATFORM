import { Router } from 'express';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import { requireSupabaseAdmin } from '../helpers.ts';
import type { AuthedRequest } from '../auth.ts';
import { createSupabaseServerAdminClient } from '../supabase.ts';

const router = Router();

const MAX_MESSAGE_LENGTH = 600;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;

export const NO_VERIFIED_INFO_REPLY =
  "I don't have verified information about that yet. I don't want to give you an incorrect answer. Please contact DEVBUILD support for clarification.";

const INSUFFICIENT_SENTINEL = '[[INSUFFICIENT_VERIFIED_INFO]]';

const STOP_WORDS = new Set([
  'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'a', 'an', 'and', 'or', 'but',
  'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'as', 'it', 'this', 'that',
  'these', 'those', 'how', 'what', 'why', 'when', 'where', 'who', 'can', 'do', 'does',
  'did', 'will', 'would', 'should', 'could', 'my', 'your', 'our', 'their', 'me', 'you',
  'about', 'please', 'tell', 'explain', 'help', 'want', 'need', 'have', 'has', 'had',
  'get', 'use', 'using', 'into', 'like', 'also', 'there', 'here', 'just', 'very',
]);

const requestBuckets = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (requestBuckets.get(ip) || []).filter((ts) => ts > windowStart);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    requestBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  requestBuckets.set(ip, recent);
  return false;
}

function stemToken(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('ing') && word.length > 5) return word.slice(0, -3);
  if (word.endsWith('ed') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('es') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) return word.slice(0, -1);
  return word;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function detectConversationalIntent(query: string): string | null {
  const clean = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return null;

  if (/^(hi|hello|hey|hiya|yo|hola|sup|greetings|good\s+(morning|afternoon|evening|day)|hello\s+there|hi\s+there|hey\s+there|how\s+are\s+you|how\s+are\s+you\s+doing|how\s+is\s+it\s+going)(\s+devbuild|\s+guide|\s+assistant|\s+team)?$/.test(clean)) {
    return (
      "Hello! I'm the DEVBUILD Guide. I can answer verified questions about DEVBUILD — including registration and onboarding, creating or joining projects, team roles, GitHub integration, Showcase submissions, messaging, and community guidelines.\n\n" +
      'What would you like help with?'
    );
  }

  if (/^(thanks|thank\s+you|thank\s+you\s+so\s+much|thanks\s+a\s+lot|appreciate\s+it|ok\s+thanks|okay\s+thanks|got\s+it\s+thanks)$/.test(clean)) {
    return "You're welcome! Let me know if you have any other questions about DEVBUILD.";
  }

  if (/^(bye|goodbye|see\s+you|see\s+ya|take\s+care)$/.test(clean)) {
    return 'Goodbye! Come back anytime you need help navigating DEVBUILD.';
  }

  if (/^(who\s+are\s+you|what\s+are\s+you|what\s+can\s+you\s+do|help|help\s+me|what\s+do\s+you\s+know|how\s+can\s+you\s+help)$/.test(clean)) {
    return (
      "I'm the DEVBUILD Guide, an informational assistant grounded in DEVBUILD's verified knowledge base (created by Comr. Divine Ezimchukwu).\n\n" +
      'I can help you with:\n' +
      '- Signing up, Google authentication, and onboarding\n' +
      '- Discovering projects, creating teams, and applying to collaborate\n' +
      '- Using project workspaces, tasks, milestones, and discussions\n' +
      '- Connecting your GitHub account, repositories, PRs, and team access\n' +
      '- Submitting completed projects to the public Showcase\n' +
      '- Checking your own account status, projects, tasks, and GitHub connection (when signed in)'
    );
  }

  return null;
}

interface KbArticle {
  id: string;
  slug: string;
  title: string;
  category: string;
  content: string;
  version: number;
}

async function retrieveVerifiedArticles(query: string, limit = 5): Promise<Array<KbArticle & { score: number }>> {
  let rows: KbArticle[] = [];
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) return [];
  try {
    const { data, error } = await adminSb
      .from('knowledge_articles')
      .select('id, slug, title, category, content, version')
      .eq('status', 'published');
    if (error) {
      console.error('[DEVBUILD Guide] Failed to load knowledge articles:', error.message);
      return [];
    }
    rows = (data || []) as KbArticle[];
  } catch (err) {
    console.error('[DEVBUILD Guide] Knowledge articles exception:', err instanceof Error ? err.message : err);
    return [];
  }

  const qLower = query.toLowerCase();
  const tokens = tokenize(query);
  if (tokens.length === 0) return [];

  const expanded = new Set<string>();
  for (const t of tokens) {
    expanded.add(t);
    expanded.add(stemToken(t));
  }

  const addAll = (items: string[]) => items.forEach((w) => expanded.add(w));

  // Domain phrase & synonym expansion mapped to verified KB concepts
  if (/\b(who\s+(built|created|made|owns|founded|started)|creator|founder|builder|owner|divine|ezimchukwu|comr)\b/.test(qLower)) {
    addAll(['builder', 'ezimchukwu', 'divine', 'official', 'description']);
  }
  if (/\b(price|pricing|cost|fee|fees|free|paid|pay|subscription|refund|payment|plan|pro|enterprise|charge|money)\b/.test(qLower)) {
    addAll(['limitations', 'registration']);
  }
  if (/\b(repo|repos|repository|repositories|git|github|pr|prs|pull\s*request|branch|branches|commit|commits|issue|issues|release|releases|webhook|code\s*review|oauth)\b/.test(qLower)) {
    addAll(['github', 'repository', 'connection']);
  }
  if (/\b(sign\s*up|signup|register|registration|join|create\s+account|new\s+account|get\s+started)\b/.test(qLower)) {
    addAll(['registration', 'onboarding', 'authentication']);
  }
  if (/\b(log\s*in|login|sign\s*in|signin|google|password|reset|forgot|session|verify|verification)\b/.test(qLower)) {
    addAll(['authentication', 'onboarding']);
  }
  if (/\b(school|schools|university|universities|institution|institutions|college|polytechnic|nigeria|nigerian|student|miva)\b/.test(qLower)) {
    addAll(['registration', 'membership', 'onboarding']);
  }
  if (/\b(showcase|gallery|exhibition|portfolio|completed\s+project|submit\s+project|featured)\b/.test(qLower)) {
    addAll(['showcase', 'approval']);
  }
  if (/\b(chat|dm|dms|message|messages|messaging|inbox|discussion|discussions|talk|communicate|notification|notifications)\b/.test(qLower)) {
    addAll(['messaging', 'discussion']);
  }
  if (/\b(rule|rules|guideline|guidelines|conduct|policy|policies|terms|abuse|report|ban|suspend|suspended|deactivate|delete)\b/.test(qLower)) {
    addAll(['guideline', 'privacy', 'security', 'membership', 'account']);
  }
  if (/\b(privacy|security|secure|safe|encrypt|encryption|data|token|tokens|rls|permission|permissions)\b/.test(qLower)) {
    addAll(['privacy', 'security', 'permission']);
  }
  if (/\b(profile|bio|skill|skills|avatar|photo|setting|settings|role|roles|developer|designer|manager)\b/.test(qLower)) {
    addAll(['profile', 'role', 'setting']);
  }
  if (/\b(project|projects|team|teams|collaborate|collaboration|apply|application|invite|invitation|workspace|task|tasks|milestone|milestones|discover|find)\b/.test(qLower)) {
    addAll(['project', 'team', 'workspace', 'task', 'milestone']);
  }
  if (/\b(devbuild|mission|purpose|philosophy|tagline|vision|about|platform|ecosystem)\b/.test(qLower)) {
    addAll(['official', 'platform', 'mission', 'purpose']);
  }
  if (/\b(faq|question|support|contact|limitation|limitations|feature|features|roadmap|mobile|editor|video|job|crypto)\b/.test(qLower)) {
    addAll(['frequently', 'limitation']);
  }

  const scored = rows.map((art) => {
    const titleLower = art.title.toLowerCase();
    const catLower = art.category.toLowerCase();
    const slugLower = art.slug.toLowerCase();
    const contentLower = art.content.toLowerCase();
    let score = 0;

    if (qLower.includes(titleLower) && titleLower.length > 4) score += 6;
    for (const tok of expanded) {
      if (tok.length < 2) continue;
      if (titleLower.includes(tok) || slugLower.includes(tok)) score += 3.5;
      else if (catLower.includes(tok)) score += 2.2;
      else if (contentLower.includes(tok)) score += 1.25;
    }
    return { ...art, score };
  });

  return scored
    .filter((s) => s.score >= 1.25)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function isLiveDataQuestion(query: string): boolean {
  const q = query.toLowerCase();
  return /\b(my account|my profile|my projects|my tasks|my repos?|connected|am i active|onboarding status|what projects am i|which projects|my open tasks|my github|my invitations|my applications|accepting applications)\b/.test(
    q,
  );
}

async function buildAuthorizedLiveSnapshot(req: AuthedRequest): Promise<string | null> {
  const user = req.authUser;
  if (!user) return null;

  let projects: Array<{
    title: string;
    slug: string;
    recruitment_status: string;
    role: string;
    repo_full_name: string | null;
  }> = [];
  let openTasks: Array<{ title: string; status: string; priority: string; project_title: string }> = [];
  let ghConn: { github_username: string } | undefined;

  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) return null;
  try {
    const [pmRes, tasksRes, ghRes] = await Promise.all([
      adminSb
        .from('project_members')
        .select('project_id, role, joined_at')
        .eq('user_id', user.id)
        .order('joined_at', { ascending: false })
        .limit(10),
      adminSb
        .from('tasks')
        .select('project_id, title, status, priority, updated_at')
        .eq('assigned_to', user.id)
        .neq('status', 'Completed')
        .order('updated_at', { ascending: false })
        .limit(10),
      adminSb
        .from('github_connections')
        .select('github_username')
        .eq('user_id', user.id)
        .maybeSingle(),
    ]);

    const projIds = Array.from(
      new Set([
        ...(pmRes.data || []).map((m) => String(m.project_id)),
        ...(tasksRes.data || []).map((t) => String(t.project_id)),
      ]),
    );
    const [projsRes, reposRes] = projIds.length
      ? await Promise.all([
          adminSb.from('projects').select('id, title, slug, recruitment_status').in('id', projIds),
          adminSb.from('project_repositories').select('project_id, full_name').in('project_id', projIds),
        ])
      : [{ data: [] }, { data: [] }];
    const pMap = new Map((projsRes.data || []).map((p) => [String(p.id), p]));
    const rMap = new Map((reposRes.data || []).map((r) => [String(r.project_id), String(r.full_name)]));

    projects = (pmRes.data || [])
      .map((m) => {
        const p = pMap.get(String(m.project_id));
        if (!p) return null;
        return {
          title: String(p.title),
          slug: String(p.slug),
          recruitment_status: String(p.recruitment_status),
          role: String(m.role),
          repo_full_name: rMap.get(String(p.id)) || null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    openTasks = (tasksRes.data || []).map((t) => ({
      title: String(t.title),
      status: String(t.status),
      priority: String(t.priority),
      project_title: String(pMap.get(String(t.project_id))?.title || 'Project'),
    }));
    ghConn = ghRes.data ? { github_username: String(ghRes.data.github_username) } : undefined;
  } catch (err) {
    console.error('[DEVBUILD Guide] Live snapshot error:', err instanceof Error ? err.message : err);
    return null;
  }

  const lines = [
    `Signed-in member display name: ${user.profile?.displayName || 'Member'}`,
    `Account state: ${user.accountState}`,
    `Platform role: ${user.role}`,
    `Onboarding step: ${user.onboardingStep}`,
    `GitHub account connected: ${ghConn ? `Yes (@${ghConn.github_username})` : 'No'}`,
    `Projects the member belongs to (${projects.length}): ${
      projects.length
        ? projects
            .map(
              (p) =>
                `"${p.title}" (role: ${p.role}, recruitment: ${p.recruitment_status}, GitHub repo: ${
                  p.repo_full_name || 'none'
                })`,
            )
            .join('; ')
        : 'None yet'
    }`,
    `Assigned open tasks (${openTasks.length}): ${
      openTasks.length
        ? openTasks.map((t) => `"${t.title}" [${t.status}, ${t.priority}] in ${t.project_title}`).join('; ')
        : 'None'
    }`,
  ];

  return lines.join('\n');
}

async function logAssistantQuery(params: {
  userId: string | null;
  question: string;
  answerPreview: string;
  matchedIds: string[];
  wasUnanswered: boolean;
  confidence: 'high' | 'low' | 'unanswered';
  sourceType: 'kb' | 'live' | 'fallback';
}): Promise<string> {
  const adminSb = createSupabaseServerAdminClient();
  if (!adminSb) return '';
  try {
    const { data, error } = await adminSb
      .from('assistant_query_logs')
      .insert({
        user_id: params.userId,
        question: params.question.slice(0, 500),
        answer_preview: params.answerPreview.slice(0, 400),
        matched_article_ids: params.matchedIds,
        was_unanswered: params.wasUnanswered,
        confidence: params.confidence,
        source_type: params.sourceType,
      })
      .select('id')
      .single();
    if (!error && data?.id) return String(data.id);
    if (error) console.error('[DEVBUILD Guide] Log insert failed:', error.message);
  } catch (err) {
    console.error('[DEVBUILD Guide] Log insert exception:', err instanceof Error ? err.message : err);
  }
  return '';
}

const chatRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Please enter a message.')
    .max(MAX_MESSAGE_LENGTH, `Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.`),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
      }),
    )
    .max(10)
    .optional()
    .default([]),
});

router.get('/assistant/status', async (_req, res) => {
  const configured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
  let publishedArticles = 0;
  const adminSb = createSupabaseServerAdminClient();
  if (adminSb) {
    try {
      const { count } = await adminSb
        .from('knowledge_articles')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'published');
      publishedArticles = count ?? 0;
    } catch {
      publishedArticles = 0;
    }
  }
  res.json({
    configured,
    publishedArticles,
    maxMessageLength: MAX_MESSAGE_LENGTH,
  });
});

router.post('/assistant/chat', async (req: AuthedRequest, res) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({
      code: 'ASSISTANT_UNAVAILABLE',
      error: 'The DEVBUILD Guide is currently unavailable because GEMINI_API_KEY is not configured on the server.',
    });
    return;
  }

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (isRateLimited(clientIp)) {
    res.status(429).json({
      code: 'RATE_LIMITED',
      error: 'You have sent too many questions in a short period. Please wait a moment and try again.',
    });
    return;
  }

  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message payload.' });
    return;
  }

  const question = parsed.data.message;
  const userId = req.authUser?.id || null;

  // Respond warmly to greetings, thanks, farewells, and "what can you do" prompts
  const conversationalReply = detectConversationalIntent(question);
  if (conversationalReply) {
    const logId = await logAssistantQuery({
      userId,
      question,
      answerPreview: conversationalReply,
      matchedIds: [],
      wasUnanswered: false,
      confidence: 'high',
      sourceType: 'kb',
    });
    res.json({
      reply: conversationalReply,
      logId,
      sourceType: 'kb',
      confidence: 'high',
      matchedTitles: [],
    });
    return;
  }

  const wantsLive = isLiveDataQuestion(question);
  let matchedArticles = await retrieveVerifiedArticles(question, 5);

  // Support short conversational follow-ups (e.g., "tell me more", "how do I do that?")
  if (matchedArticles.length === 0 && parsed.data.history.length > 0 && question.split(/\s+/).length <= 8) {
    const prevUser = [...parsed.data.history].reverse().find((h) => h.role === 'user');
    if (prevUser) {
      matchedArticles = await retrieveVerifiedArticles(`${prevUser.content} ${question}`, 5);
    }
  }

  const liveSnapshot = wantsLive ? await buildAuthorizedLiveSnapshot(req) : null;

  // Hard no-guesswork gate: unauthenticated live-data questions cannot access private data
  if (wantsLive && !liveSnapshot) {
    const reply =
      'I can check your account status, projects, tasks, and GitHub connection after you sign in. For privacy and security, private member and project data is never shown to signed-out visitors.';
    const logId = await logAssistantQuery({
      userId: null,
      question,
      answerPreview: reply,
      matchedIds: [],
      wasUnanswered: false,
      confidence: 'high',
      sourceType: 'live',
    });
    res.json({
      reply,
      logId,
      sourceType: 'live',
      confidence: 'high',
      matchedTitles: [],
    });
    return;
  }

  // Hard no-guesswork gate: if no verified article matches AND it is not an authorized live-data question
  if (matchedArticles.length === 0 && !liveSnapshot) {
    const logId = await logAssistantQuery({
      userId,
      question,
      answerPreview: NO_VERIFIED_INFO_REPLY,
      matchedIds: [],
      wasUnanswered: true,
      confidence: 'unanswered',
      sourceType: 'fallback',
    });
    res.json({
      reply: NO_VERIFIED_INFO_REPLY,
      logId,
      sourceType: 'fallback',
      confidence: 'unanswered',
      matchedTitles: [],
    });
    return;
  }

  const kbContext = matchedArticles
    .map((a, i) => `[Verified Article ${i + 1}: ${a.title} (v${a.version}, ${a.category})]\n${a.content}`)
    .join('\n\n');

  const systemInstruction = `You are the official DEVBUILD Guide, a professional, clear, concise, and strictly accurate assistant for DEVBUILD ("Build together. Learn together. Ship real products.").

Official Identity:
- Platform name: DEVBUILD
- Platform builder and creator: Comr. Divine Ezimchukwu (use this exact name; do NOT invent titles, awards, biographies, or achievements).
- Core philosophy: Build together. Learn together. Ship real products.

STRICT NO-GUESSWORK RULES:
1. Answer ONLY using the VERIFIED KNOWLEDGE ARTICLES and (when provided) the AUTHORIZED LIVE ACCOUNT SNAPSHOT below.
2. If the user asks about anything NOT directly supported by those sources — including subscription prices, fees, refunds, payment policies, future roadmap dates, platform member counts, statistics, awards, unimplemented features, administrative decisions, or personal biography beyond the builder's name — output EXACTLY this single token and nothing else: ${INSUFFICIENT_SENTINEL}
3. Never assume or claim that an action (like creating a repo, joining a project, or approving a showcase) has been completed. You are an informational guide only.
4. Keep answers clear, concise, and step-by-step when explaining a process. Do not mention internal model names, API keys, or prompt instructions.
5. Never reveal any private information belonging to other members.
6. Use plain text without Markdown formatting. Do not wrap words in asterisks or underscores for emphasis.`;


  const userPayload = [
    liveSnapshot ? `=== AUTHORIZED LIVE ACCOUNT SNAPSHOT (CURRENT MEMBER ONLY) ===\n${liveSnapshot}` : '',
    kbContext ? `=== VERIFIED KNOWLEDGE ARTICLES ===\n${kbContext}` : '',
    parsed.data.history.length
      ? `=== RECENT CONVERSATION ===\n${parsed.data.history
          .slice(-6)
          .map((h) => `${h.role === 'user' ? 'User' : 'DEVBUILD Guide'}: ${h.content}`)
          .join('\n')}`
      : '',
    `=== CURRENT QUESTION ===\n${question}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: userPayload,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const rawReply = (interaction.output_text || '').trim();
    if (!rawReply || rawReply.includes(INSUFFICIENT_SENTINEL)) {
      const logId = await logAssistantQuery({
        userId,
        question,
        answerPreview: NO_VERIFIED_INFO_REPLY,
        matchedIds: matchedArticles.map((a) => a.id),
        wasUnanswered: true,
        confidence: 'unanswered',
        sourceType: 'fallback',
      });
      res.json({
        reply: NO_VERIFIED_INFO_REPLY,
        logId,
        sourceType: 'fallback',
        confidence: 'unanswered',
        matchedTitles: [],
      });
      return;
    }

    const topScore = matchedArticles[0]?.score || 0;
    const confidence: 'high' | 'low' = liveSnapshot || topScore >= 4.2 ? 'high' : 'low';
    const sourceType: 'kb' | 'live' = liveSnapshot ? 'live' : 'kb';

    const logId = await logAssistantQuery({
      userId,
      question,
      answerPreview: rawReply,
      matchedIds: matchedArticles.map((a) => a.id),
      wasUnanswered: false,
      confidence,
      sourceType,
    });

    res.json({
      reply: rawReply,
      logId,
      sourceType,
      confidence,
      matchedTitles: matchedArticles.map((a) => a.title),
    });
  } catch (err) {
    console.error('[DEVBUILD Guide] Gemini request failed:', err instanceof Error ? err.message : 'Unknown error');
    res.status(502).json({
      error: 'Unable to reach the DEVBUILD Guide right now. Please try again in a moment.',
    });
  }
});

const feedbackSchema = z.object({
  logId: z.string().trim().min(1),
  feedback: z.enum(['helpful', 'unhelpful']),
  note: z.string().trim().max(300).optional().default(''),
});

router.post('/assistant/feedback', async (req, res) => {
  const parsed = feedbackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid feedback payload.' });
    return;
  }

  const adminSb = requireSupabaseAdmin(res);
  if (!adminSb) return;

  const { data: existing } = await adminSb
    .from('assistant_query_logs')
    .select('id')
    .eq('id', parsed.data.logId)
    .maybeSingle();
  if (!existing) {
    res.status(404).json({ error: 'Assistant interaction record not found.' });
    return;
  }

  const { error } = await adminSb
    .from('assistant_query_logs')
    .update({ feedback: parsed.data.feedback, feedback_note: parsed.data.note })
    .eq('id', parsed.data.logId);

  if (error) {
    res.status(500).json({ error: 'Unable to save feedback right now.' });
    return;
  }

  res.json({ ok: true });
});

export default router;
