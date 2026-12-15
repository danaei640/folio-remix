import { useState, useEffect, useMemo, useCallback } from 'react';
import type { ArchitectureContainer } from '../../architecture/ports';
import { defaultArchitecture } from '../../architecture/repositories';
import type { PostRecord, TagRecord } from '../../types/folio';
import {
  buildWorkspaceActions,
  filterCommandPaletteItems,
  stepPaletteIndex,
  type CommandPaletteItem,
} from '../../lib/commandPaletteEngine';
import { t } from '../../lib/i18n';

export interface CommandPaletteSection {
  kind: CommandPaletteItem['kind'];
  label: string;
  entries: Array<{ item: CommandPaletteItem; flatIndex: number }>;
}

export interface UseCommandPaletteControllerInput {
  isOpen: boolean;
  onClose: () => void;
  tags: TagRecord[];
  canAccessEditor: boolean;
  canAccessAdmin: boolean;
  offlineModeActive: boolean;
  darkMode: boolean;
  onNavigate: (url: string) => void;
  onCreateNewPost: () => void;
  onOpenLibrary: () => void;
  onOpenGraph: () => void;
  onToggleDarkMode: () => void;
  onOpenShortcuts: () => void;
  onOpenDesktopModal: () => void;
  onOpenTeamSyncModal: () => void;
  arch?: ArchitectureContainer;
}

/**
 * LAYER 2 (LOGIC / CONTROLLERS) — HEADLESS COMMAND PALETTE VIEWMODEL
 */
export function useCommandPaletteController({
  isOpen,
  onClose,
  tags,
  canAccessEditor,
  canAccessAdmin,
  offlineModeActive,
  darkMode,
  onNavigate,
  onCreateNewPost,
  onOpenLibrary,
  onOpenGraph,
  onToggleDarkMode,
  onOpenShortcuts,
  onOpenDesktopModal,
  onOpenTeamSyncModal,
  arch = defaultArchitecture,
}: UseCommandPaletteControllerInput) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [cachedPosts, setCachedPosts] = useState<PostRecord[]>([]);
  const [serverSearchPosts, setServerSearchPosts] = useState<PostRecord[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);

  // Fetch lightweight corpus index when palette opens
  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedIndex(0);
    setServerSearchPosts([]);

    let cancelled = false;
    setLoadingPosts(true);
    arch.posts
      .fetchGraphPosts(!canAccessEditor)
      .then((posts) => {
        if (!cancelled) setCachedPosts(posts);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingPosts(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, canAccessEditor, arch]);

  // Debounced server full-text search when query >= 2 chars
  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setServerSearchPosts([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      arch.posts
        .search(trimmed)
        .then((res) => {
          if (cancelled) return;
          const combined: PostRecord[] = [
            ...res.matchedTitlePosts.map((m) => m.post),
            ...res.matchedContentPosts.map((c) => c.post),
          ];
          setServerSearchPosts(combined);
        })
        .catch(() => {});
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, query, arch]);

  const mergedPosts = useMemo(() => {
    if (serverSearchPosts.length === 0) return cachedPosts;
    const map = new Map<string, PostRecord>();
    for (const p of serverSearchPosts) map.set(p.id, p);
    for (const p of cachedPosts) {
      if (!map.has(p.id)) map.set(p.id, p);
    }
    return Array.from(map.values());
  }, [cachedPosts, serverSearchPosts]);

  const actions = useMemo(
    () =>
      buildWorkspaceActions({
        canAccessEditor,
        canAccessAdmin,
        offlineModeActive,
        darkMode,
        labels: {
          navPosts: t('app.nav.posts'),
          navTags: t('app.nav.tags'),
          navEditor: t('app.nav.editor'),
          navAdmin: t('app.nav.admin'),
          newPost: t('palette.action.new_post'),
          openLibrary: t('app.nav.library'),
          openGraph: t('palette.action.open_graph'),
          toggleTheme: t('palette.action.toggle_theme'),
          openShortcuts: t('palette.action.open_shortcuts'),
          openDesktop: offlineModeActive ? t('app.nav.local_mode') : t('app.nav.desktop_app'),
          openTeamSync: t('palette.action.open_team_sync'),
        },
      }),
    [canAccessEditor, canAccessAdmin, offlineModeActive, darkMode]
  );

  const items = useMemo(
    () =>
      filterCommandPaletteItems({
        query,
        posts: mergedPosts,
        tags,
        actions,
      }),
    [query, mergedPosts, tags, actions]
  );

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const executeItem = useCallback(
    (item: CommandPaletteItem) => {
      onClose();
      if (item.kind === 'post' && item.targetPostId) {
        onNavigate(`/posts/${item.targetPostId}`);
        return;
      }
      if (item.kind === 'tag' && item.targetTagName) {
        onNavigate(`/tags/${encodeURIComponent(item.targetTagName)}`);
        return;
      }
      switch (item.actionId) {
        case 'nav_posts':
          onNavigate('/posts');
          break;
        case 'nav_tags':
          onNavigate('/tags');
          break;
        case 'nav_editor':
          onNavigate('/editor');
          break;
        case 'nav_admin':
          onNavigate('/admin/users');
          break;
        case 'new_post':
          onCreateNewPost();
          break;
        case 'open_library':
          onOpenLibrary();
          break;
        case 'open_graph':
          onOpenGraph();
          break;
        case 'toggle_theme':
          onToggleDarkMode();
          break;
        case 'open_shortcuts':
          onOpenShortcuts();
          break;
        case 'open_desktop':
          onOpenDesktopModal();
          break;
        case 'open_team_sync':
          onOpenTeamSyncModal();
          break;
        default:
          break;
      }
    },
    [
      onClose,
      onNavigate,
      onCreateNewPost,
      onOpenLibrary,
      onOpenGraph,
      onToggleDarkMode,
      onOpenShortcuts,
      onOpenDesktopModal,
      onOpenTeamSyncModal,
    ]
  );

  const handleNavigationKey = useCallback(
    (key: string): boolean => {
      if (key === 'ArrowDown') {
        setSelectedIndex((prev) => stepPaletteIndex(prev, 1, items.length));
        return true;
      }
      if (key === 'ArrowUp') {
        setSelectedIndex((prev) => stepPaletteIndex(prev, -1, items.length));
        return true;
      }
      if (key === 'Enter' && items[selectedIndex]) {
        executeItem(items[selectedIndex]);
        return true;
      }
      return false;
    },
    [items, selectedIndex, executeItem]
  );

  const sections = useMemo<CommandPaletteSection[]>(() => {
    const result: CommandPaletteSection[] = [];
    const kindMeta: Array<{ kind: CommandPaletteItem['kind']; label: string }> = [
      { kind: 'post', label: t('palette.section.posts') },
      { kind: 'tag', label: t('palette.section.tags') },
      { kind: 'action', label: t('palette.section.actions') },
    ];

    for (const meta of kindMeta) {
      const entries = items
        .map((item, flatIndex) => ({ item, flatIndex }))
        .filter((entry) => entry.item.kind === meta.kind);
      if (entries.length > 0) {
        result.push({ kind: meta.kind, label: meta.label, entries });
      }
    }
    return result;
  }, [items]);

  return {
    query,
    setQuery,
    selectedIndex,
    setSelectedIndex,
    loadingPosts,
    items,
    sections,
    executeItem,
    handleNavigationKey,
  };
}
