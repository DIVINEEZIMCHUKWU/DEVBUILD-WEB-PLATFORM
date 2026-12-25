import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, MessageCircle, RotateCcw, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { apiFetch } from '../client/api';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  logId?: string;
  sourceType?: 'kb' | 'live' | 'fallback';
  confidence?: 'high' | 'low' | 'unanswered';
  matchedTitles?: string[];
  feedback?: 'helpful' | 'unhelpful';
}

const STARTER_PROMPTS = [
  'Who built DEVBUILD?',
  'How does onboarding work?',
  'How does GitHub integration work?',
  'Can I showcase a completed project?',
];

function cleanAssistantReply(content: string): string {
  return content
    .replace(/^\s*\*\s+/gm, '• ')
    .replace(/\*{1,2}([^*\n]+)\*{1,2}/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, '$1$2');
}

function BrandEmblem({ size = 28 }: { size?: number }) {
  return (
    <img
      src="/assets/devbuild-logo.png"
      alt=""
      width={size}
      height={size}
      decoding="async"
      className="object-contain shrink-0"
      style={{ width: size, height: size }}
    />
  );
}

export function DevGuildAssistant() {
  const [open, setOpen] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [maxLength, setMaxLength] = useState(600);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const [footerOffset, setFooterOffset] = useState(0);

  // Lift the closed pill above the footer, and keep it inside the viewport.
  useEffect(() => {
    let rafId = 0;
    const updateOffset = () => {
      const footer = document.querySelector('footer');
      if (!footer) {
        setFooterOffset(0);
        return;
      }
      const rect = footer.getBoundingClientRect();
      const overlap = Math.max(0, Math.ceil(window.innerHeight - rect.top));
      const safeBottom = 16;
      const pillHeight = launcherRef.current?.offsetHeight ?? 44;
      const maxBottom = Math.max(safeBottom, window.innerHeight - pillHeight - 8);
      const bottom = Math.min(safeBottom + overlap, maxBottom);
      setFooterOffset(Math.max(0, bottom - safeBottom));
    };
    const schedule = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateOffset();
      });
    };

    updateOffset();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    if (observer) observer.observe(document.body);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    apiFetch<{ configured: boolean; maxMessageLength: number }>('/api/assistant/status')
      .then((res) => {
        setConfigured(res.configured);
        setMaxLength(res.maxMessageLength || 600);
      })
      .catch(() => setConfigured(false));
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, error]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [open]);

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || loading) return;
    if (trimmed.length > maxLength) {
      setError(`Messages must be ${maxLength} characters or fewer.`);
      return;
    }

    setError(null);
    setLastFailedPrompt(null);

    const historyPayload = messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await apiFetch<{
        reply: string;
        logId?: string;
        sourceType?: 'kb' | 'live' | 'fallback';
        confidence?: 'high' | 'low' | 'unanswered';
        matchedTitles?: string[];
      }>('/api/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: trimmed,
          history: historyPayload,
        }),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: res.reply,
          logId: res.logId,
          sourceType: res.sourceType,
          confidence: res.confidence,
          matchedTitles: res.matchedTitles,
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send your question right now.';
      setError(msg);
      setLastFailedPrompt(trimmed);
    } finally {
      setLoading(false);
    }
  };

  const sendFeedback = async (msgId: string, logId: string, feedback: 'helpful' | 'unhelpful') => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, feedback } : m)),
    );
    try {
      await apiFetch('/api/assistant/feedback', {
        method: 'POST',
        body: JSON.stringify({ logId, feedback }),
      });
    } catch {
      // Non-blocking feedback update
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleRetry = () => {
    if (!lastFailedPrompt) return;
    setMessages((prev) => {
      const copy = [...prev];
      if (copy.length > 0 && copy[copy.length - 1].role === 'user' && copy[copy.length - 1].content === lastFailedPrompt) {
        copy.pop();
      }
      return copy;
    });
    void sendMessage(lastFailedPrompt);
  };

  const handleClear = () => {
    setMessages([]);
    setError(null);
    setLastFailedPrompt(null);
    inputRef.current?.focus();
  };

  const sourceLabel = (sourceType?: 'kb' | 'live' | 'fallback') => {
    if (sourceType === 'live') return 'Live account data';
    if (sourceType === 'fallback') return 'Support fallback';
    return 'Verified knowledge';
  };

  return (
    <div
      className="fixed z-50 flex flex-col items-end gap-3 transition-[bottom] duration-150 ease-out"
      style={{
        bottom: open
          ? 'max(1rem, env(safe-area-inset-bottom))'
          : `calc(max(1rem, env(safe-area-inset-bottom)) + ${footerOffset}px)`,
        right: 'max(1rem, env(safe-area-inset-right))',
      }}
    >
      {open && (
        <section
          role="dialog"
          aria-label="DEVBUILD Guide"
          className="w-[calc(100vw-2rem)] sm:w-[400px] max-h-[min(600px,calc(100dvh-2rem-env(safe-area-inset-bottom)))] flex flex-col rounded-2xl border border-[#E4E7EC] bg-white/95 backdrop-blur-xl shadow-[0_24px_64px_rgba(15,20,28,0.14)] overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-[#E4E7EC] bg-white/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandEmblem size={30} />
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#0F141C] truncate leading-tight">DEVBUILD Guide</h2>
                <p className="text-[11px] text-[#5B6472] truncate">Grounded in verified platform docs</p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  title="Clear conversation"
                  aria-label="Clear conversation"
                  className="p-1.5 rounded-lg text-[#5B6472] hover:text-[#0F141C] hover:bg-[#F4F6F9] transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close DEVBUILD Guide"
                className="p-1.5 rounded-lg text-[#5B6472] hover:text-[#0F141C] hover:bg-[#F4F6F9] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Conversation Body */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5 bg-[#FFFFFF]">
            {configured === false ? (
              <div className="p-4 rounded-xl bg-[#F4F6F9] border border-[#E4E7EC] text-xs text-[#5B6472] leading-relaxed">
                <p className="font-semibold text-[#0F141C] mb-1">Guide Unavailable</p>
                <p>
                  The DEVBUILD Guide is currently offline because the server&apos;s assistant service key is not
                  configured. Please check back once enabled.
                </p>
              </div>
            ) : messages.length === 0 ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-[#F4F6F9] border border-[#E4E7EC] text-xs text-[#0F141C] leading-relaxed">
                  Ask how DEVBUILD works — onboarding, projects, team roles, GitHub integration, Showcase approval, or
                  platform guidelines. Unverified questions are never guessed.
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6472] px-1">
                    Common Questions
                  </p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {STARTER_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendMessage(prompt)}
                        className="text-left px-3 py-2 text-xs font-medium text-[#0F141C] bg-white hover:bg-[#F4F6F9] border border-[#E4E7EC] hover:border-[#1652C8]/40 rounded-lg transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-[#1652C8] text-white rounded-br-sm'
                        : 'bg-[#F4F6F9] text-[#0F141C] border border-[#E4E7EC] rounded-bl-sm'
                    }`}
                  >
                    {m.role === 'assistant' ? cleanAssistantReply(m.content) : m.content}
                  </div>

                  {m.role === 'assistant' && (
                    <div className="mt-1 px-1 flex items-center gap-3 text-[11px] text-[#5B6472]">
                      <span>{sourceLabel(m.sourceType)}</span>
                      {m.logId && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void sendFeedback(m.id, m.logId!, 'helpful')}
                            aria-label="Helpful"
                            className={`p-1 rounded hover:bg-[#F4F6F9] transition-colors ${
                              m.feedback === 'helpful' ? 'text-[#1652C8]' : 'text-[#5B6472]'
                            }`}
                          >
                            <ThumbsUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void sendFeedback(m.id, m.logId!, 'unhelpful')}
                            aria-label="Not helpful"
                            className={`p-1 rounded hover:bg-[#F4F6F9] transition-colors ${
                              m.feedback === 'unhelpful' ? 'text-[#E86C17]' : 'text-[#5B6472]'
                            }`}
                          >
                            <ThumbsDown className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}

            {loading && (
              <div className="flex justify-start">
                <div className="px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-[#F4F6F9] border border-[#E4E7EC] text-xs text-[#5B6472]">
                  Checking verified docs...
                </div>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] space-y-2">
                <p>{error}</p>
                {lastFailedPrompt && (
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="font-semibold underline hover:text-[#7F1D1D]"
                  >
                    Retry question
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Input Area */}
          {configured !== false && (
            <form onSubmit={handleSubmit} className="p-3 border-t border-[#E4E7EC] bg-white">
              <div className="flex items-end gap-2 bg-[#F4F6F9] border border-[#E4E7EC] rounded-xl px-3 py-2 focus-within:border-[#1652C8] focus-within:ring-2 focus-within:ring-[#1652C8]/15 transition-all">
                <textarea
                  ref={inputRef}
                  rows={1}
                  maxLength={maxLength}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void sendMessage(input);
                    }
                  }}
                  placeholder="Ask about DEVBUILD..."
                  disabled={loading}
                  className="flex-1 resize-none bg-transparent text-xs sm:text-sm text-[#0F141C] placeholder:text-[#5B6472] focus:outline-none max-h-24"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send question"
                  className="p-1.5 rounded-lg bg-[#1652C8] hover:bg-[#103FA0] disabled:opacity-40 text-white transition-colors shrink-0"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-1.5 px-1 flex items-center justify-between text-[10px] text-[#5B6472]">
                <span>Verified facts only — no guesswork</span>
                <span className="tabular-nums">
                  {input.length}/{maxLength}
                </span>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Refined Floating Launcher (hidden while drawer is open so mobile height stays clean) */}
      {!open && (
        <button
          ref={launcherRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-label="Open DEVBUILD Guide"
          className="group inline-flex items-center gap-2.5 pl-2.5 pr-4 py-2 rounded-full bg-[#0F141C] hover:bg-[#1B2432] text-white border border-white/10 shadow-[0_12px_32px_rgba(15,20,28,0.22)] transition-all"
        >
          <BrandEmblem size={26} />
          <span className="text-xs sm:text-sm font-semibold whitespace-nowrap">Ask DEVBUILD</span>
          <MessageCircle className="w-3.5 h-3.5 text-[#E86C17] shrink-0" />
        </button>
      )}
    </div>
  );
}
