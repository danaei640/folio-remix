import { describe, it, expect, beforeEach } from 'vitest';
import { handleOfflineApiRequest, saveLocalOfflineVault, getMockOfflineSeed } from './offlineEngine';
import type { SearchResults } from './searchQuery';

const VISITOR_HASH = 'test_visitor_hash';

// Minimal in-memory localStorage so the offline vault persists in the Node test env.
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

describe('Offline /api/search route parity', () => {
  beforeEach(() => {
    // Fresh installs start empty; tests opt into the sample vault explicitly.
    saveLocalOfflineVault(getMockOfflineSeed(VISITOR_HASH));
  });

  it('returns categorized matches for single Persian word', async () => {
    const res = await handleOfflineApiRequest('/api/search?q=معماری', { method: 'GET' }, VISITOR_HASH);
    expect(res).not.toBeNull();
    const data = (await res.json()) as SearchResults;

    expect(data.totalCount).toBeGreaterThan(0);
    // Matched tag containing 'معماری'
    expect(data.matchedTags.some((t) => t.name.includes('معماری'))).toBe(true);
    // Matched title of released architecture post
    expect(data.matchedTitlePosts.some((item) => item.post.id === 'post-architecture-silence')).toBe(true);
    // Draft or pending posts must NOT be returned for guests
    expect(data.matchedTitlePosts.some((item) => item.post.status !== 'RELEASED')).toBe(false);
  });

  it('handles logical boolean operators in search', async () => {
    // "معماری و کویر" should match post-architecture-silence
    const res1 = await handleOfflineApiRequest('/api/search?q=معماری%20و%20کویر', { method: 'GET' }, VISITOR_HASH);
    const data1 = (await res1.json()) as SearchResults;
    expect(data1.matchedTitlePosts.some((item) => item.post.id === 'post-architecture-silence')).toBe(true);

    // "معماری بدون کویر" should exclude post-architecture-silence
    const res2 = await handleOfflineApiRequest('/api/search?q=معماری%20بدون%20کویر', { method: 'GET' }, VISITOR_HASH);
    const data2 = (await res2.json()) as SearchResults;
    expect(data2.matchedTitlePosts.some((item) => item.post.id === 'post-architecture-silence')).toBe(false);
  });

  it('extracts content snippets with matched terms', async () => {
    const res = await handleOfflineApiRequest('/api/search?q=مقرنس', { method: 'GET' }, VISITOR_HASH);
    const data = (await res.json()) as SearchResults;
    expect(data.matchedContentPosts.length).toBeGreaterThan(0);
    const snip = data.matchedContentPosts[0].snippets[0];
    expect(snip).toBeDefined();
    expect(snip.matchedText).toBe('مقرنس');
  });
});
