import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Bookmark,
  CheckCircle2,
  Code2,
  ExternalLink,
  Flag,
  MessageSquare,
  Plus,
  Search,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { apiFetch, ApiError, fileToBase64Image } from '../client/api';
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
import { PROJECT_CATEGORIES } from '../shared/types';

// ==================== COMMUNITY DISCUSSIONS ====================

interface DiscussionCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
}

interface DiscussionItem {
  id: string;
  title: string;
  body: string;
  category_id: string;
  category_name: string;
  author_id: string;
  author_username: string;
  author_name: string;
  author_avatar: string | null;
  author_specialisation: string;
  tags: string[];
  reaction_count: number;
  comment_count: number;
  hasReacted: boolean;
  isBookmarked: boolean;
  isHidden: boolean;
  created_at: string;
}

interface DiscussionComment {
  id: string;
  discussion_id: string;
  author_id: string;
  parent_comment_id: string | null;
  body: string;
  author_username: string;
  author_name: string;
  author_avatar: string | null;
  author_specialisation: string;
  is_hidden: number;
  created_at: string;
}

export function DiscussionsListPage() {
  const { user } = useAuth();
  const isStaff = Boolean(user && ['moderator', 'admin', 'super_admin'].includes(user.role));

  const [categories, setCategories] = useState<DiscussionCategory[]>([]);
  const [discussions, setDiscussions] = useState<DiscussionItem[]>([]);
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [sort, setSort] = useState<'recent' | 'popular'>('recent');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<{ categories: DiscussionCategory[] }>('/api/discussions/categories')
      .then((d) => setCategories(d.categories))
      .catch(() => {});
  }, []);

  const loadDiscussions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '12',
        sort,
      });
      if (q.trim()) qs.set('q', q.trim());
      if (categoryId) qs.set('categoryId', categoryId);
      if (bookmarkedOnly) qs.set('bookmarkedOnly', 'true');

      const data = await apiFetch<{
        discussions: DiscussionItem[];
        pagination: { totalPages: number };
      }>(`/api/discussions?${qs.toString()}`);
      setDiscussions(data.discussions);
      setTotalPages(data.pagination.totalPages);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load discussions.');
    } finally {
      setLoading(false);
    }
  }, [bookmarkedOnly, categoryId, page, q, sort]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadDiscussions(), 180);
    return () => window.clearTimeout(t);
  }, [loadDiscussions]);

  const toggleReact = async (id: string) => {
    try {
      const res = await apiFetch<{ reacted: boolean }>(`/api/discussions/${id}/react`, { method: 'POST' });
      setDiscussions((prev) =>
        prev.map((d) =>
          d.id === id
            ? {
                ...d,
                hasReacted: res.reacted,
                reaction_count: d.reaction_count + (res.reacted ? 1 : -1),
              }
            : d,
        ),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to react.');
    }
  };

  const toggleBookmark = async (id: string) => {
    try {
      const res = await apiFetch<{ bookmarked: boolean }>(`/api/discussions/${id}/bookmark`, {
        method: 'POST',
      });
      setDiscussions((prev) =>
        prev.map((d) => (d.id === id ? { ...d, isBookmarked: res.bookmarked } : d)),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update bookmark.');
    }
  };

  const handleModerate = async (id: string, action: 'hide' | 'restore') => {
    try {
      await apiFetch('/api/moderation/action', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'discussion',
          targetId: id,
          action,
          reason: `Moderator quick ${action} from discussion board`,
        }),
      });
      await loadDiscussions();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Moderation action failed.');
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">Community Discussions</h1>
            <p className="text-sm text-[#697386]">
              Share architecture ideas, ask technical questions, and learn from engineers across DEVBUILD.
            </p>
          </div>
          <Link
            to="/app/discussions/create"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg whitespace-nowrap self-start"
          >
            <Plus className="w-4 h-4" />
            <span>Start Discussion</span>
          </Link>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        {/* Search & Filters */}
        <Card className="p-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-[#697386] absolute left-3 top-2.5" />
              <input
                type="text"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Search discussions, tags, or topics..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#1877F2]"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as 'recent' | 'popular')}
                className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
              >
                <option value="recent">Most Recent</option>
                <option value="popular">Most Popular</option>
              </select>
            </div>
            <div className="md:col-span-2 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setBookmarkedOnly((b) => !b);
                  setPage(1);
                }}
                className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border transition-colors ${
                  bookmarkedOnly
                    ? 'bg-[#1877F2]/10 border-[#1877F2] text-[#1877F2]'
                    : 'border-[#E5E7EB] text-[#697386] hover:bg-[#F5F7FA]'
                }`}
              >
                <Bookmark className="w-4 h-4" />
                <span>Saved</span>
              </button>
            </div>
          </div>
        </Card>

        {/* Discussion List */}
        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : discussions.length === 0 ? (
          <EmptyState
            title="No discussions match your filters"
            description="Try selecting a different category or start a new technical conversation."
            action={
              <Link
                to="/app/discussions/create"
                className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
              >
                Start Discussion
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {discussions.map((d) => (
              <Card key={d.id} className="p-5 hover:border-[#1877F2]/40 transition-colors">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                      <StatusLabel tone="blue">{d.category_name}</StatusLabel>
                      {d.isHidden && <StatusLabel tone="red">Hidden by Moderator</StatusLabel>}
                      <span className="text-[#697386]">·</span>
                      <span className="text-[#697386]">{formatRelativeDate(d.created_at)}</span>
                    </div>

                    <Link
                      to={`/app/discussions/${d.id}`}
                      className="block text-lg font-semibold text-[#111318] hover:text-[#1877F2] transition-colors"
                    >
                      {d.title}
                    </Link>

                    <p className="text-sm text-[#697386] line-clamp-2">{d.body}</p>

                    {d.tags.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        {d.tags.slice(0, 4).map((tag) => (
                          <span key={tag} className="text-xs text-[#697386] bg-[#F5F7FA] px-2 py-0.5 rounded">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
                      <Link
                        to={`/app/developers/${d.author_username}`}
                        className="flex items-center gap-2 text-xs text-[#111318] hover:underline"
                      >
                        <Avatar src={d.author_avatar} name={d.author_name} size="xs" />
                        <span className="font-medium">{d.author_name}</span>
                        {d.author_specialisation && (
                          <span className="text-[#697386]">· {d.author_specialisation}</span>
                        )}
                      </Link>

                      <div className="flex items-center gap-4 text-xs text-[#697386]">
                        <button
                          type="button"
                          onClick={() => toggleReact(d.id)}
                          className={`inline-flex items-center gap-1 font-medium transition-colors ${
                            d.hasReacted ? 'text-[#1877F2]' : 'hover:text-[#111318]'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          <span className="tabular-nums">{d.reaction_count}</span>
                        </button>
                        <Link
                          to={`/app/discussions/${d.id}`}
                          className="inline-flex items-center gap-1 hover:text-[#111318]"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span className="tabular-nums">{d.comment_count}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => toggleBookmark(d.id)}
                          className={`inline-flex items-center gap-1 ${
                            d.isBookmarked ? 'text-[#F27A21]' : 'hover:text-[#111318]'
                          }`}
                          aria-label="Bookmark discussion"
                        >
                          <Bookmark className="w-3.5 h-3.5" />
                        </button>
                        {isStaff && (
                          <button
                            type="button"
                            onClick={() => handleModerate(d.id, d.isHidden ? 'restore' : 'hide')}
                            className="text-xs font-medium text-[#F27A21] hover:underline"
                          >
                            {d.isHidden ? 'Restore' : 'Hide'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            ))}

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3.5 py-2 text-sm font-medium bg-white border border-[#E5E7EB] rounded-lg disabled:opacity-40"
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
                  className="px-3.5 py-2 text-sm font-medium bg-white border border-[#E5E7EB] rounded-lg disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  );
}

