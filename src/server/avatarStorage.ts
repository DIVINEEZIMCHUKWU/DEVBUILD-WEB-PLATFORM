import { randomUUID } from 'node:crypto';
import { createSupabaseServerAdminClient } from './supabase.ts';

const AVATAR_BUCKET = 'avatars';
const AVATAR_URL_PREFIX = '/api/storage/avatar/';
const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function avatarStoragePathFromUrl(url: string, expectedUserId?: string): string | null {
  if (!url.startsWith(AVATAR_URL_PREFIX)) return null;
  const pieces = url.slice(AVATAR_URL_PREFIX.length).split('/');
  if (pieces.length !== 2) return null;
  const [userId, fileName] = pieces.map((part) => {
    try { return decodeURIComponent(part); } catch { return ''; }
  });
  if (!userId || (expectedUserId && userId !== expectedUserId)) return null;
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(fileName)) return null;
  return `${userId}/${fileName}`;
}

export async function uploadPrivateAvatar(userId: string, buffer: Buffer, mimeType: string): Promise<string> {
  const extension = MIME_EXTENSIONS[mimeType];
  if (!extension) throw new Error('Unsupported avatar image type.');
  const client = createSupabaseServerAdminClient();
  if (!client) throw new Error('Avatar storage is not configured on the server.');

  const fileName = `${randomUUID()}.${extension}`;
  const path = `${userId}/${fileName}`;
  const { error } = await client.storage.from(AVATAR_BUCKET).upload(path, buffer, {
    contentType: mimeType,
    cacheControl: '3600',
    upsert: false,
  });
  if (error) throw new Error('Avatar storage upload failed. Check the avatars bucket setup.');
  return `${AVATAR_URL_PREFIX}${encodeURIComponent(userId)}/${encodeURIComponent(fileName)}`;
}

export async function readPrivateAvatar(path: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const client = createSupabaseServerAdminClient();
  if (!client) return null;
  const { data, error } = await client.storage.from(AVATAR_BUCKET).download(path);
  if (error || !data) return null;
  const buffer = Buffer.from(await data.arrayBuffer());
  return { buffer, mimeType: data.type || 'application/octet-stream' };
}

export async function deletePrivateAvatar(url: string, expectedUserId: string): Promise<boolean> {
  const path = avatarStoragePathFromUrl(url, expectedUserId);
  if (!path) return false;
  const client = createSupabaseServerAdminClient();
  if (!client) return false;
  const { error } = await client.storage.from(AVATAR_BUCKET).remove([path]);
  return !error;
}
