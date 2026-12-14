import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type {
  MediaAssetRecord,
  PostRecord,
  RecommendedPostItem,
  VisitorProfile,
  VisitorTelemetryEventInput,
} from '../types/folio';
import {
  handleOfflineApiRequest,
  isOfflineEngineActive,
  setForcedOfflineLocalMode,
  syncOnlineResponseToOfflineVault,
} from './offlineEngine';
import { t, toPersianDigits } from './i18n';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const AUTH_TOKEN_KEY = 'folio_auth_token';
export const VISITOR_COOKIE_NAME = 'folio_visitor_id';

export function readBrowserCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
  return match ? decodeURIComponent(match[2]) : null;
}

export function writeBrowserCookie(name: string, value: string, days = 365): void {
  if (typeof document === 'undefined') return;
  const expires = new Date(Date.now() + days * 864e5).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
}

export function getOrCreateVisitorCookieHash(): string {
  const fromCookie = readBrowserCookie(VISITOR_COOKIE_NAME);
  if (fromCookie && fromCookie.startsWith('fl_')) {
    try {
      localStorage.setItem(VISITOR_COOKIE_NAME, fromCookie);
    } catch {
      // ignore
    }
    return fromCookie;
  }

  try {
    const fromStorage = localStorage.getItem(VISITOR_COOKIE_NAME);
    if (fromStorage && fromStorage.startsWith('fl_')) {
      writeBrowserCookie(VISITOR_COOKIE_NAME, fromStorage);
      return fromStorage;
    }
  } catch {
    // ignore
  }

  const randomHex = Array.from({ length: 16 }, () =>
    Math.floor(Math.random() * 16).toString(16)
  ).join('');
  const created = `fl_${randomHex}`;
  writeBrowserCookie(VISITOR_COOKIE_NAME, created);
  try {
    localStorage.setItem(VISITOR_COOKIE_NAME, created);
  } catch {
    // ignore
  }
  return created;
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  try {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // ignore
  }
}

export function clearAuthToken(): void {
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  const visitorHash = getOrCreateVisitorCookieHash();

  if (isOfflineEngineActive()) {
    return handleOfflineApiRequest(input, init, visitorHash);
  }

  const headers = new Headers(init.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (visitorHash) {
    headers.set('X-Folio-Visitor', visitorHash);
  }

  try {
    const res = await fetch(input, { ...init, headers, credentials: 'include' });
    const contentType = res.headers.get('content-type') || '';
    const isJsonResponse = contentType.includes('application/json');

    // A JSON 404 is a real API answer (for example a missing post), not a
    // broken/static deployment. Only HTML or non-JSON 404s indicate that the
    // SPA fallback swallowed the API route and the local vault should take over.
    const looksLikeSpaFallback =
      contentType.includes('text/html') || (res.status === 404 && !isJsonResponse);
    if (looksLikeSpaFallback || res.status === 502 || res.status === 503) {
      if (!isOfflineEngineActive()) {
        setForcedOfflineLocalMode(true);
      }
      return handleOfflineApiRequest(input, init, visitorHash);
    }

    if (res.ok && contentType.includes('application/json')) {
      const cloned = res.clone();
      cloned
        .json()
        .then((data) => {
          syncOnlineResponseToOfflineVault(input, data, visitorHash);
        })
        .catch(() => {});
    }
    return res;
  } catch {
    if (!isOfflineEngineActive()) {
      setForcedOfflineLocalMode(true);
    }
    return handleOfflineApiRequest(input, init, visitorHash);
  }
}

export function trackVisitorEvent(params: VisitorTelemetryEventInput): void {
  const path = typeof window !== 'undefined' ? window.location.pathname : '/posts';
  apiFetch('/api/visitor/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      category: params.category,
      action: params.action,
      path,
      targetId: params.targetId || null,
      metadata: params.metadata || {},
    }),
  }).catch(() => {});
}

