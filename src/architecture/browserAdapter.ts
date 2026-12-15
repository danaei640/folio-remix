import type {
  AppEventBusPort,
  CookiePort,
  RouteLocationSnapshot,
  RouterPort,
  StoragePort,
  ThemeSurfacePort,
} from './ports';

export const AUTH_TOKEN_KEY = 'folio_auth_token';
export const VISITOR_COOKIE_NAME = 'folio_visitor_id';

export const browserCookiePort: CookiePort = {
  read(name: string): string | null {
    if (typeof document === 'undefined') return null;
    const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
    return match ? decodeURIComponent(match[2]) : null;
  },
  write(name: string, value: string, days = 365): void {
    if (typeof document === 'undefined') return;
    const expires = new Date(Date.now() + days * 864e5).toUTCString();
    document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
  },
};

export const browserStoragePort: StoragePort = {
  getItem(key: string): string | null {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
    } catch {
      // ignore restricted storage contexts
    }
  },
  removeItem(key: string): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(key);
      }
    } catch {
      // ignore restricted storage contexts
    }
  },
};

export function readBrowserCookie(name: string): string | null {
  return browserCookiePort.read(name);
}

export function writeBrowserCookie(name: string, value: string, days = 365): void {
  browserCookiePort.write(name, value, days);
}

export function getOrCreateVisitorCookieHash(
  cookies: CookiePort = browserCookiePort,
  storage: StoragePort = browserStoragePort
): string {
  const fromCookie = cookies.read(VISITOR_COOKIE_NAME);
  if (fromCookie && fromCookie.startsWith('fl_')) {
    storage.setItem(VISITOR_COOKIE_NAME, fromCookie);
    return fromCookie;
  }

  const fromStorage = storage.getItem(VISITOR_COOKIE_NAME);
  if (fromStorage && fromStorage.startsWith('fl_')) {
    cookies.write(VISITOR_COOKIE_NAME, fromStorage);
    return fromStorage;
  }

  const randomHex = Array.from({ length: 16 }, () =>
    Math.floor(Math.random() * 16).toString(16)
  ).join('');
  const created = `fl_${randomHex}`;
  cookies.write(VISITOR_COOKIE_NAME, created);
  storage.setItem(VISITOR_COOKIE_NAME, created);
  return created;
}

export function getAuthToken(storage: StoragePort = browserStoragePort): string | null {
  return storage.getItem(AUTH_TOKEN_KEY);
}

export function setAuthToken(
  token: string,
  storage: StoragePort = browserStoragePort
): void {
  storage.setItem(AUTH_TOKEN_KEY, token);
}

export function clearAuthToken(storage: StoragePort = browserStoragePort): void {
  storage.removeItem(AUTH_TOKEN_KEY);
}

function readWindowLocation(): RouteLocationSnapshot {
  if (typeof window === 'undefined') {
    return { pathname: '/posts', search: '' };
  }
  const pathname = window.location.pathname === '/' ? '/posts' : window.location.pathname;
  return { pathname, search: window.location.search || '' };
}

export const browserRouterPort: RouterPort = {
  getLocation: readWindowLocation,
  push(url: string): void {
    if (typeof window === 'undefined') return;
    window.history.pushState({}, '', url);
  },
  subscribe(listener: (next: RouteLocationSnapshot) => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const onPopState = () => listener(readWindowLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  },
};

export const THEME_MODE_STORAGE_KEY = 'folio_theme_mode';

export const browserThemeSurfacePort: ThemeSurfacePort = {
  applyDarkMode(darkMode: boolean): void {
    if (typeof document === 'undefined') return;
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  },
  readThemeMode() {
    const raw = browserStoragePort.getItem(THEME_MODE_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') {
      return raw;
    }
    return null;
  },
  writeThemeMode(mode) {
    browserStoragePort.setItem(THEME_MODE_STORAGE_KEY, mode);
  },
  getSystemPrefersDark(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  },
  subscribeSystemTheme(listener: (prefersDark: boolean) => void): () => void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return () => {};
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => listener(event.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return () => {};
  },
};

export const browserEventBusPort: AppEventBusPort = {
  emit(eventName: string): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent(eventName));
  },
  subscribe(eventName: string, listener: () => void): () => void {
    if (typeof window === 'undefined') return () => {};
    window.addEventListener(eventName, listener);
    return () => window.removeEventListener(eventName, listener);
  },
};
