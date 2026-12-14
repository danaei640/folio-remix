import { Router, type Request, type Response } from 'express';
import { db } from './db';
import type { TagRow } from './types';
import type { PostRecord, TagRecord } from '../src/types/folio';
import {
  buildTagsDirectory,
  buildTagSynthesis,
  parseTagDirectorySort,
  parseTagSynthesisSort,
} from '../src/lib/tagSynthesis';

export interface TagRoutesDeps {
  getReleasedPosts: () => PostRecord[];
}

function loadAllTags(): TagRecord[] {
  const rows = db
    .prepare(
      `SELECT t.*, COUNT(DISTINCT CASE WHEN p.status = 'RELEASED' THEN pt.post_id END) as post_count
       FROM tags t
       LEFT JOIN post_tags pt ON t.id = pt.tag_id
       LEFT JOIN posts p ON pt.post_id = p.id
       GROUP BY t.id
       ORDER BY t.name ASC`
    )
    .all() as TagRow[];

  return rows.map((t) => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    color: t.color,
    description: t.description || '',
    postCount: Number(t.post_count || 0),
  }));
}

export function createTagRoutes(deps: TagRoutesDeps): Router {
  const router = Router();

  // Phase 5: Paginated server-side Tags Glossary Directory (/tags)
  router.get('/api/tags/directory', (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const sort = parseTagDirectorySort(req.query.sort);
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize || '24'), 10) || 24));

    const releasedPosts = deps.getReleasedPosts();
    const tags = loadAllTags();
    const payload = buildTagsDirectory(releasedPosts, tags, { q, sort, page, pageSize });
    res.json(payload);
  });

  // Phase 5: Paginated server-side Synthesized Tag Monograph (/tags/:tagName)
  router.get('/api/tags/:tagName/synthesis', (req: Request, res: Response) => {
    const tagParam = String(req.params.tagName || '').slice(0, 160);
    if (!tagParam.trim()) {
      res.status(400).json({ error: 'Tag parameter is required.' });
      return;
    }

    const sort = parseTagSynthesisSort(req.query.sort);
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize || '20'), 10) || 20));

    const releasedPosts = deps.getReleasedPosts();
    const tags = loadAllTags();
    const payload = buildTagSynthesis(releasedPosts, tags, tagParam, { sort, page, pageSize });
    res.json(payload);
  });

  return router;
}
