import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  parseLogicalSearchQuery,
  buildFts5MatchExpression,
  normalizeSearchString,
  buildContentSnippets,
  evaluateParsedQueryOnCorpus,
  type SearchResults,
} from './src/lib/searchQuery';
import type {
  PlateBlock,
  PostRecord,
  VisitorPreferences,
  VisitorProfile,
} from './src/types/folio';
import { db, MINIO_BUCKET_DIR, getTeamSettings } from './server/db';
import {
  hashPassword,
  verifyPassword,
  signToken,
  logAudit,
  attachSessionUser,
  requireAuth,
  requireAdmin,
} from './server/auth';
import {
  ensureSystemDefaults,
  seedMockData,
  runInitialSeedIfNeeded,
} from './server/seedData';
import { createTagRoutes } from './server/tagRoutes';
import { createTauriRoutes } from './server/tauriRoutes';
import { createTeamSyncRoutes } from './server/teamSyncRoutes';
import type {
  AuthenticatedRequest,
  SessionPayload,
  CountRow,
  IdRow,
  UserRow,
  FieldDefinitionRow,
  TagRow,
  PostRow,
  PostFieldValueJoinedRow,
  PostTagJoinedRow,
  DocumentLockRow,
  MediaAssetRow,
  PostMediaLinkJoinedRow,
  AuditLogRow,
  VisitorProfileRow,
  VisitorReadingHistoryRow,
  VisitorEventRow,
  ReaderNoteRow,
} from './server/types';

export { ensureSystemDefaults, seedMockData };

function readCliArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefixed = process.argv.find((arg) => arg.startsWith(`${flag}=`));
  return prefixed ? prefixed.slice(flag.length + 1) : undefined;
}

const parsedPort = parseInt(readCliArg('--port') || process.env.PORT || '3000', 10);
const PORT = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;
const HOST = readCliArg('--host') || process.env.HOST || '0.0.0.0';

// ============================================================================
// 4. HELPER QUERIES TO HYDRATE POSTS & MEDIA ASSETS
// ============================================================================
function cleanupExpiredLocks() {
  db.prepare(`DELETE FROM document_locks WHERE expires_at < ?`).run(new Date().toISOString());
}

type PostSortMode = 'NEWEST' | 'OLDEST' | 'TITLE' | 'READING_TIME';

function POST_FIELD_VALUE_EXPR(alias: string): string {
  return `COALESCE(${alias}.keyword_value, ${alias}.string_value, CAST(${alias}.number_value AS TEXT), ${alias}.date_value)`;
}

function parsePostSortMode(value: unknown): PostSortMode {
  const raw = String(value || '').trim().toUpperCase();
  if (raw === 'OLDEST' || raw === 'TITLE' || raw === 'READING_TIME') return raw;
  return 'NEWEST';
}

function buildPostSortSql(sort: PostSortMode): string {
  const issueDate = `COALESCE(
    (SELECT pfv.date_value FROM post_field_values pfv
     JOIN field_definitions fd ON pfv.field_definition_id = fd.id
     WHERE pfv.post_id = p.id AND fd.name = 'issueDate'),
    p.published_at, p.updated_at, p.created_at
  )`;
  switch (sort) {
    case 'OLDEST':
      return `${issueDate} ASC, p.id ASC`;
    case 'TITLE':
      return `p.title COLLATE NOCASE ASC, p.id ASC`;
    case 'READING_TIME':
      return `COALESCE(
        (SELECT pfv.number_value FROM post_field_values pfv
         JOIN field_definitions fd ON pfv.field_definition_id = fd.id
         WHERE pfv.post_id = p.id AND fd.name = 'readingTime'),
        0
      ) DESC, p.id DESC`;
    case 'NEWEST':
    default:
      return `${issueDate} DESC, p.id DESC`;
  }
}

// Summary projections never select raw_markdown. content_blocks is needed
// briefly on the server for card/graph metadata, but is stripped before send.
const POST_SUMMARY_COLUMNS = `p.id, p.slug, p.title, p.cover_image, p.status, p.direction,
  p.justify_paragraphs, p.content_blocks, p.obsidian_folder, p.author_id,
  p.review_note, p.reviewed_by, p.reviewed_at, p.submitted_at,
  p.created_at, p.updated_at, p.published_at`;

/**
 * Hydrates only the rows it is given. Child rows (fields, tags, locks) are
 * scoped to those post IDs instead of scanning the whole archive.
 */
function hydratePostRows(
  rows: PostRow[],
  options: { includeContent?: boolean; includeMeta?: boolean } = {}
): PostRecord[] {
  cleanupExpiredLocks();
  if (rows.length === 0) return [];
  const includeContent = options.includeContent !== false;
  const includeMeta = options.includeMeta !== false;
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(', ');

  const fieldRows = db
    .prepare(
      `SELECT pfv.*, fd.name as field_name, fd.type as field_type
       FROM post_field_values pfv
       JOIN field_definitions fd ON pfv.field_definition_id = fd.id
       WHERE pfv.post_id IN (${placeholders})`
    )
    .all(...ids) as PostFieldValueJoinedRow[];

  const tagRows = db
    .prepare(
      `SELECT pt.post_id, t.name
       FROM post_tags pt
       JOIN tags t ON pt.tag_id = t.id
       WHERE pt.post_id IN (${placeholders})`
    )
    .all(...ids) as PostTagJoinedRow[];

  const lockRows = db
    .prepare(`SELECT * FROM document_locks WHERE post_id IN (${placeholders})`)
    .all(...ids) as DocumentLockRow[];

  const fieldsByPost = new Map<string, PostFieldValueJoinedRow[]>();
  for (const fr of fieldRows) {
    const list = fieldsByPost.get(fr.post_id);
    if (list) list.push(fr);
    else fieldsByPost.set(fr.post_id, [fr]);
  }

  const tagsByPost = new Map<string, string[]>();
  for (const tr of tagRows) {
    const list = tagsByPost.get(tr.post_id);
    if (list) list.push(tr.name);
    else tagsByPost.set(tr.post_id, [tr.name]);
  }

  const locksByPost = new Map<string, DocumentLockRow>(lockRows.map((l) => [l.post_id, l]));

  return rows.map((r) => {
    const fields: Record<string, string | number | null> = {};
    for (const fr of fieldsByPost.get(r.id) || []) {
      if (fr.field_type === 'NUMBER') fields[fr.field_name] = fr.number_value;
      else if (fr.field_type === 'DATE') fields[fr.field_name] = fr.date_value;
      else if (fr.field_type === 'KEYWORD') fields[fr.field_name] = fr.keyword_value;
      else fields[fr.field_name] = fr.string_value;
    }

    const tags = tagsByPost.get(r.id) || [];

    // Ensure canonical post metadata fields are always normalized
    if (!fields.abstract && fields.description) {
      fields.abstract = fields.description;
    }
    if (!fields.description && fields.abstract) {
      fields.description = fields.abstract;
    }
    if (fields.subtitle === undefined) fields.subtitle = '';
    if (fields.subSubtitle === undefined) fields.subSubtitle = '';
    if (fields.abstract === undefined) fields.abstract = '';
    if (fields.description === undefined) fields.description = '';
    if (fields.resources === undefined) fields.resources = '';
    if (!fields.type) {
      fields.type = tags[0] || 'Monograph';
    }

    const lockRow = locksByPost.get(r.id);

    let parsedBlocks: PlateBlock[] = [];
    if (includeContent || includeMeta) {
      try {
        const parsed = JSON.parse(r.content_blocks || '[]');
        parsedBlocks = Array.isArray(parsed) ? (parsed as PlateBlock[]) : [];
      } catch {
        parsedBlocks = [];
      }
    }

    const mediaPlateCount = includeMeta
      ? parsedBlocks.reduce((count, block) => {
          if (block?.type !== 'media-group' || !Array.isArray(block.mediaItems)) return count;
          return count + block.mediaItems.length;
        }, 0)
      : 0;

    const inlineTagCounts: Record<string, number> = {};
    const outgoingWikiLinksSet = new Set<string>();
    const outgoingWikiSnippets: Record<string, string> = {};
    if (includeMeta) {
      const scanTexts: string[] = [];
      for (const block of parsedBlocks) {
        const content = typeof block?.content === 'string' ? block.content : '';
        if (content) {
          scanTexts.push(content);
          for (const match of content.matchAll(/(?:^|\s)#([a-zA-Z0-9_\u0600-\u06FF-]+)/g)) {
            const tagName = match[1];
            if (tagName) inlineTagCounts[tagName] = (inlineTagCounts[tagName] || 0) + 1;
          }
        }
        if (typeof block?.calloutTitle === 'string' && block.calloutTitle) {
          scanTexts.push(block.calloutTitle);
        }
        if (Array.isArray(block?.listItems)) {
          for (const li of block.listItems) {
            if (typeof li?.text === 'string' && li.text) scanTexts.push(li.text);
          }
        }
        if (Array.isArray(block?.tableRows)) {
          for (const row of block.tableRows) {
            if (Array.isArray(row)) {
              for (const cell of row) {
                if (typeof cell === 'string' && cell) scanTexts.push(cell);
              }
            }
          }
        }
      }
      if (typeof fields.resources === 'string' && fields.resources) {
        scanTexts.push(fields.resources);
      }
      for (const segment of scanTexts) {
        const cleanSegment = segment.replace(/\s+/g, ' ').trim();
        for (const wm of cleanSegment.matchAll(/(?<!!)\[\[([^[\]]+)\]\]/g)) {
          const inner = (wm[1] || '').trim();
          if (!inner) continue;
          const targetPart = inner.split('|')[0].split('#')[0].trim();
          if (!targetPart) continue;
          outgoingWikiLinksSet.add(targetPart);
          if (!outgoingWikiSnippets[targetPart]) {
            const idx = wm.index ?? 0;
            if (cleanSegment.length <= 160) {
              outgoingWikiSnippets[targetPart] = cleanSegment;
            } else {
              const start = Math.max(0, idx - 55);
              const end = Math.min(cleanSegment.length, idx + wm[0].length + 85);
              outgoingWikiSnippets[targetPart] = `${start > 0 ? '…' : ''}${cleanSegment
                .slice(start, end)
                .trim()}${end < cleanSegment.length ? '…' : ''}`;
            }
          }
        }
      }
    }

    return {
      id: r.id,
      slug: r.slug,
      title: r.title,
      coverImage: r.cover_image,
      status: r.status,
      direction: r.direction,
      justifyParagraphs: Boolean(r.justify_paragraphs),
      contentBlocks: includeContent ? parsedBlocks : [],
      rawMarkdown: includeContent ? (r.raw_markdown || '') : '',
      mediaPlateCount,
      blockCount: includeMeta ? parsedBlocks.length : 0,
      inlineTags: includeMeta ? Object.keys(inlineTagCounts) : [],
      inlineTagCounts,
      outgoingWikiLinks: includeMeta ? Array.from(outgoingWikiLinksSet) : [],
      outgoingWikiSnippets: includeMeta ? outgoingWikiSnippets : {},
      obsidianFolder: r.obsidian_folder,
      authorId: r.author_id,
      authorName: r.author_name,
      authorUsername: r.author_username,
      fields,
      tags,
      lock: lockRow
        ? {
            postId: lockRow.post_id,
            userId: lockRow.user_id,
            username: lockRow.username,
            displayName: lockRow.display_name,
            acquiredAt: lockRow.acquired_at,
            expiresAt: lockRow.expires_at,
          }
        : null,
      reviewNote: r.review_note || null,
      reviewedBy: r.reviewed_by || null,
      reviewedAt: r.reviewed_at || null,
      submittedAt: r.submitted_at || null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      publishedAt: r.published_at,
    };
  });
}

function getHydratedPosts(includeDrafts: boolean): PostRecord[] {
  const rows = db
    .prepare(
      `SELECT p.*, u.display_name as author_name, u.username as author_username
       FROM posts p
       JOIN users u ON p.author_id = u.id
       ${includeDrafts ? '' : "WHERE p.status = 'RELEASED'"}
       ORDER BY COALESCE(p.published_at, p.updated_at) DESC`
    )
    .all() as PostRow[];
  return hydratePostRows(rows, { includeContent: true });
}

function getReleasedFacets() {
  const tags = db
    .prepare(
      `SELECT t.name as name, COUNT(DISTINCT pt.post_id) as count
       FROM tags t
       JOIN post_tags pt ON pt.tag_id = t.id
       JOIN posts p ON pt.post_id = p.id
       WHERE p.status = 'RELEASED'
       GROUP BY t.id
       ORDER BY count DESC, t.name ASC`
    )
    .all() as { name: string; count: number }[];

  const types = db
    .prepare(
      `SELECT ${POST_FIELD_VALUE_EXPR('pfv')} as name, COUNT(DISTINCT pfv.post_id) as count
       FROM post_field_values pfv
       JOIN field_definitions fd ON pfv.field_definition_id = fd.id
       JOIN posts p ON pfv.post_id = p.id
       WHERE fd.name = 'type' AND p.status = 'RELEASED'
         AND ${POST_FIELD_VALUE_EXPR('pfv')} IS NOT NULL
         AND TRIM(${POST_FIELD_VALUE_EXPR('pfv')}) <> ''
       GROUP BY 1
       ORDER BY count DESC, name ASC`
    )
    .all() as { name: string; count: number }[];

  const fieldRows = db
    .prepare(
      `SELECT fd.name as field_name, ${POST_FIELD_VALUE_EXPR('pfv')} as value
       FROM post_field_values pfv
       JOIN field_definitions fd ON pfv.field_definition_id = fd.id
       JOIN posts p ON pfv.post_id = p.id
       WHERE p.status = 'RELEASED'
         AND fd.name NOT IN ('description', 'abstract', 'subtitle', 'subSubtitle', 'type', 'resources')
         AND ${POST_FIELD_VALUE_EXPR('pfv')} IS NOT NULL
         AND TRIM(${POST_FIELD_VALUE_EXPR('pfv')}) <> ''
       GROUP BY fd.name, value
       ORDER BY fd.name ASC, value ASC`
    )
    .all() as { field_name: string; value: string | number }[];

  const fieldValues: Record<string, string[]> = {};
  for (const row of fieldRows) {
    const value = String(row.value);
    if (!fieldValues[row.field_name]) fieldValues[row.field_name] = [];
    fieldValues[row.field_name].push(value);
  }

  const total = (
    db.prepare(`SELECT COUNT(*) as c FROM posts WHERE status = 'RELEASED'`).get() as { c: number }
  ).c;

  return { total, tags, types, fieldValues };
}

interface PagedPostsParams {
  page: number;
  pageSize: number;
  includeDrafts: boolean;
  statuses: string[];
  sort: PostSortMode;
  type?: string;
  tag?: string;
  locked?: boolean;
  dynamicFilters: Record<string, string>;
  search?: string;
  includeFacets: boolean;
  includeCounts: boolean;
}

function getPagedPosts(params: PagedPostsParams) {
  const where: string[] = [];
  const values: (string | number)[] = [];

  if (!params.includeDrafts) {
    where.push(`p.status = 'RELEASED'`);
  } else if (params.statuses.length > 0) {
    where.push(`p.status IN (${params.statuses.map(() => '?').join(', ')})`);
    values.push(...params.statuses);
  }

  if (params.type) {
    where.push(
      `EXISTS (
         SELECT 1 FROM post_field_values tpfv
         JOIN field_definitions tfd ON tpfv.field_definition_id = tfd.id
         WHERE tpfv.post_id = p.id AND tfd.name = 'type'
           AND ${POST_FIELD_VALUE_EXPR('tpfv')} = ?
       )`
    );
    values.push(params.type);
  }

  if (params.tag) {
    where.push(
      `EXISTS (
         SELECT 1 FROM post_tags tpt
         JOIN tags tt ON tpt.tag_id = tt.id
         WHERE tpt.post_id = p.id AND tt.name = ?
       )`
    );
    values.push(params.tag);
  }

  if (params.locked) {
    where.push(
      `EXISTS (
         SELECT 1 FROM document_locks dl
         WHERE dl.post_id = p.id
       )`
    );
  }

  for (const [fieldName, rawValue] of Object.entries(params.dynamicFilters || {})) {
    const filterValue = String(rawValue ?? '').trim();
    if (!filterValue || filterValue === 'ALL') continue;
    where.push(
      `EXISTS (
         SELECT 1 FROM post_field_values fpfv
         JOIN field_definitions ffd ON fpfv.field_definition_id = ffd.id
         WHERE fpfv.post_id = p.id AND ffd.name = ?
           AND LOWER(${POST_FIELD_VALUE_EXPR('fpfv')}) LIKE ?
       )`
    );
    values.push(fieldName, `%${filterValue.toLowerCase()}%`);
  }

  if (params.search) {
    const needle = `%${params.search.toLowerCase()}%`;
    where.push(
      `(LOWER(p.title) LIKE ?
        OR LOWER(COALESCE(p.raw_markdown, '')) LIKE ?
        OR EXISTS (
          SELECT 1 FROM post_field_values spfv
          JOIN field_definitions sfd ON spfv.field_definition_id = sfd.id
          WHERE spfv.post_id = p.id
            AND sfd.name IN ('description', 'abstract', 'subtitle', 'subSubtitle', 'resources')
            AND LOWER(COALESCE(${POST_FIELD_VALUE_EXPR('spfv')}, '')) LIKE ?
        ))`
    );
    values.push(needle, needle, needle);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const page = Math.max(1, params.page);
  const pageSize = Math.max(1, params.pageSize);
  const offset = (page - 1) * pageSize;

  let total = 0;
  let rows: PostRow[] = [];

  if (params.sort === 'TITLE') {
    // SQLite has no Persian collation. Sort lightweight id/title rows with the
    // same Intl collator the client used, then fetch only the page's full rows.
    const idRows = db
      .prepare(`SELECT p.id, p.title FROM posts p ${whereSql}`)
      .all(...values) as { id: string; title: string }[];
    total = idRows.length;
    const collator = new Intl.Collator('fa');
    idRows.sort(
      (a, b) => collator.compare(a.title, b.title) || a.id.localeCompare(b.id)
    );
    const pageIds = idRows.slice(offset, offset + pageSize).map((row) => row.id);
    if (pageIds.length > 0) {
      const placeholders = pageIds.map(() => '?').join(', ');
      const fetched = db
        .prepare(
          `SELECT ${POST_SUMMARY_COLUMNS}, u.display_name as author_name, u.username as author_username
           FROM posts p
           JOIN users u ON p.author_id = u.id
           WHERE p.id IN (${placeholders})`
        )
        .all(...pageIds) as PostRow[];
      const byId = new Map(fetched.map((row) => [row.id, row]));
      rows = pageIds
        .map((id) => byId.get(id))
        .filter((row): row is PostRow => Boolean(row));
    }
  } else {
    total = (
      db.prepare(`SELECT COUNT(*) as c FROM posts p ${whereSql}`).get(...values) as { c: number }
    ).c;
    rows = db
      .prepare(
        `SELECT ${POST_SUMMARY_COLUMNS}, u.display_name as author_name, u.username as author_username
         FROM posts p
         JOIN users u ON p.author_id = u.id
         ${whereSql}
         ORDER BY ${buildPostSortSql(params.sort)}
         LIMIT ? OFFSET ?`
      )
      .all(...values, pageSize, offset) as PostRow[];
  }

  const posts = hydratePostRows(rows, { includeContent: false });
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const response: {
    posts: PostRecord[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
    facets?: ReturnType<typeof getReleasedFacets>;
    counts?: Record<string, number>;
  } = {
    posts,
    pagination: { page, pageSize, total, totalPages },
  };

  if (params.includeFacets) {
    response.facets = getReleasedFacets();
  }

  if (params.includeCounts && params.includeDrafts) {
    const counts: Record<string, number> = {
      DRAFT: 0,
      PENDING_REVIEW: 0,
      REJECTED: 0,
      RELEASED: 0,
      LOCKED: 0,
    };
    const countRows = db
      .prepare(`SELECT status, COUNT(*) as c FROM posts GROUP BY status`)
      .all() as { status: string; c: number }[];
    for (const row of countRows) counts[row.status] = row.c;
    const locked = (
      db.prepare(`SELECT COUNT(DISTINCT post_id) as c FROM document_locks`).get() as { c: number }
    ).c;
    counts.LOCKED = locked;
    response.counts = counts;
  }

  return response;
}

function getPostSummariesByIds(ids: string[], includeDrafts: boolean): PostRecord[] {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean))).slice(0, 100);
  if (uniqueIds.length === 0) return [];
  const placeholders = uniqueIds.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT ${POST_SUMMARY_COLUMNS}, u.display_name as author_name, u.username as author_username
       FROM posts p
       JOIN users u ON p.author_id = u.id
       WHERE p.id IN (${placeholders})
       ${includeDrafts ? '' : "AND p.status = 'RELEASED'"}`
    )
    .all(...uniqueIds) as PostRow[];
  const hydrated = hydratePostRows(rows, { includeContent: false });
  const byId = new Map(hydrated.map((post) => [post.id, post]));
  return uniqueIds
    .map((id) => byId.get(id))
    .filter((post): post is PostRecord => Boolean(post));
}

function getPostByIdOrSlug(idOrSlug: string, includeDrafts: boolean): PostRecord | null {
  const row = db
    .prepare(
      `SELECT p.*, u.display_name as author_name, u.username as author_username
       FROM posts p
       JOIN users u ON p.author_id = u.id
       WHERE (p.id = ? OR p.slug = ?)
       ${includeDrafts ? '' : "AND p.status = 'RELEASED'"}
       LIMIT 1`
    )
    .get(idOrSlug, idOrSlug) as PostRow | undefined;
  if (!row) return null;
  return hydratePostRows([row], { includeContent: true })[0] ?? null;
}

function getGraphPosts(includeDrafts: boolean): PostRecord[] {
  const rows = db
    .prepare(
      `SELECT ${POST_SUMMARY_COLUMNS}, u.display_name as author_name, u.username as author_username
       FROM posts p
       JOIN users u ON p.author_id = u.id
       ${includeDrafts ? '' : "WHERE p.status = 'RELEASED'"}
       ORDER BY COALESCE(p.published_at, p.updated_at) DESC`
    )
    .all() as PostRow[];
  return hydratePostRows(rows, { includeContent: false });
}

function savePostFieldsAndTags(
  postId: string,
  fields?: Record<string, unknown>,
  tags?: string[],
  mediaAssetLinks?: { mediaAssetId?: string; url?: string; usageContext?: string; caption?: string }[]
) {
  if (fields && typeof fields === 'object') {
    for (const [key, val] of Object.entries(fields)) {
      if (val === undefined) continue;
      let fieldDef = db
        .prepare('SELECT * FROM field_definitions WHERE LOWER(name) = LOWER(?)')
        .get(key) as FieldDefinitionRow | undefined;

      if (!fieldDef) {
        // Auto-register dynamic field if imported from Obsidian frontmatter
        const inferredType =
          typeof val === 'number'
            ? 'NUMBER'
            : /^\d{4}-\d{2}-\d{2}/.test(String(val))
            ? 'DATE'
            : String(val).length < 28
            ? 'KEYWORD'
            : 'STRING';
        const newId = `fld-${crypto.randomUUID().slice(0, 8)}`;
        const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());
        db.prepare(
          `INSERT INTO field_definitions (id, name, label, type, is_default, is_required, options, created_at)
           VALUES (?, ?, ?, ?, 0, 0, NULL, ?)`
        ).run(newId, key, label, inferredType, new Date().toISOString());
        fieldDef = db
          .prepare('SELECT * FROM field_definitions WHERE id = ?')
          .get(newId) as FieldDefinitionRow | undefined;
      }

      if (!fieldDef) continue;

      const strVal = fieldDef.type === 'STRING' && val !== null ? String(val) : null;
      const numVal =
        fieldDef.type === 'NUMBER' && val !== null && val !== '' && !Number.isNaN(Number(val))
          ? Number(val)
          : null;
      const dateVal = fieldDef.type === 'DATE' && val !== null ? String(val) : null;
      const kwVal = fieldDef.type === 'KEYWORD' && val !== null ? String(val) : null;

      db.prepare(
        `INSERT INTO post_field_values (id, post_id, field_definition_id, string_value, number_value, date_value, keyword_value)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(post_id, field_definition_id) DO UPDATE SET
           string_value = excluded.string_value,
           number_value = excluded.number_value,
           date_value = excluded.date_value,
           keyword_value = excluded.keyword_value`
      ).run(`pfv-${crypto.randomUUID().slice(0, 8)}`, postId, fieldDef.id, strVal, numVal, dateVal, kwVal);
    }
  }

  if (Array.isArray(tags)) {
    db.prepare('DELETE FROM post_tags WHERE post_id = ?').run(postId);
    for (const rawTag of tags) {
      const clean = String(rawTag).trim();
      if (!clean) continue;
      const slug = clean.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || `tag-${crypto.randomUUID().slice(0, 4)}`;
      let tagRow = db.prepare('SELECT * FROM tags WHERE slug = ?').get(slug) as Pick<TagRow, 'id'> | undefined;
      if (!tagRow) {
        const tid = `tag-${crypto.randomUUID().slice(0, 8)}`;
        db.prepare('INSERT INTO tags (id, name, slug, color, created_at) VALUES (?, ?, ?, ?, ?)').run(
          tid,
          clean,
          slug,
          '#9A3412',
          new Date().toISOString()
        );
        tagRow = { id: tid };
      }
      db.prepare('INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?, ?)').run(postId, tagRow.id);
    }
  }

  if (Array.isArray(mediaAssetLinks)) {
    db.prepare('DELETE FROM post_media_links WHERE post_id = ?').run(postId);
    for (const link of mediaAssetLinks) {
      let assetId = link.mediaAssetId;
      if (!assetId && link.url) {
        const matched = db
          .prepare('SELECT id FROM media_assets WHERE public_url = ?')
          .get(link.url) as IdRow | undefined;
        if (matched) assetId = matched.id;
      }
      if (assetId) {
        db.prepare(
          `INSERT OR IGNORE INTO post_media_links (id, post_id, media_asset_id, usage_context, caption)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          `lnk-${crypto.randomUUID().slice(0, 8)}`,
          postId,
          assetId,
          link.usageContext || 'attachment',
          link.caption || null
        );
      }
    }
  }

  syncPostFts(postId);
}

