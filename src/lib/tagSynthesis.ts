import type { PostRecord, TagRecord, TextDirection } from '../types/folio';

export type TagDirectorySortMode = 'PASSAGES' | 'POSTS' | 'ALPHA';
export type TagSynthesisSortMode = 'NEWEST' | 'OLDEST' | 'BY_POST' | 'DENSITY';

export interface SynthesizedPostRef {
  id: string;
  slug: string;
  title: string;
  authorName: string;
  tags: string[];
  type: string;
  issueDate: string;
  publishedAt: string | null;
  updatedAt: string;
}

export interface SynthesizedParagraphDTO {
  id: string;
  post: SynthesizedPostRef;
  blockId: string;
  blockType: 'paragraph' | 'blockquote' | 'callout' | 'list';
  calloutTitle?: string;
  text: string;
  direction: TextDirection;
  mentionCount: number;
  publishedTimestamp: number;
  orderIndex: number;
}

export interface TagDirectoryEntryDTO {
  id: string;
  name: string;
  slug: string;
  color: string;
  description: string;
  passageCount: number;
  sourcePostCount: number;
  relatedTags: string[];
}

export interface TagsDirectoryPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface TagsDirectoryResponse {
  items: TagDirectoryEntryDTO[];
  pagination: TagsDirectoryPagination;
  totalTags: number;
}

export interface TagSynthesisResponse {
  tag: {
    id: string | null;
    name: string;
    slug: string;
    color: string;
    description: string;
  };
  passages: SynthesizedParagraphDTO[];
  pagination: TagsDirectoryPagination;
  totalPassages: number;
  sourcePosts: SynthesizedPostRef[];
  relatedTags: string[];
}

