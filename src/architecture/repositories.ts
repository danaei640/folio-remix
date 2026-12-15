import type {
  MediaAssetRecord,
  PostRecord,
  VisitorPreferences,
  VisitorProfile,
  VisitorTelemetryEventInput,
} from '../types/folio';
import type { SearchResults } from '../lib/searchQuery';
import type {
  TagDirectorySortMode,
  TagsDirectoryResponse,
  TagSynthesisResponse,
  TagSynthesisSortMode,
} from '../lib/tagSynthesis';
import type { FetchPostsPageParams, PostsPageResponse } from '../lib/postsApi';
import {
  getDefaultLocalVaultOwner,
  hydrateOfflineVaultFromTauri,
  isOfflineEngineActive,
} from '../lib/offlineEngine';
import type {
  ArchitectureContainer,
  AuthMergeResult,
  AuthRepository,
  CreatePostPayload,
  HttpTransport,
  LoginReaderInput,
  MediaRepository,
  OfflineRuntimePort,
  PostsRepository,
  RegisterReaderInput,
  TagsRepository,
  TelemetryRepository,
  VisitorRepository,
} from './ports';
import {
  VISITOR_COOKIE_NAME,
  browserCookiePort,
  browserEventBusPort,
  browserRouterPort,
  browserStoragePort,
  browserThemeSurfacePort,
  clearAuthToken,
  getOrCreateVisitorCookieHash,
  setAuthToken,
} from './browserAdapter';
import { apiFetch } from './httpClient';

