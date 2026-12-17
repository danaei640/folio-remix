import type { HeaderAuthState, HeaderLabels, HeaderNavItem } from './types';

/**
 * Primary navigation collapses into the trailing "More" menu below 768px (`md`),
 * keeping the brand lockup and menu trigger comfortably aligned on narrow viewports.
 */
export const HEADER_COLLAPSE_BREAKPOINT_PX = 768;

/**
 * Minimum scroll offset (px) before the tier-2 navigation rail can auto-hide
 * on downward scroll, keeping it anchored past the full two-tier header height.
 */
export const HEADER_NAV_HIDE_OFFSET_PX = 120;

/**
 * Minimum directional scroll delta (px) required to toggle tier-2 rail
 * visibility, preventing accidental triggers from tiny wheel ticks or jitter.
 */
export const HEADER_SCROLL_DIRECTION_THRESHOLD_PX = 24;

export const DEFAULT_HEADER_LABELS: HeaderLabels = {
  primaryNavAriaLabel: 'Primary navigation',
  searchTriggerLabel: 'Search archive...',
  pinnedTagsLabel: 'Pinned tags',
  moreMenuTriggerLabel: 'More options',
  navigationGroupLabel: 'Navigation',
  accountGroupLabel: 'Account',
  loginLabel: 'Log in / Account',
  logoutLabel: 'Log out',
  authLoadingLabel: 'Checking account...',
  themeGroupLabel: 'Theme',
  themeLightLabel: 'Light',
  themeDarkLabel: 'Dark',
  themeSystemLabel: 'System',
  shortcutsLabel: 'Keyboard shortcuts',
  shortcutsHint: '?',
};

/**
 * Computes whether the header should display its scrolled elevation shadow.
 * Returns `false` for exact `0`, negative overscroll values (e.g. macOS/iOS bounce),
 * or non-finite numbers so the shadow never flickers or gets stuck at the top.
 */
export function computeScrolledState(scrollY: number): boolean {
  if (!Number.isFinite(scrollY)) return false;
  return scrollY > 0;
}

/**
 * Clamps a scroll offset to `[0, maxScrollY]` so rubber-band overscroll at
 * either edge never flips the detected scroll direction.
 */
export function clampScrollY(scrollY: number, maxScrollY: number): number {
  if (!Number.isFinite(scrollY)) return 0;
  const safeMax = Number.isFinite(maxScrollY) && maxScrollY > 0 ? maxScrollY : 0;
  return Math.max(0, Math.min(scrollY, safeMax));
}

export interface NavRailScrollDecision {
  visible: boolean;
  anchorY: number;
}

/**
 * Computes whether the tier-2 navigation rail should be visible based on
 * scroll direction:
 * - Always visible near the top (`y <= HEADER_NAV_HIDE_OFFSET_PX`).
 * - Auto-hides when scrolling down by at least `HEADER_SCROLL_DIRECTION_THRESHOLD_PX`.
 * - Slides back in when scrolling up by at least `HEADER_SCROLL_DIRECTION_THRESHOLD_PX`.
 * - Preserves `anchorY` on sub-threshold movements so slow incremental scrolls
 *   still accumulate cleanly.
 */
export function computeNavRailVisibility(
  prevVisible: boolean,
  anchorY: number,
  rawScrollY: number,
  maxScrollY: number
): NavRailScrollDecision {
  if (!Number.isFinite(rawScrollY)) {
    return { visible: true, anchorY: 0 };
  }

  const y = clampScrollY(rawScrollY, maxScrollY);
  if (y <= HEADER_NAV_HIDE_OFFSET_PX) {
    return { visible: true, anchorY: y };
  }

  const safeAnchor = Number.isFinite(anchorY) ? anchorY : y;
  const delta = y - safeAnchor;

  if (delta >= HEADER_SCROLL_DIRECTION_THRESHOLD_PX) {
    return { visible: false, anchorY: y };
  }

  if (delta <= -HEADER_SCROLL_DIRECTION_THRESHOLD_PX) {
    return { visible: true, anchorY: y };
  }

  return { visible: prevVisible, anchorY: safeAnchor };
}

/**
 * Normalizes potentially missing, empty, or malformed nav configs into a safe array.
 */
export function sanitizeNavItems(
  items: readonly HeaderNavItem[] | null | undefined
): HeaderNavItem[] {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }
  return items.filter(
    (item): item is HeaderNavItem =>
      Boolean(item) &&
      typeof item.id === 'string' &&
      item.id.trim().length > 0 &&
      typeof item.label === 'string' &&
      item.label.trim().length > 0
  );
}

export type AuthMenuModel =
  | { kind: 'loading' }
  | { kind: 'login' }
  | { kind: 'logout'; displayName: string; subtitle?: string };

/**
 * Resolves mutually exclusive auth menu presentation from the discriminated auth state.
 * Guarantees Login/Account and Logout are never rendered simultaneously.
 */
export function resolveAuthMenuModel(auth: HeaderAuthState | null | undefined): AuthMenuModel {
  if (!auth || auth.status === 'loading' || auth.status === 'unknown') {
    return { kind: 'loading' };
  }
  if (auth.status === 'authenticated') {
    const displayName = auth.displayName.trim() || 'Account';
    return {
      kind: 'logout',
      displayName,
      subtitle: auth.subtitle?.trim() || undefined,
    };
  }
  return { kind: 'login' };
}

/**
 * Produces a 1-character fallback monogram when a brand logo image is missing
 * or fails to load, preventing empty frames or layout shifts.
 */
export function getBrandMonogram(name: string, explicitMonogram?: string): string {
  const custom = explicitMonogram?.trim();
  if (custom) {
    return Array.from(custom).slice(0, 2).join('');
  }
  const clean = (name || '').trim();
  if (!clean) return '•';
  return Array.from(clean)[0] ?? '•';
}

export function mergeHeaderLabels(overrides?: Partial<HeaderLabels>): HeaderLabels {
  if (!overrides) return DEFAULT_HEADER_LABELS;
  return {
    ...DEFAULT_HEADER_LABELS,
    ...overrides,
  };
}
