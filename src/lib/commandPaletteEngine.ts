import type { PostRecord, TagRecord } from '../types/folio';
import { normalizeWikiTarget } from './backlinksEngine';

export type CommandItemKind = 'action' | 'post' | 'tag';

export interface CommandPaletteItem {
  id: string;
  kind: CommandItemKind;
  title: string;
  subtitle?: string;
  meta?: string;
  shortcut?: string;
  keywords?: string[];
  targetPostId?: string;
  targetTagName?: string;
  actionId?:
    | 'nav_posts'
    | 'nav_tags'
    | 'nav_editor'
    | 'nav_admin'
    | 'new_post'
    | 'open_library'
    | 'open_graph'
    | 'toggle_theme'
    | 'open_shortcuts'
    | 'open_desktop'
    | 'open_team_sync';
}

export interface CommandActionContext {
  canAccessEditor: boolean;
  canAccessAdmin: boolean;
  offlineModeActive: boolean;
  darkMode: boolean;
  labels: {
    navPosts: string;
    navTags: string;
    navEditor: string;
    navAdmin: string;
    newPost: string;
    openLibrary: string;
    openGraph: string;
    toggleTheme: string;
    openShortcuts: string;
    openDesktop: string;
    openTeamSync: string;
  };
}

export function buildWorkspaceActions(ctx: CommandActionContext): CommandPaletteItem[] {
  const items: CommandPaletteItem[] = [
    {
      id: 'act-nav-posts',
      kind: 'action',
      title: ctx.labels.navPosts,
      shortcut: 'Alt+1',
      actionId: 'nav_posts',
      keywords: ['posts', 'home', 'archive', 'مقالات', 'رساله', 'آرشیو'],
    },
    {
      id: 'act-nav-tags',
      kind: 'action',
      title: ctx.labels.navTags,
      shortcut: 'Alt+2',
      actionId: 'nav_tags',
      keywords: ['tags', 'glossary', 'topics', 'موضوعات', 'واژه', 'برچسب'],
    },
    {
      id: 'act-open-library',
      kind: 'action',
      title: ctx.labels.openLibrary,
      shortcut: 'Alt+L',
      actionId: 'open_library',
      keywords: ['library', 'history', 'notes', 'کتابخانه', 'یادداشت', 'پیشینه'],
    },
    {
      id: 'act-open-graph',
      kind: 'action',
      title: ctx.labels.openGraph,
      shortcut: 'Alt+G',
      actionId: 'open_graph',
      keywords: ['graph', 'network', 'wikilink', 'شبکه', 'پیوند', 'گراف'],
    },
    {
      id: 'act-toggle-theme',
      kind: 'action',
      title: ctx.labels.toggleTheme,
      shortcut: 'Alt+D',
      actionId: 'toggle_theme',
      keywords: ['theme', 'dark', 'light', 'تم', 'تیره', 'روشن'],
    },
    {
      id: 'act-open-shortcuts',
      kind: 'action',
      title: ctx.labels.openShortcuts,
      shortcut: 'Shift+?',
      actionId: 'open_shortcuts',
      keywords: ['shortcuts', 'keyboard', 'help', 'میانبر', 'کیبورد', 'راهنما'],
    },
  ];

  if (ctx.canAccessEditor) {
    items.unshift(
      {
        id: 'act-new-post',
        kind: 'action',
        title: ctx.labels.newPost,
        actionId: 'new_post',
        keywords: ['new', 'create', 'write', 'draft', 'نگارش', 'جدید', 'رساله'],
      },
      {
        id: 'act-nav-editor',
        kind: 'action',
        title: ctx.labels.navEditor,
        shortcut: 'Alt+3',
        actionId: 'nav_editor',
        keywords: ['editor', 'studio', 'drafts', 'میز تحریریه', 'ویرایشگر'],
      }
    );
  }

  if (ctx.canAccessAdmin) {
    items.push({
      id: 'act-nav-admin',
      kind: 'action',
      title: ctx.labels.navAdmin,
      actionId: 'nav_admin',
      keywords: ['admin', 'moderation', 'users', 'مدیریت', 'کاربران', 'بررسی'],
    });
  }

  if (ctx.canAccessEditor || ctx.offlineModeActive) {
    items.push(
      {
        id: 'act-open-desktop',
        kind: 'action',
        title: ctx.labels.openDesktop,
        actionId: 'open_desktop',
        keywords: ['desktop', 'offline', 'tauri', 'vault', 'آفلاین', 'دسکتاپ'],
      },
      {
        id: 'act-open-team-sync',
        kind: 'action',
        title: ctx.labels.openTeamSync,
        actionId: 'open_team_sync',
        keywords: ['sync', 'team', 'server', 'همگام', 'سرور', 'تیم'],
      }
    );
  }

  return items;
}

