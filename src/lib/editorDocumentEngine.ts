import type { PlateBlock, PlateBlockType, TextDirection } from '../types/folio';

export interface EditorHistorySnapshot {
  blocks: PlateBlock[];
  title: string;
  focusedBlockId: string | null;
  timestamp: number;
  coalesceKey?: string;
}

export interface EditorHistoryState {
  past: EditorHistorySnapshot[];
  present: EditorHistorySnapshot;
  future: EditorHistorySnapshot[];
  maxEntries: number;
}

export interface EditorOutlineItem {
  blockId: string;
  blockIndex: number;
  level: 1 | 2 | 3;
  text: string;
}

export interface EditorDocumentStats {
  wordCount: number;
  characterCount: number;
  blockCount: number;
  headingCount: number;
  readingTimeMinutes: number;
}

export const DEFAULT_HISTORY_COALESCE_MS = 650;
export const DEFAULT_MAX_HISTORY_ENTRIES = 80;

function cloneBlocks(blocks: PlateBlock[]): PlateBlock[] {
  return blocks.map((block) => ({
    ...block,
    listItems: block.listItems ? block.listItems.map((item) => ({ ...item })) : undefined,
    tableRows: block.tableRows ? block.tableRows.map((row) => [...row]) : undefined,
    mediaItems: block.mediaItems ? block.mediaItems.map((item) => ({ ...item })) : undefined,
  }));
}

export function blocksAreStructurallyEqual(a: PlateBlock[], b: PlateBlock[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ba = a[i];
    const bb = b[i];
    if (
      ba.id !== bb.id ||
      ba.type !== bb.type ||
      ba.content !== bb.content ||
      ba.direction !== bb.direction ||
      ba.calloutVariant !== bb.calloutVariant ||
      ba.calloutTitle !== bb.calloutTitle ||
      ba.mediaUrl !== bb.mediaUrl ||
      ba.mediaCaption !== bb.mediaCaption ||
      ba.mediaWidth !== bb.mediaWidth ||
      ba.mediaAlign !== bb.mediaAlign ||
      ba.language !== bb.language
    ) {
      return false;
    }
    if (JSON.stringify(ba.listItems || null) !== JSON.stringify(bb.listItems || null)) {
      return false;
    }
    if (JSON.stringify(ba.tableRows || null) !== JSON.stringify(bb.tableRows || null)) {
      return false;
    }
    if (JSON.stringify(ba.mediaItems || null) !== JSON.stringify(bb.mediaItems || null)) {
      return false;
    }
  }
  return true;
}

export function createEditorHistory(
  initial: Omit<EditorHistorySnapshot, 'timestamp'>,
  maxEntries = DEFAULT_MAX_HISTORY_ENTRIES,
  now = Date.now()
): EditorHistoryState {
  return {
    past: [],
    present: {
      blocks: cloneBlocks(initial.blocks),
      title: initial.title,
      focusedBlockId: initial.focusedBlockId,
      timestamp: now,
    },
    future: [],
    maxEntries: Math.max(5, maxEntries),
  };
}

export function pushEditorHistory(
  state: EditorHistoryState,
  next: Omit<EditorHistorySnapshot, 'timestamp'>,
  options: {
    now?: number;
    coalesceMs?: number;
    forceCheckpoint?: boolean;
  } = {}
): EditorHistoryState {
  const now = options.now ?? Date.now();
  const coalesceMs = options.coalesceMs ?? DEFAULT_HISTORY_COALESCE_MS;

  if (
    state.present.title === next.title &&
    blocksAreStructurallyEqual(state.present.blocks, next.blocks)
  ) {
    return state;
  }

  const nextSnapshot: EditorHistorySnapshot = {
    blocks: cloneBlocks(next.blocks),
    title: next.title,
    focusedBlockId: next.focusedBlockId,
    timestamp: now,
    coalesceKey: next.coalesceKey,
  };

  const canCoalesce =
    !options.forceCheckpoint &&
    Boolean(next.coalesceKey) &&
    state.present.coalesceKey === next.coalesceKey &&
    now - state.present.timestamp <= coalesceMs;

  if (canCoalesce) {
    return {
      ...state,
      present: nextSnapshot,
      future: [],
    };
  }

  const nextPast = [...state.past, state.present];
  if (nextPast.length > state.maxEntries) {
    nextPast.splice(0, nextPast.length - state.maxEntries);
  }

  return {
    ...state,
    past: nextPast,
    present: nextSnapshot,
    future: [],
  };
}

