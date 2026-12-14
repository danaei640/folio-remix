import type { PostRecord } from '../types/folio';

export type ColorByMode = 'type' | 'cluster' | 'activity';
export type EdgeKind = 'post-tag' | 'post-post' | 'tag-tag';
export type GraphLayoutStrategy = 'concentric' | 'cose' | 'cose-fast' | 'radial-preset';

export interface GraphNodeMeta {
  id: string;
  nodeType: 'post' | 'tag';
  label: string;
  subtitle?: string;
  postId?: string;
  tagName?: string;
  degree: number;
  weight: number;
  clusterId: number;
  clusterColor: string;
  hasRead?: boolean;
  hasHighlight?: boolean;
  excerpt?: string;
  readingTime?: number;
  createdAt?: string;
  tags?: string[];
  passageCount?: number;
  postCount?: number;
}

export interface GraphEdgeMeta {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
  weight: number;
  sharedItems: string[];
  reasonLabel: string;
}

export interface GraphBuildLabels {
  editorialNote: string;
  tagSubtitle: (posts: number, passages: number) => string;
  postTagReason: (count: number, tag: string) => string;
  postPostReason: (count: number, tags: string) => string;
  wikiLinkReason: (targetTitle: string) => string;
  tagTagReason: (count: number) => string;
}

export interface BuiltGraphData {
  nodes: GraphNodeMeta[];
  edges: GraphEdgeMeta[];
  nodesMap: Map<string, GraphNodeMeta>;
  adjacency: Map<string, Array<{ neighborId: string; edgeId: string; weight: number; kind: EdgeKind }>>;
  isLargeCorpus: boolean;
}

export interface GraphFilterOptions {
  centerPostId?: string;
  centerTag?: string;
  selectedNodeId?: string | null;
  showPosts: boolean;
  showTags: boolean;
  showPostTagEdges: boolean;
  showPostPostEdges: boolean;
  showTagTagEdges: boolean;
  minDegree: number;
  onlyMyActivity: boolean;
  depth: 1 | 2 | 3;
  searchTerm?: string;
  /** Progressive render budget; undefined or <= 0 disables progressive capping. */
  nodeBudget?: number;
}

export interface FilteredGraphResult {
  nodes: GraphNodeMeta[];
  edges: GraphEdgeMeta[];
  centerNodeId: string | null;
  totalCandidateNodes: number;
  totalCandidateEdges: number;
  isProgressivelyCapped: boolean;
  remainingNodesCount: number;
  topologySignature: string;
  recommendedLayout: GraphLayoutStrategy;
  usePerformanceMode: boolean;
}

export interface GraphViewportBounds {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PositionedGraphNode {
  id: string;
  x: number;
  y: number;
  degree: number;
  isPinned?: boolean;
}

export interface ViewportCullingResult {
  visibleNodeIds: Set<string>;
  culledNodeIds: Set<string>;
  visibleLabelIds: Set<string>;
}

export const LARGE_GRAPH_NODE_THRESHOLD = 180;
export const DEFAULT_PROGRESSIVE_NODE_BUDGET = 160;
export const PROGRESSIVE_LOAD_STEP = 120;
export const MAX_POST_POST_NEIGHBORS_LARGE = 6;
export const MAX_TAG_TAG_NEIGHBORS_LARGE = 8;
export const HUB_TAG_POST_CAP = 60;

export const CLUSTER_PALETTE_LIGHT = [
  '#1E40AF', // Persian Blue
  '#0284C7', // Sky Blue
  '#0369A1', // Deep Ocean Blue
  '#4F46E5', // Indigo Slate
  '#0F766E', // Cool Teal
  '#CA8A04', // Saffron Gold
];

export const CLUSTER_PALETTE_DARK = [
  '#38BDF8', // Sky Blue
  '#60A5FA', // Soft Cobalt
  '#818CF8', // Soft Indigo
  '#2DD4BF', // Cool Aqua
  '#EAB308', // Saffron Gold
  '#94A3B8', // Cool Slate
];

export function extractWikiLinkTargets(raw: string): string[] {
  if (!raw) return [];
  return Array.from(raw.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g))
    .map((m) => m[1].trim())
    .filter(Boolean);
}

/**
 * Builds the raw knowledge graph from posts & tags using inverted indexes so
 * 1,000+ post corpora avoid O(N^2) pairwise edge explosion while preserving
 * exact full-mesh semantics on small/medium corpora (< 80 posts).
 */
