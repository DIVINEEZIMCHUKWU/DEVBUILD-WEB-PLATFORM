import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, History, Plus, Trash2, X } from 'lucide-react';
import { AdminLayout } from '../components/Layouts';
import { apiFetch } from '../client/api';
import { useAuth } from '../client/AuthContext';
import { EmptyState, ErrorBanner, LoadingSkeleton, SuccessBanner, formatRelativeDate } from '../components/ui';

interface KbArticleRow {
  id: string;
  slug: string;
  title: string;
  category: string;
  content: string;
  status: 'draft' | 'published' | 'archived';
  version: number;
  version_count: number;
  updated_by_name: string | null;
  updated_at: string;
}

interface KbLogRow {
  id: string;
  question: string;
  answer_preview: string;
  was_unanswered: number;
  confidence: 'high' | 'low' | 'unanswered';
  source_type: 'kb' | 'live' | 'fallback';
  feedback: 'helpful' | 'unhelpful' | null;
  feedback_note: string;
  created_at: string;
}

interface KbVersionRow {
  id: string;
  version: number;
  title: string;
  category: string;
  content: string;
  status: string;
  editor_name: string | null;
  created_at: string;
}

const CATEGORIES = [
  'Identity & Overview',
  'Authentication & Onboarding',
  'Profiles & Roles',
  'Projects & Teams',
  'Workspaces',
  'GitHub Integration',
  'Showcase',
  'Communication',
  'Account & Safety',
  'Policies & Safety',
  'General',
];

