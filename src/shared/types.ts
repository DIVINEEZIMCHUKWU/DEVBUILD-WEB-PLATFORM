export type AccountState =
  | 'registered'
  | 'onboarding_incomplete'
  | 'active'
  | 'suspended'
  | 'deactivated';

export type PlatformRole = 'super_admin' | 'admin' | 'moderator' | 'member';

export type SkillProficiency = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';

export type SkillExperienceType = 'practical' | 'learning';

export type ProjectDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export type ProjectRecruitmentStatus = 'open' | 'paused' | 'closed' | 'archived';

export type ProjectVisibility = 'members_only' | 'public_summary';

export type ApplicationStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn';

export type TaskStatus = 'Backlog' | 'To Do' | 'In Progress' | 'In Review' | 'Completed';

export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type ConversationType = 'direct' | 'group' | 'project';

export type CodeReviewStatus = 'open' | 'in_review' | 'resolved';

export type ShowcaseStatus = 'pending' | 'approved' | 'rejected';

export const PROJECT_CATEGORIES = [
  'Web Applications',
  'Mobile Applications',
  'SaaS Products',
  'AI and Machine Learning',
  'Data Science',
  'Cybersecurity',
  'Developer Tools',
  'E-commerce',
  'Education Technology',
  'FinTech',
  'HealthTech',
  'Productivity Applications',
  'Open Source',
  'Other',
] as const;

export const DISCUSSION_CATEGORIES = [
  'General Discussion',
  'Project Ideas',
  'Technical Help',
  'Frontend Development',
  'Backend Development',
  'UI/UX and Product Design',
  'AI and Vibe Coding',
  'Career and Opportunities',
  'Learning Resources',
  'Cybersecurity',
  'Data Science',
  'Project Feedback',
  'Open Source',
  'Other',
] as const;

export const PROJECT_ROLES = [
  'Project Owner',
  'Project Manager',
  'Frontend Developer',
  'Backend Developer',
  'Product Designer',
  'Vibe-Coder',
  'QA Engineer',
  'Database Engineer',
  'DevOps Engineer',
  'Other',
] as const;

export const AVAILABILITY_OPTIONS = [
  '5-10 hrs/week',
  '10-20 hrs/week',
  '20-30 hrs/week',
  'Full-time (30+ hrs/week)',
  'Weekends only',
  'Flexible',
] as const;

export const EXPERIENCE_LEVELS = [
  'Aspiring / Student',
  'Junior (0-2 years)',
  'Mid-level (2-5 years)',
  'Senior (5+ years)',
  'Lead / Architect',
] as const;

export const COLLABORATION_ARRANGEMENTS = [
  'Remote async',
  'Remote synchronous sprints',
  'Hybrid / local meetups',
  'Open source contribution',
  'Hackathon / short sprint',
] as const;

export const CURRENT_POLICY_VERSIONS = {
  terms: '2026-12-01',
  privacy: '2026-12-01',
  guidelines: '2026-12-01',
} as const;

export type PolicyType = keyof typeof CURRENT_POLICY_VERSIONS;

export interface AuthenticatedUser {
  id: string;
  email: string;
  accountState: AccountState;
  role: PlatformRole;
  authProvider: 'google' | 'email';
  onboardingStep: number;
  profile: UserProfile | null;
}

export interface UserProfile {
  userId: string;
  username: string;
  fullName: string;
  displayName: string;
  avatarUrl: string | null;
  country: string;
  city: string;
  bio: string;
  isIndependent: boolean;
  institutionId: string | null;
  institutionName: string | null;
  programmeId: string | null;
  programmeName: string | null;
  academicLevel: string;
  experienceLevel: string;
  specialisation: string;
  areasOfInterest: string[];
  githubUrl: string;
  linkedinUrl: string;
  portfolioUrl: string;
  preferredCategories: string[];
  availability: string;
  collaborationArrangement: string;
  projectIntent: 'join' | 'lead' | 'both';
  professionalInterests: string[];
  institutionVerified: boolean;
  verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected';
  showLocation: boolean;
  showInstitution: boolean;
  showLinks: boolean;
  allowDirectMessages: 'everyone' | 'connections_only';
  skills?: UserSkill[];
  achievements?: string[];
  createdAt: string;
}

export interface UserSkill {
  skillId: string;
  skillName: string;
  categoryName: string;
  proficiency: SkillProficiency;
  experienceType: SkillExperienceType;
}

export interface SkillCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
}

export interface SkillItem {
  id: string;
  categoryId: string;
  categoryName?: string;
  name: string;
  slug: string;
  isActive: boolean;
}

export interface Institution {
  id: string;
  name: string;
  shortCode: string;
  country: string;
  verificationDomain: string | null;
  verificationMethod: 'email_domain' | 'admin_assisted';
  isActive: boolean;
}

export interface Programme {
  id: string;
  institutionId: string;
  name: string;
  degreeType: string;
  isActive: boolean;
}

export interface ProjectSummary {
  id: string;
  slug: string;
  title: string;
  summary: string;
  category: string;
  difficulty: ProjectDifficulty;
  expectedTeamSize: number;
  memberCount: number;
  estimatedDuration: string;
  recruitmentStatus: ProjectRecruitmentStatus;
  visibility: ProjectVisibility;
  isFeatured: boolean;
  isCompleted: boolean;
  ownerId: string;
  ownerName: string;
  ownerUsername: string;
  skills: string[];
  techStack: string[];
  requiredRoles: string[];
  isBookmarked?: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  linkUrl: string;
  isRead: boolean;
  createdAt: string;
}
