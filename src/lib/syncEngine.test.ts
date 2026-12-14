import { describe, it, expect } from 'vitest';
import type { PostRecord } from '../types/folio';
import {
  buildBidirectionalSyncPlan,
  buildLocalManifestItem,
  classifySyncPair,
  computePostContentFingerprint,
  toRemoteSyncMeta,
} from './syncEngine';

function makePost(overrides: Partial<PostRecord> = {}): PostRecord {
  return {
    id: overrides.id || 'post-1',
    slug: overrides.slug || 'post-1',
    title: overrides.title || 'معماری سکوت',
    coverImage: overrides.coverImage ?? null,
    status: overrides.status || 'DRAFT',
    direction: overrides.direction || 'RTL',
    justifyParagraphs: overrides.justifyParagraphs ?? true,
    contentBlocks: overrides.contentBlocks || [
      { id: 'b1', type: 'paragraph', content: 'متن پژوهش درباره هندسه نور در کویر.' },
    ],
    rawMarkdown: overrides.rawMarkdown || '',
    obsidianFolder: overrides.obsidianFolder ?? null,
    authorId: overrides.authorId || 'usr-1',
    authorName: overrides.authorName || 'نویسنده',
    authorUsername: overrides.authorUsername || 'writer',
    fields: overrides.fields || { subtitle: 'زیرعنوان' },
    tags: overrides.tags || ['معماری و هندسه', 'رساله پژوهشی'],
    lock: null,
    createdAt: overrides.createdAt || '2026-10-01T10:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-10-01T10:00:00.000Z',
    publishedAt: overrides.publishedAt ?? null,
  };
}

describe('syncEngine', () => {
  it('computes identical fingerprints regardless of tag order or updatedAt churn', () => {
    const p1 = makePost({
      tags: ['رساله پژوهشی', 'معماری و هندسه'],
      updatedAt: '2026-10-01T10:00:00.000Z',
    });
    const p2 = makePost({
      tags: ['معماری و هندسه', 'رساله پژوهشی'],
      updatedAt: '2026-12-01T12:00:00.000Z',
    });
    expect(computePostContentFingerprint(p1)).toBe(computePostContentFingerprint(p2));

    const p3 = makePost({ title: 'عنوان ویرایش‌شده' });
    expect(computePostContentFingerprint(p3)).not.toBe(computePostContentFingerprint(p1));
  });

  it('classifies all 6 bidirectional 3-way delta states accurately', () => {
    expect(classifySyncPair({ localFingerprint: 'aaa', remoteFingerprint: null, baseFingerprint: null })).toBe(
      'NEW_LOCAL'
    );
    expect(classifySyncPair({ localFingerprint: null, remoteFingerprint: 'bbb', baseFingerprint: null })).toBe(
      'NEW_REMOTE'
    );
    expect(classifySyncPair({ localFingerprint: 'aaa', remoteFingerprint: 'aaa', baseFingerprint: 'aaa' })).toBe(
      'UNCHANGED'
    );
    expect(classifySyncPair({ localFingerprint: 'bbb', remoteFingerprint: 'aaa', baseFingerprint: 'aaa' })).toBe(
      'LOCAL_AHEAD'
    );
    expect(classifySyncPair({ localFingerprint: 'aaa', remoteFingerprint: 'ccc', baseFingerprint: 'aaa' })).toBe(
      'SERVER_AHEAD'
    );
    expect(classifySyncPair({ localFingerprint: 'bbb', remoteFingerprint: 'ccc', baseFingerprint: 'aaa' })).toBe(
      'CONFLICT'
    );
  });

  it('builds a prioritized bidirectional sync plan with ownership checks and diff summaries', () => {
    const basePost = makePost({ id: 'srv-1', slug: 's1', title: 'رساله مشترک', authorId: 'usr-1' });
    const baseFp = computePostContentFingerprint(basePost);

    // 1. Conflicting post (both local & remote diverged from baseFp)
    const localConflict = makePost({
      id: 'local-c1',
      slug: 's1',
      title: 'رساله مشترک (ویرایش محلی)',
      contentBlocks: [
        { id: 'b1', type: 'paragraph', content: 'متن محلی جدید' },
        { id: 'b2', type: 'paragraph', content: 'بند دوم محلی' },
      ],
      tags: ['معماری و هندسه', 'تگ محلی'],
    });
    const remoteConflict = makePost({
      id: 'srv-1',
      slug: 's1',
      title: 'رساله مشترک (ویرایش سرور)',
      contentBlocks: [{ id: 'b1', type: 'paragraph', content: 'متن سرور جدید' }],
      tags: ['معماری و هندسه', 'تگ سرور'],
      authorId: 'usr-other',
    });

    // 2. Unchanged post
    const unchangedPost = makePost({ id: 'srv-2', slug: 's2', title: 'رساله همگام' });
    const unchangedFp = computePostContentFingerprint(unchangedPost);

    // 3. New local post
    const newLocalPost = makePost({ id: 'post-local-new', slug: 'local-new', title: 'یادداشت آفلاین جدید' });

    // 4. Remote-only post
    const newRemotePost = makePost({ id: 'srv-3', slug: 's3', title: 'رساله جدید تیمی' });

    const syncedIds = { 'local-c1': 'srv-1', 'srv-2': 'srv-2' };
    const syncedFps = { 'local-c1': baseFp, 'srv-2': unchangedFp };

    const plan = buildBidirectionalSyncPlan({
      localManifest: [
        buildLocalManifestItem(localConflict, syncedIds, syncedFps),
        buildLocalManifestItem(unchangedPost, syncedIds, syncedFps),
        buildLocalManifestItem(newLocalPost, syncedIds, syncedFps),
      ],
      remotePosts: [
        toRemoteSyncMeta(remoteConflict),
        toRemoteSyncMeta(unchangedPost),
        toRemoteSyncMeta(newRemotePost),
      ],
      currentUserId: 'usr-1',
      currentUserRole: 'EDITOR',
      includeRemoteOnly: true,
    });

    expect(plan.counts.CONFLICT).toBe(1);
    expect(plan.counts.NEW_LOCAL).toBe(1);
    expect(plan.counts.NEW_REMOTE).toBe(1);
    expect(plan.counts.UNCHANGED).toBe(1);

    // Conflicts are sorted first
    expect(plan.items[0].deltaState).toBe('CONFLICT');
    expect(plan.items[0].canPushToServer).toBe(false); // owned by usr-other and current user is EDITOR
    expect(plan.items[0].defaultResolution).toBe('keep_both');
    expect(plan.items[0].diffSummary?.titleChanged).toBe(true);
    expect(plan.items[0].diffSummary?.localBlockCount).toBe(2);
    expect(plan.items[0].diffSummary?.remoteBlockCount).toBe(1);
    expect(plan.items[0].diffSummary?.tagsAddedLocally).toEqual(['تگ محلی']);
    expect(plan.items[0].diffSummary?.tagsAddedRemotely).toEqual(['تگ سرور']);
  });
});
