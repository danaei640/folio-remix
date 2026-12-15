import type {
  FieldDefinition,
  MediaAssetRecord,
  PostRecord,
  TagRecord,
  UserRecord,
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
import type {
  FetchPostsPageParams,
  PostsPageResponse,
} from '../lib/postsApi';

/**
 * LAYER 1 (ARCHITECTURE) — PORT CONTRACTS
 *
 * All infrastructure boundaries (HTTP/Express, Tauri IPC, SQLite/Offline Vault,
 * browser storage, routing, theme surface, event bus) are exposed to the Logic
 * layer exclusively through these interfaces.
 *
 * Changing transport (e.g., Express -> Tauri IPC -> GraphQL) or swapping the
 * entire UI layer requires zero edits to the Logic layer.
 */

export type HttpTransport = (input: string, init?: RequestInit) => Promise<Response>;

export interface RouteLocationSnapshot {
  pathname: string;
  search: string;
}

export interface RouterPort {
  getLocation(): RouteLocationSnapshot;
  push(url: string): void;
  subscribe(listener: (next: RouteLocationSnapshot) => void): () => void;
}

export interface CookiePort {
  read(name: string): string | null;
  write(name: string, value: string, days?: number): void;
}

export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type ThemeModePreference = 'light' | 'dark' | 'system';

export interface ThemeSurfacePort {
  applyDarkMode(darkMode: boolean): void;
  readThemeMode?(): ThemeModePreference | null;
  writeThemeMode?(mode: ThemeModePreference): void;
  getSystemPrefersDark?(): boolean;
  subscribeSystemTheme?(listener: (prefersDark: boolean) => void): () => void;
}

export interface AppEventBusPort {
  emit(eventName: string): void;
  subscribe(eventName: string, listener: () => void): () => void;
}

export interface OfflineRuntimePort {
  isOfflineActive(): boolean;
  hydrateFromHost(): Promise<unknown>;
  getLocalVaultOwner(visitorHash: string): UserRecord;
}

export interface AuthSessionSnapshot {
  user: UserRecord | null;
}

export interface SchemaSnapshot {
  fields: FieldDefinition[];
  tags: TagRecord[];
}

export interface AuthMergeResult {
  ok: boolean;
  error?: string;
  token?: string;
  mergedCookieHash?: string;
  user?: UserRecord;
  profile?: VisitorProfile;
}

export interface RegisterReaderInput {
  username: string;
  displayName: string;
  password: string;
  pendingLikePostId?: string;
  pendingReadLaterPostId?: string;
}

export interface LoginReaderInput {
  username: string;
  password: string;
  pendingLikePostId?: string;
  pendingReadLaterPostId?: string;
}

export interface AuthRepository {
  getCurrentUser(): Promise<AuthSessionSnapshot>;
  registerReaderAndMerge(payload: RegisterReaderInput): Promise<AuthMergeResult>;
  loginReaderAndMerge(payload: LoginReaderInput): Promise<AuthMergeResult>;
  logout(): Promise<void>;
  persistAuthToken(token: string): void;
  clearAuthToken(): void;
  persistVisitorCookieHash(hash: string): void;
  ensureVisitorCookieHash(): string;
}

export interface VisitorRepository {
  getProfile(): Promise<VisitorProfile | null>;
  acceptConsent(): Promise<VisitorProfile | null>;
  updatePreferences(prefs: Partial<VisitorPreferences>): Promise<VisitorProfile | null>;
  toggleLike(postId: string): Promise<VisitorProfile | null>;
  toggleReadLater(postId: string): Promise<VisitorProfile | null>;
  createNote(
    postId: string,
    selectedText: string,
    noteText: string
  ): Promise<VisitorProfile | null>;
  updateNote(noteId: string, noteText: string): Promise<VisitorProfile | null>;
  deleteNote(noteId: string): Promise<VisitorProfile | null>;
  recordReadingProgress(input: {
    postId: string;
    dwellSecondsDelta: number;
    scrollPct: number;
    incrementView?: boolean;
  }): Promise<VisitorProfile | null>;
  resetProfile(): Promise<VisitorProfile | null>;
}

export interface CreatePostPayload {
  title: string;
  coverImage: string | null;
  status: 'DRAFT' | 'PENDING_REVIEW' | 'REJECTED' | 'RELEASED';
  direction: 'RTL' | 'LTR' | 'AUTO';
  justifyParagraphs: boolean;
  contentBlocks: PostRecord['contentBlocks'];
  rawMarkdown: string;
  fields: PostRecord['fields'];
  tags: string[];
}

export interface PostsRepository {
  getSchema(): Promise<SchemaSnapshot>;
  fetchPage(params: FetchPostsPageParams): Promise<PostsPageResponse>;
  fetchDetail(idOrSlug: string): Promise<PostRecord | null>;
  fetchSummaries(ids: string[]): Promise<PostRecord[]>;
  fetchRecommended(excludePostId?: string, limit?: number): Promise<PostRecord[]>;
  fetchGraphPosts(releasedOnly?: boolean): Promise<PostRecord[]>;
  search(query: string): Promise<SearchResults>;
  createPost(payload: CreatePostPayload): Promise<PostRecord | null>;
  deletePost(postId: string): Promise<boolean>;
  submitPostForReview(postId: string): Promise<boolean>;
}

export interface TagsRepository {
  fetchDirectory(params?: {
    q?: string;
    sort?: TagDirectorySortMode;
    page?: number;
    pageSize?: number;
  }): Promise<TagsDirectoryResponse>;
  fetchSynthesis(
    tagNameOrSlug: string,
    params?: {
      sort?: TagSynthesisSortMode;
      page?: number;
      pageSize?: number;
    }
  ): Promise<TagSynthesisResponse>;
}

export interface MediaRepository {
  uploadFile(
    file: File,
    options?: { usageContext?: string; postId?: string }
  ): Promise<{ asset: MediaAssetRecord; deduplicated: boolean }>;
}

export interface TelemetryRepository {
  track(event: VisitorTelemetryEventInput): void;
}

export interface ArchitectureContainer {
  router: RouterPort;
  themeSurface: ThemeSurfacePort;
  events: AppEventBusPort;
  offlineRuntime: OfflineRuntimePort;
  auth: AuthRepository;
  visitor: VisitorRepository;
  posts: PostsRepository;
  tags: TagsRepository;
  media: MediaRepository;
  telemetry: TelemetryRepository;
}
