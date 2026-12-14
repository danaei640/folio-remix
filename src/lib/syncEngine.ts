import type { PostRecord, PostStatus } from '../types/folio';
import { computeVaultChecksum } from './vaultDurability';

/**
 * Shared 3-way Bidirectional Conflict Detection & Delta Re-Sync Engine.
 * Runs identically on Express server (server/teamSyncRoutes.ts) and client (TeamServerSyncModal).
 */

export type SyncDeltaState =
  | 'NEW_LOCAL'
  | 'UNCHANGED'
  | 'LOCAL_AHEAD'
  | 'SERVER_AHEAD'
  | 'CONFLICT'
  | 'NEW_REMOTE';

export type SyncResolutionAction =
  | 'push_local'
  | 'pull_server'
  | 'keep_both'
  | 'skip';

export interface LocalSyncManifestItem {
  localId: string;
  mappedServerId?: string | null;
  slug?: string;
  title: string;
  status: PostStatus;
  updatedAt: string;
  fingerprint: string;
  baseFingerprint?: string | null;
  blockCount: number;
  tags: string[];
  obsidianFolder?: string | null;
}

export interface RemoteSyncPostMeta {
  serverId: string;
  slug: string;
  title: string;
  status: PostStatus;
  updatedAt: string;
  authorId: string;
  authorName: string;
  fingerprint: string;
  blockCount: number;
  tags: string[];
  obsidianFolder?: string | null;
}

export interface SyncDiffSummary {
  titleChanged: boolean;
  localBlockCount: number;
  remoteBlockCount: number;
  tagsAddedLocally: string[];
  tagsAddedRemotely: string[];
}

export interface SyncPlanItem {
  key: string;
  localId: string | null;
  serverId: string | null;
  title: string;
  remoteTitle: string | null;
  deltaState: SyncDeltaState;
  defaultResolution: SyncResolutionAction;
  localUpdatedAt: string | null;
  remoteUpdatedAt: string | null;
  localFingerprint: string | null;
  remoteFingerprint: string | null;
  baseFingerprint: string | null;
  localStatus: PostStatus | null;
  remoteStatus: PostStatus | null;
  localBlockCount: number;
  remoteBlockCount: number;
  obsidianFolder: string | null;
  canPushToServer: boolean;
  diffSummary: SyncDiffSummary | null;
}

export interface SyncPlanSummary {
  counts: Record<SyncDeltaState, number>;
  items: SyncPlanItem[];
}

