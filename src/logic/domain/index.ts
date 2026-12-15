/**
 * LAYER 2 (LOGIC / DOMAIN) — BARREL
 *
 * Pure, framework-agnostic business rules and engines.
 * Zero React, zero DOM, zero transport/infrastructure imports.
 */

export * from './accessControl';
export * from './routing';
export * from './postFactory';
export * from './recommendations';
export * from './formatters';
export * from './theme';

export * from '../../lib/backlinksEngine';
export * from '../../lib/commandPaletteEngine';
export * from '../../lib/editorDocumentEngine';
export * from '../../lib/keyboardShortcuts';
export * from '../../lib/knowledgeGraphEngine';
export * from '../../lib/motion';
export * from '../../lib/obsidianParser';
export * from '../../lib/searchQuery';
export * from '../../lib/tagSynthesis';