function syncPostFts(postId: string) {
  try {
    const row = db
      .prepare(`SELECT p.id, p.status, p.title, p.raw_markdown, p.content_blocks FROM posts p WHERE p.id = ?`)
      .get(postId) as Pick<PostRow, 'id' | 'status' | 'title' | 'raw_markdown' | 'content_blocks'> | undefined;

    db.prepare(`DELETE FROM posts_fts WHERE post_id = ?`).run(postId);
    if (!row) return;

    const fieldRows = db
      .prepare(
        `SELECT fd.name, ${POST_FIELD_VALUE_EXPR('pfv')} as val
         FROM post_field_values pfv
         JOIN field_definitions fd ON pfv.field_definition_id = fd.id
         WHERE pfv.post_id = ?`
      )
      .all(postId) as { name: string; val: string | number | null }[];

    const fields: Record<string, string> = {};
    for (const f of fieldRows) {
      if (f.val != null) fields[f.name] = String(f.val);
    }

    const tagRows = db
      .prepare(
        `SELECT t.name
         FROM post_tags pt
         JOIN tags t ON pt.tag_id = t.id
         WHERE pt.post_id = ?`
      )
      .all(postId) as { name: string }[];
    const tagsStr = tagRows.map((t) => t.name).join(' ');

    let bodyText = row.raw_markdown || '';
    if (row.content_blocks) {
      try {
        const blocks = JSON.parse(row.content_blocks);
        if (Array.isArray(blocks)) {
          const parts: string[] = [];
          for (const b of blocks) {
            if (b.content) parts.push(b.content);
            if (b.calloutTitle) parts.push(b.calloutTitle);
            if (Array.isArray(b.listItems)) {
              for (const li of b.listItems) if (li?.text) parts.push(li.text);
            }
            if (Array.isArray(b.tableRows)) {
              for (const r of b.tableRows) {
                if (Array.isArray(r)) parts.push(r.filter(Boolean).join(' '));
              }
            }
          }
          if (parts.length > 0) {
            bodyText = parts.join(' ') + ' ' + bodyText;
          }
        }
      } catch {
        // Fall back to raw_markdown
      }
    }

    const excerpt = [fields.abstract, fields.description, fields.resources].filter(Boolean).join(' ');

    db.prepare(
      `INSERT INTO posts_fts (post_id, status, title, subtitle, subsubtitle, excerpt, body, tags, type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      postId,
      row.status,
      normalizeSearchString(row.title || ''),
      normalizeSearchString(fields.subtitle || ''),
      normalizeSearchString(fields.subSubtitle || ''),
      normalizeSearchString(excerpt),
      normalizeSearchString(bodyText),
      normalizeSearchString(tagsStr),
      normalizeSearchString(fields.type || '')
    );
  } catch (err) {
    console.error(`[FTS] Failed to sync post ${postId}:`, err);
  }
}

function initOrRebuildPostFts() {
  try {
    const postCount = (db.prepare(`SELECT COUNT(*) as c FROM posts`).get() as { c: number }).c;
    const ftsCount = (db.prepare(`SELECT COUNT(*) as c FROM posts_fts`).get() as { c: number }).c;
    if (postCount !== ftsCount) {
      db.prepare(`DELETE FROM posts_fts`).run();
      const allPosts = db.prepare(`SELECT id FROM posts`).all() as IdRow[];
      for (const p of allPosts) {
        syncPostFts(p.id);
      }
    }
  } catch (err) {
    console.error('[FTS] Failed to init or rebuild FTS index:', err);
  }
}

function searchPostsCorpus(rawQuery: string, includeDrafts: boolean): SearchResults {
  const parsed = parseLogicalSearchQuery(rawQuery);
  if (!parsed.clauses.length) {
    return {
      matchedTags: [],
      matchedTypes: [],
      matchedTitlePosts: [],
      matchedContentPosts: [],
      totalCount: 0,
    };
  }

  const ftsMatch = buildFts5MatchExpression(parsed);
  let candidateIds: string[] | null = null;

  if (ftsMatch) {
    try {
      const ftsRows = db
        .prepare(
          `SELECT post_id
           FROM posts_fts
           WHERE posts_fts MATCH ?
           ${includeDrafts ? '' : "AND status = 'RELEASED'"}`
        )
        .all(ftsMatch) as { post_id: string }[];
      candidateIds = ftsRows.map((r) => r.post_id);
    } catch {
      candidateIds = null;
    }
  }

  let candidatePosts: PostRecord[];
  if (candidateIds && candidateIds.length > 0) {
    const placeholders = candidateIds.map(() => '?').join(', ');
    const rows = db
      .prepare(
        `SELECT p.*, u.display_name as author_name, u.username as author_username
         FROM posts p
         JOIN users u ON p.author_id = u.id
         WHERE p.id IN (${placeholders})
         ${includeDrafts ? '' : "AND p.status = 'RELEASED'"}`
      )
      .all(...candidateIds) as PostRow[];
    candidatePosts = hydratePostRows(rows, { includeContent: true });
  } else if (candidateIds && candidateIds.length === 0) {
    candidatePosts = [];
  } else {
    const rows = db
      .prepare(
        `SELECT p.*, u.display_name as author_name, u.username as author_username
         FROM posts p
         JOIN users u ON p.author_id = u.id
         ${includeDrafts ? '' : "WHERE p.status = 'RELEASED'"}`
      )
      .all() as PostRow[];
    candidatePosts = hydratePostRows(rows, { includeContent: true });
  }

  // Category 1: matchedTags
  const allTagRows = db
    .prepare(
      `SELECT t.name, p.id as post_id, p.title as post_title,
              fsub.string_value as subtitle, fsubsub.string_value as subsubtitle
       FROM tags t
       JOIN post_tags pt ON t.id = pt.tag_id
       JOIN posts p ON pt.post_id = p.id
       LEFT JOIN post_field_values fsub ON p.id = fsub.post_id AND fsub.field_definition_id = (SELECT id FROM field_definitions WHERE name = 'subtitle')
       LEFT JOIN post_field_values fsubsub ON p.id = fsubsub.post_id AND fsubsub.field_definition_id = (SELECT id FROM field_definitions WHERE name = 'subSubtitle')
       ${includeDrafts ? '' : "WHERE p.status = 'RELEASED'"}
       ORDER BY p.published_at DESC`
    )
    .all() as { name: string; post_id: string; post_title: string; subtitle?: string; subsubtitle?: string }[];

  const tagMap = new Map<string, { count: number; posts: { id: string; title: string; subtitle?: string; subsubtitle?: string }[] }>();
  for (const row of allTagRows) {
    if (!tagMap.has(row.name)) {
      tagMap.set(row.name, { count: 0, posts: [] });
    }
    const item = tagMap.get(row.name)!;
    item.count++;
    item.posts.push({ id: row.post_id, title: row.post_title, subtitle: row.subtitle, subsubtitle: row.subsubtitle });
  }

  const matchedTags: { name: string; count: number; posts: { id: string; title: string }[] }[] = [];
  for (const [tagName, data] of tagMap.entries()) {
    const tagCorpus = [
      tagName,
      `#${tagName}`,
      ...data.posts.map((p) => `${p.title} ${p.subtitle || ''} ${p.subsubtitle || ''}`),
    ].join(' ');
    if (evaluateParsedQueryOnCorpus(parsed, tagCorpus)) {
      matchedTags.push({
        name: tagName,
        count: data.count,
        posts: data.posts.slice(0, 2).map((p) => ({ id: p.id, title: p.title })),
      });
    }
  }

  // Category 2: matchedTypes
  const typeFieldDef = db.prepare(`SELECT id FROM field_definitions WHERE name = 'type'`).get() as { id: string } | undefined;
  const matchedTypes: { name: string; count: number; posts: { id: string; title: string }[] }[] = [];

  if (typeFieldDef) {
    const typeRows = db
      .prepare(
        `SELECT ${POST_FIELD_VALUE_EXPR('pfv')} as type_name, p.id as post_id, p.title as post_title,
                fsub.string_value as subtitle
         FROM post_field_values pfv
         JOIN posts p ON pfv.post_id = p.id
         LEFT JOIN post_field_values fsub ON p.id = fsub.post_id AND fsub.field_definition_id = (SELECT id FROM field_definitions WHERE name = 'subtitle')
         WHERE pfv.field_definition_id = ?
           AND ${POST_FIELD_VALUE_EXPR('pfv')} IS NOT NULL
           AND TRIM(${POST_FIELD_VALUE_EXPR('pfv')}) <> ''
           ${includeDrafts ? '' : "AND p.status = 'RELEASED'"}
         ORDER BY p.published_at DESC`
      )
      .all(typeFieldDef.id) as { type_name: string; post_id: string; post_title: string; subtitle?: string }[];

    const typeMap = new Map<string, { count: number; posts: { id: string; title: string; subtitle?: string }[] }>();
    for (const row of typeRows) {
      if (!typeMap.has(row.type_name)) {
        typeMap.set(row.type_name, { count: 0, posts: [] });
      }
      const item = typeMap.get(row.type_name)!;
      item.count++;
      item.posts.push({ id: row.post_id, title: row.post_title, subtitle: row.subtitle });
    }

    for (const [typeName, data] of typeMap.entries()) {
      const typeCorpus = [
        typeName,
        ...data.posts.map((p) => `${p.title} ${p.subtitle || ''}`),
      ].join(' ');
      if (evaluateParsedQueryOnCorpus(parsed, typeCorpus)) {
        matchedTypes.push({
          name: typeName,
          count: data.count,
          posts: data.posts.slice(0, 2).map((p) => ({ id: p.id, title: p.title })),
        });
      }
    }
  }

  // Category 3 & 4: matchedTitlePosts and matchedContentPosts
  const matchedTitlePosts: SearchResults['matchedTitlePosts'] = [];
  const matchedContentPosts: SearchResults['matchedContentPosts'] = [];

  for (const post of candidatePosts) {
    const titleStr = post.title || '';
    const subStr = String(post.fields?.subtitle || '');
    const subSubStr = String(post.fields?.subSubtitle || '');
    const combinedHeadings = `${titleStr} ${subStr} ${subSubStr}`;

    if (evaluateParsedQueryOnCorpus(parsed, combinedHeadings)) {
      const posTerms = parsed.positiveTerms;
      const inTitle =
        posTerms.length === 0 ||
        posTerms.some((tItem) =>
          normalizeSearchString(titleStr).includes(normalizeSearchString(tItem))
        );
      const inSubtitle = posTerms.some((tItem) =>
        normalizeSearchString(subStr).includes(normalizeSearchString(tItem))
      );
      const inSubSubtitle = posTerms.some((tItem) =>
        normalizeSearchString(subSubStr).includes(normalizeSearchString(tItem))
      );

      const summaryPost: PostRecord = { ...post, contentBlocks: [], rawMarkdown: '' };
      matchedTitlePosts.push({
        post: summaryPost,
        inTitle,
        inSubtitle,
        inSubSubtitle,
      });
    }

    const bodyText = [
      String(post.fields?.abstract || ''),
      String(post.fields?.description || ''),
      String(post.fields?.resources || ''),
      post.rawMarkdown || '',
      ...(post.contentBlocks || []).map((b: PlateBlock) =>
        [
          b.content,
          b.calloutTitle,
          ...(b.listItems?.map((li) => li.text) || []),
          ...(b.tableRows?.flatMap((r) => r) || []),
        ]
          .filter(Boolean)
          .join(' ')
      ),
    ].join(' ');

    if (evaluateParsedQueryOnCorpus(parsed, bodyText)) {
      const snippets = buildContentSnippets(post, parsed.positiveTerms, rawQuery);
      const summaryPost: PostRecord = { ...post, contentBlocks: [], rawMarkdown: '' };
      matchedContentPosts.push({
        post: summaryPost,
        snippets,
      });
    }
  }

  const totalCount =
    matchedTags.length +
    matchedTypes.length +
    matchedTitlePosts.length +
    matchedContentPosts.length;

  return {
    matchedTags,
    matchedTypes,
    matchedTitlePosts,
    matchedContentPosts,
    totalCount,
  };
}

