import { describe, it, expect, beforeEach } from 'vitest';
import {
  normalizeForTagMatch,
  countTagMentionsInText,
  extractSynthesizedTagParagraphs,
  buildTagsDirectory,
  buildTagSynthesis,
  parseTagDirectorySort,
  parseTagSynthesisSort,
} from './tagSynthesis';
import {
  handleOfflineApiRequest,
  loadLocalOfflineVault,
  saveLocalOfflineVault,
} from './offlineEngine';
import type { PostRecord, TagRecord } from '../types/folio';

function makePost(overrides: Partial<PostRecord> & { id: string; title: string }): PostRecord {
  const now = '2026-03-01T10:00:00.000Z';
  return {
    slug: overrides.id,
    coverImage: null,
    status: 'RELEASED',
    direction: 'RTL',
    justifyParagraphs: true,
    contentBlocks: [],
    rawMarkdown: '',
    obsidianFolder: null,
    authorId: 'usr-admin-01',
    authorName: 'دکتر مهرداد رادمنش',
    authorUsername: 'admin',
    fields: { type: 'رساله پژوهشی', issueDate: '2026-03-01' },
    tags: [],
    lock: null,
    createdAt: now,
    updatedAt: now,
    publishedAt: now,
    ...overrides,
  };
}

const SAMPLE_TAGS: TagRecord[] = [
  {
    id: 'tag-1',
    name: 'معماری و هندسه',
    slug: 'معماری-و-هندسه',
    color: '#1D4ED8',
    description: 'مطالعات هندسه نور و تناسبات فضایی',
    postCount: 2,
  },
  {
    id: 'tag-2',
    name: 'سفال و سرامیک',
    slug: 'سفال-و-سرامیک',
    color: '#0F766E',
    description: 'لعاب لاجوردی و کارگاه‌های کاشان',
    postCount: 1,
  },
  {
    id: 'tag-3',
    name: 'کتاب‌آرایی',
    slug: 'کتاب-آرایی',
    color: '#4338CA',
    description: 'نسخ خطی و تذهیب',
    postCount: 1,
  },
];

const SAMPLE_POSTS: PostRecord[] = [
  makePost({
    id: 'post-1',
    title: 'معماری سکوت در کویر',
    publishedAt: '2026-03-10T10:00:00.000Z',
    fields: { type: 'رساله پژوهشی', issueDate: '2026-03-10' },
    tags: ['معماری و هندسه', 'سفال و سرامیک'],
    contentBlocks: [
      {
        id: 'b1',
        type: 'paragraph',
        content: 'در سنت #معماری و هندسه ایرانی، معماری و هندسه نور را زنده می‌کند.',
        direction: 'RTL',
      },
      {
        id: 'b2',
        type: 'blockquote',
        content: 'پیوند سفال و سرامیک با کاشی‌کاری لاجوردی در گنبدخانه‌ها.',
        direction: 'RTL',
      },
    ],
  }),
  makePost({
    id: 'post-2',
    title: 'تذهیب و مسطره',
    publishedAt: '2026-02-05T10:00:00.000Z',
    fields: { type: 'مطالعه آرشیوی', issueDate: '2026-02-05' },
    tags: ['کتاب‌آرایی', 'معماری و هندسه'],
    contentBlocks: [
      {
        id: 'b3',
        type: 'callout',
        calloutTitle: 'یادداشت آرشیوی',
        content: 'نظم صفحه‌آرایی در #کتاب-آرایی هم‌راستا با معماری و هندسه است.',
        direction: 'RTL',
      },
      {
        id: 'b4',
        type: 'ul',
        content: '',
        direction: 'RTL',
        listItems: [
          { text: 'بررسی نسبت طلایی در معماری و هندسه' },
          { text: 'موردی نامرتبط' },
        ],
      },
    ],
  }),
  makePost({
    id: 'post-draft-secret',
    title: 'پیش‌نویس محرمانه',
    status: 'DRAFT',
    publishedAt: null,
    tags: ['معماری و هندسه'],
    contentBlocks: [
      {
        id: 'b-secret',
        type: 'paragraph',
        content: 'این متن پیش‌نویس درباره معماری و هندسه هرگز نباید عمومی شود.',
        direction: 'RTL',
      },
    ],
  }),
  makePost({
    id: 'post-pending-secret',
    title: 'در انتظار تایید',
    status: 'PENDING_REVIEW',
    publishedAt: null,
    tags: ['معماری و هندسه'],
    contentBlocks: [
      {
        id: 'b-pending',
        type: 'paragraph',
        content: 'مطلب در صف بررسی درباره معماری و هندسه.',
        direction: 'RTL',
      },
    ],
  }),
];

