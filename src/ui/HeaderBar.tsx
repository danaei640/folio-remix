import React, { useMemo } from 'react';
import {
  BookMarked,
  Compass,
  FileText,
  Hash,
  PenTool,
  ShieldCheck,
} from 'lucide-react';
import type { WorkspaceController } from '../logic/controllers/useWorkspaceController';
import { t, toPersianDigits } from '../lib/i18n';
import {
  IndexHeader,
  type HeaderAuthState,
  type HeaderBrandConfig,
  type HeaderLabels,
  type HeaderNavItem,
  type HeaderPinnedTag,
} from './header';

export interface HeaderBarProps {
  state: WorkspaceController['state'];
  actions: WorkspaceController['actions'];
}

/**
 * LAYER 3 (UI) — APPLICATION HEADER ADAPTER
 *
 * Bridges the headless `WorkspaceController` into the self-contained,
 * reusable `IndexHeader` component with zero domain or transport coupling.
 */
export const HeaderBar: React.FC<HeaderBarProps> = ({ state, actions }) => {
  const {
    route,
    activeRoute,
    authChecked,
    currentUser,
    canAccessEditor,
    canAccessAdmin,
    themeMode,
    tags,
    postsForReader,
  } = state;

  const isReadingView =
    activeRoute.kind === 'post_detail' || activeRoute.kind === 'tag_detail';

  const brand: HeaderBrandConfig = useMemo(
    () => ({
      name: t('app.brand.name'),
      href: '/posts',
      logoSrc: '/logo.svg',
      fallbackMonogram: 'ف',
      onClick: (event) => {
        event.preventDefault();
        actions.navigate('/posts');
      },
    }),
    [actions]
  );

  const navItems: HeaderNavItem[] = useMemo(() => {
    const items: HeaderNavItem[] = [
      {
        id: 'posts',
        label: t('app.nav.posts'),
        href: '/posts',
        icon: BookMarked,
        count: postsForReader.length || undefined,
        isActive: route.pathname === '/' || route.pathname.startsWith('/posts'),
        onSelect: () => actions.navigate('/posts'),
      },
      {
        id: 'tags',
        label: t('app.nav.tags'),
        href: '/tags',
        icon: Hash,
        count: tags.length || undefined,
        isActive: route.pathname.startsWith('/tags'),
        onSelect: () => actions.navigate('/tags'),
      },
      {
        id: 'library',
        label: t('app.nav.library'),
        icon: FileText,
        onSelect: () => actions.openHistoryDrawer(),
      },
    ];

    if (canAccessEditor) {
      items.push({
        id: 'editor',
        label: t('app.nav.editor'),
        href: '/editor',
        icon: PenTool,
        isActive: route.pathname.startsWith('/editor'),
        onSelect: () => actions.navigate('/editor'),
      });
    }

    if (canAccessAdmin) {
      items.push({
        id: 'admin',
        label: t('app.nav.admin'),
        href: '/admin/users',
        icon: ShieldCheck,
        isActive: route.pathname.startsWith('/admin'),
        onSelect: () => actions.navigate('/admin/users'),
      });
    }

    return items;
  }, [route.pathname, canAccessEditor, canAccessAdmin, actions, postsForReader.length, tags.length]);

  const pinnedTags: HeaderPinnedTag[] = useMemo(
    () =>
      [...tags]
        .sort((a, b) => (b.postCount ?? 0) - (a.postCount ?? 0))
        .slice(0, 3)
        .map((tag) => ({ name: tag.name, count: tag.postCount })),
    [tags]
  );

  const auth: HeaderAuthState = useMemo(() => {
    if (!authChecked) {
      return { status: 'loading' };
    }
    if (currentUser) {
      const roleLabel =
        currentUser.role === 'ADMIN'
          ? t('app.role.admin')
          : currentUser.role === 'EDITOR'
            ? t('app.role.editor')
            : t('app.role.reader');
      return {
        status: 'authenticated',
        displayName: currentUser.displayName || currentUser.username,
        subtitle: roleLabel,
      };
    }
    return { status: 'unauthenticated' };
  }, [authChecked, currentUser]);

  const labels: HeaderLabels = useMemo(
    () => ({
      primaryNavAriaLabel: t('app.header.primary_nav_label'),
      searchTriggerLabel: t('app.header.search_trigger'),
      pinnedTagsLabel: t('app.header.pinned_tags_label'),
      moreMenuTriggerLabel: t('app.header.more_menu'),
      navigationGroupLabel: t('app.header.navigation_group'),
      accountGroupLabel: t('app.header.account_group'),
      loginLabel: t('app.header.login_account'),
      logoutLabel: t('app.header.logout_action'),
      authLoadingLabel: t('app.header.auth_loading'),
      themeGroupLabel: t('app.header.theme_group'),
      themeLightLabel: t('app.theme.light'),
      themeDarkLabel: t('app.theme.dark'),
      themeSystemLabel: t('app.theme.system'),
      shortcutsLabel: t('app.header.shortcuts'),
      shortcutsHint: '?',
    }),
    []
  );

  return (
    <IndexHeader
      brand={brand}
      navItems={navItems}
      hideNavRail={isReadingView}
      onOpenSearch={() => actions.setCommandPaletteOpen(true)}
      searchHint="⌘K"
      pinnedTags={pinnedTags}
      onOpenPinnedTag={(tagName) => actions.openTag(tagName)}
      auth={auth}
      onLogin={actions.openAccountMergeModal}
      onLogout={() => void actions.logout()}
      themeMode={themeMode}
      onThemeModeChange={actions.setThemeMode}
      onOpenShortcuts={() => actions.setShortcutsModalOpen(true)}
      dir="rtl"
      labels={labels}
    />
  );
};
