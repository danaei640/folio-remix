import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import {
  ANIMATION_FALLBACK_TIMEOUT_MS,
  MAX_STAGGER_ITEMS,
  STAGGER_STEP_MS,
  computeListItemMotionProps,
  createInitialPresenceState,
  createInitialRouteTransitionState,
  prefersReducedMotion,
  reducePresenceState,
  reduceRouteTransitionState,
  resolveRouteTransitionKey,
} from './motion';
import {
  AnimatedPresence,
  RouteTransitionContainer,
} from '../components/MotionPrimitives';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Button } from '../components/ui/button';

describe('motion: reduced-motion detection & CSS contract', () => {
  it('returns false safely when window/matchMedia is absent (SSR-safe)', () => {
    expect(prefersReducedMotion(null)).toBe(false);
    expect(prefersReducedMotion({})).toBe(false);
  });

  it('detects prefers-reduced-motion: reduce from matchMedia', () => {
    const reducedWin = {
      matchMedia: (q: string) => ({ matches: q.includes('reduce') }),
    };
    const normalWin = {
      matchMedia: () => ({ matches: false }),
    };
    expect(prefersReducedMotion(reducedWin)).toBe(true);
    expect(prefersReducedMotion(normalWin)).toBe(false);
  });

  it('defines all enter/exit keyframes, Radix data-state rules, and reduced-motion safeguards in src/index.css', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    const requiredRules = [
      '@keyframes folio-overlay-in',
      '@keyframes folio-overlay-out',
      '@keyframes folio-dialog-in',
      '@keyframes folio-dialog-out',
      '@keyframes folio-sheet-in-left',
      '@keyframes folio-sheet-out-left',
      '@keyframes folio-sheet-in-right',
      '@keyframes folio-sheet-out-right',
      '@keyframes folio-popover-in',
      '@keyframes folio-popover-out',
      '@keyframes folio-route-enter',
      '@keyframes folio-tab-enter',
      '@keyframes folio-panel-in',
      '@keyframes folio-panel-out',
      '@keyframes folio-banner-in',
      '@keyframes folio-banner-out',
      '@keyframes folio-list-item-enter',
      ".folio-overlay-anim[data-state='closed']",
      ".folio-dialog-anim[data-state='closed']",
      ".folio-sheet-anim-left[data-state='closed']",
      ".folio-popover-anim[data-state='delayed-open']",
      ".folio-tab-anim[data-state='active']",
      '@media (prefers-reduced-motion: reduce)',
      'animation-name: none !important;',
    ];

    for (const rule of requiredRules) {
      expect(css).toContain(rule);
    }
  });
});

describe('motion: enter/exit presence state machine', () => {
  it('applies entering phase on open, keeps element mounted during exiting phase, and unmounts on ANIMATION_END', () => {
    let state = createInitialPresenceState(false);
    expect(state).toEqual({ phase: 'unmounted', mounted: false, dataState: 'closed' });

    // Open -> enters
    state = reducePresenceState(state, { type: 'SYNC_OPEN', open: true, reducedMotion: false });
    expect(state).toEqual({ phase: 'entering', mounted: true, dataState: 'open' });

    // Enter finishes -> entered
    state = reducePresenceState(state, { type: 'ANIMATION_END' });
    expect(state).toEqual({ phase: 'entered', mounted: true, dataState: 'open' });

    // Close -> stays mounted during exit phase with data-state="closed"
    state = reducePresenceState(state, { type: 'SYNC_OPEN', open: false, reducedMotion: false });
    expect(state).toEqual({ phase: 'exiting', mounted: true, dataState: 'closed' });

    // Exit finishes -> unmounted cleanly
    state = reducePresenceState(state, { type: 'ANIMATION_END' });
    expect(state).toEqual({ phase: 'unmounted', mounted: false, dataState: 'closed' });
  });

  it('recovers deterministically via TIMEOUT_FALLBACK if animationend never fires', () => {
    expect(ANIMATION_FALLBACK_TIMEOUT_MS).toBeGreaterThanOrEqual(200);
    let state = createInitialPresenceState(true, { animateOnInitialMount: true });
    state = reducePresenceState(state, { type: 'TIMEOUT_FALLBACK' });
    expect(state).toEqual({ phase: 'entered', mounted: true, dataState: 'open' });

    state = reducePresenceState(state, { type: 'SYNC_OPEN', open: false, reducedMotion: false });
    expect(state.phase).toBe('exiting');
    expect(state.mounted).toBe(true);

    state = reducePresenceState(state, { type: 'TIMEOUT_FALLBACK' });
    expect(state).toEqual({ phase: 'unmounted', mounted: false, dataState: 'closed' });
  });

  it('handles interrupted/reversed close -> reopen without orphaning or freezing state', () => {
    let state = createInitialPresenceState(true, { animateOnInitialMount: false });
    expect(state).toEqual({ phase: 'entered', mounted: true, dataState: 'open' });

    // Start closing
    state = reducePresenceState(state, { type: 'SYNC_OPEN', open: false, reducedMotion: false });
    expect(state.phase).toBe('exiting');
    expect(state.mounted).toBe(true);

    // Reopen mid-exit -> reverses cleanly back to entering
    state = reducePresenceState(state, { type: 'SYNC_OPEN', open: true, reducedMotion: false });
    expect(state).toEqual({ phase: 'entering', mounted: true, dataState: 'open' });
  });

  it('with reduced motion enabled, makes content immediately visible and unmounts without exit stall', () => {
    let state = createInitialPresenceState(false);
    state = reducePresenceState(state, { type: 'SYNC_OPEN', open: true, reducedMotion: true });
    expect(state).toEqual({ phase: 'entered', mounted: true, dataState: 'open' });

    state = reducePresenceState(state, { type: 'SYNC_OPEN', open: false, reducedMotion: true });
    expect(state).toEqual({ phase: 'unmounted', mounted: false, dataState: 'closed' });
  });
});

