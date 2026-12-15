import { useEffect, useRef, useState } from 'react';
import { computeScrolledState } from './headerLogic';

export interface UseHeaderScrollStateResult {
  /** Ref attached to a 1px zero-layout-impact sentinel placed directly before `<header>`. */
  sentinelRef: React.RefObject<HTMLDivElement | null>;
  /** `true` strictly when document scroll position is > 0; `false` at exact 0. */
  isScrolled: boolean;
}

/**
 * Tracks whether the viewport is scrolled past `y = 0` without layout thrash or flicker.
 *
 * Strategy:
 * 1. Primary path: `IntersectionObserver` observes a 1px sentinel at the top of the document,
 *    firing only when crossing the `y = 0` boundary.
 * 2. Boundary reconciliation: `requestAnimationFrame`-coalesced passive `scroll` and `resize`
 *    listeners reconcile against `window.scrollY > 0` so rapid scrolls, momentum bounces,
 *    and viewport resizes always snap cleanly back to `false` at exact `0`.
 * 3. Full teardown: disconnects observer, removes listeners, and cancels pending rAF on unmount.
 */
export function useHeaderScrollState(): UseHeaderScrollStateResult {
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [isScrolled, setIsScrolled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return computeScrolledState(window.scrollY);
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let rafId: number | null = null;
    let disposed = false;

    const commitScrollState = () => {
      rafId = null;
      if (disposed) return;
      try {
        const next = computeScrolledState(window.scrollY);
        setIsScrolled((prev) => (prev === next ? prev : next));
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
  }, []);

  return { sentinelRef, isScrolled };
}
