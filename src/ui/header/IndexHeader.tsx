import React, { useMemo } from 'react';
import { cn } from '../../lib/cn';
import { HeaderBrand } from './HeaderBrand';
import { HeaderMoreMenu } from './HeaderMoreMenu';
import { HeaderNav } from './HeaderNav';
import { HeaderPinnedTags } from './HeaderPinnedTags';
import { HeaderSearchTrigger } from './HeaderSearchTrigger';
import { mergeHeaderLabels, sanitizeNavItems } from './headerLogic';
import { useHeaderScrollState } from './useHeaderScrollState';
import type { IndexHeaderProps } from './types';

/**
 * INDEX PAGE HEADER — STITCH "FOLIO — INDEX" TWO-TIER RAILS (Phase 1 of 3)
 *
 * Tier 1 — Top rail (always visible, low-distraction):
 *   Brand lockup at the leading edge; search trigger + workspace menu at the
 *   trailing edge. Sits on the base background at 95% opacity with backdrop
 *   blur and a full-strength bottom border.
 *
 * Tier 2 — Navigation rail (container-low tint):
 *   Icon nav links with optional counters at the leading edge; pinned tags
 *   strip at the trailing edge. Sits one step below tier 1 in surface depth
 *   and collapses into the More menu below 768px (`md`).
 *
 * Scroll-state elevation: a 1px sentinel precedes `<header>` and is observed
 * via `IntersectionObserver` + rAF-coalesced `scroll`/`resize` reconciliation;
 * `data-scrolled="true"` adds `--header-shadow-scrolled` with zero height
 * shift (disabled under `prefers-reduced-motion`).
 */
export const IndexHeader: React.FC<IndexHeaderProps> = ({
  brand,
  navItems,
  hideNavRail = false,
  onOpenSearch,
  searchHint,
  pinnedTags,
  onOpenPinnedTag,
  auth,
  onLogin,
  onLogout,
  themeMode,
  onThemeModeChange,
  onOpenShortcuts,
  extraMenuItems,
  dir,
  labels: labelOverrides,
  className,
}) => {
  const { sentinelRef, isScrolled, isNavVisible } = useHeaderScrollState({
    hideNavRail,
  });

  const safeNavItems = useMemo(() => sanitizeNavItems(navItems), [navItems]);
  const labels = useMemo(() => mergeHeaderLabels(labelOverrides), [labelOverrides]);
  const safePinnedTags = useMemo(
    () =>
      Array.isArray(pinnedTags)
        ? pinnedTags.filter(
            (tag): tag is NonNullable<typeof tag> =>
              Boolean(tag) && typeof tag.name === 'string' && tag.name.trim().length > 0
          )
        : [],
    [pinnedTags]
  );

  const hasNavRail =
    !hideNavRail &&
    (safeNavItems.length > 0 || (Boolean(onOpenPinnedTag) && safePinnedTags.length > 0));

  return (
    <>
      <div
        ref={sentinelRef}
        aria-hidden="true"
        className="index-header-sentinel"
        data-testid="index-header-sentinel"
      />
      <header
        dir={dir}
        aria-label={labels.headerAriaLabel}
        data-scrolled={isScrolled ? 'true' : 'false'}
        data-has-nav-rail={hasNavRail ? 'true' : 'false'}
        data-nav-visible={hasNavRail && isNavVisible ? 'true' : 'false'}
        data-testid="index-header"
        className={cn('index-header', className)}
      >
        {/* TIER 1 — Top rail: brand | search trigger + workspace menu */}
        <div className="index-header-tier index-header-tier-top">
          <div className="page-container index-header-inner">
            <HeaderBrand brand={brand} />
            <div className="ms-auto flex items-center gap-2 shrink-0">
              {onOpenSearch && (
                <HeaderSearchTrigger
                  label={labels.searchTriggerLabel}
                  hint={searchHint}
                  onOpenSearch={onOpenSearch}
                />
              )}
              <HeaderMoreMenu
                navItems={safeNavItems}
                showNavItemsOnDesktop={hideNavRail}
                auth={auth}
                onLogin={onLogin}
                onLogout={onLogout}
                themeMode={themeMode}
                onThemeModeChange={onThemeModeChange}
                onOpenShortcuts={onOpenShortcuts}
                extraMenuItems={extraMenuItems}
                dir={dir}
                labels={labels}
              />
            </div>
          </div>
        </div>

        {/* TIER 2 — Navigation rail: icon nav links | pinned tags strip */}
        {hasNavRail && (
          <div
            className="index-header-tier index-header-tier-nav"
            data-testid="index-header-nav-rail"
          >
            <div className="page-container index-header-inner-nav">
              <HeaderNav items={safeNavItems} ariaLabel={labels.primaryNavAriaLabel} />
              {onOpenPinnedTag && (
                <HeaderPinnedTags
                  tags={safePinnedTags}
                  ariaLabel={labels.pinnedTagsLabel}
                  onOpenTag={onOpenPinnedTag}
                />
              )}
            </div>
          </div>
        )}
      </header>
    </>
  );
};