export function canUndoHistory(state: EditorHistoryState): boolean {
  return state.past.length > 0;
}

export function canRedoHistory(state: EditorHistoryState): boolean {
  return state.future.length > 0;
}

export function undoEditorHistory(state: EditorHistoryState): EditorHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  const nextPast = state.past.slice(0, -1);
  return {
    ...state,
    past: nextPast,
    present: {
      ...previous,
      blocks: cloneBlocks(previous.blocks),
    },
    future: [state.present, ...state.future].slice(0, state.maxEntries),
  };
}

export function redoEditorHistory(state: EditorHistoryState): EditorHistoryState {
  if (state.future.length === 0) return state;
  const [next, ...restFuture] = state.future;
  return {
    ...state,
    past: [...state.past, state.present].slice(-state.maxEntries),
    present: {
      ...next,
      blocks: cloneBlocks(next.blocks),
    },
    future: restFuture,
  };
}

// ============================================================================
// PURE BLOCK DOCUMENT OPERATIONS
// ============================================================================

export function createBlockId(prefix = 'blk'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export function updateBlockInList(
  blocks: PlateBlock[],
  blockId: string,
  patch: Partial<PlateBlock>
): PlateBlock[] {
  return blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b));
}

export function insertBlockAfter(
  blocks: PlateBlock[],
  index: number,
  newBlock: PlateBlock
): PlateBlock[] {
  const safeIndex = Math.max(-1, Math.min(index, blocks.length - 1));
  const next = [...blocks];
  next.splice(safeIndex + 1, 0, newBlock);
  return next;
}

export function removeBlockAt(
  blocks: PlateBlock[],
  index: number
): { blocks: PlateBlock[]; focusBlockId: string | null } {
  if (index < 0 || index >= blocks.length) {
    return { blocks, focusBlockId: blocks[0]?.id || null };
  }
  if (blocks.length <= 1) {
    const only = blocks[0];
    return {
      blocks: [{ ...only, type: 'paragraph', content: '' }],
      focusBlockId: only.id,
    };
  }
  const prevId = blocks[Math.max(0, index - 1)]?.id || null;
  return {
    blocks: blocks.filter((_, i) => i !== index),
    focusBlockId: prevId,
  };
}

export function duplicateBlockAt(
  blocks: PlateBlock[],
  index: number,
  nextId = createBlockId()
): { blocks: PlateBlock[]; duplicatedId: string | null } {
  const source = blocks[index];
  if (!source) return { blocks, duplicatedId: null };
  const copy: PlateBlock = {
    ...cloneBlocks([source])[0],
    id: nextId,
  };
  return {
    blocks: insertBlockAfter(blocks, index, copy),
    duplicatedId: nextId,
  };
}

