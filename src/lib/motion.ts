import type { CSSProperties } from 'react';

/**
 * Motion timing & safety constants shared across route transitions,
 * overlays, drawers, tabs, and capped list reveals.
 */
export const MOTION_DURATIONS = {
  overlayEnterMs: 160,
  overlayExitMs: 130,
  dialogEnterMs: 180,
  dialogExitMs: 130,
  sheetEnterMs: 220,
  sheetExitMs: 170,
  popoverEnterMs: 140,
  popoverExitMs: 110,
  routeEnterMs: 170,
  tabEnterMs: 140,
  panelEnterMs: 180,
  panelExitMs: 130,
  bannerEnterMs: 200,
  bannerExitMs: 150,
  listItemEnterMs: 180,
} as const;

/** Cap concurrent staggered list animations to avoid jank on long archives. */
export const MAX_STAGGER_ITEMS = 8;
export const STAGGER_STEP_MS = 28;

/** Deterministic timeout guard so exit/enter hooks can never deadlock UI state. */
export const ANIMATION_FALLBACK_TIMEOUT_MS = 320;

export interface MatchMediaLike {
  matchMedia?: (query: string) => { matches: boolean } | null | undefined;
}

/**
 * SSR-safe reduced-motion check. Always defaults to `false` when `window` or
 * `matchMedia` is unavailable so SSR markup stays deterministic.
 */
export function prefersReducedMotion(win?: MatchMediaLike | null): boolean {
  const target: MatchMediaLike | undefined =
    win !== undefined
      ? win ?? undefined
      : typeof window !== 'undefined'
        ? (window as unknown as MatchMediaLike)
        : undefined;

  if (!target || typeof target.matchMedia !== 'function') {
    return false;
  }
  try {
    return Boolean(target.matchMedia('(prefers-reduced-motion: reduce)')?.matches);
  } catch {
    return false;
  }
}

export function devWarnMotion(message: string): void {
  const isDev =
    typeof process !== 'undefined'
      ? process.env.NODE_ENV !== 'production'
      : Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  if (isDev && typeof console !== 'undefined' && typeof console.warn === 'function') {
    console.warn(`[folio-motion] ${message}`);
  }
}

// ============================================================================
// 1. CAPPED LIST ITEM STAGGER COMPUTATION
// ============================================================================

export interface ListItemMotionOptions {
  enabled?: boolean;
  reducedMotion?: boolean;
  maxItems?: number;
  stepMs?: number;
}

export interface ListItemMotionProps {
  className: string;
  style?: CSSProperties;
  animated: boolean;
}

/**
 * Computes GPU-composited enter animation props for list cards.
 * - Caps concurrent staggered items at `maxItems` (default 8) so long lists
 *   and off-screen items skip animation completely.
 * - Immediately yields no animation when `reducedMotion` is true or disabled.
 */
export function computeListItemMotionProps(
  index: number,
  options: ListItemMotionOptions = {}
): ListItemMotionProps {
  const {
    enabled = true,
    reducedMotion = false,
    maxItems = MAX_STAGGER_ITEMS,
    stepMs = STAGGER_STEP_MS,
  } = options;

  if (!enabled || reducedMotion || index < 0 || !Number.isFinite(index) || index >= maxItems) {
    return { className: '', style: undefined, animated: false };
  }

  const delayMs = Math.max(0, Math.round(index * stepMs));
  return {
    className: 'folio-list-item-enter',
    style: delayMs > 0 ? { animationDelay: `${delayMs}ms` } : undefined,
    animated: true,
  };
}

// ============================================================================
// 2. PRESENCE STATE MACHINE (ENTER / EXIT WITH DETERMINISTIC FALLBACK)
// ============================================================================

export type PresencePhase = 'unmounted' | 'entering' | 'entered' | 'exiting';

export interface PresenceState {
  phase: PresencePhase;
  mounted: boolean;
  dataState: 'open' | 'closed';
}

export type PresenceEvent =
  | { type: 'SYNC_OPEN'; open: boolean; reducedMotion: boolean }
  | { type: 'ANIMATION_END' }
  | { type: 'TIMEOUT_FALLBACK' };

