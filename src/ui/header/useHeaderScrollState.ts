import { useEffect, useRef, useState } from 'react';
import { computeNavRailVisibility, computeScrolledState } from './headerLogic';

export interface UseHeaderScrollStateOptions {
  /** When true (e.g. reading mode), skips direction-hide tracking and keeps state reset. */
  hideNavRail?: boolean;
}

export interface UseHeaderScrollStateResult {
  /** Ref attached to a 1px zero-layout-impact sentinel placed directly before `<header>`. */
  sentinelRef: React.RefObject<HTMLDivElement | null>;
  /** `true` strictly when document scroll position is > 0; `false` at exact 0. */
  isScrolled: boolean;
  /** `true` when the tier-2 navigation rail should be visible (top or scrolling up). */
  isNavVisible: boolean;
}

/**
 * Tracks whether the viewport is scrolled past `y = 0` and whether the tier-2
 * navigation rail should be visible (auto-hide on scroll down, slide-in on scroll up).
 *
 * Strategy:
 * 1. Primary path: `IntersectionObserver` observes a 1px sentinel at the top of the document,
 *    firing only when crossing the `y = 0` boundary.
 * 2. Boundary & direction reconciliation: `requestAnimationFrame`-coalesced passive `scroll`
 *    and `resize` listeners reconcile `isScrolled` and `isNavVisible` against clamped
 *    `window.scrollY` so rubber-band overscroll never flips direction.
 * 3. Full teardown: disconnects observer, removes listeners, and cancels pending rAF on unmount.
 */
export function useHeaderScrollState(
  options: UseHeaderScrollStateOptions = {}
): UseHeaderScrollStateResult {
  const { hideNavRail = false } = options;
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [isScrolled, setIsScrolled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return computeScrolledState(window.scrollY);
  });
  const [isNavVisible, setIsNavVisible] = useState<boolean>(true);
  const navStateRef = useRef<{ visible: boolean; anchorY: number }>({
    visible: true,
    anchorY: 0,
  });

  useEffect(() => {
    if (hideNavRail) {
      navStateRef.current = { visible: true, anchorY: 0 };
      setIsNavVisible(true);
    }
  }, [hideNavRail]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let rafId: number | null = null;
    let disposed = false;

    const commitScrollState = () => {
      rafId = null;
      if (disposed) return;
      try {
        const y = window.scrollY;
        const nextScrolled = computeScrolledState(y);
        setIsScrolled((prev) => (prev === nextScrolled ? prev : nextScrolled));

        if (!hideNavRail) {
          const doc = window.document.documentElement;
          const maxScrollY = Math.max(0, (doc?.scrollHeight ?? 0) - window.innerHeight);
          const nextNav = computeNavRailVisibility(
            navStateRef.current.visible,
            navStateRef.current.anchorY,
            y,
            maxScrollY
          );
          navStateRef.current = nextNav;
          setIsNavVisible((prev) => (prev === nextNav.visible ? prev : nextNav.visible));
        }
      } catch {
        // Guard against restricted/detached window environments
      }
    };

    const scheduleReconcile = () => {
      if (disposed || rafId !== null) return;
      rafId = window.requestAnimationFrame(commitScrollState);
    };

    // Initial sync on mount
    commitScrollState();

    // Primary boundary observer
    let observer: IntersectionObserver | null = null;
    const sentinel = sentinelRef.current;
    if (sentinel && typeof window.IntersectionObserver === 'function') {
      try {
        observer = new window.IntersectionObserver(
          (entries) => {
            if (disposed) return;
            const entry = entries[0];
            if (!entry) return;
            // Reconcile with actual scrollY so exact 0 is always guaranteed false
            const next = !entry.isIntersecting && computeScrolledState(window.scrollY);
            setIsScrolled((prev) => (prev === next ? prev : next));
          },
          { threshold: 0 }
        );
        observer.observe(sentinel);
      } catch {
        observer = null;
      }
    }

    // Passive scroll & resize safety net (handles overscroll, programmatic jumps, and fallback)
    window.addEventListener('scroll', scheduleReconcile, { passive: true });
    window.addEventListener('resize', scheduleReconcile, { passive: true });

    return () => {
      disposed = true;
      if (observer) {
        observer.disconnect();
      }
      window.removeEventListener('scroll', scheduleReconcile);
      window.removeEventListener('resize', scheduleReconcile);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [hideNavRail]);

  return { sentinelRef, isScrolled, isNavVisible };
}