export function computeRecommendedPosts(
  posts: PostRecord[],
  profile: VisitorProfile | null,
  limitOrOpts: number | { excludePostId?: string; limit?: number } = 3
): RecommendedPostItem[] {
  const limit =
    typeof limitOrOpts === 'number' ? limitOrOpts : limitOrOpts?.limit ?? 3;
  const excludePostId =
    typeof limitOrOpts === 'object' && limitOrOpts !== null
      ? limitOrOpts.excludePostId
      : undefined;

  const released = posts.filter(
    (p) => p.status === 'RELEASED' && (!excludePostId || p.id !== excludePostId)
  );
  if (released.length === 0) return [];

  const historyMap = new Map((profile?.readingHistory || []).map((h) => [h.postId, h]));
  const likedSet = new Set(profile?.likedPostIds || []);
  const affinity = profile?.tagAffinity || {};

  const scored: RecommendedPostItem[] = released.map((post) => {
    let affinityScore = 0;
    const matchedTags: string[] = [];

    for (const tag of post.tags) {
      const tagWeight = affinity[tag] || 0;
      if (tagWeight > 0) {
        affinityScore += tagWeight * 3;
        matchedTags.push(tag);
      }
    }

    const hist = historyMap.get(post.id);
    const isLiked = Boolean(hist?.isLiked || likedSet.has(post.id));
    const maxScrollPct = Math.round(hist?.maxScrollPct || 0);
    const isUnread = !hist || hist.viewCount === 0;
    const reasons: string[] = [];

    if (isLiked) {
      affinityScore += 6;
      reasons.push(t('rec.editorial_pick'));
    }
    if (hist && maxScrollPct > 0 && maxScrollPct < 80) {
      affinityScore += 8;
      reasons.push(t('posts.section.reading_progress', { percent: maxScrollPct }));
    }
    if (matchedTags.length > 0) {
      affinityScore += isUnread ? 10 : 4;
      reasons.push(t('rec.match_tags', { tags: matchedTags.slice(0, 2).join('، ') }));
    }
    if (reasons.length === 0) {
      affinityScore += 1;
      reasons.push(t('rec.editorial_pick'));
    }

    return {
      post,
      affinityScore,
      reasons,
      matchedTags,
      isUnread,
      isLiked,
      maxScrollPct,
    };
  });

  return scored
    .sort((a, b) => b.affinityScore - a.affinityScore)
    .slice(0, limit);
}

/**
 * Builds the presentation metadata for a post that was already selected by the
 * server recommendation endpoint. Keeps reason labels localized on the client.
 */
export function buildRecommendedItem(
  post: PostRecord,
  profile: VisitorProfile | null
): RecommendedPostItem {
  const history = (profile?.readingHistory || []).find((entry) => entry.postId === post.id);
  const isLiked = Boolean(history?.isLiked || profile?.likedPostIds?.includes(post.id));
  const maxScrollPct = Math.round(history?.maxScrollPct || 0);
  const matchedTags = post.tags.filter(
    (tag) => Number(profile?.tagAffinity?.[tag] || 0) > 0
  );

  const reasons: string[] = [];
  if (isLiked) {
    reasons.push(t('rec.editorial_pick'));
  }
  if (history && maxScrollPct > 0 && maxScrollPct < 80) {
    reasons.push(t('posts.section.reading_progress', { percent: maxScrollPct }));
  }
  if (matchedTags.length > 0) {
    reasons.push(t('rec.match_tags', { tags: matchedTags.slice(0, 2).join('، ') }));
  }
  if (reasons.length === 0) {
    reasons.push(t('rec.editorial_pick'));
  }

  return {
    post,
    affinityScore: 0,
    reasons,
    matchedTags,
    isUnread: !history || history.viewCount === 0,
    isLiked,
    maxScrollPct,
  };
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

export async function uploadMediaFileToMinio(
  file: File,
  options?: { usageContext?: string; postId?: string }
): Promise<{ asset: MediaAssetRecord; deduplicated: boolean }> {
  const base64Data = await fileToBase64(file);
  const res = await apiFetch('/api/files/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      originalName: file.name,
      mimeType: file.type || inferMimeTypeFromName(file.name),
      base64Data,
      usageContext: options?.usageContext,
      postId: options?.postId,
    }),
  });
  if (!res.ok) {
    throw new Error('Failed to upload media file');
  }
  return res.json();
}

export function inferMimeTypeFromName(filename: string, fallbackType?: string): string {
  if (fallbackType && fallbackType.trim()) return fallbackType;
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'mp4') return 'video/mp4';
  if (ext === 'webm') return 'video/webm';
  if (ext === 'mp3') return 'audio/mpeg';
  return 'image/jpeg';
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes === 0) return `${toPersianDigits(0)} ${t('units.bytes')}`;
  const k = 1024;
  const unitKeys = ['units.bytes', 'units.kb', 'units.mb', 'units.gb'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const val = parseFloat((bytes / Math.pow(k, i)).toFixed(1));
  return `${toPersianDigits(val)} ${t(unitKeys[i] || 'units.bytes')}`;
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    const formatted = d.toLocaleDateString('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    return toPersianDigits(formatted);
  } catch {
    return toPersianDigits(iso);
  }
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    const dateFormatted = d.toLocaleDateString('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    const timeFormatted = d.toLocaleTimeString('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return `${toPersianDigits(dateFormatted)}، ساعت ${toPersianDigits(timeFormatted)}`;
  } catch {
    return toPersianDigits(iso);
  }
}

export function isVideoMedia(mimeType?: string, url?: string): boolean {
  if (mimeType && mimeType.startsWith('video/')) return true;
  if (url && /\.(mp4|webm|mov)$/i.test(url)) return true;
  return false;
}

export function isAudioMedia(mimeType?: string, url?: string): boolean {
  if (mimeType && mimeType.startsWith('audio/')) return true;
  if (url && /\.(mp3|wav|ogg)$/i.test(url)) return true;
  return false;
}
