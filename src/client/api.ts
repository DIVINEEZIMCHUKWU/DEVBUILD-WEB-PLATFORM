import { isSupabaseConfigured, supabase } from '../lib/supabase';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function getSupabaseAccessToken(forceRefresh = false): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    if (forceRefresh) {
      const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
      if (!refreshErr && refreshed.session?.access_token) {
        return refreshed.session.access_token;
      }
      return null;
    }

    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) return null;

    const expiresAtSec = data.session.expires_at ?? 0;
    const nowSec = Math.floor(Date.now() / 1000);
    if (expiresAtSec > 0 && expiresAtSec - nowSec <= 60) {
      const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
      if (!refreshErr && refreshed.session?.access_token) {
        return refreshed.session.access_token;
      }
    }

    return data.session.access_token || null;
  } catch {
    return null;
  }
}

export async function apiFetch<T>(url: string, init: RequestInit = {}, _retriedAuth = false): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const hadExplicitAuthHeader = headers.has('Authorization');
  if (!hadExplicitAuthHeader) {
    const token = await getSupabaseAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (
    res.status === 401 &&
    !_retriedAuth &&
    !hadExplicitAuthHeader &&
    url !== '/api/auth/session' &&
    url !== '/api/auth/sign-in' &&
    url !== '/api/admin/super-login' &&
    isSupabaseConfigured &&
    supabase
  ) {
    const freshToken = await getSupabaseAccessToken(true);
    if (freshToken) {
      const retryHeaders = new Headers(init.headers);
      retryHeaders.set('X-Requested-With', 'XMLHttpRequest');
      retryHeaders.set('Authorization', `Bearer ${freshToken}`);
      if (typeof init.body === 'string' && !retryHeaders.has('Content-Type')) {
        retryHeaders.set('Content-Type', 'application/json');
      }
      return apiFetch<T>(url, { ...init, headers: retryHeaders }, true);
    }
  }

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    throw new ApiError(
      String(data.error || `Request failed (${res.status})`),
      res.status,
      data.code ? String(data.code) : undefined,
    );
  }

  return data as T;
}

export function fileToBase64Image(file: File): Promise<{ mimeType: string; dataBase64: string }> {
  return new Promise((resolve, reject) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      reject(new Error('Only JPEG, PNG, and WebP images are supported.'));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      reject(new Error('Image size must be 2MB or less.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Failed to read image file.'));
        return;
      }
      resolve({
        mimeType: file.type,
        dataBase64: result.slice(commaIdx + 1),
      });
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}
