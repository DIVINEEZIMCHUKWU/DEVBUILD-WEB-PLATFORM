export interface KnowledgeSeedArticle {
  slug: string;
  title: string;
  category: string;
  content: string;
}

/**
 * Verified DEVBUILD knowledge base entries (reflecting the actual implemented product).
 * Do not add unimplemented features, prices, fake statistics, or invented builder details.
 */
export const VERIFIED_KNOWLEDGE_SEED: KnowledgeSeedArticle[] = [
  {
    slug: 'official-platform-description',
    title: 'Official Platform Description',
    category: 'Identity & Overview',
    content:
      'DEVBUILD is an independent collaborative ecosystem where developers, designers, product builders, entrepreneurs, strategists, and other technology-minded individuals connect, form teams, develop real projects around GitHub, and showcase their completed work. The official builder and creator of DEVBUILD is Comr. Divine Ezimchukwu. DEVBUILD does not belong to any university or institution.',
  },
  {
    slug: 'platform-mission-and-purpose',
    title: 'Platform Mission and Purpose',
    category: 'Identity & Overview',
    content:
      'DEVBUILD follows a simple philosophy: Build together. Learn together. Ship real products. Its purpose is to help members move beyond simply learning skills or discussing ideas into building actual software products through structured team collaboration, accountability, task tracking, GitHub coordination, and public proof of work.',
  },
  {
    slug: 'registration-process',
    title: 'Registration Process',
    category: 'Authentication & Onboarding',
    content:
      'Anyone who complies with the Community Guidelines can register for DEVBUILD from /auth/sign-in. Registration supports Google OAuth through Supabase Authentication (when configured) as well as email/password account access. Self-service password recovery via email is not yet implemented—signed-in members can update their password in Account Settings (/app/settings). DEVBUILD has no mandatory university or institutional affiliation requirement.',
  },
  {
    slug: 'authentication-and-onboarding',
    title: 'Authentication and Mandatory Onboarding',
    category: 'Authentication & Onboarding',
    content:
      'After signing up, every new member must complete mandatory onboarding before accessing protected community features. Onboarding collects personal identity (full name, display name, photo, location, bio), optional institutional or independent background, technical skills with proficiency levels, and collaboration preferences plus explicit acceptance of the Terms of Service, Privacy Policy, and Community Guidelines. Profile activation is enforced on the server and via database Row Level Security.',
  },
  {
    slug: 'user-profiles',
    title: 'User Profiles and Privacy Controls',
    category: 'Profiles & Roles',
    content:
      'Active members have individual developer profiles containing display name, biography, optional location, optional institution or independent status, specialisation, experience level, skills (distinguishing practical experience from actively learning), availability, and optional links (GitHub, LinkedIn, portfolio). Profiles are visible only to authenticated, active DEVBUILD members—never to unauthenticated visitors. Members can control visibility of location, institution, links, and direct message permissions in Settings.',
  },
  {
    slug: 'membership-requirements',
    title: 'Membership Requirements and Account States',
    category: 'Profiles & Roles',
    content:
      'Accounts progress through defined server-enforced states: registered, onboarding_incomplete, active, suspended, and deactivated. Only active members can browse the member directory, access private project workspaces, send messages, or apply to projects. Suspended or deactivated accounts lose normal member access.',
  },
  {
    slug: 'member-roles',
    title: 'Platform and Project Member Roles',
    category: 'Profiles & Roles',
    content:
      'Platform-level roles are member, moderator, admin, and super_admin (only a Super Administrator can grant or revoke Super Administrator privileges). Within individual projects, teams use practical roles such as Project Owner, Project Manager, Developer, Designer, and Collaborator. A member may hold different roles across different projects.',
  },
  {
    slug: 'project-creation',
    title: 'Project Creation',
    category: 'Projects & Teams',
    content:
      'Active members can publish new software projects from /app/projects/create. Owners provide the project title, summary, detailed description, problem statement, objectives, category, difficulty level, required skills, technology stack, expected team size, required roles, estimated duration, recruitment status, and visibility (members_only or public_summary).',
  },
  {
    slug: 'project-discovery',
    title: 'Project Discovery',
    category: 'Projects & Teams',
    content:
      'Active members can browse projects at /app/projects and search or filter by keywords, category, required skills, difficulty level, and recruitment status. Members can inspect project details and bookmark projects they want to revisit.',
  },
  {
    slug: 'team-formation',
    title: 'Team Formation',
    category: 'Projects & Teams',
    content:
      'Project owners review applications, assign practical project roles, manage team capacity, and pause or close recruitment. When an applicant is accepted, DEVBUILD automatically creates the project membership record and grants access to the project’s private workspace and dedicated project chat.',
  },
  {
    slug: 'project-applications-and-invitations',
    title: 'Project Applications and Membership Status',
    category: 'Projects & Teams',
    content:
      'Members apply to open projects with their relevant skills, experience, preferred role, and reason for applying. Application statuses are pending, accepted, declined, and withdrawn. Project owners and leads can accept or decline applications directly inside the project workspace.',
  },
  {
    slug: 'project-workspaces',
    title: 'Project Workspaces',
    category: 'Workspaces',
    content:
      'Every project has a private workspace accessible strictly to authorised project members at /app/projects/[slug]/workspace. Workspace sections include Overview, Team Members, Tasks, Milestones, Project Chat, GitHub Repository & Activity, Progress Updates, Code Reviews, and Project Settings.',
  },
  {
    slug: 'tasks-and-milestones',
    title: 'Tasks and Milestones',
    category: 'Workspaces',
    content:
      'Teams can create, assign, and track tasks in both Kanban board and list views using statuses Backlog, To Do, In Progress, In Review, and Completed, with priorities Low, Medium, High, and Urgent, due dates, and milestone links. Milestones track target dates and task completion progress.',
  },
  {
    slug: 'github-account-connection',
    title: 'Connecting a GitHub Account',
    category: 'GitHub Integration',
    content:
      'Members can securely connect or disconnect their GitHub account in Account Settings (/app/settings) via GitHub OAuth when APP_URL, GITHUB_CLIENT_ID, and GITHUB_CLIENT_SECRET are configured on the server. OAuth tokens are encrypted server-side using AES-256-GCM and are never exposed to the browser, local storage, or public database queries.',
  },
  {
    slug: 'repository-creation-and-connection',
    title: 'GitHub Repository Creation and Connection',
    category: 'GitHub Integration',
    content:
      'Inside a project workspace’s GitHub tab, authorised project owners or leads with a connected GitHub account can create a new GitHub repository (under their personal account or the configured DEVBUILD GitHub Organisation) or connect an existing repository they can access. Each DEVBUILD project links to one primary GitHub repository, and duplicate repository links are blocked.',
  },
  {
    slug: 'github-team-permissions',
    title: 'GitHub Team Access and Permissions',
    category: 'GitHub Integration',
    content:
      'Being a member of a DEVBUILD project does NOT automatically grant access to its GitHub repository. Project owners or leads can send a real GitHub collaborator invitation (with pull, triage, push, or maintain permissions) from the workspace GitHub tab. The invited member must accept the invitation on GitHub before gaining access. Owners can also revoke collaborator access from the same panel.',
  },
  {
    slug: 'pull-requests-and-reviews',
    title: 'Pull Requests and Code Reviews',
    category: 'GitHub Integration',
    content:
      'When a GitHub repository is connected, DEVBUILD displays live repository metadata, branches, recent commits, pull requests (title, author, status, source/target branch, and direct GitHub link), issues, releases, and webhook activity inside the workspace. DEVBUILD does not provide a built-in code editor; actual code edits, commits, branches, and PR approvals happen on GitHub.',
  },
  {
    slug: 'contribution-tracking',
    title: 'Contribution Activity Overview',
    category: 'GitHub Integration',
    content:
      'The workspace GitHub tab provides a contribution activity overview based on recent commits and pull requests. DEVBUILD never ranks or scores members by commit count alone—designers, product managers, strategists, QA testers, and coordinators contribute vital work that may not appear as code commits.',
  },
  {
    slug: 'showcase-submission-and-approval',
    title: 'Showcase Submission and Approval',
    category: 'Showcase',
    content:
      'Completed project teams can submit their build to the public Project Showcase (/showcase) with title, description, problem solved, tech stack, repository link, live link, completion date, and approved contributor display names and roles. Only moderator-approved entries appear publicly at /showcase/[slug], and private member emails or full profiles are never exposed.',
  },
  {
    slug: 'messaging-and-discussions',
    title: 'Messaging and Project Discussions',
    category: 'Communication',
    content:
      'DEVBUILD separates private direct messages (1-to-1 with read receipts, archive, block, and report), group rooms, and dedicated private project chats inside /app/messages. Removing a member from a project revokes their access to the private project chat. Notifications cover applications, team membership, tasks, messages, showcase updates, and moderation notices.',
  },
  {
    slug: 'account-settings',
    title: 'Account Settings and Preferences',
    category: 'Account & Safety',
    content:
      'At /app/settings, active members can control profile visibility (location, institution, links), set direct messaging permissions (everyone or accepted connections only), connect or disconnect their GitHub account, update their password, or deactivate their account. Notification preferences are managed at /app/notifications.',
  },
  {
    slug: 'community-guidelines',
    title: 'Community Guidelines',
    category: 'Policies & Safety',
    content:
      'Members are expected to communicate respectfully, represent their skills honestly, honour team commitments, respect intellectual property, avoid harassment or abuse, and never attempt to bypass authentication, onboarding, or workspace permissions. The full guidelines are published at /community-guidelines.',
  },
  {
    slug: 'privacy-and-security-policies',
    title: 'Privacy and Security Protections',
    category: 'Policies & Safety',
    content:
      'Developer profiles, the member directory, private project workspaces, and private messages are strictly restricted to authorised authenticated active members. Sensitive tokens (including GitHub OAuth tokens) remain encrypted server-side. GitHub webhooks are verified via HMAC-SHA256 signatures. Administrative actions are recorded in audit logs.',
  },
  {
    slug: 'frequently-asked-questions',
    title: 'Frequently Asked Questions',
    category: 'General',
    content:
      'Who can join DEVBUILD? Developers, designers, product builders, entrepreneurs, strategists, students, and independent technology enthusiasts. Do I need a university affiliation? No, institutions are completely optional. Who built DEVBUILD? Comr. Divine Ezimchukwu. Is there a built-in code editor? No—GitHub handles code execution, commits, branches, and PR operations.',
  },
  {
    slug: 'known-platform-limitations',
    title: 'Known Platform Limitations',
    category: 'General',
    content:
      'DEVBUILD intentionally does NOT include a built-in code editor, video conferencing, job marketplace, paid subscriptions, payment processing, cryptocurrency/tokens, self-service password reset, or automated member ranking by commit count. GitHub OAuth and live repository syncing require APP_URL, GITHUB_CLIENT_ID, and GITHUB_CLIENT_SECRET to be configured in the server environment. The AI Assistant requires GEMINI_API_KEY on the server. When any integration is unconfigured, DEVBUILD displays an honest status message rather than simulated data.',
  },
];
