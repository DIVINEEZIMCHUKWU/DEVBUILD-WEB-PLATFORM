import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Flag,
  FolderKanban,
  Megaphone,
  MessageSquare,
  Plus,
  Reply,
  Search,
  Send,
  ShieldAlert,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, ApiError } from '../client/api';
import { useAuth } from '../client/AuthContext';
import { AppLayout } from '../components/Layouts';
import {
  Avatar,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  LoadingSkeleton,
  StatusLabel,
  SuccessBanner,
  formatRelativeDate,
} from '../components/ui';

interface ConversationMember {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_admin: number;
}

interface ConversationSummary {
  id: string;
  type: 'direct' | 'group' | 'project';
  name: string;
  displayTitle: string;
  project_id: string | null;
  project_slug: string | null;
  project_title: string | null;
  is_admin: number;
  is_archived: number;
  unread_count: number;
  last_message: string | null;
  last_message_at: string | null;
  created_at: string;
  peer: ConversationMember | null;
  members: ConversationMember[];
}

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_username: string;
  sender_name: string;
  sender_avatar: string | null;
  body: string;
  message_type: 'text' | 'announcement';
  reply_to_id: string | null;
  reply_to_body: string | null;
  reply_to_sender: string | null;
  created_at: string;
}

interface DeveloperSearchItem {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  specialisation: string;
}

