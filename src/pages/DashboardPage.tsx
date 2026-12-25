import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, GitBranch } from 'lucide-react';
import { AppLayout } from '../components/Layouts';
import { useAuth } from '../client/AuthContext';
import { apiFetch } from '../client/api';
import { Avatar, EmptyState, ErrorBanner, LoadingSkeleton, formatRelativeDate } from '../components/ui';

interface DashboardData {
  profileCompletion: number;
  myProjects: Array<{
    id: string;
    slug: string;
    title: string;
    category: string;
    my_role: string;
    member_count: number;
    open_tasks: number;
  }>;
  outgoingApplications: Array<{
    id: string;
    status: string;
    preferred_role: string;
    project_title: string;
    project_slug: string;
  }>;
  incomingApplications: Array<{
    id: string;
    preferred_role: string;
    project_title: string;
    project_slug: string;
    applicant_name: string;
  }>;
  assignedTasks: Array<{
    id: string;
    title: string;
    priority: string;
    status: string;
    due_date: string;
    project_title: string;
    project_slug: string;
  }>;
  upcomingMilestones: Array<{
    id: string;
    title: string;
    due_date: string;
    project_title: string;
    project_slug: string;
    total_tasks: number;
    completed_tasks: number;
  }>;
  recommendedProjects: Array<{
    id: string;
    slug: string;
    title: string;
    summary: string;
    category: string;
    difficulty: string;
    expected_team_size: number;
    member_count: number;
  }>;
  suggestedDevelopers: Array<{
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    specialisation: string;
    experience_level: string;
    institution_code: string | null;
    is_independent: number;
  }>;
  recentConversations: Array<{
    id: string;
    type: string;
    name: string;
    last_message: string | null;
    last_message_at: string | null;
  }>;
  recentDiscussions: Array<{
    id: string;
    title: string;
    category_name: string;
    author_name: string;
    comment_count: number;
    created_at: string;
  }>;
  recentNotifications: Array<{
    id: string;
    title: string;
    body: string;
    link_url: string;
    is_read: number;
    created_at: string;
  }>;
}

