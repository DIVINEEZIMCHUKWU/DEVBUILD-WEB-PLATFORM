import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ExternalLink,
  GitBranch,
  GitCommit,
  GitPullRequest,
  Link2,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
  Unlink,
  UserPlus,
} from 'lucide-react';
import { apiFetch } from '../client/api';
import { ErrorBanner, LoadingSkeleton, SuccessBanner, formatRelativeDate } from './ui';

interface CollaboratorInvite {
  id: string;
  user_id: string | null;
  github_username: string;
  permission: 'pull' | 'triage' | 'push' | 'maintain';
  status: 'invited' | 'accepted' | 'revoked' | 'failed';
  last_error: string;
  updated_at: string;
}

interface ActivityEvent {
  id: string;
  event_type: string;
  title: string;
  author_login: string;
  branch: string;
  url: string;
  summary: string;
  occurred_at: string;
}

interface ProjectGitHubData {
  oauthConfigured: boolean;
  orgName: string | null;
  userConnected: boolean;
  canManage: boolean;
  repository: null | {
    id: string;
    githubRepoId: number;
    ownerLogin: string;
    repoName: string;
    fullName: string;
    repoUrl: string;
    ownershipType: 'creator' | 'organization';
    defaultBranch: string;
    isPrivate: boolean;
    webhookStatus: string;
    lastSyncedAt: string | null;
    lastSyncError: string;
  };
  collaborators?: CollaboratorInvite[];
  activity?: ActivityEvent[];
  syncError?: string;
  live?: null | {
    description: string;
    stars: number;
    forks: number;
    openIssuesCount: number;
    language: string | null;
    updatedAt: string;
    branches: Array<{ name: string; sha: string; protected: boolean }>;
    commits: Array<{ sha: string; message: string; author: string; date: string; url: string }>;
    pullRequests: Array<{
      number: number;
      title: string;
      body: string;
      state: string;
      merged: boolean;
      author: string;
      sourceBranch: string;
      targetBranch: string;
      reviewStatus: string;
      url: string;
      createdAt: string;
      updatedAt: string;
    }>;
    issues: Array<{
      number: number;
      title: string;
      state: string;
      author: string;
      labels: string[];
      comments: number;
      url: string;
      createdAt: string;
      closedAt: string | null;
    }>;
    releases: Array<{
      id: number;
      tagName: string;
      name: string;
      author: string;
      publishedAt: string;
      url: string;
      prerelease: boolean;
    }>;
    contributionOverview: Array<{
      login: string;
      commits: number;
      pullRequests: number;
      reviews: number;
      issuesResolved: number;
    }>;
    rateRemaining?: number;
  };
}

interface WorkspaceGitHubPanelProps {
  slug: string;
  isLead: boolean;
  members: Array<{ user_id: string; display_name: string; username: string }>;
  repoUrl: string;
  setRepoUrl: (v: string) => void;
  liveUrl: string;
  setLiveUrl: (v: string) => void;
  docsUrl: string;
  setDocsUrl: (v: string) => void;
  prUrlsText: string;
  setPrUrlsText: (v: string) => void;
  onSaveLinks: (e: React.FormEvent) => void;
}

type SubView = 'overview' | 'commits' | 'prs' | 'issues' | 'releases' | 'collaborators';

