/**
 * Local-First Vault Durability, Integrity Checksums, Rolling Snapshots &
 * Offline Binary Media Cache (IndexedDB in Web, Native SQLite/FS in Tauri).
 */

export const VAULT_SCHEMA_VERSION = 2;
export const MAX_WEB_ROLLING_SNAPSHOTS = 5;
export const MAX_CACHED_MEDIA_BYTES = 25 * 1024 * 1024; // 25 MiB per file

export const ALLOWED_CACHE_MIME_PREFIXES = [
  'image/',
  'audio/',
  'video/',
  'application/pdf',
] as const;

export interface DurableVaultEnvelope<T> {
  schemaVersion: number;
  revision: number;
  checksum: string;
  savedAt: string;
  reason?: string;
  payload: T;
}

export interface VaultSnapshotMeta {
  id: string;
  revision: number;
  checksum: string;
  savedAt: string;
  reason: string;
  sizeBytes: number;
  postsCount: number;
}

export interface StoredVaultSnapshot<T> extends VaultSnapshotMeta {
  envelope: DurableVaultEnvelope<T>;
}

export interface VaultRecoveryResult<T> {
  ok: boolean;
  envelope: DurableVaultEnvelope<T> | null;
  recoveredFromBackup: boolean;
  recoveredFromRevision: number | null;
  recoveryReason: string | null;
  migratedLegacy: boolean;
}

export interface CachedMediaRecord {
  sha256: string;
  mimeType: string;
  originalName: string;
  sizeBytes: number;
  cachedAt: string;
  blob?: Blob;
  base64Data?: string;
}

export interface OfflineMediaCacheStats {
  count: number;
  totalBytes: number;
  engine: 'tauri-fs' | 'indexeddb' | 'memory';
}

export interface VaultHealthReport {
  storageEngine: 'tauri-sqlite-wal' | 'web-versioned-storage';
  schemaVersion: number;
  revision: number;
  checksum: string;
  integrityOk: boolean;
  recoveredFromBackup: boolean;
  recoveryReason: string | null;
  snapshots: VaultSnapshotMeta[];
  mediaCache: OfflineMediaCacheStats;
}

/**
 * Deterministic 64-bit FNV-1a checksum returned as 16-char lowercase hex.
 * Runs identically in Node, Browser, and matches our Rust implementation in src-tauri.
 */