export function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [ghStatus, setGhStatus] = useState<{
    configured: boolean;
    connected: boolean;
    account: { githubUsername: string } | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<DashboardData>('/api/dashboard')
      .then(setData)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
    apiFetch<{ configured: boolean; connected: boolean; account: { githubUsername: string } | null }>(
      '/api/github/status',
    )
      .then(setGhStatus)
      .catch(() => {});
  }, []);

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Welcome & Profile Completion */}
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-semibold text-[#F27A21] uppercase tracking-wider">Member Workspace</p>
            <h1 className="mt-1 text-2xl font-bold text-[#111318]">
              Welcome back, {user?.profile?.displayName || 'Developer'}
            </h1>
            <p className="mt-1 text-sm text-[#697386]">
              {user?.profile?.specialisation || 'Engineering Member'}
              {user?.profile?.institutionName
                ? ` · ${user.profile.institutionName}`
                : user?.profile?.isIndependent
                  ? ' · Independent Developer'
                  : ''}
            </p>
          </div>

          {data && (
            <div className="w-full md:w-72 bg-[#F5F7FA] border border-[#E5E7EB] rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-[#111318]">Profile Completion</span>
                <span className="text-[#1877F2] tabular-nums">{data.profileCompletion}%</span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-[#E5E7EB] overflow-hidden">
                <div
                  className="h-full bg-[#1877F2] rounded-full transition-all"
                  style={{ width: `${data.profileCompletion}%` }}
                />
              </div>
              {data.profileCompletion < 100 && (
                <Link to="/app/profile" className="mt-2 inline-block text-xs font-medium text-[#1877F2] hover:underline">
                  Complete profile details →
                </Link>
              )}
            </div>
          )}
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        {loading || !data ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Main Column */}
            <div className="lg:col-span-8 space-y-6">
              {/* My Active Projects */}
              <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h2 className="text-base font-bold text-[#111318]">My Active Projects</h2>
                  <div className="flex items-center gap-3 text-xs font-semibold">
                    <Link to="/app/teams" className="text-[#697386] hover:text-[#111318]">
                      My Teams
                    </Link>
                    <Link to="/app/projects/create" className="text-[#1877F2] hover:underline">
                      + Create Project
                    </Link>
                  </div>
                </div>
                {data.myProjects.length === 0 ? (
                  <EmptyState
                    title="No active project teams yet"
                    description="Launch a new project idea or apply to join an open collaboration team."
                    action={
                      <div className="flex gap-3">
                        <Link
                          to="/app/projects/create"
                          className="px-4 py-2 text-xs font-semibold text-white bg-[#1877F2] rounded-lg"
                        >
                          Create Project
                        </Link>
                        <Link
                          to="/app/projects"
                          className="px-4 py-2 text-xs font-semibold text-[#111318] bg-[#F5F7FA] border border-[#E5E7EB] rounded-lg"
                        >
                          Browse Projects
                        </Link>
                      </div>
                    }
                  />
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {data.myProjects.map((p) => (
                      <div key={p.id} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <Link
                            to={`/app/projects/${p.slug}/workspace`}
                            className="text-sm font-semibold text-[#111318] hover:text-[#1877F2] truncate block"
                          >
                            {p.title}
                          </Link>
                          <p className="text-xs text-[#697386] mt-0.5">
                            {p.my_role} · {p.category} · <span className="tabular-nums">{p.member_count}</span> members ·{' '}
                            <span className="tabular-nums">{p.open_tasks}</span> open tasks
                          </p>
                        </div>
                        <Link
                          to={`/app/projects/${p.slug}/workspace`}
                          className="px-3 py-1.5 text-xs font-semibold text-[#1877F2] bg-[#1877F2]/8 hover:bg-[#1877F2]/15 rounded-lg whitespace-nowrap"
                        >
                          Open Workspace
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Assigned Tasks & Upcoming Milestones */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
                  <h2 className="text-base font-bold text-[#111318] mb-4">Assigned Tasks</h2>
                  {data.assignedTasks.length === 0 ? (
                    <p className="text-sm text-[#697386]">No open tasks assigned to you right now.</p>
                  ) : (
                    <div className="space-y-3">
                      {data.assignedTasks.map((t) => (
                        <Link
                          key={t.id}
                          to={`/app/projects/${t.project_slug}/workspace`}
                          className="block p-3 rounded-lg bg-[#F5F7FA] border border-[#E5E7EB] hover:border-[#1877F2]/50"
                        >
                          <div className="text-sm font-semibold text-[#111318] truncate">{t.title}</div>
                          <div className="mt-1 text-xs text-[#697386]">
                            {t.project_title} · {t.priority} · {t.status}
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>

                <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
                  <h2 className="text-base font-bold text-[#111318] mb-4">Upcoming Milestones</h2>
                  {data.upcomingMilestones.length === 0 ? (
                    <p className="text-sm text-[#697386]">No upcoming project milestones scheduled.</p>
                  ) : (
                    <div className="space-y-3">
                      {data.upcomingMilestones.map((m) => {
                        const pct = m.total_tasks > 0 ? Math.round((m.completed_tasks / m.total_tasks) * 100) : 0;
                        return (
                          <Link
                            key={m.id}
                            to={`/app/projects/${m.project_slug}/workspace`}
                            className="block p-3 rounded-lg bg-[#F5F7FA] border border-[#E5E7EB] hover:border-[#1877F2]/50"
                          >
                            <div className="flex items-center justify-between text-sm font-semibold text-[#111318]">
                              <span className="truncate">{m.title}</span>
                              <span className="text-xs text-[#1877F2] tabular-nums">{pct}%</span>
                            </div>
                            <div className="mt-1 text-xs text-[#697386]">
                              {m.project_title} {m.due_date ? `· Due ${m.due_date}` : ''}
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>

              {/* Recommended Projects */}
              <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h2 className="text-base font-bold text-[#111318]">Recommended Projects</h2>
                  <Link to="/app/projects" className="text-xs font-semibold text-[#1877F2] hover:underline">
                    Explore all →
                  </Link>
                </div>
                {data.recommendedProjects.length === 0 ? (
                  <p className="text-sm text-[#697386]">No open projects available to join yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {data.recommendedProjects.map((p) => (
                      <Link
                        key={p.id}
                        to={`/app/projects/${p.slug}`}
                        className="p-4 rounded-xl border border-[#E5E7EB] hover:border-[#1877F2]/50 transition-colors"
                      >
                        <div className="text-xs text-[#697386]">
                          {p.category} · {p.difficulty}
                        </div>
                        <div className="mt-1 text-sm font-bold text-[#111318]">{p.title}</div>
                        <p className="mt-1.5 text-xs text-[#697386] line-clamp-2">{p.summary}</p>
                        <div className="mt-3 text-xs font-medium text-[#1877F2] tabular-nums">
                          {p.member_count}/{p.expected_team_size} members
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              {/* Recent Discussions */}
              <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h2 className="text-base font-bold text-[#111318]">Recent Community Discussions</h2>
                  <Link to="/app/discussions" className="text-xs font-semibold text-[#1877F2] hover:underline">
                    View discussions →
                  </Link>
                </div>
                {data.recentDiscussions.length === 0 ? (
                  <p className="text-sm text-[#697386]">No discussions published yet. Start a technical thread.</p>
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {data.recentDiscussions.map((d) => (
                      <Link
                        key={d.id}
                        to={`/app/discussions/${d.id}`}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4 hover:text-[#1877F2]"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#111318] truncate">{d.title}</div>
                          <div className="text-xs text-[#697386] mt-0.5">
                            {d.category_name} · {d.author_name} · {formatRelativeDate(d.created_at)}
                          </div>
                        </div>
                        <span className="text-xs text-[#697386] tabular-nums whitespace-nowrap">
                          {d.comment_count} replies
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Right Sidebar Column */}
            <div className="lg:col-span-4 space-y-6">
              {/* Quick Access to GitHub */}
              <section className="bg-white border border-[#E4E7EC] rounded-xl p-5 space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#0F141C] text-white flex items-center justify-center shrink-0">
                    <GitBranch className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-[#0F141C]">GitHub Access</h2>
                    <p className="text-xs text-[#5B6472] truncate">
                      {ghStatus?.connected && ghStatus.account
                        ? `Connected as @${ghStatus.account.githubUsername}`
                        : ghStatus?.configured
                          ? 'Not connected yet'
                          : 'OAuth setup pending'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E4E7EC] text-xs font-semibold">
                  <Link to="/app/settings" className="text-[#1652C8] hover:underline">
                    {ghStatus?.connected ? 'Manage connection' : 'Connect GitHub'}
                  </Link>
                  <Link to="/app/projects" className="text-[#5B6472] hover:text-[#0F141C]">
                    Open projects →
                  </Link>
                </div>
              </section>

              {/* Pending Applications */}
              {(data.incomingApplications.length > 0 || data.outgoingApplications.length > 0) && (
                <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
                  <h2 className="text-base font-bold text-[#111318] mb-3">Pending Applications</h2>
                  <div className="space-y-3">
                    {data.incomingApplications.map((a) => (
                      <Link
                        key={a.id}
                        to={`/app/projects/${a.project_slug}/workspace`}
                        className="block p-3 rounded-lg bg-[#F27A21]/8 border border-[#F27A21]/20"
                      >
                        <div className="text-xs font-semibold text-[#F27A21]">Needs Review</div>
                        <div className="text-sm font-semibold text-[#111318] mt-0.5">
                          {a.applicant_name} → {a.project_title}
                        </div>
                        <div className="text-xs text-[#697386]">Role: {a.preferred_role}</div>
                      </Link>
                    ))}
                    {data.outgoingApplications.map((a) => (
                      <Link
                        key={a.id}
                        to={`/app/projects/${a.project_slug}`}
                        className="block p-3 rounded-lg bg-[#F5F7FA] border border-[#E5E7EB]"
                      >
                        <div className="text-xs font-semibold text-[#1877F2]">Applied ({a.preferred_role})</div>
                        <div className="text-sm font-semibold text-[#111318] mt-0.5">{a.project_title}</div>
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {/* Suggested Developers */}
              <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h2 className="text-base font-bold text-[#111318]">Suggested Developers</h2>
                  <Link to="/app/developers" className="text-xs font-semibold text-[#1877F2] hover:underline">
                    Directory
                  </Link>
                </div>
                {data.suggestedDevelopers.length === 0 ? (
                  <p className="text-sm text-[#697386]">No other active developers registered yet.</p>
                ) : (
                  <div className="space-y-3">
                    {data.suggestedDevelopers.map((dev) => (
                      <Link
                        key={dev.user_id}
                        to={`/app/developers/${dev.username}`}
                        className="flex items-center gap-3 p-2 rounded-lg hover:bg-[#F5F7FA] transition-colors"
                      >
                        <Avatar src={dev.avatar_url} name={dev.display_name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-[#111318] truncate">{dev.display_name}</div>
                          <div className="text-xs text-[#697386] truncate">
                            {dev.specialisation || dev.experience_level}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-[#697386] shrink-0" />
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              {/* Recent Conversations */}
              <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h2 className="text-base font-bold text-[#111318]">Recent Conversations</h2>
                  <Link to="/app/messages" className="text-xs font-semibold text-[#1877F2] hover:underline">
                    Open Inbox
                  </Link>
                </div>
                {data.recentConversations.length === 0 ? (
                  <p className="text-sm text-[#697386]">No conversations yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.recentConversations.map((c) => (
                      <Link
                        key={c.id}
                        to={`/app/messages/${c.id}`}
                        className="block p-3 rounded-lg bg-[#F5F7FA] border border-[#E5E7EB] hover:border-[#1877F2]/50"
                      >
                        <div className="text-xs font-semibold text-[#111318] truncate">
                          {c.name || (c.type === 'direct' ? 'Direct Conversation' : 'Conversation')}
                        </div>
                        <div className="text-xs text-[#697386] truncate mt-0.5">
                          {c.last_message || 'No messages yet'}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              {/* Recent Notifications */}
              <section className="bg-white border border-[#E5E7EB] rounded-xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h2 className="text-base font-bold text-[#111318]">Notifications</h2>
                  <Link to="/app/notifications" className="text-xs font-semibold text-[#1877F2] hover:underline">
                    View all
                  </Link>
                </div>
                {data.recentNotifications.length === 0 ? (
                  <p className="text-sm text-[#697386]">You are all caught up.</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.recentNotifications.map((n) => (
                      <Link
                        key={n.id}
                        to={n.link_url || '/app/notifications'}
                        className={`block p-3 rounded-lg border ${
                          n.is_read ? 'bg-white border-[#E5E7EB]' : 'bg-[#1877F2]/5 border-[#1877F2]/20'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#111318]">{n.title}</div>
                        <div className="text-xs text-[#697386] mt-0.5 line-clamp-2">{n.body}</div>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
