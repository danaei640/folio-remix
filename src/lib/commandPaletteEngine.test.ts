import { describe, it, expect } from 'vitest';
import type { PostRecord, TagRecord } from '../types/folio';
import {
  buildWorkspaceActions,
  filterCommandPaletteItems,
  stepPaletteIndex,
} from './commandPaletteEngine';

const sampleLabels = {
  navPosts: 'رساله‌ها و مقالات',
  navTags: 'واژه‌نامه و موضوعات',
  navEditor: 'میز تحریریه',
  navAdmin: 'مدیریت سامانه',
  newPost: 'نگارش رساله جدید',
  openLibrary: 'کتابخانه شخصی',
  openGraph: 'شبکه پیوندهای مفهومی',
  toggleTheme: 'تغییر حالت روشن/تیره',
  openShortcuts: 'راهنمای میانبرهای کیبورد',
  openDesktop: 'نسخه دسکتاپ',
  openTeamSync: 'همگام‌سازی با سرور تیم',
};

const samplePosts: PostRecord[] = [
  {
    id: 'p1',
    slug: 'post-clay',
    title: 'کیمیای سفال و سرامیک زرین‌فام',
    coverImage: null,
    status: 'RELEASED',
    direction: 'RTL',
    justifyParagraphs: false,
    contentBlocks: [],
    rawMarkdown: '',
    authorId: 'u1',
    authorName: 'سهراب',
    authorUsername: 'sohrab',
    fields: { type: 'جستار تحلیلی', subtitle: 'لعاب‌های خاکستر نیشابور' },
    tags: ['سفال و سرامیک'],
    lock: null,
    createdAt: '',
    updatedAt: '',
    publishedAt: '',
  },
  {
    id: 'p2',
    slug: 'post-arch',
    title: 'معماری سکوت در کویر مرکزی',
    coverImage: null,
    status: 'RELEASED',
    direction: 'RTL',
    justifyParagraphs: false,
    contentBlocks: [],
    rawMarkdown: '',
    authorId: 'u1',
    authorName: 'آرشام',
    authorUsername: 'arsham',
    fields: { type: 'رساله پژوهشی' },
    tags: ['معماری و هندسه'],
    lock: null,
    createdAt: '',
    updatedAt: '',
    publishedAt: '',
  },
];

const sampleTags: TagRecord[] = [
  { id: 't1', name: 'سفال و سرامیک', slug: 'سفال-و-سرامیک', color: '#1E40AF', description: 'پژوهش سفالگری' },
  { id: 't2', name: 'معماری و هندسه', slug: 'معماری-و-هندسه', color: '#1E40AF', description: 'هندسه نور و فضا' },
];

describe('commandPaletteEngine', () => {
  it('builds role-gated workspace actions properly for guest vs admin', () => {
    const guestActions = buildWorkspaceActions({
      canAccessEditor: false,
      canAccessAdmin: false,
      offlineModeActive: false,
      darkMode: false,
      labels: sampleLabels,
    });
    expect(guestActions.some((a) => a.actionId === 'new_post')).toBe(false);
    expect(guestActions.some((a) => a.actionId === 'nav_admin')).toBe(false);

    const adminActions = buildWorkspaceActions({
      canAccessEditor: true,
      canAccessAdmin: true,
      offlineModeActive: false,
      darkMode: false,
      labels: sampleLabels,
    });
    expect(adminActions.some((a) => a.actionId === 'new_post')).toBe(true);
    expect(adminActions.some((a) => a.actionId === 'nav_admin')).toBe(true);
    expect(adminActions.some((a) => a.actionId === 'open_team_sync')).toBe(true);
  });

  it('matches Persian/Arabic normalized queries across posts, tags, and actions', () => {
    const actions = buildWorkspaceActions({
      canAccessEditor: true,
      canAccessAdmin: false,
      offlineModeActive: false,
      darkMode: false,
      labels: sampleLabels,
    });

    // Arabic kaf/yeh should still match Persian سفال
    const results = filterCommandPaletteItems({
      query: 'سراميك',
      posts: samplePosts,
      tags: sampleTags,
      actions,
    });

    expect(results.some((r) => r.kind === 'post' && r.targetPostId === 'p1')).toBe(true);
    expect(results.some((r) => r.kind === 'tag' && r.targetTagName === 'سفال و سرامیک')).toBe(true);
    expect(results.some((r) => r.targetPostId === 'p2')).toBe(false);
  });

  it('wraps keyboard selection index cleanly', () => {
    expect(stepPaletteIndex(0, -1, 5)).toBe(4);
    expect(stepPaletteIndex(4, 1, 5)).toBe(0);
    expect(stepPaletteIndex(2, 1, 5)).toBe(3);
    expect(stepPaletteIndex(0, 1, 0)).toBe(0);
  });
});