export function computeVaultChecksum(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= BigInt(bytes[i]);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

export function createDurableEnvelope<T>(
  payload: T,
  previousRevision = 0,
  reason = 'auto-save'
): DurableVaultEnvelope<T> {
  const canonicalPayload = JSON.stringify(payload);
  return {
    schemaVersion: VAULT_SCHEMA_VERSION,
    revision: Math.max(1, previousRevision + 1),
    checksum: computeVaultChecksum(canonicalPayload),
    savedAt: new Date().toISOString(),
    reason,
    payload,
  };
}

export function verifyDurableEnvelope<T>(
  candidate: unknown,
  isValidPayload: (p: unknown) => p is T
): DurableVaultEnvelope<T> | null {
  if (!candidate || typeof candidate !== 'object') return null;
  const obj = candidate as Record<string, unknown>;
  if (
    typeof obj.schemaVersion !== 'number' ||
    typeof obj.revision !== 'number' ||
    typeof obj.checksum !== 'string' ||
    typeof obj.savedAt !== 'string' ||
    !('payload' in obj)
  ) {
    return null;
  }
  if (!isValidPayload(obj.payload)) return null;
  const expected = computeVaultChecksum(JSON.stringify(obj.payload));
  if (expected !== obj.checksum) {
    return null;
  }
  return {
    schemaVersion: obj.schemaVersion,
    revision: obj.revision,
    checksum: obj.checksum,
    savedAt: obj.savedAt,
    reason: typeof obj.reason === 'string' ? obj.reason : undefined,
    payload: obj.payload,
  };
}

/**
 * Parses primary vault JSON (either v2 durable envelope or legacy v1 raw snapshot).
 * If primary data is corrupted or fails checksum validation, automatically recovers
 * from the newest intact snapshot in `backupSnapshots`.
 */
export function parseAndRecoverVaultEnvelope<T>(
  primaryRaw: string | null,
  backupSnapshots: StoredVaultSnapshot<T>[],
  isValidPayload: (p: unknown) => p is T
): VaultRecoveryResult<T> {
  let primaryError: string | null = null;

  if (primaryRaw) {
    try {
      const parsed: unknown = JSON.parse(primaryRaw);
      // 1) Check if it's a v2 durable envelope
      if (parsed && typeof parsed === 'object' && 'schemaVersion' in parsed && 'checksum' in parsed) {
        const verified = verifyDurableEnvelope(parsed, isValidPayload);
        if (verified) {
          return {
            ok: true,
            envelope: verified,
            recoveredFromBackup: false,
            recoveredFromRevision: null,
            recoveryReason: null,
            migratedLegacy: false,
          };
        }
        primaryError = 'عدم تطابق امضای یکپارچگی مخزن محلی (احتمال نوشتن ناتمام)';
      } else if (isValidPayload(parsed)) {
        // 2) Legacy v1 raw snapshot -> transparently upgrade to v2 envelope
        const upgraded = createDurableEnvelope(parsed, 0, 'legacy-migration');
        return {
          ok: true,
          envelope: upgraded,
          recoveredFromBackup: false,
          recoveredFromRevision: null,
          recoveryReason: null,
          migratedLegacy: true,
        };
      } else {
        primaryError = 'ساختار داده‌های مخزن اصلی نامعتبر است';
      }
    } catch {
      primaryError = 'فایل مخزن محلی دچار شکستگی JSON شده است';
    }
  }

  // Attempt automatic rollback from newest intact rolling snapshot
  const sortedBackups = [...backupSnapshots].sort((a, b) => b.revision - a.revision);
  for (const snap of sortedBackups) {
    const verified = verifyDurableEnvelope(snap.envelope, isValidPayload);
    if (verified) {
      return {
        ok: true,
        envelope: verified,
        recoveredFromBackup: Boolean(primaryRaw),
        recoveredFromRevision: verified.revision,
        recoveryReason: primaryError || 'بازیابی خودکار از آخرین نسخه پشتیبان سالم',
        migratedLegacy: false,
      };
    }
  }

  return {
    ok: false,
    envelope: null,
    recoveredFromBackup: false,
    recoveredFromRevision: null,
    recoveryReason: primaryError,
    migratedLegacy: false,
  };
}

export function appendRollingSnapshot<T>(
  existing: StoredVaultSnapshot<T>[],
  envelope: DurableVaultEnvelope<T>,
  postsCount: number,
  maxCount = MAX_WEB_ROLLING_SNAPSHOTS
): StoredVaultSnapshot<T>[] {
  // Skip duplicate snapshot if checksum matches the latest snapshot
  const sorted = [...existing].sort((a, b) => b.revision - a.revision);
  if (sorted.length > 0 && sorted[0].checksum === envelope.checksum) {
    return sorted.slice(0, maxCount);
  }
  const serialized = JSON.stringify(envelope);
  const meta: StoredVaultSnapshot<T> = {
    id: `snap-r${envelope.revision}-${envelope.checksum.slice(0, 8)}`,
    revision: envelope.revision,
    checksum: envelope.checksum,
    savedAt: envelope.savedAt,
    reason: envelope.reason || 'auto-save',
    sizeBytes: new TextEncoder().encode(serialized).byteLength,
    postsCount,
    envelope,
  };
  return [meta, ...sorted].slice(0, Math.max(1, maxCount));
}

export function isValidMediaSha256(sha256: string): boolean {
  return /^[a-fA-F0-9]{16,64}$/.test(sha256);
}

export function isAllowedCacheMimeType(mimeType: string): boolean {
  const normalized = String(mimeType || '').trim().toLowerCase();
  if (!normalized) return false;
  return ALLOWED_CACHE_MIME_PREFIXES.some((prefix) =>
    prefix.endsWith('/') ? normalized.startsWith(prefix) : normalized === prefix
  );
}

export function validateMediaCacheInput(
  sha256: string,
  mimeType: string,
  sizeBytes: number
): { ok: true } | { ok: false; error: string } {
  if (!isValidMediaSha256(sha256)) {
    return { ok: false, error: 'شناسه SHA-256 فایل نامعتبر است.' };
  }
  if (!isAllowedCacheMimeType(mimeType)) {
    return { ok: false, error: 'نوع فایل برای کش آفلاین مجاز نیست.' };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_CACHED_MEDIA_BYTES) {
    return { ok: false, error: 'حجم فایل خارج از محدوده مجاز کش آفلاین (حداکثر ۲۵ مگابایت) است.' };
  }
  return { ok: true };
}

// ============================================================================
// BROWSER INDEXEDDB BINARY MEDIA CACHE (Fallback when outside Tauri Desktop)
// ============================================================================
const MEDIA_IDB_NAME = 'folio_offline_media_cache_v1';
const MEDIA_IDB_STORE = 'assets';

function openMediaCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(MEDIA_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MEDIA_IDB_STORE)) {
          db.createObjectStore(MEDIA_IDB_STORE, { keyPath: 'sha256' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putBrowserMediaCache(record: {
  sha256: string;
  mimeType: string;
  originalName: string;
  blob: Blob;
}): Promise<{ ok: boolean; error?: string }> {
  const validation = validateMediaCacheInput(record.sha256, record.mimeType, record.blob.size);
  if (!validation.ok) return validation;
  const db = await openMediaCacheDb();
  if (!db) return { ok: false, error: 'IndexedDB در این مرورگر در دسترس نیست.' };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_IDB_STORE, 'readwrite');
      const store = tx.objectStore(MEDIA_IDB_STORE);
      store.put({
        sha256: record.sha256.toLowerCase(),
        mimeType: record.mimeType,
        originalName: record.originalName,
        sizeBytes: record.blob.size,
        cachedAt: new Date().toISOString(),
        blob: record.blob,
      });
      tx.oncomplete = () => resolve({ ok: true });
      tx.onerror = () => resolve({ ok: false, error: 'خطا در ذخیره فایل در کش محلی.' });
    } catch {
      resolve({ ok: false, error: 'خطا در تراکنش کش محلی.' });
    }
  });
}

