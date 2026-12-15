import type { PlateBlock, PostRecord } from '../types/folio';

export interface IncomingBacklink {
  sourcePost: PostRecord;
  matchCount: number;
  matchedTargets: string[];
  snippet: string;
}

export interface OutgoingWikiLink {
  rawTarget: string;
  displayLabel: string;
  resolvedPost: PostRecord | null;
}

export interface DocumentBacklinksResult {
  incoming: IncomingBacklink[];
  outgoing: OutgoingWikiLink[];
  unresolvedOutgoingCount: number;
}

/**
 * Normalizes Persian/Arabic letterforms, ZWNJ, punctuation, and whitespace
 * so [[WikiLink]] resolution works reliably across Persian and English titles/slugs.
 */
export function normalizeWikiTarget(value: string): string {
  return String(value || '')
    .trim()
    .replace(/\u200c/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/أ|إ|آ/g, 'ا')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export interface ParsedRawWikiLink {
  target: string;
  alias: string | null;
  rawMatch: string;
  index: number;
}

const WIKILINK_REGEX = /(?<!!)\[\[([^[\]]+)\]\]/g;

export function extractWikiLinksFromText(text: string): ParsedRawWikiLink[] {
  const results: ParsedRawWikiLink[] = [];
  if (!text) return results;
  WIKILINK_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = WIKILINK_REGEX.exec(text)) !== null) {
    const inner = match[1].trim();
    if (!inner) continue;
    const [targetWithHeading, aliasPart] = inner.split('|');
    const cleanTarget = targetWithHeading.split('#')[0].trim();
    if (!cleanTarget) continue;
    results.push({
      target: cleanTarget,
      alias: aliasPart ? aliasPart.trim() : null,
      rawMatch: match[0],
      index: match.index,
    });
  }
  return results;
}

function collectPostSearchableTexts(post: Pick<PostRecord, 'contentBlocks' | 'rawMarkdown' | 'fields'>): string[] {
  const texts: string[] = [];
  if (Array.isArray(post.contentBlocks) && post.contentBlocks.length > 0) {
    for (const block of post.contentBlocks) {
      if (block.content) texts.push(block.content);
      if (block.calloutTitle) texts.push(block.calloutTitle);
      if (Array.isArray(block.listItems)) {
        for (const item of block.listItems) {
          if (item.text) texts.push(item.text);
        }
      }
      if (Array.isArray(block.tableRows)) {
        for (const row of block.tableRows) {
          for (const cell of row) {
            if (cell) texts.push(cell);
          }
        }
      }
    }
  } else if (post.rawMarkdown) {
    texts.push(post.rawMarkdown);
  }
  if (post.fields?.resources && typeof post.fields.resources === 'string') {
    texts.push(post.fields.resources);
  }
  return texts;
}

function buildBacklinkSnippet(text: string, matchIndex: number, matchLength: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= 160) return clean;
  const start = Math.max(0, matchIndex - 55);
  const end = Math.min(clean.length, matchIndex + matchLength + 85);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

function buildPostTargetKeys(post: Pick<PostRecord, 'id' | 'slug' | 'title'>): Set<string> {
  const keys = new Set<string>();
  if (post.id) keys.add(normalizeWikiTarget(post.id));
  if (post.slug) keys.add(normalizeWikiTarget(post.slug));
  if (post.title) keys.add(normalizeWikiTarget(post.title));
  return keys;
}

export function resolveWikiTargetToPost(
  rawTarget: string,
  allPosts: PostRecord[]
): PostRecord | null {
  const normalized = normalizeWikiTarget(rawTarget);
  if (!normalized) return null;

  // 1. Exact normalized match on id, slug, or title
  for (const post of allPosts) {
    if (buildPostTargetKeys(post).has(normalized)) {
      return post;
    }
  }

  // 2. Prefix/contains match on title when target is substantial (>= 4 chars)
  if (normalized.length >= 4) {
    const partial = allPosts.find((post) =>
      normalizeWikiTarget(post.title).includes(normalized)
    );
    if (partial) return partial;
  }

  return null;
}

function postMatchesTarget(
  targetPostKeys: Set<string>,
  targetNormalizedTitle: string,
  rawWikiTarget: string
): boolean {
  const norm = normalizeWikiTarget(rawWikiTarget);
  if (!norm) return false;
  if (targetPostKeys.has(norm)) return true;
  if (norm.length >= 4 && targetNormalizedTitle.includes(norm)) return true;
  return false;
}

