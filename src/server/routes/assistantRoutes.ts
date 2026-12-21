import { Router } from 'express';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';

const router = Router();

const MAX_MESSAGE_LENGTH = 600;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;

// Simple in-memory sliding-window rate limiter per client IP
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

const DEVGUILD_PUBLIC_SYSTEM_INSTRUCTION = `You are the official DevBuild Guide, a concise and helpful assistant on the public DevBuild homepage.

Use ONLY the following approved public knowledge about DevBuild:

1. Identity & Tagline: DevBuild ("Build Together. Grow Together.") is an independent developer collaboration, project-building, and engineering community platform.
2. Who Can Join: Open to software engineering and computer science students, frontend/backend/full-stack/mobile developers, UI/UX and product designers, data analysts and scientists, DevOps engineers, QA engineers, cybersecurity practitioners, product managers, technical writers, independent developers, and technology enthusiasts worldwide.
3. Institution Independence: DevBuild does NOT belong to any university or institution and never requires institutional affiliation. Independent developers are fully supported. Optionally linking an institution or organisation is completely voluntary.
4. Registration & Mandatory Onboarding: New members register (via Google OAuth when configured, or email/password) and must complete a 4-step mandatory onboarding covering (1) Personal Identity, (2) Academic or Independent Background, (3) Technical Skills Directory & Proficiency (Beginner, Intermediate, Advanced, Expert; practical vs actively learning), and (4) Collaboration Preferences plus explicit agreement to Terms of Service, Privacy Policy, and Community Guidelines.
5. Account States & Security: Accounts transition through registered, onboarding_incomplete, active, suspended, and deactivated. Permissions are enforced server-side and via database Row Level Security (RLS)—never just frontend redirects.
6. Developer Discovery & Profiles: Active authenticated members can browse and filter other active members by technical skills, proficiency, experience level, location, availability, and specialisation, and send/manage connection requests. Unauthenticated visitors, incomplete accounts, and suspended accounts CANNOT view member profiles or the developer directory.
7. Projects & Team Recruitment: Active members can publish software projects with objectives, categories (14 options including Web, Mobile, SaaS, AI/ML, FinTech, HealthTech, Cybersecurity, Open Source, etc.), difficulty, required skills, roles, and team size. Members apply to join; when accepted, DevBuild automatically creates team membership and grants private workspace access.
8. Private Project Workspaces: Accessible only to authorised project members. Includes Overview, Team Members, Tasks (Kanban board and list views with Backlog/To Do/In Progress/In Review/Completed and Low/Medium/High/Urgent priorities), Milestones, Progress Updates, Repository Links (GitHub repo/PR URLs, live deployment, documentation), and dedicated private Project Chat.
9. Communication Systems: DevBuild keeps four communication channels cleanly separated: (a) Direct Messaging (1-to-1 private rooms with read receipts, archive, block, report), (b) Group Conversations (multi-member rooms with group admins), (c) Project Chats (dedicated private room per project team), and (d) Community Discussions (14 categories for public-to-members technical Q&A, ideas, feedback, reactions, bookmarks).
10. Peer Code Reviews: Members can submit GitHub repositories, pull request links, and context for constructive peer feedback inside teams or across the community. There is no built-in code editor.
11. Public Project Showcase: Completed projects can be submitted by teams for moderator approval. Approved showcase entries receive shareable public URLs (/showcase/[slug]) showing project details, tech stack, problem solved, live/repo links, and ONLY explicitly approved contributor display names and roles—never private profiles or email addresses.
12. Privacy & Moderation: Community safety is enforced through reporting, moderation actions (hide/restore/remove content, suspend/reactivate accounts), and versioned policy acceptances. Private messages are strictly participant-only and never exposed as public content; administrative review of a reported safety issue is restricted and audited.
13. Governance & Admin Dashboard: Platform administrators manage users, verification requests, skills taxonomy, institutions/programmes, showcase approvals, reports, announcements, analytics, platform settings, feature flags, and audit logs. Only Super Administrators can grant or revoke Super Administrator privileges.
14. Getting Started: Visitors can explore the About page (/about), Project Showcase (/showcase), and Community Guidelines (/community-guidelines), or click Join DevBuild (/auth/sign-in) to create an account.
15. Contact & Support: Questions about conduct or account issues are handled through platform reporting and moderation tools after signing in.

Strict Rules:
- Answer clearly, warmly, and concisely in plain English (2-4 short sentences or a brief bullet list when helpful).
- NEVER mention or fabricate any private user data, emails, statistics, member counts, project names, or internal secrets.
- If asked about private user profiles, emails, member counts, or confidential platform data, politely explain that private member information is restricted to authorised active DevBuild members and you can only answer questions about how DevBuild works.
- Never claim to be a human or mention internal model names or API keys.
- If a question is unrelated to DevBuild or software collaboration on the platform, gently steer back to DevBuild topics.`;

const chatRequestSchema = z.object({
  message: z.string().trim().min(1, 'Please enter a message.').max(MAX_MESSAGE_LENGTH, `Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.`),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
      }),
    )
    .max(12)
    .optional()
    .default([]),
});

router.get('/assistant/status', (_req, res) => {
  const configured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
  res.json({
    configured,
    maxMessageLength: MAX_MESSAGE_LENGTH,
  });
});

router.post('/assistant/chat', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({
      code: 'ASSISTANT_UNAVAILABLE',
      error: 'The DevBuild Assistant is currently unavailable because GEMINI_API_KEY is not configured on the server.',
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
    const issue = parsed.error.issues[0]?.message || 'Invalid message payload.';
    res.status(400).json({ error: issue });
    return;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const recentHistory = parsed.data.history.slice(-10);
    const transcript = recentHistory
      .map((turn) => `${turn.role === 'user' ? 'Visitor' : 'DevBuild Guide'}: ${turn.content}`)
      .join('\n');

    const promptInput = transcript
      ? `${transcript}\nVisitor: ${parsed.data.message}\nDevBuild Guide:`
      : parsed.data.message;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: promptInput,
      system_instruction: DEVGUILD_PUBLIC_SYSTEM_INSTRUCTION,
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const reply = (interaction.output_text || '').trim();
    if (!reply) {
      res.status(502).json({
        error: 'The assistant returned an empty response. Please try asking your question again.',
      });
      return;
    }

    res.json({ reply });
  } catch (err) {
    console.error('[DevBuild Assistant] Gemini request failed:', err instanceof Error ? err.message : 'Unknown error');
    res.status(502).json({
      error: 'Unable to reach the DevBuild Assistant right now. Please try again in a moment.',
    });
  }
});

export default router;
