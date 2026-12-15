import React, { useMemo } from 'react';
import { cn } from '../../lib/cn';
import { HeaderBrand } from './HeaderBrand';
import { HeaderMoreMenu } from './HeaderMoreMenu';
import { HeaderNav } from './HeaderNav';
import { mergeHeaderLabels, sanitizeNavItems } from './headerLogic';
import { useHeaderScrollState } from './useHeaderScrollState';
import type { IndexHeaderProps } from './types';

/**
 * INDEX PAGE HEADER — PHASE 1 OF 3 (Header -> Body -> Footer)
 *
 * Architecture & Behavior:
 * - Single-column alignment: Outer `<header>` spans full viewport width; inner row
 *   uses `.page-container` (`--page-max-width`, `--page-gutter-inline`) so leading
 *   and trailing edges align vertically with future Body and Footer phases.
 * - Scroll-state elevation: A 1px zero-layout-impact sentinel precedes `<header>` and is
 *   observed via `IntersectionObserver` + rAF-coalesced `scroll`/`resize` reconciliation.
 *   At `scrollY === 0`, `data-scrolled="false"` renders only a subtle 1px bottom border;
 *   at `scrollY > 0`, `data-scrolled="true"` transitions smoothly (180ms, disabled under
 *   `prefers-reduced-motion`) to add `--header-shadow-scrolled` with zero height shift.
 * - Collapse breakpoint: Primary navigation renders start-anchored right after the brand
 *   block (separated by `--header-brand-nav-gap`) at `>= 768px` (`md`), and collapses
 *   cleanly into the trailing "More" menu below `768px`.
 */
export const IndexHeader: React.FC<IndexHeaderProps> = ({
  brand,
  navItems,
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
  const { sentinelRef, isScrolled } = useHeaderScrollState();

  const safeNavItems = useMemo(() => sanitizeNavItems(navItems), [navItems]);
  const labels = useMemo(() => mergeHeaderLabels(labelOverrides), [labelOverrides]);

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
        data-testid="index-header"
        className={cn('index-header', className)}
      >
        <div className="page-container index-header-inner">
          <HeaderBrand brand={brand} />
          <HeaderNav items={safeNavItems} ariaLabel={labels.primaryNavAriaLabel} />
          <HeaderMoreMenu
            navItems={safeNavItems}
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
      </header>
    </>
  );
};
