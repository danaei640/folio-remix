import { describe, it, expect } from 'vitest';
import {
  buildKnowledgeGraphData,
  computeDeterministicClusterLayout,
  computeViewportCulling,
  DEFAULT_PROGRESSIVE_NODE_BUDGET,
  extractWikiLinkTargets,
  filterAndProjectGraph,
  type GraphBuildLabels,
  type PositionedGraphNode,
} from './knowledgeGraphEngine';
import type { PostRecord } from '../types/folio';

const TEST_LABELS: GraphBuildLabels = {
  editorialNote: 'Editorial Note',
  tagSubtitle: (posts, passages) => `${posts} posts • ${passages} passages`,
  postTagReason: (count, tag) => `${count} mentions of #${tag}`,
  postPostReason: (count, tags) => `${count} shared tags (${tags})`,
  wikiLinkReason: (target) => `WikiLink to ${target}`,
  tagTagReason: (count) => `Co-occurs in ${count} posts`,
};

function makePost(overrides: Partial<PostRecord> & { id: string; title: string }): PostRecord {
  const now = '2026-12-01T10:00:00.000Z';
  return {
    id: overrides.id,
    slug: overrides.slug ?? overrides.id,
    title: overrides.title,
    coverImage: null,
    status: overrides.status ?? 'RELEASED',
    direction: 'RTL',
    justifyParagraphs: true,
    contentBlocks: overrides.contentBlocks ?? [
      { id: `${overrides.id}-b1`, type: 'paragraph', content: 'متن نمونه پژوهشی.' },
    ],
    rawMarkdown: overrides.rawMarkdown ?? '',
    obsidianFolder: null,
    authorId: 'u1',
    authorName: 'محقق',
    authorUsername: 'researcher',
    lock: null,
    createdAt: now,
    updatedAt: now,
    publishedAt: now,
    fields: overrides.fields ?? { readingTime: 5 },
    tags: overrides.tags ?? [],
    inlineTags: overrides.inlineTags,
    inlineTagCounts: overrides.inlineTagCounts,
    blockCount: overrides.blockCount,
  };
}

function generateLargeCorpus(postCount: number, tagCount: number): PostRecord[] {
  const tagPool = Array.from({ length: tagCount }, (_, i) => `موضوع-${i + 1}`);
  const posts: PostRecord[] = [];
  for (let i = 0; i < postCount; i++) {
    // Give each post 1 hub tag + 2 cluster-local tags so the graph has realistic hubs + clusters
    const clusterSize = Math.max(1, Math.floor(tagCount / 15));
    const clusterIdx = i % 15;
    const stepInCluster = Math.floor(i / 15);
    const clusterBase = clusterIdx * clusterSize;
    const t1 = tagPool[i % 4]; // mega-hub tag (shared by ~250 posts)
    const t2 = tagPool[(clusterBase + (stepInCluster % clusterSize)) % tagCount];
    const t3 = tagPool[(clusterBase + ((stepInCluster + 3) % clusterSize)) % tagCount];
    const nextPostIdx = (i + 1) % postCount;
    posts.push(
      makePost({
        id: `post-${i}`,
        slug: `post-${i}`,
        title: `رساله پژوهشی شماره ${i}`,
        tags: Array.from(new Set([t1, t2, t3])),
        rawMarkdown: i % 5 === 0 ? `ارجاع به [[post-${nextPostIdx}]]` : '',
        blockCount: 6,
        contentBlocks: [],
      })
    );
  }
  return posts;
}

