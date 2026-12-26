import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bookmark, Search } from 'lucide-react';
import { AppLayout } from '../components/Layouts';
import { apiFetch } from '../client/api';
import { useAuth } from '../client/AuthContext';
import { Avatar, EmptyState, ErrorBanner, LoadingSkeleton, SuccessBanner } from '../components/ui';
import {
  PROJECT_CATEGORIES,
  PROJECT_ROLES,
  type ProjectSummary,
  type SkillItem,
} from '../shared/types';

export function ExploreProjectsPage() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [skillId, setSkillId] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    apiFetch<{ skills: SkillItem[] }>('/api/skills').then((d) => setSkills(d.skills)).catch(() => {});
  }, []);

  const loadProjects = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (category) params.set('category', category);
    if (difficulty) params.set('difficulty', difficulty);
    if (skillId) params.set('skillId', skillId);
    if (openOnly) params.set('openOnly', 'true');
    if (bookmarkedOnly) params.set('bookmarkedOnly', 'true');
    params.set('page', String(page));

    apiFetch<{ projects: ProjectSummary[]; pagination: { totalPages: number } }>(
      `/api/projects?${params.toString()}`,
    )
      .then((d) => {
        setProjects(d.projects);
        setTotalPages(d.pagination.totalPages);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, category, difficulty, skillId, openOnly, bookmarkedOnly]);

  const toggleBookmark = async (slug: string) => {
    try {
      const res = await apiFetch<{ bookmarked: boolean }>(`/api/projects/${slug}/bookmark`, { method: 'POST' });
      setProjects((prev) => prev.map((p) => (p.slug === slug ? { ...p, isBookmarked: res.bookmarked } : p)));
    } catch {
      // ignore
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">Explore Projects</h1>
            <p className="text-sm text-[#697386]">
              Discover software projects, join engineering teams, or publish your own product idea.
            </p>
          </div>
          <Link
            to="/app/projects/create"
            className="inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg whitespace-nowrap"
          >
            Create Project
          </Link>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            loadProjects();
          }}
          className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="relative md:col-span-2">
              <Search className="w-4 h-4 text-[#697386] absolute left-3 top-3" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search projects by title, summary, or stack..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="">All Categories</option>
              {PROJECT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={difficulty}
              onChange={(e) => {
                setDifficulty(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="">All Difficulties</option>
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <select
                value={skillId}
                onChange={(e) => {
                  setSkillId(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-1.5 text-xs border border-[#E5E7EB] rounded-lg bg-white"
              >
                <option value="">Filter by Required Skill</option>
                {skills.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-2 text-xs font-medium text-[#111318] cursor-pointer">
                <input
                  type="checkbox"
                  checked={openOnly}
                  onChange={(e) => {
                    setOpenOnly(e.target.checked);
                    setPage(1);
                  }}
                />
                <span>Open recruitment only</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-medium text-[#111318] cursor-pointer">
                <input
                  type="checkbox"
                  checked={bookmarkedOnly}
                  onChange={(e) => {
                    setBookmarkedOnly(e.target.checked);
                    setPage(1);
                  }}
                />
                <span>Bookmarked</span>
              </label>
            </div>

            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1877F2] rounded-lg"
            >
              Search
            </button>
          </div>
        </form>

        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : projects.length === 0 ? (
          <EmptyState
            title="No matching projects found"
            description="Adjust your filters or publish a new project idea to recruit collaborators."
            action={
              <Link
                to="/app/projects/create"
                className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
              >
                Create First Project
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {projects.map((p) => (
              <div key={p.id} className="bg-white border border-[#E5E7EB] rounded-xl p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#697386]">
                    <span>
                      {p.category} · {p.difficulty}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleBookmark(p.slug)}
                      aria-label="Bookmark project"
                      className={`p-1 rounded hover:bg-[#F5F7FA] ${
                        p.isBookmarked ? 'text-[#F27A21]' : 'text-[#697386]'
                      }`}
                    >
                      <Bookmark className="w-4 h-4" fill={p.isBookmarked ? 'currentColor' : 'none'} />
                    </button>
                  </div>

                  <Link
                    to={`/app/projects/${p.slug}`}
                    className="mt-2 block text-lg font-bold text-[#111318] hover:text-[#1877F2]"
                  >
                    {p.title}
                  </Link>
                  <p className="mt-2 text-sm text-[#697386] line-clamp-3">{p.summary}</p>

                  <div className="mt-3 text-xs text-[#697386]">
                    <span className="font-medium text-[#111318]">Stack:</span> {p.techStack.slice(0, 4).join(' · ')}
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[#E5E7EB] flex items-center justify-between text-xs">
                  <div className="text-[#697386] tabular-nums">
                    <span
                      className={
                        p.recruitmentStatus === 'open'
                          ? 'text-[#15803D] font-semibold'
                          : 'text-[#697386] font-semibold'
                      }
                    >
                      {p.recruitmentStatus === 'open' ? 'Recruiting' : p.recruitmentStatus}
                    </span>{' '}
                    · {p.memberCount}/{p.expectedTeamSize} members
                  </div>
                  <Link to={`/app/projects/${p.slug}`} className="font-semibold text-[#1877F2] hover:underline">
                    View Details →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 text-xs border border-[#E5E7EB] rounded-lg bg-white disabled:opacity-50"
            >
              Previous
            </button>
            <span className="text-xs text-[#697386] tabular-nums">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 text-xs border border-[#E5E7EB] rounded-lg bg-white disabled:opacity-50"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </AppLayout>
  );
}

export function CreateProjectPage() {
  const navigate = useNavigate();
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [skillsLoading, setSkillsLoading] = useState(true);
  const [skillsError, setSkillsError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [problemStatement, setProblemStatement] = useState('');
  const [objectives, setObjectives] = useState('');
  const [category, setCategory] = useState<string>(PROJECT_CATEGORIES[0]);
  const [difficulty, setDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);
  const [techStackText, setTechStackText] = useState('TypeScript, React, PostgreSQL');
  const [expectedTeamSize, setExpectedTeamSize] = useState(4);
  const [requiredRoles, setRequiredRoles] = useState<string[]>(['Frontend Developer', 'Backend Developer']);
  const [estimatedDuration, setEstimatedDuration] = useState('6 weeks');
  const [recruitmentStatus, setRecruitmentStatus] = useState<'open' | 'paused' | 'closed'>('open');
  const [visibility, setVisibility] = useState<'members_only' | 'public_summary'>('public_summary');
  const [githubRepoUrl, setGithubRepoUrl] = useState('');
  const [skillSearch, setSkillSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSkills = () => {
    setSkillsLoading(true);
    setSkillsError(null);
    apiFetch<{ skills: Array<SkillItem & { category_id?: string; category_name?: string; is_active?: boolean }> }>('/api/skills')
      .then((d) => {
        const normalized = (d.skills || [])
          .filter((s) => s && s.id && s.name)
          .map((s) => ({
            id: String(s.id),
            categoryId: String(s.categoryId || s.category_id || ''),
            categoryName: s.categoryName || s.category_name || 'General',
            name: String(s.name),
            slug: String(s.slug || ''),
            isActive: Boolean(s.isActive ?? s.is_active ?? true),
          }));
        setSkills(normalized);
      })
      .catch((err) => {
        setSkillsError(err instanceof Error ? err.message : 'Unable to load technical skills directory.');
      })
      .finally(() => setSkillsLoading(false));
  };

  useEffect(() => {
    loadSkills();
  }, []);

  const toggleSkill = (id: string) => {
    if (!id) return;
    setSelectedSkillIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleRole = (role: string) => {
    setRequiredRoles((prev) => (prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const techStack = techStackText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (skills.length > 0 && selectedSkillIds.length === 0) {
      setError('Select at least one required technical skill from the Skills list above.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (skills.length === 0 && techStack.length === 0) {
      setError('Enter at least one technology in Preferred Tech Stack.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (requiredRoles.length === 0) {
      setError('Select at least one required team role.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await apiFetch<{ slug: string }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          title,
          summary,
          description,
          problemStatement,
          objectives,
          category,
          difficulty,
          requiredSkillIds: selectedSkillIds,
          techStack,
          expectedTeamSize: Number(expectedTeamSize),
          requiredRoles,
          estimatedDuration,
          recruitmentStatus,
          visibility,
          githubRepoUrl,
        }),
      });
      navigate(`/app/projects/${res.slug}/workspace`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <Link to="/app/projects" className="text-sm font-medium text-[#1877F2] hover:underline">
            ← Back to Explore Projects
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-[#111318]">Create a New Project</h1>
          <p className="text-sm text-[#697386]">
            Define the problem, objectives, required skills, and team structure. A dedicated private workspace and team
            chat will be provisioned automatically.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        <form onSubmit={handleSubmit} className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1.5">Project Title *</label>
              <input
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Open Campus Transit Tracker"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1.5">Short Summary * (max 280 chars)</label>
              <input
                type="text"
                required
                minLength={10}
                maxLength={280}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="One-paragraph overview shown in project discovery cards."
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Project Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg bg-white"
              >
                {PROJECT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Difficulty Level *</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')}
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg bg-white"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Detailed Description *</label>
            <textarea
              required
              minLength={20}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain architecture, user workflows, and what the team will build."
              className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Problem Statement *</label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={problemStatement}
                onChange={(e) => setProblemStatement(e.target.value)}
                placeholder="What real problem does this software solve?"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Project Objectives *</label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={objectives}
                onChange={(e) => setObjectives(e.target.value)}
                placeholder="Key deliverables and success criteria."
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
          </div>

          {/* Required Skills */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-semibold">
                Required Technical Skills {skills.length > 0 ? '*' : '(optional — directory unseeded)'}{' '}
                <span className="font-normal text-[#697386]">({selectedSkillIds.length} selected)</span>
              </label>
              {skillsError && (
                <button
                  type="button"
                  onClick={loadSkills}
                  className="text-xs font-semibold text-[#1877F2] hover:underline"
                >
                  Retry loading skills
                </button>
              )}
            </div>
            {skillsLoading ? (
              <div className="p-4 bg-[#F5F7FA] border border-[#E5E7EB] rounded-xl text-xs text-[#697386]">
                Loading technical skills directory...
              </div>
            ) : skillsError ? (
              <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
                {skillsError}
              </div>
            ) : skills.length === 0 ? (
              <div className="p-4 bg-[#F5F7FA] border border-[#E5E7EB] rounded-xl text-xs text-[#4B5563] space-y-1">
                <p className="font-semibold text-[#111318]">No skills are loaded in the directory yet.</p>
                <p>
                  You can still publish this project using the <strong>Preferred Tech Stack</strong> field below. To populate the full skills directory, an admin can run{' '}
                  <code className="font-mono text-[#111318]">supabase/migrations/002_seed_reference_data.sql</code> in Supabase.
                </p>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  value={skillSearch}
                  onChange={(e) => setSkillSearch(e.target.value)}
                  placeholder="Filter skills..."
                  className="w-full sm:w-72 px-3 py-1.5 text-xs border border-[#E5E7EB] rounded-lg mb-2"
                />
                <div className="max-h-40 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-[#F5F7FA] border border-[#E5E7EB] rounded-xl">
                  {skills
                    .filter((s) => !skillSearch || s.name.toLowerCase().includes(skillSearch.toLowerCase()))
                    .map((s) => {
                      const chosen = selectedSkillIds.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => toggleSkill(s.id)}
                          aria-pressed={chosen}
                          className={`px-2.5 py-1.5 text-xs rounded-md border text-left truncate transition-colors ${
                            chosen
                              ? 'bg-[#1877F2] text-white border-[#1877F2] font-semibold'
                              : 'bg-white text-[#111318] border-[#E5E7EB] hover:border-[#1877F2]/50'
                          }`}
                        >
                          {s.name}
                        </button>
                      );
                    })}
                </div>
              </>
            )}
          </div>

          {/* Required Roles */}
          <div>
            <label className="block text-xs font-semibold mb-1.5">Required Team Roles *</label>
            <div className="flex flex-wrap gap-2">
              {PROJECT_ROLES.filter((r) => r !== 'Project Owner').map((r) => {
                const chosen = requiredRoles.includes(r);
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => toggleRole(r)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                      chosen
                        ? 'bg-[#1877F2]/10 border-[#1877F2] text-[#1877F2]'
                        : 'bg-white border-[#E5E7EB] text-[#697386]'
                    }`}
                  >
                    {r}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Preferred Tech Stack (comma-separated)</label>
              <input
                type="text"
                required
                value={techStackText}
                onChange={(e) => setTechStackText(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Expected Team Size</label>
              <input
                type="number"
                min={1}
                max={30}
                value={expectedTeamSize}
                onChange={(e) => setExpectedTeamSize(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Estimated Duration</label>
              <input
                type="text"
                required
                value={estimatedDuration}
                onChange={(e) => setEstimatedDuration(e.target.value)}
                placeholder="6-8 weeks"
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Recruitment Status</label>
              <select
                value={recruitmentStatus}
                onChange={(e) => setRecruitmentStatus(e.target.value as 'open' | 'paused' | 'closed')}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
              >
                <option value="open">Open for Applications</option>
                <option value="paused">Paused</option>
                <option value="closed">Closed</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Visibility</label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'members_only' | 'public_summary')}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
              >
                <option value="public_summary">Public Summary + Members</option>
                <option value="members_only">Authenticated Members Only</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">GitHub Repository URL (Optional)</label>
              <input
                type="url"
                value={githubRepoUrl}
                onChange={(e) => setGithubRepoUrl(e.target.value)}
                placeholder="https://github.com/org/repo"
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
            >
              {saving ? 'Creating Project...' : 'Publish Project & Open Workspace'}
            </button>
          </div>
        </form>
      </div>
    </AppLayout>
  );
}

export function ProjectDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const [data, setData] = useState<{
    project: Omit<ProjectSummary, 'skills'> & {
      description: string;
      problemStatement: string;
      objectives: string;
      ownerAvatar: string | null;
      ownerSpecialisation: string;
      skills: Array<{ id: string; name: string }>;
      members: Array<{
        id: string;
        user_id: string;
        role: string;
        username: string;
        display_name: string;
        avatar_url: string | null;
      }>;
    };
    myMembership: { id: string; role: string } | null;
    myApplication: { id: string; status: string; preferred_role: string } | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [showApply, setShowApply] = useState(false);
  const [preferredRole, setPreferredRole] = useState('');
  const [relevantSkillsText, setRelevantSkillsText] = useState('');
  const [experienceSummary, setExperienceSummary] = useState('');
  const [reason, setReason] = useState('');
  const [applyMessage, setApplyMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = () => {
    setLoading(true);
    apiFetch<typeof data>(`/api/projects/${slug}`)
      .then((d) => {
        setData(d);
        if (d?.project.requiredRoles[0]) setPreferredRole(d.project.requiredRoles[0]);
        if (user?.profile?.skills?.length) {
          setRelevantSkillsText(user.profile.skills.slice(0, 4).map((s) => s.skillName).join(', '));
        }
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const relevantSkills = relevantSkillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiFetch(`/api/projects/${slug}/apply`, {
        method: 'POST',
        body: JSON.stringify({
          relevantSkills: relevantSkills.length ? relevantSkills : ['General Engineering'],
          experienceSummary,
          reason,
          message: applyMessage,
          preferredRole,
        }),
      });
      setShowApply(false);
      setMsg('Application submitted! The project owner will review it shortly.');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    if (!data?.myApplication) return;
    await apiFetch(`/api/applications/${data.myApplication.id}/withdraw`, { method: 'POST' });
    setMsg('Application withdrawn.');
    load();
  };

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <Link to="/app/projects" className="text-sm font-medium text-[#1877F2] hover:underline">
          ← Back to Explore Projects
        </Link>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={msg} onDismiss={() => setMsg(null)} />

        {loading || !data ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <div className="space-y-6">
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <div className="text-xs text-[#697386]">
                    {data.project.category} · {data.project.difficulty} · {data.project.estimatedDuration}
                  </div>
                  <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-[#111318]">{data.project.title}</h1>
                  <p className="mt-2 text-sm text-[#697386]">{data.project.summary}</p>
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  {data.myMembership ? (
                    <Link
                      to={`/app/projects/${data.project.slug}/workspace`}
                      className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
                    >
                      Open Workspace
                    </Link>
                  ) : data.myApplication?.status === 'pending' ? (
                    <button
                      type="button"
                      onClick={handleWithdraw}
                      className="px-4 py-2 text-xs font-semibold text-[#DC2626] bg-[#FEF2F2] rounded-lg"
                    >
                      Withdraw Application
                    </button>
                  ) : data.project.recruitmentStatus === 'open' ? (
                    <button
                      type="button"
                      onClick={() => setShowApply(true)}
                      className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
                    >
                      Apply to Join Team
                    </button>
                  ) : (
                    <span className="px-3 py-2 text-xs font-semibold text-[#697386] bg-[#F5F7FA] rounded-lg capitalize">
                      Recruitment {data.project.recruitmentStatus}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-6 pt-6 border-t border-[#E5E7EB] space-y-5">
                <div>
                  <h2 className="text-sm font-bold text-[#111318]">Project Description</h2>
                  <p className="mt-1.5 text-sm text-[#697386] whitespace-pre-line">{data.project.description}</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <h2 className="text-sm font-bold text-[#111318]">Problem Statement</h2>
                    <p className="mt-1.5 text-sm text-[#697386] whitespace-pre-line">{data.project.problemStatement}</p>
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-[#111318]">Project Objectives</h2>
                    <p className="mt-1.5 text-sm text-[#697386] whitespace-pre-line">{data.project.objectives}</p>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-6 border-t border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-[#697386] block">Required Skills</span>
                  <span className="font-semibold text-[#111318]">
                    {data.project.skills.map((s) => s.name).join(' · ')}
                  </span>
                </div>
                <div>
                  <span className="text-[#697386] block">Technology Stack</span>
                  <span className="font-semibold text-[#111318]">{data.project.techStack.join(' · ')}</span>
                </div>
                <div>
                  <span className="text-[#697386] block">Needed Roles</span>
                  <span className="font-semibold text-[#111318]">{data.project.requiredRoles.join(' · ')}</span>
                </div>
              </div>
            </div>

            {/* Current Team Roster */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-[#111318]">
                  Current Team ({data.project.members.length}/{data.project.expectedTeamSize})
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.project.members.map((m) => (
                  <Link
                    key={m.id}
                    to={`/app/developers/${m.username}`}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[#F5F7FA] border border-[#E5E7EB] hover:border-[#1877F2]/50"
                  >
                    <Avatar src={m.avatar_url} name={m.display_name} size="sm" />
                    <div>
                      <div className="text-sm font-semibold text-[#111318]">{m.display_name}</div>
                      <div className="text-xs text-[#697386]">{m.role}</div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Application Modal */}
      {showApply && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/40 p-4">
          <form
            onSubmit={handleApply}
            className="bg-white border border-[#E5E7EB] rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h2 className="text-lg font-bold text-[#111318]">Apply to {data.project.title}</h2>
            <div>
              <label className="block text-xs font-semibold mb-1">Preferred Team Role *</label>
              <select
                value={preferredRole}
                onChange={(e) => setPreferredRole(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
              >
                {data.project.requiredRoles.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
                <option value="Other">Other Contributor</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Relevant Skills (comma-separated) *</label>
              <input
                type="text"
                required
                value={relevantSkillsText}
                onChange={(e) => setRelevantSkillsText(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Relevant Experience *</label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={experienceSummary}
                onChange={(e) => setExperienceSummary(e.target.value)}
                placeholder="Summarize relevant builds, coursework, or production experience..."
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Why do you want to join? *</label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="How can you help move this project forward?"
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Optional Note to Project Owner</label>
              <input
                type="text"
                value={applyMessage}
                onChange={(e) => setApplyMessage(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowApply(false)}
                className="px-4 py-2 text-sm bg-[#F5F7FA] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
              >
                {submitting ? 'Submitting...' : 'Submit Application'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppLayout>
  );
}

export function TeamsPage() {
  const [data, setData] = useState<{
    createdProjects: Array<{
      id: string;
      slug: string;
      title: string;
      category: string;
      recruitment_status: string;
      member_count: number;
      expected_team_size: number;
      pending_applications: number;
    }>;
    joinedProjects: Array<{
      id: string;
      slug: string;
      title: string;
      category: string;
      role: string;
      owner_name: string;
      member_count: number;
    }>;
    myApplications: Array<{
      id: string;
      project_title: string;
      project_slug: string;
      preferred_role: string;
      status: string;
      created_at: string;
    }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    apiFetch<typeof data>('/api/teams').then(setData).finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const withdraw = async (id: string) => {
    await apiFetch(`/api/applications/${id}/withdraw`, { method: 'POST' });
    load();
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">My Teams &amp; Applications</h1>
            <p className="text-sm text-[#697386]">Manage projects you lead, teams you joined, and application statuses.</p>
          </div>
          <Link
            to="/app/projects/create"
            className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg self-start sm:self-auto whitespace-nowrap"
          >
            New Project
          </Link>
        </div>

        {loading || !data ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <div className="space-y-6">
            <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
              <h2 className="text-base font-bold text-[#111318] mb-4">Projects I Lead</h2>
              {data.createdProjects.length === 0 ? (
                <p className="text-sm text-[#697386]">You haven&apos;t created any projects yet.</p>
              ) : (
                <div className="divide-y divide-[#E5E7EB]">
                  {data.createdProjects.map((p) => (
                    <div key={p.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <Link to={`/app/projects/${p.slug}/workspace`} className="text-sm font-bold text-[#111318] hover:text-[#1877F2]">
                          {p.title}
                        </Link>
                        <p className="text-xs text-[#697386] tabular-nums">
                          {p.category} · {p.member_count}/{p.expected_team_size} members · {p.recruitment_status}
                          {p.pending_applications > 0 ? ` · ${p.pending_applications} pending applications` : ''}
                        </p>
                      </div>
                      <Link
                        to={`/app/projects/${p.slug}/workspace`}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1877F2] rounded-lg"
                      >
                        Manage Workspace
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
              <h2 className="text-base font-bold text-[#111318] mb-4">Teams I Joined</h2>
              {data.joinedProjects.length === 0 ? (
                <p className="text-sm text-[#697386]">You haven&apos;t joined external project teams yet.</p>
              ) : (
                <div className="divide-y divide-[#E5E7EB]">
                  {data.joinedProjects.map((p) => (
                    <div key={p.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <Link to={`/app/projects/${p.slug}/workspace`} className="text-sm font-bold text-[#111318] hover:text-[#1877F2]">
                          {p.title}
                        </Link>
                        <p className="text-xs text-[#697386]">
                          Role: {p.role} · Led by {p.owner_name}
                        </p>
                      </div>
                      <Link
                        to={`/app/projects/${p.slug}/workspace`}
                        className="px-3.5 py-1.5 text-xs font-semibold text-[#1877F2] bg-[#1877F2]/10 rounded-lg"
                      >
                        Open Workspace
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
              <h2 className="text-base font-bold text-[#111318] mb-4">My Collaboration Applications</h2>
              {data.myApplications.length === 0 ? (
                <p className="text-sm text-[#697386]">No applications submitted yet.</p>
              ) : (
                <div className="divide-y divide-[#E5E7EB]">
                  {data.myApplications.map((a) => (
                    <div key={a.id} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <Link to={`/app/projects/${a.project_slug}`} className="text-sm font-semibold text-[#111318]">
                          {a.project_title}
                        </Link>
                        <p className="text-xs text-[#697386]">
                          Role: {a.preferred_role} · Status: <strong className="capitalize">{a.status}</strong>
                        </p>
                      </div>
                      {a.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => withdraw(a.id)}
                          className="text-xs font-semibold text-[#DC2626] hover:underline"
                        >
                          Withdraw
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
