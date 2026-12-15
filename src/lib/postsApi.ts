/**
 * Backwards-compatible repository facade delegating all calls to Layer 1
 * Architecture repositories (`defaultArchitecture.posts` & `defaultArchitecture.tags`).
 */

import type { PostRecord } from '../types/folio';
import type { SearchResults } from './searchQuery';
import type {
  TagDirectorySortMode,
  TagsDirectoryResponse,
  TagSynthesisResponse,
  TagSynthesisSortMode,
} from './tagSynthesis';
import { defaultArchitecture } from '../architecture/repositories';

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

export function fetchPostsPage(params: FetchPostsPageParams): Promise<PostsPageResponse> {
  return defaultArchitecture.posts.fetchPage(params);
}

export function fetchPostDetail(idOrSlug: string): Promise<PostRecord | null> {
  return defaultArchitecture.posts.fetchDetail(idOrSlug);
}

export function fetchPostSummaries(ids: string[]): Promise<PostRecord[]> {
  return defaultArchitecture.posts.fetchSummaries(ids);
}

export function fetchRecommendedPosts(
  excludePostId?: string,
  limit = 3
): Promise<PostRecord[]> {
  return defaultArchitecture.posts.fetchRecommended(excludePostId, limit);
}

export function fetchGraphPosts(releasedOnly = false): Promise<PostRecord[]> {
  return defaultArchitecture.posts.fetchGraphPosts(releasedOnly);
}

export function searchPosts(query: string): Promise<SearchResults> {
  return defaultArchitecture.posts.search(query);
}

export function fetchTagsDirectory(params?: {
  q?: string;
  sort?: TagDirectorySortMode;
  page?: number;
  pageSize?: number;
}): Promise<TagsDirectoryResponse> {
  return defaultArchitecture.tags.fetchDirectory(params);
}

export function fetchTagSynthesis(
  tagNameOrSlug: string,
  params?: {
    sort?: TagSynthesisSortMode;
    page?: number;
    pageSize?: number;
  }
): Promise<TagSynthesisResponse> {
  return defaultArchitecture.tags.fetchSynthesis(tagNameOrSlug, params);
}
