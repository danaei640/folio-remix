import crypto from 'crypto';
import express, { type Request, type Response, type Router } from 'express';
import type { PostRecord, PostFieldValueMap, VisitorProfile } from '../src/types/folio';
import {
  buildBidirectionalSyncPlan,
  computePostContentFingerprint,
  toRemoteSyncMeta,
  type LocalSyncManifestItem,
  type SyncResolutionAction,
} from '../src/lib/syncEngine';
import { db, getTeamSettings } from './db';
import { hashPassword, logAudit, requireAuth, signToken, verifyPassword } from './auth';
import type { AuthenticatedRequest, SessionPayload, UserRow } from './types';

export interface TeamSyncRouteDeps {
  resolveRoleFromTeamSecretKey: (secretKey: string) => 'ADMIN' | 'EDITOR' | null;
  resolveAndEnsureVisitorCookieHash: (req: Request, res: Response) => string;
  mergeCookieIntoUserProfile: (
    sourceHash: string,
    userId: string,
    req: Request,
    res: Response
  ) => string;
  buildVisitorProfileResponse: (cookieHash: string) => VisitorProfile;
  savePostFieldsAndTags: (
    postId: string,
    fields: PostFieldValueMap,
    tags: string[],
    mediaAssetLinks: { assetId: string; usageContext?: string; caption?: string }[]
  ) => void;
  getHydratedPosts: (includeAll: boolean) => PostRecord[];
}

interface IncomingSyncItem {
  localPost?: PostRecord;
  serverId?: string | null;
  targetAction?: 'DRAFT' | 'PENDING_REVIEW' | 'RELEASED';
  resolution?: SyncResolutionAction;
  expectedServerFingerprint?: string | null;
  forceOverwrite?: boolean;
}

interface SyncConflictNotice {
  localId: string | null;
  serverId: string;
  title: string;
  reason: string;
  currentServerFingerprint: string;
}

function normalizeResolution(raw: unknown): SyncResolutionAction {
  if (raw === 'push_local' || raw === 'pull_server' || raw === 'keep_both' || raw === 'skip') {
    return raw;
  }
  return 'push_local';
}

function makeSlug(title: string, suffix: string): string {
  const baseSlug =
    String(title)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'post';
  return `${baseSlug}-${suffix}`;
}

