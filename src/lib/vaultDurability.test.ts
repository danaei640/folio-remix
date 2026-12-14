import { describe, it, expect } from 'vitest';
import {
  appendRollingSnapshot,
  computeVaultChecksum,
  createDurableEnvelope,
  parseAndRecoverVaultEnvelope,
  validateMediaCacheInput,
  verifyDurableEnvelope,
  VAULT_SCHEMA_VERSION,
  type StoredVaultSnapshot,
} from './vaultDurability';

interface DemoPayload {
  posts: { id: string; title: string }[];
}

const isDemoPayload = (val: unknown): val is DemoPayload =>
  Boolean(val && typeof val === 'object' && Array.isArray((val as DemoPayload).posts));

describe('vaultDurability', () => {
  it('computes deterministic 64-bit FNV-1a checksums across calls and UTF-8 Persian text', () => {
    const a = computeVaultChecksum('{"title":"معماری سکوت"}');
    const b = computeVaultChecksum('{"title":"معماری سکوت"}');
    const c = computeVaultChecksum('{"title":"معماری نور"}');
    expect(a).toHaveLength(16);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('creates and verifies v2 durable envelopes and rejects tampered payloads', () => {
    const env = createDurableEnvelope({ posts: [{ id: 'p1', title: 'رساله اول' }] }, 2, 'manual');
    expect(env.schemaVersion).toBe(VAULT_SCHEMA_VERSION);
    expect(env.revision).toBe(3);

    const verified = verifyDurableEnvelope(env, isDemoPayload);
    expect(verified).not.toBeNull();
    expect(verified?.payload.posts[0].title).toBe('رساله اول');

    const tampered = { ...env, payload: { posts: [{ id: 'p1', title: 'تغییریافته' }] } };
    expect(verifyDurableEnvelope(tampered, isDemoPayload)).toBeNull();
  });

  it('transparently migrates legacy v1 raw snapshots into v2 envelopes', () => {
    const legacyRaw = JSON.stringify({ posts: [{ id: 'legacy-1', title: 'یادداشت قدیمی' }] });
    const res = parseAndRecoverVaultEnvelope(legacyRaw, [], isDemoPayload);
    expect(res.ok).toBe(true);
    expect(res.migratedLegacy).toBe(true);
    expect(res.recoveredFromBackup).toBe(false);
    expect(res.envelope?.schemaVersion).toBe(VAULT_SCHEMA_VERSION);
    expect(res.envelope?.payload.posts[0].id).toBe('legacy-1');
  });

  it('automatically recovers from newest intact rolling snapshot when primary JSON is corrupted or checksum mismatches', () => {
    const env1 = createDurableEnvelope({ posts: [{ id: 'p1', title: 'نسخه ۱' }] }, 0);
    const env2 = createDurableEnvelope({ posts: [{ id: 'p1', title: 'نسخه ۲' }] }, 1);
    let backups: StoredVaultSnapshot<DemoPayload>[] = [];
    backups = appendRollingSnapshot(backups, env1, 1, 5);
    backups = appendRollingSnapshot(backups, env2, 1, 5);

    // Case 1: Truncated / broken JSON primary
    const recoveredTruncated = parseAndRecoverVaultEnvelope('{"schemaVersion":2,"pay', backups, isDemoPayload);
    expect(recoveredTruncated.ok).toBe(true);
    expect(recoveredTruncated.recoveredFromBackup).toBe(true);
    expect(recoveredTruncated.recoveredFromRevision).toBe(2);
    expect(recoveredTruncated.envelope?.payload.posts[0].title).toBe('نسخه ۲');

    // Case 2: Checksum mismatch primary
    const badPrimary = JSON.stringify({ ...env2, checksum: '0000000000000000' });
    const recoveredChecksum = parseAndRecoverVaultEnvelope(badPrimary, backups, isDemoPayload);
    expect(recoveredChecksum.ok).toBe(true);
    expect(recoveredChecksum.recoveredFromBackup).toBe(true);
    expect(recoveredChecksum.recoveredFromRevision).toBe(2);
  });

  it('deduplicates unchanged snapshots and prunes ring buffer to maxCount', () => {
    let backups: StoredVaultSnapshot<DemoPayload>[] = [];
    const env1 = createDurableEnvelope({ posts: [{ id: 'p1', title: 'A' }] }, 0);
    const env1Dup = createDurableEnvelope({ posts: [{ id: 'p1', title: 'A' }] }, 1);
    backups = appendRollingSnapshot(backups, env1, 1, 3);
    backups = appendRollingSnapshot(backups, env1Dup, 1, 3);
    expect(backups).toHaveLength(1);

    for (let i = 2; i <= 5; i++) {
      const e = createDurableEnvelope({ posts: [{ id: `p${i}`, title: `T${i}` }] }, i);
      backups = appendRollingSnapshot(backups, e, 1, 3);
    }
    expect(backups).toHaveLength(3);
    expect(backups[0].revision).toBe(6);
  });

  it('validates media cache SHA-256, MIME allowlist, and size limits', () => {
    const validSha = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
    expect(validateMediaCacheInput(validSha, 'image/webp', 1024).ok).toBe(true);
    expect(validateMediaCacheInput('../etc/passwd', 'image/png', 1024).ok).toBe(false);
    expect(validateMediaCacheInput(validSha, 'text/html', 1024).ok).toBe(false);
    expect(validateMediaCacheInput(validSha, 'image/png', 30 * 1024 * 1024).ok).toBe(false);
  });
});
