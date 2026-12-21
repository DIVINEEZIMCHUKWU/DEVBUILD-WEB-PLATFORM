import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExternalLink, Send } from 'lucide-react';
import { AppLayout } from '../components/Layouts';
import { apiFetch } from '../client/api';
import { useAuth } from '../client/AuthContext';
import { Avatar, EmptyState, ErrorBanner, LoadingSkeleton, SuccessBanner, formatRelativeDate } from '../components/ui';
import { PROJECT_ROLES, type TaskPriority, type TaskStatus } from '../shared/types';

type WorkspaceTab =
  | 'overview'
  | 'team'
  | 'tasks'
  | 'milestones'
  | 'discussions'
  | 'repository'
  | 'updates'
  | 'code_reviews'
  | 'settings';

interface WorkspaceData {
  project: {
    id: string;
    slug: string;
    owner_id: string;
    title: string;
    summary: string;
    description: string;
    problem_statement: string;
    objectives: string;
    category: string;
    difficulty: string;
    expected_team_size: number;
    recruitment_status: 'open' | 'paused' | 'closed' | 'archived';
    visibility: 'members_only' | 'public_summary';
    isCompleted: boolean;
    techStack: string[];
    requiredRoles: string[];
    github_repo_url: string;
    githubPrUrls: string[];
    live_deployment_url: string;
    docs_url: string;
  };
  myMembership: { id: string; role: string; is_admin: number };
  members: Array<{
    id: string;
    user_id: string;
    role: string;
    is_admin: number;
    username: string;
    display_name: string;
    avatar_url: string | null;
    specialisation: string;
  }>;
  applications: Array<{
    id: string;
    applicant_id: string;
    username: string;
    display_name: string;
    relevant_skills: string;
    experience_summary: string;
    reason: string;
    message: string;
    preferred_role: string;
    status: string;
  }>;
  milestones: Array<{
    id: string;
    title: string;
    description: string;
    start_date: string;
    due_date: string;
    is_completed: number;
    total_tasks: number;
    completed_tasks: number;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    description: string;
    assigned_to: string | null;
    assignee_name: string | null;
    priority: TaskPriority;
    status: TaskStatus;
    due_date: string;
    milestone_id: string | null;
    milestone_title: string | null;
    creator_name: string;
    created_at: string;
  }>;
  updates: Array<{
    id: string;
    title: string;
    body: string;
    author_name: string;
    created_at: string;
  }>;
  codeReviews: Array<{
    id: string;
    title: string;
    repository_url: string;
    pull_request_url: string;
    status: string;
    author_name: string;
    comment_count: number;
    created_at: string;
  }>;
  projectConversationId: string | null;
  showcaseSubmission: { id: string; slug: string; status: string; review_note: string } | null;
}

const TASK_STATUSES: TaskStatus[] = ['Backlog', 'To Do', 'In Progress', 'In Review', 'Completed'];