export function WorkspaceGitHubPanel({
  slug,
  isLead,
  members,
  repoUrl,
  setRepoUrl,
  liveUrl,
  setLiveUrl,
  docsUrl,
  setDocsUrl,
  prUrlsText,
  setPrUrlsText,
  onSaveLinks,
}: WorkspaceGitHubPanelProps) {
  const [data, setData] = useState<ProjectGitHubData | null>(null);
  const [loading, setLoading] = useState(true);
  const [subView, setSubView] = useState<SubView>('overview');
  const [mode, setMode] = useState<'connect' | 'create'>('connect');
  const [connectInput, setConnectInput] = useState('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPrivate, setNewPrivate] = useState(false);
  const [newOwnership, setNewOwnership] = useState<'creator' | 'organization'>('creator');
  const [myRepos, setMyRepos] = useState<Array<{ id: number; fullName: string; isPrivate: boolean }>>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [inviteUser, setInviteUser] = useState('');
  const [invitePerm, setInvitePerm] = useState<'pull' | 'triage' | 'push' | 'maintain'>('push');
  const [inviteMemberId, setInviteMemberId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<ProjectGitHubData>(`/api/projects/${slug}/github`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load GitHub repository details.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMyRepos = async () => {
    setLoadingRepos(true);
    setError(null);
    try {
      const res = await apiFetch<{ repos: Array<{ id: number; fullName: string; isPrivate: boolean }> }>(
        '/api/github/my-repos',
      );
      setMyRepos(res.repos);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not fetch your GitHub repositories.');
    } finally {
      setLoadingRepos(false);
    }
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ fullName: string; webhookStatus: string }>(`/api/projects/${slug}/github/connect`, {
        method: 'POST',
        body: JSON.stringify({ repo: connectInput }),
      });
      setConnectInput('');
      setMsg(`Connected primary repository ${res.fullName}. Webhook status: ${res.webhookStatus}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect repository.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ fullName: string; webhookStatus: string }>(`/api/projects/${slug}/github/create`, {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          description: newDesc,
          isPrivate: newPrivate,
          ownershipType: newOwnership,
        }),
      });
      setNewName('');
      setNewDesc('');
      setMsg(`Created and connected ${res.fullName}. Webhook status: ${res.webhookStatus}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create GitHub repository.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/api/projects/${slug}/github`, { method: 'DELETE' });
      setMsg('Primary repository disconnected from this project.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not disconnect repository.');
    } finally {
      setBusy(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/projects/${slug}/github/collaborators`, {
        method: 'POST',
        body: JSON.stringify({
          githubUsername: inviteUser,
          permission: invitePerm,
          userId: inviteMemberId || undefined,
        }),
      });
      setInviteUser('');
      setInviteMemberId('');
      setMsg(res.message);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not invite collaborator.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (username: string) => {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/api/projects/${slug}/github/collaborators/${encodeURIComponent(username)}`, {
        method: 'DELETE',
      });
      setMsg(`Revoked GitHub repository access for @${username}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke collaborator.');
    } finally {
      setBusy(false);
    }
  };

  const reviewBadge = (status: string) => {
    if (status === 'merged') return 'bg-[#EEF2FF] text-[#1652C8]';
    if (status === 'approved') return 'bg-[#F0FDF4] text-[#15803D]';
    if (status === 'changes_requested') return 'bg-[#FEF2F2] text-[#DC2626]';
    return 'bg-[#F4F6F9] text-[#5B6472]';
  };

  return (
    <div className="space-y-6">
      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={msg} onDismiss={() => setMsg(null)} />

      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : !data ? null : !data.repository ? (
        <div className="bg-white border border-[#E4E7EC] rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[#0F141C]">Connect a Primary GitHub Repository</h2>
              <p className="text-xs text-[#5B6472] mt-1 max-w-2xl leading-relaxed">
                Each DEVBUILD project links to one primary GitHub repository. GitHub remains your version-control and
                code-execution environment — DEVBUILD synchronizes live branches, commits, pull requests, issues, and
                collaborator invites around it.
              </p>
            </div>
            {!data.userConnected && (
              <Link
                to="/app/settings"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg whitespace-nowrap shrink-0"
              >
                Connect GitHub in Settings
              </Link>
            )}
          </div>

          {!data.oauthConfigured && (
            <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E]">
              GitHub OAuth is not configured on the server yet. Add <code>APP_URL</code>,{' '}
              <code>GITHUB_CLIENT_ID</code>, and <code>GITHUB_CLIENT_SECRET</code> in your server environment to enable
              live repository creation and sync.
            </div>
          )}

          {data.canManage ? (
            data.userConnected ? (
              <div className="space-y-4">
                <div className="inline-flex rounded-lg border border-[#E4E7EC] p-1 bg-[#F4F6F9]">
                  <button
                    type="button"
                    onClick={() => setMode('connect')}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      mode === 'connect' ? 'bg-white text-[#0F141C] shadow-xs' : 'text-[#5B6472]'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5 inline mr-1.5" />
                    Connect Existing
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('create')}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      mode === 'create' ? 'bg-white text-[#0F141C] shadow-xs' : 'text-[#5B6472]'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5 inline mr-1.5" />
                    Create New Repository
                  </button>
                </div>

                {mode === 'connect' ? (
                  <form onSubmit={handleConnect} className="space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        required
                        value={connectInput}
                        onChange={(e) => setConnectInput(e.target.value)}
                        placeholder="owner/repository or https://github.com/owner/repo"
                        className="flex-1 px-3.5 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#1652C8]"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-5 py-2 text-sm font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg disabled:opacity-50 whitespace-nowrap"
                      >
                        {busy ? 'Connecting...' : 'Connect Repository'}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => void loadMyRepos()}
                        disabled={loadingRepos}
                        className="text-xs font-semibold text-[#1652C8] hover:underline"
                      >
                        {loadingRepos ? 'Loading repositories...' : 'Browse my accessible GitHub repositories'}
                      </button>
                    </div>
                    {myRepos.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pt-1">
                        {myRepos.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setConnectInput(r.fullName)}
                            className="text-left px-3 py-2 text-xs rounded-lg border border-[#E4E7EC] hover:border-[#1652C8] hover:bg-[#F4F6F9] flex items-center justify-between gap-2"
                          >
                            <span className="font-medium text-[#0F141C] truncate">{r.fullName}</span>
                            <span className="text-[11px] text-[#5B6472] shrink-0">
                              {r.isPrivate ? 'Private' : 'Public'}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </form>
                ) : (
                  <form onSubmit={handleCreate} className="space-y-3 max-w-2xl">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#0F141C] mb-1">Repository Name</label>
                        <input
                          type="text"
                          required
                          value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                          placeholder="my-devbuild-product"
                          className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#0F141C] mb-1">Ownership</label>
                        <select
                          value={newOwnership}
                          onChange={(e) => setNewOwnership(e.target.value as 'creator' | 'organization')}
                          className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                        >
                          <option value="creator">My Personal GitHub Account</option>
                          <option value="organization" disabled={!data.orgName}>
                            DEVBUILD Organization {data.orgName ? `(@${data.orgName})` : '(Not configured)'}
                          </option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0F141C] mb-1">Description</label>
                      <input
                        type="text"
                        value={newDesc}
                        onChange={(e) => setNewDesc(e.target.value)}
                        placeholder="Short repository description"
                        className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-[#0F141C]">
                      <input
                        type="checkbox"
                        checked={newPrivate}
                        onChange={(e) => setNewPrivate(e.target.checked)}
                      />
                      <span>Create as a private repository</span>
                    </label>
                    <div>
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-5 py-2 text-sm font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg disabled:opacity-50"
                      >
                        {busy ? 'Creating on GitHub...' : 'Create & Connect Repository'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#5B6472]">
                Connect your GitHub account in Settings first so you can create or link a repository to this project.
              </p>
            )
          ) : (
            <p className="text-xs text-[#5B6472]">
              No GitHub repository has been linked yet. The project owner or an admin can link one here.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Connected Repo Header */}
          <div className="bg-white border border-[#E4E7EC] rounded-2xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5B6472]">
                  <span className="font-semibold text-[#1652C8]">
                    {data.repository.ownershipType === 'organization' ? 'Organization Repo' : 'Creator Repo'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{data.repository.isPrivate ? 'Private' : 'Public'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Default branch: {data.repository.defaultBranch}</span>
                  <span aria-hidden="true">·</span>
                  <span>Webhook: {data.repository.webhookStatus}</span>
                </div>
                <a
                  href={data.repository.repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-2 text-xl font-bold text-[#0F141C] hover:text-[#1652C8]"
                >
                  {data.repository.fullName}
                  <ExternalLink className="w-4 h-4" />
                </a>
                {data.live?.description && (
                  <p className="mt-1.5 text-sm text-[#5B6472]">{data.live.description}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void load()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F141C] bg-[#F4F6F9] border border-[#E4E7EC] hover:bg-[#E4E7EC]/60 rounded-lg"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sync
                </button>
                {data.canManage && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDisconnect()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#DC2626] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    Disconnect
                  </button>
                )}
              </div>
            </div>

            {data.syncError && (
              <div className="mt-4 p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{data.syncError}</span>
              </div>
            )}

            {/* Sub-tabs */}
            <div className="mt-5 pt-4 border-t border-[#E4E7EC] flex flex-wrap gap-2">
              {(
                [
                  ['overview', 'Overview & Activity'],
                  ['commits', `Commits (${data.live?.commits.length ?? 0})`],
                  ['prs', `Pull Requests (${data.live?.pullRequests.length ?? 0})`],
                  ['issues', `Issues (${data.live?.issues.length ?? 0})`],
                  ['releases', `Releases (${data.live?.releases.length ?? 0})`],
                  ['collaborators', `Team Access (${data.collaborators?.length ?? 0})`],
                ] as Array<[SubView, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSubView(id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    subView === id
                      ? 'bg-[#1652C8] text-white'
                      : 'bg-[#F4F6F9] text-[#5B6472] hover:text-[#0F141C]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Sub-view Content */}
          {subView === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 space-y-5">
                <div className="bg-white border border-[#E4E7EC] rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-[#0F141C] flex items-center gap-2">
                    <GitBranch className="w-4 h-4 text-[#1652C8]" />
                    Branches
                  </h3>
                  {!data.live || data.live.branches.length === 0 ? (
                    <p className="text-xs text-[#5B6472]">No branch data available yet.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {data.live.branches.map((b) => (
                        <span
                          key={b.name}
                          className="px-2.5 py-1 text-xs bg-[#F4F6F9] border border-[#E4E7EC] rounded-md font-mono text-[#0F141C]"
                        >
                          {b.name} <span className="text-[#5B6472]">{b.sha}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-[#E4E7EC] rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-[#0F141C]">Contribution Activity Overview</h3>
                  <p className="text-[11px] text-[#5B6472] leading-relaxed">
                    Activity evidence from recent commits, pull requests, code reviews, and resolved issues. This is
                    NOT a developer ranking — designers, product managers, and coordinators contribute vital work that
                    does not appear as commits.
                  </p>
                  {!data.live || data.live.contributionOverview.length === 0 ? (
                    <p className="text-xs text-[#5B6472]">No recent GitHub activity recorded.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#E4E7EC] text-[#5B6472]">
                            <th className="py-2 pr-3">GitHub User</th>
                            <th className="py-2 px-2">Commits</th>
                            <th className="py-2 px-2">PRs</th>
                            <th className="py-2 px-2">Reviews</th>
                            <th className="py-2 pl-2">Issues Closed</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E4E7EC] tabular-nums">
                          {data.live.contributionOverview.map((c) => (
                            <tr key={c.login}>
                              <td className="py-2 pr-3 font-semibold text-[#0F141C]">@{c.login}</td>
                              <td className="py-2 px-2 text-[#5B6472]">{c.commits}</td>
                              <td className="py-2 px-2 text-[#5B6472]">{c.pullRequests}</td>
                              <td className="py-2 px-2 text-[#5B6472]">{c.reviews}</td>
                              <td className="py-2 pl-2 text-[#5B6472]">{c.issuesResolved}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-[#E4E7EC] rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-[#0F141C]">Webhook Activity Timeline</h3>
                {!data.activity || data.activity.length === 0 ? (
                  <p className="text-xs text-[#5B6472]">
                    No webhook deliveries recorded yet. Events appear automatically here once GitHub sends push, PR,
                    review, issue, or release webhooks.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto">
                    {data.activity.map((ev) => (
                      <div key={ev.id} className="p-3 rounded-xl bg-[#F4F6F9] border border-[#E4E7EC] text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#1652C8] uppercase tracking-wider text-[10px]">
                            {ev.event_type.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[#5B6472]">{formatRelativeDate(ev.occurred_at)}</span>
                        </div>
                        <p className="font-medium text-[#0F141C]">
                          {ev.url ? (
                            <a href={ev.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                              {ev.title}
                            </a>
                          ) : (
                            ev.title
                          )}
                        </p>
                        {ev.summary && <p className="text-[#5B6472] line-clamp-2">{ev.summary}</p>}
                        {ev.author_login && <p className="text-[11px] text-[#5B6472]">by @{ev.author_login}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {subView === 'commits' && (
            <div className="bg-white border border-[#E4E7EC] rounded-2xl p-5 space-y-2.5">
              {!data.live || data.live.commits.length === 0 ? (
                <p className="text-xs text-[#5B6472]">No recent commits returned by GitHub.</p>
              ) : (
                data.live.commits.map((c) => (
                  <div
                    key={c.sha}
                    className="p-3 rounded-xl bg-[#F4F6F9] border border-[#E4E7EC] flex items-start justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <a
                        href={c.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-semibold text-[#0F141C] hover:text-[#1652C8] inline-flex items-center gap-1.5"
                      >
                        <GitCommit className="w-4 h-4 text-[#1652C8] shrink-0" />
                        <span className="truncate">{c.message}</span>
                      </a>
                      <p className="text-xs text-[#5B6472] mt-0.5">
                        {c.author} · {c.date ? formatRelativeDate(c.date) : ''}
                      </p>
                    </div>
                    <code className="text-xs font-mono text-[#5B6472] shrink-0">{c.sha}</code>
                  </div>
                ))
              )}
            </div>
          )}

          {subView === 'prs' && (
            <div className="bg-white border border-[#E4E7EC] rounded-2xl p-5 space-y-3">
              <p className="text-xs text-[#5B6472]">
                Pull request summaries sync from GitHub. All code changes, reviews, and merges happen directly on GitHub.
              </p>
              {!data.live || data.live.pullRequests.length === 0 ? (
                <p className="text-xs text-[#5B6472]">No pull requests found for this repository.</p>
              ) : (
                data.live.pullRequests.map((pr) => (
                  <div key={pr.number} className="p-4 rounded-xl bg-[#F4F6F9] border border-[#E4E7EC] space-y-1.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <a
                        href={pr.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-bold text-[#0F141C] hover:text-[#1652C8] inline-flex items-center gap-1.5"
                      >
                        <GitPullRequest className="w-4 h-4 text-[#1652C8] shrink-0" />
                        <span>
                          #{pr.number} {pr.title}
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                      <span className={`px-2 py-0.5 text-[11px] font-semibold rounded-md ${reviewBadge(pr.reviewStatus)}`}>
                        {pr.reviewStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-[#5B6472]">
                      by @{pr.author} · <span className="font-mono">{pr.sourceBranch}</span> →{' '}
                      <span className="font-mono">{pr.targetBranch}</span> · {pr.state}
                    </p>
                    {pr.body && <p className="text-xs text-[#5B6472] line-clamp-2">{pr.body}</p>}
                  </div>
                ))
              )}
            </div>
          )}

          {subView === 'issues' && (
            <div className="bg-white border border-[#E4E7EC] rounded-2xl p-5 space-y-2.5">
              {!data.live || data.live.issues.length === 0 ? (
                <p className="text-xs text-[#5B6472]">No issues found for this repository.</p>
              ) : (
                data.live.issues.map((it) => (
                  <div
                    key={it.number}
                    className="p-3.5 rounded-xl bg-[#F4F6F9] border border-[#E4E7EC] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <a
                        href={it.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-semibold text-[#0F141C] hover:text-[#1652C8]"
                      >
                        #{it.number} {it.title}
                      </a>
                      <p className="text-xs text-[#5B6472] mt-0.5">
                        by @{it.author} · {it.comments} comments {it.labels.length ? `· ${it.labels.join(', ')}` : ''}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-md ${
                        it.state === 'open' ? 'bg-[#F0FDF4] text-[#15803D]' : 'bg-[#EEF2FF] text-[#1652C8]'
                      }`}
                    >
                      {it.state}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {subView === 'releases' && (
            <div className="bg-white border border-[#E4E7EC] rounded-2xl p-5 space-y-2.5">
              {!data.live || data.live.releases.length === 0 ? (
                <p className="text-xs text-[#5B6472]">No releases published on GitHub yet.</p>
              ) : (
                data.live.releases.map((rel) => (
                  <div
                    key={rel.id}
                    className="p-3.5 rounded-xl bg-[#F4F6F9] border border-[#E4E7EC] flex items-center justify-between gap-3"
                  >
                    <div>
                      <a
                        href={rel.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-semibold text-[#0F141C] hover:text-[#1652C8] inline-flex items-center gap-1.5"
                      >
                        <Tag className="w-4 h-4 text-[#E86C17]" />
                        <span>{rel.name}</span>
                      </a>
                      <p className="text-xs text-[#5B6472] mt-0.5">
                        {rel.tagName} · by @{rel.author} {rel.publishedAt ? `· ${formatRelativeDate(rel.publishedAt)}` : ''}
                      </p>
                    </div>
                    {rel.prerelease && <span className="text-[11px] font-semibold text-[#E86C17]">Pre-release</span>}
                  </div>
                ))
              )}
            </div>
          )}

          {subView === 'collaborators' && (
            <div className="bg-white border border-[#E4E7EC] rounded-2xl p-5 space-y-4">
              <div className="text-xs text-[#5B6472] leading-relaxed">
                Grant or revoke actual GitHub repository permissions for approved project members. Invited members
                must accept their GitHub invitation (via email or <strong>github.com/notifications</strong>) before
                push/maintain permissions become active. When a member leaves the project, review and revoke access here.
              </div>

              {data.canManage && (
                <form onSubmit={handleInvite} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-semibold text-[#0F141C] mb-1">GitHub Username</label>
                    <input
                      type="text"
                      required
                      value={inviteUser}
                      onChange={(e) => setInviteUser(e.target.value)}
                      placeholder="octocat"
                      className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-[#0F141C] mb-1">Project Member (Optional)</label>
                    <select
                      value={inviteMemberId}
                      onChange={(e) => setInviteMemberId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                    >
                      <option value="">Unlinked</option>
                      {members.map((m) => (
                        <option key={m.user_id} value={m.user_id}>
                          {m.display_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-[#0F141C] mb-1">GitHub Permission</label>
                    <select
                      value={invitePerm}
                      onChange={(e) => setInvitePerm(e.target.value as 'pull' | 'triage' | 'push' | 'maintain')}
                      className="w-full px-3 py-2 text-xs border border-[#E4E7EC] rounded-lg bg-white"
                    >
                      <option value="pull">Read (pull)</option>
                      <option value="triage">Triage</option>
                      <option value="push">Write (push)</option>
                      <option value="maintain">Maintain</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg disabled:opacity-50"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Invite
                    </button>
                  </div>
                </form>
              )}

              {!data.collaborators || data.collaborators.length === 0 ? (
                <p className="text-xs text-[#5B6472]">No GitHub collaborator invitations sent yet.</p>
              ) : (
                <div className="divide-y divide-[#E4E7EC] border-t border-[#E4E7EC]">
                  {data.collaborators.map((c) => (
                    <div key={c.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-semibold text-[#0F141C]">@{c.github_username}</p>
                        <p className="text-[#5B6472]">
                          Permission: {c.permission} · Status: {c.status}
                          {c.last_error ? ` · ${c.last_error}` : ''}
                        </p>
                      </div>
                      {data.canManage && c.status !== 'revoked' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRevoke(c.github_username)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#DC2626] border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="w-3 h-3" />
                          Revoke
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Deployment & Docs Links (retained from existing workspace settings) */}
      <form onSubmit={onSaveLinks} className="bg-white border border-[#E4E7EC] rounded-2xl p-6 space-y-4">
        <h3 className="text-sm font-bold text-[#0F141C]">Deployment &amp; Documentation Links</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Repository URL</label>
            <input
              type="url"
              disabled={!isLead}
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="https://github.com/team/repo"
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Live Deployment URL</label>
            <input
              type="url"
              disabled={!isLead}
              value={liveUrl}
              onChange={(e) => setLiveUrl(e.target.value)}
              placeholder="https://app.example.com"
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Documentation URL</label>
            <input
              type="url"
              disabled={!isLead}
              value={docsUrl}
              onChange={(e) => setDocsUrl(e.target.value)}
              placeholder="https://docs.example.com"
              className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Additional Pull Request Links (one per line)</label>
          <textarea
            rows={2}
            disabled={!isLead}
            value={prUrlsText}
            onChange={(e) => setPrUrlsText(e.target.value)}
            placeholder="https://github.com/team/repo/pull/12"
            className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
          />
        </div>
        {isLead && (
          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#0F141C] hover:bg-[#1B2432] rounded-lg">
              Save Links
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
