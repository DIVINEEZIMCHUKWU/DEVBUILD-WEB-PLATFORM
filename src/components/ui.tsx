import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { getSupabaseAccessToken } from '../client/api';

export function Avatar({
  src,
  name,
  size = 'md',
}: {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}) {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    let objectUrl: string | null = null;
    const controller = new AbortController();
    setResolvedSrc(null);
    setImageFailed(false);

    if (!src) return () => controller.abort();
    if (!src.startsWith('/api/')) {
      setResolvedSrc(src);
      return () => controller.abort();
    }

    void (async () => {
      try {
        const token = await getSupabaseAccessToken();
        const headers = new Headers();
        if (token) headers.set('Authorization', `Bearer ${token}`);
        const response = await fetch(src, { credentials: 'include', headers, signal: controller.signal });
        if (!response.ok) throw new Error('Avatar is unavailable.');
        const blob = await response.blob();
        if (!blob.type.startsWith('image/')) throw new Error('Invalid avatar response.');
        objectUrl = URL.createObjectURL(blob);
        setResolvedSrc(objectUrl);
      } catch {
        if (!controller.signal.aborted) setImageFailed(true);
      }
    })();

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  const sizes: Record<string, string> = {
    xs: 'w-6 h-6 text-[11px]',
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-14 h-14 text-lg',
    xl: 'w-20 h-20 text-2xl',
  };

  const initials = (name || 'D')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  if (src && resolvedSrc && !imageFailed) {
    return (
      <img
        src={resolvedSrc}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImageFailed(true)}
        className={`${sizes[size]} rounded-full object-cover border border-[#E5E7EB] shrink-0 bg-[#F5F7FA]`}
      />
    );
  }

  return (
    <div
      className={`${sizes[size]} rounded-full bg-[#1877F2]/10 text-[#1877F2] font-semibold flex items-center justify-center border border-[#1877F2]/20 shrink-0 select-none`}
      aria-label={name}
    >
      {initials || 'DB'}
    </div>
  );
}

export function StatusLabel({
  tone = 'neutral',
  children,
}: {
  tone?: 'blue' | 'orange' | 'green' | 'red' | 'neutral';
  children: React.ReactNode;
}) {
  const colors: Record<string, string> = {
    blue: 'text-[#1877F2]',
    orange: 'text-[#F27A21]',
    green: 'text-[#15803D]',
    red: 'text-[#DC2626]',
    neutral: 'text-[#697386]',
  };
  return <span className={`text-xs font-semibold ${colors[tone]} whitespace-nowrap`}>{children}</span>;
}

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`bg-[#FFFFFF] border border-[#E5E7EB] rounded-xl ${className}`}>
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-xl px-6 py-12 text-center">
      <h3 className="text-base font-semibold text-[#111318]">{title}</h3>
      <p className="mt-2 text-sm text-[#697386] max-w-md mx-auto">{description}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-xl p-5 animate-pulse">
          <div className="h-4 bg-[#F5F7FA] rounded w-1/3 mb-3" />
          <div className="h-3 bg-[#F5F7FA] rounded w-2/3 mb-2" />
          <div className="h-3 bg-[#F5F7FA] rounded w-1/2" />
        </div>
      ))}
    </div>
  );
}

export function ErrorBanner({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] px-4 py-3 rounded-lg text-sm"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-[#B91C1C]/70 hover:text-[#B91C1C]"
          aria-label="Dismiss error"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function SuccessBanner({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  return (
    <div
      role="status"
      className="flex items-start justify-between gap-3 bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] px-4 py-3 rounded-lg text-sm"
    >
      <div className="flex items-start gap-2.5">
        <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-[#15803D]/70 hover:text-[#15803D]"
          aria-label="Dismiss message"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111318]/40 backdrop-blur-xs p-4">
      <div className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-xl max-w-md w-full p-6 shadow-xl">
        <h3 className="text-lg font-semibold text-[#111318]">{title}</h3>
        <p className="mt-2 text-sm text-[#697386]">{description}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-[#111318] bg-[#F5F7FA] hover:bg-[#E5E7EB] rounded-lg transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors whitespace-nowrap ${
              danger ? 'bg-[#DC2626] hover:bg-[#B91C1C]' : 'bg-[#1877F2] hover:bg-[#1464CC]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function formatRelativeDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso.endsWith('Z') ? iso : iso + 'Z');
  if (Number.isNaN(date.getTime())) return iso;
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
