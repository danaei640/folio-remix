import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { Core } from 'cytoscape';
import {
  Network,
  FileText,
  Hash,
  Layers,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Sparkles,
  ArrowUpLeft,
  X,
  Check,
  Maximize2,
  Minimize2,
  Bookmark,
  Plus,
} from 'lucide-react';
import type { PostRecord, VisitorProfile } from '../types/folio';
import { formatDateShort } from '../lib/utils';
import { t, toPersianDigits } from '../lib/i18n';
import { matchGraphShortcut } from '../lib/keyboardShortcuts';
import {
  buildKnowledgeGraphData,
  computeDeterministicClusterLayout,
  computeViewportCulling,
  DEFAULT_PROGRESSIVE_NODE_BUDGET,
  extractWikiLinkTargets,
  filterAndProjectGraph,
  PROGRESSIVE_LOAD_STEP,
  type ColorByMode,
  type GraphEdgeMeta,
  type GraphLayoutStrategy,
  type GraphNodeMeta,
  type PositionedGraphNode,
} from '../lib/knowledgeGraphEngine';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';
import { Input } from './ui/input';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

export { extractWikiLinkTargets };

interface KnowledgeGraphViewProps {
  posts: PostRecord[];
  onNavigate?: (path: string) => void;
  onNavigatePost?: (postId: string) => void;
  onNavigateTag?: (tagName: string) => void;
  centerPostId?: string;
  centerTag?: string;
  title?: string;
  subtitle?: string;
  heightClass?: string;
  compact?: boolean;
  visitorProfile?: VisitorProfile | null;
}

function detectDarkMode(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('dark');
}

function buildCytoscapeStylesheet(
  isDark: boolean,
  compact: boolean,
  usePerformanceMode: boolean
): cytoscape.StylesheetStyle[] {
  return [
    {
      selector: 'node',
      style: {
        label: 'data(label)',
        'background-color': 'data(bgColor)',
        width: 'data(size)',
        height: 'data(size)',
        'font-family': 'Vazirmatn, sans-serif',
        'font-size': compact ? '10px' : '11px',
        'font-weight': 600,
        color: isDark ? '#F1F5F9' : '#0F172A',
        'text-valign': 'bottom',
        'text-halign': 'center',
        'text-margin-y': 6,
        'text-wrap': 'wrap',
        'text-max-width': '130px',
        'text-background-color': isDark ? '#0B111E' : '#F8FAFC',
        'text-background-opacity': usePerformanceMode ? 0.72 : 0.85,
        'text-background-padding': '3px',
        'text-background-shape': 'roundrectangle',
        'min-zoomed-font-size': usePerformanceMode ? 9 : 0,
        'border-width': 'data(borderWidth)',
        'border-color': 'data(borderColor)',
        ...(usePerformanceMode
          ? {}
          : {
              'transition-property': 'background-color, width, height, border-width, opacity',
              'transition-duration': 160,
            }),
      },
    },
    {
      selector: 'node.tag-node',
      style: {
        shape: 'round-diamond',
        'font-family': 'JetBrains Mono, Vazirmatn, monospace',
      },
    },
    {
      selector: 'node.post-node',
      style: {
        shape: 'ellipse',
      },
    },
    {
      selector: 'node.label-hidden',
      style: {
        'text-opacity': 0,
        'text-background-opacity': 0,
      },
    },
    {
      selector: 'node.viewport-culled',
      style: {
        'text-opacity': 0,
        'text-background-opacity': 0,
        opacity: 0.05,
        events: 'no',
      },
    },
    {
      selector: 'edge',
      style: {
        width: 'data(weight)',
        'line-color': 'data(lineColor)',
        'line-style': 'data(lineStyle)' as unknown as cytoscape.Css.LineStyle,
        'curve-style': usePerformanceMode ? 'haystack' : 'bezier',
        opacity: usePerformanceMode ? 0.42 : 0.68,
        ...(usePerformanceMode
          ? {}
          : {
              'transition-property': 'line-color, width, opacity',
              'transition-duration': 160,
            }),
      },
    },
    {
      selector: 'edge.viewport-culled',
      style: {
        display: 'none',
      },
    },
    {
      selector: '.dimmed',
      style: {
        opacity: 0.16,
      },
    },
    {
      selector: 'node.highlighted',
      style: {
        'border-width': 4,
        'border-color': isDark ? '#38BDF8' : '#1E40AF',
        opacity: 1,
        'text-opacity': 1,
        'text-background-opacity': 0.9,
        'z-index': 999,
      },
    },
    {
      selector: 'edge.highlighted',
      style: {
        opacity: 1,
        width: 3.2,
        'line-color': isDark ? '#38BDF8' : '#1E40AF',
        'z-index': 998,
        display: 'element',
      },
    },
  ];
}

function computeNodeVisualData(
  node: GraphNodeMeta,
  centerNodeId: string | null,
  isDark: boolean,
  colorBy: ColorByMode,
  normalizedSearch: string
) {
  const isCenter = node.id === centerNodeId;
  const isSearchMatch =
    normalizedSearch.length > 0 && node.label.toLowerCase().includes(normalizedSearch);

  let bgColor =
    node.nodeType === 'post'
      ? isDark
        ? '#38BDF8'
        : '#1E40AF'
      : isDark
      ? '#60A5FA'
      : '#0284C7';

  if (colorBy === 'cluster') {
    bgColor = node.clusterColor;
  } else if (colorBy === 'activity') {
    if (node.hasHighlight) {
      bgColor = isDark ? '#EAB308' : '#CA8A04';
    } else if (node.hasRead) {
      bgColor = isDark ? '#38BDF8' : '#1E40AF';
    } else {
      bgColor = isDark ? '#475569' : '#94A3B8';
    }
  }

  const baseSize =
    node.nodeType === 'post'
      ? Math.min(48, 22 + node.degree * 3 + Math.min(10, node.weight))
      : Math.min(42, 18 + node.degree * 2.5);

  return {
    id: node.id,
    label: node.label.length > 26 ? node.label.slice(0, 25) + '…' : node.label,
    nodeType: node.nodeType,
    degree: node.degree,
    bgColor,
    size: isCenter ? baseSize + 8 : baseSize,
    borderWidth: isCenter || isSearchMatch ? 4 : node.hasHighlight ? 3 : 1.5,
    borderColor: isSearchMatch
      ? '#EAB308'
      : isCenter
      ? isDark
        ? '#F1F5F9'
        : '#0F172A'
      : node.hasHighlight
      ? '#CA8A04'
      : isDark
      ? '#0B111E'
      : '#F8FAFC',
    isCenter,
    isSearchMatch,
  };
}

