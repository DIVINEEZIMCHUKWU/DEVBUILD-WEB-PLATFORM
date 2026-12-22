import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Search,
  Shield,
  Star,
  Trash2,
} from 'lucide-react';
import { apiFetch, ApiError } from '../client/api';
import { useAuth } from '../client/AuthContext';
import { AdminLayout } from '../components/Layouts';
import {
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  StatusLabel,
  SuccessBanner,
  formatRelativeDate,
} from '../components/ui';
import { PROJECT_CATEGORIES } from '../shared/types';

// ==================== SHARED MINI BAR CHART (LIVE DB DATA) ====================

function HorizontalBarChart({
  title,
  items,
  color = '#1877F2',
  emptyText = 'No recorded activity yet.',
}: {
  title: string;
  items: Array<{ label: string; count: number }>;
  color?: string;
  emptyText?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <Card className="p-5 space-y-4">
      <h3 className="text-sm font-semibold text-[#111318]">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-[#697386] py-6 text-center">{emptyText}</p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#111318] font-medium truncate pr-2">{item.label}</span>
                <span className="text-[#697386] tabular-nums font-semibold">{item.count}</span>
              </div>
              <div className="h-2 bg-[#F5F7FA] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.max(item.count > 0 ? 6 : 0, Math.round((item.count / max) * 100))}%`,
                    backgroundColor: color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function TrendSparkChart({
  title,
  points,
  color = '#1877F2',
}: {
  title: string;
  points: Array<{ day: string; count: number }>;
  color?: string;
}) {
  const max = Math.max(1, ...points.map((p) => p.count));
  const total = points.reduce((s, p) => s + p.count, 0);

  return (
    <Card className="p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#111318]">{title}</h3>
        <span className="text-xs font-semibold text-[#697386] tabular-nums">Total: {total}</span>
      </div>
      {points.length === 0 ? (
        <p className="text-xs text-[#697386] py-6 text-center">No records in this timeframe yet.</p>
      ) : (
        <>
          <div className="h-24 flex items-end gap-1.5 pt-2">
            {points.slice(-14).map((p) => (
              <div key={p.day} className="flex-1 flex flex-col items-center gap-1 group">
                <div
                  className="w-full rounded-t transition-all"
                  title={`${p.day}: ${p.count}`}
                  style={{
                    height: `${Math.max(10, Math.round((p.count / max) * 100))}%`,
                    backgroundColor: color,
                  }}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-between text-[10px] text-[#697386] tabular-nums">
            <span>{points[Math.max(0, points.length - 14)]?.day}</span>
            <span>{points[points.length - 1]?.day}</span>
          </div>
        </>
      )}
    </Card>
  );
}

// ==================== A. ADMIN OVERVIEW ====================

interface AdminOverviewResponse {
  kpis: {
    totalUsers: number;
    activeMembers: number;
    incompleteProfiles: number;
    suspendedAccounts: number;
    verifiedMembers: number;
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    pendingApplications: number;
    totalConversations: number;
    communityDiscussions: number;
    pendingReports: number;
    publishedShowcase: number;
  };
  charts: {
    registrationTrends: Array<{ day: string; count: number }>;
    activeUserTrends: Array<{ day: string; count: number }>;
    projectCreationTrends: Array<{ day: string; count: number }>;
    projectCompletionTrends: Array<{ day: string; count: number }>;
    communityEngagement: Array<{ label: string; count: number }>;
    membersByInstitution: Array<{ label: string; count: number }>;
  };
}

export function AdminOverviewPage() {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<AdminOverviewResponse>('/api/admin/overview')
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load admin overview.'))
      .finally(() => setLoading(false));
  }, []);

  const kpiCards = data
    ? [
        { label: 'Total Registered Users', value: data.kpis.totalUsers, link: '/admin/users' },
        { label: 'Active Members', value: data.kpis.activeMembers, link: '/admin/users?state=active' },
        { label: 'Incomplete Profiles', value: data.kpis.incompleteProfiles, link: '/admin/users' },
        { label: 'Suspended Accounts', value: data.kpis.suspendedAccounts, link: '/admin/users', warn: data.kpis.suspendedAccounts > 0 },
        { label: 'Verified Members', value: data.kpis.verifiedMembers, link: '/admin/institutions' },
        { label: 'Total Projects', value: data.kpis.totalProjects, link: '/admin/projects' },
        { label: 'Active Projects', value: data.kpis.activeProjects, link: '/admin/projects' },
        { label: 'Completed Projects', value: data.kpis.completedProjects, link: '/admin/projects' },
        { label: 'Pending Applications', value: data.kpis.pendingApplications, link: '/admin/projects' },
        { label: 'Total Conversations', value: data.kpis.totalConversations, link: '/admin/analytics' },
        { label: 'Community Discussions', value: data.kpis.communityDiscussions, link: '/admin/discussions' },
        { label: 'Pending Reports', value: data.kpis.pendingReports, link: '/admin/reports', warn: data.kpis.pendingReports > 0 },
        { label: 'Published Showcase', value: data.kpis.publishedShowcase, link: '/admin/showcase' },
      ]
    : [];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">Platform Overview</h1>
            <p className="text-sm text-[#697386]">
              Live database metrics across DEVBUILD members, projects, discussions, and safety moderation.
            </p>
          </div>
          <Link
            to="/admin/analytics"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg self-start"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Reports</span>
          </Link>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        {loading || !data ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {kpiCards.map((k) => (
                <Link
                  key={k.label}
                  to={k.link}
                  className="bg-white border border-[#E5E7EB] hover:border-[#1877F2]/50 rounded-xl p-4 transition-colors"
                >
                  <div className="text-xs font-medium text-[#697386]">{k.label}</div>
                  <div
                    className={`mt-2 text-2xl font-bold tabular-nums ${
                      k.warn ? 'text-[#F27A21]' : 'text-[#111318]'
                    }`}
                  >
                    {k.value}
                  </div>
                </Link>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <TrendSparkChart title="Registration Trends" points={data.charts.registrationTrends} color="#1877F2" />
              <TrendSparkChart title="Active User Trends" points={data.charts.activeUserTrends} color="#15803D" />
              <TrendSparkChart title="Project Creation Trends" points={data.charts.projectCreationTrends} color="#F27A21" />
              <TrendSparkChart title="Project Completion Trends" points={data.charts.projectCompletionTrends} color="#111318" />
              <HorizontalBarChart
                title="Community Engagement by Category"
                items={data.charts.communityEngagement}
                color="#1877F2"
              />
              <HorizontalBarChart
                title="Members by Institution & Independent"
                items={data.charts.membersByInstitution}
                color="#F27A21"
              />
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}

// ==================== B. USER MANAGEMENT ====================

interface AdminUserRow {
  id: string;
  email: string;
  auth_provider: string;
  account_state: string;
  onboarding_step: number;
  role: string;
  username: string | null;
  full_name: string | null;
  display_name: string | null;
  is_independent: number | null;
  institution_verified: number | null;
  institution_name: string | null;
  specialisation: string | null;
  report_count: number;
  created_at: string;
}

export function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [q, setQ] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (stateFilter) qs.set('state', stateFilter);
      if (roleFilter) qs.set('role', roleFilter);
      const data = await apiFetch<{ users: AdminUserRow[] }>(`/api/admin/users?${qs.toString()}`);
      setUsers(data.users);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [q, roleFilter, stateFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadUsers(), 200);
    return () => window.clearTimeout(t);
  }, [loadUsers]);

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">User Management</h1>
          <p className="text-sm text-[#697386]">
            Inspect accounts, onboarding progress, institution verification, and account statuses.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        <Card className="p-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2 relative">
              <Search className="w-4 h-4 text-[#697386] absolute left-3 top-2.5" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by email, name, or username..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <select
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="">All Account States</option>
              <option value="registered">Registered</option>
              <option value="onboarding_incomplete">Onboarding Incomplete</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="deactivated">Deactivated</option>
            </select>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="">All Roles</option>
              <option value="member">Member</option>
              <option value="moderator">Moderator</option>
              <option value="admin">Administrator</option>
              <option value="super_admin">Super Administrator</option>
            </select>
          </div>
        </Card>

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Account State</th>
                  <th className="px-4 py-3">Institution</th>
                  <th className="px-4 py-3">Reports</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F5F7FA]/60">
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#111318]">
                        {u.display_name || u.full_name || 'Unfinished Profile'}
                      </div>
                      <div className="text-xs text-[#697386]">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel tone={u.role === 'super_admin' ? 'orange' : u.role === 'member' ? 'neutral' : 'blue'}>
                        {u.role.replace('_', ' ').toUpperCase()}
                      </StatusLabel>
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel
                        tone={
                          u.account_state === 'active'
                            ? 'green'
                            : u.account_state === 'suspended' || u.account_state === 'deactivated'
                              ? 'red'
                              : 'orange'
                        }
                      >
                        {u.account_state}
                      </StatusLabel>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#697386]">
                      {u.is_independent
                        ? 'Independent'
                        : u.institution_name
                          ? `${u.institution_name}${u.institution_verified ? ' (Verified)' : ''}`
                          : '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-xs">
                      {u.report_count > 0 ? (
                        <span className="text-[#DC2626] font-semibold">{u.report_count}</span>
                      ) : (
                        '0'
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#697386] whitespace-nowrap">
                      {formatRelativeDate(u.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/admin/users/${u.id}`}
                        className="text-xs font-semibold text-[#1877F2] hover:underline"
                      >
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}

export function AdminUserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user: currentStaff } = useAuth();
  const [detail, setDetail] = useState<{
    user: Record<string, unknown>;
    activity: {
      projectsOwned: Array<{ id: string; title: string; slug: string; recruitment_status: string }>;
      discussionsCount: number;
      reportsAgainst: Array<{ id: string; reason: string; status: string; created_at: string }>;
    };
  } | null>(null);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const d = await apiFetch<typeof detail>(`/api/admin/users/${id}`);
      setDetail(d);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load user.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const updateState = async (accountState: 'active' | 'suspended' | 'deactivated') => {
    if (!id) return;
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${id}/state`, {
        method: 'PATCH',
        body: JSON.stringify({ accountState, reason }),
      });
      setSuccess(`Account state updated to ${accountState}.`);
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update account state.');
    }
  };

  const toggleVerify = async (verified: boolean) => {
    if (!id) return;
    try {
      await apiFetch(`/api/admin/users/${id}/verify-institution`, {
        method: 'POST',
        body: JSON.stringify({ verified }),
      });
      setSuccess(verified ? 'Institution verified.' : 'Institution verification removed.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update verification.');
    }
  };

  const updateRole = async (role: string) => {
    if (!id) return;
    try {
      await apiFetch(`/api/admin/roles/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setSuccess(`Role updated to ${role}.`);
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to change role.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6 max-w-4xl">
        <Link to="/admin/users" className="text-sm font-medium text-[#1877F2] hover:underline">
          ← Back to Users
        </Link>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        {loading || !detail ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <>
            <Card className="p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-[#111318]">
                    {String(detail.user.display_name || detail.user.full_name || detail.user.email)}
                  </h1>
                  <p className="text-sm text-[#697386]">
                    {String(detail.user.email)} · @{String(detail.user.username || 'unassigned')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusLabel tone="blue">{String(detail.user.role).toUpperCase()}</StatusLabel>
                  <StatusLabel
                    tone={detail.user.account_state === 'active' ? 'green' : 'orange'}
                  >
                    {String(detail.user.account_state)}
                  </StatusLabel>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#E5E7EB] text-sm">
                <div>
                  <div className="text-xs text-[#697386]">Institution</div>
                  <div className="font-medium text-[#111318]">
                    {detail.user.is_independent
                      ? 'Independent Developer'
                      : String(detail.user.institution_name || 'Not specified')}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#697386]">Onboarding Step</div>
                  <div className="font-medium text-[#111318] tabular-nums">
                    {String(detail.user.onboarding_step)} / 5
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#697386]">Created</div>
                  <div className="font-medium text-[#111318]">
                    {formatRelativeDate(String(detail.user.created_at))}
                  </div>
                </div>
              </div>

              {['admin', 'super_admin'].includes(currentStaff?.role || '') && (
                <div className="pt-4 border-t border-[#E5E7EB] space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#111318] mb-1">
                        Account Action Reason (recorded in audit log)
                      </label>
                      <input
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Optional audit note..."
                        className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#111318] mb-1">Assign Platform Role</label>
                      <select
                        value={String(detail.user.role)}
                        onChange={(e) => updateRole(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                      >
                        <option value="member">Member</option>
                        <option value="moderator">Moderator</option>
                        {currentStaff?.role === 'super_admin' && (
                          <>
                            <option value="admin">Administrator</option>
                            <option value="super_admin">Super Administrator</option>
                          </>
                        )}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => updateState('active')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
                    >
                      Activate / Reactivate
                    </button>
                    <button
                      type="button"
                      onClick={() => updateState('suspended')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#F27A21] rounded-lg"
                    >
                      Suspend Account
                    </button>
                    <button
                      type="button"
                      onClick={() => updateState('deactivated')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#DC2626] rounded-lg"
                    >
                      Deactivate Account
                    </button>
                    {!detail.user.is_independent && (
                      <button
                        type="button"
                        onClick={() => toggleVerify(!detail.user.institution_verified)}
                        className="px-3.5 py-2 text-xs font-semibold text-[#1877F2] border border-[#1877F2] rounded-lg"
                      >
                        {detail.user.institution_verified ? 'Revoke Verification' : 'Verify Institution'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#111318]">
                  Projects Owned ({detail.activity.projectsOwned.length})
                </h2>
                {detail.activity.projectsOwned.length === 0 ? (
                  <p className="text-xs text-[#697386]">No projects owned.</p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {detail.activity.projectsOwned.map((p) => (
                      <li key={p.id} className="flex items-center justify-between">
                        <span className="font-medium">{p.title}</span>
                        <StatusLabel tone="neutral">{p.recruitment_status}</StatusLabel>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#111318]">
                  Reports Against Account ({detail.activity.reportsAgainst.length})
                </h2>
                {detail.activity.reportsAgainst.length === 0 ? (
                  <p className="text-xs text-[#697386]">No reports recorded against this user.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {detail.activity.reportsAgainst.map((r) => (
                      <li key={r.id} className="p-2 bg-[#F5F7FA] rounded">
                        <div className="font-medium text-[#111318]">{r.reason}</div>
                        <div className="text-[#697386]">
                          {r.status} · {formatRelativeDate(r.created_at)}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}

// ==================== C. PROJECT MANAGEMENT ====================

interface AdminProjectRow {
  id: string;
  slug: string;
  title: string;
  category: string;
  difficulty: string;
  recruitment_status: string;
  is_featured: number;
  is_hidden: number;
  is_completed: number;
  owner_name: string;
  member_count: number;
  task_count: number;
  created_at: string;
}

export function AdminProjectsPage() {
  const [projects, setProjects] = useState<AdminProjectRow[]>([]);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AdminProjectRow | null>(null);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (category) qs.set('category', category);
      if (status) qs.set('status', status);
      const data = await apiFetch<{ projects: AdminProjectRow[] }>(`/api/admin/projects?${qs.toString()}`);
      setProjects(data.projects);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load projects.');
    } finally {
      setLoading(false);
    }
  }, [category, q, status]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadProjects(), 200);
    return () => window.clearTimeout(t);
  }, [loadProjects]);

  const patchProject = async (
    id: string,
    body: { isFeatured?: boolean; isHidden?: boolean; recruitmentStatus?: string },
  ) => {
    try {
      await apiFetch(`/api/admin/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      await loadProjects();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update project.');
    }
  };

  const deleteProject = async () => {
    if (!confirmDelete) return;
    try {
      await apiFetch(`/api/admin/projects/${confirmDelete.id}`, { method: 'DELETE' });
      setConfirmDelete(null);
      await loadProjects();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete project.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Project Management</h1>
          <p className="text-sm text-[#697386]">
            Feature top projects, moderate inappropriate listings, archive completed teams, or remove prohibited content.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        <Card className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by project title or owner..."
            className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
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
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
          >
            <option value="">All Recruitment Statuses</option>
            <option value="open">Open</option>
            <option value="paused">Paused</option>
            <option value="closed">Closed</option>
            <option value="archived">Archived</option>
          </select>
        </Card>

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
                <tr>
                  <th className="px-4 py-3">Project</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Members / Tasks</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {projects.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#111318]">{p.title}</div>
                      <div className="text-xs text-[#697386]">{p.category}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#111318]">{p.owner_name}</td>
                    <td className="px-4 py-3 text-xs tabular-nums text-[#697386]">
                      {p.member_count} members · {p.task_count} tasks
                    </td>
                    <td className="px-4 py-3 space-x-2">
                      <StatusLabel tone={p.is_hidden ? 'red' : p.recruitment_status === 'open' ? 'green' : 'neutral'}>
                        {p.is_hidden ? 'HIDDEN' : p.recruitment_status}
                      </StatusLabel>
                      {p.is_featured === 1 && <StatusLabel tone="orange">FEATURED</StatusLabel>}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => patchProject(p.id, { isFeatured: !p.is_featured })}
                        className="text-xs font-medium text-[#F27A21] hover:underline"
                      >
                        {p.is_featured ? 'Unfeature' : 'Feature'}
                      </button>
                      <button
                        type="button"
                        onClick={() => patchProject(p.id, { isHidden: !p.is_hidden })}
                        className="text-xs font-medium text-[#1877F2] hover:underline"
                      >
                        {p.is_hidden ? 'Restore' : 'Hide'}
                      </button>
                      <button
                        type="button"
                        onClick={() => patchProject(p.id, { recruitmentStatus: 'archived' })}
                        className="text-xs font-medium text-[#697386] hover:underline"
                      >
                        Archive
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(p)}
                        className="text-xs font-medium text-[#DC2626] hover:underline"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={`Remove project "${confirmDelete?.title}"?`}
        description="This permanently deletes the project and records the removal in the immutable audit log."
        confirmLabel="Remove Project"
        danger
        onConfirm={deleteProject}
        onCancel={() => setConfirmDelete(null)}
      />
    </AdminLayout>
  );
}

// ==================== D. DISCUSSIONS, MODERATION & REPORTS ====================

export function AdminDiscussionsPage() {
  const [discussions, setDiscussions] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDiscussions = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ discussions: Array<Record<string, unknown>> }>('/api/admin/discussions');
      setDiscussions(data.discussions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load discussions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiscussions();
  }, [loadDiscussions]);

  const act = async (id: string, action: 'hide' | 'restore' | 'delete') => {
    try {
      await apiFetch('/api/moderation/action', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'discussion',
          targetId: id,
          action,
          reason: `Administrator ${action} via discussion oversight`,
        }),
      });
      await loadDiscussions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Moderation failed.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Community Discussions Oversight</h1>
          <p className="text-sm text-[#697386]">Hide, restore, or remove discussions across all categories.</p>
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
                <tr>
                  <th className="px-4 py-3">Discussion</th>
                  <th className="px-4 py-3">Author</th>
                  <th className="px-4 py-3">Visibility</th>
                  <th className="px-4 py-3 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {discussions.map((d) => (
                  <tr key={String(d.id)}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#111318]">{String(d.title)}</div>
                      <div className="text-xs text-[#697386]">
                        {String(d.category_name)} · {String(d.comment_count)} replies
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">{String(d.author_name)}</td>
                    <td className="px-4 py-3">
                      <StatusLabel tone={d.is_deleted ? 'red' : d.is_hidden ? 'orange' : 'green'}>
                        {d.is_deleted ? 'Deleted' : d.is_hidden ? 'Hidden' : 'Visible'}
                      </StatusLabel>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {!d.is_hidden ? (
                        <button
                          type="button"
                          onClick={() => act(String(d.id), 'hide')}
                          className="text-xs font-medium text-[#F27A21] hover:underline"
                        >
                          Hide
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => act(String(d.id), 'restore')}
                          className="text-xs font-medium text-[#15803D] hover:underline"
                        >
                          Restore
                        </button>
                      )}
                      {!d.is_deleted && (
                        <button
                          type="button"
                          onClick={() => act(String(d.id), 'delete')}
                          className="text-xs font-medium text-[#DC2626] hover:underline"
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}

interface ReportRow {
  id: string;
  target_type: 'discussion' | 'comment' | 'user' | 'message' | 'project';
  target_id: string;
  reason: string;
  details: string;
  status: string;
  reporter_name: string;
  reviewer_name: string | null;
  resolution_note: string;
  created_at: string;
}

export function AdminModerationConsole({ mode }: { mode: 'moderation' | 'reports' }) {
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [inspected, setInspected] = useState<{ report: ReportRow; content: Record<string, unknown> | null } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ reports: ReportRow[]; moderationHistory: Array<Record<string, unknown>> }>(
        '/api/admin/reports',
      );
      setReports(data.reports);
      setHistory(data.moderationHistory);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const inspectReport = async (id: string) => {
    setError(null);
    try {
      const data = await apiFetch<{ report: ReportRow; content: Record<string, unknown> | null }>(
        `/api/admin/reports/${id}/inspect`,
      );
      setInspected(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to inspect reported item.');
    }
  };

  const applyAction = async (
    report: ReportRow,
    action: 'hide' | 'restore' | 'delete' | 'suspend_user' | 'dismiss_report' | 'resolve_report',
  ) => {
    const reason = actionReason.trim() || `Moderation action (${action}) on report ${report.id}`;
    try {
      await apiFetch('/api/moderation/action', {
        method: 'POST',
        body: JSON.stringify({
          reportId: report.id,
          targetType: report.target_type,
          targetId: report.target_id,
          action,
          reason,
        }),
      });
      setInspected(null);
      setActionReason('');
      setSuccess(`Recorded moderation action: ${action}.`);
      await loadReports();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to apply moderation action.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">
            {mode === 'moderation' ? 'Community Moderation Queue' : 'Safety & Content Reports'}
          </h1>
          <p className="text-sm text-[#697386]">
            Review reported discussions, comments, projects, users, and safety-flagged messages. Private message
            inspection is strictly restricted to active reports and recorded in audit logs.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-3">
              <h2 className="text-sm font-semibold text-[#111318]">Reports ({reports.length})</h2>
              {reports.length === 0 ? (
                <EmptyState title="No reports submitted" description="All community content is currently clear." />
              ) : (
                reports.map((r) => (
                  <Card key={r.id} className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <StatusLabel tone={r.status === 'pending' ? 'orange' : 'green'}>
                          {r.status.toUpperCase()}
                        </StatusLabel>
                        <span className="font-semibold text-[#111318] uppercase">{r.target_type}</span>
                      </div>
                      <span className="text-[#697386]">{formatRelativeDate(r.created_at)}</span>
                    </div>
                    <div className="text-sm font-semibold text-[#111318]">{r.reason}</div>
                    {r.details && <p className="text-xs text-[#697386]">{r.details}</p>}
                    <div className="flex items-center justify-between pt-2 border-t border-[#E5E7EB] text-xs">
                      <span className="text-[#697386]">Reported by {r.reporter_name}</span>
                      <button
                        type="button"
                        onClick={() => inspectReport(r.id)}
                        className="font-semibold text-[#1877F2] hover:underline"
                      >
                        Inspect &amp; Decide
                      </button>
                    </div>
                  </Card>
                ))
              )}
            </div>

            <div className="lg:col-span-5 space-y-5">
              {inspected && (
                <Card className="p-5 space-y-4 border-[#1877F2]">
                  <h3 className="text-sm font-semibold text-[#111318]">
                    Inspecting Reported {inspected.report.target_type}
                  </h3>
                  <div className="p-3 rounded-lg bg-[#F5F7FA] text-xs space-y-1">
                    {inspected.content ? (
                      Object.entries(inspected.content).map(([k, v]) => (
                        <div key={k}>
                          <span className="font-semibold text-[#111318]">{k}:</span>{' '}
                          <span className="text-[#697386] break-words">{String(v ?? '')}</span>
                        </div>
                      ))
                    ) : (
                      <span className="text-[#697386]">Target record unavailable or removed.</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={actionReason}
                    onChange={(e) => setActionReason(e.target.value)}
                    placeholder="Moderation decision note..."
                    className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                  />
                  <div className="flex flex-wrap gap-2">
                    {['discussion', 'comment', 'project'].includes(inspected.report.target_type) && (
                      <>
                        <button
                          type="button"
                          onClick={() => applyAction(inspected.report, 'hide')}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#F27A21] rounded-lg"
                        >
                          Hide Content
                        </button>
                        <button
                          type="button"
                          onClick={() => applyAction(inspected.report, 'restore')}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
                        >
                          Restore
                        </button>
                      </>
                    )}
                    {inspected.report.target_type === 'user' && (
                      <button
                        type="button"
                        onClick={() => applyAction(inspected.report, 'suspend_user')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#DC2626] rounded-lg"
                      >
                        Suspend User
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => applyAction(inspected.report, 'resolve_report')}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1877F2] rounded-lg"
                    >
                      Mark Resolved
                    </button>
                    <button
                      type="button"
                      onClick={() => applyAction(inspected.report, 'dismiss_report')}
                      className="px-3 py-1.5 text-xs font-medium bg-[#F5F7FA] rounded-lg"
                    >
                      Dismiss
                    </button>
                  </div>
                </Card>
              )}

              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold text-[#111318]">Recent Moderation History</h2>
                {history.length === 0 ? (
                  <p className="text-xs text-[#697386]">No moderation actions recorded yet.</p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto">
                    {history.map((h) => (
                      <div key={String(h.id)} className="text-xs p-2.5 bg-[#F5F7FA] rounded-lg space-y-0.5">
                        <div className="flex items-center justify-between font-semibold text-[#111318]">
                          <span>
                            {String(h.action).toUpperCase()} ({String(h.target_type)})
                          </span>
                          <span className="text-[#697386] font-normal">
                            {formatRelativeDate(String(h.created_at))}
                          </span>
                        </div>
                        <div className="text-[#697386]">{String(h.reason)}</div>
                        <div className="text-[11px] text-[#697386]">By {String(h.moderator_name)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

// ==================== E. SKILLS DIRECTORY MANAGEMENT ====================

export function AdminSkillsPage() {
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [skills, setSkills] = useState<
    Array<{ id: string; name: string; category_id: string; category_name: string; is_active: number; member_count: number }>
  >([]);
  const [suggestions, setSuggestions] = useState<
    Array<{ id: string; name: string; category_id: string | null; category_name: string | null; suggester_name: string; status: string }>
  >([]);

  const [newCatName, setNewCatName] = useState('');
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillCatId, setNewSkillCatId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadSkills = useCallback(async () => {
    try {
      const data = await apiFetch<{
        categories: typeof categories;
        skills: typeof skills;
        suggestions: typeof suggestions;
      }>('/api/admin/skills');
      setCategories(data.categories);
      setSkills(data.skills);
      setSuggestions(data.suggestions);
      if (!newSkillCatId && data.categories[0]) setNewSkillCatId(data.categories[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load skills directory.');
    }
  }, [newSkillCatId]);

  useEffect(() => {
    void loadSkills();
  }, [loadSkills]);

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/skill-categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName }),
      });
      setNewCatName('');
      setSuccess('Skill category created.');
      await loadSkills();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create category.');
    }
  };

  const addSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/skills', {
        method: 'POST',
        body: JSON.stringify({ name: newSkillName, categoryId: newSkillCatId }),
      });
      setNewSkillName('');
      setSuccess('Skill added to directory.');
      await loadSkills();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create skill.');
    }
  };

  const toggleSkill = async (id: string, isActive: boolean) => {
    try {
      await apiFetch(`/api/admin/skills/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      });
      await loadSkills();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update skill.');
    }
  };

  const reassignSkill = async (id: string, categoryId: string) => {
    try {
      await apiFetch(`/api/admin/skills/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ categoryId }),
      });
      await loadSkills();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reassign skill.');
    }
  };

  const decideSuggestion = async (id: string, decision: 'approved' | 'rejected') => {
    try {
      await apiFetch(`/api/admin/suggested-skills/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setSuccess(`Skill suggestion ${decision}.`);
      await loadSkills();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to process suggestion.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Skills Directory Management</h1>
          <p className="text-sm text-[#697386]">
            Manage categories, add skills, reassign groupings, deactivate obsolete tags, and review member suggestions.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111318]">Create Skill Category</h2>
            <form onSubmit={addCategory} className="flex gap-2">
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Category name..."
                className="flex-1 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
              >
                Add
              </button>
            </form>
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111318]">Add Skill</h2>
            <form onSubmit={addSkill} className="flex flex-wrap gap-2">
              <input
                type="text"
                required
                value={newSkillName}
                onChange={(e) => setNewSkillName(e.target.value)}
                placeholder="Skill name..."
                className="flex-1 min-w-[140px] px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
              <select
                value={newSkillCatId}
                onChange={(e) => setNewSkillCatId(e.target.value)}
                className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
              >
                Create
              </button>
            </form>
          </Card>
        </div>

        {suggestions.length > 0 && (
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111318]">User-Suggested Skills</h2>
            <div className="divide-y divide-[#E5E7EB]">
              {suggestions.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <span className="font-medium text-[#111318]">{s.name}</span>
                    <span className="text-xs text-[#697386] ml-2">
                      suggested by {s.suggester_name} {s.category_name ? `(${s.category_name})` : ''}
                    </span>
                  </div>
                  {s.status === 'pending' ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => decideSuggestion(s.id, 'approved')}
                        className="text-xs font-semibold text-[#15803D] hover:underline"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => decideSuggestion(s.id, 'rejected')}
                        className="text-xs font-semibold text-[#DC2626] hover:underline"
                      >
                        Reject
                      </button>
                    </div>
                  ) : (
                    <StatusLabel tone={s.status === 'approved' ? 'green' : 'red'}>{s.status}</StatusLabel>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}

        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
              <tr>
                <th className="px-4 py-3">Skill</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Members</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {skills.map((sk) => (
                <tr key={sk.id}>
                  <td className="px-4 py-2.5 font-medium text-[#111318]">{sk.name}</td>
                  <td className="px-4 py-2.5">
                    <select
                      value={sk.category_id}
                      onChange={(e) => reassignSkill(sk.id, e.target.value)}
                      className="px-2 py-1 text-xs border border-[#E5E7EB] rounded bg-white"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2.5 text-xs tabular-nums text-[#697386]">{sk.member_count}</td>
                  <td className="px-4 py-2.5">
                    <StatusLabel tone={sk.is_active ? 'green' : 'neutral'}>
                      {sk.is_active ? 'Active' : 'Inactive'}
                    </StatusLabel>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSkill(sk.id, !sk.is_active)}
                      className="text-xs font-medium text-[#1877F2] hover:underline"
                    >
                      {sk.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </AdminLayout>
  );
}

// ==================== F. INSTITUTIONS & PROGRAMMES ====================

export function AdminInstitutionsPage() {
  const [institutions, setInstitutions] = useState<Array<Record<string, unknown>>>([]);
  const [verifications, setVerifications] = useState<Array<Record<string, unknown>>>([]);
  const [name, setName] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [country, setCountry] = useState('');
  const [verificationDomain, setVerificationDomain] = useState('');
  const [verificationMethod, setVerificationMethod] = useState<'email_domain' | 'admin_assisted'>('admin_assisted');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const data = await apiFetch<{
        institutions: Array<Record<string, unknown>>;
        verificationRequests: Array<Record<string, unknown>>;
      }>('/api/admin/institutions');
      setInstitutions(data.institutions);
      setVerifications(data.verificationRequests);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load institutions.');
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const createInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/institutions', {
        method: 'POST',
        body: JSON.stringify({ name, shortCode, country, verificationDomain, verificationMethod }),
      });
      setName('');
      setShortCode('');
      setCountry('');
      setVerificationDomain('');
      setSuccess('Institution created.');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add institution.');
    }
  };

  const decideVerification = async (id: string, decision: 'verified' | 'rejected') => {
    try {
      await apiFetch(`/api/admin/institution-verifications/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setSuccess(`Verification ${decision}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to process verification.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Institution Management</h1>
          <p className="text-sm text-[#697386]">
            Optionally manage partner institutions and verify institutional affiliations. Independent developers require no institution.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-[#111318] mb-3">Add Partner Institution</h2>
          <form onSubmit={createInstitution} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Institution Name"
              className="sm:col-span-2 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
            <input
              type="text"
              required
              value={shortCode}
              onChange={(e) => setShortCode(e.target.value)}
              placeholder="Short code (e.g. UNI)"
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
            <input
              type="text"
              required
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Country"
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
            <select
              value={verificationMethod}
              onChange={(e) => setVerificationMethod(e.target.value as 'email_domain' | 'admin_assisted')}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value="admin_assisted">Admin Assisted</option>
              <option value="email_domain">Email Domain</option>
            </select>
            <input
              type="text"
              value={verificationDomain}
              onChange={(e) => setVerificationDomain(e.target.value)}
              placeholder="Optional domain (e.g. institution.edu)"
              className="sm:col-span-4 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
            >
              Add Institution
            </button>
          </form>
        </Card>

        {verifications.length > 0 && (
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#111318]">Verification Requests</h2>
            <div className="divide-y divide-[#E5E7EB]">
              {verifications.map((v) => (
                <div key={String(v.id)} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div>
                    <div className="font-medium text-[#111318]">
                      {String(v.display_name)} · {String(v.institution_name)}
                    </div>
                    <div className="text-xs text-[#697386]">
                      Submitted email: {String(v.submitted_email || v.email)}
                    </div>
                  </div>
                  {v.status === 'pending' ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => decideVerification(String(v.id), 'verified')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
                      >
                        Verify
                      </button>
                      <button
                        type="button"
                        onClick={() => decideVerification(String(v.id), 'rejected')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#DC2626] rounded-lg"
                      >
                        Reject
                      </button>
                    </div>
                  ) : (
                    <StatusLabel tone={v.status === 'verified' ? 'green' : 'red'}>
                      {String(v.status).toUpperCase()}
                    </StatusLabel>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}

        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
              <tr>
                <th className="px-4 py-3">Institution</th>
                <th className="px-4 py-3">Country</th>
                <th className="px-4 py-3">Verification Method</th>
                <th className="px-4 py-3">Members</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {institutions.map((i) => (
                <tr key={String(i.id)}>
                  <td className="px-4 py-3 font-medium text-[#111318]">
                    {String(i.name)} ({String(i.short_code)})
                  </td>
                  <td className="px-4 py-3 text-xs text-[#697386]">{String(i.country)}</td>
                  <td className="px-4 py-3 text-xs text-[#697386]">
                    {String(i.verification_method)}
                    {i.verification_domain ? ` · @${String(i.verification_domain)}` : ''}
                  </td>
                  <td className="px-4 py-3 text-xs tabular-nums">{String(i.member_count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </AdminLayout>
  );
}

export function AdminProgrammesPage() {
  const [institutions, setInstitutions] = useState<Array<{ id: string; name: string }>>([]);
  const [programmes, setProgrammes] = useState<Array<Record<string, unknown>>>([]);
  const [institutionId, setInstitutionId] = useState('');
  const [name, setName] = useState('');
  const [degreeType, setDegreeType] = useState('B.Sc.');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const data = await apiFetch<{
        institutions: Array<{ id: string; name: string }>;
        programmes: Array<Record<string, unknown>>;
      }>('/api/admin/institutions');
      setInstitutions(data.institutions);
      setProgrammes(data.programmes);
      if (!institutionId && data.institutions[0]) setInstitutionId(data.institutions[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load programmes.');
    }
  }, [institutionId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/programmes', {
        method: 'POST',
        body: JSON.stringify({ institutionId, name, degreeType }),
      });
      setName('');
      setSuccess('Academic programme added.');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add programme.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Academic Programmes</h1>
          <p className="text-sm text-[#697386]">Manage fields of study associated with registered institutions.</p>
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        <Card className="p-5">
          <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={institutionId}
              onChange={(e) => setInstitutionId(e.target.value)}
              className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
            >
              {institutions.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Programme Name (e.g. Software Engineering)"
              className="sm:col-span-2 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={degreeType}
                onChange={(e) => setDegreeType(e.target.value)}
                placeholder="B.Sc."
                className="w-24 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
              <button
                type="submit"
                className="flex-1 px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
              >
                Add
              </button>
            </div>
          </form>
        </Card>

        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
              <tr>
                <th className="px-4 py-3">Programme</th>
                <th className="px-4 py-3">Degree</th>
                <th className="px-4 py-3">Institution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {programmes.map((p) => (
                <tr key={String(p.id)}>
                  <td className="px-4 py-3 font-medium text-[#111318]">{String(p.name)}</td>
                  <td className="px-4 py-3 text-xs text-[#697386]">{String(p.degree_type)}</td>
                  <td className="px-4 py-3 text-xs text-[#697386]">{String(p.institution_name)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </AdminLayout>
  );
}

// ==================== G. SHOWCASE MANAGEMENT ====================

export function AdminShowcasePage() {
  const [entries, setEntries] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadEntries = useCallback(async () => {
    try {
      const data = await apiFetch<{ entries: Array<Record<string, unknown>> }>('/api/admin/showcase');
      setEntries(data.entries);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load showcase queue.');
    }
  }, []);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const updateEntry = async (id: string, body: { status?: string; isFeatured?: boolean; reviewNote?: string }) => {
    try {
      await apiFetch(`/api/admin/showcase/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setSuccess('Showcase entry updated.');
      await loadEntries();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update showcase entry.');
    }
  };

  const removeEntry = async (id: string) => {
    try {
      await apiFetch(`/api/admin/showcase/${id}`, { method: 'DELETE' });
      await loadEntries();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove entry.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Showcase Management</h1>
          <p className="text-sm text-[#697386]">Approve public showcase submissions and highlight featured builds.</p>
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        <div className="space-y-3">
          {entries.length === 0 ? (
            <EmptyState title="No showcase submissions" description="Member submissions awaiting approval appear here." />
          ) : (
            entries.map((e) => (
              <Card key={String(e.id)} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs">
                    <StatusLabel
                      tone={e.status === 'approved' ? 'green' : e.status === 'rejected' ? 'red' : 'orange'}
                    >
                      {String(e.status).toUpperCase()}
                    </StatusLabel>
                    {Boolean(e.is_featured) && <StatusLabel tone="blue">FEATURED</StatusLabel>}
                    <span className="text-[#697386]">{String(e.category)}</span>
                  </div>
                  <h3 className="font-semibold text-base text-[#111318]">{String(e.title)}</h3>
                  <p className="text-sm text-[#697386] line-clamp-2">{String(e.description)}</p>
                  <div className="text-xs text-[#697386]">Submitted by {String(e.submitter_name)}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {e.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => updateEntry(String(e.id), { status: 'approved' })}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] rounded-lg"
                    >
                      Approve
                    </button>
                  )}
                  {e.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => updateEntry(String(e.id), { status: 'rejected', reviewNote: 'Does not meet publication requirements.' })}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#F27A21] rounded-lg"
                    >
                      Reject
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => updateEntry(String(e.id), { isFeatured: !e.is_featured })}
                    className="px-3 py-1.5 text-xs font-medium border border-[#E5E7EB] rounded-lg inline-flex items-center gap-1"
                  >
                    <Star className="w-3.5 h-3.5 text-[#F27A21]" />
                    <span>{e.is_featured ? 'Unfeature' : 'Feature'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeEntry(String(e.id))}
                    className="p-1.5 text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg"
                    title="Delete entry"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </Card>
            ))
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

// ==================== H. ANALYTICS & CSV EXPORTS ====================

export function AdminAnalyticsPage() {
  const [data, setData] = useState<{
    skillsDistribution: Array<{ category: string; count: number }>;
    projectCategories: Array<{ category: string; total: number; completed: number }>;
    moderationStats: Array<{ status: string; count: number }>;
    institutionDist: Array<{ institution: string; count: number }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<NonNullable<typeof data>>('/api/admin/analytics')
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load analytics.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">Platform Analytics &amp; Reports</h1>
            <p className="text-sm text-[#697386]">
              Download real CSV exports and inspect skills, project completion, and institutional growth.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['users', 'projects', 'moderation'] as const).map((type) => (
              <a
                key={type}
                href={`/api/admin/analytics/export?type=${type}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#111318] bg-white border border-[#E5E7EB] hover:bg-[#F5F7FA] rounded-lg capitalize"
              >
                <Download className="w-3.5 h-3.5 text-[#1877F2]" />
                <span>{type} CSV</span>
              </a>
            ))}
          </div>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        {loading || !data ? (
          <LoadingSkeleton rows={3} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <HorizontalBarChart
              title="Skills Distribution by Category"
              items={data.skillsDistribution.map((s) => ({ label: s.category, count: s.count }))}
              color="#1877F2"
            />
            <HorizontalBarChart
              title="Project Participation by Category"
              items={data.projectCategories.map((p) => ({
                label: `${p.category} (${p.completed} completed)`,
                count: p.total,
              }))}
              color="#F27A21"
            />
            <HorizontalBarChart
              title="Institution Distribution"
              items={data.institutionDist.map((i) => ({ label: i.institution, count: i.count }))}
              color="#15803D"
            />
            <HorizontalBarChart
              title="Moderation Statistics"
              items={data.moderationStats.map((m) => ({ label: m.status.toUpperCase(), count: m.count }))}
              color="#111318"
            />
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

// ==================== I & J. ROLES, AUDIT LOGS & PLATFORM SETTINGS ====================

export function AdminRolesPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    try {
      const data = await apiFetch<{ users: AdminUserRow[] }>('/api/admin/users');
      setUsers(data.users);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load roles.');
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const changeRole = async (userId: string, role: string) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/roles/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setSuccess('Platform role updated and logged.');
      await loadUsers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update role.');
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Role &amp; Permission Management</h1>
          <p className="text-sm text-[#697386]">
            Server-enforced RBAC. Only Super Administrators can grant or revoke Administrator and Super Administrator roles.
          </p>
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] text-xs font-semibold text-[#697386]">
              <tr>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Current Role</th>
                <th className="px-4 py-3">Assign Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#111318]">{u.display_name || u.email}</div>
                    <div className="text-xs text-[#697386]">{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel tone={u.role === 'super_admin' ? 'orange' : u.role === 'member' ? 'neutral' : 'blue'}>
                      {u.role.replace('_', ' ').toUpperCase()}
                    </StatusLabel>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      disabled={
                        (u.role === 'super_admin' || u.role === 'admin') && currentUser?.role !== 'super_admin'
                      }
                      onChange={(e) => changeRole(u.id, e.target.value)}
                      className="px-3 py-1.5 text-xs border border-[#E5E7EB] rounded-lg bg-white disabled:opacity-50"
                    >
                      <option value="member">Member</option>
                      <option value="moderator">Moderator</option>
                      {currentUser?.role === 'super_admin' && (
                        <>
                          <option value="admin">Administrator</option>
                          <option value="super_admin">Super Administrator</option>
                        </>
                      )}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </AdminLayout>
  );
}

export function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<{ logs: Array<Record<string, unknown>> }>('/api/admin/audit-logs')
      .then((d) => setLogs(d.logs))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load audit logs.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Immutable Audit Logs</h1>
          <p className="text-sm text-[#697386]">
            Tracks role changes, account suspensions, project removals, moderation actions, settings updates, and private message safety inspections.
          </p>
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F7FA] border-b border-[#E5E7EB] font-semibold text-[#697386]">
                <tr>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Metadata</th>
                  <th className="px-4 py-3">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {logs.map((l) => (
                  <tr key={String(l.id)}>
                    <td className="px-4 py-3 font-mono font-semibold text-[#111318]">{String(l.action)}</td>
                    <td className="px-4 py-3 text-[#697386]">{String(l.actor_name || l.actor_email || l.actor_id)}</td>
                    <td className="px-4 py-3 text-[#697386]">
                      {String(l.target_type)}:{String(l.target_id).slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#697386] max-w-xs truncate">{String(l.metadata)}</td>
                    <td className="px-4 py-3 text-[#697386] whitespace-nowrap">
                      {formatRelativeDate(String(l.created_at))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}

export function AdminSettingsPage() {
  const { user, refreshConfig } = useAuth();
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [flags, setFlags] = useState<Array<{ key: string; description: string; enabled: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<{
      settings: Array<{ key: string; value: string }>;
      flags: Array<{ key: string; description: string; enabled: number }>;
    }>('/api/admin/settings')
      .then((d) => {
        const map: Record<string, string> = {};
        for (const s of d.settings) map[s.key] = s.value;
        setSettings(map);
        setFlags(d.flags);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load platform settings.'))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const flagMap: Record<string, boolean> = {};
    for (const f of flags) flagMap[f.key] = Boolean(f.enabled);

    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings, flags: flagMap }),
      });
      await refreshConfig();
      setSuccess('Platform configuration saved and audited.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Only Super Administrators can update global settings.');
    }
  };

  return (
    <AdminLayout>
      <div className="max-w-4xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#111318]">Platform Settings &amp; Feature Flags</h1>
          <p className="text-sm text-[#697386]">
            Manage global branding, announcement banners, maintenance mode, registration controls, and feature flags.
          </p>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <form onSubmit={handleSave} className="space-y-6">
            <Card className="p-6 space-y-4">
              <h2 className="text-base font-semibold text-[#111318]">Identity &amp; Governance</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">Platform Name</label>
                  <input
                    type="text"
                    value={settings.platform_name || ''}
                    onChange={(e) => setSettings((s) => ({ ...s, platform_name: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">Platform Tagline</label>
                  <input
                    type="text"
                    value={settings.platform_tagline || ''}
                    onChange={(e) => setSettings((s) => ({ ...s, platform_tagline: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">Primary Brand Colour</label>
                  <input
                    type="text"
                    value={settings.primary_color || '#1877F2'}
                    onChange={(e) => setSettings((s) => ({ ...s, primary_color: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E5E7EB] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1">Accent Colour</label>
                  <input
                    type="text"
                    value={settings.accent_color || '#F27A21'}
                    onChange={(e) => setSettings((s) => ({ ...s, accent_color: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E5E7EB] rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#111318] mb-1">
                    Global Announcement Banner (leave blank to hide)
                  </label>
                  <input
                    type="text"
                    value={settings.announcement_banner || ''}
                    onChange={(e) => setSettings((s) => ({ ...s, announcement_banner: e.target.value }))}
                    placeholder="Optional notice displayed across public and member headers..."
                    className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                {[
                  { key: 'registration_open', label: 'New Registrations Open' },
                  { key: 'allow_independent_developers', label: 'Allow Independent Builders' },
                  { key: 'maintenance_mode', label: 'Maintenance Mode' },
                ].map((toggle) => (
                  <label
                    key={toggle.key}
                    className="flex items-center gap-2.5 p-3 border border-[#E5E7EB] rounded-lg cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={settings[toggle.key] === 'true'}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, [toggle.key]: e.target.checked ? 'true' : 'false' }))
                      }
                    />
                    <span className="text-xs font-medium text-[#111318]">{toggle.label}</span>
                  </label>
                ))}
              </div>
            </Card>

            <Card className="p-6 space-y-3">
              <h2 className="text-base font-semibold text-[#111318]">Feature Flags</h2>
              <div className="divide-y divide-[#E5E7EB]">
                {flags.map((f) => (
                  <label key={f.key} className="py-3 flex items-center justify-between gap-4 cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-[#111318] font-mono">{f.key}</div>
                      <div className="text-xs text-[#697386]">{f.description}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(f.enabled)}
                      onChange={(e) =>
                        setFlags((prev) =>
                          prev.map((item) =>
                            item.key === f.key ? { ...item, enabled: e.target.checked ? 1 : 0 } : item,
                          ),
                        )
                      }
                    />
                  </label>
                ))}
              </div>
            </Card>

            <div className="flex items-center justify-between">
              <span className="text-xs text-[#697386]">
                {user?.role === 'super_admin'
                  ? 'Changes are applied immediately and logged.'
                  : 'Super Administrator role required to modify global settings.'}
              </span>
              <button
                type="submit"
                disabled={user?.role !== 'super_admin'}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] disabled:opacity-50 rounded-lg"
              >
                Save Settings
              </button>
            </div>
          </form>
        )}
      </div>
    </AdminLayout>
  );
}
