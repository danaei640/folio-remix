/**
 * LAYER 2 (LOGIC / DOMAIN) — TRI-STATE THEME RESOLUTION
 *
 * Pure, dependency-free theme mode helpers supporting light, dark, and system
 * preferences across web and desktop runtimes.
 */

export type ThemeMode = 'light' | 'dark' | 'system';

export const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'system'] as const;

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function normalizeThemeMode(
  stored: unknown,
  fallbackDarkMode?: boolean
): ThemeMode {
  if (isThemeMode(stored)) {
    return stored;
  }
  if (fallbackDarkMode === true) return 'dark';
  if (fallbackDarkMode === false) return 'light';
  return 'system';
}

export function resolveEffectiveDarkMode(
  mode: ThemeMode,
  systemPrefersDark: boolean
): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return Boolean(systemPrefersDark);
}

export function toggleThemeModeBinary(
  currentMode: ThemeMode,
  systemPrefersDark: boolean
): Exclude<ThemeMode, 'system'> {
  return resolveEffectiveDarkMode(currentMode, systemPrefersDark) ? 'light' : 'dark';
}
