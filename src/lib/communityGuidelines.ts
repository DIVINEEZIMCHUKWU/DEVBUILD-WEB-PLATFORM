export interface GuidelineSection {
  id: string;
  number: number;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

export const COMMUNITY_GUIDELINES_SECTIONS: GuidelineSection[] = [
  {
    id: 'respect-and-conduct',
    number: 1,
    title: 'Respect and Professional Conduct',
    paragraphs: [
      'DevBuild is built for collaborative software engineering and mutual growth. Every member is expected to communicate with respect, patience, and professionalism across profiles, discussions, code reviews, project workspaces, and messages.',
      'Constructive disagreement about architecture, design, or technical trade-offs is welcome—personal attacks, insults, intimidation, harassment, hate speech, or discriminatory remarks are strictly prohibited.',
    ],
    bullets: [
      'Critique code, designs, and ideas objectively rather than attacking individuals.',
      'Welcome beginners, students, and career-switchers alongside experienced engineers.',
      'Avoid condescending tone, gatekeeping, or dismissive responses in technical threads.',
    ],
  },
  {
    id: 'authentic-identity',
    number: 2,
    title: 'Authentic Identity and Profiles',
    paragraphs: [
      'Trust makes remote collaboration possible. Members must represent themselves accurately during onboarding and throughout their participation on DevBuild.',
      'Do not impersonate another person, fabricate institutional affiliation, misrepresent completed work, or maintain duplicate accounts to circumvent moderation decisions.',
    ],
    bullets: [
      'Use your real name or a consistent professional display name.',
      'List skills honestly and distinguish practical experience from technologies you are actively learning.',
      'Keep institutional details optional and truthful—independent builders are equally valued.',
    ],
  },
  {
    id: 'inclusive-community',
    number: 3,
    title: 'Inclusive and Institution-Independent Community',
    paragraphs: [
      'DevBuild is an independent engineering community open to builders regardless of background, location, discipline, academic status, or employer.',
      'No university, company, or organisation is mandatory for membership, and members must not exclude others from discussions or opportunities based on protected characteristics or lack of institutional affiliation.',
    ],
  },
  {
    id: 'constructive-collaboration',
    number: 4,
    title: 'Constructive Team Collaboration',
    paragraphs: [
      'Joining a project team represents a commitment to fellow builders. Communicate availability clearly, honour agreed task deadlines where possible, and notify teammates promptly if priorities or schedules shift.',
      'Project owners should define clear goals, expectations, roles, and fair credit for contributors from the start of each project.',
    ],
    bullets: [
      'Document decisions and progress inside the project workspace.',
      'Respect assigned project roles and review workflows.',
      'Attribute contributions transparently when submitting completed projects to the showcase.',
    ],
  },
  {
    id: 'technical-discussions',
    number: 5,
    title: 'Quality Technical Discussions',
    paragraphs: [
      'Community discussions exist to exchange knowledge, troubleshoot real problems, explore project ideas, and share learning resources. Post in the most relevant category and provide clear context so others can help effectively.',
      'Before opening a new thread, check whether a similar question has already been addressed. Avoid low-effort spam, repetitive promotional links, or off-topic posts.',
    ],
  },
  {
    id: 'peer-code-reviews',
    number: 6,
    title: 'Responsible Peer Code Reviews',
    paragraphs: [
      'Code reviews are a cornerstone of learning together on DevBuild. Reviewers should offer specific, actionable, and kind feedback grounded in correctness, maintainability, security, and clarity.',
      'Authors submitting code for review should share clear context, highlight specific areas where feedback is needed, and avoid posting confidential credentials or proprietary employer code.',
    ],
  },
  {
    id: 'messaging-etiquette',
    number: 7,
    title: 'Messaging Privacy and Etiquette',
    paragraphs: [
      'Direct messages, group conversations, and private project chats are designed for genuine collaboration. Unsolicited mass messaging, cold promotional spam, persistent unwanted contact, and harassment are prohibited.',
      'Respect each member’s direct messaging preferences and immediately cease contact if someone declines a connection or asks not to be messaged.',
    ],
  },
  {
    id: 'privacy-and-confidentiality',
    number: 8,
    title: 'Privacy and Data Protection',
    paragraphs: [
      'Developer profiles, the member directory, private workspaces, and conversations are restricted strictly to authenticated, active DevBuild members and authorised participants.',
      'Do not scrape member information, redistribute private conversations outside their intended room, or publicly post another member’s personal contact details without explicit consent.',
    ],
  },
  {
    id: 'intellectual-property',
    number: 9,
    title: 'Intellectual Property and Attribution',
    paragraphs: [
      'Teams and individual creators retain ownership of their code, designs, and original work. Only share repositories, assets, or documentation that you own or have explicit permission to contribute.',
      'Respect open-source licenses, cite third-party libraries or design inspirations properly, and never claim another contributor’s work as your own on profiles or showcase submissions.',
    ],
  },
  {
    id: 'security-and-integrity',
    number: 10,
    title: 'Platform Security and Integrity',
    paragraphs: [
      'Protecting DevBuild’s infrastructure and members is a shared responsibility. Do not attempt to bypass mandatory onboarding, escalate privileges, probe private workspaces, exploit vulnerabilities, upload malicious files, or disrupt platform availability.',
      'Never commit or share API keys, passwords, service-role tokens, or sensitive credentials in project tasks, code review requests, discussions, or chats.',
    ],
  },
  {
    id: 'showcase-standards',
    number: 11,
    title: 'Project Showcase Standards',
    paragraphs: [
      'The public Project Showcase celebrates real, completed software products built on DevBuild. Submissions must accurately describe the problem solved, technology stack, completion status, and each contributor’s approved role.',
      'Placeholder projects, misleading claims, broken links presented as finished products, or entries containing unapproved personal contact information will be rejected by moderators.',
    ],
  },
  {
    id: 'prohibited-content',
    number: 12,
    title: 'Prohibited Content and Behaviour',
    paragraphs: [
      'The following content and actions are never permitted on DevBuild:',
    ],
    bullets: [
      'Harassment, bullying, hate speech, threats, or targeted abuse.',
      'Malware, phishing links, credential theft, or illegal activity.',
      'Explicitly sexual, violent, or otherwise inappropriate media.',
      'Fraudulent schemes, impersonation, or deceptive recruitment posts.',
      'Automated scraping, spam bots, or deliberate abuse of platform APIs.',
    ],
  },
  {
    id: 'reporting-and-enforcement',
    number: 13,
    title: 'Reporting, Moderation, and Enforcement',
    paragraphs: [
      'Members who witness or experience a violation should use the built-in reporting controls rather than engaging in public disputes. Reports are reviewed by authorised moderators and administrators.',
      'Private messages are never treated as publicly accessible administrator content. Administrative access to reported message content is strictly restricted, justified by a safety concern, and recorded in platform audit logs.',
    ],
    bullets: [
      'Depending on severity and history, enforcement may include a warning, content removal, temporary suspension, or permanent account deactivation.',
      'Moderation decisions and sensitive administrative actions are logged for accountability.',
    ],
  },
  {
    id: 'final-responsibility',
    number: 14,
    title: 'Final Responsibility',
    paragraphs: [
      'Guidelines evolve as DevBuild grows. Updated versions are clearly dated and versioned; continued access to protected community features may require reviewing and accepting the latest policy version.',
      'Ultimately, every member shapes the standard of DevBuild. Build thoughtfully, communicate clearly, protect each other’s privacy, and leave every team stronger than you found it.',
    ],
  },
];