export function createTeamSyncRoutes(deps: TeamSyncRouteDeps): Router {
  const router = express.Router();

  const loadAuthorizedRemotePosts = (userId: string, role: string): PostRecord[] => {
    const allPosts = deps.getHydratedPosts(true);
    if (role === 'ADMIN') return allPosts;
    return allPosts.filter((p) => p.authorId === userId || p.status === 'RELEASED');
  };

  router.post('/api/team/verify-key', (req: Request, res: Response) => {
    const { secretKey = '' } = req.body || {};
    const assignedRole = deps.resolveRoleFromTeamSecretKey(secretKey);
    if (!assignedRole) {
      res.status(403).json({
        valid: false,
        error:
          'کلید امنیتی سرور تیمی معتبر نیست. برای پیوستن به تیم، «کلید دعوت نویسندگان» یا «کلید مادر ادمین» را وارد فرمایید.',
      });
      return;
    }
    res.json({
      valid: true,
      assignedRole,
      roleLabel:
        assignedRole === 'ADMIN'
          ? 'مدیر ارشد سرور (Admin — دسترسی کامل و تأیید رساله‌ها)'
          : 'دبیر تحریریه و نویسنده تیم (Writer — نگارش و ارسال به صف تأیید)',
      requireReviewForWriters: getTeamSettings().requireReviewForWriters,
    });
  });

  router.post('/api/team/connect-account', (req: Request, res: Response) => {
    const {
      mode = 'register',
      secretKey = '',
      username = '',
      displayName = '',
      password = '',
    } = req.body || {};

    const assignedRole = deps.resolveRoleFromTeamSecretKey(secretKey);
    if (!assignedRole) {
      res.status(403).json({
        error:
          'کلید امنیتی سرور نامعتبر است. بدون کلید دعوت تیم امکان اتصال یا ثبت‌نام در این سرور وجود ندارد.',
      });
      return;
    }

    const cleanUsername = String(username || '').trim();
    if (cleanUsername.length < 2 || !/^[a-zA-Z0-9_.-]+$/.test(cleanUsername)) {
      res.status(400).json({
        error: 'نام کاربری باید حداقل ۲ نویسه و شامل حروف انگلیسی، اعداد یا خط تیره باشد.',
      });
      return;
    }
    if (String(password || '').length < 4) {
      res.status(400).json({ error: 'گذرواژه باید حداقل ۴ نویسه باشد.' });
      return;
    }

    const sourceHash = deps.resolveAndEnsureVisitorCookieHash(req, res);
    const now = new Date().toISOString();

    if (mode === 'login') {
      const existing = db
        .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)')
        .get(cleanUsername) as UserRow | undefined;
      if (!existing || !existing.is_active || !verifyPassword(password, existing.password_hash)) {
        res.status(401).json({ error: 'نام کاربری یا گذرواژه حساب سرور نادرست است.' });
        return;
      }

      const finalRole: 'ADMIN' | 'EDITOR' =
        assignedRole === 'ADMIN' || existing.role === 'ADMIN' ? 'ADMIN' : 'EDITOR';

      if (existing.role !== finalRole) {
        db.prepare('UPDATE users SET role = ? WHERE id = ?').run(finalRole, existing.id);
      }

      const canonicalHash = deps.mergeCookieIntoUserProfile(sourceHash, existing.id, req, res);
      const payload: SessionPayload = {
        userId: existing.id,
        username: existing.username,
        displayName: existing.display_name,
        role: finalRole,
        exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
      };
      const token = signToken(payload);
      const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
      res.cookie('folio_session', token, {
        httpOnly: true,
        sameSite: isSecure ? 'none' : 'lax',
        secure: isSecure,
        path: '/',
        maxAge: 1000 * 60 * 60 * 24 * 7,
      });

      logAudit(
        existing.id,
        existing.username,
        'TEAM_INSTANCE_CONNECTED',
        `اتصال نسخه محلی به سرور تیمی با نقش ${finalRole} و ادغام کوکی (${canonicalHash})`
      );

      res.json({
        token,
        assignedRole: finalRole,
        mergedCookieHash: canonicalHash,
        user: {
          id: existing.id,
          username: existing.username,
          displayName: existing.display_name,
          role: finalRole,
          isActive: true,
          createdAt: existing.created_at,
          linkedCookieHash: canonicalHash,
        },
        profile: deps.buildVisitorProfileResponse(canonicalHash),
      });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)')
      .get(cleanUsername);
    if (existing) {
      res.status(409).json({
        error: `نام کاربری «${cleanUsername}» قبلاً در سرور ثبت شده است. لطفاً گزینه «ورود به حساب موجود» را انتخاب کنید.`,
      });
      return;
    }

    const cleanDisplayName = String(displayName || '').trim() || cleanUsername;
    const id = `usr-${crypto.randomUUID().slice(0, 8)}`;

    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, role, is_active, created_at, linked_cookie_hash)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(id, cleanUsername, cleanDisplayName, hashPassword(password), assignedRole, now, sourceHash);

    const canonicalHash = deps.mergeCookieIntoUserProfile(sourceHash, id, req, res);
    const payload: SessionPayload = {
      userId: id,
      username: cleanUsername,
      displayName: cleanDisplayName,
      role: assignedRole,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    };
    const token = signToken(payload);
    const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.cookie('folio_session', token, {
      httpOnly: true,
      sameSite: isSecure ? 'none' : 'lax',
      secure: isSecure,
      path: '/',
      maxAge: 1000 * 60 * 60 * 24 * 7,
    });

    logAudit(
      id,
      cleanUsername,
      'TEAM_MEMBER_REGISTERED',
      `ثبت‌نام از نسخه محلی در سرور تیمی با کلید امنیتی و دریافت نقش ${assignedRole}`
    );

    res.status(201).json({
      token,
      assignedRole,
      mergedCookieHash: canonicalHash,
      user: {
        id,
        username: cleanUsername,
        displayName: cleanDisplayName,
        role: assignedRole,
        isActive: true,
        createdAt: now,
        linkedCookieHash: canonicalHash,
      },
      profile: deps.buildVisitorProfileResponse(canonicalHash),
    });
  });

  // Bidirectional 3-way conflict & delta inspection endpoint
  router.post('/api/team/sync-plan', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const rawManifest = Array.isArray(req.body?.localManifest) ? req.body.localManifest : [];
    const includeRemoteOnly = req.body?.includeRemoteOnly !== false;

    const localManifest: LocalSyncManifestItem[] = rawManifest
      .filter((item: unknown): item is LocalSyncManifestItem => {
        if (!item || typeof item !== 'object') return false;
        const m = item as Record<string, unknown>;
        return typeof m.localId === 'string' && typeof m.fingerprint === 'string';
      })
      .map((m: LocalSyncManifestItem) => ({
        localId: String(m.localId),
        mappedServerId: m.mappedServerId ? String(m.mappedServerId) : null,
        slug: m.slug ? String(m.slug) : undefined,
        title: String(m.title || 'بدون عنوان'),
        status: m.status || 'DRAFT',
        updatedAt: String(m.updatedAt || ''),
        fingerprint: String(m.fingerprint),
        baseFingerprint: m.baseFingerprint ? String(m.baseFingerprint) : null,
        blockCount: Number(m.blockCount || 0),
        tags: Array.isArray(m.tags) ? m.tags.map((t) => String(t)) : [],
        obsidianFolder: m.obsidianFolder ? String(m.obsidianFolder) : null,
      }));

    const remotePosts = loadAuthorizedRemotePosts(user.userId, user.role);
    const remoteMeta = remotePosts.map((p) => toRemoteSyncMeta(p));

    const plan = buildBidirectionalSyncPlan({
      localManifest,
      remotePosts: remoteMeta,
      currentUserId: user.userId,
      currentUserRole: user.role,
      includeRemoteOnly,
    });

    res.json({
      ok: true,
      serverTimestamp: new Date().toISOString(),
      plan,
    });
  });

  // Transactional bidirectional delta re-sync & conflict resolution endpoint
  router.post('/api/team/sync-posts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const items: IncomingSyncItem[] = Array.isArray(req.body?.items) ? req.body.items : [];
    const teamConfig = getTeamSettings();
    const now = new Date().toISOString();

    const remotePosts = loadAuthorizedRemotePosts(user.userId, user.role);
    const remoteById = new Map<string, PostRecord>();
    for (const rp of remotePosts) {
      remoteById.set(rp.id, rp);
    }

    const syncedMap: Record<string, string> = {};
    const syncedFingerprints: Record<string, string> = {};
    const pulledPosts: PostRecord[] = [];
    const conflicts: SyncConflictNotice[] = [];
    let pushedCount = 0;
    let pulledCount = 0;
    let conflictCopyCount = 0;

    const resolveTargetStatus = (
      requestedAction: IncomingSyncItem['targetAction']
    ): 'DRAFT' | 'PENDING_REVIEW' | 'RELEASED' => {
      if (requestedAction === 'RELEASED') {
        return user.role === 'ADMIN' || !teamConfig.requireReviewForWriters
          ? 'RELEASED'
          : 'PENDING_REVIEW';
      }
      if (requestedAction === 'PENDING_REVIEW') {
        return 'PENDING_REVIEW';
      }
      return 'DRAFT';
    };

    const insertNewServerPost = (
      localPost: PostRecord,
      targetStatus: 'DRAFT' | 'PENDING_REVIEW' | 'RELEASED',
      titleOverride?: string
    ): string => {
      const newServerId = `post-sync-${crypto.randomUUID().slice(0, 8)}`;
      const finalTitle = titleOverride || localPost.title;
      const slug = makeSlug(finalTitle, newServerId.slice(-4));
      const publishedAt = targetStatus === 'RELEASED' ? now : null;
      const submittedAt = targetStatus === 'PENDING_REVIEW' ? now : null;

      db.prepare(
        `INSERT INTO posts (
          id, slug, title, cover_image, status, direction, justify_paragraphs,
          content_blocks, raw_markdown, obsidian_folder, author_id,
          submitted_at, created_at, updated_at, published_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        newServerId,
        slug,
        finalTitle,
        localPost.coverImage || null,
        targetStatus,
        localPost.direction || 'RTL',
        localPost.justifyParagraphs ? 1 : 0,
        JSON.stringify(localPost.contentBlocks || []),
        localPost.rawMarkdown || '',
        localPost.obsidianFolder || null,
        user.userId,
        submittedAt,
        localPost.createdAt || now,
        now,
        publishedAt
      );
      deps.savePostFieldsAndTags(newServerId, localPost.fields || {}, localPost.tags || [], []);
      return newServerId;
    };

    const runSyncTx = db.transaction(() => {
      for (const item of items) {
        const resolution = normalizeResolution(item?.resolution);
        if (resolution === 'skip') continue;

        const localPost = item?.localPost;
        const localId = localPost?.id ? String(localPost.id) : null;
        const candidateServerId = item?.serverId ? String(item.serverId) : localId;
        const existingRemote = candidateServerId ? remoteById.get(candidateServerId) : undefined;

        if (resolution === 'pull_server') {
          if (existingRemote) {
            pulledPosts.push(existingRemote);
            const fp = computePostContentFingerprint(existingRemote);
            if (localId) {
              syncedMap[localId] = existingRemote.id;
              syncedFingerprints[localId] = fp;
            }
            syncedMap[existingRemote.id] = existingRemote.id;
            syncedFingerprints[existingRemote.id] = fp;
            pulledCount++;
          }
          continue;
        }

        if (!localPost || !localPost.title) continue;
        const targetStatus = resolveTargetStatus(item?.targetAction || 'DRAFT');
        const effectiveLocalId = localId || `local-${crypto.randomUUID().slice(0, 6)}`;

        if (resolution === 'keep_both') {
          const copyTitle = existingRemote
            ? `${localPost.title} (نسخه محلی)`
            : localPost.title;
          const newServerId = insertNewServerPost(localPost, targetStatus, copyTitle);
          const localFp = computePostContentFingerprint({ ...localPost, title: copyTitle });
          syncedMap[effectiveLocalId] = newServerId;
          syncedFingerprints[effectiveLocalId] = localFp;
          conflictCopyCount++;
          pushedCount++;
          if (existingRemote) {
            pulledPosts.push(existingRemote);
            const remoteFp = computePostContentFingerprint(existingRemote);
            syncedMap[existingRemote.id] = existingRemote.id;
            syncedFingerprints[existingRemote.id] = remoteFp;
            pulledCount++;
          }
          continue;
        }

        // resolution === 'push_local'
        if (existingRemote) {
          const canOverwrite =
            user.role === 'ADMIN' || existingRemote.authorId === user.userId;
          if (!canOverwrite) {
            conflicts.push({
              localId: effectiveLocalId,
              serverId: existingRemote.id,
              title: localPost.title,
              reason:
                'این رساله متعلق به نویسنده دیگری است. برای حفظ تغییرات، گزینه «نگهداری هر دو نسخه» را انتخاب کنید.',
              currentServerFingerprint: computePostContentFingerprint(existingRemote),
            });
            continue;
          }

          const currentRemoteFp = computePostContentFingerprint(existingRemote);
          if (
            item?.expectedServerFingerprint &&
            !item?.forceOverwrite &&
            item.expectedServerFingerprint !== currentRemoteFp
          ) {
            conflicts.push({
              localId: effectiveLocalId,
              serverId: existingRemote.id,
              title: localPost.title,
              reason:
                'نسخه سرور هم‌زمان توسط کاربر دیگری تغییر یافته است. لطفاً تغییرات را مجدداً بررسی کنید.',
              currentServerFingerprint: currentRemoteFp,
            });
            continue;
          }

          const publishedAt =
            targetStatus === 'RELEASED' ? existingRemote.publishedAt || now : null;
          const submittedAt = targetStatus === 'PENDING_REVIEW' ? now : null;

          db.prepare(
            `UPDATE posts SET
              title = ?, cover_image = ?, status = ?, direction = ?, justify_paragraphs = ?,
              content_blocks = ?, raw_markdown = ?, obsidian_folder = ?,
              submitted_at = COALESCE(?, submitted_at),
              updated_at = ?, published_at = COALESCE(?, published_at)
             WHERE id = ?`
          ).run(
            localPost.title,
            localPost.coverImage || null,
            targetStatus,
            localPost.direction || 'RTL',
            localPost.justifyParagraphs ? 1 : 0,
            JSON.stringify(localPost.contentBlocks || []),
            localPost.rawMarkdown || '',
            localPost.obsidianFolder || null,
            submittedAt,
            now,
            publishedAt,
            existingRemote.id
          );
          deps.savePostFieldsAndTags(
            existingRemote.id,
            localPost.fields || {},
            localPost.tags || [],
            []
          );
          const pushedFp = computePostContentFingerprint(localPost);
          syncedMap[effectiveLocalId] = existingRemote.id;
          syncedFingerprints[effectiveLocalId] = pushedFp;
          pushedCount++;
        } else {
          const newServerId = insertNewServerPost(localPost, targetStatus);
          const pushedFp = computePostContentFingerprint(localPost);
          syncedMap[effectiveLocalId] = newServerId;
          syncedFingerprints[effectiveLocalId] = pushedFp;
          pushedCount++;
        }
      }
    });

    runSyncTx();

    const totalSynced = pushedCount + pulledCount;
    if (totalSynced > 0) {
      logAudit(
        user.userId,
        user.username,
        'LOCAL_POSTS_SYNCED',
        `همگام‌سازی دوطرفه دلتا: ${pushedCount} ارسال، ${pulledCount} دریافت، ${conflictCopyCount} نسخه هم‌زمان تعارض`
      );
    }

    res.json({
      ok: conflicts.length === 0,
      syncedCount: totalSynced,
      pushedCount,
      pulledCount,
      conflictCopyCount,
      syncedMap,
      syncedFingerprints,
      pulledPosts,
      conflicts,
    });
  });

  return router;
}