describe('tagSynthesis domain engine', () => {
  it('normalizes Arabic kaf/yeh and zero-width characters', () => {
    expect(normalizeForTagMatch('كتاب\u200Cآرايي   سنتي')).toBe('کتاب آرایی سنتی');
  });

  it('counts both tag name mentions and hyphenated hashtag slug mentions', () => {
    const count = countTagMentionsInText(
      'پژوهش درباره کتاب‌آرایی و ارجاع به #کتاب-آرایی در مکتب هرات',
      'کتاب‌آرایی',
      'کتاب-آرایی'
    );
    expect(count).toBe(2);
  });

  it('extracts paragraphs, blockquotes, callouts, and list items while excluding unreleased posts', () => {
    const passages = extractSynthesizedTagParagraphs(
      SAMPLE_POSTS,
      'معماری و هندسه',
      'معماری-و-هندسه'
    );
    expect(passages.length).toBe(3);
    expect(passages.map((p) => p.blockType).sort()).toEqual(['callout', 'list', 'paragraph']);
    // Must never leak DRAFT or PENDING_REVIEW posts
    expect(passages.every((p) => p.post.id !== 'post-draft-secret')).toBe(true);
    expect(passages.every((p) => p.post.id !== 'post-pending-secret')).toBe(true);
    // Block b1 mentions the tag twice
    const b1 = passages.find((p) => p.blockId === 'b1');
    expect(b1?.mentionCount).toBe(2);
  });

  it('builds a filtered, sorted, and paginated tags directory', () => {
    const page1 = buildTagsDirectory(SAMPLE_POSTS, SAMPLE_TAGS, {
      sort: 'PASSAGES',
      page: 1,
      pageSize: 2,
    });
    expect(page1.totalTags).toBe(3);
    expect(page1.pagination).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    expect(page1.items.length).toBe(2);
    expect(page1.items[0].name).toBe('معماری و هندسه');
    expect(page1.items[0].passageCount).toBe(3);
    expect(page1.items[0].sourcePostCount).toBe(2);
    expect(page1.items[0].relatedTags.length).toBeGreaterThan(0);

    const filtered = buildTagsDirectory(SAMPLE_POSTS, SAMPLE_TAGS, {
      q: 'کاشان',
      sort: 'ALPHA',
      page: 1,
      pageSize: 10,
    });
    expect(filtered.items.length).toBe(1);
    expect(filtered.items[0].name).toBe('سفال و سرامیک');
  });

  it('builds a paginated synthesized tag monograph supporting slug resolution and sort modes', () => {
    const byDensity = buildTagSynthesis(SAMPLE_POSTS, SAMPLE_TAGS, 'معماری-و-هندسه', {
      sort: 'DENSITY',
      page: 1,
      pageSize: 2,
    });
    expect(byDensity.tag.name).toBe('معماری و هندسه');
    expect(byDensity.totalPassages).toBe(3);
    expect(byDensity.passages.length).toBe(2);
    expect(byDensity.passages[0].blockId).toBe('b1');
    expect(byDensity.sourcePosts.map((p) => p.id).sort()).toEqual(['post-1', 'post-2']);

    const page2 = buildTagSynthesis(SAMPLE_POSTS, SAMPLE_TAGS, 'معماری و هندسه', {
      sort: 'OLDEST',
      page: 2,
      pageSize: 2,
    });
    expect(page2.passages.length).toBe(1);
    expect(page2.passages[0].post.id).toBe('post-1');
  });

  it('allowlists sort query parameters safely', () => {
    expect(parseTagDirectorySort('posts')).toBe('POSTS');
    expect(parseTagDirectorySort('INVALID')).toBe('PASSAGES');
    expect(parseTagSynthesisSort('density')).toBe('DENSITY');
    expect(parseTagSynthesisSort('DROP TABLE')).toBe('NEWEST');
  });
});

describe('offlineEngine Phase 5 tag endpoints parity', () => {
  beforeEach(() => {
    const store: Record<string, string> = {};
    const mockStorage: Storage = {
      getItem: (key: string) => (key in store ? store[key] : null),
      setItem: (key: string, value: string) => {
        store[key] = String(value);
      },
      removeItem: (key: string) => {
        delete store[key];
      },
      clear: () => {
        for (const k of Object.keys(store)) delete store[k];
      },
      key: (index: number) => Object.keys(store)[index] ?? null,
      get length() {
        return Object.keys(store).length;
      },
    };
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStorage,
      configurable: true,
      writable: true,
    });

    const vault = loadLocalOfflineVault('fl_test_visitor');
    vault.posts = SAMPLE_POSTS;
    vault.tags = SAMPLE_TAGS;
    saveLocalOfflineVault(vault);
  });

  it('serves /api/tags/directory and /api/tags/:tag/synthesis offline with identical structure', async () => {
    const dirRes = await handleOfflineApiRequest(
      '/api/tags/directory?sort=PASSAGES&page=1&pageSize=2',
      { method: 'GET' },
      'fl_test_visitor'
    );
    expect(dirRes.ok).toBe(true);
    const dirJson = (await dirRes.json()) as ReturnType<typeof buildTagsDirectory>;
    expect(dirJson.totalTags).toBe(3);
    expect(dirJson.items[0].name).toBe('معماری و هندسه');
    expect(dirJson.items[0].passageCount).toBe(3);

    const synthRes = await handleOfflineApiRequest(
      `/api/tags/${encodeURIComponent('معماری و هندسه')}/synthesis?sort=DENSITY&page=1&pageSize=2`,
      { method: 'GET' },
      'fl_test_visitor'
    );
    expect(synthRes.ok).toBe(true);
    const synthJson = (await synthRes.json()) as ReturnType<typeof buildTagSynthesis>;
    expect(synthJson.totalPassages).toBe(3);
    expect(synthJson.passages.length).toBe(2);
    expect(synthJson.passages[0].mentionCount).toBe(2);
    expect(synthJson.sourcePosts.every((p) => p.id !== 'post-draft-secret')).toBe(true);
  });
});