function buildPostsPageQuery(params: FetchPostsPageParams): string {
  const query = new URLSearchParams();
  query.set('page', String(params.page ?? 1));
  query.set('pageSize', String(params.pageSize ?? 24));
  if (params.sort) query.set('sort', params.sort.toLowerCase());
  if (params.status) query.set('status', params.status);
  if (params.type && params.type !== 'ALL') query.set('type', params.type);
  if (params.tag && params.tag !== 'ALL') query.set('tag', params.tag);
  if (params.locked) query.set('locked', '1');
  if (params.search && params.search.trim()) query.set('q', params.search.trim());
  if (params.includeFacets) query.set('facets', '1');
  if (params.includeCounts) query.set('counts', '1');

  for (const [fieldName, rawValue] of Object.entries(params.dynamicFilters || {})) {
    const value = String(rawValue ?? '').trim();
    if (!value || value === 'ALL') continue;
    query.set(`field.${fieldName}`, value);
  }
  return query.toString();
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

function inferMimeTypeFallback(filename: string, fallbackType?: string): string {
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

export function createAuthRepository(transport: HttpTransport = apiFetch): AuthRepository {
  return {
    async getCurrentUser() {
      const res = await transport('/api/auth/me');
      if (!res.ok) return { user: null };
      const data = await res.json();
      return { user: data?.user || null };
    },

    async registerReaderAndMerge(payload: RegisterReaderInput): Promise<AuthMergeResult> {
      const res = await transport('/api/auth/register-reader', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data?.error };
      }
      return {
        ok: true,
        token: data?.token,
        mergedCookieHash: data?.mergedCookieHash,
        user: data?.user,
        profile: data?.profile,
      };
    },

    async loginReaderAndMerge(payload: LoginReaderInput): Promise<AuthMergeResult> {
      const res = await transport('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data?.error };
      }
      return {
        ok: true,
        token: data?.token,
        mergedCookieHash: data?.mergedCookieHash,
        user: data?.user,
        profile: data?.profile,
      };
    },

    async logout(): Promise<void> {
      await transport('/api/auth/logout', { method: 'POST' });
    },

    persistAuthToken(token: string): void {
      setAuthToken(token, browserStoragePort);
    },

    clearAuthToken(): void {
      clearAuthToken(browserStoragePort);
    },

    persistVisitorCookieHash(hash: string): void {
      browserCookiePort.write(VISITOR_COOKIE_NAME, hash);
      browserStoragePort.setItem(VISITOR_COOKIE_NAME, hash);
    },

    ensureVisitorCookieHash(): string {
      return getOrCreateVisitorCookieHash(browserCookiePort, browserStoragePort);
    },
  };
}

export function createVisitorRepository(transport: HttpTransport = apiFetch): VisitorRepository {
  const extractProfile = async (res: Response): Promise<VisitorProfile | null> => {
    if (!res.ok) return null;
    const data = await res.json();
    return data?.profile || null;
  };

  return {
    async getProfile() {
      return extractProfile(await transport('/api/visitor/profile'));
    },
    async acceptConsent() {
      return extractProfile(await transport('/api/visitor/consent', { method: 'POST' }));
    },
    async updatePreferences(preferences: Partial<VisitorPreferences>) {
      return extractProfile(
        await transport('/api/visitor/preferences', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preferences }),
        })
      );
    },
    async toggleLike(postId: string) {
      return extractProfile(
        await transport('/api/visitor/like', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ postId }),
        })
      );
    },
    async toggleReadLater(postId: string) {
      return extractProfile(
        await transport('/api/visitor/read-later', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ postId }),
        })
      );
    },
    async createNote(postId: string, selectedText: string, noteText: string) {
      return extractProfile(
        await transport('/api/visitor/notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ postId, selectedText, noteText }),
        })
      );
    },
    async updateNote(noteId: string, noteText: string) {
      return extractProfile(
        await transport(`/api/visitor/notes/${noteId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ noteText }),
        })
      );
    },
    async deleteNote(noteId: string) {
      return extractProfile(
        await transport(`/api/visitor/notes/${noteId}`, { method: 'DELETE' })
      );
    },
    async recordReadingProgress(input) {
      return extractProfile(
        await transport('/api/visitor/reading-progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            postId: input.postId,
            dwellSecondsDelta: input.dwellSecondsDelta,
            scrollPct: input.scrollPct,
            incrementView: Boolean(input.incrementView),
          }),
        })
      );
    },
    async resetProfile() {
      return extractProfile(await transport('/api/visitor/reset', { method: 'POST' }));
    },
  };
}

export function createPostsRepository(transport: HttpTransport = apiFetch): PostsRepository {
  return {
    async getSchema() {
      const res = await transport('/api/fields');
      if (!res.ok) return { fields: [], tags: [] };
      const data = await res.json();
      return {
        fields: Array.isArray(data?.fields) ? data.fields : [],
        tags: Array.isArray(data?.tags) ? data.tags : [],
      };
    },

    async fetchPage(params: FetchPostsPageParams): Promise<PostsPageResponse> {
      const res = await transport(`/api/posts?${buildPostsPageQuery(params)}`);
      if (!res.ok) throw new Error(`Failed to load posts (${res.status})`);
      const data = await res.json();
      if (!data || !Array.isArray(data.posts)) {
        throw new Error('Malformed posts response');
      }
      return {
        posts: data.posts,
        pagination: data.pagination || {
          page: params.page ?? 1,
          pageSize: params.pageSize ?? 24,
          total: data.posts.length,
          totalPages: 1,
        },
        facets: data.facets,
        counts: data.counts,
      };
    },

    async fetchDetail(idOrSlug: string): Promise<PostRecord | null> {
      const res = await transport(`/api/posts/${encodeURIComponent(idOrSlug)}`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Failed to load post (${res.status})`);
      const data = await res.json();
      return data?.post || null;
    },

    async fetchSummaries(ids: string[]): Promise<PostRecord[]> {
      const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
      if (uniqueIds.length === 0) return [];

      const results: PostRecord[] = [];
      for (let index = 0; index < uniqueIds.length; index += 100) {
        const chunk = uniqueIds.slice(index, index + 100);
        const query = new URLSearchParams({ ids: chunk.join(',') });
        const res = await transport(`/api/posts/summaries?${query.toString()}`);
        if (!res.ok) continue;
        const data = await res.json();
        if (Array.isArray(data?.posts)) results.push(...data.posts);
      }
      return results;
    },

    async fetchRecommended(excludePostId?: string, limit = 3): Promise<PostRecord[]> {
      const query = new URLSearchParams({ limit: String(limit) });
      if (excludePostId) query.set('excludeId', excludePostId);
      const res = await transport(`/api/posts/recommended?${query.toString()}`);
      if (!res.ok) throw new Error(`Failed to load recommendations (${res.status})`);
      const data = await res.json();
      return Array.isArray(data?.posts) ? data.posts : [];
    },

    async fetchGraphPosts(releasedOnly = false): Promise<PostRecord[]> {
      const suffix = releasedOnly ? '?scope=released' : '';
      const res = await transport(`/api/graph${suffix}`);
      if (!res.ok) throw new Error(`Failed to load graph (${res.status})`);
      const data = await res.json();
      return Array.isArray(data?.posts) ? data.posts : [];
    },

    async search(query: string): Promise<SearchResults> {
      const trimmed = query.trim();
      if (!trimmed) {
        return {
          matchedTags: [],
          matchedTypes: [],
          matchedTitlePosts: [],
          matchedContentPosts: [],
          totalCount: 0,
        };
      }
      const res = await transport(`/api/search?q=${encodeURIComponent(trimmed)}`);
      if (!res.ok) throw new Error(`Search request failed (${res.status})`);
      const data = await res.json();
      return {
        matchedTags: Array.isArray(data?.matchedTags) ? data.matchedTags : [],
        matchedTypes: Array.isArray(data?.matchedTypes) ? data.matchedTypes : [],
        matchedTitlePosts: Array.isArray(data?.matchedTitlePosts) ? data.matchedTitlePosts : [],
        matchedContentPosts: Array.isArray(data?.matchedContentPosts)
          ? data.matchedContentPosts
          : [],
        totalCount: typeof data?.totalCount === 'number' ? data.totalCount : 0,
      };
    },

    async createPost(payload: CreatePostPayload): Promise<PostRecord | null> {
      const res = await transport('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data?.post || null;
    },

    async deletePost(postId: string): Promise<boolean> {
      const res = await transport(`/api/posts/${postId}`, { method: 'DELETE' });
      return res.ok;
    },

    async submitPostForReview(postId: string): Promise<boolean> {
      const res = await transport(`/api/posts/${postId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'PENDING_REVIEW' }),
      });
      return res.ok;
    },
  };
}

export function createTagsRepository(transport: HttpTransport = apiFetch): TagsRepository {
  return {
    async fetchDirectory(
      params: {
        q?: string;
        sort?: TagDirectorySortMode;
        page?: number;
        pageSize?: number;
      } = {}
    ): Promise<TagsDirectoryResponse> {
      const query = new URLSearchParams();
      if (params.q && params.q.trim()) query.set('q', params.q.trim());
      if (params.sort) query.set('sort', params.sort);
      query.set('page', String(params.page ?? 1));
      query.set('pageSize', String(params.pageSize ?? 24));

      const res = await transport(`/api/tags/directory?${query.toString()}`);
      if (!res.ok) throw new Error(`Failed to load tags directory (${res.status})`);
      const data = await res.json();
      return {
        items: Array.isArray(data?.items) ? data.items : [],
        pagination: data?.pagination || {
          page: params.page ?? 1,
          pageSize: params.pageSize ?? 24,
          total: 0,
          totalPages: 1,
        },
        totalTags: typeof data?.totalTags === 'number' ? data.totalTags : 0,
      };
    },

    async fetchSynthesis(
      tagNameOrSlug: string,
      params: {
        sort?: TagSynthesisSortMode;
        page?: number;
        pageSize?: number;
      } = {}
    ): Promise<TagSynthesisResponse> {
      const query = new URLSearchParams();
      if (params.sort) query.set('sort', params.sort);
      query.set('page', String(params.page ?? 1));
      query.set('pageSize', String(params.pageSize ?? 20));

      const res = await transport(
        `/api/tags/${encodeURIComponent(tagNameOrSlug)}/synthesis?${query.toString()}`
      );
      if (!res.ok) throw new Error(`Failed to load tag synthesis (${res.status})`);
      const data = await res.json();
      return {
        tag: data?.tag || {
          id: null,
          name: tagNameOrSlug,
          slug: tagNameOrSlug.replace(/\s+/g, '-'),
          color: '#1E40AF',
          description: '',
        },
        passages: Array.isArray(data?.passages) ? data.passages : [],
        pagination: data?.pagination || {
          page: params.page ?? 1,
          pageSize: params.pageSize ?? 20,
          total: 0,
          totalPages: 1,
        },
        totalPassages: typeof data?.totalPassages === 'number' ? data.totalPassages : 0,
        sourcePosts: Array.isArray(data?.sourcePosts) ? data.sourcePosts : [],
        relatedTags: Array.isArray(data?.relatedTags) ? data.relatedTags : [],
      };
    },
  };
}

export function createMediaRepository(transport: HttpTransport = apiFetch): MediaRepository {
  return {
    async uploadFile(
      file: File,
      options?: { usageContext?: string; postId?: string }
    ): Promise<{ asset: MediaAssetRecord; deduplicated: boolean }> {
      const base64Data = await fileToBase64(file);
      const res = await transport('/api/files/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originalName: file.name,
          mimeType: file.type || inferMimeTypeFallback(file.name),
          base64Data,
          usageContext: options?.usageContext,
          postId: options?.postId,
        }),
      });
      if (!res.ok) {
        throw new Error('Failed to upload media file');
      }
      return res.json();
    },
  };
}

export function createTelemetryRepository(
  transport: HttpTransport = apiFetch
): TelemetryRepository {
  return {
    track(event: VisitorTelemetryEventInput): void {
      const path = browserRouterPort.getLocation().pathname;
      transport('/api/visitor/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: event.category,
          action: event.action,
          path,
          targetId: event.targetId || null,
          metadata: event.metadata || {},
        }),
      }).catch(() => {});
    },
  };
}

export const defaultOfflineRuntime: OfflineRuntimePort = {
  isOfflineActive: isOfflineEngineActive,
  hydrateFromHost: hydrateOfflineVaultFromTauri,
  getLocalVaultOwner: getDefaultLocalVaultOwner,
};

export function createDefaultArchitecture(
  transport: HttpTransport = apiFetch
): ArchitectureContainer {
  return {
    router: browserRouterPort,
    themeSurface: browserThemeSurfacePort,
    events: browserEventBusPort,
    offlineRuntime: defaultOfflineRuntime,
    auth: createAuthRepository(transport),
    visitor: createVisitorRepository(transport),
    posts: createPostsRepository(transport),
    tags: createTagsRepository(transport),
    media: createMediaRepository(transport),
    telemetry: createTelemetryRepository(transport),
  };
}

export const defaultArchitecture: ArchitectureContainer = createDefaultArchitecture();
