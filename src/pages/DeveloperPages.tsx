import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Check, ExternalLink, Search, Upload } from 'lucide-react';
import { AppLayout } from '../components/Layouts';
import { apiFetch, fileToBase64Image } from '../client/api';
import { useAuth } from '../client/AuthContext';
import {
  Avatar,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  SuccessBanner,
  formatRelativeDate,
} from '../components/ui';
import { GitHubAccountCard } from '../components/GitHubAccountCard';
import {
  AVAILABILITY_OPTIONS,
  COLLABORATION_ARRANGEMENTS,
  EXPERIENCE_LEVELS,
  PROJECT_CATEGORIES,
  type AuthenticatedUser,
  type Institution,
  type NotificationItem,
  type SkillCategory,
  type SkillExperienceType,
  type SkillItem,
  type SkillProficiency,
} from '../shared/types';
import { OTHER_INSTITUTION_VALUE } from '../shared/nigerianInstitutions';

interface DeveloperSummary {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  location: string | null;
  isIndependent: boolean;
  institutionName: string | null;
  institutionVerified: boolean;
  experienceLevel: string;
  specialisation: string;
  availability: string;
  areasOfInterest: string[];
  allowDirectMessages: string;
  skills: Array<{ skill_id: string; skill_name: string; proficiency: string; experience_type: string }>;
  connection: { id: string; status: string; requester_id: string; recipient_id: string } | null;
}

