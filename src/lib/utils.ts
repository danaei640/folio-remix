/**
 * Backwards-compatible facade re-exporting Architecture adapters (Layer 1)
 * and pure Domain helpers (Layer 2). New code should import directly from
 * `src/architecture` or `src/logic`.
 */

import type {
  MediaAssetRecord,
  VisitorTelemetryEventInput,
} from '../types/folio';
import {
  defaultArchitecture,
} from '../architecture/repositories';

export { cn } from './cn';

// Layer 1 (Architecture): Browser adapters, storage, cookies & HTTP transport
export {
  AUTH_TOKEN_KEY,
  VISITOR_COOKIE_NAME,
  readBrowserCookie,
  writeBrowserCookie,
  getOrCreateVisitorCookieHash,
  getAuthToken,
  setAuthToken,
  clearAuthToken,
} from '../architecture/browserAdapter';
export { apiFetch } from '../architecture/httpClient';
export { fileToBase64 } from '../architecture/repositories';

export function trackVisitorEvent(params: VisitorTelemetryEventInput): void {
  defaultArchitecture.telemetry.track(params);
}

export function uploadMediaFileToMinio(
  file: File,
  options?: { usageContext?: string; postId?: string }
): Promise<{ asset: MediaAssetRecord; deduplicated: boolean }> {
  return defaultArchitecture.media.uploadFile(file, options);
}

// Layer 2 (Logic / Domain): Pure scoring & formatting functions
export {
  computeRecommendedPosts,
  buildRecommendedItem,
} from '../logic/domain/recommendations';
export {
  inferMimeTypeFromName,
  formatBytes,
  formatDateShort,
  formatDateTime,
  isVideoMedia,
  isAudioMedia,
} from '../logic/domain/formatters';