/**
 * Computes both incoming backlinks (posts referencing `currentPost` via [[WikiLink]])
 * and outgoing [[WikiLink]] targets from `currentPost` (supporting live unsaved blocks in the editor).
 */
export function computeDocumentBacklinks(
  currentPost: Pick<PostRecord, 'id' | 'slug' | 'title' | 'contentBlocks' | 'rawMarkdown' | 'fields'>,
  allPosts: PostRecord[],
  liveOverrides?: {
    title?: string;
    blocks?: PlateBlock[];
    resources?: string;
  }
): DocumentBacklinksResult {
  const effectiveTitle = liveOverrides?.title ?? currentPost.title;
  const effectivePost: Pick<PostRecord, 'id' | 'slug' | 'title' | 'contentBlocks' | 'rawMarkdown' | 'fields'> = {
    ...currentPost,
    title: effectiveTitle,
    contentBlocks: liveOverrides?.blocks ?? currentPost.contentBlocks,
    fields: liveOverrides?.resources !== undefined
      ? { ...currentPost.fields, resources: liveOverrides.resources }
      : currentPost.fields,
  };

  const targetKeys = buildPostTargetKeys(effectivePost);
  const targetNormalizedTitle = normalizeWikiTarget(effectivePost.title);

  // 1. Outgoing [[WikiLinks]] from current document
  const outgoingSeen = new Set<string>();
  const outgoing: OutgoingWikiLink[] = [];
  const currentTexts = collectPostSearchableTexts(effectivePost);
  for (const segment of currentTexts) {
    for (const link of extractWikiLinksFromText(segment)) {
      const dedupeKey = normalizeWikiTarget(link.target);
      if (!dedupeKey || outgoingSeen.has(dedupeKey)) continue;
      outgoingSeen.add(dedupeKey);

      const resolved = resolveWikiTargetToPost(link.target, allPosts);
      if (resolved && resolved.id === currentPost.id) continue;

      outgoing.push({
        rawTarget: link.target,
        displayLabel: link.alias || link.target,
        resolvedPost: resolved,
      });
    }
  }

  // 2. Incoming backlinks from all other posts
  const incoming: IncomingBacklink[] = [];
  for (const candidate of allPosts) {
    if (candidate.id === currentPost.id) continue;
    const candidateTexts = collectPostSearchableTexts(candidate);
    const matchedTargets = new Set<string>();
    let matchCount = 0;
    let firstSnippet = '';

    for (const segment of candidateTexts) {
      const links = extractWikiLinksFromText(segment);
      for (const link of links) {
        if (postMatchesTarget(targetKeys, targetNormalizedTitle, link.target)) {
          matchCount += 1;
          matchedTargets.add(link.target);
          if (!firstSnippet) {
            firstSnippet = buildBacklinkSnippet(segment, link.index, link.rawMatch.length);
          }
        }
      }
    }

    // Also inspect graph summary outgoingWikiLinks metadata if contentBlocks weren't hydrated
    if (matchCount === 0 && Array.isArray(candidate.outgoingWikiLinks)) {
      for (const rawTarget of candidate.outgoingWikiLinks) {
        if (postMatchesTarget(targetKeys, targetNormalizedTitle, rawTarget)) {
          matchCount += 1;
          matchedTargets.add(rawTarget);
          if (!firstSnippet && candidate.outgoingWikiSnippets?.[rawTarget]) {
            firstSnippet = candidate.outgoingWikiSnippets[rawTarget];
          }
        }
      }
      if (matchCount > 0 && !firstSnippet) {
        firstSnippet = String(candidate.fields?.abstract || candidate.fields?.description || '');
      }
    }

    if (matchCount > 0) {
      incoming.push({
        sourcePost: candidate,
        matchCount,
        matchedTargets: Array.from(matchedTargets),
        snippet: firstSnippet,
      });
    }
  }

  incoming.sort((a, b) => b.matchCount - a.matchCount || a.sourcePost.title.localeCompare(b.sourcePost.title));

  return {
    incoming,
    outgoing,
    unresolvedOutgoingCount: outgoing.filter((item) => !item.resolvedPost).length,
  };
}