function canonicalizeForFingerprint(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeForFingerprint(item));
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const v = record[key];
      if (v !== undefined) {
        sorted[key] = canonicalizeForFingerprint(v);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Deterministic content fingerprint over editorial fields so timestamp churn
 * or unrelated metadata does not trigger false conflicts.
 */
export function computePostContentFingerprint(
  post: Pick<
    PostRecord,
    | 'title'
    | 'coverImage'
    | 'direction'
    | 'justifyParagraphs'
    | 'contentBlocks'
    | 'rawMarkdown'
    | 'obsidianFolder'
    | 'fields'
    | 'tags'
  >
): string {
  const normalizedTags = Array.from(
    new Set((post.tags || []).map((tag) => String(tag).trim()).filter(Boolean))
  ).sort();

  const normalizedBlocks = (post.contentBlocks || []).map((blk) => ({
    type: blk.type,
    content: blk.content || '',
    mediaUrl: blk.mediaUrl || '',
    mediaCaption: blk.mediaCaption || '',
    mediaAlt: blk.mediaAlt || '',
    mediaAlign: blk.mediaAlign || '',
    mediaWidth: blk.mediaWidth || 0,
    calloutVariant: blk.calloutVariant || '',
    calloutTitle: blk.calloutTitle || '',
    language: blk.language || '',
    direction: blk.direction || 'RTL',
    justify: Boolean(blk.justify),
    listItems: blk.listItems || [],
    tableRows: blk.tableRows || [],
    mediaItems: blk.mediaItems || [],
  }));

  const normalizedFields: Record<string, string | number> = {};
  const defaultType = normalizedTags[0] || 'Monograph';
  for (const [k, v] of Object.entries(post.fields || {})) {
    if (v === undefined || v === null || v === '') continue;
    if (k === 'type' && (v === defaultType || v === 'Monograph')) continue;
    normalizedFields[k] = typeof v === 'string' ? v.trim() : v;
  }

  const canonical = canonicalizeForFingerprint({
    title: String(post.title || '').trim(),
    coverImage: post.coverImage || null,
    direction: post.direction || 'RTL',
    justifyParagraphs: Boolean(post.justifyParagraphs),
    obsidianFolder: post.obsidianFolder || null,
    fields: normalizedFields,
    tags: normalizedTags,
    blocks: normalizedBlocks,
    rawMarkdown: normalizedBlocks.length === 0 ? String(post.rawMarkdown || '').trim() : '',
  });

  return computeVaultChecksum(JSON.stringify(canonical));
}

export function buildLocalManifestItem(
  post: PostRecord,
  syncedPostIds: Record<string, string>,
  syncedPostFingerprints: Record<string, string>
): LocalSyncManifestItem {
  return {
    localId: post.id,
    mappedServerId: syncedPostIds[post.id] || null,
    slug: post.slug,
    title: post.title,
    status: post.status,
    updatedAt: post.updatedAt || post.createdAt || '',
    fingerprint: computePostContentFingerprint(post),
    baseFingerprint: syncedPostFingerprints[post.id] || null,
    blockCount: Array.isArray(post.contentBlocks) ? post.contentBlocks.length : 0,
    tags: Array.isArray(post.tags) ? post.tags : [],
    obsidianFolder: post.obsidianFolder || null,
  };
}

export function toRemoteSyncMeta(post: PostRecord): RemoteSyncPostMeta {
  return {
    serverId: post.id,
    slug: post.slug,
    title: post.title,
    status: post.status,
    updatedAt: post.updatedAt || post.createdAt || '',
    authorId: post.authorId,
    authorName: post.authorName,
    fingerprint: computePostContentFingerprint(post),
    blockCount: Array.isArray(post.contentBlocks) ? post.contentBlocks.length : 0,
    tags: Array.isArray(post.tags) ? post.tags : [],
    obsidianFolder: post.obsidianFolder || null,
  };
}

export function classifySyncPair(params: {
  localFingerprint: string | null;
  remoteFingerprint: string | null;
  baseFingerprint: string | null;
}): SyncDeltaState {
  const { localFingerprint, remoteFingerprint, baseFingerprint } = params;
  if (localFingerprint && !remoteFingerprint) return 'NEW_LOCAL';
  if (!localFingerprint && remoteFingerprint) return 'NEW_REMOTE';
  if (!localFingerprint && !remoteFingerprint) return 'UNCHANGED';
  if (localFingerprint === remoteFingerprint) return 'UNCHANGED';

  if (baseFingerprint) {
    const localChanged = localFingerprint !== baseFingerprint;
    const remoteChanged = remoteFingerprint !== baseFingerprint;
    if (localChanged && !remoteChanged) return 'LOCAL_AHEAD';
    if (!localChanged && remoteChanged) return 'SERVER_AHEAD';
    if (localChanged && remoteChanged) return 'CONFLICT';
  }

  // Both exist with different content and no matching common ancestor -> conflict
  return 'CONFLICT';
}

export function defaultResolutionForState(
  state: SyncDeltaState,
  canPushToServer: boolean
): SyncResolutionAction {
  switch (state) {
    case 'NEW_LOCAL':
    case 'LOCAL_AHEAD':
      return canPushToServer ? 'push_local' : 'keep_both';
    case 'SERVER_AHEAD':
    case 'NEW_REMOTE':
      return 'pull_server';
    case 'CONFLICT':
      return 'keep_both';
    case 'UNCHANGED':
    default:
      return 'skip';
  }
}

export function buildSyncDiffSummary(
  local: LocalSyncManifestItem,
  remote: RemoteSyncPostMeta
): SyncDiffSummary {
  const localTags = new Set(local.tags || []);
  const remoteTags = new Set(remote.tags || []);
  const tagsAddedLocally = Array.from(localTags).filter((tg) => !remoteTags.has(tg));
  const tagsAddedRemotely = Array.from(remoteTags).filter((tg) => !localTags.has(tg));
  return {
    titleChanged: local.title.trim() !== remote.title.trim(),
    localBlockCount: local.blockCount,
    remoteBlockCount: remote.blockCount,
    tagsAddedLocally,
    tagsAddedRemotely,
  };
}

export function buildBidirectionalSyncPlan(params: {
  localManifest: LocalSyncManifestItem[];
  remotePosts: RemoteSyncPostMeta[];
  currentUserId: string;
  currentUserRole: string;
  includeRemoteOnly?: boolean;
}): SyncPlanSummary {
  const {
    localManifest,
    remotePosts,
    currentUserId,
    currentUserRole,
    includeRemoteOnly = true,
  } = params;

  const remoteById = new Map<string, RemoteSyncPostMeta>();
  const remoteBySlug = new Map<string, RemoteSyncPostMeta>();
  for (const remote of remotePosts) {
    remoteById.set(remote.serverId, remote);
    if (remote.slug) {
      remoteBySlug.set(remote.slug.toLowerCase(), remote);
    }
  }

  const matchedRemoteIds = new Set<string>();
  const items: SyncPlanItem[] = [];

  for (const local of localManifest) {
    const matchedRemote =
      (local.mappedServerId ? remoteById.get(local.mappedServerId) : undefined) ||
      remoteById.get(local.localId) ||
      (local.slug ? remoteBySlug.get(local.slug.toLowerCase()) : undefined) ||
      null;

    if (matchedRemote) {
      matchedRemoteIds.add(matchedRemote.serverId);
    }

    const deltaState = classifySyncPair({
      localFingerprint: local.fingerprint,
      remoteFingerprint: matchedRemote?.fingerprint || null,
      baseFingerprint: local.baseFingerprint || null,
    });

    const canPushToServer =
      !matchedRemote ||
      currentUserRole === 'ADMIN' ||
      matchedRemote.authorId === currentUserId;

    items.push({
      key: `local:${local.localId}`,
      localId: local.localId,
      serverId: matchedRemote?.serverId || local.mappedServerId || null,
      title: local.title,
      remoteTitle: matchedRemote?.title || null,
      deltaState,
      defaultResolution: defaultResolutionForState(deltaState, canPushToServer),
      localUpdatedAt: local.updatedAt || null,
      remoteUpdatedAt: matchedRemote?.updatedAt || null,
      localFingerprint: local.fingerprint,
      remoteFingerprint: matchedRemote?.fingerprint || null,
      baseFingerprint: local.baseFingerprint || null,
      localStatus: local.status,
      remoteStatus: matchedRemote?.status || null,
      localBlockCount: local.blockCount,
      remoteBlockCount: matchedRemote?.blockCount || 0,
      obsidianFolder: local.obsidianFolder || matchedRemote?.obsidianFolder || null,
      canPushToServer,
      diffSummary: matchedRemote ? buildSyncDiffSummary(local, matchedRemote) : null,
    });
  }

  if (includeRemoteOnly) {
    for (const remote of remotePosts) {
      if (matchedRemoteIds.has(remote.serverId)) continue;
      items.push({
        key: `remote:${remote.serverId}`,
        localId: null,
        serverId: remote.serverId,
        title: remote.title,
        remoteTitle: remote.title,
        deltaState: 'NEW_REMOTE',
        defaultResolution: 'pull_server',
        localUpdatedAt: null,
        remoteUpdatedAt: remote.updatedAt || null,
        localFingerprint: null,
        remoteFingerprint: remote.fingerprint,
        baseFingerprint: null,
        localStatus: null,
        remoteStatus: remote.status,
        localBlockCount: 0,
        remoteBlockCount: remote.blockCount,
        obsidianFolder: remote.obsidianFolder || null,
        canPushToServer: false,
        diffSummary: null,
      });
    }
  }

  // Sort: conflicts first, then local ahead, new local, server ahead, new remote, unchanged last
  const order: Record<SyncDeltaState, number> = {
    CONFLICT: 0,
    LOCAL_AHEAD: 1,
    NEW_LOCAL: 2,
    SERVER_AHEAD: 3,
    NEW_REMOTE: 4,
    UNCHANGED: 5,
  };
  items.sort((a, b) => order[a.deltaState] - order[b.deltaState]);

  const counts: Record<SyncDeltaState, number> = {
    CONFLICT: 0,
    LOCAL_AHEAD: 0,
    NEW_LOCAL: 0,
    SERVER_AHEAD: 0,
    NEW_REMOTE: 0,
    UNCHANGED: 0,
  };
  for (const item of items) {
    counts[item.deltaState]++;
  }

  return { counts, items };
}