function seedPendingModerationPostIfNeeded() {
  try {
    const existingPending = db
      .prepare(`SELECT id FROM posts WHERE id = 'post-pending-moderation-01'`)
      .get();
    if (existingPending) return;
    const editorUser = db
      .prepare(`SELECT id FROM users WHERE username = 'elena' LIMIT 1`)
      .get() as { id: string } | undefined;
    if (!editorUser) return;
    const now = new Date().toISOString();
    const blocks = [
      {
        id: 'blk-pend-1',
        type: 'h2',
        content: 'واکاوی هندسه بادگیرهای دوطبقه و کانال‌های تبخیر زیرزمینی',
        direction: 'RTL',
        justify: true,
      },
      {
        id: 'blk-pend-2',
        type: 'paragraph',
        content:
          'این رساله در نسخه آفلاین محلی توسط نگارنده تحریریه تدوین شده و پس از اتصال به سرور تیمی با کلید دعوت نویسندگان، جهت بررسی و تأیید نهایی سردبیر ارشد به صف انتشار ارسال گردیده است. پیوندهای متقابل با [[معماری سکوت: هندسه نور، سایه و مقرنس در کویر مرکزی]] در متن لحاظ شده‌اند.',
        direction: 'RTL',
        justify: true,
      },
    ];
    db.prepare(
      `INSERT INTO posts (
        id, slug, title, cover_image, status, direction, justify_paragraphs,
        content_blocks, raw_markdown, obsidian_folder, author_id,
        review_note, reviewed_by, reviewed_at, submitted_at,
        created_at, updated_at, published_at
      ) VALUES (?, ?, ?, ?, 'PENDING_REVIEW', 'RTL', 1, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, NULL)`
    ).run(
      'post-pending-moderation-01',
      'هندسه-بادگیرها-و-قنات‌های-کویری-یزد',
      'هندسه بادگیرها و قنات‌های کویری: ترمودینامیک جریان هوا در معماری یزد',
      '/src/assets/images/editorial_archival_architecture_1794299346633.jpg',
      JSON.stringify(blocks),
      '# هندسه بادگیرها و قنات‌های کویری: ترمودینامیک جریان هوا در معماری یزد\n\nاین رساله در نسخه آفلاین محلی تدوین و برای تأیید سردبیر ارسال شده است.',
      '۰۴-اقلیم-و-بادگیرها',
      editorUser.id,
      now,
      now,
      now
    );
    savePostFieldsAndTags(
      'post-pending-moderation-01',
      {
        subtitle: 'سنجش اختلاف فشار باد و برودت تبخیری در تالارهای تابستان‌نشین',
        type: 'رساله پژوهشی',
        subSubtitle: 'ارسال‌شده از نسخه محلی Tauri • در انتظار تأیید سردبیر',
        abstract:
          'بررسی میدانی عملکرد بادگیرهای چهارطرفه در ترکیب با حوضخانه‌ها و پایاب‌های قنات در بافت تاریخی یزد و نائین.',
        description:
          'بررسی میدانی عملکرد بادگیرهای چهارطرفه در ترکیب با حوضخانه‌ها و پایاب‌های قنات در بافت تاریخی یزد و نائین.',
        readingTime: 6,
        issueDate: now.slice(0, 10),
      },
      ['معماری و هندسه', 'رساله پژوهشی', 'مخزن اسناد ابسیدین'],
      []
    );
  } catch {
    // ignore seed errors
  }
}

runInitialSeedIfNeeded({
  onAfterSeed: () => {
    seedPendingModerationPostIfNeeded();
    initOrRebuildPostFts();
  },
});

