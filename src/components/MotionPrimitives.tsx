import React, { useEffect, useReducer, useRef, useState } from 'react';
import { cn } from '../lib/cn';
import {
  ANIMATION_FALLBACK_TIMEOUT_MS,
  createInitialPresenceState,
  createInitialRouteTransitionState,
  devWarnMotion,
  prefersReducedMotion,
  reducePresenceState,
  reduceRouteTransitionState,
} from '../lib/motion';

/**
 * Reactive hook tracking the user's OS/browser `prefers-reduced-motion` setting.
 * Defaults to `false` during SSR so initial hydration never mismatches.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => prefersReducedMotion());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mql.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  return reduced;
}

/**
 * Keeps lazy-loaded Radix modals code-split until their first open, then keeps
 * the `<Dialog>` root mounted so closing transitions through `[data-state="closed"]`
 * and runs its CSS exit animation instead of unmounting on the same render tick.
 */
export function useStickyModalMount(isOpen: boolean): boolean {
  const [hasOpened, setHasOpened] = useState<boolean>(isOpen);

  useEffect(() => {
    if (isOpen && !hasOpened) {
      setHasOpened(true);
    }
  }, [isOpen, hasOpened]);

  return isOpen || hasOpened;
}

// ============================================================================
// 1. ROUTE TRANSITION CONTAINER (FIRST-MOUNT SKIP + RAPID-NAV SAFE)
// ============================================================================

export interface RouteTransitionContainerProps {
  routeKey: string;
  className?: string;
  children: React.ReactNode;
}

export const RouteTransitionContainer: React.FC<RouteTransitionContainerProps> = ({
  routeKey,
  className,
  children,
}) => {
  const reducedMotion = usePrefersReducedMotion();
  const [state, dispatch] = useReducer(
    reduceRouteTransitionState,
    routeKey,
    createInitialRouteTransitionState
  );
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    dispatch({ type: 'NAVIGATE', nextKey: routeKey, reducedMotion });
  }, [routeKey, reducedMotion]);

  // Deterministic timeout guard so route state can never stall in `entering`
  useEffect(() => {
    if (state.phase !== 'entering') return;
    const seq = state.sequence;
    const timer = window.setTimeout(() => {
      dispatch({ type: 'COMPLETE', sequence: seq });
    }, ANIMATION_FALLBACK_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [state.phase, state.sequence]);

  const handleAnimationEnd = (e: React.AnimationEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    dispatch({ type: 'COMPLETE', sequence: state.sequence });
  };

  // Remount only after the first navigation so initial page paint does not replay
  const animKey = state.hasNavigated ? `${state.activeKey}::${state.sequence}` : 'initial';
  const shouldAnimate = state.phase === 'entering' && !reducedMotion;

  return (
    <div
      ref={containerRef}
      key={animKey}
      data-route-key={state.activeKey}
      data-motion-phase={shouldAnimate ? 'entering' : 'idle'}
      onAnimationEnd={handleAnimationEnd}
      className={cn(shouldAnimate && 'folio-route-enter', className)}
    >
      {children}
    </div>
  );
};

// ============================================================================
// 2. ANIMATED PRESENCE (NON-RADIX ENTER/EXIT CONTAINER WITH FALLBACK GUARD)
// ============================================================================

export type PresenceVariant = 'panel' | 'banner' | 'sidebar';

export interface AnimatedPresenceProps {
  present: boolean;
  variant?: PresenceVariant;
  animateOnInitialMount?: boolean;
  className?: string;
  children: React.ReactNode;
}

const VARIANT_CLASS: Record<PresenceVariant, string> = {
  panel: 'folio-panel-anim',
  banner: 'folio-banner-anim',
  sidebar: 'folio-panel-anim',
};

export const AnimatedPresence: React.FC<AnimatedPresenceProps> = ({
  present,
  variant = 'panel',
  animateOnInitialMount = true,
  className,
  children,
}) => {
  const reducedMotion = usePrefersReducedMotion();
  const [state, dispatch] = useReducer(
    reducePresenceState,
    { present, animateOnInitialMount, reducedMotion },
    (init) =>
      createInitialPresenceState(init.present, {
        animateOnInitialMount: init.animateOnInitialMount,
        reducedMotion: init.reducedMotion,
      })
  );

  const isFirstEffectRef = useRef(true);

  useEffect(() => {
    if (isFirstEffectRef.current) {
      isFirstEffectRef.current = false;
      return;
    }
    dispatch({ type: 'SYNC_OPEN', open: present, reducedMotion });
  }, [present, reducedMotion]);

  // Safety timeout: if CSS animation fails or is cancelled, guarantee deterministic end state
  useEffect(() => {
    if (state.phase !== 'entering' && state.phase !== 'exiting') return;
    const timer = window.setTimeout(() => {
      dispatch({ type: 'TIMEOUT_FALLBACK' });
    }, ANIMATION_FALLBACK_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [state.phase]);

  if (!state.mounted) {
    return null;
  }

  const variantClass = VARIANT_CLASS[variant];
  if (!variantClass) {
    devWarnMotion(`Unknown AnimatedPresence variant: ${String(variant)}`);
  }

  return (
    <div
      data-state={state.dataState}
      data-motion-phase={state.phase}
      onAnimationEnd={(e) => {
        if (e.target !== e.currentTarget) return;
        dispatch({ type: 'ANIMATION_END' });
      }}
      className={cn(
        state.phase === 'entering' || state.phase === 'exiting' ? variantClass : undefined,
        className
      )}
    >
      {children}
    </div>
  );
};
