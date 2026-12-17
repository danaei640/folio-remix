import type React from 'react';
import type { ThemeMode } from '../../logic/domain/theme';

export type HeaderThemeMode = ThemeMode;

export interface HeaderBrandConfig {
  /** Product display name rendered beside the logo mark. Truncates cleanly on long strings. */
  name: string;
  /** Destination URL for the brand link (defaults to '/'). */
  href?: string;
  /** Optional logo image source. Fixed intrinsic dimensions with graceful load-error fallback. */
  logoSrc?: string;
  /** Accessible alt text for the logo mark (falls back to `name`). */
  logoAlt?: string;
  /** Short 1-2 character fallback monogram rendered if `logoSrc` is omitted or fails to load. */
  fallbackMonogram?: string;
  /** Optional click handler for client-side navigation (called after preventDefault). */
  onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}

export interface HeaderNavItem {
  /** Stable unique identifier for React keys and test hooks. */
  id: string;
  /** Concise single-line label. */
  label: string;
  /** Destination href. Omit or use '#' for action-driven nav entries. */
  href?: string;
  /** Marks the current active page (`aria-current="page"`). */
  isActive?: boolean;
  /** Optional disabled state. */
  disabled?: boolean;
  /** Client-side click handler. */
  onSelect?: () => void;
  /** Optional leading lucide icon component (navigation rail item). */
  icon?: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  /** Optional trailing numeric counter badge rendered as a pill (e.g. document or relation counts). */
  count?: number;
}

export type HeaderAuthState =
  | { status: 'loading' }
  | { status: 'unknown' }
  | { status: 'unauthenticated' }
  | {
      status: 'authenticated';
      displayName: string;
      subtitle?: string;
    };

export interface HeaderMoreMenuItem {
  /** Stable unique identifier. */
  id: string;
  /** Human-readable menu item label. */
  label: string;
  /** Optional secondary hint or keyboard shortcut label. */
  shortcut?: string;
  /** Optional leading icon element. */
  icon?: React.ReactNode;
  /** Destructive visual styling for irreversible or sign-out actions. */
  destructive?: boolean;
  /** Optional disabled state. */
  disabled?: boolean;
  /** Handler invoked when the menu item is selected. */
  onSelect: () => void;
}

export interface HeaderLabels {
  /** Accessible label for the `<header>` landmark (optional). */
  headerAriaLabel?: string;
  /** Accessible label for the primary `<nav>` landmark. */
  primaryNavAriaLabel: string;
  /** Accessible & tooltip label for the tier-1 search trigger button. */
  searchTriggerLabel: string;
  /** Accessible label for the tier-2 pinned tags strip. */
  pinnedTagsLabel: string;
  /** Accessible label & tooltip for the trailing "More" menu trigger button. */
  moreMenuTriggerLabel: string;
  /** Heading label inside the menu for collapsed primary nav items on narrow viewports. */
  navigationGroupLabel: string;
  /** Heading label inside the menu for account actions. */
  accountGroupLabel: string;
  /** Menu item label when unauthenticated. */
  loginLabel: string;
  /** Menu item label when authenticated. */
  logoutLabel: string;
  /** Stable placeholder label while auth status is loading or unknown. */
  authLoadingLabel: string;
  /** Heading label for the theme mode radio group. */
  themeGroupLabel: string;
  /** Theme mode option labels. */
  themeLightLabel: string;
  themeDarkLabel: string;
  themeSystemLabel: string;
  /** Menu item label for opening keyboard shortcuts help. */
  shortcutsLabel: string;
  /** Short keycap hint displayed beside keyboard shortcuts item (e.g. '?'). */
  shortcutsHint?: string;
}

export interface HeaderPinnedTag {
  /** Tag display name (without the leading '#'). */
  name: string;
  /** Optional post count rendered as a tabular counter. */
  count?: number;
}

export interface IndexHeaderProps {
  /** Leading brand block configuration (logo mark + product name). */
  brand: HeaderBrandConfig;
  /** Primary horizontal navigation links (tier-2 rail; collapses into the More menu below 768px). */
  navItems?: readonly HeaderNavItem[] | null;
  /**
   * Hides the tier-2 navigation rail (e.g. in article reading views) to reduce
   * visual distraction while keeping navigation accessible inside the More menu.
   */
  hideNavRail?: boolean;
  /** Optional tier-1 search trigger. When provided, renders a search button opening the command palette. */
  onOpenSearch?: () => void;
  /** Optional keycap hint shown inside the search trigger (e.g. '⌘K'). */
  searchHint?: string;
  /** Optional pinned tags strip rendered at the trailing edge of the tier-2 navigation rail. */
  pinnedTags?: readonly HeaderPinnedTag[] | null;
  /** Triggered when a pinned tag chip is selected. */
  onOpenPinnedTag?: (tagName: string) => void;
  /** Authentication state governing Login/Account vs Logout exclusivity. */
  auth: HeaderAuthState;
  /** Triggered when the user selects Login / Account in the More menu. */
  onLogin?: () => void;
  /** Triggered when the user selects Logout in the More menu. */
  onLogout?: () => void;
  /** Current tri-state theme preference ('light' | 'dark' | 'system'). */
  themeMode: HeaderThemeMode;
  /** Triggered when the user selects a new theme mode. */
  onThemeModeChange: (mode: HeaderThemeMode) => void;
  /** Triggered when the user selects Keyboard shortcuts (help surface contract). */
  onOpenShortcuts?: () => void;
  /** Optional additional custom items appended inside the More menu. */
  extraMenuItems?: readonly HeaderMoreMenuItem[];
  /** Explicit text direction ('rtl' | 'ltr'). Defaults to inheriting document/DirectionProvider dir. */
  dir?: 'rtl' | 'ltr';
  /** Localized accessible & visible labels. */
  labels?: Partial<HeaderLabels>;
  /** Optional extra className for the outer `<header>` element. */
  className?: string;
}