function scoreMatch(queryNorm: string, haystackNorm: string): number {
  if (!queryNorm) return 1;
  if (haystackNorm === queryNorm) return 100;
  if (haystackNorm.startsWith(queryNorm)) return 70;
  if (haystackNorm.includes(queryNorm)) return 45;

  const tokens = queryNorm.split(' ').filter(Boolean);
  if (tokens.length > 1 && tokens.every((tok) => haystackNorm.includes(tok))) {
    return 35;
  }
  return 0;
}

export function filterCommandPaletteItems(params: {
  query: string;
  posts: PostRecord[];
  tags: TagRecord[];
  actions: CommandPaletteItem[];
  maxPosts?: number;
  maxTags?: number;
}): CommandPaletteItem[] {
  const { query, posts, tags, actions, maxPosts = 8, maxTags = 6 } = params;
  const normQuery = normalizeWikiTarget(query);

  const scoredPosts: Array<{ item: CommandPaletteItem; score: number }> = [];
  for (const post of posts) {
    const titleNorm = normalizeWikiTarget(post.title);
    const subtitle = String(post.fields?.subtitle || post.fields?.abstract || '');
    const meta = String(post.fields?.type || post.tags[0] || '');
    const searchPool = normalizeWikiTarget(
      `${post.title} ${subtitle} ${post.tags.join(' ')} ${meta} ${post.slug}`
    );

    const score = normQuery
      ? Math.max(scoreMatch(normQuery, titleNorm) * 1.4, scoreMatch(normQuery, searchPool))
      : 10;

    if (score > 0) {
      scoredPosts.push({
        score,
        item: {
          id: `post-${post.id}`,
          kind: 'post',
          title: post.title,
          subtitle: subtitle || undefined,
          meta: meta || undefined,
          targetPostId: post.id,
        },
      });
    }
  }
  scoredPosts.sort((a, b) => b.score - a.score);

  const scoredTags: Array<{ item: CommandPaletteItem; score: number }> = [];
  for (const tag of tags) {
    const nameNorm = normalizeWikiTarget(tag.name);
    const descNorm = normalizeWikiTarget(tag.description || '');
    const score = normQuery
      ? Math.max(scoreMatch(normQuery, nameNorm) * 1.3, scoreMatch(normQuery, descNorm))
      : 8;
    if (score > 0) {
      scoredTags.push({
        score,
        item: {
          id: `tag-${tag.id || tag.name}`,
          kind: 'tag',
          title: tag.name,
          subtitle: tag.description || undefined,
          targetTagName: tag.name,
        },
      });
    }
  }
  scoredTags.sort((a, b) => b.score - a.score);

  const scoredActions: Array<{ item: CommandPaletteItem; score: number }> = [];
  for (const action of actions) {
    const pool = normalizeWikiTarget(
      `${action.title} ${(action.keywords || []).join(' ')} ${action.shortcut || ''}`
    );
    const score = normQuery ? scoreMatch(normQuery, pool) : 6;
    if (score > 0) {
      scoredActions.push({ score, item: action });
    }
  }
  scoredActions.sort((a, b) => b.score - a.score);

  if (!normQuery) {
    return [
      ...scoredPosts.slice(0, Math.min(5, maxPosts)).map((x) => x.item),
      ...scoredTags.slice(0, Math.min(4, maxTags)).map((x) => x.item),
      ...scoredActions.slice(0, 6).map((x) => x.item),
    ];
  }

  return [
    ...scoredPosts.slice(0, maxPosts).map((x) => x.item),
    ...scoredTags.slice(0, maxTags).map((x) => x.item),
    ...scoredActions.slice(0, 6).map((x) => x.item),
  ];
}

export function stepPaletteIndex(
  currentIndex: number,
  delta: -1 | 1,
  total: number
): number {
  if (total <= 0) return 0;
  return (currentIndex + delta + total) % total;
}