export function CreateDiscussionPage() {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<DiscussionCategory[]>([]);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [body, setBody] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<{ categories: DiscussionCategory[] }>('/api/discussions/categories')
      .then((d) => {
        setCategories(d.categories);
        if (d.categories.length > 0) setCategoryId(d.categories[0].id);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8);
      const res = await apiFetch<{ id: string }>('/api/discussions', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), categoryId, body: body.trim(), tags }),
      });
      navigate(`/app/discussions/${res.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to publish discussion.');
      setSubmitting(false);
    }
  };

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">Start a Discussion</h1>
            <p className="text-sm text-[#697386]">
              Publish a technical question, project idea, or architecture trade-off for community input.
            </p>
          </div>
          <Link to="/app/discussions" className="text-sm font-medium text-[#697386] hover:text-[#111318]">
            Cancel
          </Link>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        <Card className="p-6">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-[#111318] mb-1.5">Title</label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={180}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Structuring WebSocket state sync for collaborative project tasks"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#1877F2]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#111318] mb-1.5">Category</label>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#111318] mb-1.5">Discussion Details</label>
              <textarea
                required
                minLength={10}
                rows={7}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Explain the context, what you have explored, and what kind of feedback would help most..."
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#1877F2]"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#111318] mb-1.5">
                Tags (comma separated, up to 8)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="typescript, websockets, architecture"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#1877F2]"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Link
                to="/app/discussions"
                className="px-4 py-2.5 text-sm font-medium text-[#111318] bg-[#F5F7FA] rounded-lg"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] disabled:opacity-50 rounded-lg"
              >
                {submitting ? 'Publishing...' : 'Publish Discussion'}
              </button>
            </div>
          </form>
        </Card>
      </div>
    </AppLayout>
  );
}

export function DiscussionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isStaff = Boolean(user && ['moderator', 'admin', 'super_admin'].includes(user.role));

  const [discussion, setDiscussion] = useState<DiscussionItem | null>(null);
  const [comments, setComments] = useState<DiscussionComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [commentBody, setCommentBody] = useState('');
  const [replyTarget, setReplyTarget] = useState<DiscussionComment | null>(null);
  const [reportTarget, setReportTarget] = useState<{ type: 'discussion' | 'comment'; id: string } | null>(null);
  const [reportReason, setReportReason] = useState('');

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = await apiFetch<{ discussion: DiscussionItem; comments: DiscussionComment[] }>(
        `/api/discussions/${id}`,
      );
      setDiscussion(data.discussion);
      setComments(data.comments);
      setEditTitle(data.discussion.title);
      setEditBody(data.discussion.body);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load discussion.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleReact = async () => {
    if (!discussion) return;
    const res = await apiFetch<{ reacted: boolean }>(`/api/discussions/${discussion.id}/react`, {
      method: 'POST',
    });
    setDiscussion((d) =>
      d
        ? {
            ...d,
            hasReacted: res.reacted,
            reaction_count: d.reaction_count + (res.reacted ? 1 : -1),
          }
        : null,
    );
  };

  const handleBookmark = async () => {
    if (!discussion) return;
    const res = await apiFetch<{ bookmarked: boolean }>(`/api/discussions/${discussion.id}/bookmark`, {
      method: 'POST',
    });
    setDiscussion((d) => (d ? { ...d, isBookmarked: res.bookmarked } : null));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discussion) return;
    try {
      await apiFetch(`/api/discussions/${discussion.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: editTitle.trim(), body: editBody.trim() }),
      });
      setEditing(false);
      setSuccess('Discussion updated.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update discussion.');
    }
  };

  const handleDelete = async () => {
    if (!discussion) return;
    try {
      await apiFetch(`/api/discussions/${discussion.id}`, { method: 'DELETE' });
      navigate('/app/discussions');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete discussion.');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discussion || commentBody.trim().length < 2) return;
    try {
      await apiFetch(`/api/discussions/${discussion.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          body: commentBody.trim(),
          parentCommentId: replyTarget?.id || null,
        }),
      });
      setCommentBody('');
      setReplyTarget(null);
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to post comment.');
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget || !reportReason.trim()) return;
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: reportTarget.type,
          targetId: reportTarget.id,
          reason: reportReason.trim(),
        }),
      });
      setReportTarget(null);
      setReportReason('');
      setSuccess('Report submitted to community moderators.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to submit report.');
    }
  };

  const topLevelComments = comments.filter((c) => !c.parent_comment_id);
  const repliesByParent = comments.reduce<Record<string, DiscussionComment[]>>((acc, c) => {
    if (c.parent_comment_id) {
      acc[c.parent_comment_id] = acc[c.parent_comment_id] || [];
      acc[c.parent_comment_id].push(c);
    }
    return acc;
  }, {});

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <Link to="/app/discussions" className="inline-flex text-sm font-medium text-[#1877F2] hover:underline">
          ← Back to Community Discussions
        </Link>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : !discussion ? (
          <EmptyState title="Discussion not found" description="It may have been removed by its author or moderators." />
        ) : (
          <>
            <Card className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <StatusLabel tone="blue">{discussion.category_name}</StatusLabel>
                  {discussion.isHidden && <StatusLabel tone="red">Hidden</StatusLabel>}
                  <span className="text-[#697386]">{formatRelativeDate(discussion.created_at)}</span>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  {(discussion.author_id === user?.id || isStaff) && (
                    <>
                      {discussion.author_id === user?.id && (
                        <button
                          type="button"
                          onClick={() => setEditing((v) => !v)}
                          className="font-medium text-[#1877F2] hover:underline"
                        >
                          {editing ? 'Cancel Edit' : 'Edit'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="font-medium text-[#DC2626] hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setReportTarget({ type: 'discussion', id: discussion.id })}
                    className="text-[#697386] hover:text-[#DC2626] inline-flex items-center gap-1"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Report</span>
                  </button>
                </div>
              </div>

              {editing ? (
                <form onSubmit={handleSaveEdit} className="space-y-3">
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 text-base font-semibold border border-[#E5E7EB] rounded-lg"
                  />
                  <textarea
                    required
                    rows={6}
                    value={editBody}
                    onChange={(e) => setEditBody(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="submit"
                      className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
                    >
                      Save Changes
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <h1 className="text-2xl font-bold text-[#111318]">{discussion.title}</h1>
                  <div className="text-sm text-[#111318] whitespace-pre-wrap leading-relaxed">
                    {discussion.body}
                  </div>
                  {discussion.tags.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {discussion.tags.map((t) => (
                        <span key={t} className="text-xs text-[#697386] bg-[#F5F7FA] px-2.5 py-1 rounded">
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}

              <div className="pt-4 border-t border-[#E5E7EB] flex flex-wrap items-center justify-between gap-4">
                <Link to={`/app/developers/${discussion.author_username}`} className="flex items-center gap-2.5">
                  <Avatar src={discussion.author_avatar} name={discussion.author_name} size="sm" />
                  <div>
                    <div className="text-sm font-semibold text-[#111318]">{discussion.author_name}</div>
                    <div className="text-xs text-[#697386]">{discussion.author_specialisation}</div>
                  </div>
                </Link>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleReact}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                      discussion.hasReacted
                        ? 'bg-[#1877F2]/10 border-[#1877F2] text-[#1877F2]'
                        : 'border-[#E5E7EB] text-[#697386] hover:bg-[#F5F7FA]'
                    }`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span className="tabular-nums">Helpful ({discussion.reaction_count})</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBookmark}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                      discussion.isBookmarked
                        ? 'bg-[#F27A21]/10 border-[#F27A21] text-[#F27A21]'
                        : 'border-[#E5E7EB] text-[#697386] hover:bg-[#F5F7FA]'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>{discussion.isBookmarked ? 'Saved' : 'Save'}</span>
                  </button>
                </div>
              </div>
            </Card>

            {/* Comments Section */}
            <Card className="p-6 space-y-5">
              <h2 className="text-base font-semibold text-[#111318] tabular-nums">
                Responses ({comments.length})
              </h2>

              <form onSubmit={handleAddComment} className="space-y-3">
                {replyTarget && (
                  <div className="flex items-center justify-between px-3 py-2 bg-[#F5F7FA] rounded-lg text-xs text-[#697386]">
                    <span>
                      Replying to <strong className="text-[#111318]">{replyTarget.author_name}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyTarget(null)}
                      className="text-[#1877F2] font-medium"
                    >
                      Cancel reply
                    </button>
                  </div>
                )}
                <textarea
                  rows={3}
                  required
                  minLength={2}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Share a constructive response..."
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#1877F2]"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
                  >
                    Post Comment
                  </button>
                </div>
              </form>

              <div className="divide-y divide-[#E5E7EB]">
                {topLevelComments.map((c) => (
                  <div key={c.id} className="py-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar src={c.author_avatar} name={c.author_name} size="sm" />
                        <div>
                          <Link
                            to={`/app/developers/${c.author_username}`}
                            className="text-sm font-semibold text-[#111318] hover:underline"
                          >
                            {c.author_name}
                          </Link>
                          <div className="text-xs text-[#697386]">{formatRelativeDate(c.created_at)}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-[#697386]">
                        <button
                          type="button"
                          onClick={() => setReplyTarget(c)}
                          className="hover:text-[#1877F2] font-medium"
                        >
                          Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => setReportTarget({ type: 'comment', id: c.id })}
                          className="hover:text-[#DC2626]"
                        >
                          Report
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-[#111318] whitespace-pre-wrap pl-10">{c.body}</p>

                    {(repliesByParent[c.id] || []).length > 0 && (
                      <div className="ml-10 pl-4 border-l-2 border-[#E5E7EB] space-y-3">
                        {repliesByParent[c.id].map((r) => (
                          <div key={r.id} className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Avatar src={r.author_avatar} name={r.author_name} size="xs" />
                                <Link
                                  to={`/app/developers/${r.author_username}`}
                                  className="text-xs font-semibold text-[#111318] hover:underline"
                                >
                                  {r.author_name}
                                </Link>
                                <span className="text-[11px] text-[#697386]">
                                  {formatRelativeDate(r.created_at)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setReportTarget({ type: 'comment', id: r.id })}
                                className="text-[11px] text-[#697386] hover:text-[#DC2626]"
                              >
                                Report
                              </button>
                            </div>
                            <p className="text-sm text-[#111318] whitespace-pre-wrap">{r.body}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          </>
        )}
      </div>

      {reportTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/40 p-4">
          <form
            onSubmit={handleReport}
            className="bg-white border border-[#E5E7EB] rounded-xl max-w-md w-full p-5 shadow-xl space-y-4"
          >
            <h3 className="text-base font-semibold text-[#111318]">Report Content</h3>
            <input
              type="text"
              required
              minLength={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Reason for reporting..."
              className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
            />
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
        open={confirmDelete}
        title="Delete discussion?"
        description="This action permanently removes your discussion from the community feed."
        confirmLabel="Delete Discussion"
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </AppLayout>
  );
}

// ==================== CODE REVIEWS & PEER LEARNING ====================

interface CodeReviewSummary {
  id: string;
  author_id: string;
  author_username: string;
  author_name: string;
  author_avatar: string | null;
  project_id: string | null;
  project_title: string | null;
  project_slug: string | null;
  title: string;
  repository_url: string;
  pull_request_url: string;
  code_references: string;
  description: string;
  feedback_areas: string;
  status: 'open' | 'in_review' | 'resolved';
  comment_count: number;
  created_at: string;
}

interface CodeReviewComment {
  id: string;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  line_reference: string;
  body: string;
  created_at: string;
}

export function CodeReviewsPage() {
  const { user } = useAuth();
  const [reviews, setReviews] = useState<CodeReviewSummary[]>([]);
  const [teams, setTeams] = useState<Array<{ id: string; title: string }>>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [repositoryUrl, setRepositoryUrl] = useState('');
  const [pullRequestUrl, setPullRequestUrl] = useState('');
  const [codeReferences, setCodeReferences] = useState('');
  const [description, setDescription] = useState('');
  const [feedbackAreas, setFeedbackAreas] = useState('');
  const [projectId, setProjectId] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CodeReviewSummary | null>(null);
  const [comments, setComments] = useState<CodeReviewComment[]>([]);
  const [commentBody, setCommentBody] = useState('');
  const [lineRef, setLineRef] = useState('');

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : '';
      const data = await apiFetch<{ reviews: CodeReviewSummary[] }>(`/api/code-reviews${qs}`);
      setReviews(data.reviews);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load code reviews.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadReviews();
    void apiFetch<{
      createdProjects: Array<{ id: string; title: string }>;
      joinedProjects: Array<{ id: string; title: string }>;
    }>('/api/teams')
      .then((d) => {
        const merged = [...(d.createdProjects || []), ...(d.joinedProjects || [])];
        const unique = Array.from(new Map(merged.map((p) => [p.id, p])).values());
        setTeams(unique);
      })
      .catch(() => {});
  }, [loadReviews]);

  const loadDetail = async (id: string) => {
    setSelectedId(id);
    try {
      const data = await apiFetch<{ review: CodeReviewSummary; comments: CodeReviewComment[] }>(
        `/api/code-reviews/${id}`,
      );
      setDetail(data.review);
      setComments(data.comments);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load review details.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ id: string }>('/api/code-reviews', {
        method: 'POST',
        body: JSON.stringify({
          title,
          repositoryUrl,
          pullRequestUrl,
          codeReferences,
          description,
          feedbackAreas,
          projectId: projectId || null,
        }),
      });
      setShowCreate(false);
      setTitle('');
      setRepositoryUrl('');
      setPullRequestUrl('');
      setCodeReferences('');
      setDescription('');
      setFeedbackAreas('');
      setProjectId('');
      setSuccess('Code review request submitted.');
      await loadReviews();
      await loadDetail(res.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit review request.');
    }
  };

  const handlePostFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || commentBody.trim().length < 4) return;
    try {
      await apiFetch(`/api/code-reviews/${selectedId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: commentBody.trim(), lineReference: lineRef.trim() }),
      });
      setCommentBody('');
      setLineRef('');
      await loadDetail(selectedId);
      await loadReviews();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to post feedback.');
    }
  };

  const handleUpdateStatus = async (status: 'open' | 'in_review' | 'resolved') => {
    if (!selectedId) return;
    try {
      await apiFetch(`/api/code-reviews/${selectedId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadDetail(selectedId);
      await loadReviews();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update status.');
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">Peer Code Reviews</h1>
            <p className="text-sm text-[#697386]">
              Request structured peer feedback on pull requests, architecture decisions, and repository changes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg whitespace-nowrap self-start"
          >
            <Plus className="w-4 h-4" />
            <span>Request Code Review</span>
          </button>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        {showCreate && (
          <Card className="p-6">
            <h2 className="text-base font-semibold text-[#111318] mb-4">Submit Code Review Request</h2>
            <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#111318] mb-1">Review Title</label>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Review RBAC middleware and session rotation PR"
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111318] mb-1">GitHub Repository URL</label>
                <input
                  type="url"
                  required
                  value={repositoryUrl}
                  onChange={(e) => setRepositoryUrl(e.target.value)}
                  placeholder="https://github.com/org/repo"
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111318] mb-1">Pull Request URL (optional)</label>
                <input
                  type="url"
                  value={pullRequestUrl}
                  onChange={(e) => setPullRequestUrl(e.target.value)}
                  placeholder="https://github.com/org/repo/pull/42"
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111318] mb-1">Relevant Code References</label>
                <input
                  type="text"
                  value={codeReferences}
                  onChange={(e) => setCodeReferences(e.target.value)}
                  placeholder="e.g. src/middleware/auth.ts:14-88"
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111318] mb-1">Linked Project (optional)</label>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                >
                  <option value="">Independent submission</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#111318] mb-1">Problem / Implementation Summary</label>
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#111318] mb-1">Specific Areas Needing Feedback</label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={feedbackAreas}
                  onChange={(e) => setFeedbackAreas(e.target.value)}
                  placeholder="e.g. Error handling, SQL query efficiency, edge cases"
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
              </div>
              <div className="md:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-sm font-medium bg-[#F5F7FA] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
                >
                  Submit Request
                </button>
              </div>
            </form>
          </Card>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap gap-2">
          {[
            { key: '', label: 'All Requests' },
            { key: 'open', label: 'Open' },
            { key: 'in_review', label: 'In Review' },
            { key: 'resolved', label: 'Resolved' },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setStatusFilter(item.key)}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                statusFilter === item.key
                  ? 'bg-[#1877F2] border-[#1877F2] text-white'
                  : 'bg-white border-[#E5E7EB] text-[#697386] hover:text-[#111318]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            {loading ? (
              <LoadingSkeleton rows={3} />
            ) : reviews.length === 0 ? (
              <EmptyState
                title="No code review requests"
                description="Submit a GitHub repository or PR URL to receive constructive feedback from peers."
              />
            ) : (
              reviews.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => loadDetail(r.id)}
                  className={`w-full text-left bg-white border rounded-xl p-4 transition-colors ${
                    selectedId === r.id ? 'border-[#1877F2] ring-1 ring-[#1877F2]' : 'border-[#E5E7EB] hover:border-[#1877F2]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <StatusLabel
                      tone={r.status === 'resolved' ? 'green' : r.status === 'in_review' ? 'orange' : 'blue'}
                    >
                      {r.status.replace('_', ' ').toUpperCase()}
                    </StatusLabel>
                    <span className="text-[#697386]">{formatRelativeDate(r.created_at)}</span>
                  </div>
                  <div className="mt-1.5 font-semibold text-sm text-[#111318]">{r.title}</div>
                  {r.project_title && (
                    <div className="mt-1 text-xs text-[#1877F2]">{r.project_title}</div>
                  )}
                  <div className="mt-3 flex items-center justify-between text-xs text-[#697386]">
                    <span>By {r.author_name}</span>
                    <span className="tabular-nums">{r.comment_count} feedback notes</span>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="lg:col-span-7">
            {!detail ? (
              <Card className="p-8 text-center">
                <Code2 className="w-8 h-8 text-[#1877F2]/40 mx-auto mb-2" />
                <p className="text-sm text-[#697386]">
                  Select a code review request to inspect links, file references, and peer comments.
                </p>
              </Card>
            ) : (
              <Card className="p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <StatusLabel
                        tone={detail.status === 'resolved' ? 'green' : detail.status === 'in_review' ? 'orange' : 'blue'}
                      >
                        {detail.status.replace('_', ' ').toUpperCase()}
                      </StatusLabel>
                      <span className="text-[#697386]">Submitted {formatRelativeDate(detail.created_at)}</span>
                    </div>
                    <h2 className="mt-1 text-xl font-bold text-[#111318]">{detail.title}</h2>
                  </div>

                  {(detail.author_id === user?.id ||
                    ['admin', 'super_admin', 'moderator'].includes(user?.role || '')) && (
                    <select
                      value={detail.status}
                      onChange={(e) => handleUpdateStatus(e.target.value as 'open' | 'in_review' | 'resolved')}
                      className="px-3 py-1.5 text-xs font-medium border border-[#E5E7EB] rounded-lg bg-white"
                    >
                      <option value="open">Open</option>
                      <option value="in_review">In Review</option>
                      <option value="resolved">Resolved</option>
                    </select>
                  )}
                </div>

                <div className="flex flex-wrap gap-3 text-xs">
                  <a
                    href={detail.repository_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E5E7EB] text-[#111318] hover:border-[#1877F2]"
                  >
                    <span>Repository</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  {detail.pull_request_url && (
                    <a
                      href={detail.pull_request_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E5E7EB] text-[#1877F2] hover:bg-[#1877F2]/5"
                    >
                      <span>Pull Request</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {detail.code_references && (
                    <span className="px-3 py-1.5 rounded-lg bg-[#F5F7FA] font-mono text-[#111318]">
                      {detail.code_references}
                    </span>
                  )}
                </div>

                <div className="space-y-3 text-sm">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#697386] mb-1">
                      Context &amp; Implementation
                    </div>
                    <p className="text-[#111318] whitespace-pre-wrap">{detail.description}</p>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#697386] mb-1">
                      Feedback Requested On
                    </div>
                    <p className="text-[#111318]">{detail.feedback_areas}</p>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#E5E7EB] space-y-4">
                  <h3 className="text-sm font-semibold text-[#111318]">
                    Review Feedback ({comments.length})
                  </h3>

                  <div className="space-y-3">
                    {comments.map((c) => (
                      <div key={c.id} className="p-3.5 rounded-lg bg-[#F5F7FA] space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <Avatar src={c.author_avatar} name={c.author_name} size="xs" />
                            <Link
                              to={`/app/developers/${c.author_username}`}
                              className="font-semibold text-[#111318] hover:underline"
                            >
                              {c.author_name}
                            </Link>
                          </div>
                          <span className="text-[#697386]">{formatRelativeDate(c.created_at)}</span>
                        </div>
                        {c.line_reference && (
                          <div className="text-xs font-mono text-[#1877F2]">{c.line_reference}</div>
                        )}
                        <p className="text-sm text-[#111318] whitespace-pre-wrap">{c.body}</p>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handlePostFeedback} className="space-y-2.5 pt-2">
                    <input
                      type="text"
                      value={lineRef}
                      onChange={(e) => setLineRef(e.target.value)}
                      placeholder="Optional file/line reference (e.g. auth.ts:42)"
                      className="w-full px-3 py-2 text-xs font-mono border border-[#E5E7EB] rounded-lg"
                    />
                    <textarea
                      required
                      minLength={4}
                      rows={3}
                      value={commentBody}
                      onChange={(e) => setCommentBody(e.target.value)}
                      placeholder="Provide constructive architectural or code-level feedback..."
                      className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg"
                      >
                        Post Feedback
                      </button>
                    </div>
                  </form>
                </div>
              </Card>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}

// ==================== MEMBER SHOWCASE SUBMISSIONS ====================

interface ShowcaseSubmission {
  id: string;
  slug: string;
  title: string;
  category: string;
  status: 'pending' | 'approved' | 'rejected';
  review_note: string;
  completion_date: string;
  created_at: string;
}

interface PublicShowcaseEntry {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  techStack: string[];
  images: string[];
  isFeatured: boolean;
  completionDate: string;
}

export function MemberShowcasePage() {
  const { user } = useAuth();
  const [submissions, setSubmissions] = useState<ShowcaseSubmission[]>([]);
  const [published, setPublished] = useState<PublicShowcaseEntry[]>([]);
  const [teams, setTeams] = useState<Array<{ id: string; title: string; category: string }>>([]);
  const [showForm, setShowForm] = useState(false);

  const [projectId, setProjectId] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(PROJECT_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [problemSolved, setProblemSolved] = useState('');
  const [techStackInput, setTechStackInput] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [completionDate, setCompletionDate] = useState(new Date().toISOString().slice(0, 10));
  const [images, setImages] = useState<string[]>([]);
  const [contributors, setContributors] = useState<Array<{ displayName: string; contributionRole: string }>>([
    { displayName: user?.profile?.displayName || '', contributionRole: 'Project Lead' },
  ]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [subRes, pubRes, teamRes] = await Promise.all([
        apiFetch<{ submissions: ShowcaseSubmission[] }>('/api/showcase/my-submissions'),
        apiFetch<{ entries: PublicShowcaseEntry[] }>('/api/public/showcase'),
        apiFetch<{
          createdProjects: Array<{ id: string; title: string; category: string }>;
          joinedProjects: Array<{ id: string; title: string; category: string }>;
        }>('/api/teams'),
      ]);
      setSubmissions(subRes.submissions);
      setPublished(pubRes.entries);
      const mergedTeams = [...(teamRes.createdProjects || []), ...(teamRes.joinedProjects || [])];
      const uniqueTeams = Array.from(new Map(mergedTeams.map((p) => [p.id, p])).values());
      setTeams(uniqueTeams);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load showcase data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const payload = await fileToBase64Image(file);
      const res = await apiFetch<{ url: string }>('/api/uploads/image', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setImages((prev) => [...prev.slice(0, 5), res.url]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to upload image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const techStack = techStackInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (techStack.length === 0) {
      setError('Specify at least one technology in the stack.');
      return;
    }
    try {
      await apiFetch('/api/showcase', {
        method: 'POST',
        body: JSON.stringify({
          projectId: projectId || null,
          title,
          category,
          description,
          problemSolved,
          techStack,
          images,
          githubUrl,
          liveUrl,
          completionDate,
          contributors: contributors.filter((c) => c.displayName.trim() && c.contributionRole.trim()),
        }),
      });
      setShowForm(false);
      setSuccess('Showcase submission sent for moderator review.');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit project to showcase.');
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#111318]">Project Showcase</h1>
            <p className="text-sm text-[#697386]">
              Submit completed team projects for review and browse approved DEVBUILD builds.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#1464CC] rounded-lg whitespace-nowrap self-start"
          >
            <Plus className="w-4 h-4" />
            <span>Submit Completed Project</span>
          </button>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />

        {showForm && (
          <Card className="p-6">
            <h2 className="text-base font-semibold text-[#111318] mb-4">Submit Project for Showcase Approval</h2>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#111318] mb-1">Project Team (optional)</label>
                <select
                  value={projectId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setProjectId(pid);
                    const found = teams.find((t) => t.id === pid);
                    if (found) {
                      setTitle(found.title);
                      setCategory(found.category);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                >
                  <option value="">Independent completed project</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111318] mb-1">Project Title</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111318] mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg bg-white"
                >
                  {PROJECT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111318] mb-1">Completion Date</label>
                <input
                  type="date"
                  required
                  value={completionDate}
                  onChange={(e) => setCompletionDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#111318] mb-1">Project Description</label>
                <textarea
                  required
                  minLength={20}
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[#111318] mb-1">Problem Solved</label>
                <textarea
                  required
                  minLength={10}
                  rows={2}
                  value={problemSolved}
                  onChange={(e) => setProblemSolved(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111318] mb-1">
                  Technology Stack (comma separated)
                </label>
                <input
                  type="text"
                  required
                  value={techStackInput}
                  onChange={(e) => setTechStackInput(e.target.value)}
                  placeholder="React, TypeScript, Express, PostgreSQL"
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111318] mb-1">Project Cover Screenshot</label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImageUpload}
                  className="w-full text-xs text-[#697386]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111318] mb-1">GitHub Repository URL</label>
                <input
                  type="url"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111318] mb-1">Live Application URL</label>
                <input
                  type="url"
                  value={liveUrl}
                  onChange={(e) => setLiveUrl(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E5E7EB] rounded-lg"
                />
              </div>

              <div className="md:col-span-2 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#111318]">
                    Approved Public Contributors &amp; Roles
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setContributors((prev) => [...prev, { displayName: '', contributionRole: '' }])
                    }
                    className="text-xs font-medium text-[#1877F2] hover:underline"
                  >
                    + Add Contributor
                  </button>
                </div>
                {contributors.map((c, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={c.displayName}
                      onChange={(e) =>
                        setContributors((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, displayName: e.target.value } : item)),
                        )
                      }
                      placeholder="Contributor display name"
                      className="px-3 py-1.5 text-sm border border-[#E5E7EB] rounded-lg"
                    />
                    <input
                      type="text"
                      required
                      value={c.contributionRole}
                      onChange={(e) =>
                        setContributors((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, contributionRole: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Contribution role"
                      className="px-3 py-1.5 text-sm border border-[#E5E7EB] rounded-lg"
                    />
                  </div>
                ))}
              </div>

              <div className="md:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-sm font-medium bg-[#F5F7FA] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#1877F2] rounded-lg"
                >
                  Submit for Review
                </button>
              </div>
            </form>
          </Card>
        )}

        {/* My Submissions */}
        {submissions.length > 0 && (
          <Card className="p-5 space-y-3">
            <h2 className="text-base font-semibold text-[#111318]">My Showcase Submissions</h2>
            <div className="divide-y divide-[#E5E7EB]">
              {submissions.map((s) => (
                <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-sm text-[#111318]">{s.title}</div>
                    <div className="text-xs text-[#697386]">
                      {s.category} · Completed {s.completion_date}
                    </div>
                    {s.review_note && <div className="text-xs text-[#697386] mt-0.5">Note: {s.review_note}</div>}
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusLabel
                      tone={s.status === 'approved' ? 'green' : s.status === 'rejected' ? 'red' : 'orange'}
                    >
                      {s.status.toUpperCase()}
                    </StatusLabel>
                    {s.status === 'approved' && (
                      <Link
                        to={`/showcase/${s.slug}`}
                        className="text-xs font-medium text-[#1877F2] hover:underline"
                      >
                        Shareable URL
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Approved Public Showcase */}
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-[#111318]">Published Showcase Gallery</h2>
          {loading ? (
            <LoadingSkeleton rows={3} />
          ) : published.length === 0 ? (
            <EmptyState
              title="No published showcase entries yet"
              description="Once moderators approve completed project submissions, they appear here with shareable URLs."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {published.map((entry) => (
                <Card key={entry.id} className="overflow-hidden flex flex-col">
                  {entry.images[0] && (
                    <img
                      src={entry.images[0]}
                      alt={entry.title}
                      className="w-full h-40 object-cover border-b border-[#E5E7EB]"
                    />
                  )}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <StatusLabel tone="blue">{entry.category}</StatusLabel>
                        {entry.isFeatured && (
                          <span className="inline-flex items-center gap-1 text-[#F27A21] font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Featured</span>
                          </span>
                        )}
                      </div>
                      <h3 className="font-semibold text-base text-[#111318]">{entry.title}</h3>
                      <p className="text-sm text-[#697386] line-clamp-3">{entry.description}</p>
                    </div>
                    <div className="pt-3 border-t border-[#E5E7EB] flex items-center justify-between text-xs">
                      <span className="text-[#697386] truncate">{entry.techStack.slice(0, 3).join(' · ')}</span>
                      <Link
                        to={`/showcase/${entry.slug}`}
                        className="font-semibold text-[#1877F2] hover:underline whitespace-nowrap"
                      >
                        View →
                      </Link>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
