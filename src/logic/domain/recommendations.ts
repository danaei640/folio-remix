import type {
  PostRecord,
  RecommendedPostItem,
  VisitorProfile,
} from '../../types/folio';
import { t } from '../../lib/i18n';

/**
 * LAYER 2 (LOGIC / DOMAIN) — RECOMMENDATION SCORING ENGINE
 */

export function computeRecommendedPosts(
  posts: PostRecord[],
  profile: VisitorProfile | null,
  limitOrOpts: number | { excludePostId?: string; limit?: number } = 3
): RecommendedPostItem[] {
  const limit =
    typeof limitOrOpts === 'number' ? limitOrOpts : limitOrOpts?.limit ?? 3;
  const excludePostId =
    typeof limitOrOpts === 'object' && limitOrOpts !== null
      ? limitOrOpts.excludePostId
      : undefined;

  const released = posts.filter(
    (p) => p.status === 'RELEASED' && (!excludePostId || p.id !== excludePostId)
  );
  if (released.length === 0) return [];

  const historyMap = new Map((profile?.readingHistory || []).map((h) => [h.postId, h]));
  const likedSet = new Set(profile?.likedPostIds || []);
  const affinity = profile?.tagAffinity || {};

  const scored: RecommendedPostItem[] = released.map((post) => {
    let affinityScore = 0;
    const matchedTags: string[] = [];

    for (const tag of post.tags) {
      const tagWeight = affinity[tag] || 0;
      if (tagWeight > 0) {
        affinityScore += tagWeight * 3;
        matchedTags.push(tag);
      }
    }

    const hist = historyMap.get(post.id);
    const isLiked = Boolean(hist?.isLiked || likedSet.has(post.id));
    const maxScrollPct = Math.round(hist?.maxScrollPct || 0);
    const isUnread = !hist || hist.viewCount === 0;
    const reasons: string[] = [];

    if (isLiked) {
      affinityScore += 6;
      reasons.push(t('rec.editorial_pick'));
    }
    if (hist && maxScrollPct > 0 && maxScrollPct < 80) {
      affinityScore += 8;
      reasons.push(t('posts.section.reading_progress', { percent: maxScrollPct }));
    }
    if (matchedTags.length > 0) {
      affinityScore += isUnread ? 10 : 4;
      reasons.push(t('rec.match_tags', { tags: matchedTags.slice(0, 2).join('، ') }));
    }
    if (reasons.length === 0) {
      affinityScore += 1;
      reasons.push(t('rec.editorial_pick'));
    }

    return {
      post,
      affinityScore,
      reasons,
      matchedTags,
      isUnread,
      isLiked,
      maxScrollPct,
    };
  });

  return scored
    .sort((a, b) => b.affinityScore - a.affinityScore)
    .slice(0, limit);
}

/**
 * Builds presentation metadata for a post already selected by the server
 * recommendation endpoint, keeping reason labels localized on the client.
 */
export function buildRecommendedItem(
  post: PostRecord,
  profile: VisitorProfile | null
): RecommendedPostItem {
  const history = (profile?.readingHistory || []).find((entry) => entry.postId === post.id);
  const isLiked = Boolean(history?.isLiked || profile?.likedPostIds?.includes(post.id));
  const maxScrollPct = Math.round(history?.maxScrollPct || 0);
  const matchedTags = post.tags.filter(
    (tag) => Number(profile?.tagAffinity?.[tag] || 0) > 0
  );

  const reasons: string[] = [];
  if (isLiked) {
    reasons.push(t('rec.editorial_pick'));
  }
  if (history && maxScrollPct > 0 && maxScrollPct < 80) {
    reasons.push(t('posts.section.reading_progress', { percent: maxScrollPct }));
  }
  if (matchedTags.length > 0) {
    reasons.push(t('rec.match_tags', { tags: matchedTags.slice(0, 2).join('، ') }));
  }
  if (reasons.length === 0) {
    reasons.push(t('rec.editorial_pick'));
  }

  return {
    post,
    affinityScore: 0,
    reasons,
    matchedTags,
    isUnread: !history || history.viewCount === 0,
    isLiked,
    maxScrollPct,
  };
}