export function moveBlockAt(
  blocks: PlateBlock[],
  index: number,
  delta: -1 | 1
): PlateBlock[] {
  const target = index + delta;
  if (index < 0 || index >= blocks.length || target < 0 || target >= blocks.length) {
    return blocks;
  }
  const next = [...blocks];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

export function splitBlockAtCursor(
  blocks: PlateBlock[],
  index: number,
  cursorOffset: number,
  direction: TextDirection,
  nextId = createBlockId()
): { blocks: PlateBlock[]; newBlockId: string | null } {
  const target = blocks[index];
  if (!target) return { blocks, newBlockId: null };
  const safeOffset = Math.max(0, Math.min(cursorOffset, target.content.length));
  const before = target.content.slice(0, safeOffset);
  const after = target.content.slice(safeOffset);

  const next = [...blocks];
  next[index] = { ...target, content: before };
  next.splice(index + 1, 0, {
    id: nextId,
    type: 'paragraph',
    content: after,
    direction: target.direction || direction,
  });
  return { blocks: next, newBlockId: nextId };
}

export function mergeBlockWithPrevious(
  blocks: PlateBlock[],
  index: number
): { blocks: PlateBlock[]; mergedBlockId: string | null; caretOffset: number } {
  if (index <= 0 || index >= blocks.length) {
    return { blocks, mergedBlockId: blocks[index]?.id || null, caretOffset: 0 };
  }
  const prev = blocks[index - 1];
  const current = blocks[index];
  const mergeableTypes: PlateBlockType[] = ['paragraph', 'h1', 'h2', 'h3', 'blockquote'];
  if (!mergeableTypes.includes(prev.type) || !mergeableTypes.includes(current.type)) {
    return { blocks, mergedBlockId: prev.id, caretOffset: prev.content.length };
  }
  const caretOffset = prev.content.length;
  const next = [...blocks];
  next[index - 1] = {
    ...prev,
    content: `${prev.content}${current.content}`,
  };
  next.splice(index, 1);
  return { blocks: next, mergedBlockId: prev.id, caretOffset };
}

// ============================================================================
// DOCUMENT OUTLINE & WRITING METRICS
// ============================================================================

function stripMarkdownSyntax(raw: string): string {
  return raw
    .replace(/!\[\[[^\]]+\]\]/g, ' ')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_~>#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractEditorOutline(blocks: PlateBlock[]): EditorOutlineItem[] {
  const outline: EditorOutlineItem[] = [];
  blocks.forEach((block, index) => {
    if (block.type !== 'h1' && block.type !== 'h2' && block.type !== 'h3') return;
    const text = stripMarkdownSyntax(block.content);
    if (!text) return;
    const level: 1 | 2 | 3 = block.type === 'h1' ? 1 : block.type === 'h2' ? 2 : 3;
    outline.push({
      blockId: block.id,
      blockIndex: index,
      level,
      text,
    });
  });
  return outline;
}

export function computeDocumentStats(title: string, blocks: PlateBlock[]): EditorDocumentStats {
  const textParts: string[] = [];
  if (title.trim()) textParts.push(title.trim());

  let headingCount = 0;

  for (const block of blocks) {
    if (block.type === 'h1' || block.type === 'h2' || block.type === 'h3') {
      headingCount += 1;
    }
    if (block.content) {
      textParts.push(stripMarkdownSyntax(block.content));
    }
    if (block.calloutTitle) {
      textParts.push(stripMarkdownSyntax(block.calloutTitle));
    }
    if (block.listItems && block.listItems.length > 0) {
      for (const item of block.listItems) {
        if (item.text) textParts.push(stripMarkdownSyntax(item.text));
      }
    }
    if (block.tableRows && block.tableRows.length > 0) {
      for (const row of block.tableRows) {
        for (const cell of row) {
          if (cell) textParts.push(stripMarkdownSyntax(cell));
        }
      }
    }
  }

  const combined = textParts.join(' ').replace(/\s+/g, ' ').trim();
  const words = combined ? combined.split(' ').filter(Boolean) : [];
  const wordCount = words.length;
  const characterCount = combined.length;
  // Average Persian/academic deep reading speed ~185 wpm
  const readingTimeMinutes = wordCount === 0 ? 0 : Math.max(1, Math.ceil(wordCount / 185));

  return {
    wordCount,
    characterCount,
    blockCount: blocks.length,
    headingCount,
    readingTimeMinutes,
  };
}