export function AdminKnowledgePage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  const [tab, setTab] = useState<'articles' | 'logs'>('articles');
  const [articles, setArticles] = useState<KbArticleRow[]>([]);
  const [logs, setLogs] = useState<KbLogRow[]>([]);
  const [summary, setSummary] = useState({
    publishedCount: 0,
    draftCount: 0,
    totalQueries: 0,
    unansweredCount: 0,
    lowConfidenceCount: 0,
    unhelpfulCount: 0,
    helpfulCount: 0,
  });
  const [logFilter, setLogFilter] = useState<'all' | 'unanswered' | 'low' | 'unhelpful'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [editing, setEditing] = useState<KbArticleRow | 'new' | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState('Identity & Overview');
  const [formStatus, setFormStatus] = useState<'draft' | 'published' | 'archived'>('published');
  const [formContent, setFormContent] = useState('');
  const [saving, setSaving] = useState(false);

  const [versionModalTitle, setVersionModalTitle] = useState<string | null>(null);
  const [versions, setVersions] = useState<KbVersionRow[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{
        articles: KbArticleRow[];
        logs: KbLogRow[];
        summary: typeof summary;
      }>('/api/admin/knowledge');
      setArticles(data.articles);
      setLogs(data.logs);
      setSummary(data.summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load knowledge base.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openNewArticle = (prefillTitle = '') => {
    setEditing('new');
    setFormTitle(prefillTitle);
    setFormCategory('FAQ');
    setFormStatus('published');
    setFormContent('');
  };

  const openEditArticle = (art: KbArticleRow) => {
    setEditing(art);
    setFormTitle(art.title);
    setFormCategory(art.category);
    setFormStatus(art.status);
    setFormContent(art.content);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMsg(null);
    try {
      if (editing === 'new') {
        await apiFetch('/api/admin/knowledge', {
          method: 'POST',
          body: JSON.stringify({
            title: formTitle,
            category: formCategory,
            status: formStatus,
            content: formContent,
          }),
        });
        setMsg('Verified knowledge article created.');
      } else if (editing) {
        await apiFetch(`/api/admin/knowledge/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            title: formTitle,
            category: formCategory,
            status: formStatus,
            content: formContent,
          }),
        });
        setMsg('Article updated and version snapshot saved.');
      }
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save article.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (art: KbArticleRow) => {
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/api/admin/knowledge/${art.id}`, { method: 'DELETE' });
      setMsg(`Deleted "${art.title}".`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete article.');
    }
  };

  const openHistory = async (art: KbArticleRow) => {
    try {
      const res = await apiFetch<{ versions: KbVersionRow[] }>(`/api/admin/knowledge/${art.id}/versions`);
      setVersions(res.versions);
      setVersionModalTitle(art.title);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load version history.');
    }
  };

  const dismissLog = async (logId: string) => {
    try {
      await apiFetch(`/api/admin/knowledge/logs/${logId}`, { method: 'DELETE' });
      setLogs((prev) => prev.filter((l) => l.id !== logId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not dismiss query log.');
    }
  };

  const filteredLogs = logs.filter((l) => {
    if (logFilter === 'unanswered') return l.was_unanswered === 1;
    if (logFilter === 'low') return l.confidence === 'low';
    if (logFilter === 'unhelpful') return l.feedback === 'unhelpful';
    return true;
  });

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#E86C17]">AI Assistant Governance</p>
            <h1 className="mt-1 text-2xl font-bold text-[#0F141C]">Verified Knowledge Base</h1>
            <p className="text-sm text-[#5B6472] mt-0.5">
              Manage the exact verified articles used by the DEVBUILD Guide. Changes are versioned and audited.
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => openNewArticle()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              New Verified Article
            </button>
          )}
        </div>

        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <SuccessBanner message={msg} onDismiss={() => setMsg(null)} />

        {/* Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-4">
            <p className="text-xs text-[#5B6472]">Published Articles</p>
            <p className="mt-1 text-2xl font-bold text-[#0F141C] tabular-nums">{summary.publishedCount}</p>
          </div>
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-4">
            <p className="text-xs text-[#5B6472]">Unanswered Questions</p>
            <p className="mt-1 text-2xl font-bold text-[#E86C17] tabular-nums">{summary.unansweredCount}</p>
          </div>
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-4">
            <p className="text-xs text-[#5B6472]">Low Confidence</p>
            <p className="mt-1 text-2xl font-bold text-[#0F141C] tabular-nums">{summary.lowConfidenceCount}</p>
          </div>
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-4">
            <p className="text-xs text-[#5B6472]">Helpful / Unhelpful</p>
            <p className="mt-1 text-2xl font-bold text-[#1652C8] tabular-nums">
              {summary.helpfulCount} / {summary.unhelpfulCount}
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 border-b border-[#E4E7EC] pb-3">
          <button
            type="button"
            onClick={() => setTab('articles')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg ${
              tab === 'articles' ? 'bg-[#1652C8] text-white' : 'bg-[#F4F6F9] text-[#5B6472]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 inline mr-1.5" />
            Articles ({articles.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg ${
              tab === 'logs' ? 'bg-[#1652C8] text-white' : 'bg-[#F4F6F9] text-[#5B6472]'
            }`}
          >
            Unanswered &amp; Feedback ({logs.length})
          </button>
        </div>

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : tab === 'articles' ? (
          articles.length === 0 ? (
            <EmptyState
              title="No knowledge articles yet"
              description="Add verified DEVBUILD facts so the assistant can answer user questions accurately."
            />
          ) : (
            <div className="bg-white border border-[#E4E7EC] rounded-2xl divide-y divide-[#E4E7EC]">
              {articles.map((art) => (
                <div key={art.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-semibold text-[#1652C8]">{art.category}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          art.status === 'published'
                            ? 'text-[#15803D]'
                            : art.status === 'draft'
                              ? 'text-[#E86C17]'
                              : 'text-[#5B6472]'
                        }`}
                      >
                        {art.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#5B6472]">v{art.version}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#5B6472]">{formatRelativeDate(art.updated_at)}</span>
                    </div>
                    <h2 className="text-sm font-bold text-[#0F141C]">{art.title}</h2>
                    <p className="text-xs text-[#5B6472] line-clamp-2 max-w-3xl">{art.content}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void openHistory(art)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#5B6472] border border-[#E4E7EC] rounded-lg hover:bg-[#F4F6F9]"
                    >
                      <History className="w-3.5 h-3.5" />
                      History
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditArticle(art)}
                          className="px-3 py-1.5 text-xs font-semibold text-[#1652C8] border border-[#1652C8]/30 rounded-lg hover:bg-[#1652C8]/5"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(art)}
                          aria-label={`Delete ${art.title}`}
                          className="p-1.5 text-[#DC2626] border border-[#FECACA] rounded-lg hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['all', 'All Queries'],
                  ['unanswered', 'Unanswered'],
                  ['low', 'Low Confidence'],
                  ['unhelpful', 'Marked Unhelpful'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLogFilter(id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                    logFilter === id
                      ? 'border-[#1652C8] bg-[#1652C8]/10 text-[#1652C8]'
                      : 'border-[#E4E7EC] bg-white text-[#5B6472]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {filteredLogs.length === 0 ? (
              <EmptyState
                title="No queries in this view"
                description="Assistant questions, unanswered gaps, and helpful/unhelpful feedback appear here."
              />
            ) : (
              <div className="bg-white border border-[#E4E7EC] rounded-2xl divide-y divide-[#E4E7EC]">
                {filteredLogs.map((l) => (
                  <div key={l.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-semibold text-[#0F141C] uppercase">{l.source_type}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            l.was_unanswered
                              ? 'text-[#E86C17]'
                              : l.confidence === 'low'
                                ? 'text-[#B45309]'
                                : 'text-[#15803D]'
                          }`}
                        >
                          {l.was_unanswered ? 'Unanswered' : `${l.confidence} confidence`}
                        </span>
                        {l.feedback && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={l.feedback === 'helpful' ? 'text-[#1652C8]' : 'text-[#DC2626]'}>
                              Feedback: {l.feedback}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="text-[#5B6472]">{formatRelativeDate(l.created_at)}</span>
                      </div>
                      <p className="text-sm font-semibold text-[#0F141C]">{l.question}</p>
                      <p className="text-xs text-[#5B6472] line-clamp-2">{l.answer_preview}</p>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openNewArticle(l.question)}
                          className="px-3 py-1.5 text-xs font-semibold text-[#1652C8] border border-[#1652C8]/30 rounded-lg hover:bg-[#1652C8]/5 whitespace-nowrap"
                        >
                          Create Article
                        </button>
                        <button
                          type="button"
                          onClick={() => void dismissLog(l.id)}
                          aria-label="Dismiss log"
                          className="p-1.5 text-[#5B6472] border border-[#E4E7EC] rounded-lg hover:bg-[#F4F6F9]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F141C]/50 p-4">
          <form
            onSubmit={handleSave}
            className="bg-white border border-[#E4E7EC] rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#0F141C]">
                {editing === 'new' ? 'Create Verified Knowledge Article' : `Edit Article (v${editing.version})`}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg text-[#5B6472] hover:bg-[#F4F6F9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F141C] mb-1">Article Title</label>
              <input
                type="text"
                required
                minLength={3}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0F141C] mb-1">Category</label>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F141C] mb-1">Status</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as 'draft' | 'published' | 'archived')}
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg bg-white"
                >
                  <option value="published">Published (Active in Guide)</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F141C] mb-1">Verified Content</label>
              <textarea
                required
                minLength={10}
                rows={8}
                value={formContent}
                onChange={(e) => setFormContent(e.target.value)}
                placeholder="Write only verified, accurate facts about the implemented DEVBUILD platform..."
                className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-sm font-medium text-[#5B6472] bg-[#F4F6F9] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Article'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Version History Modal */}
      {versionModalTitle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F141C]/50 p-4">
          <div className="bg-white border border-[#E4E7EC] rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#0F141C]">History: {versionModalTitle}</h2>
              <button
                type="button"
                onClick={() => setVersionModalTitle(null)}
                className="p-1.5 rounded-lg text-[#5B6472] hover:bg-[#F4F6F9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {versions.length === 0 ? (
              <p className="text-xs text-[#5B6472]">No prior edit snapshots recorded yet (seeded article).</p>
            ) : (
              <div className="space-y-3">
                {versions.map((v) => (
                  <div key={v.id} className="p-4 rounded-xl bg-[#F4F6F9] border border-[#E4E7EC] space-y-1.5">
                    <div className="text-xs text-[#5B6472]">
                      <strong className="text-[#0F141C]">Version {v.version}</strong> · {v.status} ·{' '}
                      {v.editor_name || 'Admin'} · {formatRelativeDate(v.created_at)}
                    </div>
                    <p className="text-xs text-[#0F141C] whitespace-pre-wrap">{v.content}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