export function normalizeForTagMatch(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/\u064A/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countTagMentionsInText(
  rawText: string,
  tagName: string,
  tagSlug?: string
): number {
  if (!rawText || !tagName) return 0;
  const normText = normalizeForTagMatch(rawText);
  const normTag = normalizeForTagMatch(tagName.replace(/^#/, ''));
  const normSlug = tagSlug
    ? normalizeForTagMatch(tagSlug.replace(/^#/, ''))
    : normTag.replace(/\s+/g, '-');

  let count = 0;
  if (normTag) {
    let idx = normText.indexOf(normTag);
    while (idx !== -1) {
      count += 1;
      idx = normText.indexOf(normTag, idx + normTag.length);
    }
  }

  if (normSlug && normSlug !== normTag) {
    const hashSlug = `#${normSlug}`;
    let idx = normText.indexOf(hashSlug);
    while (idx !== -1) {
      count += 1;
      idx = normText.indexOf(hashSlug, idx + hashSlug.length);
    }
  }

  return count;
}

export function toSynthesizedPostRef(post: PostRecord): SynthesizedPostRef {
  const issueDate = String(
    post.fields.issueDate || post.publishedAt || post.updatedAt || post.createdAt || ''
  );
  const typeVal = String(post.fields.type || post.tags[0] || '');
  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    authorName: post.authorName,
    tags: Array.isArray(post.tags) ? post.tags : [],
    type: typeVal,
    issueDate,
    publishedAt: post.publishedAt,
    updatedAt: post.updatedAt,
  };
}

export function extractSynthesizedTagParagraphs(
  posts: PostRecord[],
  tagName: string,
  tagSlug?: string
): SynthesizedParagraphDTO[] {
  const results: SynthesizedParagraphDTO[] = [];
  let runningOrder = 0;

  for (const post of posts) {
    if (post.status !== 'RELEASED') continue;
    const postRef = toSynthesizedPostRef(post);
    const publishedTimestamp = Number.isNaN(Date.parse(postRef.issueDate))
      ? 0
      : Date.parse(postRef.issueDate);

    for (const blk of post.contentBlocks || []) {
      const rawType = String(blk.type);
      if (
        rawType === 'paragraph' ||
        rawType === 'blockquote' ||
        rawType === 'quote' ||
        rawType === 'callout'
      ) {
        const cleanedText = (blk.content || '').trim();
        if (!cleanedText) continue;
        const mentions = countTagMentionsInText(cleanedText, tagName, tagSlug);
        if (mentions > 0) {
          const normalizedType: 'paragraph' | 'blockquote' | 'callout' =
            rawType === 'quote'
              ? 'blockquote'
              : (rawType as 'paragraph' | 'blockquote' | 'callout');
          results.push({
            id: `${post.id}__${blk.id}`,
            post: postRef,
            blockId: blk.id,
            blockType: normalizedType,
            calloutTitle: blk.calloutTitle,
            text: cleanedText,
            direction: blk.direction || post.direction || 'RTL',
            mentionCount: mentions,
            publishedTimestamp,
            orderIndex: runningOrder++,
          });
        }
      } else if (
        (rawType === 'ul' ||
          rawType === 'ol' ||
          rawType === 'bullet-list' ||
          rawType === 'numbered-list') &&
        blk.listItems &&
        blk.listItems.length > 0
      ) {
        for (let i = 0; i < blk.listItems.length; i++) {
          const itemText = (blk.listItems[i].text || '').trim();
          if (!itemText) continue;
          const mentions = countTagMentionsInText(itemText, tagName, tagSlug);
          if (mentions > 0) {
            results.push({
              id: `${post.id}__${blk.id}__li-${i}`,
              post: postRef,
              blockId: blk.id,
              blockType: 'list',
              text: itemText,
              direction: blk.direction || post.direction || 'RTL',
              mentionCount: mentions,
              publishedTimestamp,
              orderIndex: runningOrder++,
            });
          }
        }
      }
    }
  }

  return results;
}

export function parseTagDirectorySort(value: unknown): TagDirectorySortMode {
  const raw = String(value || '').trim().toUpperCase();
  if (raw === 'POSTS' || raw === 'ALPHA') return raw;
  return 'PASSAGES';
}

export function parseTagSynthesisSort(value: unknown): TagSynthesisSortMode {
  const raw = String(value || '').trim().toUpperCase();
  if (raw === 'OLDEST' || raw === 'BY_POST' || raw === 'DENSITY') return raw;
  return 'NEWEST';
}

export function buildTagsDirectory(
  posts: PostRecord[],
  tags: TagRecord[],
  options: {
    q?: string;
    sort?: TagDirectorySortMode;
    page?: number;
    pageSize?: number;
  } = {}
): TagsDirectoryResponse {
  const releasedPosts = posts.filter((p) => p.status === 'RELEASED');
  const tagMap = new Map<
    string,
    {
      id: string;
      name: string;
      slug: string;
      color: string;
      description: string;
    }
  >();

  for (const tg of tags) {
    tagMap.set(tg.name, {
      id: tg.id,
      name: tg.name,
      slug: tg.slug,
      color: tg.color || '#1E40AF',
      description: tg.description || '',
    });
  }

  for (const p of releasedPosts) {
    for (const pTag of p.tags || []) {
      if (!tagMap.has(pTag)) {
        tagMap.set(pTag, {
          id: `tag-${pTag}`,
          name: pTag,
          slug: pTag.replace(/\s+/g, '-'),
          color: '#1E40AF',
          description: '',
        });
      }
    }
  }

  const enriched: TagDirectoryEntryDTO[] = Array.from(tagMap.values()).map((tagInfo) => {
    const paragraphs = extractSynthesizedTagParagraphs(
      releasedPosts,
      tagInfo.name,
      tagInfo.slug
    );
    const sourcePostIds = new Set<string>(paragraphs.map((item) => item.post.id));
    for (const p of releasedPosts) {
      if ((p.tags || []).includes(tagInfo.name)) {
        sourcePostIds.add(p.id);
      }
    }

    const relatedCounts = new Map<string, number>();
    for (const p of releasedPosts) {
      if (sourcePostIds.has(p.id)) {
        for (const otherTag of p.tags || []) {
          if (otherTag !== tagInfo.name) {
            relatedCounts.set(otherTag, (relatedCounts.get(otherTag) || 0) + 1);
          }
        }
      }
    }

    const relatedTags = Array.from(relatedCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name]) => name);

    return {
      ...tagInfo,
      passageCount: paragraphs.length,
      sourcePostCount: sourcePostIds.size,
      relatedTags,
    };
  });

  const normQuery = normalizeForTagMatch(String(options.q || '').replace(/^#/, ''));
  const filtered = normQuery
    ? enriched.filter(
        (item) =>
          normalizeForTagMatch(item.name).includes(normQuery) ||
          normalizeForTagMatch(item.description).includes(normQuery) ||
          item.relatedTags.some((rt) => normalizeForTagMatch(rt).includes(normQuery))
      )
    : enriched;

  const sort = options.sort ?? 'PASSAGES';
  const collator = new Intl.Collator('fa');
  const sorted = [...filtered].sort((a, b) => {
    if (sort === 'PASSAGES') {
      if (b.passageCount !== a.passageCount) return b.passageCount - a.passageCount;
      if (b.sourcePostCount !== a.sourcePostCount) return b.sourcePostCount - a.sourcePostCount;
      return collator.compare(a.name, b.name);
    }
    if (sort === 'POSTS') {
      if (b.sourcePostCount !== a.sourcePostCount) return b.sourcePostCount - a.sourcePostCount;
      if (b.passageCount !== a.passageCount) return b.passageCount - a.passageCount;
      return collator.compare(a.name, b.name);
    }
    return collator.compare(a.name, b.name);
  });

  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 24));
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(options.page ?? 1, totalPages));
  const offset = (page - 1) * pageSize;

  return {
    items: sorted.slice(offset, offset + pageSize),
    pagination: {
      page,
      pageSize,
      total,
      totalPages,
    },
    totalTags: enriched.length,
  };
}

export function buildTagSynthesis(
  posts: PostRecord[],
  tags: TagRecord[],
  tagNameOrSlug: string,
  options: {
    sort?: TagSynthesisSortMode;
    page?: number;
    pageSize?: number;
  } = {}
): TagSynthesisResponse {
  let decodedParam = tagNameOrSlug;
  try {
    decodedParam = decodeURIComponent(tagNameOrSlug);
  } catch {
    decodedParam = tagNameOrSlug;
  }
  const cleanParam = decodedParam.replace(/^#/, '').trim();
  const cleanNorm = normalizeForTagMatch(cleanParam);

  const matchedTagRecord =
    tags.find(
      (tg) =>
        normalizeForTagMatch(tg.name) === cleanNorm ||
        normalizeForTagMatch(tg.slug) === cleanNorm ||
        normalizeForTagMatch(tg.name.replace(/\s+/g, '-')) === cleanNorm
    ) || null;

  const activeTagName = matchedTagRecord ? matchedTagRecord.name : cleanParam;
  const activeTagSlug = matchedTagRecord
    ? matchedTagRecord.slug
    : cleanParam.replace(/\s+/g, '-');

  const releasedPosts = posts.filter((p) => p.status === 'RELEASED');
  const rawParagraphs = extractSynthesizedTagParagraphs(
    releasedPosts,
    activeTagName,
    activeTagSlug
  );

  const sort = options.sort ?? 'NEWEST';
  const collator = new Intl.Collator('fa');
  const sorted = [...rawParagraphs].sort((a, b) => {
    if (sort === 'NEWEST') {
      if (b.publishedTimestamp !== a.publishedTimestamp) {
        return b.publishedTimestamp - a.publishedTimestamp;
      }
      return a.orderIndex - b.orderIndex;
    }
    if (sort === 'OLDEST') {
      if (a.publishedTimestamp !== b.publishedTimestamp) {
        return a.publishedTimestamp - b.publishedTimestamp;
      }
      return a.orderIndex - b.orderIndex;
    }
    if (sort === 'DENSITY') {
      if (b.mentionCount !== a.mentionCount) {
        return b.mentionCount - a.mentionCount;
      }
      return b.publishedTimestamp - a.publishedTimestamp;
    }
    const titleCmp = collator.compare(a.post.title, b.post.title);
    if (titleCmp !== 0) return titleCmp;
    return a.orderIndex - b.orderIndex;
  });

  const sourcePostMap = new Map<string, SynthesizedPostRef>();
  for (const item of sorted) {
    if (!sourcePostMap.has(item.post.id)) {
      sourcePostMap.set(item.post.id, item.post);
    }
  }
  const sourcePosts = Array.from(sourcePostMap.values());

  const relatedCounts = new Map<string, number>();
  const activeNorm = normalizeForTagMatch(activeTagName);
  for (const p of sourcePosts) {
    for (const tg of p.tags) {
      if (normalizeForTagMatch(tg) !== activeNorm) {
        relatedCounts.set(tg, (relatedCounts.get(tg) || 0) + 2);
      }
    }
  }
  for (const tg of tags) {
    if (normalizeForTagMatch(tg.name) !== activeNorm && !relatedCounts.has(tg.name)) {
      relatedCounts.set(tg.name, 1);
    }
  }
  const relatedTags = Array.from(relatedCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);

  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 20));
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(options.page ?? 1, totalPages));
  const offset = (page - 1) * pageSize;

  return {
    tag: {
      id: matchedTagRecord?.id ?? null,
      name: activeTagName,
      slug: activeTagSlug,
      color: matchedTagRecord?.color || '#1E40AF',
      description: matchedTagRecord?.description || '',
    },
    passages: sorted.slice(offset, offset + pageSize),
    pagination: {
      page,
      pageSize,
      total,
      totalPages,
    },
    totalPassages: total,
    sourcePosts,
    relatedTags,
  };
}