export function WorkspacePage() {
  const { slug } = useParams<{ slug: string }>();
  const { user, subscribeWs, sendWs } = useAuth();
  const [tab, setTab] = useState<WorkspaceTab>('overview');
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Task state
  const [taskView, setTaskView] = useState<'kanban' | 'list'>('kanban');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('Medium');
  const [newTaskAssignee, setNewTaskAssignee] = useState('');
  const [newTaskMilestone, setNewTaskMilestone] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');

  // Milestone state
  const [msTitle, setMsTitle] = useState('');
  const [msDesc, setMsDesc] = useState('');
  const [msStart, setMsStart] = useState('');
  const [msDue, setMsDue] = useState('');

  // Progress update state
  const [updTitle, setUpdTitle] = useState('');
  const [updBody, setUpdBody] = useState('');

  // Project chat state
  const [chatMessages, setChatMessages] = useState<
    Array<{
      id: string;
      sender_id: string;
      sender_name: string;
      sender_avatar: string | null;
      body: string;
      message_type: string;
      reply_to_body: string | null;
      reply_to_sender: string | null;
      created_at: string;
    }>
  >([]);
  const [chatInput, setChatInput] = useState('');
  const [chatType, setChatType] = useState<'text' | 'announcement'>('text');
  const [replyTo, setReplyTo] = useState<{ id: string; body: string; sender: string } | null>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // Repo & settings state
  const [repoUrl, setRepoUrl] = useState('');
  const [prUrlsText, setPrUrlsText] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [docsUrl, setDocsUrl] = useState('');
  const [setTitle, setSetTitle] = useState('');
  const [setSummary, setSetSummary] = useState('');
  const [setRecruit, setSetRecruit] = useState<'open' | 'paused' | 'closed' | 'archived'>('open');
  const [setVisibility, setSetVisibility] = useState<'members_only' | 'public_summary'>('members_only');
  const [setCompleted, setSetCompleted] = useState(false);

  // Showcase submission
  const [showShowcaseModal, setShowShowcaseModal] = useState(false);
  const [scProblem, setScProblem] = useState('');
  const [scCompletionDate, setScCompletionDate] = useState(new Date().toISOString().slice(0, 10));

  const loadWorkspace = () => {
    setLoading(true);
    apiFetch<WorkspaceData>(`/api/projects/${slug}/workspace`)
      .then((d) => {
        setData(d);
        setRepoUrl(d.project.github_repo_url || '');
        setPrUrlsText((d.project.githubPrUrls || []).join('\n'));
        setLiveUrl(d.project.live_deployment_url || '');
        setDocsUrl(d.project.docs_url || '');
        setSetTitle(d.project.title);
        setSetSummary(d.project.summary);
        setSetRecruit(d.project.recruitment_status);
        setSetVisibility(d.project.visibility);
        setSetCompleted(d.project.isCompleted);
        setScProblem(d.project.problem_statement || d.project.summary);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  // Load project chat messages & subscribe to WS
  useEffect(() => {
    const convId = data?.projectConversationId;
    if (!convId) return;
    apiFetch<{ messages: typeof chatMessages }>(`/api/conversations/${convId}/messages`)
      .then((d) => setChatMessages(d.messages))
      .catch(() => {});

    sendWs({ type: 'subscribe_conversation', conversationId: convId });
    const unsub = subscribeWs((ev) => {
      if (ev.event === 'message:new' && ev.conversationId === convId && ev.data) {
        const incoming = ev.data as (typeof chatMessages)[number];
        setChatMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
      }
    });
    return () => {
      sendWs({ type: 'unsubscribe_conversation', conversationId: convId });
      unsub();
    };
  }, [data?.projectConversationId, subscribeWs, sendWs]);

  const isLead = Boolean(data && (data.project.owner_id === user?.id || data.myMembership.is_admin));

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    await apiFetch(`/api/projects/${slug}/tasks`, {
      method: 'POST',
      body: JSON.stringify({
        title: newTaskTitle,
        description: newTaskDesc,
        priority: newTaskPriority,
        assignedTo: newTaskAssignee || null,
        milestoneId: newTaskMilestone || null,
        dueDate: newTaskDue,
      }),
    });
    setNewTaskTitle('');
    setNewTaskDesc('');
    setNewTaskDue('');
    loadWorkspace();
  };

  const updateTaskStatus = async (taskId: string, status: TaskStatus) => {
    await apiFetch(`/api/projects/${slug}/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    loadWorkspace();
  };

  const handleCreateMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch(`/api/projects/${slug}/milestones`, {
      method: 'POST',
      body: JSON.stringify({ title: msTitle, description: msDesc, startDate: msStart, dueDate: msDue }),
    });
    setMsTitle('');
    setMsDesc('');
    setMsStart('');
    setMsDue('');
    loadWorkspace();
  };

  const toggleMilestone = async (id: string, current: number) => {
    await apiFetch(`/api/projects/${slug}/milestones/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isCompleted: !current }),
    });
    loadWorkspace();
  };

  const handleApplicationDecision = async (appId: string, decision: 'accepted' | 'declined', role: string) => {
    await apiFetch(`/api/projects/${slug}/applications/${appId}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision, role }),
    });
    setMsg(`Application ${decision}.`);
    loadWorkspace();
  };

  const updateMemberRole = async (memberId: string, role: string) => {
    await apiFetch(`/api/projects/${slug}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    loadWorkspace();
  };

  const removeMember = async (memberId: string) => {
    await apiFetch(`/api/projects/${slug}/members/${memberId}`, { method: 'DELETE' });
    setMsg('Member removed from workspace and project chat.');
    loadWorkspace();
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.projectConversationId || !chatInput.trim()) return;
    await apiFetch(`/api/conversations/${data.projectConversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body: chatInput, messageType: chatType, replyToId: replyTo?.id ?? null }),
    });
    setChatInput('');
    setReplyTo(null);
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const saveRepoAndSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const githubPrUrls = prUrlsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    await apiFetch(`/api/projects/${slug}/settings`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: setTitle,
        summary: setSummary,
        recruitmentStatus: setRecruit,
        visibility: setVisibility,
        isCompleted: setCompleted,
        githubRepoUrl: repoUrl,
        githubPrUrls,
        liveDeploymentUrl: liveUrl,
        docsUrl,
      }),
    });
    setMsg('Project workspace settings saved.');
    loadWorkspace();
  };

  const handlePostUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch(`/api/projects/${slug}/updates`, {
      method: 'POST',
      body: JSON.stringify({ title: updTitle, body: updBody }),
    });
    setUpdTitle('');
    setUpdBody('');
    loadWorkspace();
  };

  const handleSubmitShowcase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    await apiFetch('/api/showcase', {
      method: 'POST',
      body: JSON.stringify({
        projectId: data.project.id,
        title: data.project.title,
        description: data.project.description,
        problemSolved: scProblem,
        category: data.project.category,
        techStack: data.project.techStack.length ? data.project.techStack : ['Web'],
        githubUrl: data.project.github_repo_url,
        liveUrl: data.project.live_deployment_url,
        completionDate: scCompletionDate,
        contributors: data.members.map((m) => ({
          displayName: m.display_name,
          contributionRole: m.role,
        })),
      }),
    });
    setShowShowcaseModal(false);
    setMsg('Submitted to Project Showcase for moderator review.');
    loadWorkspace();
  };

  const tabs: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'overview', label: '1. Overview' },
    { id: 'team', label: '2. Team Members' },
    { id: 'tasks', label: '3. Tasks' },
    { id: 'milestones', label: '4. Milestones' },
    { id: 'discussions', label: '5. Project Chat' },
    { id: 'repository', label: '6. Repository' },
    { id: 'updates', label: '7. Progress Updates' },
    { id: 'code_reviews', label: '8. Code Reviews' },
    { id: 'settings', label: '9. Settings' },
  ];

  return (
    <AppLayout>
      <div className="space-y-6">
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={msg} onDismiss={() => setMsg(null)} />

        {loading || !data ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <>
            {/* Workspace Header */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-[#697386]">
                    Private Project Workspace · {data.project.category} · Your Role:{' '}
                    <strong className="text-[#1877F2]">{data.myMembership.role}</strong>
                  </div>
                  <h1 className="mt-1 text-2xl font-bold text-[#111318]">{data.project.title}</h1>
                </div>
                <div className="flex items-center gap-3">
                  <Link
                    to={`/app/projects/${data.project.slug}`}
                    className="px-3.5 py-2 text-xs font-semibold text-[#111318] bg-[#F5F7FA] border border-[#E5E7EB] rounded-lg"
                  >
                    Public Listing
                  </Link>
                  {isLead && !data.showcaseSubmission && (
                    <button
                      type="button"
                      onClick={() => setShowShowcaseModal(true)}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-[#F27A21] hover:bg-[#D96816] rounded-lg"
                    >
                      Submit to Showcase
                    </button>
                  )}
                </div>
              </div>

              {/* 9-section workspace tab bar */}
              <div className="mt-5 pt-4 border-t border-[#E5E7EB] flex items-center gap-1.5 overflow-x-auto pb-1">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                      tab === t.id
                        ? 'bg-[#1877F2] text-white'
                        : 'text-[#697386] hover:text-[#111318] hover:bg-[#F5F7FA]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 1. Overview */}
            {tab === 'overview' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-5">
                  <div>
                    <h2 className="text-base font-bold text-[#111318]">Project Summary &amp; Description</h2>
                    <p className="mt-2 text-sm text-[#697386] whitespace-pre-line">{data.project.description}</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E5E7EB]">
                    <div>
                      <h3 className="text-xs font-semibold text-[#111318]">Problem Statement</h3>
                      <p className="mt-1 text-sm text-[#697386]">{data.project.problem_statement}</p>
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-[#111318]">Objectives</h3>
                      <p className="mt-1 text-sm text-[#697386]">{data.project.objectives}</p>
                    </div>
                  </div>
                </div>
                <div className="lg:col-span-4 space-y-4">
                  <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3 text-sm">
                    <h3 className="font-bold text-[#111318]">Workspace Snapshot</h3>
                    <div className="flex justify-between text-xs">
                      <span className="text-[#697386]">Team Capacity</span>
                      <span className="font-semibold tabular-nums">
                        {data.members.length}/{data.project.expected_team_size}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-[#697386]">Open Tasks</span>
                      <span className="font-semibold tabular-nums">
                        {data.tasks.filter((t) => t.status !== 'Completed').length}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-[#697386]">Milestones</span>
                      <span className="font-semibold tabular-nums">
                        {data.milestones.filter((m) => m.is_completed).length}/{data.milestones.length}
                      </span>
                    </div>
                    {data.showcaseSubmission && (
                      <div className="pt-2 border-t border-[#E5E7EB] text-xs">
                        Showcase Status:{' '}
                        <strong className="capitalize text-[#F27A21]">{data.showcaseSubmission.status}</strong>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 2. Team Members & Recruitment */}
            {tab === 'team' && (
              <div className="space-y-6">
                <div className="bg-white border border-[#E5E7EB] rounded-xl p-6">
                  <h2 className="text-base font-bold text-[#111318] mb-4">
                    Active Team Members ({data.members.length}/{data.project.expected_team_size})
                  </h2>
                  <div className="divide-y divide-[#E5E7EB]">
                    {data.members.map((m) => (
                      <div key={m.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <Avatar src={m.avatar_url} name={m.display_name} size="sm" />
                          <div>
                            <Link to={`/app/developers/${m.username}`} className="text-sm font-semibold text-[#111318] hover:text-[#1877F2]">
                              {m.display_name}
                            </Link>
                            <div className="text-xs text-[#697386]">{m.specialisation || 'Contributor'}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {isLead && m.user_id !== data.project.owner_id ? (
                            <>
                              <select
                                value={m.role}
                                onChange={(e) => updateMemberRole(m.id, e.target.value)}
                                className="px-2.5 py-1.5 text-xs border border-[#E5E7EB] rounded-lg bg-white"
                              >
                                {PROJECT_ROLES.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => removeMember(m.id)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg"
                              >
                                Remove
                              </button>
                            </>
                          ) : (
                            <span className="text-xs font-semibold text-[#1877F2]">{m.role}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {isLead && (
                  <div className="bg-white border border-[#E5E7EB] rounded-xl p-6">
                    <h2 className="text-base font-bold text-[#111318] mb-4">Collaboration Applications</h2>
                    {data.applications.length === 0 ? (
                      <p className="text-sm text-[#697386]">No applications received yet.</p>
                    ) : (
                      <div className="space-y-4">
                        {data.applications.map((a) => (
                          <div key={a.id} className="p-4 bg-[#F5F7FA] border border-[#E5E7EB] rounded-xl">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <Link
                                  to={`/app/developers/${a.username}`}
                                  className="text-sm font-bold text-[#111318] hover:text-[#1877F2]"
                                >
                                  {a.display_name}
                                </Link>
                                <span className="ml-2 text-xs text-[#697386]">
                                  Applied as <strong>{a.preferred_role}</strong> · Status:{' '}
                                  <strong className="capitalize">{a.status}</strong>
                                </span>
                              </div>
                              {a.status === 'pending' && (
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleApplicationDecision(a.id, 'accepted', a.preferred_role)}
                                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1877F2] rounded-lg"
                                  >
                                    Accept to Team
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleApplicationDecision(a.id, 'declined', a.preferred_role)}
                                    className="px-3 py-1.5 text-xs font-semibold text-[#DC2626] bg-white border border-[#E5E7EB] rounded-lg"
                                  >
                                    Decline
                                  </button>
                                </div>
                              )}
                            </div>
                            <p className="mt-2 text-xs text-[#111318]">{a.reason}</p>
                            <p className="mt-1 text-xs text-[#697386]">Experience: {a.experience_summary}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 3. Tasks (List & Kanban) */}
            {tab === 'tasks' && (
              <div className="space-y-6">
                <form onSubmit={handleCreateTask} className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-[#111318]">Create Task</h2>
                    <div className="flex items-center gap-1 p-1 bg-[#F5F7FA] rounded-lg">
                      <button
                        type="button"
                        onClick={() => setTaskView('kanban')}
                        className={`px-3 py-1 text-xs font-semibold rounded-md ${
                          taskView === 'kanban' ? 'bg-white text-[#111318] shadow-xs' : 'text-[#697386]'
                        }`}
                      >
                        Kanban Board
                      </button>
                      <button
                        type="button"
                        onClick={() => setTaskView('list')}
                        className={`px-3 py-1 text-xs font-semibold rounded-md ${
                          taskView === 'list' ? 'bg-white text-[#111318] shadow-xs' : 'text-[#697386]'
                        }`}
                      >
                        List View
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <input
                      type="text"
                      required
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder="Task title..."
                      className="sm:col-span-2 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                    />
                    <select
                      value={newTaskPriority}
                      onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
                      className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                    >
                      <option value="Low">Low Priority</option>
                      <option value="Medium">Medium Priority</option>
                      <option value="High">High Priority</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                    <select
                      value={newTaskAssignee}
                      onChange={(e) => setNewTaskAssignee(e.target.value)}
                      className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                    >
                      <option value="">Unassigned</option>
                      {data.members.map((m) => (
                        <option key={m.user_id} value={m.user_id}>
                          {m.display_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <input
                      type="text"
                      value={newTaskDesc}
                      onChange={(e) => setNewTaskDesc(e.target.value)}
                      placeholder="Task notes (optional)"
                      className="sm:col-span-2 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                    />
                    <select
                      value={newTaskMilestone}
                      onChange={(e) => setNewTaskMilestone(e.target.value)}
                      className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                    >
                      <option value="">No milestone</option>
                      {data.milestones.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.title}
                        </option>
                      ))}
                    </select>
                    <div className="flex gap-2">
                      <input
                        type="date"
                        value={newTaskDue}
                        onChange={(e) => setNewTaskDue(e.target.value)}
                        className="flex-1 px-2.5 py-2 text-xs border border-[#E5E7EB] rounded-lg"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#1877F2] rounded-lg whitespace-nowrap"
                      >
                        Add Task
                      </button>
                    </div>
                  </div>
                </form>

                {taskView === 'kanban' ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
                    {TASK_STATUSES.map((col) => {
                      const colTasks = data.tasks.filter((t) => t.status === col);
                      return (
                        <div key={col} className="bg-[#F5F7FA] border border-[#E5E7EB] rounded-xl p-3 flex flex-col">
                          <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-[#E5E7EB]">
                            <span className="text-xs font-bold text-[#111318]">{col}</span>
                            <span className="text-xs font-mono text-[#697386] tabular-nums">{colTasks.length}</span>
                          </div>
                          <div className="space-y-2.5">
                            {colTasks.map((t) => (
                              <div key={t.id} className="bg-white border border-[#E5E7EB] rounded-lg p-3 space-y-2">
                                <div className="text-xs font-semibold text-[#111318]">{t.title}</div>
                                <div className="text-[11px] text-[#697386]">
                                  {t.priority} {t.assignee_name ? `· ${t.assignee_name}` : ''}
                                </div>
                                <select
                                  value={t.status}
                                  onChange={(e) => updateTaskStatus(t.id, e.target.value as TaskStatus)}
                                  className="w-full px-2 py-1 text-[11px] border border-[#E5E7EB] rounded bg-[#F5F7FA]"
                                >
                                  {TASK_STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                      {s}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E5E7EB] text-xs text-[#697386]">
                          <th className="py-3 px-4">Task</th>
                          <th className="py-3 px-4">Assignee</th>
                          <th className="py-3 px-4">Priority</th>
                          <th className="py-3 px-4">Milestone</th>
                          <th className="py-3 px-4">Due</th>
                          <th className="py-3 px-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E7EB] text-sm">
                        {data.tasks.map((t) => (
                          <tr key={t.id}>
                            <td className="py-3 px-4 font-medium text-[#111318]">{t.title}</td>
                            <td className="py-3 px-4 text-xs text-[#697386]">{t.assignee_name || 'Unassigned'}</td>
                            <td className="py-3 px-4 text-xs font-semibold">{t.priority}</td>
                            <td className="py-3 px-4 text-xs text-[#697386]">{t.milestone_title || '—'}</td>
                            <td className="py-3 px-4 text-xs text-[#697386] tabular-nums">{t.due_date || '—'}</td>
                            <td className="py-3 px-4">
                              <select
                                value={t.status}
                                onChange={(e) => updateTaskStatus(t.id, e.target.value as TaskStatus)}
                                className="px-2 py-1 text-xs border border-[#E5E7EB] rounded bg-white"
                              >
                                {TASK_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* 4. Milestones */}
            {tab === 'milestones' && (
              <div className="space-y-6">
                {isLead && (
                  <form onSubmit={handleCreateMilestone} className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
                    <h2 className="text-sm font-bold text-[#111318]">Create Milestone</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        required
                        value={msTitle}
                        onChange={(e) => setMsTitle(e.target.value)}
                        placeholder="Milestone title (e.g. Beta Release)"
                        className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                      />
                      <input
                        type="date"
                        value={msStart}
                        onChange={(e) => setMsStart(e.target.value)}
                        className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                      />
                      <input
                        type="date"
                        value={msDue}
                        onChange={(e) => setMsDue(e.target.value)}
                        className="px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                      />
                    </div>
                    <div className="flex gap-3">
                      <input
                        type="text"
                        value={msDesc}
                        onChange={(e) => setMsDesc(e.target.value)}
                        placeholder="Deliverables and scope..."
                        className="flex-1 px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                      />
                      <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#1877F2] rounded-lg">
                        Create
                      </button>
                    </div>
                  </form>
                )}

                {data.milestones.length === 0 ? (
                  <EmptyState title="No milestones created yet" description="Define project milestones to track task completion progress." />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {data.milestones.map((m) => {
                      const pct = m.total_tasks > 0 ? Math.round((m.completed_tasks / m.total_tasks) * 100) : m.is_completed ? 100 : 0;
                      return (
                        <div key={m.id} className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="text-base font-bold text-[#111318]">{m.title}</h3>
                              <p className="text-xs text-[#697386]">
                                {m.start_date ? `${m.start_date} → ` : ''}
                                {m.due_date || 'No due date'}
                              </p>
                            </div>
                            {isLead && (
                              <button
                                type="button"
                                onClick={() => toggleMilestone(m.id, m.is_completed)}
                                className={`px-2.5 py-1 text-xs font-semibold rounded-lg ${
                                  m.is_completed ? 'bg-[#F0FDF4] text-[#15803D]' : 'bg-[#F5F7FA] text-[#111318]'
                                }`}
                              >
                                {m.is_completed ? 'Completed' : 'Mark Complete'}
                              </button>
                            )}
                          </div>
                          {m.description && <p className="text-sm text-[#697386]">{m.description}</p>}
                          <div>
                            <div className="flex justify-between text-xs mb-1">
                              <span className="text-[#697386] tabular-nums">
                                {m.completed_tasks}/{m.total_tasks} linked tasks completed
                              </span>
                              <span className="font-semibold text-[#1877F2] tabular-nums">{pct}%</span>
                            </div>
                            <div className="h-2 bg-[#E5E7EB] rounded-full overflow-hidden">
                              <div className="h-full bg-[#1877F2]" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 5. Private Project Chat */}
            {tab === 'discussions' && (
              <div className="bg-white border border-[#E5E7EB] rounded-xl flex flex-col h-[540px]">
                <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-[#111318]">Private Project Chat</h2>
                    <p className="text-xs text-[#697386]">Only active team members have access to this channel.</p>
                  </div>
                </div>

                <div className="flex-1 p-5 overflow-y-auto space-y-3">
                  {chatMessages.length === 0 ? (
                    <p className="text-sm text-[#697386] text-center py-8">
                      No messages in the project chat yet. Say hello to your team!
                    </p>
                  ) : (
                    chatMessages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl border ${
                          m.message_type === 'announcement'
                            ? 'bg-[#F27A21]/8 border-[#F27A21]/30'
                            : m.sender_id === user?.id
                              ? 'bg-[#1877F2]/8 border-[#1877F2]/20 ml-auto max-w-xl'
                              : 'bg-[#F5F7FA] border-[#E5E7EB] max-w-xl'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4 text-xs">
                          <span className="font-semibold text-[#111318]">
                            {m.sender_name}
                            {m.message_type === 'announcement' && (
                              <span className="ml-2 text-[#F27A21]">Announcement</span>
                            )}
                          </span>
                          <span className="text-[#697386]">{formatRelativeDate(m.created_at)}</span>
                        </div>
                        {m.reply_to_body && (
                          <div className="mt-1 px-2 py-1 text-[11px] bg-white/80 rounded border border-[#E5E7EB] text-[#697386]">
                            Replying to {m.reply_to_sender}: {m.reply_to_body.slice(0, 80)}
                          </div>
                        )}
                        <p className="mt-1 text-sm text-[#111318] whitespace-pre-wrap">{m.body}</p>
                        <button
                          type="button"
                          onClick={() => setReplyTo({ id: m.id, body: m.body, sender: m.sender_name })}
                          className="mt-1 text-[11px] font-medium text-[#1877F2] hover:underline"
                        >
                          Reply
                        </button>
                      </div>
                    ))
                  )}
                  <div ref={chatBottomRef} />
                </div>

                <form onSubmit={handleSendChat} className="p-4 border-t border-[#E5E7EB] space-y-2">
                  {replyTo && (
                    <div className="flex items-center justify-between text-xs bg-[#F5F7FA] px-3 py-1.5 rounded-lg">
                      <span>
                        Replying to <strong>{replyTo.sender}</strong>: {replyTo.body.slice(0, 60)}
                      </span>
                      <button type="button" onClick={() => setReplyTo(null)} className="text-[#DC2626]">
                        Cancel
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    {isLead && (
                      <select
                        value={chatType}
                        onChange={(e) => setChatType(e.target.value as 'text' | 'announcement')}
                        className="px-2.5 py-2 text-xs border border-[#E5E7EB] rounded-lg bg-white"
                      >
                        <option value="text">Message</option>
                        <option value="announcement">Announcement</option>
                      </select>
                    )}
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Write a message to your project team..."
                      className="flex-1 px-3.5 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
                    >
                      <Send className="w-4 h-4" />
                      <span>Send</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* 6. Repository */}
            {tab === 'repository' && (
              <form onSubmit={saveRepoAndSettings} className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4">
                <h2 className="text-base font-bold text-[#111318]">Repository &amp; Deployment Links</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">GitHub Repository URL</label>
                    <input
                      type="url"
                      disabled={!isLead}
                      value={repoUrl}
                      onChange={(e) => setRepoUrl(e.target.value)}
                      placeholder="https://github.com/team/repo"
                      className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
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
                      className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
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
                      className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">GitHub Pull Request URLs (one per line)</label>
                  <textarea
                    rows={3}
                    disabled={!isLead}
                    value={prUrlsText}
                    onChange={(e) => setPrUrlsText(e.target.value)}
                    placeholder="https://github.com/team/repo/pull/12"
                    className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                  />
                </div>
                <div className="flex flex-wrap gap-3 pt-2">
                  {repoUrl && (
                    <a
                      href={repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#1877F2] hover:underline"
                    >
                      Open Repository <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {liveUrl && (
                    <a
                      href={liveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#1877F2] hover:underline"
                    >
                      Open Live Deployment <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
                {isLead && (
                  <div className="flex justify-end">
                    <button type="submit" className="px-5 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg">
                      Save Repository Links
                    </button>
                  </div>
                )}
              </form>
            )}

            {/* 7. Progress Updates */}
            {tab === 'updates' && (
              <div className="space-y-6">
                <form onSubmit={handlePostUpdate} className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-[#111318]">Post Progress Update</h2>
                  <input
                    type="text"
                    required
                    value={updTitle}
                    onChange={(e) => setUpdTitle(e.target.value)}
                    placeholder="Sprint summary or milestone check-in..."
                    className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                  />
                  <textarea
                    required
                    rows={3}
                    value={updBody}
                    onChange={(e) => setUpdBody(e.target.value)}
                    placeholder="Share completed work, blockers, and next steps..."
                    className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                  />
                  <div className="flex justify-end">
                    <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#1877F2] rounded-lg">
                      Publish Update
                    </button>
                  </div>
                </form>

                {data.updates.length === 0 ? (
                  <EmptyState title="No progress updates yet" description="Team members can log sprint check-ins here." />
                ) : (
                  <div className="space-y-3">
                    {data.updates.map((u) => (
                      <div key={u.id} className="bg-white border border-[#E5E7EB] rounded-xl p-5">
                        <div className="flex items-center justify-between text-xs text-[#697386]">
                          <span className="font-semibold text-[#111318]">{u.author_name}</span>
                          <span>{formatRelativeDate(u.created_at)}</span>
                        </div>
                        <h3 className="mt-1.5 text-base font-bold text-[#111318]">{u.title}</h3>
                        <p className="mt-1.5 text-sm text-[#697386] whitespace-pre-line">{u.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 8. Code Reviews */}
            {tab === 'code_reviews' && (
              <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-[#111318]">Project Code Reviews</h2>
                    <p className="text-xs text-[#697386]">Internal and community peer code review requests linked to this project.</p>
                  </div>
                  <Link
                    to={`/app/code-reviews?projectId=${data.project.id}`}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#1877F2] rounded-lg"
                  >
                    Request Code Review
                  </Link>
                </div>
                {data.codeReviews.length === 0 ? (
                  <p className="text-sm text-[#697386]">No code reviews submitted for this project yet.</p>
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {data.codeReviews.map((cr) => (
                      <div key={cr.id} className="py-3 flex items-center justify-between">
                        <div>
                          <Link to="/app/code-reviews" className="text-sm font-semibold text-[#111318] hover:text-[#1877F2]">
                            {cr.title}
                          </Link>
                          <div className="text-xs text-[#697386]">
                            By {cr.author_name} · {cr.status} · {cr.comment_count} comments
                          </div>
                        </div>
                        <a
                          href={cr.pull_request_url || cr.repository_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-[#1877F2] hover:underline"
                        >
                          View PR / Repo
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 9. Settings */}
            {tab === 'settings' && (
              <form onSubmit={saveRepoAndSettings} className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4">
                <h2 className="text-base font-bold text-[#111318]">Project Settings</h2>
                {!isLead ? (
                  <p className="text-sm text-[#697386]">Only the project owner or team managers can update project settings.</p>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Project Title</label>
                      <input
                        type="text"
                        required
                        value={setTitle}
                        onChange={(e) => setSetTitle(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Summary</label>
                      <input
                        type="text"
                        required
                        value={setSummary}
                        onChange={(e) => setSetSummary(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold mb-1">Recruitment Status</label>
                        <select
                          value={setRecruit}
                          onChange={(e) => setSetRecruit(e.target.value as 'open' | 'paused' | 'closed' | 'archived')}
                          className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                        >
                          <option value="open">Open</option>
                          <option value="paused">Paused</option>
                          <option value="closed">Closed</option>
                          <option value="archived">Archived</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">Visibility</label>
                        <select
                          value={setVisibility}
                          onChange={(e) => setSetVisibility(e.target.value as 'members_only' | 'public_summary')}
                          className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                        >
                          <option value="public_summary">Public Summary + Members</option>
                          <option value="members_only">Members Only</option>
                        </select>
                      </div>
                    </div>
                    <label className="flex items-center gap-2.5 text-sm text-[#111318]">
                      <input
                        type="checkbox"
                        checked={setCompleted}
                        onChange={(e) => setSetCompleted(e.target.checked)}
                      />
                      <span>Mark project as completed</span>
                    </label>
                    <div className="flex justify-end">
                      <button type="submit" className="px-5 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg">
                        Save Settings
                      </button>
                    </div>
                  </>
                )}
              </form>
            )}
          </>
        )}
      </div>

      {/* Submit to Showcase Modal */}
      {showShowcaseModal && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/40 p-4">
          <form
            onSubmit={handleSubmitShowcase}
            className="bg-white border border-[#E5E7EB] rounded-2xl max-w-lg w-full p-6 space-y-4"
          >
            <h2 className="text-lg font-bold text-[#111318]">Submit to Public Showcase</h2>
            <p className="text-xs text-[#697386]">
              Moderators review submissions before publishing. Only contributor display names and project roles are shown
              publicly.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Problem Solved *</label>
              <textarea
                required
                rows={3}
                value={scProblem}
                onChange={(e) => setScProblem(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Completion Date *</label>
              <input
                type="date"
                required
                value={scCompletionDate}
                onChange={(e) => setScCompletionDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowShowcaseModal(false)}
                className="px-4 py-2 text-sm bg-[#F5F7FA] rounded-lg"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-[#F27A21] rounded-lg">
                Submit for Review
              </button>
            </div>
          </form>
        </div>
      )}
    </AppLayout>
  );
}