function computeEdgeVisualData(edge: GraphEdgeMeta, isDark: boolean) {
  let lineStyle: 'solid' | 'dashed' | 'dotted' = 'solid';
  let lineColor = isDark ? '#334155' : '#CBD5E1';

  if (edge.kind === 'post-post') {
    lineColor = isDark ? '#38BDF8' : '#1E40AF';
    lineStyle = 'solid';
  } else if (edge.kind === 'tag-tag') {
    lineColor = isDark ? '#60A5FA' : '#0284C7';
    lineStyle = 'dashed';
  } else {
    lineColor = isDark ? '#475569' : '#94A3B8';
    lineStyle = 'solid';
  }

  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    kind: edge.kind,
    weight: Math.min(5, Math.max(1.2, edge.weight * 1.1)),
    lineColor,
    lineStyle,
  };
}

export const KnowledgeGraphView: React.FC<KnowledgeGraphViewProps> = ({
  posts,
  onNavigate,
  onNavigatePost,
  onNavigateTag,
  centerPostId,
  centerTag,
  title,
  heightClass,
  compact = false,
  visitorProfile,
}) => {
  const inlineCyRef = useRef<HTMLDivElement | null>(null);
  const modalCyRef = useRef<HTMLDivElement | null>(null);
  const [modalContainer, setModalContainer] = useState<HTMLDivElement | null>(null);
  const setModalCyNode = useCallback((node: HTMLDivElement | null) => {
    modalCyRef.current = node;
    setModalContainer(node);
  }, []);
  const cyInstance = useRef<Core | null>(null);
  const activeLayoutRef = useRef<cytoscape.Layouts | null>(null);
  const lastTopologySigRef = useRef<string>('');
  const cullRafRef = useRef<number | null>(null);
  const graphSearchInputRef = useRef<HTMLInputElement | null>(null);

  const [isDark, setIsDark] = useState<boolean>(detectDarkMode);

  // Controls
  const [depth, setDepth] = useState<1 | 2 | 3>(compact ? 1 : 3);
  const [showPosts, setShowPosts] = useState<boolean>(true);
  const [showTags, setShowTags] = useState<boolean>(true);
  const [showPostTagEdges] = useState<boolean>(true);
  const [showPostPostEdges, setShowPostPostEdges] = useState<boolean>(true);
  const [showTagTagEdges, setShowTagTagEdges] = useState<boolean>(!compact);
  const [minDegree, setMinDegree] = useState<number>(0);
  const [colorBy, setColorBy] = useState<ColorByMode>('type');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [onlyMyActivity, setOnlyMyActivity] = useState<boolean>(false);
  const [isExpandedModal, setIsExpandedModal] = useState<boolean>(false);
  const [showControlsDrawer, setShowControlsDrawer] = useState<boolean>(!compact);
  const [nodeBudget, setNodeBudget] = useState<number>(DEFAULT_PROGRESSIVE_NODE_BUDGET);
  const [layoutRunCounter, setLayoutRunCounter] = useState<number>(0);

  // Interactive Selection / Hover state
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    centerPostId ? `post:${centerPostId}` : centerTag ? `tag:${centerTag}` : null
  );
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  // Stable refs for Cytoscape event handlers (prevents canvas teardown on prop/state updates)
  const selectedNodeIdRef = useRef<string | null>(selectedNodeId);
  selectedNodeIdRef.current = selectedNodeId;
  const searchTermRef = useRef<string>(searchTerm);
  searchTermRef.current = searchTerm;
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  const onNavigatePostRef = useRef(onNavigatePost);
  onNavigatePostRef.current = onNavigatePost;
  const onNavigateTagRef = useRef(onNavigateTag);
  onNavigateTagRef.current = onNavigateTag;

  // Watch dark mode changes on documentElement
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(detectDarkMode());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  // Reader activity lookup sets
  const readPostIds = useMemo(() => {
    const set = new Set<string>();
    (visitorProfile?.readingHistory || []).forEach((r) => set.add(r.postId));
    return set;
  }, [visitorProfile]);

  const highlightedPostIds = useMemo(() => {
    const set = new Set<string>();
    (visitorProfile?.notes || []).forEach((n) => set.add(n.postId));
    (visitorProfile?.likedPostIds || []).forEach((id) => set.add(id));
    return set;
  }, [visitorProfile]);

  const navigateToPostId = useCallback((postId: string) => {
    if (onNavigatePostRef.current) {
      onNavigatePostRef.current(postId);
    } else if (onNavigateRef.current) {
      onNavigateRef.current(`/posts/${postId}`);
    }
  }, []);

  const navigateToTagName = useCallback((tagName: string) => {
    if (onNavigateTagRef.current) {
      onNavigateTagRef.current(tagName);
    } else if (onNavigateRef.current) {
      onNavigateRef.current(`/tags/${encodeURIComponent(tagName)}`);
    }
  }, []);

  // 1. Build Raw Graph Data via Inverted Index (O(N) / top-K bounded on large corpora)
  const fullGraphData = useMemo(
    () =>
      buildKnowledgeGraphData(posts, {
        centerPostId,
        isDark,
        readPostIds,
        highlightedPostIds,
        labels: {
          editorialNote: t('graph.node.editorial_note'),
          tagSubtitle: (postCount, passages) =>
            t('graph.node.tag_subtitle', { posts: postCount, passages }),
          postTagReason: (count, tag) => t('graph.edge.post_tag_reason', { count, tag }),
          postPostReason: (count, tags) => t('graph.edge.post_post_reason', { count, tags }),
          wikiLinkReason: (target) => t('graph.edge.wikilink_reason', { target }),
          tagTagReason: (count) => t('graph.edge.tag_tag_reason', { count }),
        },
      }),
    [posts, centerPostId, isDark, readPostIds, highlightedPostIds]
  );

  // 2. Apply Filters + Ego-Hop Depth + Progressive Neighborhood Budget
  const filteredGraph = useMemo(
    () =>
      filterAndProjectGraph(
        fullGraphData,
        {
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
          searchTerm,
          nodeBudget,
        },
        compact
      ),
    [
      fullGraphData,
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
      searchTerm,
      nodeBudget,
      compact,
    ]
  );

  const usePerformanceModeRef = useRef<boolean>(filteredGraph.usePerformanceMode);
  usePerformanceModeRef.current = filteredGraph.usePerformanceMode;
  const centerNodeIdRef = useRef<string | null>(filteredGraph.centerNodeId);
  centerNodeIdRef.current = filteredGraph.centerNodeId;

  const selectedNodeMeta = useMemo(() => {
    if (!selectedNodeId) return null;
    return fullGraphData.nodesMap.get(selectedNodeId) || null;
  }, [selectedNodeId, fullGraphData]);

  const selectedNodeConnections = useMemo(() => {
    if (!selectedNodeId) return [];
    const conns: Array<{ node: GraphNodeMeta; edge: GraphEdgeMeta }> = [];
    filteredGraph.edges.forEach((e) => {
      if (e.source === selectedNodeId) {
        const targetNode = fullGraphData.nodesMap.get(e.target);
        if (targetNode) conns.push({ node: targetNode, edge: e });
      } else if (e.target === selectedNodeId) {
        const sourceNode = fullGraphData.nodesMap.get(e.source);
        if (sourceNode) conns.push({ node: sourceNode, edge: e });
      }
    });
    return conns.sort((a, b) => b.edge.weight - a.edge.weight);
  }, [selectedNodeId, filteredGraph.edges, fullGraphData.nodesMap]);

  const hoveredEdgeMeta = useMemo(() => {
    if (!hoveredEdgeId) return null;
    return filteredGraph.edges.find((e) => e.id === hoveredEdgeId) || null;
  }, [hoveredEdgeId, filteredGraph.edges]);

  const runViewportCullingNow = useCallback((cy: Core) => {
    if (!usePerformanceModeRef.current) {
      cy.batch(() => {
        cy.elements('.viewport-culled').removeClass('viewport-culled');
        cy.nodes('.label-hidden').removeClass('label-hidden');
      });
      return;
    }

    const extent = cy.extent();
    const zoom = cy.zoom();
    const selId = selectedNodeIdRef.current;
    const ctrId = centerNodeIdRef.current;
    const normalizedSearch = searchTermRef.current.trim().toLowerCase();

    const positioned: PositionedGraphNode[] = [];
    cy.nodes().forEach((n) => {
      const pos = n.position();
      const id = n.id();
      const label = String(n.data('label') || '').toLowerCase();
      const isPinned =
        id === selId ||
        id === ctrId ||
        n.hasClass('highlighted') ||
        (normalizedSearch.length > 0 && label.includes(normalizedSearch));
      positioned.push({
        id,
        x: pos.x,
        y: pos.y,
        degree: Number(n.data('degree') || 0),
        isPinned,
      });
    });

    const result = computeViewportCulling(
      positioned,
      { x1: extent.x1, y1: extent.y1, x2: extent.x2, y2: extent.y2 },
      zoom
    );

    cy.batch(() => {
      cy.nodes().forEach((n) => {
        const id = n.id();
        if (result.culledNodeIds.has(id)) {
          n.addClass('viewport-culled');
          n.addClass('label-hidden');
        } else {
          n.removeClass('viewport-culled');
          if (result.visibleLabelIds.has(id)) {
            n.removeClass('label-hidden');
          } else {
            n.addClass('label-hidden');
          }
        }
      });

      cy.edges().forEach((e) => {
        const sVisible = result.visibleNodeIds.has(e.data('source'));
        const tVisible = result.visibleNodeIds.has(e.data('target'));
        if (!sVisible && !tVisible && !e.hasClass('highlighted')) {
          e.addClass('viewport-culled');
        } else {
          e.removeClass('viewport-culled');
        }
      });
    });
  }, []);

  const scheduleViewportCulling = useCallback(
    (cy: Core) => {
      if (cullRafRef.current !== null) return;
      cullRafRef.current = window.requestAnimationFrame(() => {
        cullRafRef.current = null;
        if (cyInstance.current === cy && !cy.destroyed()) {
          runViewportCullingNow(cy);
        }
      });
    },
    [runViewportCullingNow]
  );

  // 3a. Mount Cytoscape ONCE per active container (inline vs expanded modal)
  useEffect(() => {
    const container = isExpandedModal ? modalContainer : inlineCyRef.current;
    if (!container) return;

    const cy = cytoscape({
      container,
      elements: [],
      style: buildCytoscapeStylesheet(isDark, compact, usePerformanceModeRef.current),
      minZoom: 0.15,
      maxZoom: 3,
      hideEdgesOnViewport: usePerformanceModeRef.current,
      textureOnViewport: usePerformanceModeRef.current,
      motionBlur: false,
      pixelRatio: 'auto',
    });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (!cy.destroyed()) {
              cy.resize();
            }
          })
        : null;
    resizeObserver?.observe(container);

    const applyFocusRing = (focusId: string | null) => {
      cy.batch(() => {
        cy.elements().removeClass('dimmed highlighted');
        if (!focusId) return;
        const targetNode = cy.getElementById(focusId);
        if (targetNode && targetNode.length > 0) {
          const neighborhood = targetNode.closedNeighborhood();
          cy.elements().not(neighborhood).addClass('dimmed');
          neighborhood.addClass('highlighted');
        }
      });
    };

    cy.on('tap', 'node', (evt) => {
      const tappedId: string = evt.target.id();
      setSelectedNodeId(tappedId);
      applyFocusRing(tappedId);
    });

    cy.on('dbltap', 'node', (evt) => {
      const tappedId: string = evt.target.id();
      if (tappedId.startsWith('post:')) {
        navigateToPostId(tappedId.replace('post:', ''));
      } else if (tappedId.startsWith('tag:')) {
        navigateToTagName(tappedId.replace('tag:', ''));
      }
    });

    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        setSelectedNodeId(null);
        applyFocusRing(null);
      }
    });

    cy.on('mouseover', 'node', (evt) => {
      container.style.cursor = 'pointer';
      if (!selectedNodeIdRef.current && !usePerformanceModeRef.current) {
        applyFocusRing(evt.target.id());
      }
    });

    cy.on('mouseout', 'node', () => {
      container.style.cursor = 'default';
      if (!selectedNodeIdRef.current && !usePerformanceModeRef.current) {
        applyFocusRing(null);
      }
    });

    cy.on('mouseover', 'edge', (evt) => {
      setHoveredEdgeId(evt.target.id());
    });
    cy.on('mouseout', 'edge', () => {
      setHoveredEdgeId(null);
    });

    cy.on('pan zoom', () => {
      if (usePerformanceModeRef.current) {
        scheduleViewportCulling(cy);
      }
    });

    cyInstance.current = cy;
    lastTopologySigRef.current = '';

    return () => {
      resizeObserver?.disconnect();
      if (cullRafRef.current !== null) {
        window.cancelAnimationFrame(cullRafRef.current);
        cullRafRef.current = null;
      }
      if (activeLayoutRef.current) {
        activeLayoutRef.current.stop();
        activeLayoutRef.current = null;
      }
      cy.destroy();
      if (cyInstance.current === cy) {
        cyInstance.current = null;
      }
    };
    // Intentionally mount only when container switches (inline <-> modal) or compact changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isExpandedModal,
    modalContainer,
    compact,
    navigateToPostId,
    navigateToTagName,
    scheduleViewportCulling,
  ]);

  // 3b. Isolated Topology & Layout Synchronization (ONLY runs when node/edge topology changes!)
  useEffect(() => {
    const cy = cyInstance.current;
    if (!cy || cy.destroyed()) return;

    const topologyKey = `${filteredGraph.topologySignature}:${layoutRunCounter}`;
    if (lastTopologySigRef.current === topologyKey) return;
    lastTopologySigRef.current = topologyKey;

    if (activeLayoutRef.current) {
      activeLayoutRef.current.stop();
      activeLayoutRef.current = null;
    }

    const normalizedSearch = searchTermRef.current.trim().toLowerCase();
    const nextNodeIds = new Set(filteredGraph.nodes.map((n) => n.id));
    const nextEdgeIds = new Set(filteredGraph.edges.map((e) => e.id));

    const presetPositions =
      filteredGraph.recommendedLayout === 'radial-preset'
        ? computeDeterministicClusterLayout(filteredGraph.nodes, filteredGraph.centerNodeId)
        : null;

    cy.batch(() => {
      // Remove edges and nodes that are no longer in the filtered graph
      cy.edges().forEach((e) => {
        if (!nextEdgeIds.has(e.id())) e.remove();
      });
      cy.nodes().forEach((n) => {
        if (!nextNodeIds.has(n.id())) n.remove();
      });

      // Add new nodes
      const toAdd: cytoscape.ElementDefinition[] = [];
      for (const node of filteredGraph.nodes) {
        if (cy.getElementById(node.id).length > 0) continue;
        const vis = computeNodeVisualData(
          node,
          filteredGraph.centerNodeId,
          isDark,
          colorBy,
          normalizedSearch
        );
        const pos = presetPositions?.get(node.id);
        toAdd.push({
          group: 'nodes',
          data: {
            id: vis.id,
            label: vis.label,
            nodeType: vis.nodeType,
            degree: vis.degree,
            bgColor: vis.bgColor,
            size: vis.size,
            borderWidth: vis.borderWidth,
            borderColor: vis.borderColor,
          },
          ...(pos ? { position: pos } : {}),
          classes: [
            node.nodeType === 'tag' ? 'tag-node' : 'post-node',
            vis.isCenter ? 'center-node' : '',
            vis.isSearchMatch ? 'search-match' : '',
          ]
            .filter(Boolean)
            .join(' '),
        });
      }

      // Add new edges
      for (const edge of filteredGraph.edges) {
        if (cy.getElementById(edge.id).length > 0) continue;
        toAdd.push({
          group: 'edges',
          data: computeEdgeVisualData(edge, isDark),
        });
      }

      if (toAdd.length > 0) {
        cy.add(toAdd);
      }

      // If radial-preset, position all nodes deterministically right away
      if (presetPositions) {
        cy.nodes().forEach((n) => {
          const p = presetPositions.get(n.id());
          if (p) n.position(p);
        });
      }
    });

    // Run isolated layout strategy matched to node/edge count
    const strategy: GraphLayoutStrategy = filteredGraph.recommendedLayout;
    const padding = compact ? 28 : 48;

    let layoutOptions: cytoscape.LayoutOptions;
    if (strategy === 'radial-preset') {
      layoutOptions = {
        name: 'preset',
        fit: true,
        padding,
        animate: false,
      };
    } else if (strategy === 'concentric') {
      layoutOptions = {
        name: 'concentric',
        animate: true,
        animationDuration: 360,
        padding,
        concentric: (node: cytoscape.NodeSingular) =>
          node.id() === filteredGraph.centerNodeId ? 10 : node.degree(false),
        levelWidth: () => 2,
      } as cytoscape.LayoutOptions;
    } else if (strategy === 'cose-fast') {
      layoutOptions = {
        name: 'cose',
        animate: false,
        randomize: true,
        numIter: 220,
        padding,
        nodeRepulsion: () => 6500,
        idealEdgeLength: () => 75,
        componentSpacing: 60,
      } as cytoscape.LayoutOptions;
    } else {
      layoutOptions = {
        name: 'cose',
        animate: true,
        animationDuration: 380,
        padding,
        nodeOverlap: 28,
        nodeRepulsion: () => 16000,
        idealEdgeLength: () => (compact ? 80 : 120),
      } as cytoscape.LayoutOptions;
    }

    const layout = cy.layout(layoutOptions);
    activeLayoutRef.current = layout;
    layout.one('layoutstop', () => {
      if (cyInstance.current === cy && !cy.destroyed()) {
        runViewportCullingNow(cy);
      }
    });
    layout.run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredGraph.topologySignature, layoutRunCounter, isExpandedModal, modalContainer, compact]);

  // 3c. Lightweight Style, Color, Search & Theme Sync (ZERO layout re-runs or canvas teardown!)
  useEffect(() => {
    const cy = cyInstance.current;
    if (!cy || cy.destroyed()) return;

    const normalizedSearch = searchTerm.trim().toLowerCase();

    cy.batch(() => {
      cy.style(
        buildCytoscapeStylesheet(isDark, compact, filteredGraph.usePerformanceMode)
      );

      for (const node of filteredGraph.nodes) {
        const ele = cy.getElementById(node.id);
        if (!ele || ele.length === 0) continue;
        const vis = computeNodeVisualData(
          node,
          filteredGraph.centerNodeId,
          isDark,
          colorBy,
          normalizedSearch
        );
        ele.data({
          label: vis.label,
          bgColor: vis.bgColor,
          size: vis.size,
          borderWidth: vis.borderWidth,
          borderColor: vis.borderColor,
          degree: vis.degree,
        });
        if (vis.isSearchMatch) {
          ele.addClass('search-match');
        } else {
          ele.removeClass('search-match');
        }
      }

      for (const edge of filteredGraph.edges) {
        const ele = cy.getElementById(edge.id);
        if (!ele || ele.length === 0) continue;
        const ev = computeEdgeVisualData(edge, isDark);
        ele.data({
          lineColor: ev.lineColor,
          lineStyle: ev.lineStyle,
          weight: ev.weight,
        });
      }
    });

    runViewportCullingNow(cy);
  }, [
    filteredGraph.nodes,
    filteredGraph.edges,
    filteredGraph.centerNodeId,
    filteredGraph.usePerformanceMode,
    isDark,
    colorBy,
    searchTerm,
    compact,
    isExpandedModal,
    modalContainer,
    runViewportCullingNow,
  ]);

  // 3d. Focus Ring Sync
  useEffect(() => {
    const cy = cyInstance.current;
    if (!cy || cy.destroyed()) return;
    cy.batch(() => {
      cy.elements().removeClass('dimmed highlighted');
      if (!selectedNodeId) return;
      const targetNode = cy.getElementById(selectedNodeId);
      if (targetNode && targetNode.length > 0) {
        const neighborhood = targetNode.closedNeighborhood();
        cy.elements().not(neighborhood).addClass('dimmed');
        neighborhood.addClass('highlighted');
      }
    });
    if (filteredGraph.usePerformanceMode) {
      runViewportCullingNow(cy);
    }
  }, [selectedNodeId, filteredGraph.topologySignature, filteredGraph.usePerformanceMode, runViewportCullingNow]);

  const handleZoom = useCallback((factor: number) => {
    const cy = cyInstance.current;
    if (!cy) return;
    cy.zoom({
      level: cy.zoom() * factor,
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  }, []);

  const handleResetView = useCallback(() => {
    const cy = cyInstance.current;
    if (!cy) return;
    setSelectedNodeId(
      centerPostId ? `post:${centerPostId}` : centerTag ? `tag:${centerTag}` : null
    );
    cy.elements().removeClass('dimmed highlighted');
    cy.fit(undefined, compact ? 28 : 48);
  }, [centerPostId, centerTag, compact]);

  useEffect(() => {
    const onGraphKeyDown = (e: KeyboardEvent) => {
      const activeContainer = isExpandedModal ? modalCyRef.current : inlineCyRef.current;
      if (!activeContainer || activeContainer.offsetParent === null) return;
      const intent = matchGraphShortcut(e);
      if (!intent) return;
      if (intent === 'ZOOM_IN') {
        e.preventDefault();
        handleZoom(1.2);
      } else if (intent === 'ZOOM_OUT') {
        e.preventDefault();
        handleZoom(0.8);
      } else if (intent === 'RESET_VIEW') {
        e.preventDefault();
        handleResetView();
      } else if (intent === 'FOCUS_SEARCH') {
        e.preventDefault();
        setShowControlsDrawer(true);
        setTimeout(() => graphSearchInputRef.current?.focus(), 0);
      } else if (intent === 'CLEAR_OR_CLOSE') {
        if (isExpandedModal) {
          setIsExpandedModal(false);
        } else if (selectedNodeId) {
          setSelectedNodeId(null);
        }
      }
    };
    window.addEventListener('keydown', onGraphKeyDown);
    return () => window.removeEventListener('keydown', onGraphKeyDown);
  }, [isExpandedModal, selectedNodeId, handleZoom, handleResetView]);

  const handleFocusNode = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    const cy = cyInstance.current;
    if (!cy) return;
    window.requestAnimationFrame(() => {
      if (cy.destroyed()) return;
      cy.resize();
      const ele = cy.getElementById(nodeId);
      if (ele && ele.length > 0) {
        cy.animate({
          center: { eles: ele },
          zoom: Math.min(1.15, Math.max(cy.zoom(), 0.95)),
          duration: 240,
        });
      }
    });
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return;
    const firstMatch = filteredGraph.nodes.find((n) => n.label.toLowerCase().includes(q));
    if (firstMatch) {
      e.preventDefault();
      handleFocusNode(firstMatch.id);
    }
  };

  const navigateToSelected = (node: GraphNodeMeta) => {
    if (node.nodeType === 'post' && node.postId) {
      navigateToPostId(node.postId);
    } else if (node.nodeType === 'tag' && node.tagName) {
      navigateToTagName(node.tagName);
    }
  };

  const showProgressiveBar =
    filteredGraph.isProgressivelyCapped ||
    (nodeBudget === 0 && filteredGraph.totalCandidateNodes > DEFAULT_PROGRESSIVE_NODE_BUDGET);

  const renderGraphWorkspace = (inModal = false) => {
    const canvasHeightClass = inModal
      ? 'h-[78vh]'
      : heightClass
      ? heightClass
      : compact
      ? 'h-[360px]'
      : 'h-[560px]';

    return (
      <div
        data-testid="knowledge-graph-workspace"
        data-graph-nodes={filteredGraph.nodes.length}
        data-graph-total-nodes={filteredGraph.totalCandidateNodes}
        data-graph-layout={filteredGraph.recommendedLayout}
        className={`relative w-full rounded-sm border border-border bg-background overflow-hidden shadow-xs transition-all ${
          inModal ? 'shadow-2xl' : ''
        }`}
      >
        {/* Top Graph Control Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-border bg-surface/90 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--primary)] dark:text-[var(--primary)]">
              <Network className="w-3.5 h-3.5" />
              {title ||
                (centerPostId || centerTag
                  ? t('graph.header.local_title')
                  : t('graph.header.global_title'))}
            </span>
            <Badge
              variant="secondary"
              className="font-mono text-[11px] bg-background text-muted-foreground rounded-sm"
            >
              {t('graph.header.stats', {
                nodes: filteredGraph.nodes.length,
                edges: filteredGraph.edges.length,
              })}
            </Badge>
          </div>

          {/* Quick Depth & Mode Switchers */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Ego Depth Selector */}
            <Tabs
              dir="rtl"
              value={String(depth)}
              onValueChange={(value) => setDepth(Number(value) as 1 | 2 | 3)}
              title={t('graph.depth.tooltip')}
            >
              <TabsList className="h-7 rounded-sm border border-border bg-background p-0.5 gap-0.5">
                <TabsTrigger
                  value="1"
                  className="h-6 rounded-sm px-2 py-0.5 text-[11px] data-[state=active]:bg-[var(--primary)] dark:data-[state=active]:bg-[var(--primary)] data-[state=active]:text-white dark:data-[state=active]:text-[var(--surface-container-lowest)] data-[state=active]:font-bold"
                >
                  {t('graph.depth.hop1')}
                </TabsTrigger>
                <TabsTrigger
                  value="2"
                  className="h-6 rounded-sm px-2 py-0.5 text-[11px] data-[state=active]:bg-[var(--primary)] dark:data-[state=active]:bg-[var(--primary)] data-[state=active]:text-white dark:data-[state=active]:text-[var(--surface-container-lowest)] data-[state=active]:font-bold"
                >
                  {t('graph.depth.hop2')}
                </TabsTrigger>
                <TabsTrigger
                  value="3"
                  className="h-6 rounded-sm px-2 py-0.5 text-[11px] data-[state=active]:bg-[var(--primary)] dark:data-[state=active]:bg-[var(--primary)] data-[state=active]:text-white dark:data-[state=active]:text-[var(--surface-container-lowest)] data-[state=active]:font-bold"
                >
                  {t('graph.depth.all')}
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {/* Filter Drawer Toggle */}
            <Button
              type="button"
              variant={showControlsDrawer ? 'subtlePrimary' : 'outline'}
              size="xs"
              aria-pressed={showControlsDrawer}
              onClick={() => setShowControlsDrawer((v) => !v)}
              className={`h-7 gap-1 rounded-sm text-[11px] ${
                showControlsDrawer
                  ? 'border border-[var(--primary)] dark:border-[var(--primary)] font-semibold'
                  : 'bg-background text-muted-foreground'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              {t('graph.controls.filters_btn')}
            </Button>

            {/* Zoom & Fit Controls */}
            <div className="inline-flex items-center rounded-sm border border-border bg-background overflow-hidden">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    onClick={() => handleZoom(1.25)}
                    className="h-7 w-7 rounded-none text-muted-foreground hover:text-foreground"
                    aria-label={t('graph.controls.zoom_in')}
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('graph.controls.zoom_in')}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    onClick={() => handleZoom(0.8)}
                    className="h-7 w-7 rounded-none border-x border-border text-muted-foreground hover:text-foreground"
                    aria-label={t('graph.controls.zoom_out')}
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('graph.controls.zoom_out')}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    onClick={handleResetView}
                    className="h-7 w-7 rounded-none text-muted-foreground hover:text-foreground"
                    aria-label={t('graph.controls.reset_view')}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('graph.controls.reset_view')}</TooltipContent>
              </Tooltip>
            </div>

            {compact && !inModal && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="iconSm"
                    onClick={() => setIsExpandedModal(true)}
                    className="h-7 w-7 rounded-sm bg-background text-muted-foreground hover:text-[var(--primary)] dark:hover:text-[var(--primary)]"
                    aria-label={t('graph.controls.fullscreen')}
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('graph.controls.fullscreen')}</TooltipContent>
              </Tooltip>
            )}
            {inModal && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setIsExpandedModal(false)}
                className="h-7 gap-1 rounded-sm bg-background text-xs text-foreground"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                {t('common.close')}
              </Button>
            )}
          </div>
        </div>

        {/* Progressive Neighborhood Loading Bar (appears automatically on large 180+ node graphs) */}
        {showProgressiveBar && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-1.5 border-b border-border bg-[var(--surface-container)]/80 dark:bg-[var(--surface-container)]/80 text-[11px]">
            <span className="text-[var(--primary-hover)] dark:text-[var(--primary)] font-medium">
              {t('graph.progressive.summary', {
                shown: toPersianDigits(filteredGraph.nodes.length),
                total: toPersianDigits(filteredGraph.totalCandidateNodes),
              })}
            </span>
            <div className="flex items-center gap-1.5">
              {filteredGraph.isProgressivelyCapped && (
                <>
                  <Button
                    type="button"
                    size="xs"
                    onClick={() =>
                      setNodeBudget((prev) =>
                        (prev > 0 ? prev : DEFAULT_PROGRESSIVE_NODE_BUDGET) +
                        PROGRESSIVE_LOAD_STEP
                      )
                    }
                    className="h-6 gap-1 rounded-sm bg-[var(--primary)] dark:bg-[var(--primary)] text-white dark:text-[var(--surface-container-lowest)] font-semibold hover:opacity-90"
                  >
                    <Plus className="w-3 h-3" />
                    {t('graph.progressive.load_more', {
                      count: toPersianDigits(
                        Math.min(PROGRESSIVE_LOAD_STEP, filteredGraph.remainingNodesCount)
                      ),
                    })}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setNodeBudget(0)}
                    className="h-6 rounded-sm"
                  >
                    {t('graph.progressive.show_all')}
                  </Button>
                </>
              )}
              {!filteredGraph.isProgressivelyCapped && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => setNodeBudget(DEFAULT_PROGRESSIVE_NODE_BUDGET)}
                  className="h-6 rounded-sm"
                >
                  {t('graph.progressive.optimize_mode')}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setLayoutRunCounter((c) => c + 1)}
                className="h-6 rounded-sm"
              >
                {t('graph.progressive.relayout')}
              </Button>
            </div>
          </div>
        )}

        {/* Collapsible Obsidian-Style Graph Filter & Color Bar */}
        {showControlsDrawer && (
          <div
            className={`px-4 py-3 border-b border-border bg-surface/60 grid grid-cols-1 sm:grid-cols-2 ${
              inModal ? 'lg:grid-cols-4' : ''
            } gap-3.5 text-xs`}
          >
            {/* 1. Node & Edge Type Toggles */}
            <div className="min-w-0 space-y-1.5">
              <div className="text-[11px] font-bold text-muted-foreground">
                {t('graph.filter.nodes_and_edges')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant={showPosts ? 'subtlePrimary' : 'outline'}
                  size="xs"
                  aria-pressed={showPosts}
                  onClick={() => setShowPosts((v) => !v)}
                  className={`h-7 gap-1 rounded-sm text-[11px] ${
                    showPosts
                      ? 'border border-[var(--primary)] dark:border-[var(--primary)] font-medium'
                      : 'text-muted-foreground opacity-60'
                  }`}
                >
                  <FileText className="w-3 h-3" />
                  {t('graph.filter.posts')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  aria-pressed={showTags}
                  onClick={() => setShowTags((v) => !v)}
                  className={`h-7 gap-1 rounded-sm text-[11px] ${
                    showTags
                      ? 'border-[var(--primary-hover)] bg-[var(--primary-hover)]/10 text-[var(--primary-hover)] dark:text-[var(--primary)] font-medium'
                      : 'text-muted-foreground opacity-60'
                  }`}
                >
                  <Hash className="w-3 h-3" />
                  {t('graph.filter.tags')}
                </Button>
                <Button
                  type="button"
                  variant={showPostPostEdges ? 'subtlePrimary' : 'outline'}
                  size="xs"
                  aria-pressed={showPostPostEdges}
                  onClick={() => setShowPostPostEdges((v) => !v)}
                  className={`h-7 rounded-sm text-[11px] ${
                    showPostPostEdges
                      ? 'border border-[var(--primary)] dark:border-[var(--primary)] font-medium'
                      : 'text-muted-foreground opacity-60'
                  }`}
                  title={t('graph.filter.semantic_edges_tooltip')}
                >
                  {t('graph.filter.semantic_edges')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  aria-pressed={showTagTagEdges}
                  onClick={() => setShowTagTagEdges((v) => !v)}
                  className={`h-7 rounded-sm text-[11px] ${
                    showTagTagEdges
                      ? 'border-[var(--primary-hover)] bg-[var(--primary-hover)]/10 text-[var(--primary-hover)] dark:text-[var(--primary)] font-medium'
                      : 'text-muted-foreground opacity-60'
                  }`}
                >
                  {t('graph.filter.tag_cooccurrence')}
                </Button>
              </div>
            </div>

            {/* 2. Color By Mode */}
            <div className="min-w-0 space-y-1.5">
              <div className="text-[11px] font-bold text-muted-foreground">
                {t('graph.color.label')}
              </div>
              <Tabs
                dir="rtl"
                value={colorBy}
                onValueChange={(value) => setColorBy(value as ColorByMode)}
              >
                <TabsList className="h-auto max-w-full flex-wrap justify-start rounded-sm border border-border bg-background p-0.5 gap-0.5">
                  <TabsTrigger
                    value="type"
                    className="h-6 rounded-sm px-2 py-0.5 text-[11px] data-[state=active]:bg-[var(--primary)] dark:data-[state=active]:bg-[var(--primary)] data-[state=active]:text-white dark:data-[state=active]:text-[var(--surface-container-lowest)] data-[state=active]:font-bold"
                  >
                    {t('graph.color.by_type')}
                  </TabsTrigger>
                  <TabsTrigger
                    value="cluster"
                    className="h-6 rounded-sm px-2 py-0.5 text-[11px] data-[state=active]:bg-[var(--primary)] dark:data-[state=active]:bg-[var(--primary)] data-[state=active]:text-white dark:data-[state=active]:text-[var(--surface-container-lowest)] data-[state=active]:font-bold"
                  >
                    {t('graph.color.by_cluster')}
                  </TabsTrigger>
                  <TabsTrigger
                    value="activity"
                    className="h-6 rounded-sm px-2 py-0.5 text-[11px] data-[state=active]:bg-[var(--primary)] dark:data-[state=active]:bg-[var(--primary)] data-[state=active]:text-white dark:data-[state=active]:text-[var(--surface-container-lowest)] data-[state=active]:font-bold"
                  >
                    {t('graph.color.by_activity')}
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            {/* 3. Degree Threshold & Personal Activity Filter */}
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground">
                <span>{t('graph.degree.min_label')}</span>
                <span className="font-mono">{toPersianDigits(minDegree)}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="range"
                  min={0}
                  max={5}
                  step={1}
                  value={minDegree}
                  onChange={(e) => setMinDegree(Number(e.target.value))}
                  aria-label={t('graph.degree.min_label')}
                  className="flex-1 min-w-[90px] accent-[var(--primary)] dark:accent-[var(--primary)]"
                />
                <Button
                  type="button"
                  variant={onlyMyActivity ? 'amber' : 'outline'}
                  size="xs"
                  aria-pressed={onlyMyActivity}
                  onClick={() => setOnlyMyActivity((v) => !v)}
                  className={`h-7 gap-1 rounded-sm text-[11px] max-w-full ${
                    onlyMyActivity ? 'font-bold' : 'bg-background text-muted-foreground'
                  }`}
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span className="truncate">{t('graph.activity.my_history')}</span>
                </Button>
              </div>
            </div>

            {/* 4. Node Spotlight Search */}
            <div className="min-w-0 space-y-1.5">
              <div className="text-[11px] font-bold text-muted-foreground">
                {t('graph.search.label')}
              </div>
              <div className="relative">
                <Input
                  ref={graphSearchInputRef}
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder={t('graph.search.placeholder')}
                  aria-label={t('graph.search.label')}
                  className="h-7 rounded-sm bg-background px-2.5 pl-7 text-xs"
                />
                {searchTerm && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    onClick={() => setSearchTerm('')}
                    aria-label={t('common.close')}
                    className="h-6 w-6 absolute left-0.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-3 h-3" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Main Split Body: Interactive Graph Canvas + Node Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Cytoscape Canvas Area */}
          <div
            className={`relative ${
              selectedNodeMeta && !compact ? 'lg:col-span-8' : 'lg:col-span-12'
            } ${canvasHeightClass}`}
          >
            <div
              ref={inModal ? setModalCyNode : inlineCyRef}
              data-testid="knowledge-graph-canvas"
              className="w-full h-full"
            />

            {/* Edge Semantic Bridge Tooltip */}
            {hoveredEdgeMeta && (
              <div className="pointer-events-none absolute top-3 right-3 z-20 px-3 py-1.5 rounded-sm bg-[var(--foreground)]/90 dark:bg-[var(--surface-container-low)]/95 text-[var(--surface-container-lowest)] text-xs shadow-md border border-border/30 flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-[var(--primary)]" />
                <span>{hoveredEdgeMeta.reasonLabel}</span>
              </div>
            )}

            {/* Compact Inspector Overlay if compact mode has a selected node */}
            {compact && selectedNodeMeta && (
              <div className="absolute bottom-3 inset-x-3 z-20 p-3 rounded-sm bg-background/95 dark:bg-surface/95 backdrop-blur-md border border-border shadow-lg flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--primary)] dark:text-[var(--primary)] font-bold">
                    {selectedNodeMeta.nodeType === 'post' ? (
                      <FileText className="w-3 h-3 shrink-0" />
                    ) : (
                      <Hash className="w-3 h-3 shrink-0" />
                    )}
                    <span className="truncate">{selectedNodeMeta.label}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                    {selectedNodeMeta.subtitle} •{' '}
                    {t('graph.inspector.connections_count', {
                      count: selectedNodeConnections.length,
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    size="xs"
                    onClick={() => navigateToSelected(selectedNodeMeta)}
                    className="h-7 gap-1 rounded-sm bg-[var(--primary)] dark:bg-[var(--primary)] text-white dark:text-[var(--surface-container-lowest)] text-xs font-bold hover:opacity-90"
                  >
                    <span>{t('graph.inspector.open_btn')}</span>
                    <ArrowUpLeft className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    onClick={() => setSelectedNodeId(null)}
                    aria-label={t('graph.inspector.close_tooltip')}
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            )}

            {/* Bottom Legend Bar */}
            <div className="pointer-events-none absolute bottom-2.5 right-3 z-10 flex flex-wrap items-center gap-3 px-2.5 py-1 rounded-sm bg-background/85 backdrop-blur-xs border border-border text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--primary)] dark:bg-[var(--primary)] inline-block" />
                {t('graph.legend.post')}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rotate-45 bg-[var(--primary-hover)] dark:bg-[var(--primary)] inline-block" />
                {t('graph.legend.tag')}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full border-2 border-[var(--tertiary)] inline-block" />
                {t('graph.legend.highlighted')}
              </span>
              <span className="hidden sm:inline text-muted-foreground/80">
                {t('graph.legend.hint')}
              </span>
            </div>
          </div>

          {/* Side Inspector Drawer (Non-compact mode when a node is selected) */}
          {!compact && selectedNodeMeta && (
            <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-r border-border bg-surface/75 p-4 flex flex-col justify-between max-h-[560px] overflow-y-auto">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Badge
                      variant="default"
                      className="font-mono uppercase tracking-wider rounded-sm border-transparent"
                    >
                      {selectedNodeMeta.nodeType === 'post'
                        ? t('graph.inspector.type_post')
                        : t('graph.inspector.type_tag')}
                    </Badge>
                    <h4 className="mt-2 font-serif text-lg font-bold text-foreground leading-snug">
                      {selectedNodeMeta.label}
                    </h4>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {selectedNodeMeta.subtitle}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    onClick={() => setSelectedNodeId(null)}
                    className="h-7 w-7 rounded-sm text-muted-foreground hover:text-foreground"
                    title={t('graph.inspector.close_tooltip')}
                    aria-label={t('graph.inspector.close_tooltip')}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>

                {selectedNodeMeta.nodeType === 'post' && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {selectedNodeMeta.hasRead && (
                      <Badge variant="default" className="rounded-sm border-transparent">
                        <Check className="w-3 h-3" />
                        {t('graph.inspector.read_badge')}
                      </Badge>
                    )}
                    {selectedNodeMeta.hasHighlight && (
                      <Badge variant="amber" className="rounded-sm border-transparent">
                        <Bookmark className="w-3 h-3" />
                        {t('graph.inspector.highlighted_badge')}
                      </Badge>
                    )}
                    {selectedNodeMeta.readingTime && (
                      <span className="text-muted-foreground">
                        {t('post.reading_time', {
                          minutes: selectedNodeMeta.readingTime,
                        })}
                      </span>
                    )}
                    {selectedNodeMeta.createdAt && (
                      <span className="text-muted-foreground">
                        • {formatDateShort(selectedNodeMeta.createdAt)}
                      </span>
                    )}
                  </div>
                )}

                {selectedNodeMeta.excerpt && (
                  <p className="text-xs leading-relaxed text-foreground/85 bg-background p-3 rounded-sm border border-border">
                    {selectedNodeMeta.excerpt}
                  </p>
                )}

                <Button
                  type="button"
                  onClick={() => navigateToSelected(selectedNodeMeta)}
                  className="w-full h-9 gap-2 rounded-sm bg-[var(--primary)] dark:bg-[var(--primary)] text-white dark:text-[var(--surface-container-lowest)] text-xs font-bold hover:opacity-95 shadow-xs"
                >
                  <span>
                    {selectedNodeMeta.nodeType === 'post'
                      ? t('graph.inspector.read_full_post')
                      : t('graph.inspector.view_tag_page')}
                  </span>
                  <ArrowUpLeft className="w-4 h-4" />
                </Button>

                <div className="pt-2 border-t border-border">
                  <div className="flex items-center justify-between text-xs font-bold text-foreground mb-2">
                    <span>{t('graph.inspector.semantic_bridges')}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {t('graph.inspector.bridges_count', {
                        count: selectedNodeConnections.length,
                      })}
                    </span>
                  </div>

                  {selectedNodeConnections.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      {t('graph.inspector.no_connections')}
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto pl-1">
                      {selectedNodeConnections.map(({ node, edge }) => (
                        <div
                          key={edge.id}
                          className="group p-2 rounded-sm bg-background border border-border hover:border-[var(--primary)] dark:hover:border-[var(--primary)] transition-colors flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => handleFocusNode(node.id)}
                            className="text-right min-w-0 flex-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xs"
                          >
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground group-hover:text-[var(--primary)] dark:group-hover:text-[var(--primary)]">
                              {node.nodeType === 'post' ? (
                                <FileText className="w-3 h-3 shrink-0 text-[var(--primary)] dark:text-[var(--primary)]" />
                              ) : (
                                <Hash className="w-3 h-3 shrink-0 text-[var(--primary-hover)] dark:text-[var(--primary)]" />
                              )}
                              <span className="truncate">{node.label}</span>
                            </div>
                            <div className="text-[10px] text-muted-foreground mt-0.5 truncate">
                              {edge.reasonLabel}
                            </div>
                          </button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="iconSm"
                            onClick={() => navigateToSelected(node)}
                            className="h-7 w-7 rounded-sm text-muted-foreground hover:text-[var(--primary)] dark:hover:text-[var(--primary)]"
                            title={t('graph.inspector.open_direct')}
                            aria-label={t('graph.inspector.open_direct')}
                          >
                            <ArrowUpLeft className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const graphAccessibleTitle =
    title ||
    (centerPostId || centerTag
      ? t('graph.header.local_title')
      : t('graph.header.global_title'));

  return (
    <>
      {renderGraphWorkspace(false)}

      <Dialog open={isExpandedModal} onOpenChange={setIsExpandedModal}>
        <DialogContent
          hideCloseButton
          className="max-w-6xl w-[calc(100%-2rem)] border-0 bg-transparent p-0 shadow-none overflow-visible"
        >
          <DialogTitle className="sr-only">{graphAccessibleTitle}</DialogTitle>
          <DialogDescription className="sr-only">
            {t('graph.header.stats', {
              nodes: filteredGraph.nodes.length,
              edges: filteredGraph.edges.length,
            })}
          </DialogDescription>
          {renderGraphWorkspace(true)}
        </DialogContent>
      </Dialog>
    </>
  );
};
