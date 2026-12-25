import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, ExternalLink, GitBranch, Layers, ShieldCheck, Users } from 'lucide-react';
import { PublicLayout } from '../components/Layouts';
import { apiFetch } from '../client/api';
import { useAuth } from '../client/AuthContext';
import { EmptyState, LoadingSkeleton } from '../components/ui';
import { CURRENT_POLICY_VERSIONS, PROJECT_CATEGORIES } from '../shared/types';
import { COMMUNITY_GUIDELINES_SECTIONS } from '../lib/communityGuidelines';

interface PublicProject {
  id: string;
  slug: string;
  title: string;
  summary: string;
  category: string;
  difficulty: string;
  expected_team_size: number;
  member_count: number;
  estimated_duration: string;
  recruitment_status: string;
  skills: string[];
}

interface PublicShowcaseEntry {
  id: string;
  slug: string;
  title: string;
  description: string;
  problemSolved: string;
  category: string;
  techStack: string[];
  images: string[];
  githubUrl: string;
  liveUrl: string;
  completionDate: string;
  isFeatured: boolean;
  contributors: Array<{ display_name: string; contribution_role: string }>;
}

const faqs = [
  {
    q: 'Who can join DEVBUILD?',
    a: 'DEVBUILD is open to software developers, frontend, backend, full-stack, and mobile engineers, UI/UX and product designers, product and project managers, AI builders, data analysts, digital strategists, entrepreneurs, students, and independent builders worldwide.',
  },
  {
    q: 'Do I need to belong to a university or institution to join?',
    a: 'No. DEVBUILD is completely independent. Anyone who meets the registration requirements can join as an independent builder, or optionally list an institution if they wish.',
  },
  {
    q: 'How does the GitHub integration work?',
    a: 'Members connect their GitHub account via OAuth with server-side encrypted token storage. Project owners can create a new repository or link an existing repository (one primary repository per project), track live branches, commits, pull requests, issues, and releases, and send real GitHub collaborator invitations.',
  },
  {
    q: 'Are developer profiles visible to the public internet?',
    a: 'No. Developer profiles, the member directory, private project workspaces, and conversations are strictly restricted to authenticated, active DEVBUILD members.',
  },
];

