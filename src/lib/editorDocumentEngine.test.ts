import { describe, it, expect } from 'vitest';
import type { PlateBlock } from '../types/folio';
import {
  createEditorHistory,
  pushEditorHistory,
  undoEditorHistory,
  redoEditorHistory,
  canUndoHistory,
  canRedoHistory,
  updateBlockInList,
  insertBlockAfter,
  removeBlockAt,
  duplicateBlockAt,
  moveBlockAt,
  splitBlockAtCursor,
  mergeBlockWithPrevious,
  extractEditorOutline,
  computeDocumentStats,
} from './editorDocumentEngine';

const sampleBlocks = (): PlateBlock[] => [
  { id: 'b1', type: 'h1', content: 'مقدمه معماری', direction: 'RTL' },
  { id: 'b2', type: 'paragraph', content: 'نور در حیاط مرکزی نقشی ساختاری دارد.', direction: 'RTL' },
  { id: 'b3', type: 'h2', content: 'هندسه سایه', direction: 'RTL' },
];

describe('editorDocumentEngine — Undo/Redo History & Block Operations', () => {
  it('pushes snapshots, supports undo/redo, and clears redo stack on new edits', () => {
    const b0 = sampleBlocks();
    let history = createEditorHistory({ blocks: b0, title: 'عنوان ۱', focusedBlockId: 'b1' }, 50, 1000);
    expect(canUndoHistory(history)).toBe(false);
    expect(canRedoHistory(history)).toBe(false);

    const b1 = updateBlockInList(b0, 'b2', { content: 'متن ویرایش‌شده اول' });
    history = pushEditorHistory(
      history,
      { blocks: b1, title: 'عنوان ۱', focusedBlockId: 'b2' },
      { now: 2000, forceCheckpoint: true }
    );
    expect(canUndoHistory(history)).toBe(true);

    const b2 = updateBlockInList(b1, 'b2', { content: 'متن ویرایش‌شده دوم' });
    history = pushEditorHistory(
      history,
      { blocks: b2, title: 'عنوان ۲', focusedBlockId: 'b2' },
      { now: 3000, forceCheckpoint: true }
    );
    expect(history.past).toHaveLength(2);

    history = undoEditorHistory(history);
    expect(history.present.title).toBe('عنوان ۱');
    expect(history.present.blocks[1].content).toBe('متن ویرایش‌شده اول');
    expect(canRedoHistory(history)).toBe(true);

    history = redoEditorHistory(history);
    expect(history.present.title).toBe('عنوان ۲');
    expect(history.present.blocks[1].content).toBe('متن ویرایش‌شده دوم');

    // Undo once then branch with a new edit -> clears future
    history = undoEditorHistory(history);
    const b3 = updateBlockInList(history.present.blocks, 'b2', { content: 'شاخه جدید' });
    history = pushEditorHistory(
      history,
      { blocks: b3, title: 'عنوان ۱', focusedBlockId: 'b2' },
      { now: 4000, forceCheckpoint: true }
    );
    expect(canRedoHistory(history)).toBe(false);
  });

  it('coalesces rapid typing edits within coalesceMs into a single undo checkpoint', () => {
    const b0 = sampleBlocks();
    let history = createEditorHistory({ blocks: b0, title: 'عنوان', focusedBlockId: 'b2' }, 50, 1000);

    // First keystroke pushes checkpoint
    const b1 = updateBlockInList(b0, 'b2', { content: 'الف' });
    history = pushEditorHistory(
      history,
      { blocks: b1, title: 'عنوان', focusedBlockId: 'b2', coalesceKey: 'block:b2' },
      { now: 2000, coalesceMs: 650 }
    );
    expect(history.past).toHaveLength(1);

    // Rapid second keystroke within 200ms coalesces into present
    const b2 = updateBlockInList(b1, 'b2', { content: 'الف ب' });
    history = pushEditorHistory(
      history,
      { blocks: b2, title: 'عنوان', focusedBlockId: 'b2', coalesceKey: 'block:b2' },
      { now: 2200, coalesceMs: 650 }
    );
    expect(history.past).toHaveLength(1);
    expect(history.present.blocks[1].content).toBe('الف ب');

    // Typing after pause (>650ms) creates a new checkpoint
    const b3 = updateBlockInList(b2, 'b2', { content: 'الف ب ج' });
    history = pushEditorHistory(
      history,
      { blocks: b3, title: 'عنوان', focusedBlockId: 'b2', coalesceKey: 'block:b2' },
      { now: 3500, coalesceMs: 650 }
    );
    expect(history.past).toHaveLength(2);
  });

  it('enforces bounded history depth (maxEntries)', () => {
    let blocks = sampleBlocks();
    let history = createEditorHistory({ blocks, title: 'T', focusedBlockId: 'b2' }, 5, 1000);
    for (let i = 1; i <= 10; i++) {
      blocks = updateBlockInList(blocks, 'b2', { content: `rev-${i}` });
      history = pushEditorHistory(
        history,
        { blocks, title: 'T', focusedBlockId: 'b2' },
        { now: 1000 + i * 1000, forceCheckpoint: true }
      );
    }
    expect(history.past.length).toBeLessThanOrEqual(5);
  });

  it('performs pure block CRUD: insert, duplicate, move, remove, split, and merge', () => {
    const initial = sampleBlocks();

    const inserted = insertBlockAfter(initial, 0, {
      id: 'b-new',
      type: 'paragraph',
      content: 'بند میانی',
      direction: 'RTL',
    });
    expect(inserted.map((b) => b.id)).toEqual(['b1', 'b-new', 'b2', 'b3']);

    const { blocks: duplicated, duplicatedId } = duplicateBlockAt(inserted, 1, 'b-dup');
    expect(duplicatedId).toBe('b-dup');
    expect(duplicated[2].content).toBe('بند میانی');

    const moved = moveBlockAt(duplicated, 2, -1);
    expect(moved[1].id).toBe('b-dup');

    const { blocks: split, newBlockId } = splitBlockAtCursor(moved, 1, 3, 'RTL', 'b-split');
    expect(newBlockId).toBe('b-split');
    expect(split[1].content).toBe('بند');
    expect(split[2].content).toBe(' میانی');

    const { blocks: merged, caretOffset } = mergeBlockWithPrevious(split, 2);
    expect(caretOffset).toBe(3);
    expect(merged[1].content).toBe('بند میانی');

    const { blocks: removed } = removeBlockAt(merged, 0);
    expect(removed[0].id).toBe('b-dup');

    // Removing the last remaining block resets it to an empty paragraph instead of empty array
    const single = [{ id: 'only', type: 'h1' as const, content: 'عنوان', direction: 'RTL' as const }];
    const { blocks: reset } = removeBlockAt(single, 0);
    expect(reset).toHaveLength(1);
    expect(reset[0].type).toBe('paragraph');
    expect(reset[0].content).toBe('');
  });

  it('extracts H1-H3 outline and calculates accurate Persian/English writing stats', () => {
    const blocks: PlateBlock[] = [
      { id: 'h1', type: 'h1', content: 'سرفصل **نخست**', direction: 'RTL' },
      { id: 'p1', type: 'paragraph', content: 'این یک متن پژوهشی با [[پیوند|نام نمایشی]] است.', direction: 'RTL' },
      { id: 'h2', type: 'h2', content: 'بخش دوم', direction: 'RTL' },
      { id: 'h3', type: 'h3', content: 'زیربخش سوم', direction: 'RTL' },
      { id: 'ul1', type: 'ul', content: '', listItems: [{ text: 'مورد اول' }, { text: 'مورد دوم' }] },
    ];

    const outline = extractEditorOutline(blocks);
    expect(outline).toHaveLength(3);
    expect(outline.map((o) => [o.level, o.text])).toEqual([
      [1, 'سرفصل نخست'],
      [2, 'بخش دوم'],
      [3, 'زیربخش سوم'],
    ]);

    const stats = computeDocumentStats('عنوان رساله', blocks);
    expect(stats.blockCount).toBe(5);
    expect(stats.headingCount).toBe(3);
    expect(stats.wordCount).toBeGreaterThanOrEqual(16);
    expect(stats.readingTimeMinutes).toBe(1);
  });
});