export function createInitialPresenceState(
  open: boolean,
  options: { animateOnInitialMount?: boolean; reducedMotion?: boolean } = {}
): PresenceState {
  if (!open) {
    return { phase: 'unmounted', mounted: false, dataState: 'closed' };
  }
  const shouldAnimate = Boolean(options.animateOnInitialMount) && !options.reducedMotion;
  return {
    phase: shouldAnimate ? 'entering' : 'entered',
    mounted: true,
    dataState: 'open',
  };
}

export function reducePresenceState(
  state: PresenceState,
  event: PresenceEvent
): PresenceState {
  switch (event.type) {
    case 'SYNC_OPEN': {
      if (event.open) {
        if (state.phase === 'entering' || state.phase === 'entered') {
          return state;
        }
        return {
          phase: event.reducedMotion ? 'entered' : 'entering',
          mounted: true,
          dataState: 'open',
        };
      }

      // Closing
      if (state.phase === 'unmounted') {
        return state;
      }
      if (event.reducedMotion) {
        return { phase: 'unmounted', mounted: false, dataState: 'closed' };
      }
      if (state.phase === 'exiting') {
        return state;
      }
      return {
        phase: 'exiting',
        mounted: true,
        dataState: 'closed',
      };
    }

    case 'ANIMATION_END':
    case 'TIMEOUT_FALLBACK': {
      if (state.phase === 'entering') {
        return { phase: 'entered', mounted: true, dataState: 'open' };
      }
      if (state.phase === 'exiting') {
        return { phase: 'unmounted', mounted: false, dataState: 'closed' };
      }
      return state;
    }

    default:
      return state;
  }
}

// ============================================================================
// 3. ROUTE TRANSITION CONTROLLER (FIRST-MOUNT SKIP + RAPID NAV CANCELLATION)
// ============================================================================

export type RouteTransitionPhase = 'idle' | 'entering';

export interface RouteTransitionState {
  activeKey: string;
  phase: RouteTransitionPhase;
  sequence: number;
  hasNavigated: boolean;
}

export type RouteTransitionEvent =
  | { type: 'NAVIGATE'; nextKey: string; reducedMotion: boolean }
  | { type: 'COMPLETE'; sequence: number };

export function createInitialRouteTransitionState(initialKey: string): RouteTransitionState {
  return {
    activeKey: initialKey,
    phase: 'idle',
    sequence: 0,
    hasNavigated: false,
  };
}

/**
 * Pure reducer for SPA route transitions:
 * - Initial render stays in `idle` (no unintended initial-load fade/jump).
 * - Rapid forward/back navigation updates `activeKey` immediately and bumps a
 *   monotonic `sequence` so stale completion callbacks from interrupted routes
 *   are safely ignored, never leaving elements orphaned or double-mounted.
 * - Under `reducedMotion`, stays `idle` so the new screen renders immediately.
 */
export function reduceRouteTransitionState(
  state: RouteTransitionState,
  event: RouteTransitionEvent
): RouteTransitionState {
  if (event.type === 'NAVIGATE') {
    if (event.nextKey === state.activeKey) {
      return state;
    }
    const nextSeq = state.sequence + 1;
    return {
      activeKey: event.nextKey,
      phase: event.reducedMotion ? 'idle' : 'entering',
      sequence: nextSeq,
      hasNavigated: true,
    };
  }

  if (event.type === 'COMPLETE') {
    if (event.sequence !== state.sequence || state.phase === 'idle') {
      return state;
    }
    return {
      ...state,
      phase: 'idle',
    };
  }

  return state;
}

/**
 * Maps a URL pathname to a coarse route transition key so sibling query-param
 * edits or identical paths do not unnecessarily re-animate the whole viewport.
 */
export function resolveRouteTransitionKey(pathname: string, search?: string): string {
  const normalized = pathname === '/' ? '/posts' : pathname.replace(/\/+$/, '') || '/posts';
  if (normalized === '/editor' && search) {
    const params = new URLSearchParams(search);
    const id = params.get('id');
    if (id) return `/editor?id=${id}`;
  }
  return normalized;
}