function EditorialPhoto({
  src,
  alt,
  caption,
  aspectClass = 'aspect-[4/3]',
  positionClass = 'object-center',
  className = '',
  priority = false,
}: {
  src: string;
  alt: string;
  caption?: string;
  aspectClass?: string;
  positionClass?: string;
  className?: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className={`overflow-hidden rounded-2xl border border-[#E4E7EC] bg-[#F4F6F9] ${className}`}>
      <div className={`${aspectClass} w-full overflow-hidden bg-gradient-to-br from-[#F4F6F9] to-[#E4E7EC]`}>
        {!failed ? (
          <img
            src={src}
            alt={alt}
            width={1200}
            height={900}
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            onError={() => setFailed(true)}
            className={`w-full h-full object-cover ${positionClass}`}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center p-6 text-center">
            <span className="text-xs font-medium text-[#5B6472]">{alt}</span>
          </div>
        )}
      </div>
      {caption && (
        <figcaption className="px-4 py-2.5 text-xs text-[#5B6472] bg-white border-t border-[#E4E7EC]">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

export function LandingPage() {
  const { user } = useAuth();
  const [featuredProjects, setFeaturedProjects] = useState<PublicProject[]>([]);
  const [showcaseEntries, setShowcaseEntries] = useState<PublicShowcaseEntry[]>([]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    apiFetch<{ projects: PublicProject[] }>('/api/public/projects')
      .then((d) => setFeaturedProjects(d.projects.slice(0, 3)))
      .catch(() => {});
    apiFetch<{ entries: PublicShowcaseEntry[] }>('/api/public/showcase')
      .then((d) => setShowcaseEntries(d.entries.slice(0, 3)))
      .catch(() => {});
  }, []);

  const primaryCta = user?.accountState === 'active' ? '/app/dashboard' : user ? '/onboarding' : '/auth/sign-in';
  const secondaryCta = user?.accountState === 'active' ? '/app/projects' : '/showcase';

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="border-b border-[#E4E7EC] bg-gradient-to-b from-[#FFFFFF] to-[#F4F6F9]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#E86C17] mb-4">
              DEVBUILD Collaboration Ecosystem
            </p>
            <h1 className="text-[clamp(2.4rem,4.4vw,3.8rem)] font-extrabold tracking-tight text-[#0F141C] leading-[1.06] text-balance">
              Build together. Learn together. Ship real products.
            </h1>
            <p className="mt-6 text-base sm:text-lg text-[#5B6472] max-w-xl leading-relaxed">
              DEVBUILD connects developers, designers, product builders, entrepreneurs, and strategists to form real
              teams, manage structured workspaces, track development through GitHub, and showcase completed work.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3.5">
              <Link
                to={primaryCta}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg transition-colors whitespace-nowrap"
              >
                <span>{user?.accountState === 'active' ? 'Open Dashboard' : 'Join DEVBUILD'}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to={secondaryCta}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#0F141C] bg-white border border-[#E4E7EC] hover:border-[#0F141C]/30 hover:bg-[#F4F6F9] rounded-lg transition-colors whitespace-nowrap"
              >
                <span>Explore Projects</span>
              </Link>
            </div>
            <p className="mt-8 text-xs text-[#5B6472]">
              Independent &amp; open globally · GitHub-centered workflow · Privacy-first member access
            </p>
          </div>

          <div className="lg:col-span-6">
            <EditorialPhoto
              src="/images/img_8.jpg"
              alt="Developers and product builders collaborating around laptops on real software"
              aspectClass="aspect-[4/3]"
              positionClass="object-center"
              priority
              className="shadow-[0_20px_48px_rgba(15,20,28,0.08)]"
            />
          </div>
        </div>
      </section>

      {/* How DEVBUILD Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-24">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1652C8]">How DEVBUILD Works</p>
          <h2 className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#0F141C]">
            Structured execution from first idea to shipped product
          </h2>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              num: '01',
              title: 'Create your profile',
              desc: 'Complete onboarding with your primary role, practical skills, experience level, and collaboration interests.',
              icon: Users,
            },
            {
              num: '02',
              title: 'Discover people & projects',
              desc: 'Browse open projects, apply with your relevant skills, or invite complementary builders onto your team.',
              icon: Layers,
            },
            {
              num: '03',
              title: 'Coordinate & build on GitHub',
              desc: 'Run tasks, milestones, and team chat inside your workspace while connecting one primary GitHub repository.',
              icon: GitBranch,
            },
            {
              num: '04',
              title: 'Showcase completed work',
              desc: 'Submit shipped products for approval so approved entries appear publicly with contributor roles and links.',
              icon: ShieldCheck,
            },
          ].map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.num} className="devbuild-panel devbuild-panel-hover p-6 flex flex-col">
                <div className="flex items-center justify-between mb-5">
                  <span className="font-mono text-xs font-semibold text-[#E86C17] tabular-nums">{step.num}</span>
                  <Icon className="w-5 h-5 text-[#1652C8]" />
                </div>
                <h3 className="text-base font-bold text-[#0F141C]">{step.title}</h3>
                <p className="mt-2 text-sm text-[#5B6472] leading-relaxed">{step.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Project Collaboration Section */}
      <section className="bg-[#F4F6F9] border-y border-[#E4E7EC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#E86C17]">Project Collaboration</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F141C]">
              Every team gets a focused, private workspace
            </h2>
            <p className="text-sm sm:text-base text-[#5B6472] leading-relaxed">
              Once a member is accepted onto a project, they gain authorized access to the project overview, tasks,
              milestones, team roster, private project chat, and connected GitHub workflow — keeping accountability clear
              without unnecessary clutter or social noise.
            </p>
            <ul className="space-y-2.5 text-sm text-[#0F141C]">
              {[
                'Practical project roles: Owner, Project Manager, Developer, Designer, Collaborator',
                'Kanban and list task tracking tied directly to target milestones',
                'Participant-only direct messages and private team conversations',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#1652C8] mt-0.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 gap-4">
            <EditorialPhoto
              src="/images/img_1.jpg"
              alt="Developers pairing on software architecture"
              aspectClass="aspect-[4/5]"
            />
            <EditorialPhoto
              src="/images/img_3.jpg"
              alt="Product and engineering collaborators working across laptops"
              aspectClass="aspect-[4/5]"
              className="mt-8"
            />
          </div>
        </div>
      </section>

      {/* GitHub Integration Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-5 order-2 lg:order-1">
          <div className="bg-[#0F141C] text-white rounded-2xl p-6 sm:p-8 space-y-5 border border-[#1B2432]">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-2.5">
                <GitBranch className="w-5 h-5 text-[#E86C17]" />
                <span className="text-sm font-semibold">Workspace GitHub Sync</span>
              </div>
              <span className="text-[11px] text-white/60">OAuth + Webhooks</span>
            </div>
            <div className="space-y-3 text-xs">
              {[
                ['Repository Ownership', 'Creator personal account or DEVBUILD organization'],
                ['Live Development Feed', 'Branches, commits, pull requests, issues, and releases'],
                ['Collaborator Access', 'Real GitHub invitations — accept on GitHub to gain access'],
                ['Contribution Evidence', 'Activity overview without commit-count developer rankings'],
              ].map(([k, v]) => (
                <div key={k} className="p-3 rounded-xl bg-white/5 border border-white/10">
                  <p className="font-semibold text-white">{k}</p>
                  <p className="text-white/70 mt-0.5">{v}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 order-1 lg:order-2 space-y-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1652C8]">GitHub Integration</p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F141C]">
            Real GitHub workflows, built directly into your project workspace
          </h2>
          <p className="text-sm sm:text-base text-[#5B6472] leading-relaxed">
            GitHub remains the source of truth for code, branches, commits, and pull requests. DEVBUILD coordinates your
            team around it — with encrypted server-side OAuth tokens, one primary repository per project, webhook-driven
            activity timelines, and explicit collaborator access controls.
          </p>
          <div className="pt-2">
            <Link
              to={primaryCta}
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#1652C8] hover:underline"
            >
              <span>Connect GitHub inside your workspace</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Approved Showcase Selection */}
      <section className="bg-[#F4F6F9] border-y border-[#E4E7EC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-24">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#E86C17]">Public Showcase</p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#0F141C]">
                Approved completed products
              </h2>
            </div>
            <Link to="/showcase" className="text-sm font-semibold text-[#1652C8] hover:underline whitespace-nowrap">
              View full showcase →
            </Link>
          </div>

          {showcaseEntries.length === 0 && featuredProjects.length === 0 ? (
            <div className="mt-8 bg-white border border-[#E4E7EC] rounded-2xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-[#0F141C]">No showcase entries published yet</h3>
                <p className="mt-1 text-sm text-[#5B6472]">
                  Only real, moderator-approved completed builds appear here. Join DEVBUILD to launch a project and
                  submit your team&apos;s work when finished.
                </p>
              </div>
              <Link
                to="/auth/sign-in"
                className="px-4 py-2 text-sm font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg whitespace-nowrap"
              >
                Join DEVBUILD
              </Link>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {showcaseEntries.map((entry) => (
                <Link
                  key={entry.id}
                  to={`/showcase/${entry.slug}`}
                  className="devbuild-panel devbuild-panel-hover p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-[#5B6472]">
                      <span>{entry.category}</span>
                      <span className="text-[#E86C17] font-semibold">Approved</span>
                    </div>
                    <h3 className="mt-2.5 text-lg font-bold text-[#0F141C]">{entry.title}</h3>
                    <p className="mt-2 text-sm text-[#5B6472] line-clamp-3">{entry.description}</p>
                  </div>
                  <div className="mt-5 pt-4 border-t border-[#E4E7EC] text-xs text-[#5B6472]">
                    {entry.techStack.slice(0, 4).join(' · ')}
                  </div>
                </Link>
              ))}
              {featuredProjects.map((p) => (
                <div key={p.id} className="devbuild-panel p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between text-xs text-[#5B6472]">
                      <span>{p.category}</span>
                      <span>{p.difficulty}</span>
                    </div>
                    <h3 className="mt-2.5 text-lg font-bold text-[#0F141C]">{p.title}</h3>
                    <p className="mt-2 text-sm text-[#5B6472] line-clamp-3">{p.summary}</p>
                  </div>
                  <div className="mt-5 pt-4 border-t border-[#E4E7EC] flex items-center justify-between text-xs">
                    <span className="text-[#5B6472] tabular-nums">
                      {p.member_count}/{p.expected_team_size} members
                    </span>
                    <Link to="/auth/sign-in" className="font-semibold text-[#1652C8] hover:underline">
                      Sign in to apply
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Compact FAQ */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
        <div className="text-center mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1652C8]">Questions</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#0F141C]">
            How DEVBUILD fits your workflow
          </h2>
        </div>
        <div className="space-y-3">
          {faqs.map((f, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={f.q} className="bg-white border border-[#E4E7EC] rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4"
                >
                  <span className="text-sm font-semibold text-[#0F141C]">{f.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#5B6472] shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isOpen && <div className="px-6 pb-5 text-sm text-[#5B6472] leading-relaxed">{f.a}</div>}
              </div>
            );
          })}
        </div>
      </section>

      {/* Final CTA */}
      <section className="bg-[#0F141C] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Build together. Learn together. Ship real products.
            </h2>
            <p className="mt-2 text-sm text-white/70 max-w-xl">
              Join DEVBUILD to meet capable collaborators, organize your project workspace, and ship work that lasts.
            </p>
          </div>
          <Link
            to={primaryCta}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg transition-colors whitespace-nowrap"
          >
            <span>{user?.accountState === 'active' ? 'Open Dashboard' : 'Join DEVBUILD'}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

    </PublicLayout>
  );
}

export function AboutPage() {
  return (
    <PublicLayout>
      {/* Hero */}
      <section className="border-b border-[#E4E7EC] bg-gradient-to-b from-[#FFFFFF] to-[#F4F6F9]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#E86C17]">About DEVBUILD</p>
            <h1 className="mt-2.5 text-[clamp(2.25rem,4vw,3.5rem)] font-extrabold tracking-tight text-[#0F141C] leading-[1.08]">
              Built to turn ideas into real shipped products.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-[#5B6472] leading-relaxed">
              DEVBUILD is a collaborative ecosystem where developers, designers, product builders, entrepreneurs,
              strategists, and technology-minded individuals connect, form teams, develop real projects, and showcase
              completed work.
            </p>
          </div>

          <div className="lg:col-span-6">
            <EditorialPhoto
              src="/images/img_8.jpg"
              alt="Builders collaborating together around laptops"
              aspectClass="aspect-[4/3]"
              className="shadow-[0_18px_40px_rgba(15,20,28,0.08)]"
            />
          </div>
        </div>
      </section>

      {/* Why It Exists & Problem Solved */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="devbuild-panel p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1652C8]">Why DEVBUILD Exists</p>
            <h2 className="mt-2 text-2xl font-bold text-[#0F141C]">
              Moving beyond solo learning and endless discussion
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#5B6472] leading-relaxed">
              Many builders spend months taking tutorials or discussing ideas without ever completing a product with a
              team. Real-world software development requires scoping work together, dividing responsibilities, reviewing
              pull requests, maintaining accountability, and shipping consistently.
            </p>
          </div>

          <div className="devbuild-panel p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#E86C17]">The Problem It Solves</p>
            <h2 className="mt-2 text-2xl font-bold text-[#0F141C]">
              One calm place for team formation and execution
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#5B6472] leading-relaxed">
              Instead of scattering project planning, member discovery, communication, and GitHub tracking across
              disconnected chats and social feeds, DEVBUILD keeps collaboration structured around five core activities:
              discovering people and projects, forming teams, executing work, tracking GitHub activity, and showcasing
              completed products.
            </p>
          </div>
        </div>
      </section>

      {/* How Collaboration & GitHub Work */}
      <section className="bg-[#F4F6F9] border-y border-[#E4E7EC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1652C8]">Real-World Workflow</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F141C]">
              Collaboration built around GitHub, not a replacement for it
            </h2>
            <p className="text-sm sm:text-base text-[#5B6472] leading-relaxed">
              DEVBUILD connects directly to GitHub so code, branches, commits, pull requests, issues, and releases stay
              in the industry-standard environment developers already use. Project owners manage team roles in DEVBUILD
              and grant real GitHub repository permissions separately through GitHub invitations.
            </p>
            <p className="text-sm sm:text-base text-[#5B6472] leading-relaxed">
              Contribution overviews show development activity as factual evidence without ranking members by commit
              count — recognizing that design, strategy, product thinking, and coordination are equally vital to
              shipping quality software.
            </p>
          </div>

          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <EditorialPhoto
              src="/images/img_4.jpg"
              alt="Team reviewing software design and architecture"
              aspectClass="aspect-[4/3]"
            />
            <EditorialPhoto
              src="/images/img_7.jpg"
              alt="Developers collaborating on backend and infrastructure workflows"
              aspectClass="aspect-[4/3]"
            />
          </div>
        </div>
      </section>

      {/* Who Should Use It */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-5">
          <EditorialPhoto
            src="/images/img_6.jpg"
            alt="Independent professionals and builders discussing projects"
            aspectClass="aspect-[4/3]"
          />
        </div>
        <div className="lg:col-span-7 space-y-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#E86C17]">Who Should Use DEVBUILD</p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F141C]">
            Independent and open across technical and product roles
          </h2>
          <p className="text-sm sm:text-base text-[#5B6472] leading-relaxed">
            Anyone who meets DEVBUILD&apos;s registration requirements can join — no institutional affiliation required.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-[#0F141C]">
            {[
              'Software, Frontend & Backend Developers',
              'Full-Stack & Mobile Developers',
              'UI/UX & Product Designers',
              'Product & Project Managers',
              'AI Builders & Data Analysts',
              'Digital Strategists & Entrepreneurs',
            ].map((role) => (
              <div key={role} className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#1652C8] shrink-0 mt-0.5" />
                <span>{role}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Official Platform Builder Section (exact name, zero invented titles/awards) */}
      <section className="bg-[#F4F6F9] border-t border-[#E4E7EC]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16">
          <div className="bg-white border border-[#E4E7EC] rounded-2xl p-8 sm:p-10 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1652C8]">Platform Builder</p>
            <h2 className="text-2xl font-bold text-[#0F141C]">Comr. Divine Ezimchukwu</h2>
            <p className="text-sm sm:text-base text-[#5B6472] leading-relaxed">
              The official builder and creator of DEVBUILD is <strong>Comr. Divine Ezimchukwu</strong>.
            </p>
            <p className="text-sm text-[#5B6472] leading-relaxed">
              DEVBUILD is guided by one clear philosophy: <strong>Build together. Learn together. Ship real products.</strong>
            </p>
          </div>
        </div>
      </section>

      {/* Closing Banner */}
      <section className="bg-[#0F141C] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight">Build together. Learn together. Ship real products.</h2>
            <p className="mt-2 text-sm text-white/70 max-w-xl">
              Join DEVBUILD to collaborate with capable builders and ship real products.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/auth/sign-in"
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg transition-colors whitespace-nowrap"
            >
              <span>Join DEVBUILD</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/community-guidelines"
              className="inline-flex items-center px-5 py-3 text-sm font-semibold text-white border border-white/25 hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap"
            >
              Community Guidelines
            </Link>
          </div>
        </div>
      </section>

    </PublicLayout>
  );
}

export function PublicShowcasePage() {
  const [entries, setEntries] = useState<PublicShowcaseEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('');

  useEffect(() => {
    setLoading(true);
    const qs = category ? `?category=${encodeURIComponent(category)}` : '';
    apiFetch<{ entries: PublicShowcaseEntry[] }>(`/api/public/showcase${qs}`)
      .then((d) => setEntries(d.entries))
      .catch(() => setEntries([]))
      .finally(() => setLoading(false));
  }, [category]);

  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-[#E5E7EB]">
          <div>
            <p className="text-sm font-semibold text-[#F27A21]">Project Showcase</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#111318]">Completed Software Products</h1>
            <p className="mt-2 text-sm text-[#697386]">
              Moderator-approved builds shipped by DEVBUILD collaboration teams. Publicly viewable without exposing
              private member profiles or personal contact details.
            </p>
          </div>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3.5 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white text-[#111318]"
            aria-label="Filter showcase by category"
          >
            <option value="">All Categories</option>
            {PROJECT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-8">
          {loading ? (
            <LoadingSkeleton rows={3} />
          ) : entries.length === 0 ? (
            <EmptyState
              title="No showcase projects are available yet"
              description="Once DEVBUILD teams complete a project and submit it for moderator approval, verified entries will appear here with shareable detail pages."
              action={
                <Link
                  to="/auth/sign-in"
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
                >
                  Join DEVBUILD to Build
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {entries.map((entry) => (
                <Link
                  key={entry.id}
                  to={`/showcase/${entry.slug}`}
                  className="bg-white border border-[#E5E7EB] hover:border-[#1652C8]/50 rounded-xl overflow-hidden flex flex-col justify-between transition-colors"
                >
                  {entry.images?.[0] && (
                    <img
                      src={entry.images[0]}
                      alt={`${entry.title} screenshot`}
                      loading="lazy"
                      className="w-full h-44 object-cover bg-[#F4F6F9] border-b border-[#E5E7EB]"
                    />
                  )}
                  <div className="p-6 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[#697386]">
                        <span className="truncate">{entry.category}</span>
                        <span className="shrink-0 tabular-nums">{entry.completionDate}</span>
                      </div>
                      <h2 className="mt-2 text-lg font-bold text-[#111318]">{entry.title}</h2>
                      <p className="mt-2 text-sm text-[#697386] line-clamp-3">{entry.description}</p>
                    </div>
                    <div className="mt-5 pt-4 border-t border-[#E5E7EB] text-xs text-[#697386]">
                      {entry.techStack.slice(0, 5).join(' · ')}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}

export function PublicShowcaseDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [entry, setEntry] = useState<PublicShowcaseEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ entry: PublicShowcaseEntry }>(`/api/public/showcase/${slug}`)
      .then((d) => setEntry(d.entry))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <PublicLayout>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <Link to="/showcase" className="text-sm font-medium text-[#1877F2] hover:underline">
          ← Back to Showcase
        </Link>

        {loading ? (
          <div className="mt-6">
            <LoadingSkeleton rows={2} />
          </div>
        ) : error || !entry ? (
          <div className="mt-6">
            <EmptyState title="Showcase entry unavailable" description={error || 'Entry not found.'} />
          </div>
        ) : (
          <article className="mt-6 bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-10">
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#697386]">
              <span>{entry.category}</span>
              <span aria-hidden="true">·</span>
              <span>Completed {entry.completionDate}</span>
              {entry.isFeatured && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#F27A21] font-semibold">Featured</span>
                </>
              )}
            </div>
            <h1 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">{entry.title}</h1>
            <p className="mt-4 text-base text-[#111318] leading-relaxed whitespace-pre-line">{entry.description}</p>

            {entry.images && entry.images.length > 0 && (
              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {entry.images.map((img, idx) => (
                  <img
                    key={`${img}-${idx}`}
                    src={img}
                    alt={`${entry.title} screenshot ${idx + 1}`}
                    loading="lazy"
                    className="w-full h-56 sm:h-64 object-cover rounded-xl border border-[#E5E7EB] bg-[#F4F6F9]"
                  />
                ))}
              </div>
            )}

            <div className="mt-8 pt-6 border-t border-[#E5E7EB]">
              <h2 className="text-sm font-semibold text-[#111318]">Problem Solved</h2>
              <p className="mt-2 text-sm text-[#697386] leading-relaxed whitespace-pre-line">{entry.problemSolved}</p>
            </div>

            <div className="mt-6 pt-6 border-t border-[#E5E7EB]">
              <h2 className="text-sm font-semibold text-[#111318]">Technology Stack</h2>
              <p className="mt-2 text-sm text-[#697386]">{entry.techStack.join(' · ')}</p>
            </div>

            <div className="mt-6 pt-6 border-t border-[#E5E7EB]">
              <h2 className="text-sm font-semibold text-[#111318]">Approved Contributors</h2>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {entry.contributors.map((c, idx) => (
                  <div key={idx} className="p-3 bg-[#F5F7FA] border border-[#E5E7EB] rounded-lg">
                    <div className="text-sm font-semibold text-[#111318]">{c.display_name}</div>
                    <div className="text-xs text-[#697386]">{c.contribution_role}</div>
                  </div>
                ))}
              </div>
            </div>

            {(entry.githubUrl || entry.liveUrl) && (
              <div className="mt-8 pt-6 border-t border-[#E5E7EB] flex flex-wrap gap-3">
                {entry.liveUrl && (
                  <a
                    href={entry.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
                  >
                    <span>Live Application</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
                {entry.githubUrl && (
                  <a
                    href={entry.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#111318] bg-[#F5F7FA] border border-[#E5E7EB] hover:bg-[#E5E7EB] rounded-lg"
                  >
                    <span>GitHub Repository</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
              </div>
            )}
          </article>
        )}
      </div>
    </PublicLayout>
  );
}

export function PolicyPage({ type }: { type: 'terms' | 'privacy' | 'guidelines' }) {
  const titles = {
    terms: 'Terms of Service',
    privacy: 'Privacy Policy',
    guidelines: 'Community Guidelines',
  };

  if (type === 'guidelines') {
    return (
      <PublicLayout>
        <div className="border-b border-[#E5E7EB] bg-[#F5F7FA]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#F27A21]">
              Governance · Version {CURRENT_POLICY_VERSIONS.guidelines}
            </p>
            <h1 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-[#111318]">
              Community Guidelines
            </h1>
            <p className="mt-3 text-sm sm:text-base text-[#697386] max-w-3xl leading-relaxed">
              These standards govern how DEVBUILD members collaborate, review code, communicate, protect privacy, and
              showcase completed work. Acceptance of the current version is recorded during onboarding and whenever
              material updates are published.
            </p>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Sticky Section Navigation */}
          <aside className="lg:col-span-4 xl:col-span-3">
            <nav
              aria-label="Community guidelines sections"
              className="lg:sticky lg:top-24 bg-white border border-[#E5E7EB] rounded-xl p-4"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-[#697386] mb-3 px-2">
                Sections
              </p>
              <ol className="space-y-1 max-h-[60vh] overflow-y-auto text-xs">
                {COMMUNITY_GUIDELINES_SECTIONS.map((s) => (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      className="block px-2 py-1.5 rounded-md text-[#697386] hover:text-[#111318] hover:bg-[#F5F7FA] transition-colors"
                    >
                      <span className="font-mono text-[#1877F2] mr-1.5 tabular-nums">{s.number}.</span>
                      {s.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>

          {/* Main 14-Section Policy Content */}
          <article className="lg:col-span-8 xl:col-span-9 space-y-8">
            {COMMUNITY_GUIDELINES_SECTIONS.map((section) => (
              <section
                key={section.id}
                id={section.id}
                className="scroll-mt-24 bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8"
              >
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-sm font-semibold text-[#F27A21] tabular-nums">
                    {String(section.number).padStart(2, '0')}
                  </span>
                  <h2 className="text-xl font-bold text-[#111318]">{section.title}</h2>
                </div>
                <div className="mt-4 space-y-3 text-sm sm:text-[15px] text-[#697386] leading-relaxed">
                  {section.paragraphs.map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </div>
                {section.bullets && (
                  <ul className="mt-4 space-y-2 text-sm text-[#111318]">
                    {section.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-[#1877F2] shrink-0 mt-0.5" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}

            <div className="bg-[#F5F7FA] border border-[#E5E7EB] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#111318]">Version {CURRENT_POLICY_VERSIONS.guidelines}</p>
                <p className="text-xs text-[#697386] mt-0.5">
                  Recorded on onboarding completion and policy renewals.
                </p>
              </div>
              <Link
                to="/auth/sign-in"
                className="inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg whitespace-nowrap"
              >
                Join DEVBUILD
              </Link>
            </div>
          </article>
        </div>
      </PublicLayout>
    );
  }

  return (
    <PublicLayout>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-14">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#F27A21]">
          Version {CURRENT_POLICY_VERSIONS[type]}
        </p>
        <h1 className="mt-2 text-3xl font-bold text-[#111318]">{titles[type]}</h1>
        <div className="mt-6 space-y-5 text-sm text-[#697386] leading-relaxed">
          {type === 'terms' && (
            <>
              <p>
                By registering for DEVBUILD, you agree to provide accurate identity and technical background
                information, respect intellectual property across project workspaces, and refrain from unauthorised
                access or disruption of platform services.
              </p>
              <p>
                Project owners and contributors retain ownership of their code repositories. DEVBUILD provides
                collaboration tools, messaging, and showcase publishing subject to community moderation rules.
              </p>
              <p>
                DEVBUILD is institution-independent and open to individuals worldwide who complete mandatory
                onboarding and comply with platform policies.
              </p>
            </>
          )}
          {type === 'privacy' && (
            <>
              <p>
                DEVBUILD restricts developer profiles, directory searches, private project workspaces, and direct or
                group conversations strictly to authenticated active members and authorised participants.
              </p>
              <p>
                Public showcase pages display only approved project metadata and explicit contributor display names and
                roles—never private email addresses or personal contact details.
              </p>
              <p>
                Private messages are never treated as publicly accessible content. Administrative access to reported
                messages is strictly limited to safety review and logged for accountability.
              </p>
            </>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
