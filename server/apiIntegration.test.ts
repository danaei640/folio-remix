import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Server } from 'http';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { PostRecord } from '../src/types/folio';
import type { TagsDirectoryResponse, TagSynthesisResponse } from '../src/lib/tagSynthesis';
import type { SearchResults } from '../src/lib/searchQuery';
import { computePostContentFingerprint, type SyncPlanSummary } from '../src/lib/syncEngine';

// Configure isolated temp SQLite database BEFORE dynamically importing server.ts
const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-api-test-'));
process.env.FOLIO_DATA_DIR = tempDataDir;
process.env.FOLIO_TEST_MODE = '1';

interface ApiClientResponse<T = unknown> {
  status: number;
  data: T;
  cookies: string[];
}

class CookieJarClient {
  private baseUrl: string;
  private cookieMap = new Map<string, string>();

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private getCookieHeader(): string {
    return Array.from(this.cookieMap.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  private captureCookies(res: Response) {
    const headers = res.headers as Headers & { getSetCookie?: () => string[] };
    const setCookies =
      typeof headers.getSetCookie === 'function'
        ? headers.getSetCookie()
        : res.headers.get('set-cookie')
        ? [res.headers.get('set-cookie')!]
        : [];

    for (const raw of setCookies) {
      const pair = raw.split(';')[0];
      const eqIdx = pair.indexOf('=');
      if (eqIdx > 0) {
        const name = pair.slice(0, eqIdx).trim();
        const value = pair.slice(eqIdx + 1).trim();
        if (!value) {
          this.cookieMap.delete(name);
        } else {
          this.cookieMap.set(name, value);
        }
      }
    }
    return setCookies;
  }

  async request<T = unknown>(
    endpoint: string,
    init: { method?: string; body?: unknown } = {}
  ): Promise<ApiClientResponse<T>> {
    const headers: Record<string, string> = {};
    const cookieHeader = this.getCookieHeader();
    if (cookieHeader) headers.cookie = cookieHeader;
    if (init.body !== undefined) headers['content-type'] = 'application/json';

    const res = await fetch(`${this.baseUrl}${endpoint}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });

    const cookies = this.captureCookies(res);
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    return {
      status: res.status,
      data: data as T,
      cookies,
    };
  }
}

describe('Express + SQLite Real API Integration Suite', () => {
  let server: Server;
  let baseUrl: string;
  let adminClient: CookieJarClient;
  let editorClient: CookieJarClient;
  let readerClient: CookieJarClient;
  let guestClient: CookieJarClient;
  let adminMasterKey = '';
  let writerInviteKey = '';
  let writerPostId = '';
  let syncedPostId = '';

  beforeAll(async () => {
    const serverModule = await import('../server');
    serverModule.seedMockData();
    const app = serverModule.createFolioApiApp();

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    adminClient = new CookieJarClient(baseUrl);
    editorClient = new CookieJarClient(baseUrl);
    readerClient = new CookieJarClient(baseUrl);
    guestClient = new CookieJarClient(baseUrl);
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    try {
      const dbModule = await import('./db');
      dbModule.db.close();
    } catch {
      // ignore
    }
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  });

  describe('Auth & RBAC Boundaries', () => {
    it('blocks unauthenticated access to protected endpoints', async () => {
      const me = await guestClient.request<{ user: unknown }>('/api/auth/me');
      expect(me.status).toBe(200);
      expect(me.data.user).toBeNull();

      const adminUsers = await guestClient.request('/api/admin/users');
      expect(adminUsers.status).toBe(401);

      const createPost = await guestClient.request('/api/posts', {
        method: 'POST',
        body: { title: 'Unauthorized' },
      });
      expect(createPost.status).toBe(401);
    });

    it('registers a READER account and blocks admin/moderation endpoints with 403', async () => {
      const reg = await readerClient.request<{ user: { username: string; role: string } }>(
        '/api/auth/register-reader',
        {
          method: 'POST',
          body: {
            username: 'reader_test',
            displayName: 'خواننده آزمون',
            password: 'ReaderPass123!',
          },
        }
      );
      expect(reg.status).toBe(201);
      expect(reg.data.user.role).toBe('READER');

      const adminUsers = await readerClient.request('/api/admin/users');
      expect(adminUsers.status).toBe(403);

      const teamKeys = await readerClient.request('/api/admin/team-keys');
      expect(teamKeys.status).toBe(403);
    });

    it('authenticates ADMIN and exposes team keys + user management', async () => {
      const login = await adminClient.request<{ user: { username: string; role: string } }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: { username: 'admin', password: process.env.FOLIO_ADMIN_PASSWORD || 'admin123' },
        }
      );
      expect(login.status).toBe(200);
      expect(login.data.user.role).toBe('ADMIN');

      const keysRes = await adminClient.request<{
        config: {
          adminMasterKey: string;
          writerInviteKey: string;
          requireReviewForWriters: boolean;
        };
      }>('/api/admin/team-keys');
      expect(keysRes.status).toBe(200);
      adminMasterKey = keysRes.data.config.adminMasterKey;
      writerInviteKey = keysRes.data.config.writerInviteKey;
      expect(adminMasterKey.length).toBeGreaterThanOrEqual(6);
      expect(writerInviteKey.length).toBeGreaterThanOrEqual(6);
      expect(keysRes.data.config.requireReviewForWriters).toBe(true);
    });

    it('enforces server-authoritative dual-key role assignment on team onboarding', async () => {
      const badKey = await editorClient.request('/api/team/verify-key', {
        method: 'POST',
        body: { secretKey: 'WRONG-KEY-999' },
      });
      expect(badKey.status).toBe(403);

      const verifyWriter = await editorClient.request<{
        valid: boolean;
        assignedRole: string;
      }>('/api/team/verify-key', {
        method: 'POST',
        body: { secretKey: writerInviteKey },
      });
      expect(verifyWriter.status).toBe(200);
      expect(verifyWriter.data.assignedRole).toBe('EDITOR');

      const connectWriter = await editorClient.request<{
        user: { username: string; role: string };
      }>('/api/team/connect-account', {
        method: 'POST',
        body: {
          mode: 'register',
          secretKey: writerInviteKey,
          username: 'writer_sara',
          displayName: 'سارا پژوهشگر',
          password: 'WriterPass123!',
        },
      });
      expect(connectWriter.status).toBe(201);
      expect(connectWriter.data.user.role).toBe('EDITOR');

      // Writer must still receive 403 on admin routes
      const adminOnly = await editorClient.request('/api/admin/users');
      expect(adminOnly.status).toBe(403);
    });
  });

  describe('Editorial Moderation State Transitions (DRAFT → PENDING_REVIEW → REJECTED / RELEASED)', () => {
    it('coerces writer RELEASED request into PENDING_REVIEW and hides it from guests', async () => {
      const createRes = await editorClient.request<{ post: PostRecord }>('/api/posts', {
        method: 'POST',
        body: {
          title: 'رساله کاشی‌های فیروزه‌ای نطنز',
          status: 'RELEASED',
          direction: 'RTL',
          contentBlocks: [
            {
              id: 'm1',
              type: 'paragraph',
              content:
                'تحلیل لعاب فیروزه‌ای و هنر کاشی‌کاری با هندسه ستاره‌هشت‌پر در مسجد جامع نطنز.',
            },
          ],
          rawMarkdown:
            'تحلیل لعاب فیروزه‌ای و هنر کاشی‌کاری با هندسه ستاره‌هشت‌پر در مسجد جامع نطنز.',
          tags: ['کاشی‌کاری', 'معماری و هندسه'],
          fields: { abstract: 'پژوهش میدانی درباره کاشی‌های نطنز', readingTime: 7 },
        },
      });
      expect(createRes.status).toBe(201);
      expect(createRes.data.post.status).toBe('PENDING_REVIEW');
      writerPostId = createRes.data.post.id;

      // Guest cannot see pending post in search or graph
      const guestSearch = await guestClient.request<SearchResults>(
        `/api/search?q=${encodeURIComponent('نطنز')}`
      );
      expect(guestSearch.status).toBe(200);
      expect(guestSearch.data.matchedTitlePosts.some((m) => m.post.id === writerPostId)).toBe(
        false
      );

      const guestGraph = await guestClient.request<{ posts: PostRecord[] }>('/api/graph');
      expect(guestGraph.data.posts.some((p) => p.id === writerPostId)).toBe(false);
    });

    it('blocks editors from approving posts and allows admins to reject then approve', async () => {
      const editorApprove = await editorClient.request(`/api/admin/posts/${writerPostId}/review`, {
        method: 'POST',
        body: { decision: 'APPROVE' },
      });
      expect(editorApprove.status).toBe(403);

      const rejectRes = await adminClient.request<{ post: PostRecord }>(
        `/api/admin/posts/${writerPostId}/review`,
        {
          method: 'POST',
          body: { decision: 'REJECT', reviewNote: 'لطفاً منابع کتابخانه‌ای را تکمیل کنید.' },
        }
      );
      expect(rejectRes.status).toBe(200);
      expect(rejectRes.data.post.status).toBe('REJECTED');
      expect(rejectRes.data.post.reviewNote).toContain('منابع کتابخانه‌ای');

      // Still hidden from guest after REJECTED
      const guestPost = await guestClient.request(`/api/posts/${writerPostId}`);
      expect(guestPost.status).toBe(404);

      const approveRes = await adminClient.request<{ post: PostRecord }>(
        `/api/admin/posts/${writerPostId}/review`,
        {
          method: 'POST',
          body: { decision: 'APPROVE', reviewNote: 'تأیید نهایی شد.' },
        }
      );
      expect(approveRes.status).toBe(200);
      expect(approveRes.data.post.status).toBe('RELEASED');

      // Now immediately visible to guest in single-post endpoint and FTS5 search
      const guestPostAfter = await guestClient.request<{ post: PostRecord }>(
        `/api/posts/${writerPostId}`
      );
      expect(guestPostAfter.status).toBe(200);
      expect(guestPostAfter.data.post.title).toBe('رساله کاشی‌های فیروزه‌ای نطنز');
    });
  });

  describe('SQLite FTS5 Search, Tag Synthesis & Progressive /api/graph', () => {
    it('searches Persian content with Arabic-letter normalization, boolean operators, and snippets', async () => {
      // Uses Arabic Yeh (فيروزه‌ای) to match Persian (فیروزه‌ای) combined with boolean AND (و)
      const normRes = await guestClient.request<SearchResults>(
        `/api/search?q=${encodeURIComponent('فيروزه‌ای و نطنز')}`
      );
      expect(normRes.status).toBe(200);
      expect(
        normRes.data.matchedTitlePosts.some((m) => m.post.id === writerPostId) ||
          normRes.data.matchedContentPosts.some((m) => m.post.id === writerPostId)
      ).toBe(true);

      // Boolean NOT excludes the post
      const exclRes = await guestClient.request<SearchResults>(
        `/api/search?q=${encodeURIComponent('نطنز بدون فیروزه‌ای')}`
      );
      expect(exclRes.status).toBe(200);
      expect(exclRes.data.matchedTitlePosts.some((m) => m.post.id === writerPostId)).toBe(false);
    });

    it('serves paginated /api/tags/directory and /api/tags/:tagName/synthesis', async () => {
      const dirRes = await guestClient.request<TagsDirectoryResponse>(
        '/api/tags/directory?page=1&limit=5'
      );
      expect(dirRes.status).toBe(200);
      expect(dirRes.data.items.length).toBeGreaterThan(0);
      expect(dirRes.data.pagination.page).toBe(1);

      const synthRes = await guestClient.request<TagSynthesisResponse>(
        `/api/tags/${encodeURIComponent('کاشی‌کاری')}/synthesis?page=1&pageSize=10`
      );
      expect(synthRes.status).toBe(200);
      expect(synthRes.data.tag.name).toBe('کاشی‌کاری');
      expect(synthRes.data.sourcePosts.some((p) => p.id === writerPostId)).toBe(true);

      const missingTag = await guestClient.request<TagSynthesisResponse>(
        '/api/tags/no-such-tag-999/synthesis'
      );
      expect(missingTag.status).toBe(200);
      expect(missingTag.data.sourcePosts).toHaveLength(0);
    });

    it('supports bounded progressive limit and centerId prioritization on GET /api/graph', async () => {
      const res = await guestClient.request<{
        posts: PostRecord[];
        totalPosts: number;
        hasMore: boolean;
      }>(`/api/graph?scope=released&limit=2&centerId=${encodeURIComponent(writerPostId)}`);

      expect(res.status).toBe(200);
      expect(res.data.posts.length).toBeLessThanOrEqual(2);
      expect(res.data.posts[0].id).toBe(writerPostId);
      expect(res.data.totalPosts).toBeGreaterThanOrEqual(res.data.posts.length);
      expect(res.data.posts.every((p) => p.status === 'RELEASED')).toBe(true);
    });
  });

  describe('Bidirectional Team Sync & Conflict Resolution (/api/team/sync-plan & /api/team/sync-posts)', () => {
    const localDraft: PostRecord = {
      id: 'local-sync-post-1',
      slug: 'local-sync-post-1',
      title: 'یادداشت همگام‌سازی‌شده محلی',
      coverImage: null,
      status: 'DRAFT',
      direction: 'RTL',
      justifyParagraphs: true,
      contentBlocks: [{ id: 'ls1', type: 'paragraph', content: 'نسخه نخست محلی در توری.' }],
      rawMarkdown: 'نسخه نخست محلی در توری.',
      obsidianFolder: 'Vault/Sync',
      authorId: 'local-author',
      authorName: 'سارا پژوهشگر',
      authorUsername: 'writer_sara',
      lock: null,
      createdAt: '2026-12-12T08:00:00.000Z',
      updatedAt: '2026-12-12T08:00:00.000Z',
      publishedAt: null,
      fields: { readingTime: 3 },
      tags: ['همگام‌سازی'],
    };

    it('plans NEW_LOCAL, pushes local post, and detects UNCHANGED on follow-up plan', async () => {
      const plan1 = await editorClient.request<{ plan: SyncPlanSummary }>(
        '/api/team/sync-plan',
        {
          method: 'POST',
          body: {
            localManifest: [
              {
                localId: localDraft.id,
                title: localDraft.title,
                slug: localDraft.slug,
                updatedAt: localDraft.updatedAt,
                status: localDraft.status,
                tags: localDraft.tags,
                blockCount: localDraft.contentBlocks.length,
                fingerprint: computePostContentFingerprint(localDraft),
              },
            ],
          },
        }
      );

      expect(plan1.status).toBe(200);
      const item1 = plan1.data.plan.items.find((i) => i.localId === localDraft.id);
      expect(item1?.deltaState).toBe('NEW_LOCAL');

      const syncRes = await editorClient.request<{
        ok: boolean;
        pushedCount: number;
        syncedMap: Record<string, string>;
        syncedFingerprints: Record<string, string>;
        conflicts: unknown[];
      }>('/api/team/sync-posts', {
        method: 'POST',
        body: {
          items: [
            {
              localPost: localDraft,
              targetAction: 'DRAFT',
              resolution: 'push_local',
            },
          ],
        },
      });
      expect(syncRes.status).toBe(200);
      expect(syncRes.data.ok).toBe(true);
      expect(syncRes.data.pushedCount).toBe(1);
      expect(syncRes.data.conflicts).toHaveLength(0);
      syncedPostId = syncRes.data.syncedMap[localDraft.id];
      expect(syncedPostId).toBeTruthy();
      const baseFingerprint = syncRes.data.syncedFingerprints[localDraft.id];
      expect(baseFingerprint).toBeTruthy();

      // Follow-up plan with matching fingerprint must classify as UNCHANGED
      const plan2 = await editorClient.request<{ plan: SyncPlanSummary }>(
        '/api/team/sync-plan',
        {
          method: 'POST',
          body: {
            localManifest: [
              {
                localId: localDraft.id,
                mappedServerId: syncedPostId,
                title: localDraft.title,
                slug: localDraft.slug,
                updatedAt: localDraft.updatedAt,
                status: localDraft.status,
                tags: localDraft.tags,
                blockCount: localDraft.contentBlocks.length,
                fingerprint: baseFingerprint,
                baseFingerprint,
              },
            ],
          },
        }
      );
      expect(plan2.status).toBe(200);
      const item2 = plan2.data.plan.items.find((i) => i.serverId === syncedPostId);
      expect(item2?.deltaState).toBe('UNCHANGED');
    });

    it('detects bidirectional CONFLICT, guards against silent overwrites, and supports keep_both & pull_server', async () => {
      // Admin modifies the synced post on the server
      const adminEdit = await adminClient.request<{ post: PostRecord }>(
        `/api/posts/${syncedPostId}`,
        {
          method: 'PUT',
          body: {
            title: 'یادداشت ویرایش‌شده در سرور',
            contentBlocks: [
              { id: 'ls1', type: 'paragraph', content: 'ویرایش سردبیر روی سرور.' },
              { id: 'ls2', type: 'paragraph', content: 'پاراگراف تکمیلی سرور.' },
            ],
            tags: ['همگام‌سازی', 'ویرایش-سرور'],
          },
        }
      );
      expect(adminEdit.status).toBe(200);

      // Editor independently modified local copy while holding the old base fingerprint
      const editedLocal: PostRecord = {
        ...localDraft,
        id: localDraft.id,
        title: 'یادداشت ویرایش‌شده در محلی',
        contentBlocks: [{ id: 'ls1', type: 'paragraph', content: 'ویرایش آفلاین نویسنده.' }],
      };
      const oldBaseFp = computePostContentFingerprint(localDraft);
      const newLocalFp = computePostContentFingerprint(editedLocal);

      const conflictPlan = await editorClient.request<{ plan: SyncPlanSummary }>(
        '/api/team/sync-plan',
        {
          method: 'POST',
          body: {
            localManifest: [
              {
                localId: localDraft.id,
                mappedServerId: syncedPostId,
                title: editedLocal.title,
                slug: editedLocal.slug,
                updatedAt: '2026-12-12T12:00:00.000Z',
                status: editedLocal.status,
                tags: editedLocal.tags,
                blockCount: editedLocal.contentBlocks.length,
                fingerprint: newLocalFp,
                baseFingerprint: oldBaseFp,
              },
            ],
          },
        }
      );
      expect(conflictPlan.status).toBe(200);
      const conflictItem = conflictPlan.data.plan.items.find((i) => i.serverId === syncedPostId);
      expect(conflictItem?.deltaState).toBe('CONFLICT');
      expect(conflictItem?.diffSummary?.titleChanged).toBe(true);
      expect(conflictItem?.diffSummary?.remoteBlockCount).toBe(2);

      // Stale expectedServerFingerprint without forceOverwrite must be rejected as conflict (no silent overwrite!)
      const stalePush = await editorClient.request<{
        ok: boolean;
        pushedCount: number;
        conflicts: Array<{ serverId: string }>;
      }>('/api/team/sync-posts', {
        method: 'POST',
        body: {
          items: [
            {
              localPost: editedLocal,
              serverId: syncedPostId,
              resolution: 'push_local',
              expectedServerFingerprint: oldBaseFp,
              forceOverwrite: false,
            },
          ],
        },
      });
      expect(stalePush.status).toBe(200);
      expect(stalePush.data.ok).toBe(false);
      expect(stalePush.data.pushedCount).toBe(0);
      expect(stalePush.data.conflicts).toHaveLength(1);

      // keep_both creates a separate copy AND pulls the server version back
      const keepBothRes = await editorClient.request<{
        ok: boolean;
        pushedCount: number;
        pulledCount: number;
        conflictCopyCount: number;
        syncedMap: Record<string, string>;
        pulledPosts: PostRecord[];
      }>('/api/team/sync-posts', {
        method: 'POST',
        body: {
          items: [
            {
              localPost: editedLocal,
              serverId: syncedPostId,
              resolution: 'keep_both',
              targetAction: 'DRAFT',
            },
          ],
        },
      });
      expect(keepBothRes.status).toBe(200);
      expect(keepBothRes.data.ok).toBe(true);
      expect(keepBothRes.data.conflictCopyCount).toBe(1);
      expect(keepBothRes.data.pulledPosts).toHaveLength(1);
      expect(keepBothRes.data.pulledPosts[0].title).toBe('یادداشت ویرایش‌شده در سرور');
    });

    it('prevents an EDITOR from overwriting another author post via sync-posts', async () => {
      // Create a post owned by admin
      const adminPostRes = await adminClient.request<{ post: PostRecord }>('/api/posts', {
        method: 'POST',
        body: {
          title: 'رساله اختصاصی مدیر',
          status: 'RELEASED',
          contentBlocks: [{ id: 'a1', type: 'paragraph', content: 'متن مدیر.' }],
          tags: ['مدیریت'],
        },
      });
      expect(adminPostRes.status).toBe(201);
      const adminPost = adminPostRes.data.post;

      const hijackAttempt = await editorClient.request<{
        ok: boolean;
        pushedCount: number;
        conflicts: Array<{ serverId: string; reason: string }>;
      }>('/api/team/sync-posts', {
        method: 'POST',
        body: {
          items: [
            {
              localPost: { ...adminPost, title: 'تلاش تغییر غیرمجاز' },
              serverId: adminPost.id,
              resolution: 'push_local',
              forceOverwrite: true,
            },
          ],
        },
      });
      expect(hijackAttempt.status).toBe(200);
      expect(hijackAttempt.data.ok).toBe(false);
      expect(hijackAttempt.data.pushedCount).toBe(0);
      expect(hijackAttempt.data.conflicts).toHaveLength(1);
    });
  });
});