export function DeveloperDiscoveryPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [developers, setDevelopers] = useState<DeveloperSummary[]>([]);
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [ownedProjects, setOwnedProjects] = useState<Array<{ id: string; slug: string; title: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [skillId, setSkillId] = useState('');
  const [proficiency, setProficiency] = useState('');
  const [experienceLevel, setExperienceLevel] = useState('');
  const [institutionId, setInstitutionId] = useState('');
  const [availability, setAvailability] = useState('');
  const [location, setLocation] = useState('');
  const [specialisation, setSpecialisation] = useState('');
  const [interest, setInterest] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [inviteTarget, setInviteTarget] = useState<DeveloperSummary | null>(null);
  const [inviteProjectSlug, setInviteProjectSlug] = useState('');

  useEffect(() => {
    apiFetch<{ skills: SkillItem[] }>('/api/skills').then((d) => setSkills(d.skills)).catch(() => {});
    apiFetch<{ institutions: Institution[] }>('/api/institutions').then((d) => setInstitutions(d.institutions)).catch(() => {});
    apiFetch<{ createdProjects: Array<{ id: string; slug: string; title: string }> }>('/api/teams')
      .then((d) => {
        setOwnedProjects(d.createdProjects);
        if (d.createdProjects[0]) setInviteProjectSlug(d.createdProjects[0].slug);
      })
      .catch(() => {});
  }, []);

  const loadDevelopers = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (skillId) params.set('skillId', skillId);
    if (proficiency) params.set('proficiency', proficiency);
    if (experienceLevel) params.set('experienceLevel', experienceLevel);
    if (institutionId) params.set('institutionId', institutionId);
    if (availability) params.set('availability', availability);
    if (location) params.set('location', location);
    if (specialisation) params.set('specialisation', specialisation);
    if (interest) params.set('interest', interest);
    params.set('page', String(page));

    apiFetch<{ developers: DeveloperSummary[]; pagination: { totalPages: number } }>(`/api/developers?${params.toString()}`)
      .then((d) => {
        setDevelopers(d.developers);
        setTotalPages(d.pagination.totalPages);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDevelopers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, skillId, proficiency, experienceLevel, institutionId, availability]);

  const handleConnect = async (recipientId: string) => {
    setError(null);
    try {
      await apiFetch('/api/connections/request', { method: 'POST', body: JSON.stringify({ recipientId }) });
      setFeedback('Connection request sent.');
      loadDevelopers();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send request.');
    }
  };

  const handleRespond = async (connId: string, action: 'accept' | 'decline') => {
    try {
      await apiFetch(`/api/connections/${connId}/respond`, { method: 'POST', body: JSON.stringify({ action }) });
      setFeedback(action === 'accept' ? 'Connection accepted.' : 'Connection declined.');
      loadDevelopers();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed.');
    }
  };

  const handleRemoveConn = async (connId: string) => {
    try {
      await apiFetch(`/api/connections/${connId}`, { method: 'DELETE' });
      setFeedback('Connection removed.');
      loadDevelopers();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove connection.');
    }
  };

  const handleStartDirect = async (recipientId: string) => {
    try {
      const res = await apiFetch<{ id: string }>('/api/conversations/direct', {
        method: 'POST',
        body: JSON.stringify({ recipientId }),
      });
      navigate(`/app/messages/${res.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Cannot start direct conversation.');
    }
  };

  const handleSendInvite = async () => {
    if (!inviteTarget || !inviteProjectSlug) return;
    try {
      await apiFetch(`/api/projects/${inviteProjectSlug}/invite`, {
        method: 'POST',
        body: JSON.stringify({ userId: inviteTarget.userId }),
      });
      setFeedback(`Invited ${inviteTarget.displayName} to your project.`);
      setInviteTarget(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send invite.');
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">Find Developers</h1>
            <p className="text-sm text-[#697386]">
              Discover active DEVBUILD members by technical stack, proficiency, availability, and background.
            </p>
          </div>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={feedback} onDismiss={() => setFeedback(null)} />

        {/* Filter Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            loadDevelopers();
          }}
          className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="relative md:col-span-2">
              <Search className="w-4 h-4 text-[#697386] absolute left-3 top-3" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by name, username, bio..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <select
              value={skillId}
              onChange={(e) => {
                setSkillId(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="">All Technical Skills</option>
              {skills.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={proficiency}
              onChange={(e) => {
                setProficiency(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="">Any Proficiency</option>
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
              <option value="Expert">Expert</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            <select
              value={experienceLevel}
              onChange={(e) => {
                setExperienceLevel(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="">Any Experience</option>
              {EXPERIENCE_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>

            <select
              value={institutionId}
              onChange={(e) => {
                setInstitutionId(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="">All Institutions / Independent</option>
              <option value="independent">Independent Developers</option>
              {institutions.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>

            <select
              value={availability}
              onChange={(e) => {
                setAvailability(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="">Any Availability</option>
              {AVAILABILITY_OPTIONS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Location (city/country)"
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />

            <div className="flex gap-2">
              <input
                type="text"
                value={specialisation}
                onChange={(e) => setSpecialisation(e.target.value)}
                placeholder="Specialisation"
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg shrink-0"
              >
                Filter
              </button>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="text"
              value={interest}
              onChange={(e) => setInterest(e.target.value)}
              placeholder="Filter by project interest (e.g. FinTech, AI, Open Source)"
              className="flex-1 px-3 py-1.5 text-xs border border-[#E5E7EB] rounded-lg"
            />
            <button
              type="button"
              onClick={() => {
                setQ('');
                setSkillId('');
                setProficiency('');
                setExperienceLevel('');
                setInstitutionId('');
                setAvailability('');
                setLocation('');
                setSpecialisation('');
                setInterest('');
                setPage(1);
              }}
              className="text-xs font-medium text-[#697386] hover:text-[#111318]"
            >
              Reset filters
            </button>
          </div>
        </form>

        {/* Results */}
        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : developers.length === 0 ? (
          <EmptyState
            title="No matching developers found"
            description="Try broadening your skill or location filters, or invite collaborators to join DEVBUILD."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {developers.map((dev) => {
              const conn = dev.connection;
              const isIncoming = conn && conn.status === 'pending' && conn.recipient_id === user?.id;
              const isOutgoing = conn && conn.status === 'pending' && conn.requester_id === user?.id;
              const isConnected = conn && conn.status === 'accepted';

              return (
                <div key={dev.userId} className="bg-white border border-[#E5E7EB] rounded-xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start gap-3.5">
                      <Avatar src={dev.avatarUrl} name={dev.displayName} size="md" />
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/app/developers/${dev.username}`}
                          className="text-base font-bold text-[#111318] hover:text-[#1877F2] truncate block"
                        >
                          {dev.displayName}
                        </Link>
                        <p className="text-xs text-[#697386] truncate">{dev.specialisation || dev.experienceLevel}</p>
                        <p className="text-xs text-[#697386] mt-0.5 truncate">
                          {dev.isIndependent
                            ? 'Independent Developer'
                            : dev.institutionName || 'Member'}
                          {dev.institutionVerified ? ' · Verified' : ''}
                          {dev.location ? ` · ${dev.location}` : ''}
                        </p>
                      </div>
                    </div>

                    <p className="mt-3 text-sm text-[#697386] line-clamp-2">{dev.bio}</p>

                    <div className="mt-3 pt-3 border-t border-[#E5E7EB] text-xs text-[#697386]">
                      <span className="font-medium text-[#111318]">Skills:</span>{' '}
                      {dev.skills.length
                        ? dev.skills.slice(0, 4).map((s) => `${s.skill_name} (${s.proficiency})`).join(' · ')
                        : 'Not specified'}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#E5E7EB] flex flex-wrap items-center gap-2">
                    <Link
                      to={`/app/developers/${dev.username}`}
                      className="px-3 py-1.5 text-xs font-semibold text-[#111318] bg-[#F5F7FA] hover:bg-[#E5E7EB] rounded-lg"
                    >
                      View Profile
                    </Link>

                    {!conn && (
                      <button
                        type="button"
                        onClick={() => handleConnect(dev.userId)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
                      >
                        Connect
                      </button>
                    )}
                    {isOutgoing && <span className="text-xs font-medium text-[#697386] px-2">Request Sent</span>}
                    {isIncoming && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleRespond(conn.id, 'accept')}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1877F2] rounded-lg"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespond(conn.id, 'decline')}
                          className="px-3 py-1.5 text-xs font-semibold text-[#697386] bg-[#F5F7FA] rounded-lg"
                        >
                          Decline
                        </button>
                      </>
                    )}
                    {isConnected && (
                      <button
                        type="button"
                        onClick={() => handleRemoveConn(conn.id)}
                        className="px-3 py-1.5 text-xs font-medium text-[#15803D] bg-[#F0FDF4] rounded-lg"
                      >
                        Connected
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleStartDirect(dev.userId)}
                      className="px-3 py-1.5 text-xs font-semibold text-[#1877F2] hover:bg-[#1877F2]/10 rounded-lg"
                    >
                      Message
                    </button>

                    {ownedProjects.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setInviteTarget(dev)}
                        className="px-3 py-1.5 text-xs font-semibold text-[#F27A21] hover:bg-[#F27A21]/10 rounded-lg"
                      >
                        Invite
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 text-xs font-semibold border border-[#E5E7EB] rounded-lg bg-white disabled:opacity-50"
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
              className="px-3 py-1.5 text-xs font-semibold border border-[#E5E7EB] rounded-lg bg-white disabled:opacity-50"
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* Invite to Project Modal */}
      {inviteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/40 p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6">
            <h2 className="text-lg font-bold text-[#111318]">Invite {inviteTarget.displayName}</h2>
            <p className="mt-1 text-xs text-[#697386]">Select one of your projects to send a collaboration invitation.</p>
            <select
              value={inviteProjectSlug}
              onChange={(e) => setInviteProjectSlug(e.target.value)}
              className="mt-4 w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              {ownedProjects.map((p) => (
                <option key={p.id} value={p.slug}>
                  {p.title}
                </option>
              ))}
            </select>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setInviteTarget(null)}
                className="px-4 py-2 text-sm font-medium text-[#111318] bg-[#F5F7FA] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSendInvite}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
              >
                Send Invitation
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

