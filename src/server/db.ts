import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { DISCUSSION_CATEGORIES } from '../shared/types.ts';
import { buildInstitutionShortCode, NIGERIAN_INSTITUTIONS } from '../shared/nigerianInstitutions.ts';
import { VERIFIED_KNOWLEDGE_SEED } from './seedKnowledgeBase.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'devguild.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function uid(): string {
  return crypto.randomUUID();
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function initSchema(): void {
  db.exec(`
    -- Users & Auth
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      auth_provider TEXT NOT NULL DEFAULT 'email',
      google_sub TEXT UNIQUE,
      account_state TEXT NOT NULL DEFAULT 'registered' CHECK (account_state IN ('registered', 'onboarding_incomplete', 'active', 'suspended', 'deactivated')),
      onboarding_step INTEGER NOT NULL DEFAULT 1,
      terms_accepted_at TEXT,
      privacy_accepted_at TEXT,
      guidelines_accepted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('super_admin', 'admin', 'moderator', 'member')),
      assigned_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS super_admin_mfa (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      secret_ciphertext TEXT NOT NULL,
      secret_iv TEXT NOT NULL,
      secret_tag TEXT NOT NULL,
      enabled_at TEXT,
      last_used_step INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS super_admin_mfa_recovery_codes (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, code_hash)
    );

    CREATE TABLE IF NOT EXISTS policy_acceptances (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      policy_type TEXT NOT NULL CHECK (policy_type IN ('terms', 'privacy', 'guidelines')),
      policy_version TEXT NOT NULL,
      accepted_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, policy_type, policy_version)
    );

    -- Institutions & Programmes
    CREATE TABLE IF NOT EXISTS institutions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      short_code TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'Nigeria',
      verification_domain TEXT,
      verification_method TEXT NOT NULL DEFAULT 'admin_assisted' CHECK (verification_method IN ('email_domain', 'admin_assisted')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS programmes (
      id TEXT PRIMARY KEY,
      institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      degree_type TEXT NOT NULL DEFAULT 'B.Sc.',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(institution_id, name)
    );

    -- Profiles & Settings
    CREATE TABLE IF NOT EXISTS profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL DEFAULT '',
      display_name TEXT NOT NULL DEFAULT '',
      avatar_url TEXT,
      country TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      is_independent INTEGER NOT NULL DEFAULT 0,
      institution_id TEXT REFERENCES institutions(id) ON DELETE SET NULL,
      programme_id TEXT REFERENCES programmes(id) ON DELETE SET NULL,
      academic_level TEXT NOT NULL DEFAULT '',
      experience_level TEXT NOT NULL DEFAULT '',
      specialisation TEXT NOT NULL DEFAULT '',
      areas_of_interest TEXT NOT NULL DEFAULT '[]',
      github_url TEXT NOT NULL DEFAULT '',
      linkedin_url TEXT NOT NULL DEFAULT '',
      portfolio_url TEXT NOT NULL DEFAULT '',
      preferred_categories TEXT NOT NULL DEFAULT '[]',
      availability TEXT NOT NULL DEFAULT '',
      collaboration_arrangement TEXT NOT NULL DEFAULT '',
      project_intent TEXT NOT NULL DEFAULT 'both' CHECK (project_intent IN ('join', 'lead', 'both')),
      professional_interests TEXT NOT NULL DEFAULT '[]',
      achievements TEXT NOT NULL DEFAULT '[]',
      institution_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      show_location INTEGER NOT NULL DEFAULT 1,
      show_institution INTEGER NOT NULL DEFAULT 1,
      show_links INTEGER NOT NULL DEFAULT 1,
      allow_direct_messages TEXT NOT NULL DEFAULT 'everyone' CHECK (allow_direct_messages IN ('everyone', 'connections_only')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS institution_verifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      institutional_email TEXT NOT NULL DEFAULT '',
      evidence_note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      review_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Skills Directory
    CREATE TABLE IF NOT EXISTS skill_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS skills (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL REFERENCES skill_categories(id) ON DELETE CASCADE,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS profile_skills (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
      proficiency TEXT NOT NULL CHECK (proficiency IN ('Beginner', 'Intermediate', 'Advanced', 'Expert')),
      experience_type TEXT NOT NULL DEFAULT 'practical' CHECK (experience_type IN ('practical', 'learning')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, skill_id)
    );

    CREATE TABLE IF NOT EXISTS suggested_skills (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category_id TEXT REFERENCES skill_categories(id) ON DELETE SET NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Projects & Collaboration
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      description TEXT NOT NULL,
      problem_statement TEXT NOT NULL DEFAULT '',
      objectives TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      difficulty TEXT NOT NULL CHECK (difficulty IN ('Beginner', 'Intermediate', 'Advanced')),
      tech_stack TEXT NOT NULL DEFAULT '[]',
      expected_team_size INTEGER NOT NULL DEFAULT 4,
      required_roles TEXT NOT NULL DEFAULT '[]',
      estimated_duration TEXT NOT NULL DEFAULT '4-8 weeks',
      recruitment_status TEXT NOT NULL DEFAULT 'open' CHECK (recruitment_status IN ('open', 'paused', 'closed', 'archived')),
      visibility TEXT NOT NULL DEFAULT 'members_only' CHECK (visibility IN ('members_only', 'public_summary')),
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_hidden INTEGER NOT NULL DEFAULT 0,
      is_completed INTEGER NOT NULL DEFAULT 0,
      github_repo_url TEXT NOT NULL DEFAULT '',
      github_pr_urls TEXT NOT NULL DEFAULT '[]',
      live_deployment_url TEXT NOT NULL DEFAULT '',
      docs_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS project_skills (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
      PRIMARY KEY (project_id, skill_id)
    );

    CREATE TABLE IF NOT EXISTS project_applications (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      applicant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      relevant_skills TEXT NOT NULL DEFAULT '[]',
      experience_summary TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      preferred_role TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'withdrawn')),
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS project_members (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'Member',
      is_admin INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(project_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS milestones (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      start_date TEXT NOT NULL DEFAULT '',
      due_date TEXT NOT NULL DEFAULT '',
      is_completed INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      milestone_id TEXT REFERENCES milestones(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
      priority TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
      status TEXT NOT NULL DEFAULT 'To Do' CHECK (status IN ('Backlog', 'To Do', 'In Progress', 'In Review', 'Completed')),
      due_date TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS task_comments (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS project_updates (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS project_attachments (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      url TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS project_bookmarks (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, project_id)
    );

    -- Connections & Messaging
    CREATE TABLE IF NOT EXISTS connections (
      id TEXT PRIMARY KEY,
      requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pair_key TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS blocked_users (
      blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (blocker_id, blocked_id)
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('direct', 'group', 'project')),
      name TEXT NOT NULL DEFAULT '',
      project_id TEXT UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
      direct_pair_key TEXT UNIQUE,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      is_admin INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      last_read_at TEXT NOT NULL DEFAULT (datetime('now')),
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (conversation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'announcement', 'system')),
      reply_to_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS message_attachments (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      file_url TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS message_read_receipts (
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      read_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (message_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS conversation_mutes (
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      muted_until TEXT,
      PRIMARY KEY (conversation_id, user_id)
    );

    -- Community Discussions
    CREATE TABLE IF NOT EXISTS discussion_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS discussions (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES discussion_categories(id) ON DELETE RESTRICT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      is_hidden INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS discussion_comments (
      id TEXT PRIMARY KEY,
      discussion_id TEXT NOT NULL REFERENCES discussions(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_comment_id TEXT REFERENCES discussion_comments(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      is_hidden INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS discussion_reactions (
      discussion_id TEXT NOT NULL REFERENCES discussions(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reaction_type TEXT NOT NULL DEFAULT 'helpful',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (discussion_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS discussion_bookmarks (
      discussion_id TEXT NOT NULL REFERENCES discussions(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (discussion_id, user_id)
    );

    -- Code Reviews
    CREATE TABLE IF NOT EXISTS code_reviews (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      repository_url TEXT NOT NULL,
      pull_request_url TEXT NOT NULL DEFAULT '',
      code_references TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      feedback_areas TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS code_review_comments (
      id TEXT PRIMARY KEY,
      review_id TEXT NOT NULL REFERENCES code_reviews(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      line_reference TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Project Showcase
    CREATE TABLE IF NOT EXISTS showcase_entries (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
      submitted_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      problem_solved TEXT NOT NULL,
      category TEXT NOT NULL,
      tech_stack TEXT NOT NULL DEFAULT '[]',
      images TEXT NOT NULL DEFAULT '[]',
      github_url TEXT NOT NULL DEFAULT '',
      live_url TEXT NOT NULL DEFAULT '',
      completion_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      is_featured INTEGER NOT NULL DEFAULT 0,
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      review_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS showcase_contributors (
      id TEXT PRIMARY KEY,
      showcase_id TEXT NOT NULL REFERENCES showcase_entries(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      contribution_role TEXT NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL
    );

    -- Notifications
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link_url TEXT NOT NULL DEFAULT '',
      dedupe_key TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      connections INTEGER NOT NULL DEFAULT 1,
      messages INTEGER NOT NULL DEFAULT 1,
      projects INTEGER NOT NULL DEFAULT 1,
      tasks INTEGER NOT NULL DEFAULT 1,
      discussions INTEGER NOT NULL DEFAULT 1,
      code_reviews INTEGER NOT NULL DEFAULT 1,
      showcase INTEGER NOT NULL DEFAULT 1,
      admin_notices INTEGER NOT NULL DEFAULT 1
    );

    -- Moderation, Reports & Audit Logs
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL CHECK (target_type IN ('discussion', 'comment', 'user', 'message', 'project')),
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'resolved', 'dismissed')),
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      resolution_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS moderation_actions (
      id TEXT PRIMARY KEY,
      moderator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      action TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL DEFAULT '',
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Platform Configuration
    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS feature_flags (
      key TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      description TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Validated media uploads
    CREATE TABLE IF NOT EXISTS uploaded_assets (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mime_type TEXT NOT NULL,
      data_base64 TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      purpose TEXT NOT NULL DEFAULT 'avatar',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- GitHub OAuth Connections (tokens encrypted server-side ONLY)
    CREATE TABLE IF NOT EXISTS github_connections (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      github_user_id INTEGER NOT NULL UNIQUE,
      github_username TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      profile_url TEXT NOT NULL DEFAULT '',
      token_ciphertext TEXT NOT NULL,
      token_iv TEXT NOT NULL,
      token_tag TEXT NOT NULL,
      scopes TEXT NOT NULL DEFAULT '',
      connected_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Primary GitHub Repository per Project (1-to-1 enforced)
    CREATE TABLE IF NOT EXISTS project_repositories (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
      github_repo_id INTEGER NOT NULL UNIQUE,
      owner_login TEXT NOT NULL,
      repo_name TEXT NOT NULL,
      full_name TEXT NOT NULL,
      repo_url TEXT NOT NULL,
      ownership_type TEXT NOT NULL DEFAULT 'creator' CHECK (ownership_type IN ('creator', 'organization')),
      default_branch TEXT NOT NULL DEFAULT 'main',
      is_private INTEGER NOT NULL DEFAULT 0,
      webhook_id INTEGER,
      webhook_status TEXT NOT NULL DEFAULT 'unconfigured',
      last_synced_at TEXT,
      last_sync_error TEXT NOT NULL DEFAULT '',
      connected_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- GitHub Webhook & Activity Timeline
    CREATE TABLE IF NOT EXISTS github_activity (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      repo_id TEXT NOT NULL REFERENCES project_repositories(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      external_id TEXT NOT NULL,
      title TEXT NOT NULL,
      author_login TEXT NOT NULL DEFAULT '',
      branch TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(repo_id, event_type, external_id)
    );

    -- GitHub Repository Collaborator Invitations
    CREATE TABLE IF NOT EXISTS github_collaborator_invites (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      github_username TEXT NOT NULL,
      permission TEXT NOT NULL DEFAULT 'push' CHECK (permission IN ('pull', 'triage', 'push', 'maintain')),
      status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'accepted', 'revoked', 'failed')),
      last_error TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(project_id, github_username)
    );

    -- Verified AI Assistant Knowledge Base Articles & Version History
    CREATE TABLE IF NOT EXISTS knowledge_articles (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived')),
      version INTEGER NOT NULL DEFAULT 1,
      updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS knowledge_article_versions (
      id TEXT PRIMARY KEY,
      article_id TEXT NOT NULL REFERENCES knowledge_articles(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      content TEXT NOT NULL,
      status TEXT NOT NULL,
      edited_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- AI Assistant Query Logs, Unanswered Questions & Feedback
    CREATE TABLE IF NOT EXISTS assistant_query_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      question TEXT NOT NULL,
      answer_preview TEXT NOT NULL DEFAULT '',
      matched_article_ids TEXT NOT NULL DEFAULT '[]',
      was_unanswered INTEGER NOT NULL DEFAULT 0,
      confidence TEXT NOT NULL DEFAULT 'high' CHECK (confidence IN ('high', 'low', 'unanswered')),
      source_type TEXT NOT NULL DEFAULT 'kb' CHECK (source_type IN ('kb', 'live', 'fallback')),
      feedback TEXT CHECK (feedback IN ('helpful', 'unhelpful')),
      feedback_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Performance Indexes
    CREATE INDEX IF NOT EXISTS idx_profiles_username ON profiles(username);
    CREATE INDEX IF NOT EXISTS idx_profiles_institution ON profiles(institution_id);
    CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id);
    CREATE INDEX IF NOT EXISTS idx_projects_category ON projects(category);
    CREATE INDEX IF NOT EXISTS idx_projects_recruitment ON projects(recruitment_status);
    CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_assigned ON tasks(assigned_to);
    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_discussions_cat ON discussions(category_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
    CREATE INDEX IF NOT EXISTS idx_github_activity_proj ON github_activity(project_id, occurred_at);
    CREATE INDEX IF NOT EXISTS idx_knowledge_status_cat ON knowledge_articles(status, category);
    CREATE INDEX IF NOT EXISTS idx_assistant_logs_created ON assistant_query_logs(created_at);
  `);
}

export function findOrCreateCustomInstitution(rawName: string): {
  id: string;
  name: string;
  verification_domain: string | null;
  verification_method: string;
} {
  const cleanName = rawName.trim().replace(/\s+/g, ' ');
  const existing = db
    .prepare(
      'SELECT id, name, verification_domain, verification_method FROM institutions WHERE LOWER(name) = LOWER(?)',
    )
    .get(cleanName) as
    | { id: string; name: string; verification_domain: string | null; verification_method: string }
    | undefined;

  if (existing) {
    return existing;
  }

  const newId = uid();
  const shortCode = buildInstitutionShortCode(cleanName);
  db.prepare(`
    INSERT OR IGNORE INTO institutions (id, name, short_code, country, verification_domain, verification_method, is_active)
    VALUES (?, ?, ?, '', NULL, 'admin_assisted', 1)
  `).run(newId, cleanName, shortCode);

  const created = db
    .prepare(
      'SELECT id, name, verification_domain, verification_method FROM institutions WHERE LOWER(name) = LOWER(?)',
    )
    .get(cleanName) as {
      id: string;
      name: string;
      verification_domain: string | null;
      verification_method: string;
    };
  return created;
}

export function seedInitialData(): void {
  // 1. Seed Nigerian tertiary institutions (optional selection; independent developers may skip)
  // Uses INSERT OR IGNORE so existing rows and administrator/custom additions are preserved.
  const insertInstitution = db.prepare(`
    INSERT OR IGNORE INTO institutions (id, name, short_code, country, verification_method, is_active)
    VALUES (?, ?, ?, 'Nigeria', 'admin_assisted', 1)
  `);
  for (const inst of NIGERIAN_INSTITUTIONS) {
    insertInstitution.run(uid(), inst.name, inst.shortCode);
  }

  // 2. Seed ALL 12 Skill Categories & Skills from Section 6 of the specification
  const catCount = (db.prepare('SELECT COUNT(*) as c FROM skill_categories').get() as { c: number }).c;
  if (catCount === 0) {
    const categoriesWithSkills: Array<{ name: string; description: string; skills: string[] }> = [
      {
        name: 'Frontend Development',
        description: 'Client-side engineering, UI frameworks, accessibility and architecture.',
        skills: [
          'HTML', 'CSS', 'JavaScript', 'TypeScript', 'React', 'Next.js',
          'Vue.js', 'Angular', 'Tailwind CSS', 'Responsive Design', 'Accessibility', 'Frontend Architecture',
        ],
      },
      {
        name: 'Backend Development',
        description: 'Server-side runtimes, APIs, authentication and distributed architecture.',
        skills: [
          'Node.js', 'Express.js', 'Python', 'Django', 'FastAPI', 'PHP', 'Laravel',
          'Java', 'Spring Boot', 'C#', '.NET', 'REST APIs', 'GraphQL', 'Authentication', 'API Architecture',
        ],
      },
      {
        name: 'Product Design and UI/UX',
        description: 'User research, interface systems, prototyping and usability.',
        skills: [
          'Product Designer', 'UI Designer', 'UX Designer', 'UX Researcher',
          'Interaction Designer', 'Design Systems Specialist', 'Wireframing', 'Prototyping', 'Figma', 'Usability Testing',
        ],
      },
      {
        name: 'Database and Data Engineering',
        description: 'Relational and NoSQL databases, modelling and data pipelines.',
        skills: [
          'SQL', 'PostgreSQL', 'MySQL', 'MongoDB', 'Supabase', 'Firebase',
          'Database Architecture', 'Data Modelling', 'Data Pipelines', 'Database Administration',
        ],
      },
      {
        name: 'AI-Assisted Development and Vibe Coding',
        description: 'LLM integration, prompt engineering and AI-assisted workflows.',
        skills: [
          'Vibe-Coder', 'AI-Assisted Developer', 'AI Application Developer',
          'Prompt Engineer', 'LLM Integration Specialist', 'AI Workflow Developer', 'AI Automation Specialist',
        ],
      },
      {
        name: 'Quality Assurance and Testing',
        description: 'Automated testing, QA engineering and performance verification.',
        skills: [
          'Manual QA', 'Automation Testing', 'API Testing', 'Selenium', 'Playwright',
          'Cypress', 'Unit Testing', 'Integration Testing', 'Performance Testing', 'Test Automation',
        ],
      },
      {
        name: 'DevOps, Cloud and Deployment',
        description: 'Containers, CI/CD, cloud infrastructure and server operations.',
        skills: [
          'Git', 'GitHub', 'Docker', 'Kubernetes', 'CI/CD', 'Linux', 'AWS',
          'Azure', 'Google Cloud', 'Vercel', 'Netlify', 'cPanel', 'Server Administration',
        ],
      },
      {
        name: 'Cybersecurity',
        description: 'Application security, penetration testing and threat assessment.',
        skills: [
          'Application Security', 'Web Security', 'Penetration Testing', 'Security Auditing',
          'Secure Authentication', 'Network Security', 'Vulnerability Assessment',
        ],
      },
      {
        name: 'Mobile Development',
        description: 'Native and cross-platform iOS and Android application engineering.',
        skills: [
          'React Native', 'Flutter', 'Kotlin', 'Swift', 'Android Development',
          'iOS Development', 'Cross-Platform Development',
        ],
      },
      {
        name: 'Product and Project Management',
        description: 'Delivery coordination, agile execution and product strategy.',
        skills: [
          'Product Manager', 'Project Manager', 'Scrum Master', 'Business Analyst',
          'Product Researcher', 'Technical Project Coordinator',
        ],
      },
      {
        name: 'Data Science and Analytics',
        description: 'Statistical analysis, machine learning and business intelligence.',
        skills: [
          'Python Data Analysis', 'SQL Analytics', 'Power BI', 'Tableau',
          'Machine Learning', 'Data Visualisation', 'Statistics', 'Data Engineering',
        ],
      },
      {
        name: 'Technical Communication and Growth',
        description: 'Technical writing, developer advocacy and product growth.',
        skills: [
          'Technical Writing', 'API Documentation', 'Developer Relations',
          'Technical Content Creation', 'Developer Marketing', 'Product Growth',
        ],
      },
    ];

    const insertCat = db.prepare(`
      INSERT INTO skill_categories (id, name, slug, description, sort_order)
      VALUES (?, ?, ?, ?, ?)
    `);
    const insertSkill = db.prepare(`
      INSERT INTO skills (id, category_id, name, slug, is_active)
      VALUES (?, ?, ?, ?, 1)
    `);

    categoriesWithSkills.forEach((cat, idx) => {
      const catId = uid();
      insertCat.run(catId, cat.name, slugify(cat.name), cat.description, idx + 1);
      for (const skillName of cat.skills) {
        insertSkill.run(uid(), catId, skillName, slugify(skillName));
      }
    });
  }

  // 3. Seed Discussion Categories
  const discCatCount = (db.prepare('SELECT COUNT(*) as c FROM discussion_categories').get() as { c: number }).c;
  if (discCatCount === 0) {
    const insertDiscCat = db.prepare(`
      INSERT INTO discussion_categories (id, name, slug, sort_order)
      VALUES (?, ?, ?, ?)
    `);
    DISCUSSION_CATEGORIES.forEach((name, idx) => {
      insertDiscCat.run(uid(), name, slugify(name), idx + 1);
    });
  }

  // 4. Seed Default Platform Settings & Feature Flags
  const settingsDefaults: Array<[string, string]> = [
    ['platform_name', 'DEVBUILD'],
    ['platform_tagline', 'Build together. Learn together. Ship real products.'],
    ['primary_color', '#1652C8'],
    ['accent_color', '#E86C17'],
    ['registration_open', 'true'],
    ['allow_independent_developers', 'true'],
    ['require_institution_verification', 'false'],
    ['maintenance_mode', 'false'],
    ['announcement_banner', ''],
    ['community_guidelines_summary', 'Collaborate respectfully, honour project commitments, communicate clearly around GitHub, and protect private member data.'],
  ];
  const insertSetting = db.prepare(`INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)`);
  for (const [k, v] of settingsDefaults) {
    insertSetting.run(k, v);
  }
  db.prepare(`UPDATE platform_settings SET value = 'DEVBUILD' WHERE key = 'platform_name' AND value IN ('DevGuild', 'DevBuild')`).run();
  db.prepare(`UPDATE platform_settings SET value = 'Build together. Learn together. Ship real products.' WHERE key = 'platform_tagline' AND value = 'Build Together. Grow Together.'`).run();
  db.prepare(`UPDATE platform_settings SET value = '#1652C8' WHERE key = 'primary_color' AND value = '#1877F2'`).run();

  const flagDefaults: Array<[string, number, string]> = [
    ['project_creation', 1, 'Allow active members to publish new software projects'],
    ['direct_messaging', 1, 'Enable private 1-to-1 messaging between members'],
    ['group_conversations', 1, 'Enable group chat rooms'],
    ['community_discussions', 1, 'Enable public community discussion boards'],
    ['code_reviews', 1, 'Enable peer code review requests and feedback'],
    ['showcase_submissions', 1, 'Allow teams to submit completed projects to Showcase'],
    ['github_integration', 1, 'Enable GitHub OAuth account linking and repository workspaces'],
  ];
  const insertFlag = db.prepare(`INSERT OR IGNORE INTO feature_flags (key, enabled, description) VALUES (?, ?, ?)`);
  for (const [k, e, d] of flagDefaults) {
    insertFlag.run(k, e, d);
  }

  // 5. Seed Verified AI Assistant Knowledge Base (idempotent by slug)
  const insertArticle = db.prepare(`
    INSERT OR IGNORE INTO knowledge_articles (id, slug, title, category, content, status, version)
    VALUES (?, ?, ?, ?, ?, 'published', 1)
  `);
  for (const art of VERIFIED_KNOWLEDGE_SEED) {
    insertArticle.run(uid(), art.slug, art.title, art.category, art.content);
  }
}

export function recordAuditLog(
  actorId: string | null,
  action: string,
  targetType: string,
  targetId = '',
  metadata: Record<string, unknown> = {},
): void {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, metadata)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(uid(), actorId, action, targetType, targetId, JSON.stringify(metadata));
}

