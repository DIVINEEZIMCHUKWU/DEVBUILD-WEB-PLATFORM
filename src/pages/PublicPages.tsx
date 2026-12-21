import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, ExternalLink, GitBranch, Layers, ShieldCheck, Users } from 'lucide-react';
import { PublicLayout } from '../components/Layouts';
import { DevGuildAssistant } from '../components/DevGuildAssistant';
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
    q: 'Who can join DevBuild?',
    a: 'DevBuild is open to software engineering students, computer science students, frontend/backend/full-stack developers, product designers, AI-assisted builders, QA engineers, DevOps practitioners, data scientists, product managers, technical writers, and independent creators worldwide.',
  },
  {
    q: 'Do I need to belong to a university or institution to join?',
    a: 'No. DevBuild is completely institution-independent. You can join as an independent developer, or optionally list an academic institution or organisation in your profile if you wish.',
  },
  {
    q: 'Why is onboarding mandatory before accessing community features?',
    a: 'Mandatory onboarding ensures every active member has a complete professional identity, technical skill profile, and agreed to the current Community Guidelines before discovering members, applying to projects, or sending messages.',
  },
  {
    q: 'Are developer profiles visible to the public internet?',
    a: 'No. Developer profiles, the member directory, private project workspaces, and conversations are strictly restricted to authenticated, active DevBuild members.',
  },
];

