import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import {
  FOLIO_KEYBOARD_SHORTCUTS,
  isEditableEventTarget,
  matchGlobalShortcut,
  matchGraphShortcut,
} from './keyboardShortcuts';

describe('keyboardShortcuts', () => {
  it('guards against hijacking typing inside inputs, textareas, and contenteditable blocks', () => {
    expect(isEditableEventTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isEditableEventTarget({ tagName: 'textarea' })).toBe(true);
    expect(isEditableEventTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(
      isEditableEventTarget({
        tagName: 'DIV',
        getAttribute: (name: string) => (name === 'role' ? 'textbox' : null),
      })
    ).toBe(true);
    expect(isEditableEventTarget({ tagName: 'BUTTON' })).toBe(false);
    expect(isEditableEventTarget(null)).toBe(false);
  });

  it('matches global shortcuts including Persian-layout code fallbacks and respects editable fields', () => {
    expect(matchGlobalShortcut({ key: '?', shiftKey: true, target: { tagName: 'BODY' } })).toBe(
      'OPEN_HELP'
    );
    expect(matchGlobalShortcut({ key: '?', shiftKey: true, target: { tagName: 'INPUT' } })).toBeNull();
    expect(matchGlobalShortcut({ key: '/', ctrlKey: true, target: { tagName: 'INPUT' } })).toBe(
      'OPEN_HELP'
    );
    expect(matchGlobalShortcut({ key: '۱', code: 'Digit1', altKey: true, target: { tagName: 'BODY' } })).toBe(
      'NAV_POSTS'
    );
    expect(matchGlobalShortcut({ key: '۲', code: 'Digit2', altKey: true, target: { tagName: 'BODY' } })).toBe(
      'NAV_TAGS'
    );
    expect(matchGlobalShortcut({ key: '۳', code: 'Digit3', altKey: true, target: { tagName: 'BODY' } })).toBe(
      'NAV_EDITOR'
    );
    expect(matchGlobalShortcut({ key: 'م', code: 'KeyL', altKey: true, target: { tagName: 'BODY' } })).toBe(
      'TOGGLE_LIBRARY'
    );
    expect(matchGlobalShortcut({ key: 'ی', code: 'KeyD', altKey: true, target: { tagName: 'BODY' } })).toBe(
      'TOGGLE_THEME'
    );
    expect(matchGlobalShortcut({ key: 'k', ctrlKey: true, target: { tagName: 'INPUT' } })).toBe(
      'OPEN_COMMAND_PALETTE'
    );
    expect(matchGlobalShortcut({ key: 'ن', code: 'KeyK', metaKey: true, target: { tagName: 'BODY' } })).toBe(
      'OPEN_COMMAND_PALETTE'
    );
  });

  it('matches knowledge graph keyboard navigation shortcuts cleanly', () => {
    expect(matchGraphShortcut({ key: '+', target: { tagName: 'BODY' } })).toBe('ZOOM_IN');
    expect(matchGraphShortcut({ key: '-', target: { tagName: 'BODY' } })).toBe('ZOOM_OUT');
    expect(matchGraphShortcut({ key: '0', target: { tagName: 'BODY' } })).toBe('RESET_VIEW');
    expect(matchGraphShortcut({ key: 'f', target: { tagName: 'BODY' } })).toBe('FOCUS_SEARCH');
    expect(matchGraphShortcut({ key: 'f', target: { tagName: 'INPUT' } })).toBeNull();
    expect(matchGraphShortcut({ key: 'Escape', target: { tagName: 'INPUT' } })).toBe('CLEAR_OR_CLOSE');
    expect(FOLIO_KEYBOARD_SHORTCUTS.length).toBeGreaterThanOrEqual(15);
  });

  it('verifies Tauri v2 configuration, bundled SQLite Cargo dependencies, and IPC command parity', () => {
    const root = process.cwd();
    const tauriConf = JSON.parse(
      fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8')
    );
    expect(tauriConf.identifier).toBe('io.folio.archival.studio');
    expect(tauriConf.build.frontendDist).toBe('../dist');
    expect(tauriConf.app.withGlobalTauri).toBe(true);

    const cargoToml = fs.readFileSync(path.join(root, 'src-tauri/Cargo.toml'), 'utf8');
    expect(cargoToml).toContain('rusqlite');
    expect(cargoToml).toContain('bundled');
    expect(cargoToml).toContain('base64');

    const rustLib = fs.readFileSync(path.join(root, 'src-tauri/src/lib.rs'), 'utf8');
    const expectedCommands = [
      'folio_get_runtime_info',
      'folio_load_offline_vault',
      'folio_save_offline_vault',
      'folio_get_vault_health',
      'folio_restore_vault_snapshot',
      'folio_cache_media_asset',
      'folio_get_cached_media_asset',
    ];
    for (const cmd of expectedCommands) {
      expect(rustLib).toContain(`fn ${cmd}`);
      expect(rustLib).toContain(cmd);
    }

    const offlineEngineSrc = fs.readFileSync(path.join(root, 'src/lib/offlineEngine.ts'), 'utf8');
    for (const cmd of expectedCommands.filter((c) => c !== 'folio_get_runtime_info')) {
      expect(offlineEngineSrc).toContain(cmd);
    }
  });
});
