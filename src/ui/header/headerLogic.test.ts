import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import {
  HEADER_COLLAPSE_BREAKPOINT_PX,
  HEADER_NAV_HIDE_OFFSET_PX,
  HEADER_SCROLL_DIRECTION_THRESHOLD_PX,
  clampScrollY,
  computeNavRailVisibility,
  computeScrolledState,
  getBrandMonogram,
  mergeHeaderLabels,
  resolveAuthMenuModel,
  sanitizeNavItems,
} from './headerLogic';
import {
  normalizeThemeMode,
  resolveEffectiveDarkMode,
  toggleThemeModeBinary,
} from '../../logic/domain/theme';
import { IndexHeader } from './IndexHeader';

describe('IndexHeader pure logic', () => {
  it('computes scrolled state strictly for scrollY > 0 and rejects 0, negative overscroll, and NaN', () => {
    expect(computeScrolledState(0)).toBe(false);
    expect(computeScrolledState(-0)).toBe(false);
    expect(computeScrolledState(-24)).toBe(false);
    expect(computeScrolledState(Number.NaN)).toBe(false);
    expect(computeScrolledState(Number.POSITIVE_INFINITY)).toBe(false);
    expect(computeScrolledState(0.5)).toBe(true);
    expect(computeScrolledState(1)).toBe(true);
    expect(computeScrolledState(320)).toBe(true);
  });

  it('clamps scroll offsets and hides/reveals tier-2 nav rail on scroll direction', () => {
    expect(clampScrollY(-20, 500)).toBe(0);
    expect(clampScrollY(700, 500)).toBe(500);
    expect(clampScrollY(Number.NaN, 500)).toBe(0);

    // Near top: always visible
    expect(computeNavRailVisibility(false, 120, HEADER_NAV_HIDE_OFFSET_PX, 1000)).toEqual({
      visible: true,
      anchorY: HEADER_NAV_HIDE_OFFSET_PX,
    });

    // Scroll down past threshold -> hides
    const hidden = computeNavRailVisibility(
      true,
      150,
      150 + HEADER_SCROLL_DIRECTION_THRESHOLD_PX,
      1000
    );
    expect(hidden).toEqual({
      visible: false,
      anchorY: 150 + HEADER_SCROLL_DIRECTION_THRESHOLD_PX,
    });

    // Sub-threshold jitter keeps current state & anchorY so slow scrolls accumulate
    const jitter = computeNavRailVisibility(false, 250, 258, 1000);
    expect(jitter).toEqual({ visible: false, anchorY: 250 });

    // Scroll up past threshold -> slides back in
    const shown = computeNavRailVisibility(
      false,
      250,
      250 - HEADER_SCROLL_DIRECTION_THRESHOLD_PX,
      1000
    );
    expect(shown).toEqual({
      visible: true,
      anchorY: 250 - HEADER_SCROLL_DIRECTION_THRESHOLD_PX,
    });

    // Bottom rubber-band overscroll clamped to maxScrollY does not flip direction
    const overscroll = computeNavRailVisibility(false, 1000, 1040, 1000);
    expect(overscroll).toEqual({ visible: false, anchorY: 1000 });
  });

  it('sanitizes missing, empty, or malformed nav configs without throwing', () => {
    expect(sanitizeNavItems(undefined)).toEqual([]);
    expect(sanitizeNavItems(null)).toEqual([]);
    expect(sanitizeNavItems([])).toEqual([]);
    expect(
      sanitizeNavItems([
        { id: '', label: 'Empty id', href: '/a' },
        { id: 'blank-label', label: '   ', href: '/b' },
        { id: 'posts', label: 'Articles', href: '/posts', isActive: true },
      ])
    ).toEqual([{ id: 'posts', label: 'Articles', href: '/posts', isActive: true }]);
  });

  it('enforces mutual exclusivity across loading, unauthenticated, and authenticated auth states', () => {
    expect(resolveAuthMenuModel({ status: 'loading' })).toEqual({ kind: 'loading' });
    expect(resolveAuthMenuModel({ status: 'unknown' })).toEqual({ kind: 'loading' });
    expect(resolveAuthMenuModel(undefined)).toEqual({ kind: 'loading' });
    expect(resolveAuthMenuModel({ status: 'unauthenticated' })).toEqual({ kind: 'login' });
    expect(
      resolveAuthMenuModel({
        status: 'authenticated',
        displayName: 'مریم کاظمی',
        subtitle: 'نویسنده تحریریه',
      })
    ).toEqual({
      kind: 'logout',
      displayName: 'مریم کاظمی',
      subtitle: 'نویسنده تحریریه',
    });
    expect(
      resolveAuthMenuModel({
        status: 'authenticated',
        displayName: '   ',
      })
    ).toEqual({
      kind: 'logout',
      displayName: 'Account',
      subtitle: undefined,
    });
  });

  it('derives safe fallback monograms for Persian and Latin product names', () => {
    expect(getBrandMonogram('فولیو')).toBe('ف');
    expect(getBrandMonogram('Folio Studio')).toBe('F');
    expect(getBrandMonogram('Folio', 'FL')).toBe('FL');
    expect(getBrandMonogram('   ')).toBe('•');
  });

  it('exposes the 768px collapse breakpoint and merges partial label overrides cleanly', () => {
    expect(HEADER_COLLAPSE_BREAKPOINT_PX).toBe(768);
    const merged = mergeHeaderLabels({ moreMenuTriggerLabel: 'گزینه‌های بیشتر' });
    expect(merged.moreMenuTriggerLabel).toBe('گزینه‌های بیشتر');
    expect(merged.shortcutsLabel).toBe('Keyboard shortcuts');
  });
});

