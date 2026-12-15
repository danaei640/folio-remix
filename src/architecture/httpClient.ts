import {
  handleOfflineApiRequest,
  isOfflineEngineActive,
  setForcedOfflineLocalMode,
  syncOnlineResponseToOfflineVault,
} from '../lib/offlineEngine';
import { getAuthToken, getOrCreateVisitorCookieHash } from './browserAdapter';

/**
 * LAYER 1 (ARCHITECTURE) — UNIFIED HTTP + OFFLINE VAULT TRANSPORT
 *
 * Bridges live Express HTTP APIs and the local-first Offline/Tauri vault.
 * Automatically attaches auth bearer & visitor headers, detects SPA fallbacks
 * or 502/503 server unavailability, and mirrors online JSON responses into the
 * local vault cache.
 */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  const visitorHash = getOrCreateVisitorCookieHash();

  if (isOfflineEngineActive()) {
    return handleOfflineApiRequest(input, init, visitorHash);
  }

  const headers = new Headers(init.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (visitorHash) {
    headers.set('X-Folio-Visitor', visitorHash);
  }

  try {
    const res = await fetch(input, { ...init, headers, credentials: 'include' });
    const contentType = res.headers.get('content-type') || '';
    const isJsonResponse = contentType.includes('application/json');

    // A JSON 404 is a real API answer (e.g., missing post), not a static SPA fallback.
    const looksLikeSpaFallback =
      contentType.includes('text/html') || (res.status === 404 && !isJsonResponse);
    if (looksLikeSpaFallback || res.status === 502 || res.status === 503) {
      if (!isOfflineEngineActive()) {
        setForcedOfflineLocalMode(true);
      }
      return handleOfflineApiRequest(input, init, visitorHash);
    }

    if (res.ok && contentType.includes('application/json')) {
      const cloned = res.clone();
      cloned
        .json()
        .then((data) => {
          syncOnlineResponseToOfflineVault(input, data, visitorHash);
        })
        .catch(() => {});
    }
    return res;
  } catch {
    if (!isOfflineEngineActive()) {
      setForcedOfflineLocalMode(true);
    }
    return handleOfflineApiRequest(input, init, visitorHash);
  }
}