// ============================================================================
// 5. EXPRESS SERVER & REST API ROUTES
// ============================================================================
export function createFolioApiApp() {
  const app = express();

  // Lightweight gzip for JSON API responses. The full archive is the largest
  // payload in the app, so compressing JSON covers the important case without
  // adding a dependency.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!acceptEncoding.includes('gzip')) {
      next();
      return;
    }
    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      try {
        const raw = Buffer.from(JSON.stringify(body));
        if (raw.length < 1024) return originalJson(body);
        const compressed = zlib.gzipSync(raw);
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Length', String(compressed.length));
        return res.end(compressed);
      } catch {
        return originalJson(body);
      }
    }) as Response['json'];
    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/api/files/upload-binary') {
      next();
      return;
    }
    express.json({ limit: '250mb' })(req, res, next);
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/api/files/upload-binary') {
      next();
      return;
    }
    express.urlencoded({ limit: '250mb', extended: true })(req, res, next);
  });
  app.use(cookieParser());

  // Health check endpoint for Docker and monitoring
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'folio', timestamp: new Date().toISOString() });
  });

  // Serve MinIO local object storage files directly under /api/minio/folio-media-vault/:filename
  app.use('/api/minio/folio-media-vault', express.static(MINIO_BUCKET_DIR));

  // Serve bundled editorial assets directly in both dev and production
  app.use('/src/assets', express.static(path.join(process.cwd(), 'src', 'assets')));

  // Extract current user session on every request
  app.use(attachSessionUser);

  // Mount Phase 5 server-side tag directory & synthesized tag monograph routes
  app.use(
    createTagRoutes({
      getReleasedPosts: () => getHydratedPosts(false),
    })
  );

  // --- AUTHENTICATION & READER ACCOUNT MERGE API ---
  app.get('/api/auth/presets', (_req: Request, res: Response) => {
    const adminExists = Boolean(
      db.prepare("SELECT id FROM users WHERE username = 'admin' AND is_active = 1").get()
    );
    const elenaExists = Boolean(
      db.prepare("SELECT id FROM users WHERE username = 'elena' AND is_active = 1").get()
    );
    const presets = [];
    if (adminExists) {
      presets.push({
        role: 'ADMIN',
        username: 'admin',
        displayName: 'مدیر مسئول (@admin)',
        passwordHint: 'admin123',
      });
    }
    if (elenaExists) {
      presets.push({
        role: 'EDITOR',
        username: 'elena',
        displayName: 'نویسنده تحریریه (@elena)',
        passwordHint: 'editor123',
      });
    }
    res.json({ presets });
  });

  const loginSchema = z.object({
    username: z.string().min(1),
    password: z.string().min(1),
    pendingLikePostId: z.string().optional(),
    pendingReadLaterPostId: z.string().optional(),
  });

  const registerReaderSchema = z.object({
    username: z
      .string()
      .min(2, 'نام کاربری باید حداقل ۲ نویسه باشد.')
      .max(40)
      .regex(/^[a-zA-Z0-9_.-]+$/, 'نام کاربری فقط می‌تواند شامل حروف انگلیسی، اعداد و نقطه/خط تیره باشد.'),
    displayName: z.string().min(2, 'نام نمایشی باید حداقل ۲ نویسه باشد.').max(80),
    password: z.string().min(4, 'گذرواژه باید حداقل ۴ نویسه باشد.').max(128),
    pendingLikePostId: z.string().optional(),
    pendingReadLaterPostId: z.string().optional(),
  });

  app.post('/api/auth/register-reader', (req: Request, res: Response) => {
    const parsed = registerReaderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'اطلاعات فرم نامعتبر است.' });
      return;
    }
    const { username, displayName, password, pendingLikePostId, pendingReadLaterPostId } = parsed.data;
    const cleanUsername = username.trim();
    const existing = db
      .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)')
      .get(cleanUsername);
    if (existing) {
      res.status(409).json({ error: `نام کاربری «${cleanUsername}» پیش‌تر ثبت شده است.` });
      return;
    }

    const sourceHash = resolveAndEnsureVisitorCookieHash(req, res);
    const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, role, is_active, created_at, linked_cookie_hash)
       VALUES (?, ?, ?, ?, 'READER', 1, ?, ?)`
    ).run(id, cleanUsername, displayName.trim(), hashPassword(password), now, sourceHash);

    const canonicalHash = mergeCookieIntoUserProfile(sourceHash, id, req, res);

    if (pendingLikePostId) {
      applyLikeForCookieHash(canonicalHash, pendingLikePostId, true);
    }
    if (pendingReadLaterPostId) {
      applyReadLaterForCookieHash(canonicalHash, pendingReadLaterPostId, true);
    }

    const payload: SessionPayload = {
      userId: id,
      username: cleanUsername,
      displayName: displayName.trim(),
      role: 'READER',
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
      'READER_REGISTERED_MERGED',
      `ایجاد حساب خواننده و ادغام داده‌های کوکی (${canonicalHash}) در نمایه کاربری`
    );

    res.status(201).json({
      token,
      mergedCookieHash: canonicalHash,
      user: {
        id,
        username: cleanUsername,
        displayName: displayName.trim(),
        role: 'READER',
        isActive: true,
        createdAt: now,
        linkedCookieHash: canonicalHash,
      },
      profile: buildVisitorProfileResponse(canonicalHash),
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid username or password format.' });
      return;
    }
    const { username, password, pendingLikePostId, pendingReadLaterPostId } = parsed.data;
    const row = db
      .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)')
      .get(username.trim()) as UserRow | undefined;

    if (!row || !row.is_active || !verifyPassword(password, row.password_hash)) {
      logAudit(null, username, 'LOGIN_FAILED', 'Invalid credentials or inactive account');
      res.status(401).json({ error: 'نام کاربری یا گذرواژه نادرست است.' });
      return;
    }

    const sourceHash = resolveAndEnsureVisitorCookieHash(req, res);
    const canonicalHash = mergeCookieIntoUserProfile(sourceHash, row.id, req, res);

    if (pendingLikePostId) {
      applyLikeForCookieHash(canonicalHash, pendingLikePostId, true);
    }
    if (pendingReadLaterPostId) {
      applyReadLaterForCookieHash(canonicalHash, pendingReadLaterPostId, true);
    }

    const payload: SessionPayload = {
      userId: row.id,
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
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
      row.id,
      row.username,
      'LOGIN_SUCCESS',
      `ورود با نقش ${row.role} و همگام‌سازی کوکی (${canonicalHash})`
    );

    res.json({
      token,
      mergedCookieHash: canonicalHash,
      user: {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        role: row.role,
        isActive: Boolean(row.is_active),
        createdAt: row.created_at,
        linkedCookieHash: canonicalHash,
      },
      profile: buildVisitorProfileResponse(canonicalHash),
    });
  });

  app.post('/api/auth/logout', (req: AuthenticatedRequest, res: Response) => {
    const user = req.user ?? null;
    if (user) {
      logAudit(user.userId, user.username, 'LOGOUT', 'User signed out');
    }
    const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.clearCookie('folio_session', {
      path: '/',
      sameSite: isSecure ? 'none' : 'lax',
      secure: isSecure,
    });
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: AuthenticatedRequest, res: Response) => {
    const session = req.user ?? null;
    if (!session) {
      res.json({ user: null });
      return;
    }
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as UserRow | undefined;
    if (!row || !row.is_active) {
      res.json({ user: null });
      return;
    }
    res.json({
      user: {
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        role: row.role,
        isActive: Boolean(row.is_active),
        createdAt: row.created_at,
        linkedCookieHash: row.linked_cookie_hash || null,
      },
    });
  });

  // --- ADMIN USERS MANAGEMENT API (/admin/users) ---
  app.get('/api/admin/users', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const page = req.query.page ? Math.max(1, parseInt(String(req.query.page), 10) || 1) : null;
    const pageSize = req.query.pageSize ? Math.min(100, Math.max(1, parseInt(String(req.query.pageSize), 10) || 20)) : null;

    let rows: UserRow[];
    let total = 0;
    if (page !== null && pageSize !== null) {
      total = (db.prepare('SELECT COUNT(*) as count FROM users').get() as CountRow).count;
      rows = db.prepare('SELECT * FROM users ORDER BY created_at ASC LIMIT ? OFFSET ?').all(pageSize, (page - 1) * pageSize) as UserRow[];
    } else {
      rows = db.prepare('SELECT * FROM users ORDER BY created_at ASC').all() as UserRow[];
      total = rows.length;
    }

    const auditRows = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 30').all() as AuditLogRow[];
    const responsePayload: Record<string, unknown> = {
      users: rows.map((r) => ({
        id: r.id,
        username: r.username,
        displayName: r.display_name,
        role: r.role,
        isActive: Boolean(r.is_active),
        createdAt: r.created_at,
        linkedCookieHash: r.linked_cookie_hash || null,
      })),
      auditLogs: auditRows.map((a) => ({
        id: a.id,
        username: a.username,
        action: a.action,
        details: a.details,
        createdAt: a.created_at,
      })),
    };

    if (page !== null && pageSize !== null) {
      responsePayload.pagination = {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize) || 1,
      };
    }

    res.json(responsePayload);
  });

  const createUserSchema = z.object({
    username: z.string().min(2).max(40).regex(/^[a-zA-Z0-9_.-]+$/),
    displayName: z.string().min(2).max(80),
    password: z.string().min(6).max(128),
    role: z.enum(['ADMIN', 'EDITOR', 'READER']),
  });

  app.post('/api/admin/users', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Validation error' });
      return;
    }
    const { username, displayName, password, role } = parsed.data;
    const existing = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(username);
    if (existing) {
      res.status(409).json({ error: `Username "${username}" is already taken.` });
      return;
    }
    const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, role, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(id, username, displayName, hashPassword(password), role, now);

    const adminUser = req.user!;
    logAudit(adminUser.userId, adminUser.username, 'USER_CREATED', `Created ${role} user @${username}`);

    res.status(201).json({
      user: {
        id,
        username,
        displayName,
        role,
        isActive: true,
        createdAt: now,
        linkedCookieHash: null,
      },
    });
  });

  app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { role, isActive, password, displayName } = req.body;
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (target.username === 'admin' && isActive === false) {
      res.status(400).json({ error: 'Cannot deactivate the primary seeded admin account.' });
      return;
    }
    const newRole = role || target.role;
    const newActive = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : target.is_active;
    const newDisplayName = displayName || target.display_name;
    const newHash = password && String(password).length >= 6 ? hashPassword(String(password)) : target.password_hash;

    db.prepare(
      `UPDATE users SET role = ?, is_active = ?, display_name = ?, password_hash = ? WHERE id = ?`
    ).run(newRole, newActive, newDisplayName, newHash, id);

    const adminUser = req.user!;
    logAudit(adminUser.userId, adminUser.username, 'USER_UPDATED', `Updated @${target.username} (role=${newRole}, active=${Boolean(newActive)})`);

    res.json({
      user: {
        id,
        username: target.username,
        displayName: newDisplayName,
        role: newRole,
        isActive: Boolean(newActive),
        createdAt: target.created_at,
        linkedCookieHash: target.linked_cookie_hash || null,
      },
    });
  });

  // --- DYNAMIC FIELDS & TAGS API ---
  app.get('/api/fields', (req: Request, res: Response) => {
    const page = req.query.page ? Math.max(1, parseInt(String(req.query.page), 10) || 1) : null;
    const pageSize = req.query.pageSize ? Math.min(100, Math.max(1, parseInt(String(req.query.pageSize), 10) || 20)) : null;

    let fields: FieldDefinitionRow[];
    let totalFields = 0;
    if (page !== null && pageSize !== null) {
      totalFields = (db.prepare('SELECT COUNT(*) as count FROM field_definitions').get() as CountRow).count;
      fields = db.prepare('SELECT * FROM field_definitions ORDER BY is_default DESC, created_at ASC LIMIT ? OFFSET ?').all(pageSize, (page - 1) * pageSize) as FieldDefinitionRow[];
    } else {
      fields = db.prepare('SELECT * FROM field_definitions ORDER BY is_default DESC, created_at ASC').all() as FieldDefinitionRow[];
      totalFields = fields.length;
    }

    const tags = db
      .prepare(
        `SELECT t.*, COUNT(pt.post_id) as post_count
         FROM tags t
         LEFT JOIN post_tags pt ON t.id = pt.tag_id
         GROUP BY t.id
         ORDER BY t.name ASC`
      )
      .all() as TagRow[];

    const responsePayload: Record<string, unknown> = {
      fields: fields.map((f) => ({
        id: f.id,
        name: f.name,
        label: f.label,
        type: f.type,
        isDefault: Boolean(f.is_default),
        isRequired: Boolean(f.is_required),
        options: f.options ? JSON.parse(f.options) : [],
        createdAt: f.created_at,
      })),
      tags: tags.map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
        color: t.color,
        description: t.description || '',
        postCount: Number(t.post_count || 0),
      })),
    };

    if (page !== null && pageSize !== null) {
      responsePayload.pagination = {
        page,
        pageSize,
        total: totalFields,
        totalPages: Math.ceil(totalFields / pageSize) || 1,
      };
    }

    res.json(responsePayload);
  });

  const createFieldSchema = z.object({
    name: z.string().min(2).max(40).regex(/^[a-zA-Z][a-zA-Z0-9_]*$/),
    label: z.string().min(2).max(60),
    type: z.enum(['STRING', 'NUMBER', 'DATE', 'KEYWORD']),
    options: z.array(z.string()).optional(),
  });

  app.post('/api/admin/fields', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const parsed = createFieldSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid field schema' });
      return;
    }
    const { name, label, type, options } = parsed.data;
    const existing = db.prepare('SELECT id FROM field_definitions WHERE LOWER(name) = LOWER(?)').get(name);
    if (existing) {
      res.status(409).json({ error: `Field "${name}" already exists.` });
      return;
    }
    const id = `fld-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO field_definitions (id, name, label, type, is_default, is_required, options, created_at)
       VALUES (?, ?, ?, ?, 0, 0, ?, ?)`
    ).run(id, name, label, type, options && options.length > 0 ? JSON.stringify(options) : null, now);

    const adminUser = req.user!;
    logAudit(adminUser.userId, adminUser.username, 'FIELD_CREATED', `Defined dynamic field "${label}" (${type})`);

    res.status(201).json({
      field: {
        id,
        name,
        label,
        type,
        isDefault: false,
        isRequired: false,
        options: options || [],
        createdAt: now,
      },
    });
  });

  app.delete('/api/admin/fields/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
    const row = db.prepare('SELECT * FROM field_definitions WHERE id = ?').get(req.params.id) as FieldDefinitionRow | undefined;
    if (!row) {
      res.status(404).json({ error: 'Field not found' });
      return;
    }
    if (row.is_default || row.name === 'description') {
      res.status(400).json({ error: 'The default "description" field cannot be deleted.' });
      return;
    }
    db.prepare('DELETE FROM field_definitions WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/admin/tags', requireAuth, (req: Request, res: Response) => {
    const { name, color, description } = req.body;
    if (!name || String(name).trim().length < 2) {
      res.status(400).json({ error: 'Tag name must be at least 2 characters.' });
      return;
    }
    const cleanName = String(name).trim();
    const cleanDescription = description ? String(description).trim() : '';
    const slug =
      cleanName
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '') || `tag-${crypto.randomUUID().slice(0, 4)}`;
    const existing = db.prepare('SELECT * FROM tags WHERE slug = ?').get(slug) as TagRow | undefined;
    if (existing) {
      if (cleanDescription) {
        db.prepare('UPDATE tags SET description = ? WHERE id = ?').run(
          cleanDescription,
          existing.id
        );
      }
      const updated = (db.prepare('SELECT * FROM tags WHERE id = ?').get(existing.id) as TagRow | undefined) || existing;
      res.json({
        tag: {
          id: updated.id,
          name: updated.name,
          slug: updated.slug,
          color: updated.color,
          description: updated.description || '',
          postCount: 0,
        },
      });
      return;
    }
    const id = `tag-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO tags (id, name, slug, color, description, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, cleanName, slug, color || '#9A3412', cleanDescription, now);
    res.status(201).json({
      tag: {
        id,
        name: cleanName,
        slug,
        color: color || '#9A3412',
        description: cleanDescription,
        postCount: 0,
      },
    });
  });

  app.patch('/api/admin/tags/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const existing = db.prepare('SELECT * FROM tags WHERE id = ?').get(id) as TagRow | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Tag not found.' });
      return;
    }
    const nextName =
      req.body.name !== undefined && String(req.body.name).trim()
        ? String(req.body.name).trim()
        : existing.name;
    const nextDescription =
      req.body.description !== undefined
        ? String(req.body.description).trim()
        : existing.description || '';
    const nextColor =
      req.body.color !== undefined && String(req.body.color).trim()
        ? String(req.body.color).trim()
        : existing.color;

    db.prepare('UPDATE tags SET name = ?, description = ?, color = ? WHERE id = ?').run(
      nextName,
      nextDescription,
      nextColor,
      id
    );

    const adminUser = req.user!;
    logAudit(
      adminUser.userId,
      adminUser.username,
      'TAG_UPDATED',
      `Updated tag #${nextName} description/metadata`
    );

    res.json({
      tag: {
        id,
        name: nextName,
        slug: existing.slug,
        color: nextColor,
        description: nextDescription,
      },
    });
  });

  app.delete('/api/admin/tags/:id', requireAuth, requireAdmin, (req: Request, res: Response) => {
    db.prepare('DELETE FROM tags WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  // --- POSTS API (Guest view sees RELEASED posts; Editor/Admin sees DRAFT + PENDING_REVIEW + REJECTED + RELEASED) ---
  app.get('/api/posts', (req: AuthenticatedRequest, res: Response) => {
    const user = req.user ?? null;
    const includeDrafts = Boolean(user && (user.role === 'ADMIN' || user.role === 'EDITOR'));

    const hasPagingIntent =
      req.query.page !== undefined ||
      req.query.pageSize !== undefined ||
      req.query.sort !== undefined ||
      req.query.type !== undefined ||
      req.query.tag !== undefined ||
      req.query.locked !== undefined ||
      req.query.status !== undefined ||
      req.query.q !== undefined ||
      req.query.facets !== undefined ||
      req.query.counts !== undefined ||
      Object.keys(req.query).some((key) => key.startsWith('field.'));

    // Back-compat: no paging intent returns the legacy full archive used by
    // exports, tag pages, offline vault sync, and older desktop clients.
    if (!hasPagingIntent) {
      const posts = getHydratedPosts(includeDrafts);
      res.json({ posts });
      return;
    }

    const rawPage = Number.parseInt(String(req.query.page || '1'), 10);
    const rawPageSize = Number.parseInt(String(req.query.pageSize || '24'), 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const pageSize = Number.isFinite(rawPageSize)
      ? Math.min(100, Math.max(1, rawPageSize))
      : 24;
    const sort = parsePostSortMode(req.query.sort);

    const readFilterValue = (value: unknown): string | undefined => {
      if (typeof value !== 'string') return undefined;
      const trimmed = value.trim();
      if (!trimmed || trimmed === 'ALL') return undefined;
      return trimmed;
    };

    const dynamicFilters: Record<string, string> = {};
    for (const [key, value] of Object.entries(req.query)) {
      if (!key.startsWith('field.')) continue;
      const fieldName = key.slice('field.'.length);
      const filterValue = readFilterValue(value);
      if (fieldName && filterValue) dynamicFilters[fieldName] = filterValue;
    }

    const statuses = includeDrafts
      ? String(req.query.status || '')
          .split(',')
          .map((status) => status.trim().toUpperCase())
          .filter((status) =>
            ['DRAFT', 'PENDING_REVIEW', 'REJECTED', 'RELEASED'].includes(status)
          )
      : [];

    const search = readFilterValue(req.query.q);

    res.json(
      getPagedPosts({
        page,
        pageSize,
        includeDrafts,
        statuses,
        sort,
        type: readFilterValue(req.query.type),
        tag: readFilterValue(req.query.tag),
        locked: req.query.locked === '1' || req.query.locked === 'true',
        dynamicFilters,
        search,
        includeFacets: req.query.facets === '1' || req.query.facets === 'true',
        includeCounts: req.query.counts === '1' || req.query.counts === 'true',
      })
    );
  });

  // Summary projection for shelves, related cards, and lightweight lookups.
  app.get('/api/posts/summaries', (req: AuthenticatedRequest, res: Response) => {
    const user = req.user ?? null;
    const includeDrafts = Boolean(user && (user.role === 'ADMIN' || user.role === 'EDITOR'));
    const ids = String(req.query.ids || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    res.json({ posts: getPostSummariesByIds(ids, includeDrafts) });
  });

  // Whole-corpus recommendation scoring. Only the selected summaries are sent
  // to the client, so the corpus never has to be downloaded for this feature.
  app.get('/api/posts/recommended', (req: Request, res: Response) => {
    const hash = resolveAndEnsureVisitorCookieHash(req, res);
    const profile = buildVisitorProfileResponse(hash);
    const rawLimit = Number.parseInt(String(req.query.limit || '3'), 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(10, Math.max(1, rawLimit)) : 3;
    const excludeId =
      typeof req.query.excludeId === 'string' && req.query.excludeId.trim()
        ? req.query.excludeId.trim()
        : undefined;

    const rows = db
      .prepare(
        `SELECT p.id, p.slug, p.title, p.cover_image, p.status, p.direction,
                p.justify_paragraphs, p.obsidian_folder, p.author_id,
                p.review_note, p.reviewed_by, p.reviewed_at, p.submitted_at,
                p.created_at, p.updated_at, p.published_at,
                u.display_name as author_name, u.username as author_username
         FROM posts p
         JOIN users u ON p.author_id = u.id
         WHERE p.status = 'RELEASED'
         ${excludeId ? 'AND p.id != ?' : ''}
         ORDER BY COALESCE(p.published_at, p.updated_at) DESC`
      )
      .all(...(excludeId ? [excludeId] : [])) as PostRow[];

    const summaries = hydratePostRows(rows, {
      includeContent: false,
      includeMeta: false,
    });
    const historyMap = new Map(
      (profile.readingHistory || []).map((entry) => [entry.postId, entry])
    );
    const likedSet = new Set<string>(profile.likedPostIds || []);
    const affinity = profile.tagAffinity || {};

    const scored = summaries.map((post: PostRecord) => {
      let score = 0;
      let matchedTagCount = 0;
      for (const tagName of post.tags) {
        const weight = Number(affinity[tagName] || 0);
        if (weight > 0) {
          score += weight * 3;
          matchedTagCount += 1;
        }
      }

      const history = historyMap.get(post.id);
      const isLiked = Boolean(history?.isLiked || likedSet.has(post.id));
      if (isLiked) score += 6;
      if (history && (history.maxScrollPct || 0) > 0 && (history.maxScrollPct || 0) < 80) {
        score += 8;
      }
      if (matchedTagCount > 0) {
        score += !history || history.viewCount === 0 ? 10 : 4;
      }
      if (score === 0) score += 1;

      return { post, score };
    });

    const timeOf = (post: PostRecord) => {
      const parsed = Date.parse(String(post.publishedAt || post.updatedAt || post.createdAt || ''));
      return Number.isFinite(parsed) ? parsed : 0;
    };

    scored.sort((a, b) => b.score - a.score || timeOf(b.post) - timeOf(a.post));

    res.json({ posts: scored.slice(0, limit).map((item) => item.post) });
  });

  // Categorized search endpoint powered by SQLite FTS5 + logical boolean query parsing.
  // Replaces the lazy full-corpus download on the guest publication view (Phase 4).
  app.get('/api/search', (req: AuthenticatedRequest, res: Response) => {
    const user = req.user ?? null;
    const includeDrafts = Boolean(user && (user.role === 'ADMIN' || user.role === 'EDITOR'));
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    res.json(searchPostsCorpus(q, includeDrafts));
  });

  // Lightweight corpus index for the knowledge graph, wiki links, and media
  // reference resolution. No article bodies are included.
  app.get('/api/graph', (req: AuthenticatedRequest, res: Response) => {
    const user = req.user ?? null;
    const releasedOnly = String(req.query.scope || '') === 'released';
    const includeDrafts =
      !releasedOnly && Boolean(user && (user.role === 'ADMIN' || user.role === 'EDITOR'));
    const allPosts = getGraphPosts(includeDrafts);

    const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : 0;
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(2500, Math.floor(rawLimit)) : 0;
    const centerId = typeof req.query.centerId === 'string' ? req.query.centerId.trim() : '';

    if (limit > 0 && allPosts.length > limit) {
      let selected = allPosts;
      if (centerId) {
        const centerPost = allPosts.find((p) => p.id === centerId || p.slug === centerId);
        if (centerPost) {
          const centerTags = new Set(centerPost.tags || []);
          const scored = allPosts
            .filter((p) => p.id !== centerPost.id)
            .map((p) => ({
              post: p,
              overlap: (p.tags || []).filter((tg) => centerTags.has(tg)).length,
            }))
            .sort((a, b) => b.overlap - a.overlap);
          selected = [centerPost, ...scored.slice(0, limit - 1).map((item) => item.post)];
        } else {
          selected = allPosts.slice(0, limit);
        }
      } else {
        selected = allPosts.slice(0, limit);
      }
      res.json({
        posts: selected,
        totalPosts: allPosts.length,
        hasMore: allPosts.length > selected.length,
      });
      return;
    }

    res.json({
      posts: allPosts,
      totalPosts: allPosts.length,
      hasMore: false,
    });
  });

  // Full single-post payload for deep links that are not part of the current page.
  app.get('/api/posts/:idOrSlug', (req: AuthenticatedRequest, res: Response) => {
    const user = req.user ?? null;
    const includeDrafts = Boolean(user && (user.role === 'ADMIN' || user.role === 'EDITOR'));
    const post = getPostByIdOrSlug(String(req.params.idOrSlug || ''), includeDrafts);
    if (!post) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }
    res.json({ post });
  });

  app.post('/api/posts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const {
      title = 'پیش‌نویس بدون عنوان',
      coverImage = null,
      status: rawRequestedStatus = 'DRAFT',
      direction = 'RTL',
      justifyParagraphs = true,
      contentBlocks = [],
      rawMarkdown = '',
      obsidianFolder = null,
      fields = {},
      tags = [],
      mediaAssetLinks = [],
    } = req.body;

    const teamConfig = getTeamSettings();
    let effectiveStatus: 'DRAFT' | 'PENDING_REVIEW' | 'REJECTED' | 'RELEASED' =
      rawRequestedStatus === 'RELEASED' ||
      rawRequestedStatus === 'PENDING_REVIEW' ||
      rawRequestedStatus === 'REJECTED'
        ? rawRequestedStatus
        : 'DRAFT';

    // Server-side moderation enforcement: Writers (EDITOR) cannot directly publish to RELEASED
    if (
      user.role !== 'ADMIN' &&
      teamConfig.requireReviewForWriters &&
      effectiveStatus === 'RELEASED'
    ) {
      effectiveStatus = 'PENDING_REVIEW';
    }

    const id = `post-${crypto.randomUUID().slice(0, 8)}`;
    const baseSlug =
      String(title)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '') || 'post';
    const slug = `${baseSlug}-${id.slice(-4)}`;
    const now = new Date().toISOString();
    const publishedAt = effectiveStatus === 'RELEASED' ? now : null;
    const submittedAt = effectiveStatus === 'PENDING_REVIEW' ? now : null;

    db.prepare(
      `INSERT INTO posts (
        id, slug, title, cover_image, status, direction, justify_paragraphs,
        content_blocks, raw_markdown, obsidian_folder, author_id,
        submitted_at, created_at, updated_at, published_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      slug,
      title,
      coverImage,
      effectiveStatus,
      direction,
      justifyParagraphs ? 1 : 0,
      JSON.stringify(contentBlocks),
      rawMarkdown,
      obsidianFolder,
      user.userId,
      submittedAt,
      now,
      now,
      publishedAt
    );

    // Save dynamic field values (auto-create FieldDefinition if Obsidian import introduced a new frontmatter field)
    savePostFieldsAndTags(id, fields, tags, mediaAssetLinks);

    logAudit(
      user.userId,
      user.username,
      effectiveStatus === 'PENDING_REVIEW' ? 'POST_SUBMITTED_FOR_REVIEW' : 'POST_CREATED',
      `Created post "${title}" (${effectiveStatus})`
    );

    const created = getHydratedPosts(true).find((p) => p.id === id);
    res.status(201).json({ post: created });
  });

  app.put('/api/posts/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const { id } = req.params;
    const existing = db.prepare('SELECT * FROM posts WHERE id = ?').get(id) as PostRow | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }

    // Check if locked by another user
    cleanupExpiredLocks();
    const activeLock = db.prepare('SELECT * FROM document_locks WHERE post_id = ?').get(id) as DocumentLockRow | undefined;
    if (activeLock && activeLock.user_id !== user.userId && !req.body.forceTakeover) {
      res.status(423).json({
        error: `Document is currently being edited by ${activeLock.display_name}. Take over the lock to save changes.`,
        lock: activeLock,
      });
      return;
    }

    const {
      title = existing.title,
      coverImage = existing.cover_image,
      status: rawRequestedStatus = existing.status,
      direction = existing.direction,
      justifyParagraphs = Boolean(existing.justify_paragraphs),
      contentBlocks,
      rawMarkdown = existing.raw_markdown,
      fields,
      tags,
      mediaAssetLinks,
    } = req.body;

    const teamConfig = getTeamSettings();
    let effectiveStatus: string = rawRequestedStatus;

    // Writers cannot self-approve a post to RELEASED on the live server
    if (
      user.role !== 'ADMIN' &&
      teamConfig.requireReviewForWriters &&
      effectiveStatus === 'RELEASED' &&
      existing.status !== 'RELEASED'
    ) {
      effectiveStatus = 'PENDING_REVIEW';
    }

    const now = new Date().toISOString();
    const publishedAt =
      effectiveStatus === 'RELEASED' && !existing.published_at ? now : existing.published_at;
    const submittedAt =
      effectiveStatus === 'PENDING_REVIEW' && existing.status !== 'PENDING_REVIEW'
        ? now
        : existing.submitted_at || null;
    const nextReviewNote =
      effectiveStatus === 'PENDING_REVIEW' && existing.status === 'REJECTED'
        ? null
        : existing.review_note || null;

    db.prepare(
      `UPDATE posts SET
        title = ?, cover_image = ?, status = ?, direction = ?, justify_paragraphs = ?,
        content_blocks = ?, raw_markdown = ?, submitted_at = ?, review_note = ?,
        updated_at = ?, published_at = ?
       WHERE id = ?`
    ).run(
      title,
      coverImage,
      effectiveStatus,
      direction,
      justifyParagraphs ? 1 : 0,
      contentBlocks ? JSON.stringify(contentBlocks) : existing.content_blocks,
      rawMarkdown,
      submittedAt,
      nextReviewNote,
      now,
      publishedAt,
      id
    );

    if (fields || tags || mediaAssetLinks) {
      savePostFieldsAndTags(id, fields, tags, mediaAssetLinks);
    }

    if (effectiveStatus === 'PENDING_REVIEW' && existing.status !== 'PENDING_REVIEW') {
      logAudit(
        user.userId,
        user.username,
        'POST_SUBMITTED_FOR_REVIEW',
        `ارسال رساله «${title}» به صف بررسی و تأیید سردبیر`
      );
    }

    syncPostFts(id);
    const updated = getHydratedPosts(true).find((p) => p.id === id);
    res.json({ post: updated });
  });

  app.delete('/api/posts/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const { id } = req.params;
    db.prepare('DELETE FROM posts WHERE id = ?').run(id);
    logAudit(user.userId, user.username, 'POST_DELETED', `Deleted post ${id}`);
    res.json({ ok: true });
  });

  // --- ADMIN MODERATION QUEUE & TEAM SERVER SECRET KEYS API ---
  app.get('/api/admin/team-keys', requireAuth, requireAdmin, (_req: Request, res: Response) => {
    res.json({ config: getTeamSettings() });
  });

  app.put('/api/admin/team-keys', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const adminUser = req.user!;
    const current = getTeamSettings();
    const nextAdminKey =
      typeof req.body.adminMasterKey === 'string' && req.body.adminMasterKey.trim().length >= 6
        ? req.body.adminMasterKey.trim()
        : current.adminMasterKey;
    const nextWriterKey =
      typeof req.body.writerInviteKey === 'string' && req.body.writerInviteKey.trim().length >= 6
        ? req.body.writerInviteKey.trim()
        : current.writerInviteKey;
    const nextRequireReview =
      typeof req.body.requireReviewForWriters === 'boolean'
        ? req.body.requireReviewForWriters
        : current.requireReviewForWriters;

    if (nextAdminKey === nextWriterKey) {
      res.status(400).json({
        error: 'کلید مادر مدیر ارشد و کلید دعوت نویسندگان نباید یکسان باشند.',
      });
      return;
    }

    const now = new Date().toISOString();
    const upsert = db.prepare(
      `INSERT INTO team_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    );
    upsert.run('admin_master_key', nextAdminKey, now);
    upsert.run('writer_invite_key', nextWriterKey, now);
    upsert.run('require_review_for_writers', nextRequireReview ? '1' : '0', now);

    logAudit(
      adminUser.userId,
      adminUser.username,
      'TEAM_KEYS_UPDATED',
      `به‌روزرسانی کلیدهای اتصال تیمی و تنظیمات صف بررسی (نیاز به تأیید سردبیر: ${nextRequireReview ? 'فعال' : 'غیرفعال'})`
    );

    res.json({ config: getTeamSettings() });
  });

  app.post('/api/admin/posts/:id/review', requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const adminUser = req.user!;
    const { id } = req.params;
    const { decision, reviewNote = '' } = req.body;
    const existing = db.prepare('SELECT * FROM posts WHERE id = ?').get(id) as PostRow | undefined;
    if (!existing) {
      res.status(404).json({ error: 'رساله مورد نظر یافت نشد.' });
      return;
    }

    const now = new Date().toISOString();
    const cleanNote = String(reviewNote || '').trim();

    if (decision === 'APPROVE') {
      const publishedAt = existing.published_at || now;
      db.prepare(
        `UPDATE posts SET
          status = 'RELEASED',
          review_note = ?,
          reviewed_by = ?,
          reviewed_at = ?,
          published_at = ?,
          updated_at = ?
         WHERE id = ?`
      ).run(
        cleanNote || null,
        adminUser.displayName || adminUser.username,
        now,
        publishedAt,
        now,
        id
      );

      logAudit(
        adminUser.userId,
        adminUser.username,
        'POST_APPROVED',
        `تأیید و انتشار عمومی رساله «${existing.title}»`
      );
    } else if (decision === 'REJECT') {
      db.prepare(
        `UPDATE posts SET
          status = 'REJECTED',
          review_note = ?,
          reviewed_by = ?,
          reviewed_at = ?,
          updated_at = ?
         WHERE id = ?`
      ).run(
        cleanNote || 'نیازمند بازبینی و تکمیل مستندات پیش از انتشار در سرور.',
        adminUser.displayName || adminUser.username,
        now,
        now,
        id
      );

      logAudit(
        adminUser.userId,
        adminUser.username,
        'POST_REJECTED',
        `رد رساله «${existing.title}» با یادداشت اصلاحی: ${cleanNote || 'بدون توضیح'}`
      );
    } else {
      res.status(400).json({ error: 'تصمیم نامعتبر است (APPROVE یا REJECT).' });
      return;
    }

    syncPostFts(id);
    const updated = getHydratedPosts(true).find((p) => p.id === id);
    res.json({ post: updated });
  });

  // --- OFFLINE-TO-SERVER TEAM CONNECTION, DUAL-KEY ROLE GATEKEEPER & SELECTIVE SYNC API ---
  function resolveRoleFromTeamSecretKey(secretKey: string): 'ADMIN' | 'EDITOR' | null {
    const clean = String(secretKey || '').trim();
    if (!clean) return null;
    const settings = getTeamSettings();
    if (clean === settings.adminMasterKey) return 'ADMIN';
    if (clean === settings.writerInviteKey) return 'EDITOR';
    return null;
  }

  app.use(
    createTeamSyncRoutes({
      resolveRoleFromTeamSecretKey,
      resolveAndEnsureVisitorCookieHash,
      mergeCookieIntoUserProfile,
      buildVisitorProfileResponse,
      savePostFieldsAndTags,
      getHydratedPosts,
    })
  );

  // --- CONCURRENCY DOCUMENT LOCKING API (Soft Lease Lock + Heartbeat + Force Takeover) ---
  app.post('/api/posts/:id/lock', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const { id } = req.params;
    const { force = false } = req.body;

    cleanupExpiredLocks();
    const existingLock = db.prepare('SELECT * FROM document_locks WHERE post_id = ?').get(id) as DocumentLockRow | undefined;

    if (existingLock && existingLock.user_id !== user.userId && !force) {
      res.status(423).json({
        acquired: false,
        lock: {
          postId: existingLock.post_id,
          userId: existingLock.user_id,
          username: existingLock.username,
          displayName: existingLock.display_name,
          acquiredAt: existingLock.acquired_at,
          expiresAt: existingLock.expires_at,
        },
      });
      return;
    }

    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 1000 * 60 * 2).toISOString(); // 2 minute rolling lease

    db.prepare(
      `INSERT INTO document_locks (post_id, user_id, username, display_name, acquired_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(post_id) DO UPDATE SET
         user_id = excluded.user_id,
         username = excluded.username,
         display_name = excluded.display_name,
         acquired_at = CASE WHEN document_locks.user_id = excluded.user_id THEN document_locks.acquired_at ELSE excluded.acquired_at END,
         expires_at = excluded.expires_at`
    ).run(id, user.userId, user.username, user.displayName, now, expiresAt);

    if (force && existingLock && existingLock.user_id !== user.userId) {
      logAudit(user.userId, user.username, 'LOCK_TAKEOVER', `Took over editing lock on ${id} from ${existingLock.username}`);
    }

    res.json({
      acquired: true,
      lock: {
        postId: id,
        userId: user.userId,
        username: user.username,
        displayName: user.displayName,
        acquiredAt: now,
        expiresAt,
      },
    });
  });

  app.delete('/api/posts/:id/lock', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const { id } = req.params;
    db.prepare('DELETE FROM document_locks WHERE post_id = ? AND user_id = ?').run(id, user.userId);
    res.json({ released: true });
  });

  // Simulate another editor locking a post (so single-user testers can test race-condition protection anytime!)
  app.post('/api/posts/:id/simulate-peer-lock', requireAuth, (req: Request, res: Response) => {
    const { id } = req.params;
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 1000 * 60 * 10).toISOString();
    db.prepare(
      `INSERT OR REPLACE INTO document_locks (post_id, user_id, username, display_name, acquired_at, expires_at)
       VALUES (?, 'usr-editor-02', 'elena', 'Elena Rostova', ?, ?)`
    ).run(id, now, expiresAt);
    res.json({
      lock: {
        postId: id,
        userId: 'usr-editor-02',
        username: 'elena',
        displayName: 'Elena Rostova',
        acquiredAt: now,
        expiresAt,
      },
    });
  });

  // --- MINIO OBJECT UPLOAD & SMART SHA-256 DEDUPLICATION API (/editor/files) ---
  app.get('/api/files', (req: Request, res: Response) => {
    const page = req.query.page ? Math.max(1, parseInt(String(req.query.page), 10) || 1) : null;
    const pageSize = req.query.pageSize ? Math.min(100, Math.max(1, parseInt(String(req.query.pageSize), 10) || 20)) : null;

    let assets: MediaAssetRow[];
    let totalFiles = 0;
    if (page !== null && pageSize !== null) {
      totalFiles = (db.prepare('SELECT COUNT(*) as count FROM media_assets').get() as CountRow).count;
      assets = db.prepare('SELECT * FROM media_assets ORDER BY created_at DESC LIMIT ? OFFSET ?').all(pageSize, (page - 1) * pageSize) as MediaAssetRow[];
    } else {
      assets = db.prepare('SELECT * FROM media_assets ORDER BY created_at DESC').all() as MediaAssetRow[];
      totalFiles = assets.length;
    }

    const assetIds = assets.map((a) => a.id);
    let links: PostMediaLinkJoinedRow[] = [];
    if (assetIds.length > 0) {
      const placeholders = assetIds.map(() => '?').join(',');
      links = db
        .prepare(
          `SELECT pml.*, p.title as post_title, p.slug as post_slug
           FROM post_media_links pml
           JOIN posts p ON pml.post_id = p.id
           WHERE pml.media_asset_id IN (${placeholders})`
        )
        .all(...assetIds) as PostMediaLinkJoinedRow[];
    }

    const responsePayload: Record<string, unknown> = {
      files: assets.map((a) => ({
        id: a.id,
        sha256Hash: a.sha256_hash,
        originalName: a.original_name,
        mimeType: a.mime_type,
        sizeBytes: a.size_bytes,
        storageKey: a.storage_key,
        publicUrl: a.public_url,
        uploadedBy: a.uploaded_by,
        createdAt: a.created_at,
        linkedPosts: links
          .filter((l) => l.media_asset_id === a.id)
          .map((l) => ({
            postId: l.post_id,
            postTitle: l.post_title,
            postSlug: l.post_slug,
            usageContext: l.usage_context,
          })),
      })),
    };

    if (page !== null && pageSize !== null) {
      responsePayload.pagination = {
        page,
        pageSize,
        total: totalFiles,
        totalPages: Math.ceil(totalFiles / pageSize) || 1,
      };
    }

    res.json(responsePayload);
  });

  // Binary streaming upload endpoint for large videos, images, audio, and Obsidian folder attachments
  app.post(
    '/api/files/upload-binary',
    requireAuth,
    express.raw({ type: '*/*', limit: '500mb' }),
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.user!;
      const rawName = req.headers['x-file-name']
        ? decodeURIComponent(String(req.headers['x-file-name']))
        : `upload-${Date.now()}`;
      const mimeType = req.headers['x-mime-type']
        ? String(req.headers['x-mime-type'])
        : 'application/octet-stream';
      const postId = req.headers['x-post-id'] ? String(req.headers['x-post-id']) : undefined;
      const usageContext = req.headers['x-usage-context']
        ? String(req.headers['x-usage-context'])
        : 'attachment';

      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
      if (buffer.byteLength === 0) {
        res.status(400).json({ error: 'Uploaded binary file is empty.' });
        return;
      }

      const sha256Hash = crypto.createHash('sha256').update(buffer).digest('hex');

      let asset = db.prepare('SELECT * FROM media_assets WHERE sha256_hash = ?').get(sha256Hash) as MediaAssetRow | undefined;
      let deduplicated = false;

      if (asset) {
        deduplicated = true;
      } else {
        const ext = path.extname(rawName) || '';
        const base = path.basename(rawName, ext).replace(/[^a-zA-Z0-9._-]/g, '_') || 'media';
        const safeExt = ext.replace(/[^a-zA-Z0-9.]/g, '');
        const filename = `${sha256Hash.slice(0, 16)}-${base}${safeExt}`;
        const filePath = path.join(MINIO_BUCKET_DIR, filename);
        fs.writeFileSync(filePath, buffer);

        const id = `ast-${crypto.randomUUID().slice(0, 8)}`;
        const storageKey = `folio-media-vault/${filename}`;
        const publicUrl = `/api/minio/folio-media-vault/${filename}`;
        const now = new Date().toISOString();

        db.prepare(
          `INSERT INTO media_assets (id, sha256_hash, original_name, mime_type, size_bytes, storage_key, public_url, uploaded_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(id, sha256Hash, rawName, mimeType, buffer.byteLength, storageKey, publicUrl, user.username, now);

        asset = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(id) as MediaAssetRow | undefined;
      }

      if (!asset) {
        res.status(500).json({ error: 'Failed to persist uploaded asset.' });
        return;
      }

      if (postId) {
        db.prepare(
          `INSERT OR IGNORE INTO post_media_links (id, post_id, media_asset_id, usage_context)
           VALUES (?, ?, ?, ?)`
        ).run(`lnk-${crypto.randomUUID().slice(0, 8)}`, postId, asset.id, usageContext);
      }

      res.json({
        deduplicated,
        asset: {
          id: asset.id,
          sha256Hash: asset.sha256_hash,
          originalName: asset.original_name,
          mimeType: asset.mime_type,
          sizeBytes: asset.size_bytes,
          storageKey: asset.storage_key,
          publicUrl: asset.public_url,
          uploadedBy: asset.uploaded_by,
          createdAt: asset.created_at,
        },
      });
    }
  );

  app.post('/api/files/upload', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const { originalName, mimeType = 'image/jpeg', base64Data, postId, usageContext = 'attachment' } = req.body;

    if (!originalName || !base64Data) {
      res.status(400).json({ error: 'originalName and base64Data are required.' });
      return;
    }

    const cleanBase64 = String(base64Data).replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    const sha256Hash = crypto.createHash('sha256').update(buffer).digest('hex');

    // Smart Deduplication Check by SHA-256 Content Digest
    let asset = db.prepare('SELECT * FROM media_assets WHERE sha256_hash = ?').get(sha256Hash) as MediaAssetRow | undefined;
    let deduplicated = false;

    if (asset) {
      deduplicated = true;
    } else {
      const safeName = String(originalName).replace(/[^a-zA-Z0-9._-]/g, '_');
      const filename = `${sha256Hash.slice(0, 16)}-${safeName}`;
      const filePath = path.join(MINIO_BUCKET_DIR, filename);
      fs.writeFileSync(filePath, buffer);

      const id = `ast-${crypto.randomUUID().slice(0, 8)}`;
      const storageKey = `folio-media-vault/${filename}`;
      const publicUrl = `/api/minio/folio-media-vault/${filename}`;
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO media_assets (id, sha256_hash, original_name, mime_type, size_bytes, storage_key, public_url, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(id, sha256Hash, originalName, mimeType, buffer.byteLength, storageKey, publicUrl, user.username, now);

      asset = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(id) as MediaAssetRow | undefined;
    }

    if (!asset) {
      res.status(500).json({ error: 'Failed to persist uploaded asset.' });
      return;
    }

    if (postId) {
      db.prepare(
        `INSERT OR IGNORE INTO post_media_links (id, post_id, media_asset_id, usage_context)
         VALUES (?, ?, ?, ?)`
      ).run(`lnk-${crypto.randomUUID().slice(0, 8)}`, postId, asset.id, usageContext);
    }

    res.json({
      deduplicated,
      asset: {
        id: asset.id,
        sha256Hash: asset.sha256_hash,
        originalName: asset.original_name,
        mimeType: asset.mime_type,
        sizeBytes: asset.size_bytes,
        storageKey: asset.storage_key,
        publicUrl: asset.public_url,
        uploadedBy: asset.uploaded_by,
        createdAt: asset.created_at,
      },
    });
  });

  // ==========================================================================
  // VISITOR COOKIE PROFILE, PERSONALIZED AFFINITY, READER NOTES & MERGE API
  // ==========================================================================
  function ensureVisitorProfileExists(hash: string, userId?: string | null) {
    const now = new Date().toISOString();
    const existing = db
      .prepare('SELECT cookie_hash, user_id FROM visitor_profiles WHERE cookie_hash = ?')
      .get(hash) as { cookie_hash: string; user_id?: string | null } | undefined;

    if (!existing) {
      db.prepare(
        `INSERT INTO visitor_profiles (cookie_hash, consent_accepted, consent_accepted_at, preferences_json, tag_affinity_json, first_seen_at, last_seen_at, user_id)
         VALUES (?, 0, NULL, '{}', '{}', ?, ?, ?)`
      ).run(hash, now, now, userId || null);
    } else {
      db.prepare(
        'UPDATE visitor_profiles SET last_seen_at = ?, user_id = COALESCE(?, user_id) WHERE cookie_hash = ?'
      ).run(now, userId || null, hash);
    }
  }

  function mergeCookieIntoUserProfile(
    sourceHash: string,
    userId: string,
    req: Request,
    res: Response
  ): string {
    ensureVisitorProfileExists(sourceHash);

    const userRow = db
      .prepare('SELECT id, username, display_name, linked_cookie_hash FROM users WHERE id = ?')
      .get(userId) as { id: string; username: string; display_name: string; linked_cookie_hash?: string | null } | undefined;

    if (!userRow) return sourceHash;

    let canonicalHash =
      userRow.linked_cookie_hash && /^fl_[a-f0-9]{12,32}$/i.test(userRow.linked_cookie_hash)
        ? userRow.linked_cookie_hash
        : sourceHash;

    ensureVisitorProfileExists(canonicalHash, userId);

    if (userRow.linked_cookie_hash !== canonicalHash) {
      db.prepare('UPDATE users SET linked_cookie_hash = ? WHERE id = ?').run(canonicalHash, userId);
    }

    const now = new Date().toISOString();

    if (sourceHash !== canonicalHash) {
      const sourceProf = db
        .prepare('SELECT * FROM visitor_profiles WHERE cookie_hash = ?')
        .get(sourceHash) as VisitorProfileRow | undefined;
      const canonProf = db
        .prepare('SELECT * FROM visitor_profiles WHERE cookie_hash = ?')
        .get(canonicalHash) as VisitorProfileRow | undefined;

      if (sourceProf && canonProf) {
        let sPrefs: VisitorPreferences = {};
        let cPrefs: VisitorPreferences = {};
        let sAff: Record<string, number> = {};
        let cAff: Record<string, number> = {};
        try {
          sPrefs = JSON.parse(sourceProf.preferences_json || '{}');
        } catch {
          sPrefs = {};
        }
        try {
          cPrefs = JSON.parse(canonProf.preferences_json || '{}');
        } catch {
          cPrefs = {};
        }
        try {
          sAff = JSON.parse(sourceProf.tag_affinity_json || '{}');
        } catch {
          sAff = {};
        }
        try {
          cAff = JSON.parse(canonProf.tag_affinity_json || '{}');
        } catch {
          cAff = {};
        }

        const mergedPrefs = { ...cPrefs, ...sPrefs };
        const mergedAff: Record<string, number> = { ...cAff };
        for (const [tag, val] of Object.entries(sAff)) {
          mergedAff[tag] = Number(((mergedAff[tag] || 0) + (Number(val) || 0)).toFixed(1));
        }

        const mergedConsent =
          sourceProf.consent_accepted || canonProf.consent_accepted ? 1 : 0;
        const mergedConsentAt =
          canonProf.consent_accepted_at || sourceProf.consent_accepted_at || (mergedConsent ? now : null);

        db.prepare(
          `UPDATE visitor_profiles
           SET consent_accepted = ?, consent_accepted_at = ?, preferences_json = ?, tag_affinity_json = ?, user_id = ?, last_seen_at = ?
           WHERE cookie_hash = ?`
        ).run(
          mergedConsent,
          mergedConsentAt,
          JSON.stringify(mergedPrefs),
          JSON.stringify(mergedAff),
          userId,
          now,
          canonicalHash
        );
      }

      // Merge visitor_reading_history rows from sourceHash into canonicalHash
      const sourceHistRows = db
        .prepare('SELECT * FROM visitor_reading_history WHERE cookie_hash = ?')
        .all(sourceHash) as VisitorReadingHistoryRow[];

      for (const sh of sourceHistRows) {
        const ch = db
          .prepare('SELECT * FROM visitor_reading_history WHERE cookie_hash = ? AND post_id = ?')
          .get(canonicalHash, sh.post_id) as VisitorReadingHistoryRow | undefined;

        if (!ch) {
          db.prepare(
            `INSERT INTO visitor_reading_history (cookie_hash, post_id, view_count, total_dwell_seconds, max_scroll_pct, last_scroll_pct, is_liked, is_read_later, read_later_added_at, first_read_at, last_read_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            canonicalHash,
            sh.post_id,
            sh.view_count,
            sh.total_dwell_seconds,
            sh.max_scroll_pct,
            sh.last_scroll_pct ?? sh.max_scroll_pct ?? 0,
            sh.is_liked,
            sh.is_read_later ?? 0,
            sh.read_later_added_at || null,
            sh.first_read_at,
            sh.last_read_at
          );
        } else {
          db.prepare(
            `UPDATE visitor_reading_history
             SET view_count = ?,
                 total_dwell_seconds = ?,
                 max_scroll_pct = ?,
                 last_scroll_pct = ?,
                 is_liked = ?,
                 is_read_later = ?,
                 read_later_added_at = COALESCE(?, read_later_added_at),
                 first_read_at = ?,
                 last_read_at = ?
             WHERE cookie_hash = ? AND post_id = ?`
          ).run(
            ch.view_count + sh.view_count,
            ch.total_dwell_seconds + sh.total_dwell_seconds,
            Math.max(ch.max_scroll_pct, sh.max_scroll_pct),
            sh.last_read_at >= ch.last_read_at
              ? (sh.last_scroll_pct ?? sh.max_scroll_pct ?? 0)
              : (ch.last_scroll_pct ?? ch.max_scroll_pct ?? 0),
            Math.max(ch.is_liked, sh.is_liked),
            Math.max(ch.is_read_later ?? 0, sh.is_read_later ?? 0),
            sh.read_later_added_at || ch.read_later_added_at || null,
            ch.first_read_at < sh.first_read_at ? ch.first_read_at : sh.first_read_at,
            ch.last_read_at > sh.last_read_at ? ch.last_read_at : sh.last_read_at,
            canonicalHash,
            sh.post_id
          );
        }
      }

      db.prepare('DELETE FROM visitor_reading_history WHERE cookie_hash = ?').run(sourceHash);
      db.prepare('UPDATE reader_notes SET cookie_hash = ?, user_id = ? WHERE cookie_hash = ?').run(
        canonicalHash,
        userId,
        sourceHash
      );
      db.prepare('UPDATE visitor_events SET cookie_hash = ? WHERE cookie_hash = ?').run(
        canonicalHash,
        sourceHash
      );
    }

    // Ensure all notes belonging to this cookie or user have both canonicalHash and userId
    db.prepare(
      'UPDATE reader_notes SET cookie_hash = ?, user_id = ? WHERE cookie_hash = ? OR user_id = ?'
    ).run(canonicalHash, userId, canonicalHash, userId);

    db.prepare(
      `INSERT INTO visitor_events (id, cookie_hash, category, action, target_id, metadata_json, created_at)
       VALUES (?, ?, 'FEATURE_USE', 'cookie_profile_merged', ?, ?, ?)`
    ).run(
      `evt-${crypto.randomUUID().slice(0, 8)}`,
      canonicalHash,
      userId,
      JSON.stringify({ sourceHash, canonicalHash, username: userRow.username }),
      now
    );

    const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.cookie('folio_visitor_id', canonicalHash, {
      httpOnly: false,
      sameSite: isSecure ? 'none' : 'lax',
      secure: isSecure,
      path: '/',
      maxAge: 1000 * 60 * 60 * 24 * 365,
    });

    return canonicalHash;
  }

  function resolveAndEnsureVisitorCookieHash(req: AuthenticatedRequest, res: Response): string {
    const rawHeader = req.headers['x-folio-visitor-id'];
    const headerHash = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    const cookieHash = req.cookies?.folio_visitor_id;

    let hash =
      (headerHash && /^fl_[a-f0-9]{12,32}$/i.test(headerHash) ? headerHash : null) ||
      (cookieHash && /^fl_[a-f0-9]{12,32}$/i.test(cookieHash) ? cookieHash : null);

    if (!hash) {
      hash = `fl_${crypto.randomBytes(8).toString('hex')}`;
    }

    const sessionUser = req.user ?? null;
    if (sessionUser?.userId) {
      const userRow = db
        .prepare('SELECT id, linked_cookie_hash FROM users WHERE id = ?')
        .get(sessionUser.userId) as { id: string; linked_cookie_hash?: string | null } | undefined;

      if (userRow) {
        if (userRow.linked_cookie_hash && userRow.linked_cookie_hash !== hash) {
          hash = mergeCookieIntoUserProfile(hash, userRow.id, req, res);
          return hash;
        } else if (!userRow.linked_cookie_hash) {
          db.prepare('UPDATE users SET linked_cookie_hash = ? WHERE id = ?').run(hash, userRow.id);
        }
      }
    }

    const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.cookie('folio_visitor_id', hash, {
      httpOnly: false,
      sameSite: isSecure ? 'none' : 'lax',
      secure: isSecure,
      path: '/',
      maxAge: 1000 * 60 * 60 * 24 * 365, // 1 year
    });

    ensureVisitorProfileExists(hash, sessionUser?.userId || null);

    return hash;
  }

  function applyLikeForCookieHash(hash: string, postId: string, forceLikeOn?: boolean): boolean {
    const postExists = db.prepare('SELECT id FROM posts WHERE id = ?').get(postId);
    if (!postExists) return false;

    const now = new Date().toISOString();
    const existingHist = db
      .prepare('SELECT * FROM visitor_reading_history WHERE cookie_hash = ? AND post_id = ?')
      .get(hash, postId) as VisitorReadingHistoryRow | undefined;

    const nextLiked =
      forceLikeOn === true ? 1 : existingHist ? (existingHist.is_liked ? 0 : 1) : 1;

    if (!existingHist) {
      db.prepare(
        `INSERT INTO visitor_reading_history (cookie_hash, post_id, view_count, total_dwell_seconds, max_scroll_pct, is_liked, first_read_at, last_read_at)
         VALUES (?, ?, 1, 0, 0, ?, ?, ?)`
      ).run(hash, postId, nextLiked, now, now);
    } else {
      db.prepare(
        `UPDATE visitor_reading_history SET is_liked = ?, last_read_at = ? WHERE cookie_hash = ? AND post_id = ?`
      ).run(nextLiked, now, hash, postId);
    }

    const postTags = db
      .prepare(
        `SELECT t.name FROM post_tags pt JOIN tags t ON pt.tag_id = t.id WHERE pt.post_id = ?`
      )
      .all(postId) as { name: string }[];

    const profRow = db
      .prepare('SELECT tag_affinity_json FROM visitor_profiles WHERE cookie_hash = ?')
      .get(hash) as Pick<VisitorProfileRow, 'tag_affinity_json'> | undefined;
    let affinity: Record<string, number> = {};
    try {
      affinity = JSON.parse(profRow?.tag_affinity_json || '{}');
    } catch {
      affinity = {};
    }

    for (const pt of postTags) {
      const delta = nextLiked ? 4.5 : -3.0;
      affinity[pt.name] = Math.max(0, Number(((affinity[pt.name] || 0) + delta).toFixed(1)));
    }

    db.prepare(
      `UPDATE visitor_profiles SET tag_affinity_json = ?, last_seen_at = ? WHERE cookie_hash = ?`
    ).run(JSON.stringify(affinity), now, hash);

    db.prepare(
      `INSERT INTO visitor_events (id, cookie_hash, category, action, target_id, metadata_json, created_at)
       VALUES (?, ?, 'POST_ENGAGEMENT', 'post_like_toggle', ?, ?, ?)`
    ).run(
      `evt-${crypto.randomUUID().slice(0, 8)}`,
      hash,
      postId,
      JSON.stringify({ liked: Boolean(nextLiked) }),
      now
    );

    return Boolean(nextLiked);
  }

  function applyReadLaterForCookieHash(hash: string, postId: string, forceOn?: boolean): boolean {
    const postExists = db.prepare('SELECT id FROM posts WHERE id = ?').get(postId);
    if (!postExists) return false;

    const now = new Date().toISOString();
    const existingHist = db
      .prepare('SELECT * FROM visitor_reading_history WHERE cookie_hash = ? AND post_id = ?')
      .get(hash, postId) as VisitorReadingHistoryRow | undefined;

    const nextReadLater =
      forceOn === true ? 1 : existingHist ? (existingHist.is_read_later ? 0 : 1) : 1;

    if (!existingHist) {
      db.prepare(
        `INSERT INTO visitor_reading_history (cookie_hash, post_id, view_count, total_dwell_seconds, max_scroll_pct, last_scroll_pct, is_liked, is_read_later, read_later_added_at, first_read_at, last_read_at)
         VALUES (?, ?, 0, 0, 0, 0, 0, ?, ?, ?, ?)`
      ).run(hash, postId, nextReadLater, nextReadLater ? now : null, now, now);
    } else {
      db.prepare(
        `UPDATE visitor_reading_history
         SET is_read_later = ?,
             read_later_added_at = ?
         WHERE cookie_hash = ? AND post_id = ?`
      ).run(nextReadLater, nextReadLater ? now : null, hash, postId);
    }

    const postTags = db
      .prepare(
        `SELECT t.name FROM post_tags pt JOIN tags t ON pt.tag_id = t.id WHERE pt.post_id = ?`
      )
      .all(postId) as { name: string }[];

    const profRow = db
      .prepare('SELECT tag_affinity_json FROM visitor_profiles WHERE cookie_hash = ?')
      .get(hash) as Pick<VisitorProfileRow, 'tag_affinity_json'> | undefined;
    let affinity: Record<string, number> = {};
    try {
      affinity = JSON.parse(profRow?.tag_affinity_json || '{}');
    } catch {
      affinity = {};
    }

    for (const pt of postTags) {
      const delta = nextReadLater ? 2.5 : -1.5;
      affinity[pt.name] = Math.max(0, Number(((affinity[pt.name] || 0) + delta).toFixed(1)));
    }

    db.prepare(
      `UPDATE visitor_profiles SET tag_affinity_json = ?, last_seen_at = ? WHERE cookie_hash = ?`
    ).run(JSON.stringify(affinity), now, hash);

    db.prepare(
      `INSERT INTO visitor_events (id, cookie_hash, category, action, target_id, metadata_json, created_at)
       VALUES (?, ?, 'POST_ENGAGEMENT', 'post_read_later_toggle', ?, ?, ?)`
    ).run(
      `evt-${crypto.randomUUID().slice(0, 8)}`,
      hash,
      postId,
      JSON.stringify({ readLater: Boolean(nextReadLater) }),
      now
    );

    return Boolean(nextReadLater);
  }

  function buildVisitorProfileResponse(cookieHash: string): VisitorProfile {
    const row = db
      .prepare('SELECT * FROM visitor_profiles WHERE cookie_hash = ?')
      .get(cookieHash) as VisitorProfileRow | undefined;

    let linkedUser: { id: string; username: string; display_name: string } | undefined;
    if (row?.user_id) {
      linkedUser = db
        .prepare('SELECT id, username, display_name FROM users WHERE id = ?')
        .get(row.user_id) as { id: string; username: string; display_name: string } | undefined;
    }
    if (!linkedUser) {
      linkedUser = db
        .prepare('SELECT id, username, display_name FROM users WHERE linked_cookie_hash = ?')
        .get(cookieHash) as { id: string; username: string; display_name: string } | undefined;
    }

    const historyRows = db
      .prepare(
        `SELECT * FROM visitor_reading_history
         WHERE cookie_hash = ?
         ORDER BY last_read_at DESC`
      )
      .all(cookieHash) as VisitorReadingHistoryRow[];

    const likeCountsRows = db
      .prepare(
        `SELECT post_id, COUNT(*) as c
         FROM visitor_reading_history
         WHERE is_liked = 1
         GROUP BY post_id`
      )
      .all() as { post_id: string; c: number }[];

    const postLikeCounts: Record<string, number> = {};
    for (const lr of likeCountsRows) {
      postLikeCounts[lr.post_id] = lr.c;
    }

    const notesRows = db
      .prepare(
        `SELECT rn.*, p.title as post_title
         FROM reader_notes rn
         LEFT JOIN posts p ON rn.post_id = p.id
         WHERE rn.cookie_hash = ? OR (rn.user_id IS NOT NULL AND rn.user_id = ?)
         ORDER BY rn.created_at DESC`
      )
      .all(cookieHash, linkedUser?.id || '') as ReaderNoteRow[];

    const notes = notesRows.map((n) => ({
      id: n.id,
      cookieHash: n.cookie_hash,
      userId: n.user_id || null,
      postId: n.post_id,
      postTitle: n.post_title || '',
      selectedText: n.selected_text,
      noteText: n.note_text || '',
      color: (n.color || 'amber') as 'amber' | 'terracotta' | 'sage' | 'indigo',
      createdAt: n.created_at,
      updatedAt: n.updated_at,
    }));

    let preferences = {};
    let tagAffinity: Record<string, number> = {};
    try {
      preferences = JSON.parse(row?.preferences_json || '{}');
    } catch {
      preferences = {};
    }
    try {
      tagAffinity = JSON.parse(row?.tag_affinity_json || '{}');
    } catch {
      tagAffinity = {};
    }

    const readingHistory = historyRows.map((h) => ({
      postId: h.post_id,
      viewCount: h.view_count,
      totalDwellSeconds: h.total_dwell_seconds,
      maxScrollPct: h.max_scroll_pct,
      lastScrollPct: h.last_scroll_pct ?? h.max_scroll_pct ?? 0,
      isLiked: Boolean(h.is_liked),
      isReadLater: Boolean(h.is_read_later),
      readLaterAddedAt: h.read_later_added_at || null,
      firstReadAt: h.first_read_at,
      lastReadAt: h.last_read_at,
    }));

    const likedPostIds = readingHistory.filter((h) => h.isLiked).map((h) => h.postId);
    const readLaterPostIds = readingHistory
      .filter((h) => h.isReadLater)
      .sort((a, b) =>
        String(b.readLaterAddedAt || b.lastReadAt).localeCompare(
          String(a.readLaterAddedAt || a.lastReadAt)
        )
      )
      .map((h) => h.postId);

    return {
      cookieHash,
      consentAccepted: Boolean(row?.consent_accepted),
      consentAcceptedAt: row?.consent_accepted_at || null,
      preferences,
      tagAffinity,
      readingHistory,
      likedPostIds,
      readLaterPostIds,
      postLikeCounts,
      notes,
      linkedUserId: linkedUser?.id || null,
      linkedUsername: linkedUser?.username || null,
      linkedDisplayName: linkedUser?.display_name || null,
      firstSeenAt: row?.first_seen_at || new Date().toISOString(),
      lastSeenAt: row?.last_seen_at || new Date().toISOString(),
    };
  }

  app.get('/api/visitor/profile', (req: Request, res: Response) => {
    const hash = resolveAndEnsureVisitorCookieHash(req, res);
    res.json({ profile: buildVisitorProfileResponse(hash) });
  });

  app.post('/api/visitor/consent', (req: Request, res: Response) => {
    const hash = resolveAndEnsureVisitorCookieHash(req, res);
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE visitor_profiles
       SET consent_accepted = 1, consent_accepted_at = COALESCE(consent_accepted_at, ?), last_seen_at = ?
       WHERE cookie_hash = ?`
    ).run(now, now, hash);

    db.prepare(
      `INSERT INTO visitor_events (id, cookie_hash, category, action, target_id, metadata_json, created_at)
       VALUES (?, ?, 'FEATURE_USE', 'cookie_consent_ok', NULL, ?, ?)`
    ).run(`evt-${crypto.randomUUID().slice(0, 8)}`, hash, JSON.stringify({ banner: 'bottom_persistent' }), now);

    res.json({ profile: buildVisitorProfileResponse(hash) });
  });

  app.patch('/api/visitor/preferences', (req: Request, res: Response) => {
    const hash = resolveAndEnsureVisitorCookieHash(req, res);
    const row = db
      .prepare('SELECT preferences_json FROM visitor_profiles WHERE cookie_hash = ?')
      .get(hash) as Pick<VisitorProfileRow, 'preferences_json'> | undefined;

    let currentPrefs: VisitorPreferences = {};
    try {
      currentPrefs = JSON.parse(row?.preferences_json || '{}');
    } catch {
      currentPrefs = {};
    }

    const incoming = req.body?.preferences || req.body || {};
    const nextPrefs = {
      ...currentPrefs,
      ...(incoming.darkMode !== undefined ? { darkMode: Boolean(incoming.darkMode) } : {}),
      ...(incoming.readerDirection !== undefined
        ? { readerDirection: incoming.readerDirection }
        : {}),
      ...(incoming.readerJustify !== undefined
        ? { readerJustify: Boolean(incoming.readerJustify) }
        : {}),
      ...(incoming.preferredSort !== undefined ? { preferredSort: incoming.preferredSort } : {}),
    };

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE visitor_profiles SET preferences_json = ?, last_seen_at = ? WHERE cookie_hash = ?`
    ).run(JSON.stringify(nextPrefs), now, hash);

    db.prepare(
      `INSERT INTO visitor_events (id, cookie_hash, category, action, target_id, metadata_json, created_at)
       VALUES (?, ?, 'FEATURE_USE', 'reader_preference_change', NULL, ?, ?)`
    ).run(`evt-${crypto.randomUUID().slice(0, 8)}`, hash, JSON.stringify(incoming), now);

    res.json({ profile: buildVisitorProfileResponse(hash) });
  });

  app.post('/api/visitor/like', (req: Request, res: Response) => {
    const hash = resolveAndEnsureVisitorCookieHash(req, res);
    const { postId } = req.body || {};
    if (!postId) {
      res.status(400).json({ error: 'postId is required' });
      return;
    }

    const postExists = db.prepare('SELECT id FROM posts WHERE id = ?').get(postId);
    if (!postExists) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }

    const isLiked = applyLikeForCookieHash(hash, postId);
    res.json({ profile: buildVisitorProfileResponse(hash), isLiked });
  });

  app.post('/api/visitor/read-later', (req: Request, res: Response) => {
    const hash = resolveAndEnsureVisitorCookieHash(req, res);
    const { postId } = req.body || {};
    if (!postId) {
      res.status(400).json({ error: 'postId is required' });
      return;
    }

    const postExists = db.prepare('SELECT id FROM posts WHERE id = ?').get(postId);
    if (!postExists) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }

    const isReadLater = applyReadLaterForCookieHash(hash, postId);
    res.json({ profile: buildVisitorProfileResponse(hash), isReadLater });
  });

  // --- READER HIGHLIGHTS & HAND-WRITTEN NOTES API ---
  app.post('/api/visitor/notes', (req: AuthenticatedRequest, res: Response) => {
    const hash = resolveAndEnsureVisitorCookieHash(req, res);
    const sessionUser = req.user ?? null;
    const { postId, selectedText, noteText = '', color = 'amber' } = req.body || {};

    if (!postId || !selectedText || String(selectedText).trim().length < 2) {
      res.status(400).json({ error: 'متن انتخاب‌شده برای هایلایت معتبر نیست.' });
      return;
    }

    const postExists = db.prepare('SELECT id FROM posts WHERE id = ?').get(postId);
    if (!postExists) {
      res.status(404).json({ error: 'رساله مورد نظر یافت نشد.' });
      return;
    }

    const cleanSelected = String(selectedText).trim().slice(0, 1200);
    const cleanNote = String(noteText || '').trim().slice(0, 2000);
    const validColor = ['amber', 'terracotta', 'sage', 'indigo'].includes(color) ? color : 'amber';
    const now = new Date().toISOString();

    // Check if an identical highlight already exists on this post for this reader
    const existingNote = db
      .prepare(
        `SELECT * FROM reader_notes
         WHERE cookie_hash = ? AND post_id = ? AND selected_text = ?`
      )
      .get(hash, postId, cleanSelected) as ReaderNoteRow | undefined;

    let noteId: string;
    if (existingNote) {
      noteId = existingNote.id;
      const mergedNoteText = cleanNote || existingNote.note_text || '';
      db.prepare(
        `UPDATE reader_notes
         SET note_text = ?, color = ?, user_id = COALESCE(?, user_id), updated_at = ?
         WHERE id = ?`
      ).run(mergedNoteText, validColor, sessionUser?.userId || null, now, noteId);
    } else {
      noteId = `rnote-${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(
        `INSERT INTO reader_notes (id, cookie_hash, user_id, post_id, selected_text, note_text, color, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        noteId,
        hash,
        sessionUser?.userId || null,
        postId,
        cleanSelected,
        cleanNote,
        validColor,
        now,
        now
      );
    }

    // Boost tag affinity slightly when a reader highlights or annotates a post
    const postTags = db
      .prepare(
        `SELECT t.name FROM post_tags pt JOIN tags t ON pt.tag_id = t.id WHERE pt.post_id = ?`
      )
      .all(postId) as { name: string }[];
    if (postTags.length > 0) {
      const profRow = db
        .prepare('SELECT tag_affinity_json FROM visitor_profiles WHERE cookie_hash = ?')
        .get(hash) as Pick<VisitorProfileRow, 'tag_affinity_json'> | undefined;
      let affinity: Record<string, number> = {};
      try {
        affinity = JSON.parse(profRow?.tag_affinity_json || '{}');
      } catch {
        affinity = {};
      }
      for (const pt of postTags) {
        affinity[pt.name] = Number(((affinity[pt.name] || 0) + (cleanNote ? 2.5 : 1.5)).toFixed(1));
      }
      db.prepare(
        `UPDATE visitor_profiles SET tag_affinity_json = ?, last_seen_at = ? WHERE cookie_hash = ?`
      ).run(JSON.stringify(affinity), now, hash);
    }

    db.prepare(
      `INSERT INTO visitor_events (id, cookie_hash, category, action, target_id, metadata_json, created_at)
       VALUES (?, ?, 'FEATURE_USE', 'reader_note_create', ?, ?, ?)`
    ).run(
      `evt-${crypto.randomUUID().slice(0, 8)}`,
      hash,
      postId,
      JSON.stringify({ hasHandwrittenNote: Boolean(cleanNote), length: cleanSelected.length }),
      now
    );

    res.status(201).json({
      noteId,
      profile: buildVisitorProfileResponse(hash),
    });
  });

  app.patch('/api/visitor/notes/:id', (req: Request, res: Response) => {
    const hash = resolveAndEnsureVisitorCookieHash(req, res);
    const { id } = req.params;
    const { noteText, color } = req.body || {};

    const existing = db
      .prepare('SELECT * FROM reader_notes WHERE id = ? AND cookie_hash = ?')
      .get(id, hash) as ReaderNoteRow | undefined;
    if (!existing) {
      res.status(404).json({ error: 'یادداشت یافت نشد.' });
      return;
    }

    const nextNoteText =
      noteText !== undefined ? String(noteText).trim().slice(0, 2000) : existing.note_text;
    const nextColor =
      color && ['amber', 'terracotta', 'sage', 'indigo'].includes(color) ? color : existing.color;
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE reader_notes SET note_text = ?, color = ?, updated_at = ? WHERE id = ?`
    ).run(nextNoteText, nextColor, now, id);

    res.json({ profile: buildVisitorProfileResponse(hash) });
  });

  app.delete('/api/visitor/notes/:id', (req: Request, res: Response) => {
    const hash = resolveAndEnsureVisitorCookieHash(req, res);
    const { id } = req.params;
    db.prepare('DELETE FROM reader_notes WHERE id = ? AND cookie_hash = ?').run(id, hash);
    res.json({ profile: buildVisitorProfileResponse(hash) });
  });

  app.post('/api/visitor/reading-progress', (req: Request, res: Response) => {
    const hash = resolveAndEnsureVisitorCookieHash(req, res);
    const { postId, dwellSecondsDelta = 0, scrollPct = 0, incrementView = false } = req.body || {};
    if (!postId) {
      res.status(400).json({ error: 'postId is required' });
      return;
    }

    const postExists = db.prepare('SELECT id FROM posts WHERE id = ?').get(postId);
    if (!postExists) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }

    const now = new Date().toISOString();
    const existing = db
      .prepare('SELECT * FROM visitor_reading_history WHERE cookie_hash = ? AND post_id = ?')
      .get(hash, postId) as VisitorReadingHistoryRow | undefined;

    const cleanDwell = Math.max(0, Math.min(600, Math.round(Number(dwellSecondsDelta) || 0)));
    const cleanScroll = Math.max(0, Math.min(100, Math.round(Number(scrollPct) || 0)));

    if (!existing) {
      db.prepare(
        `INSERT INTO visitor_reading_history (cookie_hash, post_id, view_count, total_dwell_seconds, max_scroll_pct, last_scroll_pct, is_liked, is_read_later, first_read_at, last_read_at)
         VALUES (?, ?, 1, ?, ?, ?, 0, 0, ?, ?)`
      ).run(hash, postId, cleanDwell, cleanScroll, cleanScroll, now, now);
    } else {
      const nextViews = existing.view_count + (incrementView ? 1 : 0);
      const nextDwell = existing.total_dwell_seconds + cleanDwell;
      const nextScroll = Math.max(existing.max_scroll_pct, cleanScroll);
      const nextLastScroll =
        cleanScroll > 0
          ? cleanScroll
          : existing.last_scroll_pct || existing.max_scroll_pct || 0;
      db.prepare(
        `UPDATE visitor_reading_history
         SET view_count = ?, total_dwell_seconds = ?, max_scroll_pct = ?, last_scroll_pct = ?, last_read_at = ?
         WHERE cookie_hash = ? AND post_id = ?`
      ).run(nextViews, nextDwell, nextScroll, nextLastScroll, now, hash, postId);
    }

    // Boost tag affinity based on reading engagement
    const postTags = db
      .prepare(
        `SELECT t.name FROM post_tags pt JOIN tags t ON pt.tag_id = t.id WHERE pt.post_id = ?`
      )
      .all(postId) as { name: string }[];

    if (postTags.length > 0 && (incrementView || cleanDwell >= 5 || cleanScroll >= 30)) {
      const profRow = db
        .prepare('SELECT tag_affinity_json FROM visitor_profiles WHERE cookie_hash = ?')
        .get(hash) as Pick<VisitorProfileRow, 'tag_affinity_json'> | undefined;
      let affinity: Record<string, number> = {};
      try {
        affinity = JSON.parse(profRow?.tag_affinity_json || '{}');
      } catch {
        affinity = {};
      }
      const boost = (incrementView ? 1.5 : 0) + (cleanDwell >= 10 ? 1.0 : 0.3) + (cleanScroll >= 60 ? 1.2 : 0);
      for (const pt of postTags) {
        affinity[pt.name] = Number(((affinity[pt.name] || 0) + boost).toFixed(1));
      }
      db.prepare(
        `UPDATE visitor_profiles SET tag_affinity_json = ?, last_seen_at = ? WHERE cookie_hash = ?`
      ).run(JSON.stringify(affinity), now, hash);
    }

    if (incrementView) {
      db.prepare(
        `INSERT INTO visitor_events (id, cookie_hash, category, action, target_id, metadata_json, created_at)
         VALUES (?, ?, 'POST_ENGAGEMENT', 'post_open', ?, ?, ?)`
      ).run(
        `evt-${crypto.randomUUID().slice(0, 8)}`,
        hash,
        postId,
        JSON.stringify({ scrollPct: cleanScroll }),
        now
      );
    }

    res.json({ profile: buildVisitorProfileResponse(hash) });
  });

  app.post('/api/visitor/event', (req: Request, res: Response) => {
    const hash = resolveAndEnsureVisitorCookieHash(req, res);
    const { category = 'FEATURE_USE', action, targetId = null, metadata = {} } = req.body || {};
    if (!action) {
      res.status(400).json({ error: 'action is required' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO visitor_events (id, cookie_hash, category, action, target_id, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `evt-${crypto.randomUUID().slice(0, 8)}`,
      hash,
      String(category),
      String(action),
      targetId ? String(targetId) : null,
      JSON.stringify(metadata || {}),
      now
    );

    // If user interacted with a tag page or tag filter, boost affinity for that tag
    if (
      (action === 'tag_article_view' || action === 'tag_filter_select') &&
      targetId &&
      typeof targetId === 'string'
    ) {
      const profRow = db
        .prepare('SELECT tag_affinity_json FROM visitor_profiles WHERE cookie_hash = ?')
        .get(hash) as Pick<VisitorProfileRow, 'tag_affinity_json'> | undefined;
      let affinity: Record<string, number> = {};
      try {
        affinity = JSON.parse(profRow?.tag_affinity_json || '{}');
      } catch {
        affinity = {};
      }
      affinity[targetId] = Number(((affinity[targetId] || 0) + 2.0).toFixed(1));
      db.prepare(
        `UPDATE visitor_profiles SET tag_affinity_json = ?, last_seen_at = ? WHERE cookie_hash = ?`
      ).run(JSON.stringify(affinity), now, hash);
    }

    res.json({ ok: true });
  });

  app.post('/api/visitor/reset', (req: Request, res: Response) => {
    const hash = resolveAndEnsureVisitorCookieHash(req, res);
    const now = new Date().toISOString();
    db.prepare('DELETE FROM visitor_reading_history WHERE cookie_hash = ?').run(hash);
    db.prepare('DELETE FROM visitor_events WHERE cookie_hash = ?').run(hash);
    db.prepare('DELETE FROM reader_notes WHERE cookie_hash = ?').run(hash);
    db.prepare(
      `UPDATE visitor_profiles
       SET preferences_json = '{}', tag_affinity_json = '{}', last_seen_at = ?
       WHERE cookie_hash = ?`
    ).run(now, hash);

    res.json({ profile: buildVisitorProfileResponse(hash) });
  });

  // ==========================================================================
  // ADMIN COOKIE & BEHAVIORAL ANALYTICS API (/api/admin/analytics)
  // ==========================================================================
  app.get('/api/admin/analytics', requireAdmin, (_req: Request, res: Response) => {
    const totalVisitors = (
      db.prepare('SELECT COUNT(*) as c FROM visitor_profiles').get() as { c: number }
    ).c;
    const consentedVisitors = (
      db
        .prepare('SELECT COUNT(*) as c FROM visitor_profiles WHERE consent_accepted = 1')
        .get() as { c: number }
    ).c;

    const historyAgg = db
      .prepare(
        `SELECT
           COALESCE(SUM(view_count), 0) as totalViews,
           COALESCE(SUM(CASE WHEN is_liked = 1 THEN 1 ELSE 0 END), 0) as totalLikes,
           COALESCE(AVG(total_dwell_seconds), 0) as avgDwell
         FROM visitor_reading_history`
      )
      .get() as { totalViews: number; totalLikes: number; avgDwell: number };

    const totalGraphInteractions = (
      db
        .prepare("SELECT COUNT(*) as c FROM visitor_events WHERE category = 'GRAPH_INTERACTION'")
        .get() as { c: number }
    ).c;

    const totalFeatureEvents = (
      db
        .prepare("SELECT COUNT(*) as c FROM visitor_events WHERE category = 'FEATURE_USE'")
        .get() as { c: number }
    ).c;

    const featureActionLabels: Record<string, string> = {
      hero_search_query: 'جستجوی زنده و منطقی در سرصفحه (Hero Search)',
      hero_operator_chip: 'استفاده از تراشه‌های عملگر منطقی (AND / OR / NOT / دقیق)',
      filter_menu_open: 'باز کردن منوی فیلترهای واکنش‌گرا (ستون / کشو / شیت)',
      filter_applied: 'اعمال فیلتر بر روی فیلدهای پویا و برچسب‌ها',
      tag_article_view: 'مطالعه مقالات تلفیقی برچسب‌ها (/tags/:tag)',
      reader_preference_change: 'شخصی‌سازی تنظیمات مطالعه (تاریک/روشن، جهت، تراز)',
      reader_note_create: 'هایلایت و حاشیه‌نویسی دست‌نویس روی متن رساله‌ها (Reader Notes)',
      post_read_later_toggle: 'افزودن رساله به فهرست مطالعه بعدی (Read Later)',
      continue_reading_resume: 'ادامه مطالعه رساله از آخرین نقطه توقف (Continue Reading)',
      cookie_profile_merged: 'ادغام کوکی خواننده با حساب کاربری (Cookie-to-Profile Merge)',
      cookie_consent_ok: 'تأیید و پذیرش بنر کوکی در پایین صفحه',
    };

    const featureRows = db
      .prepare(
        `SELECT action, COUNT(*) as count, COUNT(DISTINCT cookie_hash) as uniqueVisitors
         FROM visitor_events
         WHERE category = 'FEATURE_USE'
         GROUP BY action
         ORDER BY count DESC`
      )
      .all() as { action: string; count: number; uniqueVisitors: number }[];

    const featureUsage = featureRows.map((r) => ({
      action: r.action,
      label: featureActionLabels[r.action] || r.action,
      count: r.count,
      uniqueVisitors: r.uniqueVisitors,
    }));

    const graphActionLabels: Record<string, string> = {
      graph_node_drag: 'کشیدن گره‌ها و تحریک فیزیک فنری (Obsidian Force Drag)',
      graph_hover_card_inspect: 'بازبینی کارت پیش‌نمایش شناور گره‌ها (Hover Card)',
      graph_node_click: 'کلیک و پیمایش مستقیم از روی گره‌های گراف',
      graph_hop_depth_change: 'تغییر شعاع همسایگی گراف (۱ گام / ۲ گام)',
      graph_filter_mode_change: 'فیلتر پیوندهای گراف (همه / ویکی‌لینک / برچسب)',
      graph_tag_nodes_toggle: 'نمایش یا نهفتن گره‌های برچسب در گراف',
      graph_reheat_physics: 'بازآرایی و تحریک مجدد انرژی فیزیک گراف',
    };

    const graphRows = db
      .prepare(
        `SELECT action, COUNT(*) as count, COUNT(DISTINCT cookie_hash) as uniqueVisitors
         FROM visitor_events
         WHERE category = 'GRAPH_INTERACTION'
         GROUP BY action
         ORDER BY count DESC`
      )
      .all() as { action: string; count: number; uniqueVisitors: number }[];

    const graphAnalytics = graphRows.map((r) => ({
      action: r.action,
      label: graphActionLabels[r.action] || r.action,
      count: r.count,
      uniqueVisitors: r.uniqueVisitors,
    }));

    const hydratedPosts = getHydratedPosts(true);
    const postHistoryRows = db
      .prepare(
        `SELECT
           post_id,
           COUNT(DISTINCT cookie_hash) as uniqueReaders,
           COALESCE(SUM(view_count), 0) as totalViews,
           COALESCE(SUM(CASE WHEN is_liked = 1 THEN 1 ELSE 0 END), 0) as likesCount,
           COALESCE(AVG(total_dwell_seconds), 0) as avgDwellSeconds,
           COALESCE(AVG(max_scroll_pct), 0) as avgScrollPct
         FROM visitor_reading_history
         GROUP BY post_id
         ORDER BY likesCount DESC, totalViews DESC`
      )
      .all() as {
      post_id: string;
      uniqueReaders: number;
      totalViews: number;
      likesCount: number;
      avgDwellSeconds: number;
      avgScrollPct: number;
    }[];

    const topPosts = postHistoryRows
      .map((r) => {
        const found = hydratedPosts.find((p) => p.id === r.post_id);
        if (!found) return null;
        return {
          postId: r.post_id,
          title: found.title,
          type: String(found.fields?.type || found.tags[0] || 'رساله پژوهشی'),
          uniqueReaders: r.uniqueReaders,
          totalViews: r.totalViews,
          likesCount: r.likesCount,
          avgDwellSeconds: Math.round(r.avgDwellSeconds),
          avgScrollPct: Math.round(r.avgScrollPct),
        };
      })
      .filter(Boolean);

    const visitorRows = db
      .prepare(`SELECT * FROM visitor_profiles ORDER BY last_seen_at DESC LIMIT 20`)
      .all() as VisitorProfileRow[];

    const recentVisitors = visitorRows.map((v) => {
      let prefs: VisitorPreferences = {};
      let affinity: Record<string, number> = {};
      try {
        prefs = JSON.parse(v.preferences_json || '{}');
      } catch {
        prefs = {};
      }
      try {
        affinity = JSON.parse(v.tag_affinity_json || '{}');
      } catch {
        affinity = {};
      }

      const hStats = db
        .prepare(
          `SELECT
             COUNT(*) as readCount,
             COALESCE(SUM(CASE WHEN is_liked = 1 THEN 1 ELSE 0 END), 0) as likedCount,
             COALESCE(SUM(total_dwell_seconds), 0) as totalDwellSeconds
           FROM visitor_reading_history
           WHERE cookie_hash = ?`
        )
        .get(v.cookie_hash) as {
        readCount: number;
        likedCount: number;
        totalDwellSeconds: number;
      };

      const evCount = (
        db
          .prepare('SELECT COUNT(*) as c FROM visitor_events WHERE cookie_hash = ?')
          .get(v.cookie_hash) as { c: number }
      ).c;

      const topTags = Object.entries(affinity)
        .map(([tag, score]) => ({ tag, score: Number(score) }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 4);

      return {
        cookieHash: v.cookie_hash,
        consentAccepted: Boolean(v.consent_accepted),
        consentAcceptedAt: v.consent_accepted_at || null,
        preferences: prefs,
        topTags,
        readCount: hStats.readCount,
        likedCount: hStats.likedCount,
        totalDwellSeconds: hStats.totalDwellSeconds,
        eventCount: evCount,
        lastSeenAt: v.last_seen_at,
      };
    });

    const recentEventsRows = db
      .prepare(`SELECT * FROM visitor_events ORDER BY created_at DESC LIMIT 30`)
      .all() as VisitorEventRow[];

    const recentEvents = recentEventsRows.map((e) => {
      let meta = {};
      try {
        meta = JSON.parse(e.metadata_json || '{}');
      } catch {
        meta = {};
      }
      return {
        id: e.id,
        cookieHash: e.cookie_hash,
        category: e.category,
        action: e.action,
        targetId: e.target_id,
        metadata: meta,
        createdAt: e.created_at,
      };
    });

    res.json({
      summary: {
        totalVisitors,
        consentedVisitors,
        totalPostViews: historyAgg.totalViews,
        totalLikes: historyAgg.totalLikes,
        avgDwellSeconds: Math.round(historyAgg.avgDwell),
        totalGraphInteractions,
        totalFeatureEvents,
      },
      featureUsage,
      graphAnalytics,
      topPosts,
      recentVisitors,
      recentEvents,
    });
  });

  // --- TAURI & OFFLINE LOCAL EXPORT / INSTALLER STUDIO API ---
  app.use(
    createTauriRoutes({
      getHydratedPosts,
      resolveAndEnsureVisitorCookieHash,
      buildVisitorProfileResponse,
    })
  );

  // Centralized JSON error handler (malformed JSON payloads & unexpected route exceptions)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const statusErr = err as { status?: number; statusCode?: number; type?: string; message?: string };
    const status =
      typeof statusErr?.status === 'number'
        ? statusErr.status
        : typeof statusErr?.statusCode === 'number'
          ? statusErr.statusCode
          : 500;
    if (req.path.startsWith('/api/')) {
      res.status(status).json({
        error:
          statusErr?.type === 'entity.parse.failed'
            ? 'Invalid JSON request payload'
            : status >= 500
              ? 'Internal server error'
              : statusErr?.message || 'Request failed',
      });
      return;
    }
    next(err);
  });

  return app;
}

async function startServer() {
  const app = createFolioApiApp();

  // Mount Vite in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`Folio Full-Stack Server listening on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error(`Folio server failed to bind ${HOST}:${PORT}:`, err.message);
    process.exit(1);
  });
}

if (process.env.FOLIO_TEST_MODE !== '1') {
  startServer().catch((err: unknown) => {
    console.error('Folio server startup failed:', err);
    process.exit(1);
  });
}
