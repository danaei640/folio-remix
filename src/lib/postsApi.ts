import { apiFetch } from './utils';
import type { PostRecord } from '../types/folio';
import type { SearchResults } from './searchQuery';
import type {
  TagDirectorySortMode,
  TagsDirectoryResponse,
  TagSynthesisResponse,
  TagSynthesisSortMode,
} from './tagSynthesis';
export type { SearchResults, ContentMatchSnippet, ParsedSearchClause, ParsedHeroSearchQuery } from './searchQuery';
export type {
  SynthesizedParagraphDTO,
  SynthesizedPostRef,
  TagDirectoryEntryDTO,
  TagDirectorySortMode,
  TagsDirectoryResponse,
  TagSynthesisResponse,
  TagSynthesisSortMode,
} from './tagSynthesis';

export type PostsSortMode = 'NEWEST' | 'OLDEST' | 'READING_TIME' | 'TITLE';

export interface PostFacetItem {
  name: string;
  count: number;
}

export interface PostFacets {
  total?: number;
  tags: PostFacetItem[];
  types: PostFacetItem[];
  fieldValues: Record<string, string[]>;
}

export interface PostsPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PostsPageResponse {
  posts: PostRecord[];
  pagination: PostsPagination;
  facets?: PostFacets;
  counts?: Record<string, number>;
}

export interface FetchPostsPageParams {
  page?: number;
  pageSize?: number;
  sort?: PostsSortMode;
  status?: string;
  type?: string;
  tag?: string;
  locked?: boolean;
  dynamicFilters?: Record<string, string>;
  includeFacets?: boolean;
  includeCounts?: boolean;
  search?: string;
}

function buildPageQuery(params: FetchPostsPageParams): string {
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

export async function fetchPostsPage(params: FetchPostsPageParams): Promise<PostsPageResponse> {
  const res = await apiFetch(`/api/posts?${buildPageQuery(params)}`);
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
}

export async function fetchPostDetail(idOrSlug: string): Promise<PostRecord | null> {
  const res = await apiFetch(`/api/posts/${encodeURIComponent(idOrSlug)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Failed to load post (${res.status})`);
  const data = await res.json();
  return data?.post || null;
}

export async function fetchPostSummaries(ids: string[]): Promise<PostRecord[]> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  const results: PostRecord[] = [];
  for (let index = 0; index < uniqueIds.length; index += 100) {
    const chunk = uniqueIds.slice(index, index + 100);
    const query = new URLSearchParams({ ids: chunk.join(',') });
    const res = await apiFetch(`/api/posts/summaries?${query.toString()}`);
    if (!res.ok) continue;
    const data = await res.json();
    if (Array.isArray(data?.posts)) results.push(...data.posts);
  }
  return results;
}

export async function fetchRecommendedPosts(
  excludePostId?: string,
  limit = 3
): Promise<PostRecord[]> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (excludePostId) query.set('excludeId', excludePostId);
  const res = await apiFetch(`/api/posts/recommended?${query.toString()}`);
  if (!res.ok) throw new Error(`Failed to load recommendations (${res.status})`);
  const data = await res.json();
  return Array.isArray(data?.posts) ? data.posts : [];
}

export async function fetchGraphPosts(releasedOnly = false): Promise<PostRecord[]> {
  const suffix = releasedOnly ? '?scope=released' : '';
  const res = await apiFetch(`/api/graph${suffix}`);
  if (!res.ok) throw new Error(`Failed to load graph (${res.status})`);
  const data = await res.json();
  return Array.isArray(data?.posts) ? data.posts : [];
}

export async function searchPosts(query: string): Promise<SearchResults> {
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
  const res = await apiFetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
  if (!res.ok) throw new Error(`Search request failed (${res.status})`);
  const data = await res.json();
  return {
    matchedTags: Array.isArray(data?.matchedTags) ? data.matchedTags : [],
    matchedTypes: Array.isArray(data?.matchedTypes) ? data.matchedTypes : [],
    matchedTitlePosts: Array.isArray(data?.matchedTitlePosts) ? data.matchedTitlePosts : [],
    matchedContentPosts: Array.isArray(data?.matchedContentPosts) ? data.matchedContentPosts : [],
    totalCount: typeof data?.totalCount === 'number' ? data.totalCount : 0,
  };
}

export async function fetchTagsDirectory(params: {
  q?: string;
  sort?: TagDirectorySortMode;
  page?: number;
  pageSize?: number;
} = {}): Promise<TagsDirectoryResponse> {
  const query = new URLSearchParams();
  if (params.q && params.q.trim()) query.set('q', params.q.trim());
  if (params.sort) query.set('sort', params.sort);
  query.set('page', String(params.page ?? 1));
  query.set('pageSize', String(params.pageSize ?? 24));

  const res = await apiFetch(`/api/tags/directory?${query.toString()}`);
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
}

export async function fetchTagSynthesis(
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

  const res = await apiFetch(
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
}
