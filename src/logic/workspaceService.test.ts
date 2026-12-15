import { describe, it, expect, vi } from 'vitest';
import type { ArchitectureContainer } from '../architecture/ports';
import type { PostRecord, UserRecord, VisitorProfile } from '../types/folio';
import {
  canUserAccessAdmin,
  canUserAccessEditor,
  resolveEffectiveEditorUser,
  resolvePostAuthRedirect,
} from './domain/accessControl';
import { parseRouteSnapshot, resolveActiveRoute } from './domain/routing';
import { createDefaultMonographPayload } from './domain/postFactory';
import {
  collectReferencedReaderPostIds,
  createWorkspaceService,
} from './services/workspaceService';

function createMockProfile(overrides: Partial<VisitorProfile> = {}): VisitorProfile {
  return {
    cookieHash: 'fl_test1234567890ab',
    consentAccepted: false,
    consentAcceptedAt: null,
    preferences: { darkMode: true },
    tagAffinity: {},
    readingHistory: [
      {
        postId: 'post-1',
        viewCount: 2,
        totalDwellSeconds: 120,
        maxScrollPct: 45,
        isLiked: false,
        firstReadAt: '2026-01-01T00:00:00Z',
        lastReadAt: '2026-01-02T00:00:00Z',
      },
    ],
    likedPostIds: [],
    readLaterPostIds: ['post-2'],
    postLikeCounts: {},
    notes: [
      {
        id: 'note-1',
        cookieHash: 'fl_test1234567890ab',
        postId: 'post-3',
        selectedText: 'quoted',
        noteText: 'note',
        color: 'amber',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
    firstSeenAt: '2026-01-01T00:00:00Z',
    lastSeenAt: '2026-01-02T00:00:00Z',
    ...overrides,
  };
}

function createMockArchitecture(): ArchitectureContainer {
  const mockUser: UserRecord = {
    id: 'u-1',
    username: 'editor_1',
    displayName: 'Editor One',
    role: 'EDITOR',
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
  };

  const mockProfile = createMockProfile();

  return {
    router: {
      getLocation: () => ({ pathname: '/posts', search: '' }),
      push: vi.fn(),
      subscribe: () => () => {},
    },
    themeSurface: {
      applyDarkMode: vi.fn(),
    },
    events: {
      emit: vi.fn(),
      subscribe: () => () => {},
    },
    offlineRuntime: {
      isOfflineActive: () => false,
      hydrateFromHost: vi.fn(async () => undefined),
      getLocalVaultOwner: (hash) => ({
        id: 'local',
        username: 'local',
        displayName: 'Local Vault',
        role: 'ADMIN',
        isActive: true,
        createdAt: '2026-01-01T00:00:00Z',
        linkedCookieHash: hash,
      }),
    },
    auth: {
      getCurrentUser: vi.fn(async () => ({ user: mockUser })),
      registerReaderAndMerge: vi.fn(async () => ({
        ok: true,
        token: 'tok-reg',
        mergedCookieHash: 'fl_merged0000000001',
        user: mockUser,
        profile: mockProfile,
      })),
      loginReaderAndMerge: vi.fn(async () => ({
        ok: false,
        error: 'Invalid credentials',
      })),
      logout: vi.fn(async () => undefined),
      persistAuthToken: vi.fn(),
      clearAuthToken: vi.fn(),
      persistVisitorCookieHash: vi.fn(),
      ensureVisitorCookieHash: vi.fn(() => 'fl_test1234567890ab'),
    },
    visitor: {
      getProfile: vi.fn(async () => mockProfile),
      acceptConsent: vi.fn(async () => ({ ...mockProfile, consentAccepted: true })),
      updatePreferences: vi.fn(async (prefs) => ({
        ...mockProfile,
        preferences: { ...mockProfile.preferences, ...prefs },
      })),
      toggleLike: vi.fn(async () => mockProfile),
      toggleReadLater: vi.fn(async () => mockProfile),
      createNote: vi.fn(async () => mockProfile),
      updateNote: vi.fn(async () => mockProfile),
      deleteNote: vi.fn(async () => mockProfile),
      recordReadingProgress: vi.fn(async () => mockProfile),
      resetProfile: vi.fn(async () => createMockProfile({ readingHistory: [] })),
    },
    posts: {
      getSchema: vi.fn(async () => ({ fields: [], tags: [] })),
      fetchPage: vi.fn(),
      fetchDetail: vi.fn(),
      fetchSummaries: vi.fn(async (ids: string[]) =>
        ids.map(
          (id: string) =>
            ({
              id,
              slug: id,
              title: `Post ${id}`,
            }) as PostRecord
        )
      ),
      fetchRecommended: vi.fn(async () => []),
      fetchGraphPosts: vi.fn(async () => []),
      search: vi.fn(),
      createPost: vi.fn(async (payload) => ({
        id: 'new-post-1',
        slug: 'new-post-1',
        title: payload.title,
      } as PostRecord)),
      deletePost: vi.fn(async () => true),
      submitPostForReview: vi.fn(async () => true),
    },
    tags: {
      fetchDirectory: vi.fn(),
      fetchSynthesis: vi.fn(),
    },
    media: {
      uploadFile: vi.fn(),
    },
    telemetry: {
      track: vi.fn(),
    },
  };
}

describe('Layer 2 Domain: accessControl & routing & postFactory', () => {
  const reader: UserRecord = {
    id: 'r1',
    username: 'reader',
    displayName: 'Reader',
    role: 'READER',
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
  };
  const editor: UserRecord = { ...reader, id: 'e1', role: 'EDITOR' };
  const admin: UserRecord = { ...reader, id: 'a1', role: 'ADMIN' };

  it('evaluates role-gating and offline local vault fallback deterministically', () => {
    expect(canUserAccessEditor(null, false)).toBe(false);
    expect(canUserAccessEditor(reader, false)).toBe(false);
    expect(canUserAccessEditor(reader, true)).toBe(true);
    expect(canUserAccessEditor(editor, false)).toBe(true);
    expect(canUserAccessAdmin(editor)).toBe(false);
    expect(canUserAccessAdmin(admin)).toBe(true);

    const localOwner = resolveEffectiveEditorUser({
      currentUser: reader,
      offlineModeActive: true,
      visitorCookieHash: 'fl_abc',
      buildLocalVaultOwner: (h) => ({ ...admin, linkedCookieHash: h }),
    });
    expect(localOwner?.role).toBe('ADMIN');
    expect(localOwner?.linkedCookieHash).toBe('fl_abc');

    expect(resolvePostAuthRedirect(reader, '/editor?id=1')).toBe('/posts');
    expect(resolvePostAuthRedirect(editor, '/editor', 'id=42')).toBe('/editor?id=42');
    expect(resolvePostAuthRedirect(admin)).toBe('/admin/users');
  });

  it('resolves all SPA URLs into discriminated ActiveRouteDescriptor objects', () => {
    expect(resolveActiveRoute(parseRouteSnapshot({ pathname: '/', search: '' }))).toEqual({
      kind: 'posts_index',
    });
    expect(resolveActiveRoute(parseRouteSnapshot({ pathname: '/tags', search: '' }))).toEqual({
      kind: 'tags_directory',
    });
    expect(
      resolveActiveRoute(parseRouteSnapshot({ pathname: '/tags/%D9%87%D9%86%D8%B1', search: '' }))
    ).toEqual({
      kind: 'tag_detail',
      tagName: 'هنر',
    });
    expect(
      resolveActiveRoute(parseRouteSnapshot({ pathname: '/posts/monograph-1', search: '?resume=1' }))
    ).toEqual({
      kind: 'post_detail',
      postIdOrSlug: 'monograph-1',
      autoResume: true,
    });
    expect(
      resolveActiveRoute(parseRouteSnapshot({ pathname: '/editor', search: '?id=p-99' }))
    ).toEqual({
      kind: 'editor_post',
      postId: 'p-99',
    });
    expect(
      resolveActiveRoute(parseRouteSnapshot({ pathname: '/editor/files', search: '' }))
    ).toEqual({
      kind: 'editor_files',
    });
  });

  it('builds deterministic default monograph payloads', () => {
    const fixedDate = new Date('2026-05-10T12:00:00Z');
    const payload = createDefaultMonographPayload(fixedDate);
    expect(payload.status).toBe('DRAFT');
    expect(payload.direction).toBe('RTL');
    expect(payload.fields.issueDate).toBe('2026-05-10');
    expect(payload.contentBlocks[0].id).toBe(`blk-${fixedDate.getTime()}`);
  });
});

describe('Layer 2 Service: WorkspaceService runs completely headless against mock ports', () => {
  it('hydrates host runtime, loads session + schema + profile, and surfaces preferredDarkMode', async () => {
    const arch = createMockArchitecture();
    const service = createWorkspaceService(arch);

    const snapshot = await service.hydrateAndBootstrap();
    expect(arch.offlineRuntime.hydrateFromHost).toHaveBeenCalledTimes(1);
    expect(snapshot.user?.username).toBe('editor_1');
    expect(snapshot.preferredDarkMode).toBe(true);
  });

  it('persists auth token and merged visitor hash on registerReaderAndMerge and handles login errors cleanly', async () => {
    const arch = createMockArchitecture();
    const service = createWorkspaceService(arch);

    const reg = await service.registerReaderAndMerge({
      username: 'new_reader',
      displayName: 'New Reader',
      password: 'secret',
    });
    expect(reg.ok).toBe(true);
    expect(arch.auth.persistAuthToken).toHaveBeenCalledWith('tok-reg');
    expect(arch.auth.persistVisitorCookieHash).toHaveBeenCalledWith('fl_merged0000000001');

    const loginFail = await service.loginReaderAndMerge({
      username: 'bad',
      password: 'wrong',
    });
    expect(loginFail).toEqual({ ok: false, error: 'Invalid credentials' });
  });

  it('collects unique referenced reader post IDs and fetches only uncached summaries', async () => {
    const arch = createMockArchitecture();
    const service = createWorkspaceService(arch);
    const profile = createMockProfile();

    const ids = collectReferencedReaderPostIds(profile);
    expect(ids.sort()).toEqual(['post-1', 'post-2', 'post-3']);

    const fetched = await service.fetchMissingReaderPosts(ids, {
      'post-1': { id: 'post-1' } as PostRecord,
    });
    expect(arch.posts.fetchSummaries).toHaveBeenCalledWith(['post-2', 'post-3']);
    expect(fetched.map((p) => p.id)).toEqual(['post-2', 'post-3']);
  });

  it('creates draft posts and tracks tag telemetry purely via ports', async () => {
    const arch = createMockArchitecture();
    const service = createWorkspaceService(arch);

    const created = await service.createNewDraftPost(new Date('2026-06-01T00:00:00Z'));
    expect(created?.id).toBe('new-post-1');
    expect(arch.posts.createPost).toHaveBeenCalledTimes(1);

    service.trackTagArticleView('معماری');
    expect(arch.telemetry.track).toHaveBeenCalledWith({
      category: 'FEATURE_USE',
      action: 'tag_article_view',
      targetId: 'معماری',
      metadata: { tag: 'معماری' },
    });
  });
});