describe('knowledgeGraphEngine — correctness & 1,000+ node scalability', () => {
  it('extracts WikiLink targets ignoring aliases and heading anchors', () => {
    const links = extractWikiLinkTargets(
      'See [[معماری کویر|کویر]] and [[کاشی فیروزه‌ای#تاریخچه]] plus [[سفالینه]].'
    );
    expect(links).toEqual(['معماری کویر', 'کاشی فیروزه‌ای', 'سفالینه']);
  });

  it('builds post-tag, shared-tag post-post, explicit WikiLink, and tag-tag edges cleanly', () => {
    const posts = [
      makePost({
        id: 'p1',
        title: 'هندسه کویر',
        tags: ['معماری', 'تاریخ'],
        rawMarkdown: 'مقایسه با [[کاشی نیشابور]]',
      }),
      makePost({
        id: 'p2',
        title: 'بادگیر یزد',
        tags: ['معماری'],
      }),
      makePost({
        id: 'p3',
        title: 'کاشی نیشابور',
        tags: ['سفال'],
      }),
      makePost({
        id: 'p-draft',
        title: 'پیش‌نویس محرمانه',
        status: 'DRAFT',
        tags: ['معماری'],
      }),
    ];

    const built = buildKnowledgeGraphData(posts, {
      isDark: false,
      readPostIds: new Set(['p1']),
      highlightedPostIds: new Set(['p2']),
      labels: TEST_LABELS,
    });

    // Draft post excluded
    expect(built.nodesMap.has('post:p-draft')).toBe(false);
    expect(built.nodes.filter((n) => n.nodeType === 'post')).toHaveLength(3);
    expect(built.nodes.filter((n) => n.nodeType === 'tag')).toHaveLength(3);

    // Shared-tag edge p1 <-> p2
    expect(built.edges.some((e) => e.id === 'edge:pp:p1:p2' && e.kind === 'post-post')).toBe(true);
    // Explicit WikiLink edge p1 <-> p3 even with no shared tags
    expect(built.edges.some((e) => e.id === 'edge:pp:p1:p3' && e.kind === 'post-post')).toBe(true);
    // Tag co-occurrence edge معماری <-> تاریخ
    expect(built.edges.some((e) => e.kind === 'tag-tag')).toBe(true);
    // Activity flags preserved
    expect(built.nodesMap.get('post:p1')?.hasRead).toBe(true);
    expect(built.nodesMap.get('post:p2')?.hasHighlight).toBe(true);
  });

  it('applies ego-hop BFS depth filtering accurately using adjacency lists', () => {
    const posts = [
      makePost({ id: 'a', title: 'A', tags: ['t1'] }),
      makePost({ id: 'b', title: 'B', tags: ['t1', 't2'] }),
      makePost({ id: 'c', title: 'C', tags: ['t2', 't3'] }),
      makePost({ id: 'd', title: 'D', tags: ['t3'] }),
    ];
    const built = buildKnowledgeGraphData(posts, {
      isDark: false,
      readPostIds: new Set(),
      highlightedPostIds: new Set(),
      labels: TEST_LABELS,
    });

    const hop1 = filterAndProjectGraph(built, {
      centerPostId: 'a',
      showPosts: true,
      showTags: true,
      showPostTagEdges: true,
      showPostPostEdges: true,
      showTagTagEdges: false,
      minDegree: 0,
      onlyMyActivity: false,
      depth: 1,
    });

    const hop1Ids = new Set(hop1.nodes.map((n) => n.id));
    expect(hop1Ids.has('post:a')).toBe(true);
    expect(hop1Ids.has('tag:t1')).toBe(true);
    expect(hop1Ids.has('post:b')).toBe(true);
    expect(hop1Ids.has('post:d')).toBe(false);
  });

  it('keeps topologySignature invariant to non-structural changes and shifts on filter changes', () => {
    const posts = [
      makePost({ id: 'p1', title: 'Alpha', tags: ['t1'] }),
      makePost({ id: 'p2', title: 'Beta', tags: ['t1', 't2'] }),
    ];
    const built = buildKnowledgeGraphData(posts, {
      isDark: false,
      readPostIds: new Set(),
      highlightedPostIds: new Set(),
      labels: TEST_LABELS,
    });

    const baseOpts = {
      showPosts: true,
      showTags: true,
      showPostTagEdges: true,
      showPostPostEdges: true,
      showTagTagEdges: true,
      minDegree: 0,
      onlyMyActivity: false,
      depth: 3 as const,
      nodeBudget: DEFAULT_PROGRESSIVE_NODE_BUDGET,
    };

    const resA = filterAndProjectGraph(built, { ...baseOpts, searchTerm: '' });
    const resB = filterAndProjectGraph(built, { ...baseOpts, searchTerm: 'Alpha' });
    const resC = filterAndProjectGraph(built, { ...baseOpts, showTags: false });

    // On uncapped graphs, searchTerm does not alter graph topology (so layout never re-runs!)
    expect(resA.topologySignature).toBe(resB.topologySignature);
    // Changing visible node types alters topology signature
    expect(resA.topologySignature).not.toBe(resC.topologySignature);
  });

  it('promotes off-budget search matches into the progressive window on large graphs', () => {
    const posts = generateLargeCorpus(400, 60);
    posts.push(
      makePost({
        id: 'rare-manuscript',
        title: 'نسخه نادر اسطرلاب سمرقند',
        tags: ['نجوم-کهن'],
      })
    );

    const built = buildKnowledgeGraphData(posts, {
      isDark: false,
      readPostIds: new Set(),
      highlightedPostIds: new Set(),
      labels: TEST_LABELS,
    });

    const projected = filterAndProjectGraph(built, {
      showPosts: true,
      showTags: true,
      showPostTagEdges: true,
      showPostPostEdges: true,
      showTagTagEdges: true,
      minDegree: 0,
      onlyMyActivity: false,
      depth: 3,
      nodeBudget: 100,
      searchTerm: 'اسطرلاب',
    });

    expect(projected.isProgressivelyCapped).toBe(true);
    expect(projected.nodes).toHaveLength(100);
    expect(projected.nodes.some((n) => n.id === 'post:rare-manuscript')).toBe(true);
  });

  it('benchmarks 1,200+ node corpus build, progressive slice, radial layout, and viewport culling within strict budgets', () => {
    const posts = generateLargeCorpus(1050, 180); // 1,230 nodes total

    const t0 = performance.now();
    const built = buildKnowledgeGraphData(posts, {
      isDark: true,
      readPostIds: new Set(['post-0', 'post-10']),
      highlightedPostIds: new Set(['post-5']),
      labels: TEST_LABELS,
    });
    const buildMs = performance.now() - t0;

    expect(built.nodes.length).toBe(1230);
    expect(built.isLargeCorpus).toBe(true);
    // Edge explosion prevented (naive O(N^2) would create >120,000 edges; bounded stays < 15,000)
    expect(built.edges.length).toBeLessThan(15000);
    expect(buildMs).toBeLessThan(800);

    // 1. Progressive neighborhood slice
    const t1 = performance.now();
    const progressive = filterAndProjectGraph(built, {
      centerPostId: 'post-0',
      showPosts: true,
      showTags: true,
      showPostTagEdges: true,
      showPostPostEdges: true,
      showTagTagEdges: true,
      minDegree: 0,
      onlyMyActivity: false,
      depth: 3,
      nodeBudget: DEFAULT_PROGRESSIVE_NODE_BUDGET,
    });
    const progressiveMs = performance.now() - t1;

    expect(progressive.nodes.length).toBe(DEFAULT_PROGRESSIVE_NODE_BUDGET);
    expect(progressive.isProgressivelyCapped).toBe(true);
    expect(progressive.remainingNodesCount).toBe(1230 - DEFAULT_PROGRESSIVE_NODE_BUDGET);
    expect(progressiveMs).toBeLessThan(150);

    // 2. Uncapped full 1,230-node projection selects radial-preset + performance mode
    const fullProjected = filterAndProjectGraph(built, {
      showPosts: true,
      showTags: true,
      showPostTagEdges: true,
      showPostPostEdges: true,
      showTagTagEdges: true,
      minDegree: 0,
      onlyMyActivity: false,
      depth: 3,
      nodeBudget: 0,
    });
    expect(fullProjected.nodes.length).toBe(1230);
    expect(fullProjected.recommendedLayout).toBe('radial-preset');
    expect(fullProjected.usePerformanceMode).toBe(true);

    // 3. Deterministic cluster radial layout for all 1,230 nodes
    const t2 = performance.now();
    const positions = computeDeterministicClusterLayout(fullProjected.nodes, 'post:post-0');
    const layoutMs = performance.now() - t2;

    expect(positions.size).toBe(1230);
    expect(positions.get('post:post-0')).toEqual({ x: 0, y: 0 });
    expect(layoutMs).toBeLessThan(100);

    // 4. Viewport culling on all 1,230 positioned nodes
    const positionedNodes: PositionedGraphNode[] = fullProjected.nodes.map((n) => {
      const p = positions.get(n.id)!;
      return {
        id: n.id,
        x: p.x,
        y: p.y,
        degree: n.degree,
        isPinned: n.id === 'post:post-999',
      };
    });

    const t3 = performance.now();
    const culled = computeViewportCulling(
      positionedNodes,
      { x1: -200, y1: -200, x2: 200, y2: 200 },
      0.55
    );
    const cullMs = performance.now() - t3;

    expect(culled.visibleNodeIds.size + culled.culledNodeIds.size).toBe(1230);
    expect(culled.culledNodeIds.size).toBeGreaterThan(200);
    // Pinned node stays visible and labeled even outside viewport bounds
    expect(culled.visibleNodeIds.has('post:post-999')).toBe(true);
    expect(culled.visibleLabelIds.has('post:post-999')).toBe(true);
    // Label LOD bounds label density when zoomed out
    expect(culled.visibleLabelIds.size).toBeLessThanOrEqual(75);
    expect(cullMs).toBeLessThan(50);
  });
});