function EditorialPhoto({
  src,
  alt,
  caption,
  aspectClass = 'aspect-[4/3]',
  positionClass = 'object-center',
  className = '',
}: {
  src: string;
  alt: string;
  caption?: string;
  aspectClass?: string;
  positionClass?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className={`overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#F5F7FA] ${className}`}>
      <div className={`${aspectClass} w-full overflow-hidden bg-gradient-to-br from-[#F5F7FA] to-[#E5E7EB]`}>
        {!failed ? (
          <img
            src={src}
            alt={alt}
            loading="lazy"
            onError={() => setFailed(true)}
            className={`w-full h-full object-cover ${positionClass}`}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center p-6 text-center">
            <span className="text-xs font-medium text-[#697386]">{alt}</span>
          </div>
        )}
      </div>
      {caption && (
        <figcaption className="px-4 py-2.5 text-xs text-[#697386] bg-white border-t border-[#E5E7EB]">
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
      .then((d) => setFeaturedProjects(d.projects))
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
      <section className="border-b border-[#E5E7EB] bg-gradient-to-b from-[#FFFFFF] to-[#F5F7FA]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6">
            <p className="text-sm font-semibold text-[#F27A21] tracking-wide mb-3">
              Developer Collaboration &amp; Engineering Community
            </p>
            <h1 className="text-[clamp(2.25rem,4vw,3.5rem)] font-extrabold tracking-tight text-[#111318] leading-[1.08] text-balance">
              Build Better Products. Find Your People. Grow Together.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-[#697386] max-w-2xl leading-relaxed">
              DevBuild brings developers, designers and technology enthusiasts together to share ideas, form teams,
              collaborate on real-world projects and build a stronger professional future.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to={primaryCta}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg transition-colors whitespace-nowrap"
              >
                <span>{user?.accountState === 'active' ? 'Go to Dashboard' : 'Join DevBuild'}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to={secondaryCta}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#111318] bg-white border border-[#E5E7EB] hover:bg-[#F5F7FA] rounded-lg transition-colors whitespace-nowrap"
              >
                <span>Explore Projects</span>
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#697386]">
              <span>Structured Team Workspaces</span>
              <span aria-hidden="true">·</span>
              <span>Peer Code Reviews</span>
              <span aria-hidden="true">·</span>
              <span>Independent &amp; Multi-Institution Network</span>
            </div>
          </div>

          {/* Hero Collaborative Photography + Frosted Workflow Card */}
          <div className="lg:col-span-6 space-y-4">
            <EditorialPhoto
              src="/src/assets/images/img_8.jpg"
              alt="Developers collaborating and discussing software architecture around laptops"
              aspectClass="aspect-[4/3]"
              positionClass="object-center"
              className="shadow-sm"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white/90 backdrop-blur-md border border-[#E5E7EB] rounded-xl p-3.5">
                <p className="text-[11px] font-semibold text-[#1877F2]">01 · Formation</p>
                <p className="mt-1 text-xs font-medium text-[#111318]">Role-based teams across disciplines</p>
              </div>
              <div className="bg-white/90 backdrop-blur-md border border-[#E5E7EB] rounded-xl p-3.5">
                <p className="text-[11px] font-semibold text-[#F27A21]">02 · Delivery</p>
                <p className="mt-1 text-xs font-medium text-[#111318]">Kanban tasks, milestones &amp; team chat</p>
              </div>
              <div className="bg-white/90 backdrop-blur-md border border-[#E5E7EB] rounded-xl p-3.5">
                <p className="text-[11px] font-semibold text-[#15803D]">03 · Proof of Work</p>
                <p className="mt-1 text-xs font-medium text-[#111318]">Peer code reviews &amp; public showcase</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How DevBuild Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold text-[#1877F2]">How DevBuild Works</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
            Move from solo tutorials to shipping software with real teams
          </h2>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              num: '01',
              title: 'Build your engineering profile',
              desc: 'Complete onboarding with your technical skills, proficiency levels, availability, and optional institutional or independent background.',
              icon: Users,
            },
            {
              num: '02',
              title: 'Discover developers & projects',
              desc: 'Search active builders by stack and proficiency, send connection requests, and apply to open software teams.',
              icon: Layers,
            },
            {
              num: '03',
              title: 'Collaborate inside private workspaces',
              desc: 'Manage Kanban tasks, milestones, team roles, repository links, progress updates, and private project chats.',
              icon: GitBranch,
            },
            {
              num: '04',
              title: 'Review code & showcase shipped work',
              desc: 'Exchange peer feedback on pull requests and publish approved completed products to a shareable public showcase.',
              icon: ShieldCheck,
            },
          ].map((step) => {
            const Icon = step.icon;
            return (
              <div key={step.num} className="bg-white border border-[#E5E7EB] rounded-xl p-6 flex flex-col">
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono text-sm font-semibold text-[#F27A21] tabular-nums">{step.num}</span>
                  <Icon className="w-5 h-5 text-[#1877F2]" />
                </div>
                <h3 className="text-base font-bold text-[#111318]">{step.title}</h3>
                <p className="mt-2 text-sm text-[#697386] leading-relaxed">{step.desc}</p>
              </div>
            );
          })}
        </div>

        {/* Documentary Collaboration Gallery */}
        <div className="mt-14 grid grid-cols-1 md:grid-cols-3 gap-6">
          <EditorialPhoto
            src="/src/assets/images/img_1.jpg"
            alt="Two developers pairing on code side by side in a studio"
            caption="Pair programming and focused implementation sprints."
            aspectClass="aspect-[4/5]"
            positionClass="object-center"
          />
          <EditorialPhoto
            src="/src/assets/images/img_3.jpg"
            alt="Multidisciplinary builders collaborating across desks with laptops"
            caption="Cross-functional product, design, and engineering collaboration."
            aspectClass="aspect-[4/5]"
            positionClass="object-center"
          />
          <EditorialPhoto
            src="/src/assets/images/img_7.jpg"
            alt="Developers collaborating on systems, networking, and terminal workflows"
            caption="Hands-on debugging, infrastructure, and backend delivery."
            aspectClass="aspect-[4/5]"
            positionClass="object-center"
          />
        </div>
      </section>

      {/* Core Platform Pillars */}
      <section className="bg-[#F5F7FA] border-y border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-6 bg-white border border-[#E5E7EB] rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row gap-6 items-start">
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-[#1877F2] uppercase tracking-wider">Developer Discovery</p>
                <h3 className="mt-2 text-xl font-bold text-[#111318]">
                  Connect with complementary specialists across disciplines
                </h3>
                <p className="mt-3 text-sm text-[#697386] leading-relaxed">
                  Filter active members by technical skills, proficiency (Beginner to Expert), experience level,
                  availability, optional institution, or independent status. Distinguish technologies you are actively
                  learning from practical experience.
                </p>
                <div className="mt-5 pt-4 border-t border-[#E5E7EB] flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#697386]">
                  <span>Frontend &amp; Backend</span>
                  <span aria-hidden="true">·</span>
                  <span>UI/UX &amp; Product</span>
                  <span aria-hidden="true">·</span>
                  <span>QA &amp; DevOps</span>
                </div>
              </div>
              <EditorialPhoto
                src="/src/assets/images/img_6.jpg"
                alt="Independent developers and designers networking over laptops and notebooks"
                aspectClass="aspect-square"
                className="w-full sm:w-40 shrink-0 rounded-xl"
              />
            </div>

            <div className="lg:col-span-6 bg-white border border-[#E5E7EB] rounded-xl overflow-hidden flex flex-col justify-between">
              <div className="p-6 sm:p-8">
                <p className="text-xs font-semibold text-[#F27A21] uppercase tracking-wider">Project Workspaces</p>
                <h3 className="mt-2 text-xl font-bold text-[#111318]">
                  Dedicated private rooms for every approved engineering team
                </h3>
                <p className="mt-3 text-sm text-[#697386] leading-relaxed">
                  When an applicant is accepted, DevBuild automatically provisions team membership and grants access to
                  the project&apos;s Kanban board, milestone tracker, repository links, progress log, and private team chat.
                </p>
              </div>
              <div className="aspect-[16/7] w-full overflow-hidden border-t border-[#E5E7EB] bg-[#F5F7FA]">
                <img
                  src="/src/assets/images/img_2.jpg"
                  alt="Laptops arranged at a shared workspace table during a team session"
                  loading="lazy"
                  className="w-full h-full object-cover object-center"
                />
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
              <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
                <p className="text-xs font-semibold text-[#1877F2] uppercase tracking-wider">
                  Technical Discussions &amp; Peer Reviews
                </p>
                <h3 className="mt-2 text-xl font-bold text-[#111318]">
                  Structured knowledge exchange and code review feedback
                </h3>
                <p className="mt-3 text-sm text-[#697386] leading-relaxed">
                  Ask architectural questions across 14 engineering categories, share project feedback, or submit GitHub
                  repositories and pull requests for constructive peer code reviews—both within project teams and across
                  the wider community.
                </p>
              </div>
              <div className="md:col-span-5 aspect-[4/3] md:aspect-auto overflow-hidden border-t md:border-t-0 md:border-l border-[#E5E7EB] bg-[#F5F7FA]">
                <img
                  src="/src/assets/images/img_4.jpg"
                  alt="Developers presenting and reviewing project interfaces during a workshop"
                  loading="lazy"
                  className="w-full h-full object-cover object-center"
                />
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded-xl overflow-hidden flex flex-col justify-between">
              <div className="p-6 sm:p-8">
                <p className="text-xs font-semibold text-[#F27A21] uppercase tracking-wider">Public Project Showcase</p>
                <h3 className="mt-2 text-xl font-bold text-[#111318]">
                  Turn completed builds into verifiable proof of work
                </h3>
                <p className="mt-3 text-sm text-[#697386] leading-relaxed">
                  Moderator-approved showcase entries highlight the problem solved, technology stack, live URLs, and
                  individual team contributor roles without exposing private member profiles.
                </p>
              </div>
              <div className="aspect-[16/7] w-full overflow-hidden border-t border-[#E5E7EB] bg-[#F5F7FA]">
                <img
                  src="/src/assets/images/img_5.jpg"
                  alt="Team reviewing completed software interfaces together in a studio"
                  loading="lazy"
                  className="w-full h-full object-cover object-center"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Public Projects & Showcase */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#1877F2]">Featured Public Work</p>
            <h2 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
              Open collaborations and published showcase projects
            </h2>
          </div>
          <Link to="/showcase" className="text-sm font-semibold text-[#1877F2] hover:underline whitespace-nowrap">
            View full showcase
          </Link>
        </div>

        {featuredProjects.length === 0 && showcaseEntries.length === 0 ? (
          <div className="mt-8 bg-[#F5F7FA] border border-[#E5E7EB] rounded-xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">No public projects published yet</h3>
              <p className="mt-1 text-sm text-[#697386]">
                Join DevBuild to publish the first public software project or submit a completed build to the showcase.
              </p>
            </div>
            <Link
              to="/auth/sign-in"
              className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg whitespace-nowrap"
            >
              Start a Project
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {featuredProjects.map((p) => (
              <div key={p.id} className="bg-white border border-[#E5E7EB] rounded-xl p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between text-xs text-[#697386]">
                    <span>{p.category}</span>
                    <span>{p.difficulty}</span>
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-[#111318]">{p.title}</h3>
                  <p className="mt-2 text-sm text-[#697386] line-clamp-3">{p.summary}</p>
                </div>
                <div className="mt-5 pt-4 border-t border-[#E5E7EB] flex items-center justify-between text-xs">
                  <span className="text-[#697386] tabular-nums">
                    {p.member_count}/{p.expected_team_size} members · {p.recruitment_status}
                  </span>
                  <Link to="/auth/sign-in" className="font-semibold text-[#1877F2] hover:underline">
                    Sign in to apply
                  </Link>
                </div>
              </div>
            ))}
            {showcaseEntries.map((entry) => (
              <Link
                key={entry.id}
                to={`/showcase/${entry.slug}`}
                className="bg-white border border-[#E5E7EB] hover:border-[#1877F2]/50 rounded-xl p-6 flex flex-col justify-between transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-[#697386]">
                    <span>{entry.category}</span>
                    <span className="text-[#F27A21] font-semibold">Showcase</span>
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-[#111318]">{entry.title}</h3>
                  <p className="mt-2 text-sm text-[#697386] line-clamp-3">{entry.description}</p>
                </div>
                <div className="mt-5 pt-4 border-t border-[#E5E7EB] text-xs text-[#697386]">
                  {entry.techStack.slice(0, 4).join(' · ')}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Community Benefits & FAQ */}
      <section className="bg-[#F5F7FA] border-t border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5">
            <p className="text-sm font-semibold text-[#F27A21]">Community Standards</p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
              Built for serious collaboration and lasting growth
            </h2>
            <ul className="mt-6 space-y-3 text-sm text-[#111318]">
              {[
                'Authenticated active-member directory protects developer privacy',
                'Direct messaging, group rooms, and private project chats stay cleanly separated',
                'Institution-independent by design—open to students and independent builders alike',
                'Comprehensive moderation, reporting, and server-enforced permissions',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#1877F2] mt-0.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-7 space-y-3">
            {faqs.map((f, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={f.q} className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4"
                  >
                    <span className="text-sm font-semibold text-[#111318]">{f.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#697386] shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {isOpen && <div className="px-6 pb-5 text-sm text-[#697386] leading-relaxed">{f.a}</div>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="bg-[#111318] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Ready to build with your next engineering team?
            </h2>
            <p className="mt-2 text-sm text-white/70 max-w-xl">
              Create your DevBuild account, complete your skills profile, and start collaborating on real software products.
            </p>
          </div>
          <Link
            to={primaryCta}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg transition-colors whitespace-nowrap"
          >
            <span>{user?.accountState === 'active' ? 'Open Dashboard' : 'Join DevBuild'}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      <DevGuildAssistant />
    </PublicLayout>
  );
}

export function AboutPage() {
  return (
    <PublicLayout>
      {/* Hero */}
      <section className="border-b border-[#E5E7EB] bg-gradient-to-b from-[#FFFFFF] to-[#F5F7FA]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6">
            <p className="text-sm font-semibold text-[#F27A21] tracking-wide">About DevBuild</p>
            <h1 className="mt-2 text-[clamp(2.25rem,4vw,3.5rem)] font-extrabold tracking-tight text-[#111318] leading-[1.08]">
              Great things are rarely built alone.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-[#697386] leading-relaxed">
              DevBuild is an independent developer collaboration, project-building, and engineering community platform.
              We connect developers, designers, students, independent professionals, and technology enthusiasts so ideas
              can turn into shipped software through real teamwork.
            </p>
          </div>

          <div className="lg:col-span-6">
            <EditorialPhoto
              src="/src/assets/images/img_8.jpg"
              alt="Developers collaborating together around laptops inside a bright workspace"
              aspectClass="aspect-square"
              className="max-w-lg lg:ml-auto shadow-sm"
            />
          </div>
        </div>
      </section>

      {/* Mission & Vision */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1877F2]">Our Mission</p>
            <h2 className="mt-2 text-2xl font-bold text-[#111318]">
              Turn individual potential into collaborative engineering outcomes
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#697386] leading-relaxed">
              Our mission is to remove the isolation from learning and building technology by providing a serious,
              structured environment where builders discover complementary teammates, execute real projects together,
              exchange constructive feedback, and demonstrate verifiable proof of work.
            </p>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#F27A21]">Our Vision</p>
            <h2 className="mt-2 text-2xl font-bold text-[#111318]">
              A global guild where every capable builder can find their team
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#697386] leading-relaxed">
              We envision an institution-independent engineering network where talent and reliability matter more than
              geography or affiliation—empowering emerging and experienced professionals alike to build meaningful
              products that endure.
            </p>
          </div>
        </div>
      </section>

      {/* Why DevBuild Exists */}
      <section className="bg-[#F5F7FA] border-y border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-4">
            <p className="text-sm font-semibold text-[#1877F2]">Why DevBuild Exists</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
              Solo learning prepares you for syntax. Teamwork prepares you for software.
            </h2>
            <p className="text-sm sm:text-base text-[#697386] leading-relaxed">
              Millions of developers spend years completing isolated tutorials, yet real-world software engineering
              depends on scoping problems with product thinkers, reviewing pull requests with peers, aligning frontend
              and backend contracts, testing thoroughly, and shipping on schedule.
            </p>
            <p className="text-sm sm:text-base text-[#697386] leading-relaxed">
              DevBuild bridges that gap without turning into a noisy social feed or a rigid academic portal. It gives
              independent creators and cross-disciplinary teams a dedicated place to coordinate work seriously.
            </p>
          </div>
          <div className="lg:col-span-6">
            <EditorialPhoto
              src="/src/assets/images/img_4.jpg"
              alt="Collaborative team workshop reviewing product interfaces together"
              caption="Planning architecture, design decisions, and team responsibilities together."
              aspectClass="aspect-[4/3]"
            />
          </div>
        </div>
      </section>

      {/* What You Can Do on DevBuild */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold text-[#F27A21]">What You Can Do on DevBuild</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
            Everything a software team needs to move from idea to release
          </h2>
        </div>

        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            {
              title: 'Build a Structured Profile',
              desc: 'Showcase technical skills with proficiency levels (Beginner to Expert) and distinguish practical experience from active learning.',
            },
            {
              title: 'Discover Complementary Builders',
              desc: 'Search authenticated active members across disciplines—frontend, backend, design, QA, DevOps, data, cybersecurity, and product.',
            },
            {
              title: 'Form Teams & Manage Workspaces',
              desc: 'Publish projects, review applications, assign roles, and coordinate inside private workspaces with Kanban tasks and milestones.',
            },
            {
              title: 'Communicate With Clarity',
              desc: 'Use cleanly separated direct messages, general group rooms, dedicated private project chats, and community-wide technical discussions.',
            },
            {
              title: 'Exchange Peer Code Reviews',
              desc: 'Submit GitHub repositories and pull requests for constructive feedback from teammates and experienced peers.',
            },
            {
              title: 'Publish to the Project Showcase',
              desc: 'Submit completed builds for moderator approval so teams gain shareable public proof of work without exposing private member data.',
            },
          ].map((item) => (
            <div key={item.title} className="bg-white border border-[#E5E7EB] rounded-xl p-6">
              <h3 className="text-base font-bold text-[#111318]">{item.title}</h3>
              <p className="mt-2 text-sm text-[#697386] leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Our Philosophy + Documentary Pair */}
      <section className="bg-[#F5F7FA] border-y border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20 space-y-12">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold text-[#1877F2]">Our Philosophy</p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
              Real craftsmanship over vanity metrics
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#697386] leading-relaxed">
              We believe meaningful software emerges from clear communication, honest skill representation, disciplined
              iteration, and mutual respect. DevBuild avoids inflated follower counts, artificial activity feeds, and
              noise—keeping the spotlight on working software and reliable collaborators.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <EditorialPhoto
              src="/src/assets/images/img_1.jpg"
              alt="Two developers pairing on code side by side"
              caption="Focused pairing and peer code reviews sharpen engineering quality."
              aspectClass="aspect-[4/5]"
            />
            <EditorialPhoto
              src="/src/assets/images/img_7.jpg"
              alt="Developers troubleshooting networking and backend workflows across laptops"
              caption="Hands-on problem solving across systems, backend, and infrastructure."
              aspectClass="aspect-[4/5]"
            />
          </div>
        </div>
      </section>

      {/* Who Can Join? */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-6 order-2 lg:order-1">
          <EditorialPhoto
            src="/src/assets/images/img_3.jpg"
            alt="Diverse multidisciplinary builders collaborating around laptops"
            caption="Open to independent creators, students, and multidisciplinary teams worldwide."
            aspectClass="aspect-[4/5]"
          />
        </div>
        <div className="lg:col-span-6 order-1 lg:order-2 space-y-5">
          <p className="text-sm font-semibold text-[#F27A21]">Who Can Join?</p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
            Institution-independent and open across technical disciplines
          </h2>
          <p className="text-sm sm:text-base text-[#697386] leading-relaxed">
            Anyone committed to respectful, collaborative building is welcome—no mandatory university or employer
            affiliation required.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-[#111318]">
            {[
              'Frontend, Backend & Full-Stack Developers',
              'Mobile Application Developers',
              'Product & UI/UX Designers',
              'AI-Assisted Developers & Builders',
              'Data Analysts & Data Scientists',
              'QA & Test Automation Engineers',
              'DevOps & Cloud Engineers',
              'Cybersecurity Practitioners',
              'Product & Project Managers',
              'Technical Writers & Students',
              'Independent Professionals',
              'Technology Enthusiasts',
            ].map((role) => (
              <div key={role} className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#1877F2] shrink-0 mt-0.5" />
                <span>{role}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Our Commitment + Remaining Community Moments */}
      <section className="bg-[#FFFFFF] border-t border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-12">
          <div className="max-w-4xl mx-auto text-center space-y-5">
            <p className="text-sm font-semibold text-[#1877F2]">Our Commitment</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111318]">
              Privacy-first collaboration, transparent moderation, and authentic records
            </h2>
            <p className="text-sm sm:text-base text-[#697386] leading-relaxed">
              DevBuild commits to protecting member privacy through authenticated access boundaries, keeping private
              conversations restricted to participants, moderating fairly with accountable audit logs, and presenting
              real community records without fabricated metrics or placeholder activity.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
            <EditorialPhoto
              src="/src/assets/images/img_2.jpg"
              alt="Team laptops lined up at a collaborative engineering table"
              caption="Structured project coordination."
              aspectClass="aspect-[4/3]"
            />
            <EditorialPhoto
              src="/src/assets/images/img_5.jpg"
              alt="Builders reviewing project interfaces and prototypes together"
              caption="Continuous feedback and product iteration."
              aspectClass="aspect-[4/3]"
            />
            <EditorialPhoto
              src="/src/assets/images/img_6.jpg"
              alt="Independent professionals discussing ideas over coffee and laptops"
              caption="Lasting relationships beyond a single sprint."
              aspectClass="aspect-[4/3]"
            />
          </div>
        </div>
      </section>

      {/* Closing Tagline Banner */}
      <section className="bg-[#111318] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight">Build Together. Grow Together.</h2>
            <p className="mt-2 text-sm text-white/70 max-w-xl">
              Join DevBuild to meet collaborators, contribute to real software products, and grow your craft alongside
              serious builders.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/auth/sign-in"
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg transition-colors whitespace-nowrap"
            >
              <span>Join DevBuild</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/community-guidelines"
              className="inline-flex items-center px-5 py-3 text-sm font-semibold text-white border border-white/25 hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap"
            >
              Read Guidelines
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
              Moderator-approved builds shipped by DevBuild collaboration teams. Publicly viewable without exposing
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
              description="Once DevBuild teams complete a project and submit it for moderator approval, verified entries will appear here with shareable detail pages."
              action={
                <Link
                  to="/auth/sign-in"
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
                >
                  Join DevBuild to Build
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {entries.map((entry) => (
                <Link
                  key={entry.id}
                  to={`/showcase/${entry.slug}`}
                  className="bg-white border border-[#E5E7EB] hover:border-[#1877F2]/50 rounded-xl p-6 flex flex-col justify-between transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-[#697386]">
                      <span>{entry.category}</span>
                      <span>{entry.completionDate}</span>
                    </div>
                    <h2 className="mt-2 text-lg font-bold text-[#111318]">{entry.title}</h2>
                    <p className="mt-2 text-sm text-[#697386] line-clamp-3">{entry.description}</p>
                  </div>
                  <div className="mt-5 pt-4 border-t border-[#E5E7EB] text-xs text-[#697386]">
                    {entry.techStack.slice(0, 5).join(' · ')}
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
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#111318]">{entry.title}</h1>
            <p className="mt-4 text-base text-[#111318] leading-relaxed whitespace-pre-line">{entry.description}</p>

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
              These standards govern how DevBuild members collaborate, review code, communicate, protect privacy, and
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
                Join DevBuild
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
                By registering for DevBuild, you agree to provide accurate identity and technical background
                information, respect intellectual property across project workspaces, and refrain from unauthorised
                access or disruption of platform services.
              </p>
              <p>
                Project owners and contributors retain ownership of their code repositories. DevBuild provides
                collaboration tools, messaging, and showcase publishing subject to community moderation rules.
              </p>
              <p>
                DevBuild is institution-independent and open to individuals worldwide who complete mandatory
                onboarding and comply with platform policies.
              </p>
            </>
          )}
          {type === 'privacy' && (
            <>
              <p>
                DevBuild restricts developer profiles, directory searches, private project workspaces, and direct or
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