function renderMessageText(text: string): React.ReactNode {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, idx) => {
    if (/^https?:\/\/[^\s]+$/i.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="underline break-all hover:opacity-80"
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MessagingPage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const { user, subscribeWs, sendWs, refreshUnreadCount } = useAuth();

  const [tab, setTab] = useState<'all' | 'direct' | 'group' | 'project' | 'archived'>('all');
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const [activeConv, setActiveConv] = useState<ConversationSummary | null>(null);
  const [members, setMembers] = useState<ConversationMember[]>([]);
  const [myMembership, setMyMembership] = useState<{ is_admin: number } | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [draft, setDraft] = useState('');
  const [messageType, setMessageType] = useState<'text' | 'announcement'>('text');
  const [replyTo, setReplyTo] = useState<MessageRow | null>(null);
  const [sending, setSending] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modals
  const [showNewDirect, setShowNewDirect] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showParticipants, setShowParticipants] = useState(false);
  const [reportTarget, setReportTarget] = useState<MessageRow | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [confirmBlockPeer, setConfirmBlockPeer] = useState<ConversationMember | null>(null);
  const [confirmLeaveGroup, setConfirmLeaveGroup] = useState(false);

  // Member search for new direct / group / add participant
  const [memberQuery, setMemberQuery] = useState('');
  const [memberResults, setMemberResults] = useState<DeveloperSearchItem[]>([]);
  const [searchingMembers, setSearchingMembers] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (tab === 'archived') {
        qs.set('archived', 'true');
      } else if (tab !== 'all') {
        qs.set('type', tab);
      }
      const data = await apiFetch<{ conversations: ConversationSummary[] }>(
        `/api/conversations?${qs.toString()}`,
      );
      setConversations(data.conversations);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load conversations.');
    } finally {
      setLoadingList(false);
    }
  }, [tab]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const loadThread = useCallback(
    async (convId: string) => {
      setLoadingMessages(true);
      setError(null);
      try {
        const data = await apiFetch<{
          conversation: {
            id: string;
            type: 'direct' | 'group' | 'project';
            name: string;
            project_id: string | null;
          };
          members: ConversationMember[];
          messages: MessageRow[];
          myMembership: { is_admin: number };
        }>(`/api/conversations/${convId}/messages?limit=30`);

        setMembers(data.members);
        setMyMembership(data.myMembership);
        setMessages(data.messages);
        setHasOlder(data.messages.length >= 30);

        const fromList = conversations.find((c) => c.id === convId);
        const peer =
          data.conversation.type === 'direct'
            ? data.members.find((m) => m.user_id !== user?.id) ?? null
            : null;

        setActiveConv(
          fromList ?? {
            id: data.conversation.id,
            type: data.conversation.type,
            name: data.conversation.name,
            displayTitle:
              data.conversation.type === 'direct'
                ? peer?.display_name || 'Direct Message'
                : data.conversation.name,
            project_id: data.conversation.project_id,
            project_slug: null,
            project_title: null,
            is_admin: data.myMembership.is_admin,
            is_archived: 0,
            unread_count: 0,
            last_message: null,
            last_message_at: null,
            created_at: '',
            peer,
            members: data.members,
          },
        );

        await apiFetch(`/api/conversations/${convId}/read`, { method: 'POST' });
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c)),
        );
        void refreshUnreadCount();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Unable to load messages.');
        setActiveConv(null);
      } finally {
        setLoadingMessages(false);
      }
    },
    [conversations, refreshUnreadCount, user?.id],
  );

  useEffect(() => {
    if (conversationId) {
      void loadThread(conversationId);
      sendWs({ type: 'subscribe_conversation', conversationId });
    } else {
      setActiveConv(null);
      setMessages([]);
      setMembers([]);
    }
  }, [conversationId, sendWs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Scroll to bottom when thread initially loads
  useEffect(() => {
    if (!loadingMessages && messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [loadingMessages, conversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Real-time WebSocket message handler
  useEffect(() => {
    const unsub = subscribeWs((ev) => {
      if (ev.event === 'message:new' && ev.data) {
        const msg = ev.data as MessageRow;
        if (msg.conversation_id === conversationId) {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          void apiFetch(`/api/conversations/${conversationId}/read`, { method: 'POST' });
          setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
        }
        void loadConversations();
      }
    });
    return unsub;
  }, [conversationId, loadConversations, subscribeWs]);

  const loadOlderMessages = async () => {
    if (!conversationId || messages.length === 0) return;
    setLoadingOlder(true);
    try {
      const oldest = messages[0].created_at;
      const data = await apiFetch<{ messages: MessageRow[] }>(
        `/api/conversations/${conversationId}/messages?limit=30&before=${encodeURIComponent(oldest)}`,
      );
      setMessages((prev) => {
        const ids = new Set(prev.map((m) => m.id));
        const uniqueOlder = data.messages.filter((m) => !ids.has(m.id));
        return [...uniqueOlder, ...prev];
      });
      setHasOlder(data.messages.length >= 30);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load older messages.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conversationId || !draft.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: MessageRow }>(`/api/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          body: draft.trim(),
          messageType,
          replyToId: replyTo?.id || null,
        }),
      });
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      setDraft('');
      setReplyTo(null);
      setMessageType('text');
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
      void loadConversations();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const searchDevelopers = useCallback(async (q: string) => {
    setSearchingMembers(true);
    try {
      const data = await apiFetch<{ developers: DeveloperSearchItem[] }>(
        `/api/developers?limit=15&q=${encodeURIComponent(q)}`,
      );
      setMemberResults(data.developers);
    } catch {
      setMemberResults([]);
    } finally {
      setSearchingMembers(false);
    }
  }, []);

  useEffect(() => {
    if (showNewDirect || showNewGroup || showParticipants) {
      const t = window.setTimeout(() => void searchDevelopers(memberQuery), 200);
      return () => window.clearTimeout(t);
    }
  }, [memberQuery, searchDevelopers, showNewDirect, showNewGroup, showParticipants]);

  const startDirectConversation = async (recipientId: string) => {
    setError(null);
    try {
      const data = await apiFetch<{ id: string }>('/api/conversations/direct', {
        method: 'POST',
        body: JSON.stringify({ recipientId }),
      });
      setShowNewDirect(false);
      setMemberQuery('');
      await loadConversations();
      navigate(`/app/messages/${data.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start direct conversation.');
    }
  };

  const createGroupConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (groupName.trim().length < 2 || selectedGroupIds.length === 0) {
      setError('Enter a group name and select at least one active member.');
      return;
    }
    setError(null);
    try {
      const data = await apiFetch<{ id: string }>('/api/conversations/group', {
        method: 'POST',
        body: JSON.stringify({ name: groupName.trim(), memberIds: selectedGroupIds }),
      });
      setShowNewGroup(false);
      setGroupName('');
      setSelectedGroupIds([]);
      setMemberQuery('');
      await loadConversations();
      navigate(`/app/messages/${data.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create group conversation.');
    }
  };

  const toggleArchive = async () => {
    if (!activeConv) return;
    const nextArchived = !activeConv.is_archived;
    try {
      await apiFetch(`/api/conversations/${activeConv.id}/archive`, {
        method: 'POST',
        body: JSON.stringify({ archived: nextArchived }),
      });
      setSuccess(nextArchived ? 'Conversation archived.' : 'Conversation restored.');
      await loadConversations();
      if (nextArchived) navigate('/app/messages');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update archive status.');
    }
  };

  const handleAddGroupMember = async (targetUserId: string) => {
    if (!activeConv) return;
    try {
      await apiFetch(`/api/conversations/${activeConv.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ userId: targetUserId }),
      });
      setSuccess('Member added to group conversation.');
      await loadThread(activeConv.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add member.');
    }
  };

  const handleToggleGroupAdmin = async (member: ConversationMember) => {
    if (!activeConv) return;
    try {
      await apiFetch(`/api/conversations/${activeConv.id}/members/${member.user_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isAdmin: !member.is_admin }),
      });
      await loadThread(activeConv.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update member role.');
    }
  };

  const handleRemoveGroupMember = async (memberId: string) => {
    if (!activeConv) return;
    try {
      await apiFetch(`/api/conversations/${activeConv.id}/members/${memberId}`, {
        method: 'DELETE',
      });
      if (memberId === user?.id) {
        setConfirmLeaveGroup(false);
        setShowParticipants(false);
        await loadConversations();
        navigate('/app/messages');
      } else {
        await loadThread(activeConv.id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to remove member.');
    }
  };

  const handleBlockPeer = async () => {
    if (!confirmBlockPeer) return;
    try {
      await apiFetch(`/api/users/${confirmBlockPeer.user_id}/block`, {
        method: 'POST',
        body: JSON.stringify({ block: true }),
      });
      setConfirmBlockPeer(null);
      setSuccess(`${confirmBlockPeer.display_name} has been blocked.`);
      await loadConversations();
      navigate('/app/messages');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to block user.');
    }
  };

  const handleReportMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget || !reportReason.trim()) return;
    try {
      await apiFetch(`/api/messages/${reportTarget.id}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: reportReason.trim(), details: reportDetails.trim() }),
      });
      setReportTarget(null);
      setReportReason('');
      setReportDetails('');
      setSuccess('Message report submitted for safety review.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit report.');
    }
  };

  const activePeer = useMemo(() => {
    if (!activeConv || activeConv.type !== 'direct') return null;
    return members.find((m) => m.user_id !== user?.id) ?? activeConv.peer ?? null;
  }, [activeConv, members, user?.id]);

  return (
    <AppLayout>
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">Messages</h1>
            <p className="text-sm text-[#697386]">
              Direct developer conversations, group discussions, and private project chats.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setMemberQuery('');
                setShowNewDirect(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#111318] bg-white border border-[#E5E7EB] hover:bg-[#F5F7FA] rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#1877F2]" />
              <span>New Direct Chat</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMemberQuery('');
                setShowNewGroup(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg whitespace-nowrap"
            >
              <Users className="w-4 h-4" />
              <span>New Group</span>
            </button>
          </div>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        {/* Two-Pane Messaging Container */}
        <Card className="overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[620px]">
            {/* Conversation List Sidebar */}
            <div
              className={`lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#E5E7EB] flex flex-col ${
                conversationId ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <div className="p-3 border-b border-[#E5E7EB] flex flex-wrap gap-1">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'direct', label: 'Direct' },
                    { key: 'group', label: 'Groups' },
                    { key: 'project', label: 'Projects' },
                    { key: 'archived', label: 'Archived' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setTab(item.key)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      tab === item.key
                        ? 'bg-[#1877F2] text-white'
                        : 'text-[#697386] hover:text-[#111318] hover:bg-[#F5F7FA]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#E5E7EB]">
                {loadingList ? (
                  <div className="p-4">
                    <LoadingSkeleton rows={4} />
                  </div>
                ) : conversations.length === 0 ? (
                  <div className="p-6 text-center text-sm text-[#697386]">
                    No {tab === 'all' ? '' : tab} conversations yet. Start a direct chat or create a group.
                  </div>
                ) : (
                  conversations.map((c) => {
                    const isSelected = c.id === conversationId;
                    return (
                      <Link
                        key={c.id}
                        to={`/app/messages/${c.id}`}
                        className={`flex items-start gap-3 p-3.5 transition-colors hover:bg-[#F5F7FA] ${
                          isSelected ? 'bg-[#1877F2]/8 border-l-2 border-l-[#1877F2]' : ''
                        }`}
                      >
                        <Avatar
                          src={c.type === 'direct' ? c.peer?.avatar_url : null}
                          name={c.displayTitle}
                          size="md"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[#111318] truncate">
                              {c.displayTitle}
                            </span>
                            <span className="text-[11px] text-[#697386] whitespace-nowrap">
                              {formatRelativeDate(c.last_message_at || c.created_at)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <p className="text-xs text-[#697386] truncate">
                              {c.last_message || 'No messages yet'}
                            </p>
                            {c.unread_count > 0 && (
                              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#F27A21] text-white text-[11px] font-bold flex items-center justify-center tabular-nums shrink-0">
                                {c.unread_count}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <StatusLabel
                              tone={
                                c.type === 'project' ? 'blue' : c.type === 'group' ? 'orange' : 'neutral'
                              }
                            >
                              {c.type === 'project'
                                ? 'Project Chat'
                                : c.type === 'group'
                                  ? `Group (${c.members.length})`
                                  : 'Direct'}
                            </StatusLabel>
                          </div>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            </div>

            {/* Active Thread Pane */}
            <div
              className={`lg:col-span-8 flex flex-col h-[min(620px,calc(100dvh-13rem))] min-h-[420px] ${
                conversationId ? 'flex' : 'hidden lg:flex'
              }`}
            >
              {!conversationId ? (
                <div className="flex-1 flex items-center justify-center p-8 text-center">
                  <div className="max-w-sm">
                    <MessageSquare className="w-10 h-10 text-[#1877F2]/40 mx-auto mb-3" />
                    <h2 className="text-base font-semibold text-[#111318]">Select a conversation</h2>
                    <p className="mt-1 text-sm text-[#697386]">
                      Choose a direct message, group conversation, or project chat from the left, or start a
                      new conversation with an active member.
                    </p>
                  </div>
                </div>
              ) : loadingMessages && !activeConv ? (
                <div className="p-6">
                  <LoadingSkeleton rows={4} />
                </div>
              ) : activeConv ? (
                <>
                  {/* Thread Header */}
                  <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between gap-3 bg-white">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => navigate('/app/messages')}
                        className="lg:hidden p-1.5 rounded-lg text-[#697386] hover:bg-[#F5F7FA]"
                        aria-label="Back to conversations"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                      <Avatar
                        src={activeConv.type === 'direct' ? activePeer?.avatar_url : null}
                        name={activeConv.displayTitle}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-semibold text-[#111318] truncate">
                            {activeConv.displayTitle}
                          </h2>
                          <StatusLabel tone={activeConv.type === 'project' ? 'blue' : 'neutral'}>
                            {activeConv.type === 'project'
                              ? 'Project Chat'
                              : activeConv.type === 'group'
                                ? 'Group'
                                : 'Direct'}
                          </StatusLabel>
                        </div>
                        {activePeer ? (
                          <Link
                            to={`/app/developers/${activePeer.username}`}
                            className="text-xs text-[#1877F2] hover:underline"
                          >
                            @{activePeer.username}
                          </Link>
                        ) : (
                          <span className="text-xs text-[#697386]">{members.length} participants</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {activeConv.type === 'project' && activeConv.project_slug && (
                        <Link
                          to={`/app/projects/${activeConv.project_slug}/workspace`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1877F2] bg-[#1877F2]/10 hover:bg-[#1877F2]/15 rounded-lg whitespace-nowrap"
                        >
                          <FolderKanban className="w-3.5 h-3.5" />
                          <span>Workspace</span>
                        </Link>
                      )}
                      {activeConv.type !== 'direct' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMemberQuery('');
                            setShowParticipants(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#111318] bg-[#F5F7FA] hover:bg-[#E5E7EB] rounded-lg whitespace-nowrap"
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>Members</span>
                        </button>
                      )}
                      {activePeer && (
                        <button
                          type="button"
                          onClick={() => setConfirmBlockPeer(activePeer)}
                          className="p-1.5 rounded-lg text-[#697386] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                          title="Block user"
                          aria-label="Block user"
                        >
                          <ShieldAlert className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={toggleArchive}
                        className="p-1.5 rounded-lg text-[#697386] hover:text-[#111318] hover:bg-[#F5F7FA]"
                        title={activeConv.is_archived ? 'Restore conversation' : 'Archive conversation'}
                        aria-label={activeConv.is_archived ? 'Restore conversation' : 'Archive conversation'}
                      >
                        {activeConv.is_archived ? (
                          <ArchiveRestore className="w-4 h-4" />
                        ) : (
                          <Archive className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Messages Stream */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F5F7FA]/60">
                    {hasOlder && (
                      <div className="text-center pb-2">
                        <button
                          type="button"
                          onClick={loadOlderMessages}
                          disabled={loadingOlder}
                          className="px-3 py-1.5 text-xs font-medium text-[#1877F2] bg-white border border-[#E5E7EB] hover:bg-[#F5F7FA] rounded-lg"
                        >
                          {loadingOlder ? 'Loading...' : 'Load older messages'}
                        </button>
                      </div>
                    )}

                    {messages.length === 0 ? (
                      <div className="text-center py-12 text-sm text-[#697386]">
                        No messages in this conversation yet. Say hello to get started.
                      </div>
                    ) : (
                      messages.map((m) => {
                        const mine = m.sender_id === user?.id;
                        const isAnnouncement = m.message_type === 'announcement';
                        return (
                          <div
                            key={m.id}
                            className={`flex gap-2.5 group ${mine ? 'flex-row-reverse' : 'flex-row'}`}
                          >
                            {!mine && (
                              <Avatar src={m.sender_avatar} name={m.sender_name} size="sm" />
                            )}
                            <div className={`max-w-[78%] space-y-1 ${mine ? 'items-end' : 'items-start'} flex flex-col`}>
                              <div className="flex items-center gap-2 text-[11px] text-[#697386]">
                                {!mine && (
                                  <Link
                                    to={`/app/developers/${m.sender_username}`}
                                    className="font-medium text-[#111318] hover:underline"
                                  >
                                    {m.sender_name}
                                  </Link>
                                )}
                                <span>{formatRelativeDate(m.created_at)}</span>
                              </div>

                              <div
                                className={`rounded-xl px-3.5 py-2.5 text-sm leading-relaxed border ${
                                  isAnnouncement
                                    ? 'bg-[#F27A21]/10 border-[#F27A21]/40 text-[#111318]'
                                    : mine
                                      ? 'bg-[#1877F2] border-[#1877F2] text-white'
                                      : 'bg-white border-[#E5E7EB] text-[#111318]'
                                }`}
                              >
                                {isAnnouncement && (
                                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#F27A21] mb-1">
                                    <Megaphone className="w-3.5 h-3.5" />
                                    <span>Announcement</span>
                                  </div>
                                )}
                                {m.reply_to_body && (
                                  <div
                                    className={`mb-2 pl-2.5 border-l-2 text-xs ${
                                      mine && !isAnnouncement
                                        ? 'border-white/50 text-white/85'
                                        : 'border-[#1877F2] text-[#697386]'
                                    }`}
                                  >
                                    <div className="font-semibold">{m.reply_to_sender}</div>
                                    <div className="truncate max-w-xs">{m.reply_to_body}</div>
                                  </div>
                                )}
                                <div className="whitespace-pre-wrap break-words">
                                  {renderMessageText(m.body)}
                                </div>
                              </div>

                              <div className="flex items-center gap-3 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => setReplyTo(m)}
                                  className="text-[11px] text-[#697386] hover:text-[#1877F2] inline-flex items-center gap-1"
                                >
                                  <Reply className="w-3 h-3" />
                                  <span>Reply</span>
                                </button>
                                {!mine && (
                                  <button
                                    type="button"
                                    onClick={() => setReportTarget(m)}
                                    className="text-[11px] text-[#697386] hover:text-[#DC2626] inline-flex items-center gap-1"
                                  >
                                    <Flag className="w-3 h-3" />
                                    <span>Report</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Composer */}
                  <form onSubmit={handleSendMessage} className="p-3 border-t border-[#E5E7EB] bg-white space-y-2">
                    {replyTo && (
                      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#F5F7FA] rounded-lg text-xs text-[#697386]">
                        <div className="truncate">
                          Replying to <strong className="text-[#111318]">{replyTo.sender_name}</strong>:{' '}
                          {replyTo.body}
                        </div>
                        <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <div className="flex items-end gap-2">
                      {activeConv.type === 'project' && (
                        <button
                          type="button"
                          onClick={() =>
                            setMessageType((t) => (t === 'announcement' ? 'text' : 'announcement'))
                          }
                          title="Toggle team announcement"
                          className={`p-2.5 rounded-lg border transition-colors shrink-0 ${
                            messageType === 'announcement'
                              ? 'bg-[#F27A21]/10 border-[#F27A21] text-[#F27A21]'
                              : 'border-[#E5E7EB] text-[#697386] hover:bg-[#F5F7FA]'
                          }`}
                        >
                          <Megaphone className="w-4 h-4" />
                        </button>
                      )}
                      <textarea
                        rows={1}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSendMessage(e);
                          }
                        }}
                        placeholder={
                          messageType === 'announcement'
                            ? 'Write a team announcement...'
                            : 'Write a message or paste a link...'
                        }
                        className="flex-1 resize-none rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#111318] focus:outline-none focus:border-[#1877F2]"
                      />
                      <button
                        type="submit"
                        disabled={sending || !draft.trim()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] disabled:opacity-50 rounded-lg shrink-0"
                      >
                        <Send className="w-4 h-4" />
                        <span>Send</span>
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                <div className="p-8">
                  <EmptyState
                    title="Conversation unavailable"
                    description="You do not have access to this conversation or it could not be found."
                    action={
                      <Link
                        to="/app/messages"
                        className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
                      >
                        Back to Messages
                      </Link>
                    }
                  />
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>

      {/* Modal: Start Direct Message */}
      {showNewDirect && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/40 p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#111318]">Start Direct Conversation</h3>
              <button type="button" onClick={() => setShowNewDirect(false)} className="text-[#697386]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-[#697386] absolute left-3 top-2.5" />
              <input
                type="text"
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Search active developers..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#1877F2]"
              />
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-lg">
              {searchingMembers ? (
                <div className="p-4 text-xs text-[#697386]">Searching members...</div>
              ) : memberResults.length === 0 ? (
                <div className="p-4 text-xs text-[#697386]">No matching active developers found.</div>
              ) : (
                memberResults.map((dev) => (
                  <button
                    key={dev.userId}
                    type="button"
                    onClick={() => startDirectConversation(dev.userId)}
                    className="w-full flex items-center gap-3 p-3 text-left hover:bg-[#F5F7FA]"
                  >
                    <Avatar src={dev.avatarUrl} name={dev.displayName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-[#111318] truncate">{dev.displayName}</div>
                      <div className="text-xs text-[#697386] truncate">
                        @{dev.username} {dev.specialisation ? `· ${dev.specialisation}` : ''}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create Group Conversation */}
      {showNewGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/40 p-4">
          <form
            onSubmit={createGroupConversation}
            className="bg-white border border-[#E5E7EB] rounded-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#111318]">Create Group Conversation</h3>
              <button type="button" onClick={() => setShowNewGroup(false)} className="text-[#697386]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#111318] mb-1">Group Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Lagos TypeScript Study Circle"
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#1877F2]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#111318] mb-1">
                Add Active Members ({selectedGroupIds.length} selected)
              </label>
              <input
                type="text"
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Search active developers..."
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#1877F2] mb-2"
              />
              <div className="max-h-52 overflow-y-auto divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-lg">
                {memberResults.map((dev) => {
                  const checked = selectedGroupIds.includes(dev.userId);
                  return (
                    <label
                      key={dev.userId}
                      className="flex items-center gap-3 p-2.5 hover:bg-[#F5F7FA] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedGroupIds((prev) =>
                            checked ? prev.filter((id) => id !== dev.userId) : [...prev, dev.userId],
                          )
                        }
                        className="rounded border-[#E5E7EB] text-[#1877F2]"
                      />
                      <Avatar src={dev.avatarUrl} name={dev.displayName} size="xs" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-[#111318] truncate">{dev.displayName}</div>
                        <div className="text-xs text-[#697386] truncate">@{dev.username}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewGroup(false)}
                className="px-4 py-2 text-sm font-medium text-[#111318] bg-[#F5F7FA] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
              >
                Create Group
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Group / Project Participants */}
      {showParticipants && activeConv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/40 p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#111318]">
                Participants ({members.length})
              </h3>
              <button type="button" onClick={() => setShowParticipants(false)} className="text-[#697386]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-60 overflow-y-auto divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-lg">
              {members.map((m) => (
                <div key={m.user_id} className="flex items-center justify-between gap-2 p-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={m.avatar_url} name={m.display_name} size="xs" />
                    <div className="min-w-0">
                      <Link
                        to={`/app/developers/${m.username}`}
                        className="text-sm font-medium text-[#111318] hover:underline truncate block"
                      >
                        {m.display_name}
                      </Link>
                      {m.is_admin === 1 && (
                        <span className="text-[11px] font-medium text-[#F27A21]">Group Admin</span>
                      )}
                    </div>
                  </div>
                  {activeConv.type === 'group' && myMembership?.is_admin === 1 && m.user_id !== user?.id && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleGroupAdmin(m)}
                        className="text-xs px-2 py-1 rounded border border-[#E5E7EB] text-[#111318] hover:bg-[#F5F7FA]"
                      >
                        {m.is_admin ? 'Demote' : 'Make Admin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveGroupMember(m.user_id)}
                        className="p-1 text-[#DC2626] hover:bg-[#FEF2F2] rounded"
                        title="Remove member"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {activeConv.type === 'group' && myMembership?.is_admin === 1 && (
              <div className="pt-2 border-t border-[#E5E7EB] space-y-2">
                <label className="block text-xs font-medium text-[#111318]">Add Active Member</label>
                <input
                  type="text"
                  value={memberQuery}
                  onChange={(e) => setMemberQuery(e.target.value)}
                  placeholder="Search member to add..."
                  className="w-full px-3 py-1.5 text-sm border border-[#E5E7EB] rounded-lg"
                />
                <div className="max-h-32 overflow-y-auto divide-y divide-[#E5E7EB]">
                  {memberResults
                    .filter((d) => !members.some((m) => m.user_id === d.userId))
                    .slice(0, 5)
                    .map((d) => (
                      <div key={d.userId} className="flex items-center justify-between py-1.5">
                        <span className="text-xs text-[#111318] truncate">{d.displayName}</span>
                        <button
                          type="button"
                          onClick={() => handleAddGroupMember(d.userId)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#1877F2] hover:underline"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {activeConv.type === 'group' && (
              <div className="pt-2 border-t border-[#E5E7EB] flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => setConfirmLeaveGroup(true)}
                  className="text-xs font-medium text-[#DC2626] hover:underline"
                >
                  Leave Group
                </button>
                <button
                  type="button"
                  onClick={() => setShowParticipants(false)}
                  className="px-3 py-1.5 text-xs font-medium bg-[#F5F7FA] rounded-lg"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Report Message */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/40 p-4">
          <form
            onSubmit={handleReportMessage}
            className="bg-white border border-[#E5E7EB] rounded-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 shadow-xl space-y-4"
          >
            <h3 className="text-base font-semibold text-[#111318]">Report Inappropriate Message</h3>
            <p className="text-xs text-[#697386]">
              Only reported messages can be reviewed by safety administrators, and every review is logged.
            </p>
            <div>
              <label className="block text-xs font-medium text-[#111318] mb-1">Reason</label>
              <select
                required
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              >
                <option value="">Select a reason</option>
                <option value="Harassment or abusive conduct">Harassment or abusive conduct</option>
                <option value="Spam or unsolicited promotion">Spam or unsolicited promotion</option>
                <option value="Security risk or malicious link">Security risk or malicious link</option>
                <option value="Other community guideline violation">Other community guideline violation</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#111318] mb-1">Additional details</label>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="px-4 py-2 text-sm font-medium bg-[#F5F7FA] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-[#DC2626] rounded-lg"
              >
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmBlockPeer)}
        title={`Block ${confirmBlockPeer?.display_name || 'user'}?`}
        description="They will no longer be able to send you direct messages or view you in developer discovery."
        confirmLabel="Block User"
        danger
        onConfirm={handleBlockPeer}
        onCancel={() => setConfirmBlockPeer(null)}
      />

      <ConfirmDialog
        open={confirmLeaveGroup}
        title="Leave group conversation?"
        description="You will lose access to this group conversation unless an administrator adds you back."
        confirmLabel="Leave Group"
        danger
        onConfirm={() => {
          if (user?.id) void handleRemoveGroupMember(user.id);
        }}
        onCancel={() => setConfirmLeaveGroup(false)}
      />
    </AppLayout>
  );
}