export function DeveloperProfilePage() {
  const { username } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const [data, setData] = useState<{
    profile: {
      userId: string;
      username: string;
      fullName: string;
      displayName: string;
      avatarUrl: string | null;
      bio: string;
      country: string;
      city: string;
      isIndependent: boolean;
      institutionName: string | null;
      programmeName: string | null;
      academicLevel: string;
      institutionVerified: boolean;
      experienceLevel: string;
      specialisation: string;
      areasOfInterest: string[];
      preferredCategories: string[];
      professionalInterests: string[];
      availability: string;
      collaborationArrangement: string;
      projectIntent: string;
      achievements: string[];
      githubUrl: string;
      linkedinUrl: string;
      portfolioUrl: string;
      skills: Array<{
        skill_id: string;
        skill_name: string;
        category_name: string;
        proficiency: string;
        experience_type: string;
      }>;
      projectsCreated: Array<{ id: string; slug: string; title: string; category: string; is_completed: number }>;
      projectsJoined: Array<{ id: string; slug: string; title: string; category: string; role: string }>;
    };
    isOwn: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [showReport, setShowReport] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<typeof data>(`/api/developers/${username}`)
      .then(setData)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [username]);

  const startMessage = async () => {
    if (!data) return;
    try {
      const res = await apiFetch<{ id: string }>('/api/conversations/direct', {
        method: 'POST',
        body: JSON.stringify({ recipientId: data.profile.userId }),
      });
      navigate(`/app/messages/${res.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to start conversation.');
    }
  };

  const handleBlock = async () => {
    if (!data) return;
    await apiFetch(`/api/users/${data.profile.userId}/block`, { method: 'POST' });
    navigate('/app/developers');
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !reportReason.trim()) return;
    await apiFetch('/api/reports', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'user', targetId: data.profile.userId, reason: reportReason }),
    });
    setShowReport(false);
    setReportReason('');
    setFeedback('Report submitted for moderator review.');
  };

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <Link to="/app/developers" className="text-sm font-medium text-[#1877F2] hover:underline">
          ← Back to Find Developers
        </Link>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={feedback} onDismiss={() => setFeedback(null)} />

        {loading || !data ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <>
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                <div className="flex items-center gap-4">
                  <Avatar src={data.profile.avatarUrl} name={data.profile.displayName} size="xl" />
                  <div>
                    <h1 className="text-2xl font-bold text-[#111318]">{data.profile.fullName || data.profile.displayName}</h1>
                    <p className="text-sm text-[#697386]">
                      @{data.profile.username}
                      {[data.profile.specialisation, data.profile.experienceLevel].filter(Boolean).length > 0
                        ? ` · ${[data.profile.specialisation, data.profile.experienceLevel].filter(Boolean).join(' · ')}`
                        : ''}
                    </p>
                    <p className="text-xs text-[#697386] mt-1">
                      {data.profile.isIndependent
                        ? 'Independent Developer'
                        : data.profile.institutionName || 'Institution not specified'}
                      {data.profile.programmeName ? ` · ${data.profile.programmeName}` : ''}
                      {data.profile.academicLevel ? ` · ${data.profile.academicLevel}` : ''}
                      {data.profile.institutionVerified ? ' · Verified Member' : ''}
                      {data.profile.city || data.profile.country
                        ? ` · ${[data.profile.city, data.profile.country].filter(Boolean).join(', ')}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {data.isOwn ? (
                    <Link
                      to="/app/profile"
                      className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
                    >
                      Edit Profile
                    </Link>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={startMessage}
                        className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
                      >
                        Direct Message
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowReport(true)}
                        className="px-3 py-2 text-xs font-medium text-[#697386] bg-[#F5F7FA] rounded-lg"
                      >
                        Report
                      </button>
                      <button
                        type="button"
                        onClick={handleBlock}
                        className="px-3 py-2 text-xs font-medium text-[#DC2626] bg-[#FEF2F2] rounded-lg"
                      >
                        Block
                      </button>
                    </>
                  )}
                </div>
              </div>

              <p className="mt-6 text-sm text-[#111318] leading-relaxed whitespace-pre-line">{data.profile.bio}</p>

              <div className="mt-6 pt-6 border-t border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-[#697386] block">Availability</span>
                  <span className="font-semibold text-[#111318]">{data.profile.availability || 'Not specified'}</span>
                </div>
                <div>
                  <span className="text-[#697386] block">Collaboration Style</span>
                  <span className="font-semibold text-[#111318]">
                    {data.profile.collaborationArrangement || 'Flexible'}
                  </span>
                </div>
                <div>
                  <span className="text-[#697386] block">Project Intent</span>
                  <span className="font-semibold text-[#111318] capitalize">{data.profile.projectIntent}</span>
                </div>
              </div>

              {(data.profile.githubUrl || data.profile.linkedinUrl || data.profile.portfolioUrl) && (
                <div className="mt-6 pt-6 border-t border-[#E5E7EB] flex flex-wrap gap-4 text-xs font-semibold">
                  {data.profile.githubUrl && (
                    <a
                      href={data.profile.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#1877F2] hover:underline"
                    >
                      GitHub <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {data.profile.linkedinUrl && (
                    <a
                      href={data.profile.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#1877F2] hover:underline"
                    >
                      LinkedIn <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {data.profile.portfolioUrl && (
                    <a
                      href={data.profile.portfolioUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#1877F2] hover:underline"
                    >
                      Portfolio <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}
            </div>

            {(data.profile.areasOfInterest.length > 0 ||
              data.profile.preferredCategories.length > 0 ||
              data.profile.professionalInterests.length > 0 ||
              data.profile.achievements.length > 0) && (
              <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-5">
                <h2 className="text-base font-bold text-[#111318]">Interests &amp; Achievements</h2>
                {[
                  ['Areas of interest', data.profile.areasOfInterest],
                  ['Preferred project categories', data.profile.preferredCategories],
                  ['Professional interests', data.profile.professionalInterests],
                ].map(([label, values]) =>
                  Array.isArray(values) && values.length > 0 ? (
                    <div key={String(label)}>
                      <h3 className="mb-2 text-xs font-semibold text-[#697386]">{String(label)}</h3>
                      <div className="flex flex-wrap gap-2">
                        {values.map((value) => (
                          <span key={value} className="rounded-full bg-[#F5F7FA] px-3 py-1 text-xs text-[#111318]">
                            {value}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null,
                )}
                {data.profile.achievements.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-xs font-semibold text-[#697386]">Achievements</h3>
                    <ul className="list-inside list-disc space-y-1 text-sm text-[#111318]">
                      {data.profile.achievements.map((achievement) => <li key={achievement}>{achievement}</li>)}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Technical Skills */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6">
              <h2 className="text-base font-bold text-[#111318] mb-4">Technical Skills &amp; Proficiency</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.profile.skills.map((s) => (
                  <div
                    key={s.skill_id}
                    className="p-3 bg-[#F5F7FA] border border-[#E5E7EB] rounded-lg flex items-center justify-between"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#111318]">{s.skill_name}</div>
                      <div className="text-xs text-[#697386]">{s.category_name}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-semibold text-[#1877F2]">{s.proficiency}</div>
                      <div className="text-[11px] text-[#697386]">
                        {s.experience_type === 'learning' ? 'Actively Learning' : 'Practical'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Projects Created & Joined */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6">
                <h2 className="text-base font-bold text-[#111318] mb-3">Projects Created</h2>
                {data.profile.projectsCreated.length === 0 ? (
                  <p className="text-sm text-[#697386]">No projects created yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.profile.projectsCreated.map((p) => (
                      <Link
                        key={p.id}
                        to={`/app/projects/${p.slug}`}
                        className="block p-3 rounded-lg bg-[#F5F7FA] border border-[#E5E7EB] hover:border-[#1877F2]/50"
                      >
                        <div className="text-sm font-semibold text-[#111318]">{p.title}</div>
                        <div className="text-xs text-[#697386]">
                          {p.category} {p.is_completed ? '· Completed' : ''}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6">
                <h2 className="text-base font-bold text-[#111318] mb-3">Team Contributions</h2>
                {data.profile.projectsJoined.length === 0 ? (
                  <p className="text-sm text-[#697386]">No external team memberships yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.profile.projectsJoined.map((p) => (
                      <Link
                        key={p.id}
                        to={`/app/projects/${p.slug}`}
                        className="block p-3 rounded-lg bg-[#F5F7FA] border border-[#E5E7EB] hover:border-[#1877F2]/50"
                      >
                        <div className="text-sm font-semibold text-[#111318]">{p.title}</div>
                        <div className="text-xs text-[#697386]">
                          Role: {p.role} · {p.category}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {showReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/40 p-4">
          <form onSubmit={handleReport} className="bg-white border border-[#E5E7EB] rounded-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-6">
            <h2 className="text-lg font-bold text-[#111318]">Report Member</h2>
            <textarea
              required
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Describe the guideline violation..."
              className="mt-3 w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
            <div className="mt-4 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowReport(false)}
                className="px-4 py-2 text-sm bg-[#F5F7FA] rounded-lg"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-[#DC2626] rounded-lg">
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </AppLayout>
  );
}

export function OwnProfilePage() {
  const { user, setUser } = useAuth();
  const p = user?.profile;
  const [username, setUsername] = useState(p?.username || '');
  const [fullName, setFullName] = useState(p?.fullName || '');
  const [displayName, setDisplayName] = useState(p?.displayName || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(p?.avatarUrl || null);
  const [country, setCountry] = useState(p?.country || '');
  const [city, setCity] = useState(p?.city || '');
  const [bio, setBio] = useState(p?.bio || '');
  const [areasOfInterestText, setAreasOfInterestText] = useState((p?.areasOfInterest || []).join(', '));
  const [specialisation, setSpecialisation] = useState(p?.specialisation || '');
  const [experienceLevel, setExperienceLevel] = useState(p?.experienceLevel || EXPERIENCE_LEVELS[0]);
  const [availability, setAvailability] = useState(p?.availability || AVAILABILITY_OPTIONS[0]);
  const [collaborationArrangement, setCollaborationArrangement] = useState(
    p?.collaborationArrangement || COLLABORATION_ARRANGEMENTS[0],
  );
  const [projectIntent, setProjectIntent] = useState<'join' | 'lead' | 'both'>(p?.projectIntent || 'both');
  const [githubUrl, setGithubUrl] = useState(p?.githubUrl || '');
  const [linkedinUrl, setLinkedinUrl] = useState(p?.linkedinUrl || '');
  const [portfolioUrl, setPortfolioUrl] = useState(p?.portfolioUrl || '');
  const [achievementsText, setAchievementsText] = useState((p?.achievements || []).join('\n'));
  const [allSkills, setAllSkills] = useState<Array<SkillItem & { category_id?: string }>>([]);
  const [selectedSkills, setSelectedSkills] = useState<
    Array<{ skillId: string; skillName: string; proficiency: SkillProficiency; experienceType: SkillExperienceType }>
  >(() =>
    (p?.skills || []).map((s) => ({
      skillId: s.skillId,
      skillName: s.skillName,
      proficiency: s.proficiency,
      experienceType: s.experienceType,
    })),
  );
  const [skillFilter, setSkillFilter] = useState('');
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [verInstId, setVerInstId] = useState(p?.institutionId || '');
  const [verInstQuery, setVerInstQuery] = useState('');
  const [verCustomSchool, setVerCustomSchool] = useState('');
  const [verEmail, setVerEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ skills: SkillItem[] }>('/api/skills').then((d) => setAllSkills(d.skills)).catch(() => {});
    apiFetch<{ institutions: Institution[] }>('/api/institutions').then((d) => setInstitutions(d.institutions)).catch(() => {});
  }, []);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const payload = await fileToBase64Image(file);
      const res = await apiFetch<{ url: string }>('/api/uploads/image', {
        method: 'POST',
        body: JSON.stringify({ ...payload, purpose: 'avatar' }),
      });
      if (avatarUrl && avatarUrl !== p?.avatarUrl && avatarUrl.startsWith('/api/storage/avatar/')) {
        void apiFetch('/api/uploads/avatar', { method: 'DELETE', body: JSON.stringify({ url: avatarUrl }) }).catch(() => {});
      }
      setAvatarUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const cancelProfileChanges = async () => {
    if (avatarUrl && avatarUrl !== p?.avatarUrl && avatarUrl.startsWith('/api/storage/avatar/')) {
      await apiFetch('/api/uploads/avatar', { method: 'DELETE', body: JSON.stringify({ url: avatarUrl }) }).catch(() => {});
    }
    setFullName(p?.fullName || '');
    setUsername(p?.username || '');
    setDisplayName(p?.displayName || '');
    setAvatarUrl(p?.avatarUrl || null);
    setCountry(p?.country || '');
    setCity(p?.city || '');
    setBio(p?.bio || '');
    setAreasOfInterestText((p?.areasOfInterest || []).join(', '));
    setSpecialisation(p?.specialisation || '');
    setExperienceLevel(p?.experienceLevel || EXPERIENCE_LEVELS[0]);
    setAvailability(p?.availability || AVAILABILITY_OPTIONS[0]);
    setCollaborationArrangement(p?.collaborationArrangement || COLLABORATION_ARRANGEMENTS[0]);
    setProjectIntent(p?.projectIntent || 'both');
    setGithubUrl(p?.githubUrl || '');
    setLinkedinUrl(p?.linkedinUrl || '');
    setPortfolioUrl(p?.portfolioUrl || '');
    setAchievementsText((p?.achievements || []).join('\n'));
    setSelectedSkills((p?.skills || []).map((s) => ({
      skillId: s.skillId,
      skillName: s.skillName,
      proficiency: s.proficiency,
      experienceType: s.experienceType,
    })));
    setError(null);
    setMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMsg(null);
    try {
      const achievements = achievementsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await apiFetch<{ user: AuthenticatedUser }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          // Avoid re-validating legacy usernames unless the member actually edits them.
          username: username.trim() === (p?.username || '') ? undefined : username.trim(),
          fullName,
          displayName,
          avatarUrl,
          country,
          city,
          bio,
          areasOfInterest: areasOfInterestText.split(',').map((item) => item.trim()).filter(Boolean),
          specialisation,
          experienceLevel,
          availability,
          collaborationArrangement,
          projectIntent,
          githubUrl,
          linkedinUrl,
          portfolioUrl,
          achievements,
          skills: selectedSkills.map((s) => ({
            skillId: s.skillId,
            proficiency: s.proficiency,
            experienceType: s.experienceType,
          })),
        }),
      });
      setUser(res.user);
      setMsg('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const isVerOther = verInstId === OTHER_INSTITUTION_VALUE;
  const normalizedVerQuery = verInstQuery.trim().toLowerCase();
  const filteredVerInstitutions = normalizedVerQuery
    ? institutions.filter((inst) => {
        const code = inst.shortCode || (inst as unknown as { short_code?: string }).short_code || '';
        return (
          inst.name.toLowerCase().includes(normalizedVerQuery) ||
          code.toLowerCase().includes(normalizedVerQuery)
        );
      })
    : institutions;

  const handleInstitutionVerify = async () => {
    if (!verInstId) return;
    if (isVerOther && verCustomSchool.trim().length < 2) {
      setError('Please enter the name of your school or institution (at least 2 characters).');
      return;
    }
    setError(null);
    try {
      const res = await apiFetch<{ status: string; user: AuthenticatedUser }>('/api/profile/verify-institution', {
        method: 'POST',
        body: JSON.stringify({
          institutionId: verInstId,
          customInstitutionName: isVerOther ? verCustomSchool.trim() : '',
          institutionalEmail: verEmail,
        }),
      });
      setUser(res.user);
      setMsg(
        res.status === 'verified'
          ? 'Institutional membership verified!'
          : 'Verification request submitted to administrators.',
      );
      if (isVerOther) {
        setVerCustomSchool('');
        setVerInstId(res.user.profile?.institutionId || '');
        apiFetch<{ institutions: Institution[] }>('/api/institutions')
          .then((d) => setInstitutions(d.institutions))
          .catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification request failed.');
    }
  };

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">My Developer Profile</h1>
            <p className="text-sm text-[#697386]">Manage your public member identity, skills, and achievements.</p>
          </div>
          {p && (
            <Link
              to={`/app/developers/${p.username}`}
              className="px-4 py-2 text-xs font-semibold text-[#1877F2] bg-[#1877F2]/10 rounded-lg self-start sm:self-auto whitespace-nowrap"
            >
              View Public Member Card
            </Link>
          )}
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={msg} onDismiss={() => setMsg(null)} />

        <form onSubmit={handleSave} className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-6">
          <div className="flex flex-wrap items-center gap-4">
            <Avatar src={avatarUrl} name={displayName} size="lg" />
            <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-[#F5F7FA] border border-[#E5E7EB] rounded-lg cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Uploading...' : 'Change Photo'}</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={handlePhotoUpload} className="hidden" />
            </label>
            {avatarUrl && (
              <button type="button" disabled={uploading} onClick={() => setAvatarUrl(null)} className="text-xs font-semibold text-[#DC2626] disabled:opacity-50">
                Remove photo
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Username</label>
              <div className="flex items-center rounded-lg border border-[#E5E7EB] px-3.5">
                <span className="text-sm text-[#697386]">@</span>
                <input type="text" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" value={username} onChange={(e) => setUsername(e.target.value)} className="w-full px-2 py-2 text-sm outline-none" />
              </div>
              <p className="mt-1 text-[11px] text-[#697386]">Letters, numbers and underscores; must be unique.</p>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Display Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Country</label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Professional Biography</label>
            <textarea
              rows={3}
              required
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Professional Interests</label>
            <input type="text" value={areasOfInterestText} onChange={(e) => setAreasOfInterestText(e.target.value)} placeholder="AI, open source, fintech" className="w-full px-3.5 py-2 text-sm border border-[#E5E7EB] rounded-lg" />
            <p className="mt-1 text-[11px] text-[#697386]">Separate interests with commas.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Professional Headline</label>
              <input
                type="text"
                value={specialisation}
                onChange={(e) => setSpecialisation(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Experience Level</label>
              <select
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
              >
                {EXPERIENCE_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Availability</label>
              <select
                value={availability}
                onChange={(e) => setAvailability(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
              >
                {AVAILABILITY_OPTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">GitHub URL</label>
              <input
                type="url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">LinkedIn URL</label>
              <input
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Portfolio URL</label>
              <input
                type="url"
                value={portfolioUrl}
                onChange={(e) => setPortfolioUrl(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
          </div>

          {/* Skills editor */}
          <div className="pt-4 border-t border-[#E5E7EB]">
            <h2 className="text-sm font-bold text-[#111318] mb-2">Technical Skills</h2>
            <input
              type="text"
              value={skillFilter}
              onChange={(e) => setSkillFilter(e.target.value)}
              placeholder="Search skills to add..."
              className="w-full sm:w-72 px-3 py-1.5 text-xs border border-[#E5E7EB] rounded-lg mb-3"
            />
            {skillFilter && (
              <div className="flex flex-wrap gap-2 mb-4">
                {allSkills
                  .filter(
                    (s) =>
                      s.name.toLowerCase().includes(skillFilter.toLowerCase()) &&
                      !selectedSkills.some((x) => x.skillId === s.id),
                  )
                  .slice(0, 10)
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() =>
                        setSelectedSkills((prev) => [
                          ...prev,
                          {
                            skillId: s.id,
                            skillName: s.name,
                            proficiency: 'Intermediate',
                            experienceType: 'practical',
                          },
                        ])
                      }
                      className="px-2.5 py-1 text-xs font-medium bg-[#F5F7FA] border border-[#E5E7EB] hover:border-[#1877F2] rounded-md"
                    >
                      + {s.name}
                    </button>
                  ))}
              </div>
            )}

            <div className="space-y-2">
              {selectedSkills.map((s) => (
                <div key={s.skillId} className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-[#F5F7FA] rounded-lg">
                  <span className="text-xs font-semibold text-[#111318]">{s.skillName}</span>
                  <div className="flex items-center gap-2">
                    <select
                      value={s.proficiency}
                      onChange={(e) =>
                        setSelectedSkills((prev) =>
                          prev.map((x) =>
                            x.skillId === s.skillId ? { ...x, proficiency: e.target.value as SkillProficiency } : x,
                          ),
                        )
                      }
                      className="px-2 py-1 text-xs bg-white border border-[#E5E7EB] rounded"
                    >
                      <option value="Beginner">Beginner</option>
                      <option value="Intermediate">Intermediate</option>
                      <option value="Advanced">Advanced</option>
                      <option value="Expert">Expert</option>
                    </select>
                    <select
                      value={s.experienceType}
                      onChange={(e) =>
                        setSelectedSkills((prev) =>
                          prev.map((x) =>
                            x.skillId === s.skillId
                              ? { ...x, experienceType: e.target.value as SkillExperienceType }
                              : x,
                          ),
                        )
                      }
                      className="px-2 py-1 text-xs bg-white border border-[#E5E7EB] rounded"
                    >
                      <option value="practical">Practical</option>
                      <option value="learning">Learning</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setSelectedSkills((prev) => prev.filter((x) => x.skillId !== s.skillId))}
                      className="text-xs text-[#DC2626] px-1.5"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Professional Achievements (one per line)</label>
            <textarea
              rows={3}
              value={achievementsText}
              onChange={(e) => setAchievementsText(e.target.value)}
              placeholder="Built open-source telemetry SDK&#10;Finalist at Campus Engineering Hackathon"
              className="w-full px-3.5 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" disabled={saving || uploading} onClick={() => void cancelProfileChanges()} className="px-5 py-2.5 text-sm font-semibold text-[#5B6472] border border-[#E4E7EC] hover:bg-[#F4F6F9] rounded-lg disabled:opacity-50">
              Cancel changes
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>

        {/* Institution Verification Card */}
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#111318]">Optional Institution Verification</h2>
              <p className="text-xs text-[#697386] mt-0.5">
                Verification status is separate from account activation. Current status:{' '}
                <strong className="text-[#111318] capitalize">{p?.verificationStatus || 'unverified'}</strong>
              </p>
            </div>
            {p?.institutionVerified && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D]">
                <Check className="w-4 h-4" /> Verified
              </span>
            )}
          </div>
          {!p?.institutionVerified && (
            <div className="mt-4 space-y-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#697386] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={verInstQuery}
                  onChange={(e) => setVerInstQuery(e.target.value)}
                  placeholder="Filter institutions (e.g. UNILAG, OAU, ABU...)"
                  className="w-full pl-8 pr-3 py-2 text-xs border border-[#E5E7EB] rounded-lg bg-white"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={verInstId}
                  onChange={(e) => {
                    setVerInstId(e.target.value);
                    if (e.target.value !== OTHER_INSTITUTION_VALUE) {
                      setVerCustomSchool('');
                    }
                  }}
                  className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                >
                  <option value="">Select institution</option>
                  {filteredVerInstitutions.map((i) => {
                    const code = i.shortCode || (i as unknown as { short_code?: string }).short_code || '';
                    return (
                      <option key={i.id} value={i.id}>
                        {i.name}
                        {code ? ` (${code})` : ''}
                      </option>
                    );
                  })}
                  <option value={OTHER_INSTITUTION_VALUE}>
                    Other / My school is not listed
                  </option>
                </select>
                <input
                  type="email"
                  value={verEmail}
                  onChange={(e) => setVerEmail(e.target.value)}
                  placeholder="Institutional email (optional)"
                  className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleInstitutionVerify}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#F27A21] hover:bg-[#D96816] rounded-lg"
                >
                  Verify Membership
                </button>
              </div>
              {isVerOther && (
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={verCustomSchool}
                  onChange={(e) => setVerCustomSchool(e.target.value)}
                  placeholder="Enter the full name of your school / institution"
                  className="w-full px-3 py-2 text-sm border border-[#1877F2]/50 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1877F2]/20"
                />
              )}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}

export function SettingsPage() {
  const { user, setUser, signOut } = useAuth();
  const navigate = useNavigate();
  const p = user?.profile;

  const [allowDirectMessages, setAllowDirectMessages] = useState<'everyone' | 'connections_only'>(
    p?.allowDirectMessages ?? 'everyone',
  );
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const savePrivacy = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ user: AuthenticatedUser }>('/api/settings/privacy', {
        method: 'PUT',
        body: JSON.stringify({ showLocation: true, showInstitution: true, showLinks: true, allowDirectMessages }),
      });
      setUser(res.user);
      setMsg('Privacy settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save privacy settings.');
    }
  };

  const updatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMsg(null);
    try {
      await apiFetch('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: currentPassword || undefined, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setMsg('Account password updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password.');
    }
  };

  const handleDeactivate = async () => {
    await apiFetch('/api/auth/deactivate', { method: 'POST' });
    await signOut();
    navigate('/');
  };

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Account &amp; Privacy Settings</h1>
          <p className="text-sm text-[#697386]">Control what active members can see and manage your access credentials.</p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={msg} onDismiss={() => setMsg(null)} />

        <GitHubAccountCard />

        <form onSubmit={savePrivacy} className="bg-white border border-[#E4E7EC] rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#111318]">Member Profile Visibility</h2>
          <p className="text-sm text-[#697386]">
            Profile details you add, including your location, institution, skills, and professional links, are visible to signed-in active DEVBUILD members. Your account email, authentication details, and private messages remain private.
          </p>
          <div>
            <label className="block text-xs font-semibold text-[#111318] mb-1">Direct Messaging Permissions</label>
            <select
              value={allowDirectMessages}
              onChange={(e) => setAllowDirectMessages(e.target.value as 'everyone' | 'connections_only')}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="everyone">Allow any active DEVBUILD member</option>
              <option value="connections_only">Accepted connections only</option>
            </select>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="px-5 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg">
              Save Privacy Preferences
            </button>
          </div>
        </form>

        <form onSubmit={updatePassword} className="bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#111318]">Password &amp; Access Recovery</h2>
          {user?.authProvider === 'email' ? (
            <>
            <div>
              <label className="block text-xs font-semibold mb-1">Current Password</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">New Password (min 8 chars)</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-5 py-2 text-sm font-semibold text-white bg-[#111318] rounded-lg">
                Update Password
              </button>
            </div>
            </>
          ) : (
            <p className="text-sm text-[#697386]">This account uses Google sign-in. Manage its password through your Google account.</p>
          )}
        </form>

        <div className="bg-white border border-[#FECACA] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#DC2626]">Deactivate Account</h2>
            <p className="text-xs text-[#697386]">
              Deactivating your account signs you out and removes your profile from active discovery.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmDeactivate(true)}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#DC2626] rounded-lg whitespace-nowrap"
          >
            Deactivate
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeactivate}
        title="Deactivate your DEVBUILD account?"
        description="You will be signed out immediately and will no longer appear in developer discovery."
        confirmLabel="Deactivate Account"
        danger
        onConfirm={handleDeactivate}
        onCancel={() => setConfirmDeactivate(false)}
      />
    </AppLayout>
  );
}

export function NotificationsPage() {
  const { refreshUnreadCount } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    apiFetch<{
      notifications: Array<{
        id: string;
        type: string;
        title: string;
        body: string;
        link_url: string;
        is_read: number;
        created_at: string;
      }>;
      preferences: Record<string, number>;
    }>('/api/notifications')
      .then((d) => {
        setNotifications(
          d.notifications.map((n) => ({
            id: n.id,
            type: n.type,
            title: n.title,
            body: n.body,
            linkUrl: n.link_url,
            isRead: Boolean(n.is_read),
            createdAt: n.created_at,
          })),
        );
        if (d.preferences) {
          const mapped: Record<string, boolean> = {};
          for (const k of ['connections', 'messages', 'projects', 'tasks', 'discussions', 'code_reviews', 'showcase', 'admin_notices']) {
            mapped[k] = Boolean(d.preferences[k]);
          }
          setPrefs(mapped);
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id: string) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    await refreshUnreadCount();
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await refreshUnreadCount();
  };

  const deleteNotification = async (id: string) => {
    try {
      await apiFetch(`/api/notifications/${id}`, { method: 'DELETE' });
      setNotifications((previous) => previous.filter((notification) => notification.id !== id));
      await refreshUnreadCount();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not delete this notification.');
    }
  };

  const savePrefs = async () => {
    await apiFetch('/api/notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify(prefs),
    });
    setMsg('Notification preferences updated.');
  };

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">Notifications</h1>
            <p className="text-sm text-[#697386]">Real-time updates on teams, tasks, messages, and reviews.</p>
          </div>
          <button
            type="button"
            onClick={markAllRead}
            className="px-4 py-2 text-xs font-semibold text-[#1877F2] bg-[#1877F2]/10 hover:bg-[#1877F2]/15 rounded-lg"
          >
            Mark all as read
          </button>
        </div>

        <SuccessBanner message={msg} onDismiss={() => setMsg(null)} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8">
            {loading ? (
              <LoadingSkeleton rows={3} />
            ) : notifications.length === 0 ? (
              <EmptyState title="No notifications yet" description="Events from your projects, messages, and discussions will appear here." />
            ) : (
              <div className="bg-white border border-[#E5E7EB] rounded-xl divide-y divide-[#E5E7EB]">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-4 flex items-start justify-between gap-4 ${!n.isRead ? 'bg-[#1877F2]/5' : ''}`}
                  >
                    <div>
                      <Link
                        to={n.linkUrl || '/app/dashboard'}
                        onClick={() => !n.isRead && markRead(n.id)}
                        className="text-sm font-semibold text-[#111318] hover:text-[#1877F2]"
                      >
                        {n.title}
                      </Link>
                      <p className="text-xs text-[#697386] mt-0.5">{n.body}</p>
                      <span className="text-[11px] text-[#697386] mt-1 block">{formatRelativeDate(n.createdAt)}</span>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => markRead(n.id)}
                          className="text-xs font-semibold text-[#1877F2] whitespace-nowrap"
                        >
                          Mark read
                        </button>
                      )}
                      <button type="button" onClick={() => void deleteNotification(n.id)} className="text-xs font-semibold text-[#DC2626] whitespace-nowrap">
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-4">
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#111318]">Notification Preferences</h2>
              {[
                ['connections', 'Connections'],
                ['messages', 'Direct, Group & Project Chats'],
                ['projects', 'Project Applications & Teams'],
                ['tasks', 'Task Assignments & Milestones'],
                ['discussions', 'Discussion Replies & Reactions'],
                ['code_reviews', 'Code Review Feedback'],
                ['showcase', 'Showcase Approvals'],
                ['admin_notices', 'Administrative Notices'],
              ].map(([key, label]) => (
                <label key={key} className="flex items-center gap-2.5 text-xs text-[#111318] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(prefs[key])}
                    onChange={(e) => setPrefs((prev) => ({ ...prev, [key]: e.target.checked }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
              <button
                type="button"
                onClick={savePrefs}
                className="w-full mt-2 py-2 text-xs font-semibold text-white bg-[#1877F2] rounded-lg"
              >
                Save Preferences
              </button>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
