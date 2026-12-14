import { describe, it, expect, beforeEach } from 'vitest';
import {
  applyPulledPostsToOfflineVault,
  getMockOfflineSeed,
  handleOfflineApiRequest,
  loadLocalOfflineVault,
  saveLocalOfflineVault,
} from './offlineEngine';
import { computePostContentFingerprint } from './syncEngine';
import type { TagsDirectoryResponse, TagSynthesisResponse } from './tagSynthesis';
import type { PostRecord } from '../types/folio';

const VISITOR_HASH = 'parity_test_visitor';

if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map<string, string>();
  const memoryStorage: Storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
}

describe('Offline Engine API & Sync Parity', () => {
  beforeEach(() => {
    localStorage.clear();
    saveLocalOfflineVault(getMockOfflineSeed(VISITOR_HASH));
  });

  it('serves paginated /api/posts with sorting and released scope', async () => {
    const res = await handleOfflineApiRequest(
      '/api/posts?page=1&pageSize=2&sort=TITLE&scope=released',
      { method: 'GET' },
      VISITOR_HASH
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      posts: PostRecord[];
      pagination: { page: number; pageSize: number; total: number };
    };

    expect(body.posts.length).toBeLessThanOrEqual(2);
    expect(body.pagination.page).toBe(1);
    expect(body.pagination.pageSize).toBe(2);
    expect(body.pagination.total).toBeGreaterThanOrEqual(body.posts.length);
    expect(body.posts.every((p) => p.status === 'RELEASED')).toBe(true);
  });

  it('serves /api/posts/summaries by comma-separated IDs', async () => {
    const vault = loadLocalOfflineVault(VISITOR_HASH);
    const firstId = vault.posts[0].id;
    const res = await handleOfflineApiRequest(
      `/api/posts/summaries?ids=${encodeURIComponent(firstId)}`,
      { method: 'GET' },
      VISITOR_HASH
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { posts: PostRecord[] };
    expect(body.posts).toHaveLength(1);
    expect(body.posts[0].id).toBe(firstId);
  });

  it('serves lightweight /api/graph index matching released scope', async () => {
    const res = await handleOfflineApiRequest(
      '/api/graph?scope=released',
      { method: 'GET' },
      VISITOR_HASH
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { posts: PostRecord[] };
    expect(body.posts.length).toBeGreaterThan(0);
    expect(body.posts.every((p) => p.status === 'RELEASED')).toBe(true);
  });

  it('serves paginated /api/tags/directory and /api/tags/:tagName/synthesis with offline parity', async () => {
    const dirRes = await handleOfflineApiRequest(
      '/api/tags/directory?page=1&limit=10',
      { method: 'GET' },
      VISITOR_HASH
    );
    expect(dirRes.status).toBe(200);
    const dirData = (await dirRes.json()) as TagsDirectoryResponse;
    expect(dirData.items.length).toBeGreaterThan(0);

    const firstTag = dirData.items[0].name;
    const synthRes = await handleOfflineApiRequest(
      `/api/tags/${encodeURIComponent(firstTag)}/synthesis?page=1&limit=5`,
      { method: 'GET' },
      VISITOR_HASH
    );
    expect(synthRes.status).toBe(200);
    const synthData = (await synthRes.json()) as TagSynthesisResponse;
    expect(synthData.tag.name).toBe(firstTag);
    expect(synthData.sourcePosts.length).toBeGreaterThan(0);

    const missingRes = await handleOfflineApiRequest(
      '/api/tags/nonexistent-tag-xyz/synthesis',
      { method: 'GET' },
      VISITOR_HASH
    );
    expect(missingRes.status).toBe(200);
    const missingData = (await missingRes.json()) as TagSynthesisResponse;
    expect(missingData.sourcePosts).toHaveLength(0);
    expect(missingData.totalPassages).toBe(0);
  });

  it('creates, updates, and deletes posts locally via offline API routes', async () => {
    const createRes = await handleOfflineApiRequest(
      '/api/posts',
      {
        method: 'POST',
        body: JSON.stringify({
          title: 'رساله آزمون آفلاین',
          status: 'DRAFT',
          direction: 'RTL',
          contentBlocks: [{ id: 'b1', type: 'paragraph', content: 'متن پیش‌نویس محلی' }],
          tags: ['آزمون'],
        }),
      },
      VISITOR_HASH
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { post: PostRecord };
    expect(created.post.title).toBe('رساله آزمون آفلاین');

    const updateRes = await handleOfflineApiRequest(
      `/api/posts/${created.post.id}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          title: 'رساله آزمون ویرایش‌شده',
          status: 'RELEASED',
        }),
      },
      VISITOR_HASH
    );
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as { post: PostRecord };
    expect(updated.post.title).toBe('رساله آزمون ویرایش‌شده');
    expect(updated.post.status).toBe('RELEASED');

    const delRes = await handleOfflineApiRequest(
      `/api/posts/${created.post.id}`,
      { method: 'DELETE' },
      VISITOR_HASH
    );
    expect(delRes.status).toBe(200);

    const vault = loadLocalOfflineVault(VISITOR_HASH);
    expect(vault.posts.some((p) => p.id === created.post.id)).toBe(false);
  });

  it('merges pulled server posts into local vault and persists sync fingerprints', () => {
    const serverPost: PostRecord = {
      id: 'srv-pulled-99',
      slug: 'srv-pulled-99',
      title: 'رساله دریافتی از سرور',
      coverImage: null,
      status: 'RELEASED',
      direction: 'RTL',
      justifyParagraphs: true,
      contentBlocks: [{ id: 'sb1', type: 'paragraph', content: 'محتوای همگام‌سازی‌شده از سرور.' }],
      rawMarkdown: 'محتوای همگام‌سازی‌شده از سرور.',
      obsidianFolder: null,
      authorId: 'u-admin',
      authorName: 'مدیر مسئول',
      authorUsername: 'admin',
      lock: null,
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-12T00:00:00.000Z',
      publishedAt: '2026-12-10T00:00:00.000Z',
      fields: { readingTime: 4 },
      tags: ['همگام‌سازی'],
    };

    const appliedCount = applyPulledPostsToOfflineVault([serverPost], VISITOR_HASH);
    expect(appliedCount).toBe(1);

    const vault = loadLocalOfflineVault(VISITOR_HASH);
    const stored = vault.posts.find((p) => p.id === 'srv-pulled-99');
    expect(stored?.title).toBe('رساله دریافتی از سرور');
    expect(computePostContentFingerprint(stored!)).toBe(computePostContentFingerprint(serverPost));

    // Re-applying an updated server version overwrites the local copy cleanly without duplicates
    const updatedServerPost: PostRecord = { ...serverPost, title: 'رساله به‌روزرسانی‌شده سرور' };
    const reapplied = applyPulledPostsToOfflineVault([updatedServerPost], VISITOR_HASH);
    expect(reapplied).toBe(1);
    const vaultAfter = loadLocalOfflineVault(VISITOR_HASH);
    expect(vaultAfter.posts.filter((p) => p.id === 'srv-pulled-99')).toHaveLength(1);
    expect(vaultAfter.posts.find((p) => p.id === 'srv-pulled-99')?.title).toBe(
      'رساله به‌روزرسانی‌شده سرور'
    );
  });
});