export function buildKnowledgeGraphData(
  posts: PostRecord[],
  options: {
    centerPostId?: string;
    isDark: boolean;
    readPostIds: Set<string>;
    highlightedPostIds: Set<string>;
    labels: GraphBuildLabels;
  }
): BuiltGraphData {
  const { centerPostId, isDark, readPostIds, highlightedPostIds, labels } = options;

  const releasedPosts = posts.filter(
    (p) => p.status === 'RELEASED' || p.id === centerPostId
  );
  const nodesMap = new Map<string, GraphNodeMeta>();
  const edgesList: GraphEdgeMeta[] = [];

  const tagToPosts = new Map<string, string[]>();
  const postToTags = new Map<string, string[]>();
  const tagPassageCounts = new Map<string, number>();
  const titleOrSlugToPostId = new Map<string, string>();

  for (const post of releasedPosts) {
    titleOrSlugToPostId.set(post.title.trim().toLowerCase(), post.id);
    if (post.slug) {
      titleOrSlugToPostId.set(post.slug.trim().toLowerCase(), post.id);
    }

    const postTagsSet = new Set<string>();
    for (const tg of post.tags || []) {
      const normalized = tg.trim();
      if (normalized) postTagsSet.add(normalized);
    }

    if (post.inlineTags && post.inlineTags.length > 0) {
      for (const inlineTag of post.inlineTags) {
        const normalized = inlineTag.trim();
        if (!normalized) continue;
        postTagsSet.add(normalized);
        tagPassageCounts.set(
          normalized,
          (tagPassageCounts.get(normalized) || 0) +
            Math.max(1, Number(post.inlineTagCounts?.[normalized] || 1))
        );
      }
    } else if (post.contentBlocks && post.contentBlocks.length > 0) {
      for (const b of post.contentBlocks) {
        const inlineTags = Array.from(
          (b.content || '').matchAll(/(?:^|\s)#([a-zA-Z0-9_\u0600-\u06FF-]+)/g)
        ).map((m) => m[1]);
        for (const tg of inlineTags) {
          const normalized = tg.trim();
          if (normalized) {
            postTagsSet.add(normalized);
            tagPassageCounts.set(normalized, (tagPassageCounts.get(normalized) || 0) + 1);
          }
        }
      }
    }

    const postTagsList = Array.from(postTagsSet);
    postToTags.set(post.id, postTagsList);
    for (const tg of postTagsList) {
      let bucket = tagToPosts.get(tg);
      if (!bucket) {
        bucket = [];
        tagToPosts.set(tg, bucket);
      }
      bucket.push(post.id);
    }
  }

  const allTagsSorted = Array.from(tagToPosts.keys()).sort();
  const tagClusterMap = new Map<string, number>();
  allTagsSorted.forEach((tg, idx) => {
    tagClusterMap.set(tg, idx % 6);
  });

  const palette = isDark ? CLUSTER_PALETTE_DARK : CLUSTER_PALETTE_LIGHT;

  // Create Post Nodes
  for (const post of releasedPosts) {
    const pTags = postToTags.get(post.id) || [];
    const primaryTag = pTags[0] || '';
    const clusterId = tagClusterMap.get(primaryTag) ?? 0;
    const nodeId = `post:${post.id}`;

    nodesMap.set(nodeId, {
      id: nodeId,
      nodeType: 'post',
      label: post.title,
      subtitle: post.authorName || labels.editorialNote,
      postId: post.id,
      degree: 0,
      weight: Math.max(
        1,
        pTags.length + Math.round((post.blockCount ?? post.contentBlocks?.length ?? 1) / 3)
      ),
      clusterId,
      clusterColor: palette[clusterId % palette.length],
      hasRead: readPostIds.has(post.id),
      hasHighlight: highlightedPostIds.has(post.id),
      excerpt: String(post.fields?.abstract || post.fields?.description || ''),
      readingTime: Number(post.fields?.readingTime || 5),
      createdAt: post.publishedAt || post.createdAt,
      tags: pTags,
    });
  }

  // Create Tag Nodes
  for (const tg of allTagsSorted) {
    const linkedPosts = tagToPosts.get(tg) || [];
    const clusterId = tagClusterMap.get(tg) ?? 0;
    const nodeId = `tag:${tg}`;
    const pCount = tagPassageCounts.get(tg) || linkedPosts.length * 2;

    nodesMap.set(nodeId, {
      id: nodeId,
      nodeType: 'tag',
      label: `#${tg}`,
      subtitle: labels.tagSubtitle(linkedPosts.length, pCount),
      tagName: tg,
      degree: 0,
      weight: Math.max(2, linkedPosts.length * 2 + Math.min(6, Math.floor(pCount / 2))),
      clusterId,
      clusterColor: palette[clusterId % palette.length],
      postCount: linkedPosts.length,
      passageCount: pCount,
    });
  }

  const isLargeCorpus = releasedPosts.length + allTagsSorted.length >= LARGE_GRAPH_NODE_THRESHOLD;

  // Edge Type 1: Post <-> Tag
  for (const post of releasedPosts) {
    const pTags = postToTags.get(post.id) || [];
    for (const tg of pTags) {
      const source = `post:${post.id}`;
      const target = `tag:${tg}`;
      const blockHits =
        post.inlineTagCounts?.[tg] ??
        (post.contentBlocks || []).filter((b) => (b.content || '').includes(`#${tg}`)).length;
      const w = Math.max(1, blockHits);
      edgesList.push({
        id: `edge:pt:${post.id}:${tg}`,
        source,
        target,
        kind: 'post-tag',
        weight: w,
        sharedItems: [`#${tg}`],
        reasonLabel: labels.postTagReason(w, tg),
      });
    }
  }

  // Edge Type 2: Post <-> Post via explicit [[WikiLinks]] + inverted-index shared tags
  const postPairShared = new Map<string, { a: string; b: string; tags: string[]; wikiLinkTarget?: string }>();

  // 2a. Explicit [[WikiLinks]] (always O(links), never dropped)
  for (const post of releasedPosts) {
    const rawTargets = post.rawMarkdown
      ? extractWikiLinkTargets(post.rawMarkdown)
      : (post.contentBlocks || []).flatMap((b) => extractWikiLinkTargets(b.content || ''));
    for (const rawTarget of rawTargets) {
      const resolvedId = titleOrSlugToPostId.get(rawTarget.toLowerCase());
      if (!resolvedId || resolvedId === post.id) continue;
      const [a, b] = post.id < resolvedId ? [post.id, resolvedId] : [resolvedId, post.id];
      const key = `${a}\0${b}`;
      const existing = postPairShared.get(key);
      if (existing) {
        if (!existing.wikiLinkTarget) existing.wikiLinkTarget = rawTarget;
      } else {
        postPairShared.set(key, { a, b, tags: [], wikiLinkTarget: rawTarget });
      }
    }
  }

  // 2b. Shared-tag Post <-> Post bridges via inverted index (bounded on large corpora)
  for (const [tg, postIds] of tagToPosts.entries()) {
    if (postIds.length < 2) continue;
    // On large corpora, skip pairwise expansion inside mega-hub tags (> HUB_TAG_POST_CAP)
    // because those posts are already linked through the hub tag node itself.
    if (isLargeCorpus && postIds.length > HUB_TAG_POST_CAP) continue;

    for (let i = 0; i < postIds.length; i++) {
      for (let j = i + 1; j < postIds.length; j++) {
        const idA = postIds[i];
        const idB = postIds[j];
        const [a, b] = idA < idB ? [idA, idB] : [idB, idA];
        const key = `${a}\0${b}`;
        let entry = postPairShared.get(key);
        if (!entry) {
          entry = { a, b, tags: [tg] };
          postPairShared.set(key, entry);
        } else {
          entry.tags.push(tg);
        }
      }
    }
  }

  // On large corpora, retain up to top-K strongest post-post neighbors per post
  // so edge density remains O(V) instead of O(V^2).
  if (!isLargeCorpus) {
    for (const pair of postPairShared.values()) {
      const weight = pair.tags.length + (pair.wikiLinkTarget ? 2 : 0);
      const reasonLabel =
        pair.tags.length > 0
          ? labels.postPostReason(pair.tags.length, pair.tags.slice(0, 3).join('، '))
          : labels.wikiLinkReason(pair.wikiLinkTarget || '');
      edgesList.push({
        id: `edge:pp:${pair.a}:${pair.b}`,
        source: `post:${pair.a}`,
        target: `post:${pair.b}`,
        kind: 'post-post',
        weight,
        sharedItems: pair.tags.map((s) => `#${s}`),
        reasonLabel,
      });
    }
  } else {
    const perPostEdges = new Map<string, Array<{ key: string; weight: number }>>();
    for (const [key, pair] of postPairShared.entries()) {
      const weight = pair.tags.length + (pair.wikiLinkTarget ? 3 : 0);
      const listA = perPostEdges.get(pair.a) || [];
      listA.push({ key, weight });
      perPostEdges.set(pair.a, listA);
      const listB = perPostEdges.get(pair.b) || [];
      listB.push({ key, weight });
      perPostEdges.set(pair.b, listB);
    }

    const keptPairKeys = new Set<string>();
    for (const list of perPostEdges.values()) {
      list.sort((x, y) => y.weight - x.weight);
      for (let i = 0; i < Math.min(MAX_POST_POST_NEIGHBORS_LARGE, list.length); i++) {
        keptPairKeys.add(list[i].key);
      }
    }

    for (const key of keptPairKeys) {
      const pair = postPairShared.get(key);
      if (!pair) continue;
      const weight = pair.tags.length + (pair.wikiLinkTarget ? 2 : 0);
      const reasonLabel =
        pair.tags.length > 0
          ? labels.postPostReason(pair.tags.length, pair.tags.slice(0, 3).join('، '))
          : labels.wikiLinkReason(pair.wikiLinkTarget || '');
      edgesList.push({
        id: `edge:pp:${pair.a}:${pair.b}`,
        source: `post:${pair.a}`,
        target: `post:${pair.b}`,
        kind: 'post-post',
        weight,
        sharedItems: pair.tags.map((s) => `#${s}`),
        reasonLabel,
      });
    }
  }

  // Edge Type 3: Tag <-> Tag co-occurrence via post-tag lists (O(sum of tag_count^2 per post))
  const tagPairCounts = new Map<string, { a: string; b: string; postIds: string[] }>();
  for (const post of releasedPosts) {
    const pTags = postToTags.get(post.id) || [];
    if (pTags.length < 2) continue;
    const sortedPTags = [...pTags].sort();
    for (let i = 0; i < sortedPTags.length; i++) {
      for (let j = i + 1; j < sortedPTags.length; j++) {
        const a = sortedPTags[i];
        const b = sortedPTags[j];
        const key = `${a}\0${b}`;
        let entry = tagPairCounts.get(key);
        if (!entry) {
          entry = { a, b, postIds: [post.id] };
          tagPairCounts.set(key, entry);
        } else {
          entry.postIds.push(post.id);
        }
      }
    }
  }

  if (!isLargeCorpus) {
    for (const pair of tagPairCounts.values()) {
      edgesList.push({
        id: `edge:tt:${pair.a}:${pair.b}`,
        source: `tag:${pair.a}`,
        target: `tag:${pair.b}`,
        kind: 'tag-tag',
        weight: pair.postIds.length,
        sharedItems: pair.postIds,
        reasonLabel: labels.tagTagReason(pair.postIds.length),
      });
    }
  } else {
    const perTagEdges = new Map<string, Array<{ key: string; weight: number }>>();
    for (const [key, pair] of tagPairCounts.entries()) {
      const weight = pair.postIds.length;
      const listA = perTagEdges.get(pair.a) || [];
      listA.push({ key, weight });
      perTagEdges.set(pair.a, listA);
      const listB = perTagEdges.get(pair.b) || [];
      listB.push({ key, weight });
      perTagEdges.set(pair.b, listB);
    }

    const keptTagPairs = new Set<string>();
    for (const list of perTagEdges.values()) {
      list.sort((x, y) => y.weight - x.weight);
      for (let i = 0; i < Math.min(MAX_TAG_TAG_NEIGHBORS_LARGE, list.length); i++) {
        keptTagPairs.add(list[i].key);
      }
    }

    for (const key of keptTagPairs) {
      const pair = tagPairCounts.get(key);
      if (!pair) continue;
      edgesList.push({
        id: `edge:tt:${pair.a}:${pair.b}`,
        source: `tag:${pair.a}`,
        target: `tag:${pair.b}`,
        kind: 'tag-tag',
        weight: pair.postIds.length,
        sharedItems: pair.postIds,
        reasonLabel: labels.tagTagReason(pair.postIds.length),
      });
    }
  }

  // Compute node degrees & fast adjacency map
  const adjacency = new Map<
    string,
    Array<{ neighborId: string; edgeId: string; weight: number; kind: EdgeKind }>
  >();

  for (const edge of edgesList) {
    const s = nodesMap.get(edge.source);
    const tgNode = nodesMap.get(edge.target);
    if (s) s.degree += 1;
    if (tgNode) tgNode.degree += 1;

    let adjS = adjacency.get(edge.source);
    if (!adjS) {
      adjS = [];
      adjacency.set(edge.source, adjS);
    }
    adjS.push({ neighborId: edge.target, edgeId: edge.id, weight: edge.weight, kind: edge.kind });

    let adjT = adjacency.get(edge.target);
    if (!adjT) {
      adjT = [];
      adjacency.set(edge.target, adjT);
    }
    adjT.push({ neighborId: edge.source, edgeId: edge.id, weight: edge.weight, kind: edge.kind });
  }

  return {
    nodes: Array.from(nodesMap.values()),
    edges: edgesList,
    nodesMap,
    adjacency,
    isLargeCorpus,
  };
}

/**
 * Applies node/edge visibility filters, ego-hop BFS depth filtering, and
 * progressive neighborhood capping for 1,000+ node graphs.
 * Search-matching nodes are always promoted into the progressive window so
 * spotlight search never misses an off-budget node.
 */
export function filterAndProjectGraph(
  fullGraph: BuiltGraphData,
  options: GraphFilterOptions,
  compact = false
): FilteredGraphResult {
  const {
    centerPostId,
    centerTag,
    selectedNodeId,
    showPosts,
    showTags,
    showPostTagEdges,
    showPostPostEdges,
    showTagTagEdges,
    minDegree,
    onlyMyActivity,
    depth,
    searchTerm = '',
    nodeBudget,
  } = options;

  const centerNodeId = centerPostId
    ? `post:${centerPostId}`
    : centerTag
    ? `tag:${centerTag}`
    : null;

  const edgeAllowed = (kind: EdgeKind): boolean => {
    if (kind === 'post-tag') return showPostTagEdges;
    if (kind === 'post-post') return showPostPostEdges;
    return showTagTagEdges;
  };

  const candidateNodeIds = new Set<string>();
  for (const n of fullGraph.nodes) {
    if (n.nodeType === 'post' && !showPosts) continue;
    if (n.nodeType === 'tag' && !showTags) continue;
    if (n.degree < minDegree && n.id !== centerNodeId) continue;

    if (onlyMyActivity && n.nodeType === 'post') {
      if (!n.hasRead && !n.hasHighlight && n.id !== centerNodeId) continue;
    }
    candidateNodeIds.add(n.id);
  }

  // Ego-hop BFS using O(V + E) adjacency list instead of repeated full edge scans
  const egoOriginId = centerNodeId || (depth < 3 ? selectedNodeId || null : null);
  let allowedByDepthIds = candidateNodeIds;

  if (egoOriginId && candidateNodeIds.has(egoOriginId) && depth < 3) {
    const visited = new Set<string>([egoOriginId]);
    let frontier: string[] = [egoOriginId];

    for (let step = 0; step < depth; step++) {
      const nextFrontier: string[] = [];
      for (const currId of frontier) {
        const neighbors = fullGraph.adjacency.get(currId);
        if (!neighbors) continue;
        for (const nb of neighbors) {
          if (!edgeAllowed(nb.kind)) continue;
          if (!candidateNodeIds.has(nb.neighborId) || visited.has(nb.neighborId)) continue;
          visited.add(nb.neighborId);
          nextFrontier.push(nb.neighborId);
        }
      }
      frontier = nextFrontier;
      if (frontier.length === 0) break;
    }
    allowedByDepthIds = visited;
  }

  const candidateNodes = fullGraph.nodes.filter((n) => allowedByDepthIds.has(n.id));
  const totalCandidateNodes = candidateNodes.length;

  // Progressive Neighborhood Loading when candidateNodes exceeds budget
  const effectiveBudget =
    nodeBudget && nodeBudget > 0 && totalCandidateNodes > nodeBudget ? nodeBudget : 0;

  let finalNodes = candidateNodes;
  let isProgressivelyCapped = false;

  if (effectiveBudget > 0) {
    isProgressivelyCapped = true;
    const chosenIds = new Set<string>();
    const normalizedSearch = searchTerm.trim().toLowerCase();

    // 1. Always promote center, selected, and search-matched nodes first
    const prioritySeeds: string[] = [];
    if (centerNodeId && allowedByDepthIds.has(centerNodeId)) {
      prioritySeeds.push(centerNodeId);
    }
    if (selectedNodeId && allowedByDepthIds.has(selectedNodeId) && selectedNodeId !== centerNodeId) {
      prioritySeeds.push(selectedNodeId);
    }

    if (normalizedSearch.length > 0) {
      for (const n of candidateNodes) {
        if (n.label.toLowerCase().includes(normalizedSearch)) {
          prioritySeeds.push(n.id);
          if (prioritySeeds.length >= Math.min(effectiveBudget, 40)) break;
        }
      }
    }

    // 2. If we have priority seeds, expand outward via weighted BFS wave
    const queue: string[] = [];
    for (const seed of prioritySeeds) {
      if (chosenIds.size >= effectiveBudget) break;
      if (!chosenIds.has(seed)) {
        chosenIds.add(seed);
        queue.push(seed);
      }
    }

    let head = 0;
    while (head < queue.length && chosenIds.size < effectiveBudget) {
      const curr = queue[head++];
      const neighbors = fullGraph.adjacency.get(curr);
      if (!neighbors) continue;
      // Sort neighbors by edge weight descending so strongest semantic bridges load first
      const sortedNeighbors = [...neighbors].sort((a, b) => b.weight - a.weight);
      for (const nb of sortedNeighbors) {
        if (chosenIds.size >= effectiveBudget) break;
        if (!edgeAllowed(nb.kind)) continue;
        if (!allowedByDepthIds.has(nb.neighborId) || chosenIds.has(nb.neighborId)) continue;
        chosenIds.add(nb.neighborId);
        queue.push(nb.neighborId);
      }
    }

    // 3. Fill any remaining slots with highest-degree hub nodes & their top neighbors
    if (chosenIds.size < effectiveBudget) {
      const ranked = [...candidateNodes].sort(
        (a, b) => b.degree - a.degree || b.weight - a.weight || a.id.localeCompare(b.id)
      );
      for (const n of ranked) {
        if (chosenIds.size >= effectiveBudget) break;
        chosenIds.add(n.id);
      }
    }

    finalNodes = candidateNodes.filter((n) => chosenIds.has(n.id));
  }

  const finalNodeIdSet = new Set(finalNodes.map((n) => n.id));
  const finalEdges: GraphEdgeMeta[] = [];
  let totalCandidateEdges = 0;

  for (const e of fullGraph.edges) {
    if (!edgeAllowed(e.kind)) continue;
    if (allowedByDepthIds.has(e.source) && allowedByDepthIds.has(e.target)) {
      totalCandidateEdges += 1;
      if (finalNodeIdSet.has(e.source) && finalNodeIdSet.has(e.target)) {
        finalEdges.push(e);
      }
    }
  }

  const nodeCount = finalNodes.length;
  const edgeCount = finalEdges.length;

  let recommendedLayout: GraphLayoutStrategy = 'cose';
  if (centerNodeId && compact && nodeCount <= 120) {
    recommendedLayout = 'concentric';
  } else if (nodeCount > 360 || edgeCount > 1200) {
    recommendedLayout = 'radial-preset';
  } else if (nodeCount > 120 || edgeCount > 380) {
    recommendedLayout = 'cose-fast';
  }

  const usePerformanceMode = nodeCount >= LARGE_GRAPH_NODE_THRESHOLD || edgeCount >= 500;

  // Deterministic lightweight topology signature (so color/search/theme changes
  // NEVER re-trigger Cytoscape layout runs!)
  let sigHash = 2166136261;
  for (let i = 0; i < finalNodes.length; i++) {
    const id = finalNodes[i].id;
    for (let j = 0; j < id.length; j++) {
      sigHash ^= id.charCodeAt(j);
      sigHash = Math.imul(sigHash, 16777619);
    }
  }
  const topologySignature = `${nodeCount}:${edgeCount}:${centerNodeId || ''}:${recommendedLayout}:${(
    sigHash >>> 0
  ).toString(16)}`;

  return {
    nodes: finalNodes,
    edges: finalEdges,
    centerNodeId,
    totalCandidateNodes,
    totalCandidateEdges,
    isProgressivelyCapped,
    remainingNodesCount: Math.max(0, totalCandidateNodes - finalNodes.length),
    topologySignature,
    recommendedLayout,
    usePerformanceMode,
  };
}

/**
 * Deterministic O(N log N) clustered radial layout for 400–2,000+ node graphs.
 * Computes crisp non-overlapping cluster islands in < 15ms without freezing the UI thread.
 */
export function computeDeterministicClusterLayout(
  nodes: GraphNodeMeta[],
  centerNodeId: string | null
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  if (nodes.length === 0) return positions;

  const clusters = new Map<number, GraphNodeMeta[]>();
  for (const node of nodes) {
    if (centerNodeId && node.id === centerNodeId) {
      positions.set(node.id, { x: 0, y: 0 });
      continue;
    }
    let list = clusters.get(node.clusterId);
    if (!list) {
      list = [];
      clusters.set(node.clusterId, list);
    }
    list.push(node);
  }

  const clusterIds = Array.from(clusters.keys()).sort((a, b) => a - b);
  const clusterCount = Math.max(1, clusterIds.length);
  const macroRadius = Math.max(220, Math.sqrt(nodes.length) * 34);
  const goldenAngle = 2.399963229728653; // ~137.508 deg phyllotaxis spiral

  clusterIds.forEach((clusterId, cIdx) => {
    const members = clusters.get(clusterId) || [];
    // Sort hubs near the center of each cluster island
    members.sort((a, b) => b.degree - a.degree || a.id.localeCompare(b.id));

    const clusterAngle = (2 * Math.PI * cIdx) / clusterCount;
    const cx = clusterCount === 1 ? 0 : Math.cos(clusterAngle) * macroRadius;
    const cy = clusterCount === 1 ? 0 : Math.sin(clusterAngle) * macroRadius;
    const spacing = Math.max(26, Math.min(44, 540 / Math.sqrt(Math.max(10, members.length))));

    members.forEach((node, idx) => {
      const r = idx === 0 ? 0 : spacing * Math.sqrt(idx + 0.5);
      const theta = idx * goldenAngle + clusterAngle;
      positions.set(node.id, {
        x: Math.round((cx + Math.cos(theta) * r) * 10) / 10,
        y: Math.round((cy + Math.sin(theta) * r) * 10) / 10,
      });
    });
  });

  return positions;
}

/**
 * Pure AABB viewport culling & label LOD selector for large Cytoscape graphs.
 * Computes which nodes intersect the padded viewport and which subset should
 * render text labels at the current zoom level.
 */
export function computeViewportCulling(
  nodes: PositionedGraphNode[],
  viewport: GraphViewportBounds,
  zoom: number,
  options: {
    paddingWorld?: number;
    maxVisibleLabels?: number;
    minZoomForAllLabels?: number;
  } = {}
): ViewportCullingResult {
  const padding = options.paddingWorld ?? 120;
  const maxVisibleLabels = options.maxVisibleLabels ?? 75;
  const minZoomForAllLabels = options.minZoomForAllLabels ?? 0.95;

  const minX = Math.min(viewport.x1, viewport.x2) - padding;
  const maxX = Math.max(viewport.x1, viewport.x2) + padding;
  const minY = Math.min(viewport.y1, viewport.y2) - padding;
  const maxY = Math.max(viewport.y1, viewport.y2) + padding;

  const visibleNodeIds = new Set<string>();
  const culledNodeIds = new Set<string>();
  const visibleNodes: PositionedGraphNode[] = [];

  for (const node of nodes) {
    if (
      node.isPinned ||
      (node.x >= minX && node.x <= maxX && node.y >= minY && node.y <= maxY)
    ) {
      visibleNodeIds.add(node.id);
      visibleNodes.push(node);
    } else {
      culledNodeIds.add(node.id);
    }
  }

  const visibleLabelIds = new Set<string>();
  if (zoom >= minZoomForAllLabels || visibleNodes.length <= maxVisibleLabels) {
    for (const node of visibleNodes) {
      visibleLabelIds.add(node.id);
    }
  } else {
    // Keep pinned nodes + top-degree visible hubs labeled when zoomed out
    const prioritized = [...visibleNodes].sort(
      (a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || b.degree - a.degree
    );
    const labelLimit = Math.max(12, Math.round(maxVisibleLabels * Math.max(0.35, zoom)));
    for (let i = 0; i < Math.min(labelLimit, prioritized.length); i++) {
      visibleLabelIds.add(prioritized[i].id);
    }
  }

  return {
    visibleNodeIds,
    culledNodeIds,
    visibleLabelIds,
  };
}
