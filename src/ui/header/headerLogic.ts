import type { HeaderAuthState, HeaderLabels, HeaderNavItem } from './types';

/**
 * Primary navigation collapses into the trailing "More" menu below 768px (`md`),
 * keeping the brand lockup and menu trigger comfortably aligned on narrow viewports.
 */
export const HEADER_COLLAPSE_BREAKPOINT_PX = 768;

export const DEFAULT_HEADER_LABELS: HeaderLabels = {
  primaryNavAriaLabel: 'Primary navigation',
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
