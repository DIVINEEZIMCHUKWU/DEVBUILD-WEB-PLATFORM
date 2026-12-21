import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, RotateCcw, X, MessageCircle } from 'lucide-react';
import { apiFetch } from '../client/api';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const STARTER_PROMPTS = [
  'How does onboarding work?',
  'Who can join DevBuild?',
  'How are private project workspaces secured?',
  'Can I showcase a completed project?',
];

function GeometricEmblem({ size = 28 }: { size?: number }) {
  return (
    <span
      className="relative inline-flex items-center justify-center rounded-lg overflow-hidden shrink-0"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <span className="absolute inset-0 bg-gradient-to-br from-[#1877F2] via-[#2563EB] to-[#F27A21] opacity-95" />
      <svg
        width={Math.round(size * 0.62)}
        height={Math.round(size * 0.62)}
        viewBox="0 0 20 20"
        fill="none"
        className="relative z-10"
      >
        <rect x="2.5" y="2.5" width="6.5" height="6.5" rx="1.5" stroke="#FFFFFF" strokeWidth="1.8" />
        <rect x="11" y="11" width="6.5" height="6.5" rx="1.5" stroke="#FFFFFF" strokeWidth="1.8" />
        <circle cx="14.25" cy="5.75" r="2.25" fill="#FFFFFF" />
        <circle cx="5.75" cy="14.25" r="2.25" fill="#FFFFFF" fillOpacity="0.65" />
      </svg>
    </span>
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

    const historyPayload = messages.slice(-10).map((m) => ({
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
      const res = await apiFetch<{ reply: string }>('/api/assistant/chat', {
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

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && (
        <section
          role="dialog"
          aria-label="DevBuild Assistant"
          className="w-[calc(100vw-2.5rem)] sm:w-[400px] max-h-[min(600px,calc(100vh-6rem))] flex flex-col rounded-2xl border border-[#E5E7EB]/90 bg-white/88 backdrop-blur-xl shadow-[0_24px_64px_rgba(17,19,24,0.16)] overflow-hidden transition-all"
        >
          {/* Header with subtle animated accent wash */}
          <div className="relative px-4 py-3.5 border-b border-[#E5E7EB]/80 bg-gradient-to-r from-[#1877F2]/8 via-white/70 to-[#F27A21]/8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <GeometricEmblem size={30} />
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#111318] truncate leading-tight">DevBuild Guide</h2>
                <p className="text-[11px] text-[#697386] truncate">Platform &amp; onboarding Q&amp;A</p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  title="Clear conversation"
                  aria-label="Clear conversation"
                  className="p-1.5 rounded-lg text-[#697386] hover:text-[#111318] hover:bg-[#111318]/5 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close DevBuild Guide"
                className="p-1.5 rounded-lg text-[#697386] hover:text-[#111318] hover:bg-[#111318]/5 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Conversation Body */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5 bg-[#FFFFFF]/60">
            {configured === false ? (
              <div className="p-4 rounded-xl bg-[#F5F7FA] border border-[#E5E7EB] text-xs text-[#697386] leading-relaxed">
                <p className="font-semibold text-[#111318] mb-1">Assistant Unavailable</p>
                <p>
                  The DevBuild Guide requires a server-side <code className="text-[#111318]">GEMINI_API_KEY</code>{' '}
                  secret. Please configure it in the hosting environment and reload to ask questions.
                </p>
              </div>
            ) : messages.length === 0 ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-[#F5F7FA]/90 border border-[#E5E7EB]/80 text-xs text-[#111318] leading-relaxed">
                  Ask how DevBuild works—from registration and mandatory onboarding to project workspaces, messaging,
                  privacy protections, and the public showcase.
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#697386] px-1">
                    Common Questions
                  </p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {STARTER_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendMessage(prompt)}
                        className="text-left px-3 py-2 text-xs font-medium text-[#111318] bg-white/90 hover:bg-[#1877F2]/6 border border-[#E5E7EB] hover:border-[#1877F2]/40 rounded-lg transition-colors"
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
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-[#1877F2] text-white rounded-br-sm'
                        : 'bg-[#F5F7FA] text-[#111318] border border-[#E5E7EB]/80 rounded-bl-sm'
                    }`}
                  >
                    {m.content}
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex justify-start">
                <div className="px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-[#F5F7FA] border border-[#E5E7EB]/80 text-xs text-[#697386]">
                  Preparing answer...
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
            <form
              onSubmit={handleSubmit}
              className="p-3 border-t border-[#E5E7EB]/80 bg-white/90"
            >
              <div className="flex items-end gap-2 bg-[#F5F7FA] border border-[#E5E7EB] rounded-xl px-3 py-2 focus-within:border-[#1877F2] focus-within:ring-2 focus-within:ring-[#1877F2]/15 transition-all">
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
                  placeholder="Ask about DevBuild..."
                  disabled={loading}
                  className="flex-1 resize-none bg-transparent text-xs sm:text-sm text-[#111318] placeholder:text-[#697386] focus:outline-none max-h-24"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send question"
                  className="p-1.5 rounded-lg bg-[#1877F2] hover:bg-[#1464CC] disabled:opacity-40 text-white transition-colors shrink-0"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-1.5 px-1 flex items-center justify-between text-[10px] text-[#697386]">
                <span>Public platform information only</span>
                <span className="tabular-nums">
                  {input.length}/{maxLength}
                </span>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Refined Floating Launcher (no robot/sparkle/AI icons) */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? 'Close DevBuild Guide' : 'Open DevBuild Guide'}
        className="group inline-flex items-center gap-2.5 pl-2.5 pr-4 py-2 rounded-full bg-[#111318]/92 hover:bg-[#111318] backdrop-blur-md text-white border border-white/15 shadow-[0_12px_32px_rgba(17,19,24,0.24)] transition-all"
      >
        <GeometricEmblem size={26} />
        <span className="text-xs sm:text-sm font-semibold whitespace-nowrap">
          {open ? 'Hide Guide' : 'Ask DevBuild'}
        </span>
        {!open && <MessageCircle className="w-3.5 h-3.5 text-[#F27A21] shrink-0" />}
      </button>
    </div>
  );
}