describe('Tri-state theme mode resolution', () => {
  it('normalizes persisted and fallback values accurately', () => {
    expect(normalizeThemeMode('light')).toBe('light');
    expect(normalizeThemeMode('dark')).toBe('dark');
    expect(normalizeThemeMode('system')).toBe('system');
    expect(normalizeThemeMode('invalid', true)).toBe('dark');
    expect(normalizeThemeMode(null, false)).toBe('light');
    expect(normalizeThemeMode(undefined)).toBe('system');
  });

  it('resolves effective dark mode across light, dark, and system states', () => {
    expect(resolveEffectiveDarkMode('light', true)).toBe(false);
    expect(resolveEffectiveDarkMode('dark', false)).toBe(true);
    expect(resolveEffectiveDarkMode('system', true)).toBe(true);
    expect(resolveEffectiveDarkMode('system', false)).toBe(false);
  });

  it('toggles cleanly from any mode (including system) to the opposite explicit mode', () => {
    expect(toggleThemeModeBinary('light', false)).toBe('dark');
    expect(toggleThemeModeBinary('dark', false)).toBe('light');
    expect(toggleThemeModeBinary('system', true)).toBe('light');
    expect(toggleThemeModeBinary('system', false)).toBe('dark');
  });
});

describe('IndexHeader semantic markup & design-token compliance', () => {
  it('renders the two-tier rails: semantic header, tier-1 brand + search trigger, tier-2 nav > ul > li, and accessible More button', () => {
    const html = renderToStaticMarkup(
      React.createElement(IndexHeader, {
        brand: { name: 'فولیو', href: '/posts', logoSrc: '/logo.svg' },
        navItems: [
          { id: 'posts', label: 'رساله‌ها', href: '/posts', isActive: true, count: 48 },
          { id: 'tags', label: 'موضوعات', href: '/tags' },
        ],
        onOpenSearch: () => {},
        searchHint: '⌘K',
        pinnedTags: [{ name: 'معماری', count: 12 }],
        onOpenPinnedTag: () => {},
        auth: { status: 'unauthenticated' },
        themeMode: 'system',
        onThemeModeChange: () => {},
        onOpenShortcuts: () => {},
        dir: 'rtl',
      })
    );

    expect(html).toContain('<header');
    expect(html).toContain('data-scrolled="false"');
    expect(html).toContain('index-header-tier-top');
    expect(html).toContain('index-header-tier-nav');
    expect(html).not.toContain('<h1');
    expect(html).toContain('<nav');
    expect(html).toContain('<ul');
    expect(html).toContain('<li');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('data-testid="header-search-trigger"');
    expect(html).toContain('⌘K');
    expect(html).toContain('#');
  });

  it('omits the tier-2 rail entirely when navItems and pinnedTags are absent', () => {
    const html = renderToStaticMarkup(
      React.createElement(IndexHeader, {
        brand: { name: 'فولیو' },
        auth: { status: 'unauthenticated' },
        themeMode: 'light',
        onThemeModeChange: () => {},
      })
    );

    expect(html).toContain('index-header-tier-top');
    expect(html).not.toContain('index-header-tier-nav');
    expect(html).not.toContain('data-testid="header-search-trigger"');
  });

  it('hides the tier-2 rail in reading mode (hideNavRail) while preserving tier-1 silhouette', () => {
    const html = renderToStaticMarkup(
      React.createElement(IndexHeader, {
        brand: { name: 'فولیو', href: '/posts' },
        navItems: [
          { id: 'posts', label: 'رساله‌ها', href: '/posts', isActive: true },
          { id: 'tags', label: 'موضوعات', href: '/tags' },
        ],
        hideNavRail: true,
        onOpenSearch: () => {},
        pinnedTags: [{ name: 'معماری', count: 12 }],
        onOpenPinnedTag: () => {},
        auth: { status: 'unauthenticated' },
        themeMode: 'system',
        onThemeModeChange: () => {},
      })
    );

    expect(html).toContain('index-header-tier-top');
    expect(html).toContain('data-testid="header-search-trigger"');
    expect(html).toContain('data-testid="header-more-trigger"');
    expect(html).toContain('data-has-nav-rail="false"');
    expect(html).toContain('data-nav-visible="false"');
    expect(html).not.toContain('index-header-tier-nav');
    expect(html).not.toContain('<nav');
  });

  it('renders cleanly without <nav> when navItems is empty or omitted and falls back when logoSrc is absent', () => {
    const html = renderToStaticMarkup(
      React.createElement(IndexHeader, {
        brand: { name: 'Folio Archive' },
        navItems: [],
        auth: { status: 'loading' },
        themeMode: 'light',
        onThemeModeChange: () => {},
      })
    );

    expect(html).toContain('<header');
    expect(html).not.toContain('<nav');
    expect(html).not.toContain('<img');
    expect(html).toContain('>F<');
  });

  it('keeps all header components free of hardcoded hex colors and inline styles, and defines tokens in src/index.css', () => {
    const headerDir = path.resolve(process.cwd(), 'src/ui/header');
    const componentFiles = [
      'IndexHeader.tsx',
      'HeaderBrand.tsx',
      'HeaderNav.tsx',
      'HeaderMoreMenu.tsx',
      'HeaderSearchTrigger.tsx',
      'HeaderPinnedTags.tsx',
    ];

    for (const file of componentFiles) {
      const source = fs.readFileSync(path.join(headerDir, file), 'utf8');
      expect(source, `${file} must not hardcode hex colors`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(source, `${file} must not use inline styles`).not.toContain('style={{');
    }

    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    const requiredTokens = [
      '--page-max-width:',
      '--page-gutter-inline:',
      '--header-height:',
      '--header-nav-rail-height:',
      '--header-brand-nav-gap:',
      '--header-shadow-rest:',
      '--header-shadow-scrolled:',
      '--header-transition-duration:',
      '.page-container',
      ".index-header[data-scrolled='true']",
      ".index-header[data-nav-visible='false'] .index-header-tier-nav:not(:focus-within)",
      '.index-header-tier-top',
      '.index-header-tier-nav',
      'scroll-padding-top',
      '@media (prefers-reduced-motion: reduce)',
    ];
    for (const token of requiredTokens) {
      expect(css, `src/index.css must define ${token}`).toContain(token);
    }
  });
});