describe('motion: capped list stagger props', () => {
  it('applies staggered enter classes up to MAX_STAGGER_ITEMS and skips off-screen tail items', () => {
    const first = computeListItemMotionProps(0);
    expect(first.animated).toBe(true);
    expect(first.className).toBe('folio-list-item-enter');
    expect(first.style).toBeUndefined();

    const third = computeListItemMotionProps(2);
    expect(third.animated).toBe(true);
    expect(third.style).toEqual({ animationDelay: `${2 * STAGGER_STEP_MS}ms` });

    const capped = computeListItemMotionProps(MAX_STAGGER_ITEMS);
    expect(capped.animated).toBe(false);
    expect(capped.className).toBe('');
    expect(capped.style).toBeUndefined();

    const hugeIndex = computeListItemMotionProps(500);
    expect(hugeIndex.animated).toBe(false);
    expect(hugeIndex.className).toBe('');
  });

  it('skips all list animations when reducedMotion is enabled', () => {
    const props = computeListItemMotionProps(1, { reducedMotion: true });
    expect(props).toEqual({ className: '', style: undefined, animated: false });
  });
});

describe('motion: route transition controller & rapid forward/back navigation integration', () => {
  it('does not animate on initial render', () => {
    const initial = createInitialRouteTransitionState('/posts');
    expect(initial.phase).toBe('idle');
    expect(initial.hasNavigated).toBe(false);
    expect(initial.sequence).toBe(0);
  });

  it('handles rapid forward/back navigation deterministically and ignores stale completion callbacks', () => {
    let state = createInitialRouteTransitionState(resolveRouteTransitionKey('/'));
    expect(state.activeKey).toBe('/posts');
    expect(state.phase).toBe('idle');

    // Rapid sequence: /posts -> /tags -> /posts/monograph-1 -> back /tags -> back /posts -> forward /tags/history
    const navSequence = [
      '/tags',
      '/posts/monograph-1',
      '/tags',
      '/posts',
      '/tags/history',
    ];

    for (const nextPath of navSequence) {
      state = reduceRouteTransitionState(state, {
        type: 'NAVIGATE',
        nextKey: resolveRouteTransitionKey(nextPath),
        reducedMotion: false,
      });
    }

    expect(state.activeKey).toBe('/tags/history');
    expect(state.phase).toBe('entering');
    expect(state.sequence).toBe(5);
    expect(state.hasNavigated).toBe(true);

    // Stale completion from an earlier interrupted route (sequence 2) must be ignored
    const afterStale = reduceRouteTransitionState(state, { type: 'COMPLETE', sequence: 2 });
    expect(afterStale.phase).toBe('entering');
    expect(afterStale.activeKey).toBe('/tags/history');

    // Matching sequence completes cleanly to idle
    const finalState = reduceRouteTransitionState(afterStale, { type: 'COMPLETE', sequence: 5 });
    expect(finalState.phase).toBe('idle');
    expect(finalState.activeKey).toBe('/tags/history');
  });

  it('keeps reduced-motion route navigation immediately idle and visible', () => {
    let state = createInitialRouteTransitionState('/posts');
    state = reduceRouteTransitionState(state, {
      type: 'NAVIGATE',
      nextKey: '/tags',
      reducedMotion: true,
    });
    expect(state.activeKey).toBe('/tags');
    expect(state.phase).toBe('idle');
  });
});

describe('motion: SSR & component markup integrity', () => {
  it('renders RouteTransitionContainer with idle initial phase (no flash/mismatch on first paint)', () => {
    const html = renderToStaticMarkup(
      React.createElement(RouteTransitionContainer, {
        routeKey: '/posts',
        children: React.createElement('section', null, 'Archive Content'),
      })
    );
    expect(html).toContain('data-route-key="/posts"');
    expect(html).toContain('data-motion-phase="idle"');
    expect(html).not.toContain('folio-route-enter');
    expect(html).toContain('Archive Content');
  });

  it('renders AnimatedPresence with enter class & open data-state when present, and empty string when absent', () => {
    const openHtml = renderToStaticMarkup(
      React.createElement(AnimatedPresence, {
        present: true,
        variant: 'banner',
        children: React.createElement('aside', null, 'Cookie Banner'),
      })
    );
    expect(openHtml).toContain('data-state="open"');
    expect(openHtml).toContain('folio-banner-anim');
    expect(openHtml).toContain('Cookie Banner');

    const closedHtml = renderToStaticMarkup(
      React.createElement(AnimatedPresence, {
        present: false,
        variant: 'banner',
        children: React.createElement('aside', null, 'Cookie Banner'),
      })
    );
    expect(closedHtml).toBe('');
  });

  it('attaches folio-tab-anim to TabsContent and interactive press transition to Button', () => {
    const tabsHtml = renderToStaticMarkup(
      React.createElement(
        Tabs,
        { defaultValue: 'a' },
        React.createElement(
          TabsList,
          null,
          React.createElement(TabsTrigger, { value: 'a' }, 'Tab A')
        ),
        React.createElement(TabsContent, { value: 'a' }, 'Panel A')
      )
    );
    expect(tabsHtml).toContain('folio-tab-anim');
    expect(tabsHtml).toContain('data-state="active"');

    const btnHtml = renderToStaticMarkup(React.createElement(Button, null, 'Save'));
    expect(btnHtml).toContain('active:scale-[0.98]');
    expect(btnHtml).toContain('duration-150');
  });
});