export function createNotification(params: {
  userId: string;
  type: string;
  title: string;
  body: string;
  linkUrl?: string;
  dedupeKey?: string;
}): string | null {
  if (params.dedupeKey) {
    const existing = db
      .prepare('SELECT id FROM notifications WHERE user_id = ? AND dedupe_key = ?')
      .get(params.userId, params.dedupeKey) as { id: string } | undefined;
    if (existing) {
      return null;
    }
  }

  // Respect user notification preferences
  const prefs = db
    .prepare('SELECT * FROM notification_preferences WHERE user_id = ?')
    .get(params.userId) as Record<string, number> | undefined;

  if (prefs) {
    const prefMap: Record<string, string> = {
      connection_request: 'connections',
      connection_accepted: 'connections',
      direct_message: 'messages',
      group_message: 'messages',
      project_message: 'messages',
      application_update: 'projects',
      team_membership: 'projects',
      project_update: 'projects',
      task_assignment: 'tasks',
      task_update: 'tasks',
      milestone_deadline: 'tasks',
      discussion_reply: 'discussions',
      discussion_reaction: 'discussions',
      code_review_feedback: 'code_reviews',
      showcase_update: 'showcase',
      admin_notice: 'admin_notices',
    };
    const prefCol = prefMap[params.type];
    if (prefCol && prefs[prefCol] === 0) {
      return null;
    }
  }

  const id = uid();
  db.prepare(`
    INSERT INTO notifications (id, user_id, type, title, body, link_url, dedupe_key)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, params.userId, params.type, params.title, params.body, params.linkUrl ?? '', params.dedupeKey ?? null);

  return id;
}

initSchema();
seedInitialData();
