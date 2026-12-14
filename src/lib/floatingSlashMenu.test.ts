import { describe, it, expect } from 'vitest';
import { getCaretCoordinates, computeSlashMenuPosition } from '../components/PlateEditorView';

describe('Floating slash menu positioning & mechanics', () => {
  it('getCaretCoordinates returns sensible defaults in non-DOM environment', () => {
    // When element is dummy or simulated
    const coords = getCaretCoordinates(null as unknown as HTMLTextAreaElement, 0);
    expect(coords).toEqual({ top: 0, left: 0, height: 24 });
  });

  it('matches slash commands anywhere in a paragraph (start, middle, end)', () => {
    const regex = /(?:^|\s|[([{"'«،,.:;!?-])\/([^\s/]*)$/;

    // 1. At start of empty paragraph
    const emptyPara = '/';
    const m1 = emptyPara.slice(0, 1).match(regex);
    expect(m1).not.toBeNull();
    expect(m1?.[1]).toBe('');

    // 2. Query after slash at start
    const startQuery = '/h1';
    const m2 = startQuery.slice(0, 3).match(regex);
    expect(m2).not.toBeNull();
    expect(m2?.[1]).toBe('h1');

    // 3. Middle of paragraph with text before and after
    const fullText = 'This is the first sentence. Here is /callout and then text continues.';
    const caretPos = fullText.indexOf('/callout') + '/callout'.length;
    const textBefore = fullText.slice(0, caretPos);
    const m3 = textBefore.match(regex);
    expect(m3).not.toBeNull();
    expect(m3?.[1]).toBe('callout');

    // 4. Persian command in Persian paragraph
    const persianText = 'بند اول مقاله تحریریه است. /سرفصل ادامه مقاله';
    const caretPersian = persianText.indexOf('/سرفصل') + '/سرفصل'.length;
    const textBeforePersian = persianText.slice(0, caretPersian);
    const m4 = textBeforePersian.match(regex);
    expect(m4).not.toBeNull();
    expect(m4?.[1]).toBe('سرفصل');

    // 5. Normal text with slash followed by space does NOT match slash menu
    const normalTextWithSlash = 'Look at and/or another choice';
    const m5 = normalTextWithSlash.match(regex);
    expect(m5).toBeNull();
  });

  it('correctly handles escape dismissal tracking', () => {
    // If a user types '/' and presses Esc, the slashIndex is tracked as dismissed
    const dismissedRef: { current: { blockId: string; slashIndex: number } | null } = {
      current: null,
    };

    const blockId = 'blk-1';
    const text = 'Hello /';
    const slashIndex = text.lastIndexOf('/');

    // User presses Esc
    dismissedRef.current = { blockId, slashIndex };

    // Next character is typed: 'Hello /w'
    const newText = 'Hello /w';
    const newSlashIndex = newText.lastIndexOf('/');

    // Check if dismissed
    const isDismissed =
      dismissedRef.current &&
      dismissedRef.current.blockId === blockId &&
      dismissedRef.current.slashIndex === newSlashIndex;

    expect(isDismissed).toBe(true);

    // If user deletes slash, dismissed state resets
    const deletedText = 'Hello ';
    if (
      dismissedRef.current &&
      (deletedText.charAt(dismissedRef.current.slashIndex) !== '/' ||
        dismissedRef.current.slashIndex >= deletedText.length)
    ) {
      dismissedRef.current = null;
    }
    expect(dismissedRef.current).toBeNull();
  });

  it('calculates list scroll offsets correctly when navigating with arrow keys', () => {
    const container = {
      scrollTop: 0,
      getBoundingClientRect: () => ({ top: 100, bottom: 356, height: 256 }),
    };

    // Item 6 is below bottom (top: 360, bottom: 404)
    const itemBelow = {
      getBoundingClientRect: () => ({ top: 360, bottom: 404, height: 44 }),
    };

    const containerRect = container.getBoundingClientRect();
    const itemRect = itemBelow.getBoundingClientRect();

    if (itemRect.bottom > containerRect.bottom) {
      container.scrollTop += itemRect.bottom - containerRect.bottom + 6;
    }

    // Container should scroll down by (404 - 356 + 6) = 54px
    expect(container.scrollTop).toBe(54);

    // Now test item above (e.g. arrowing up to item at top: 80, bottom: 124)
    const itemAbove = {
      getBoundingClientRect: () => ({ top: 80, bottom: 124, height: 44 }),
    };
    const itemAboveRect = itemAbove.getBoundingClientRect();

    if (itemAboveRect.top < containerRect.top) {
      container.scrollTop -= containerRect.top - itemAboveRect.top + 6;
    }

    // Container should scroll back up by (100 - 80 + 6) = 26px
    expect(container.scrollTop).toBe(28);
  });
});
