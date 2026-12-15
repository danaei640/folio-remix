import { describe, it, expect } from 'vitest';
import type { PostRecord } from '../types/folio';
import {
  normalizeWikiTarget,
  extractWikiLinksFromText,
  computeDocumentBacklinks,
} from './backlinksEngine';

function makePost(overrides: Partial<PostRecord>): PostRecord {
  return {
    id: overrides.id || 'p-1',
    slug: overrides.slug || 'post-1',
    title: overrides.title || 'عنوان پیش‌فرض',
    coverImage: null,
    status: 'RELEASED',
    direction: 'RTL',
    justifyParagraphs: false,
    contentBlocks: overrides.contentBlocks || [],
    rawMarkdown: overrides.rawMarkdown || '',
    authorId: 'u-1',
    authorName: 'نویسنده',
    authorUsername: 'author',
    fields: overrides.fields || {},
    tags: overrides.tags || [],
    lock: null,
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-10-01T00:00:00Z',
    publishedAt: '2026-10-01T00:00:00Z',
    ...overrides,
  };
}

describe('backlinksEngine', () => {
  it('normalizes Persian/Arabic variants and ZWNJ consistently', () => {
    expect(normalizeWikiTarget('كيمياي سفال‌سازی')).toBe(normalizeWikiTarget('کیمیای سفال سازی'));
  });

  it('extracts standard, aliased, and heading wikilinks while ignoring media embeds', () => {
    const text = 'در کنار ![[photo.jpg]] به [[معماری سکوت#مقرنس|معماری کویر]] و [[کیمیای سفال]] بنگرید.';
    const links = extractWikiLinksFromText(text);
    expect(links).toHaveLength(2);
    expect(links[0]).toMatchObject({ target: 'معماری سکوت', alias: 'معماری کویر' });
    expect(links[1]).toMatchObject({ target: 'کیمیای سفال', alias: null });
  });

  it('computes incoming backlinks with snippets and outgoing resolved/unresolved links', () => {
    const target = makePost({
      id: 'post-arch',
      slug: 'post-architecture-silence',
      title: 'معماری سکوت: هندسه نور',
      contentBlocks: [
        {
          id: 'b1',
          type: 'paragraph',
          content: 'مقایسه با [[کیمیای سفال و سرامیک|سفال نیشابور]] و [[یادداشت مفقود]].',
        },
      ],
    });

    const citingA = makePost({
      id: 'post-clay',
      slug: 'post-tactile-clay',
      title: 'کیمیای سفال و سرامیک',
      contentBlocks: [
        {
          id: 'c1',
          type: 'paragraph',
          content: 'همان‌گونه که در [[معماری سکوت: هندسه نور]] بررسی شد، بازتاب نور حیاتی است.',
        },
      ],
    });

    const citingB = makePost({
      id: 'post-summary-only',
      slug: 'post-summary',
      title: 'گزارش آرشیوی',
      contentBlocks: [],
      outgoingWikiLinks: ['post-architecture-silence'],
      fields: { abstract: 'ارجاع خلاصه‌شده از متادیتای گراف.' },
    });

    const result = computeDocumentBacklinks(target, [target, citingA, citingB]);

    expect(result.incoming).toHaveLength(2);
    expect(result.incoming.map((i) => i.sourcePost.id).sort()).toEqual([
      'post-clay',
      'post-summary-only',
    ]);
    const clayLink = result.incoming.find((i) => i.sourcePost.id === 'post-clay');
    expect(clayLink?.snippet).toContain('معماری سکوت');

    expect(result.outgoing).toHaveLength(2);
    expect(result.outgoing[0].resolvedPost?.id).toBe('post-clay');
    expect(result.outgoing[1].resolvedPost).toBeNull();
    expect(result.unresolvedOutgoingCount).toBe(1);
  });

  it('reflects live unsaved editor block overrides immediately', () => {
    const target = makePost({
      id: 'post-draft',
      slug: 'draft-1',
      title: 'پیش‌نویس جدید',
      contentBlocks: [],
    });
    const existing = makePost({
      id: 'post-clay',
      slug: 'post-tactile-clay',
      title: 'کیمیای سفال',
    });

    const result = computeDocumentBacklinks(target, [target, existing], {
      blocks: [{ id: 'live-1', type: 'paragraph', content: 'ارجاع تازه به [[کیمیای سفال]].' }],
    });

    expect(result.outgoing).toHaveLength(1);
    expect(result.outgoing[0].resolvedPost?.id).toBe('post-clay');
    expect(result.unresolvedOutgoingCount).toBe(0);
  });
});
