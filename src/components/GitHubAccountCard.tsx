import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, GitBranch, RefreshCw, Unlink } from 'lucide-react';
import { apiFetch } from '../client/api';
import { ErrorBanner, SuccessBanner } from './ui';

export interface GitHubStatusResponse {
  configured: boolean;
  orgName: string | null;
  webhookConfigured: boolean;
  callbackUrl: string | null;
  encryptionKeyConfigured: boolean;
  connected: boolean;
  tokenValid: boolean;
  account: {
    githubUsername: string;
    avatarUrl: string;
    profileUrl: string;
    scopes: string;
    connectedAt: string;
  } | null;
}

export function GitHubAccountCard() {
  const [status, setStatus] = useState<GitHubStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<GitHubStatusResponse>('/api/github/status');
      setStatus(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to check GitHub connection status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source && event.source !== popupRef.current) return;
      const data = event.data as { type?: string; message?: string } | undefined;
      if (!data?.type) return;

      if (data.type === 'GITHUB_OAUTH_SUCCESS') {
        if (pollRef.current) window.clearInterval(pollRef.current);
        setConnecting(false);
        setError(null);
        setMsg(data.message || 'GitHub account connected successfully.');
        void loadStatus();
      } else if (data.type === 'GITHUB_OAUTH_ERROR') {
        if (pollRef.current) window.clearInterval(pollRef.current);
        setConnecting(false);
        setError(data.message || 'GitHub connection failed.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [loadStatus]);

  const handleConnect = async () => {
    setError(null);
    setMsg(null);
    setConnecting(true);
    try {
      const { url } = await apiFetch<{ url: string }>('/api/github/oauth/url');
      const popup = window.open(url, 'devbuild_github_oauth', 'width=640,height=720');
      if (!popup) {
        setConnecting(false);
        setError('Your browser blocked the GitHub sign-in popup. Please allow popups for this site and try again.');
        return;
      }
      popupRef.current = popup;
      pollRef.current = window.setInterval(() => {
        if (popup.closed) {
          if (pollRef.current) window.clearInterval(pollRef.current);
          setConnecting(false);
          void loadStatus();
        }
      }, 600);
    } catch (e) {
      setConnecting(false);
      setError(e instanceof Error ? e.message : 'Unable to start GitHub OAuth flow.');
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    setMsg(null);
    setDisconnecting(true);
    try {
      await apiFetch('/api/github/disconnect', { method: 'DELETE' });
      setMsg('GitHub account disconnected and stored authorization removed.');
      await loadStatus();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to disconnect GitHub account.');
    } finally {
      setDisconnecting(false);
    }
  };

  const displayCallbackUrl = status?.callbackUrl || `${window.location.origin}/api/github/callback`;

  return (
    <div className="bg-white border border-[#E4E7EC] rounded-2xl p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0F141C] text-white flex items-center justify-center shrink-0">
            <GitBranch className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0F141C]">GitHub Integration</h2>
            <p className="text-xs text-[#5B6472] mt-0.5 leading-relaxed">
              Connect your GitHub account via OAuth to create or link repositories, view live branches, commits, pull
              requests, issues, and manage collaborator invitations inside project workspaces.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          aria-label="Refresh GitHub connection status"
          className="p-2 rounded-lg border border-[#E4E7EC] text-[#5B6472] hover:text-[#0F141C] hover:bg-[#F4F6F9] self-start shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={msg} onDismiss={() => setMsg(null)} />

      {loading ? (
        <p className="text-xs text-[#5B6472]">Checking GitHub connection status...</p>
      ) : status?.connected && status.account ? (
        <div className="p-4 rounded-xl bg-[#F4F6F9] border border-[#E4E7EC] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {status.account.avatarUrl && (
                <img
                  src={status.account.avatarUrl}
                  alt={status.account.githubUsername}
                  className="w-9 h-9 rounded-full border border-[#E4E7EC] object-cover shrink-0"
                />
              )}
              <div className="min-w-0">
                <a
                  href={status.account.profileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold text-[#0F141C] hover:text-[#1652C8] inline-flex items-center gap-1"
                >
                  @{status.account.githubUsername}
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <p className="text-xs text-[#5B6472] truncate">
                  Scopes: {status.account.scopes || 'read:user repo read:org'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!status.tokenValid && (
                <button
                  type="button"
                  onClick={() => void handleConnect()}
                  disabled={connecting || !status.configured}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1652C8] hover:bg-[#103FA0] rounded-lg disabled:opacity-50"
                >
                  Reconnect
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                disabled={disconnecting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#DC2626] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg disabled:opacity-50"
              >
                <Unlink className="w-3.5 h-3.5" />
                {disconnecting ? 'Disconnecting...' : 'Disconnect'}
              </button>
            </div>
          </div>
          {!status.tokenValid && (
            <p className="text-xs text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
              Your stored GitHub token could not be decrypted with the current server encryption key. Please reconnect
              GitHub to refresh access.
            </p>
          )}
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-[#F4F6F9] border border-[#E4E7EC] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#0F141C]">
              {status?.configured ? 'No GitHub account connected' : 'GitHub OAuth not configured on server'}
            </p>
            <p className="text-xs text-[#5B6472]">
              {status?.configured
                ? 'Access tokens are encrypted and stored strictly server-side. They are never exposed to the browser.'
                : 'Add APP_URL, GITHUB_CLIENT_ID, and GITHUB_CLIENT_SECRET in your server environment to enable GitHub OAuth.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleConnect()}
            disabled={!status?.configured || connecting}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0F141C] hover:bg-[#1B2432] rounded-lg disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {connecting ? 'Waiting for GitHub...' : 'Connect GitHub'}
          </button>
        </div>
      )}

      <div className="text-[11px] text-[#5B6472] pt-2 border-t border-[#E4E7EC] space-y-1">
        <p>
          <span className="font-semibold text-[#0F141C]">OAuth Callback URL:</span>{' '}
          <code className="bg-[#F4F6F9] px-1.5 py-0.5 rounded text-[#0F141C] break-all">{displayCallbackUrl}</code>
        </p>
        <p>
          Being a DEVBUILD project member never grants automatic GitHub repository access. Project owners invite
          collaborators using GitHub&apos;s actual permission model.
        </p>
      </div>
    </div>
  );
}