export async function getBrowserMediaCache(sha256: string): Promise<CachedMediaRecord | null> {
  if (!isValidMediaSha256(sha256)) return null;
  const db = await openMediaCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_IDB_STORE, 'readonly');
      const req = tx.objectStore(MEDIA_IDB_STORE).get(sha256.toLowerCase());
      req.onsuccess = () => resolve((req.result as CachedMediaRecord | undefined) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getBrowserMediaCacheStats(): Promise<OfflineMediaCacheStats> {
  const db = await openMediaCacheDb();
  if (!db) return { count: 0, totalBytes: 0, engine: 'memory' };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(MEDIA_IDB_STORE, 'readonly');
      const req = tx.objectStore(MEDIA_IDB_STORE).getAll();
      req.onsuccess = () => {
        const items = (req.result as CachedMediaRecord[] | undefined) || [];
        let totalBytes = 0;
        for (const item of items) {
          totalBytes += Number(item.sizeBytes || 0);
        }
        resolve({ count: items.length, totalBytes, engine: 'indexeddb' });
      };
      req.onerror = () => resolve({ count: 0, totalBytes: 0, engine: 'indexeddb' });
    } catch {
      resolve({ count: 0, totalBytes: 0, engine: 'memory' });
    }
  });
}

export async function clearBrowserMediaCache(): Promise<void> {
  const db = await openMediaCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(MEDIA_IDB_STORE, 'readwrite');
      tx.objectStore(MEDIA_IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
