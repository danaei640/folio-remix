/**
 * Unified Keyboard-First Shortcut Registry & Event Guards
 * Covers Global Navigation, Search, Knowledge Graph, and Block Editor workflows.
 */

export type ShortcutCategory = 'global' | 'search' | 'graph' | 'editor';

export interface KeyboardShortcutSpec {
  id: string;
  category: ShortcutCategory;
  keys: string[];
  labelKey: string;
}

export const FOLIO_KEYBOARD_SHORTCUTS: KeyboardShortcutSpec[] = [
  // Global Navigation & Chrome
  { id: 'global.help', category: 'global', keys: ['Shift', '?'], labelKey: 'shortcuts.global.help' },
  { id: 'global.posts', category: 'global', keys: ['Alt', '1'], labelKey: 'shortcuts.global.posts' },
  { id: 'global.tags', category: 'global', keys: ['Alt', '2'], labelKey: 'shortcuts.global.tags' },
  { id: 'global.editor', category: 'global', keys: ['Alt', '3'], labelKey: 'shortcuts.global.editor' },
  { id: 'global.library', category: 'global', keys: ['Alt', 'L'], labelKey: 'shortcuts.global.library' },
  { id: 'global.theme', category: 'global', keys: ['Alt', 'D'], labelKey: 'shortcuts.global.theme' },

  // Search & Archive
  { id: 'search.focus_slash', category: 'search', keys: ['/'], labelKey: 'shortcuts.search.focus' },
  { id: 'search.focus_cmdk', category: 'search', keys: ['Ctrl/⌘', 'K'], labelKey: 'shortcuts.search.cmdk' },
  { id: 'search.toggle_graph', category: 'search', keys: ['Alt', 'G'], labelKey: 'shortcuts.search.graph' },
  { id: 'search.escape', category: 'search', keys: ['Esc'], labelKey: 'shortcuts.search.escape' },

  // Knowledge Graph
  { id: 'graph.zoom_in', category: 'graph', keys: ['+'], labelKey: 'shortcuts.graph.zoom_in' },
  { id: 'graph.zoom_out', category: 'graph', keys: ['-'], labelKey: 'shortcuts.graph.zoom_out' },
  { id: 'graph.reset', category: 'graph', keys: ['0'], labelKey: 'shortcuts.graph.reset' },
  { id: 'graph.search', category: 'graph', keys: ['F'], labelKey: 'shortcuts.graph.search' },
  { id: 'graph.escape', category: 'graph', keys: ['Esc'], labelKey: 'shortcuts.graph.escape' },

  // Block Editor
  { id: 'editor.save', category: 'editor', keys: ['Ctrl/⌘', 'S'], labelKey: 'shortcuts.editor.save' },
  { id: 'editor.undo', category: 'editor', keys: ['Ctrl/⌘', 'Z'], labelKey: 'shortcuts.editor.undo' },
  { id: 'editor.redo', category: 'editor', keys: ['Ctrl/⌘', 'Shift', 'Z'], labelKey: 'shortcuts.editor.redo' },
  { id: 'editor.focus', category: 'editor', keys: ['Alt', 'Z'], labelKey: 'shortcuts.editor.focus' },
  { id: 'editor.slash', category: 'editor', keys: ['/'], labelKey: 'shortcuts.editor.slash' },
  { id: 'editor.wikilink', category: 'editor', keys: ['[['], labelKey: 'shortcuts.editor.wikilink' },
  { id: 'editor.bold', category: 'editor', keys: ['Ctrl/⌘', 'B'], labelKey: 'shortcuts.editor.bold' },
  { id: 'editor.italic', category: 'editor', keys: ['Ctrl/⌘', 'I'], labelKey: 'shortcuts.editor.italic' },
];

export interface MinimalKeyTarget {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
}

/**
 * Returns true when focus is inside an editable form field or rich editor,
 * so bare single-key shortcuts never hijack typing.
 */
export function isEditableEventTarget(target: EventTarget | MinimalKeyTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as MinimalKeyTarget;
  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (el.isContentEditable) return true;
  if (typeof el.getAttribute === 'function') {
    const role = el.getAttribute('role');
    if (role === 'textbox' || role === 'combobox' || role === 'searchbox') {
      return true;
    }
  }
  return false;
}

export type GlobalShortcutIntent =
  | 'OPEN_COMMAND_PALETTE'
  | 'OPEN_HELP'
  | 'NAV_POSTS'
  | 'NAV_TAGS'
  | 'NAV_EDITOR'
  | 'TOGGLE_LIBRARY'
  | 'TOGGLE_THEME'
  | null;

export function matchGlobalShortcut(e: {
  key: string;
  code?: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  target: EventTarget | MinimalKeyTarget | null;
}): GlobalShortcutIntent {
  const editable = isEditableEventTarget(e.target);

  // Ctrl+K or Cmd+K opens unified Command Palette from anywhere (including RTL layouts via e.code)
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key.toLowerCase() === 'k' || e.code === 'KeyK')) {
    return 'OPEN_COMMAND_PALETTE';
  }

  // Ctrl+/ or Cmd+/ works anywhere; Shift+? or ? works when not typing in an input
  if ((e.ctrlKey || e.metaKey) && e.key === '/') {
    return 'OPEN_HELP';
  }
  if (!editable && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
    return 'OPEN_HELP';
  }

  // Alt-modified navigation shortcuts work reliably in RTL/Persian keyboard layouts via e.code fallback
  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    const keyLower = e.key.toLowerCase();
    const code = e.code || '';
    if (keyLower === '1' || code === 'Digit1') return 'NAV_POSTS';
    if (keyLower === '2' || code === 'Digit2') return 'NAV_TAGS';
    if (keyLower === '3' || code === 'Digit3') return 'NAV_EDITOR';
    if (keyLower === 'l' || code === 'KeyL') return 'TOGGLE_LIBRARY';
    if (keyLower === 'd' || code === 'KeyD') return 'TOGGLE_THEME';
  }

  return null;
}

export type GraphShortcutIntent =
  | 'ZOOM_IN'
  | 'ZOOM_OUT'
  | 'RESET_VIEW'
  | 'FOCUS_SEARCH'
  | 'CLEAR_OR_CLOSE'
  | null;

export function matchGraphShortcut(e: {
  key: string;
  code?: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  target: EventTarget | MinimalKeyTarget | null;
}): GraphShortcutIntent {
  if (e.key === 'Escape') return 'CLEAR_OR_CLOSE';
  if (isEditableEventTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) {
    return null;
  }
  if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') return 'ZOOM_IN';
  if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') return 'ZOOM_OUT';
  if (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0') return 'RESET_VIEW';
  if (e.key.toLowerCase() === 'f' || e.code === 'KeyF') return 'FOCUS_SEARCH';
  return null;
}
