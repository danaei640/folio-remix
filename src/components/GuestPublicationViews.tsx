import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense, lazy } from 'react';
import {
  Search,
  SlidersHorizontal,
  ArrowRight,
  ArrowLeft,
  AlignJustify,
  AlignLeft,
  Languages,
  RotateCcw,
  BookOpen,
  MoreHorizontal,
  MoreVertical,
  Printer,
  Share2,
  Hash,
  Layers,
  FileText,
  Compass,
  ChevronDown,
  X,
  Heart,
  Bookmark,
  PlayCircle,
  Sparkles,
  Highlighter,
  MessageSquareText,
  Check,
  List,
  HelpCircle,
  PenTool,
  Lock,
} from 'lucide-react';
import type {
  FieldDefinition,
  MediaAssetRecord,
  PostRecord,
  TagRecord,
  TextDirection,
  VisitorPreferences,
  VisitorProfile,
} from '../types/folio';
import {
  BlockRenderer,
  renderInlineObsidianContent,
  stripOutlineMarkdown,
} from './BlockRenderer';
import { ImageWithFallback } from './MediaGroupAndLightbox';
import { BacklinksPanel } from './BacklinksPanel';
import { LoadMoreButton, useLoadMore } from './Pagination';
import { AnimatedPresence, usePrefersReducedMotion } from './MotionPrimitives';
import { computeListItemMotionProps } from '../lib/motion';

const LazyKnowledgeGraphView = lazy(() =>
  import('./KnowledgeGraphView').then((m) => ({ default: m.KnowledgeGraphView }))
);
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from './ui/sheet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import {
  apiFetch,
  buildRecommendedItem,
  formatDateShort,
  trackVisitorEvent,
} from '../lib/utils';
import {
  fetchGraphPosts,
  fetchPostDetail,
  fetchPostSummaries,
  fetchPostsPage,
  fetchRecommendedPosts,
  searchPosts,
  type PostFacets,
} from '../lib/postsApi';
import {
  type SearchResults,
  type ContentMatchSnippet,
  type LogicalOperatorType,
  type ParsedSearchClause,
  type ParsedHeroSearchQuery,
  type InlineFluentSearchSplit,
  parseLogicalSearchQuery,
  serializeSearchClauses,
  splitFluentInlineSearch,
  normalizeSearchString,
} from '../lib/searchQuery';
import { t, toPersianDigits } from '../lib/i18n';
import { exportNotesToPdf, exportNotesToMarkdown } from '../lib/notesExport';

function highlightMatchedTerms(text: string, terms: string[]): React.ReactNode {
  if (!text) return null;
  const validTerms = Array.from(
    new Set(
      terms
        .map((tItem) => tItem.trim())
        .filter((tItem) => tItem.length > 0)
        .sort((a, b) => b.length - a.length)
    )
  );
  if (validTerms.length === 0) return text;

  const escaped = validTerms.map((tItem) => tItem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);

  return parts.map((part, idx) => {
    const isHit = validTerms.some((vt) => vt.toLowerCase() === part.toLowerCase());
    if (isHit) {
      return (
        <mark
          key={idx}
          className="bg-[var(--primary)]/15 dark:bg-[var(--primary)]/25 text-[var(--primary)] px-1 rounded font-semibold"
        >
          {part}
        </mark>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

// ============================================================================
// GUEST MAGAZINE INDEX VIEW (/posts)
// ============================================================================
interface GuestPostsIndexProps {
  fieldDefinitions: FieldDefinition[];
  tags: TagRecord[];
  visitorProfile?: VisitorProfile | null;
  onToggleLikePost?: (postId: string) => void;
  onToggleReadLaterPost?: (postId: string) => void;
  onOpenHistoryDrawer?: () => void;
  onOpenPost: (postId: string, resume?: boolean) => void;
  onOpenTag?: (tagName: string) => void;
  onOpenTagsDirectory?: () => void;
}

export const GuestPostsIndexView: React.FC<GuestPostsIndexProps> = ({
  fieldDefinitions,
  visitorProfile,
  onToggleLikePost,
  onToggleReadLaterPost,
  onOpenHistoryDrawer,
  onOpenPost,
  onOpenTag,
  onOpenTagsDirectory,
}) => {
  const reducedMotion = usePrefersReducedMotion();
  const [heroSearchQuery, setHeroSearchQuery] = useState<string>('');
  const [isSearchHelpDialogOpen, setIsSearchHelpDialogOpen] = useState<boolean>(false);
  const heroSearchInputRef = useRef<HTMLInputElement | null>(null);

  // Simple (non-logical) text search for the archive grid, sent to the server as `q`.
  const [archiveSearchInput, setArchiveSearchInput] = useState<string>('');
  const [archiveSearchQuery, setArchiveSearchQuery] = useState<string>('');

  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'NEWEST' | 'OLDEST' | 'READING_TIME' | 'TITLE'>(
    'NEWEST'
  );
  const [dynamicFilters, setDynamicFilters] = useState<Record<string, string>>({});
  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState<boolean>(false);
  const [isDesktopMd, setIsDesktopMd] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsDesktopMd(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const [openFilterSections, setOpenFilterSections] = useState<Record<string, boolean>>({
    sort: true,
    type: true,
    tags: true,
    fields: false,
  });

  const [showGlobalGraph, setShowGlobalGraph] = useState<boolean>(false);
  const archiveSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === '/' && !isInputFocused) {
        e.preventDefault();
        heroSearchInputRef.current?.focus();
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key.toLowerCase() === 'g' || e.code === 'KeyG')) {
        e.preventDefault();
        setShowGlobalGraph((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (isSearchHelpDialogOpen) {
          setIsSearchHelpDialogOpen(false);
        } else if (heroSearchQuery) {
          setHeroSearchQuery('');
        }
      }
    };
    const onOpenGraphEvent = () => {
      setShowGlobalGraph(true);
      setTimeout(() => {
        archiveSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('folio-open-global-graph', onOpenGraphEvent);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('folio-open-global-graph', onOpenGraphEvent);
    };
  }, [heroSearchQuery, isSearchHelpDialogOpen]);

  const [archivePosts, setArchivePosts] = useState<PostRecord[]>([]);
  const [archivePage, setArchivePage] = useState(1);
  const [archiveTotal, setArchiveTotal] = useState(0);
  const [archiveTotalPages, setArchiveTotalPages] = useState(1);
  const [archiveLoading, setArchiveLoading] = useState(true);
  const [archiveLoadingMore, setArchiveLoadingMore] = useState(false);
  const [facets, setFacets] = useState<PostFacets | null>(null);
  const [searchResults, setSearchResults] = useState<SearchResults>({
    matchedTags: [],
    matchedTypes: [],
    matchedTitlePosts: [],
    matchedContentPosts: [],
    totalCount: 0,
  });
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const graphRequestedRef = useRef(false);
  const archiveRequestRef = useRef(0);
  const [recommendedPosts, setRecommendedPosts] = useState<PostRecord[]>([]);
  const [libraryPostsById, setLibraryPostsById] = useState<Record<string, PostRecord>>({});
  const [graphPosts, setGraphPosts] = useState<PostRecord[] | null>(null);
  const [graphLoading, setGraphLoading] = useState(false);

  const dynamicFiltersSignature = useMemo(
    () => JSON.stringify(dynamicFilters),
    [dynamicFilters]
  );

  // Debounce keystrokes so the server-side search request fires only after typing pauses.
  useEffect(() => {
    const handle = window.setTimeout(
      () => setArchiveSearchQuery(archiveSearchInput.trim()),
      300
    );
    return () => window.clearTimeout(handle);
  }, [archiveSearchInput]);

  useEffect(() => {
    let cancelled = false;
    const requestId = ++archiveRequestRef.current;
    setArchiveLoading(true);
    fetchPostsPage({
      page: 1,
      pageSize: 24,
      sort: sortBy,
      status: 'RELEASED',
      type: selectedType,
      tag: selectedTag,
      dynamicFilters,
      search: archiveSearchQuery,
      includeFacets: true,
    })
      .then((data) => {
        if (cancelled || archiveRequestRef.current !== requestId) return;
        setArchivePosts(data.posts);
        setArchivePage(data.pagination.page);
        setArchiveTotal(data.pagination.total);
        setArchiveTotalPages(data.pagination.totalPages);
        if (data.facets) setFacets(data.facets);
      })
      .catch(() => {
        if (cancelled || archiveRequestRef.current !== requestId) return;
        setArchivePosts([]);
        setArchiveTotal(0);
        setArchiveTotalPages(1);
      })
      .finally(() => {
        if (!cancelled && archiveRequestRef.current === requestId) {
          setArchiveLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedType, selectedTag, sortBy, dynamicFiltersSignature, archiveSearchQuery]);

  const loadMoreArchive = useCallback(async () => {
    if (archiveLoading || archiveLoadingMore || archivePage >= archiveTotalPages) return;
    const requestId = ++archiveRequestRef.current;
    setArchiveLoadingMore(true);
    try {
      const data = await fetchPostsPage({
        page: archivePage + 1,
        pageSize: 24,
        sort: sortBy,
        status: 'RELEASED',
        type: selectedType,
        tag: selectedTag,
        dynamicFilters,
        search: archiveSearchQuery,
      });
      if (archiveRequestRef.current !== requestId) return;
      setArchivePosts((previous) => {
        const seen = new Set(previous.map((post) => post.id));
        return [...previous, ...data.posts.filter((post) => !seen.has(post.id))];
      });
      setArchivePage(data.pagination.page);
      setArchiveTotal(data.pagination.total);
      setArchiveTotalPages(data.pagination.totalPages);
    } catch {
      // keep the current page on failure
    } finally {
      setArchiveLoadingMore(false);
    }
  }, [
    archiveLoading,
    archiveLoadingMore,
    archivePage,
    archiveTotalPages,
    selectedType,
    selectedTag,
    sortBy,
    dynamicFiltersSignature,
  ]);

  useEffect(() => {
    let cancelled = false;
    fetchRecommendedPosts(undefined, 3)
      .then((posts) => {
        if (!cancelled) setRecommendedPosts(posts);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [visitorProfile]);

  const recommendedItems = useMemo(() => {
    const source = recommendedPosts.length > 0 ? recommendedPosts : archivePosts.slice(0, 3);
    return source.map((post) => buildRecommendedItem(post, visitorProfile || null));
  }, [recommendedPosts, archivePosts, visitorProfile]);

  const hasPersonalHistory = Boolean(
    visitorProfile &&
      (visitorProfile.readingHistory.length > 0 || visitorProfile.likedPostIds.length > 0)
  );

  const libraryPostIds = useMemo(() => {
    const ids = new Set<string>();
    for (const entry of visitorProfile?.readingHistory || []) ids.add(entry.postId);
    for (const id of visitorProfile?.readLaterPostIds || []) ids.add(id);
    return Array.from(ids).filter(Boolean);
  }, [visitorProfile]);

  const libraryPostIdsSignature = libraryPostIds.join('|');

  useEffect(() => {
    if (libraryPostIds.length === 0) {
      setLibraryPostsById({});
      return;
    }
    let cancelled = false;
    fetchPostSummaries(libraryPostIds)
      .then((posts) => {
        if (cancelled) return;
        const next: Record<string, PostRecord> = {};
        for (const post of posts) next[post.id] = post;
        setLibraryPostsById(next);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [libraryPostIdsSignature]);

  const continueReadingItems = useMemo(() => {
    if (!visitorProfile?.readingHistory?.length) return [];
    return visitorProfile.readingHistory
      .filter((h) => {
        const pct = h.lastScrollPct || h.maxScrollPct || 0;
        return pct >= 5 && pct < 96;
      })
      .sort((a, b) => Date.parse(b.lastReadAt || '') - Date.parse(a.lastReadAt || ''))
      .map((entry) => {
        const post = libraryPostsById[entry.postId];
        return post ? { entry, post } : null;
      })
      .filter((item): item is { entry: NonNullable<typeof visitorProfile.readingHistory[0]>; post: PostRecord } => Boolean(item))
      .slice(0, 4);
  }, [visitorProfile?.readingHistory, libraryPostsById]);

  const readLaterQueueItems = useMemo(() => {
    const ids = visitorProfile?.readLaterPostIds || [];
    if (ids.length === 0) return [];
    return ids
      .map((id) => libraryPostsById[id])
      .filter((p): p is PostRecord => Boolean(p));
  }, [visitorProfile?.readLaterPostIds, libraryPostsById]);

  const facetTags = useMemo(
    () => (facets?.tags || []).map((item) => ({ name: item.name, count: item.count })),
    [facets]
  );

  const facetTypes = useMemo(
    () => (facets?.types || []).map((item) => ({ name: item.name, count: item.count })),
    [facets]
  );

  const filterableFields = useMemo(() => {
    return fieldDefinitions.filter(
      (f) =>
        !['description', 'abstract', 'subtitle', 'subSubtitle', 'type', 'resources'].includes(
          f.name
        )
    );
  }, [fieldDefinitions]);

  const parsedHeroQuery = useMemo(
    () => parseLogicalSearchQuery(heroSearchQuery),
    [heroSearchQuery]
  );

  const inlineSearchSplit = useMemo(
    () => splitFluentInlineSearch(heroSearchQuery),
    [heroSearchQuery]
  );

  const isHeroSearchActive = parsedHeroQuery.clauses.length > 0;

  const handleToggleJoinOperator = (clauseIdx: number) => {
    const nextClauses = inlineSearchSplit.committedClauses.map((c, idx) =>
      idx === clauseIdx
        ? {
            ...c,
            hasExplicitJoin: true,
            joinWithPrev: (c.joinWithPrev === 'OR' ? 'AND' : 'OR') as LogicalOperatorType,
          }
        : c
    );
    const serialized = serializeSearchClauses(nextClauses);
    setHeroSearchQuery(
      serialized +
        (serialized && (inlineSearchSplit.trailingJoinOp || inlineSearchSplit.draftInput) ? ' ' : '') +
        (inlineSearchSplit.trailingJoinOp
          ? (inlineSearchSplit.trailingJoinOp === 'OR' ? '\u06CC\u0627 ' : '\u0648 ')
          : '') +
        inlineSearchSplit.draftInput
    );
    heroSearchInputRef.current?.focus();
  };

  const handleToggleClauseNegation = (clauseIdx: number) => {
    const nextClauses = inlineSearchSplit.committedClauses.map((c, idx) =>
      idx === clauseIdx
        ? {
            ...c,
            hasLeadingNot: !c.hasLeadingNot,
            negated: !c.negated,
          }
        : c
    );
    const serialized = serializeSearchClauses(nextClauses);
    setHeroSearchQuery(
      serialized +
        (serialized && (inlineSearchSplit.trailingJoinOp || inlineSearchSplit.draftInput) ? ' ' : '') +
        (inlineSearchSplit.trailingJoinOp
          ? (inlineSearchSplit.trailingJoinOp === 'OR' ? '\u06CC\u0627 ' : '\u0648 ')
          : '') +
        inlineSearchSplit.draftInput
    );
    heroSearchInputRef.current?.focus();
  };

  const handleToggleTrailingOperator = () => {
    const currentOp = inlineSearchSplit.trailingJoinOp;
    if (!currentOp) return;
    const newOpText = currentOp === 'AND' ? '\u06CC\u0627 ' : '\u0648 ';
    const next = heroSearchQuery.replace(
      /(?:\u0648|\u06CC\u0627|AND|OR|&&|\|\|)\s*$/i,
      newOpText
    );
    setHeroSearchQuery(next);
    heroSearchInputRef.current?.focus();
  };

  useEffect(() => {
    if (!isHeroSearchActive) {
      setSearchResults({
        matchedTags: [],
        matchedTypes: [],
        matchedTitlePosts: [],
        matchedContentPosts: [],
        totalCount: 0,
      });
      setSearchLoading(false);
      setSearchError(false);
      return;
    }

    setSearchLoading(true);
    setSearchError(false);
    const handle = window.setTimeout(() => {
      searchPosts(heroSearchQuery)
        .then((res) => {
          setSearchResults(res);
        })
        .catch(() => {
          setSearchError(true);
        })
        .finally(() => {
          setSearchLoading(false);
        });
    }, 250);

    return () => window.clearTimeout(handle);
  }, [heroSearchQuery, isHeroSearchActive]);

  const realtimeSearchResults = useMemo(() => {
    return searchResults;
  }, [searchResults]);

  // Load the lightweight graph corpus only when the graph is opened.
  useEffect(() => {
    if (!showGlobalGraph || graphPosts || graphRequestedRef.current) return;
    graphRequestedRef.current = true;
    setGraphLoading(true);
    fetchGraphPosts(true)
      .then((posts) => setGraphPosts(posts))
      .catch(() => setGraphPosts([]))
      .finally(() => {
        graphRequestedRef.current = false;
        setGraphLoading(false);
      });
  }, [showGlobalGraph, graphPosts]);

  const dynamicFilterActiveCount = Object.values(dynamicFilters).filter(
    (v) => v && v !== 'ALL'
  ).length;

  const activeFilterCount =
    (selectedType !== 'ALL' ? 1 : 0) +
    (selectedTag !== 'ALL' ? 1 : 0) +
    (sortBy !== 'NEWEST' ? 1 : 0) +
    dynamicFilterActiveCount +
    (archiveSearchQuery ? 1 : 0);

  // Progressive reveal for each live-search result category.
  const searchTagPagination = useLoadMore(realtimeSearchResults.matchedTags, 24, {
    getItemKey: (tagItem) => tagItem.name,
  });
  const searchTypePagination = useLoadMore(realtimeSearchResults.matchedTypes, 24, {
    getItemKey: (typeItem) => typeItem.name,
  });
  const searchTitlePagination = useLoadMore(realtimeSearchResults.matchedTitlePosts, 24, {
    getItemKey: (item) => item.post.id,
  });
  const searchContentPagination = useLoadMore(realtimeSearchResults.matchedContentPosts, 20, {
    getItemKey: (item) => item.post.id,
  });

  const hasActiveFilters = activeFilterCount > 0;

  const resetAllFilters = () => {
    setSelectedType('ALL');
    setSelectedTag('ALL');
    setSortBy('NEWEST');
    setDynamicFilters({});
    setArchiveSearchInput('');
    setArchiveSearchQuery('');
  };

  const toggleFilterAccordionSection = (sectionKey: string) => {
    setOpenFilterSections((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }));
  };

  const handleSelectTagFromHeroSearch = (tagName: string) => {
    setSelectedTag(tagName);
    setHeroSearchQuery('');
    setTimeout(() => {
      archiveSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSelectTypeFromHeroSearch = (typeName: string) => {
    setSelectedType(typeName);
    setHeroSearchQuery('');
    setTimeout(() => {
      archiveSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const renderCollapsibleFilterMenuContent = (isSheetOrDrawer = false) => (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-[var(--outline-variant)] bg-[var(--surface-container-low)]/90">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[var(--primary)]" />
          <span className="text-xs font-serif-display font-bold text-[var(--foreground)]">
            {t('posts.filter.drawer_title')}
          </span>
          {activeFilterCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-[var(--primary)] text-white text-[10px]  font-semibold">
              {toPersianDigits(activeFilterCount)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-2 py-1 rounded text-[11px] font-medium text-[var(--primary)] hover:bg-[var(--primary)]/10 transition-colors"
            >
              {t('common.clear_all')}
            </button>
          )}
          {isSheetOrDrawer && (
            <button
              type="button"
              onClick={() => setIsFilterMenuOpen(false)}
              title={t('posts.filter.close_tooltip')}
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--foreground)] dark:hover:text-white hover:bg-[var(--outline-variant)] dark:hover:bg-[var(--outline-variant)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div
        className={`divide-y divide-[var(--outline-variant)] dark:divide-[var(--outline-variant)] overflow-y-auto ${
          isSheetOrDrawer ? 'max-h-[65vh] md:max-h-[calc(100vh-70px)]' : ''
        }`}
      >
        {/* 1. Sort Order Section */}
        <div className="p-3.5">
          <button
            type="button"
            onClick={() => toggleFilterAccordionSection('sort')}
            className="w-full flex items-center justify-between text-right text-xs font-semibold text-[var(--foreground)]"
          >
            <span className="flex items-center gap-1.5">
              <span>{t('posts.filter.sort_heading')}</span>
              {sortBy !== 'NEWEST' && (
                <span className="w-2 h-2 rounded-full bg-[var(--primary)]" />
              )}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[var(--text-muted)] transition-transform ${
                openFilterSections.sort ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openFilterSections.sort && (
            <div className="mt-3 grid grid-cols-1 gap-1.5">
              {(
                [
                  { id: 'NEWEST', label: t('posts.filter.sort_newest') },
                  { id: 'OLDEST', label: t('posts.filter.sort_oldest') },
                  { id: 'READING_TIME', label: t('posts.filter.sort_reading_time') },
                  { id: 'TITLE', label: t('posts.filter.sort_title') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortBy(opt.id)}
                  className={`w-full text-right px-3 py-1.5 rounded-md text-xs transition-colors flex items-center justify-between ${
                    sortBy === opt.id
                      ? 'bg-[var(--primary)] text-white font-semibold'
                      : 'bg-[var(--surface-container-lowest)] text-[var(--text-secondary)] hover:bg-[var(--outline-variant)] dark:hover:bg-[var(--outline-variant)]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {sortBy === opt.id && <span className="text-[10px]">✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 2. Monograph Type Section */}
        <div className="p-3.5">
          <button
            type="button"
            onClick={() => toggleFilterAccordionSection('type')}
            className="w-full flex items-center justify-between text-right text-xs font-semibold text-[var(--foreground)]"
          >
            <span className="flex items-center gap-1.5">
              <span>{t('posts.filter.type_heading')}</span>
              {selectedType !== 'ALL' && (
                <span className="px-1.5 py-0.2 rounded bg-[var(--primary)]/15 text-[var(--primary)] text-[10px]">
                  {selectedType}
                </span>
              )}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[var(--text-muted)] transition-transform ${
                openFilterSections.type ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openFilterSections.type && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedType('ALL')}
                className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                  selectedType === 'ALL'
                    ? 'bg-[var(--primary)] text-white font-semibold'
                    : 'bg-[var(--surface-container-lowest)] border border-[var(--outline-variant)] text-[var(--text-secondary)]'
                }`}
              >
                {t('posts.filter.all_types', { count: facets?.total ?? 0 })}
              </button>
              {facetTypes.map((tp) => (
                <button
                  key={tp.name}
                  type="button"
                  onClick={() =>
                    setSelectedType(selectedType === tp.name ? 'ALL' : tp.name)
                  }
                  className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                    selectedType === tp.name
                      ? 'bg-[var(--primary)] text-white font-semibold'
                      : 'bg-[var(--surface-container-lowest)] border border-[var(--outline-variant)] text-[var(--text-secondary)] hover:border-[var(--primary)]'
                  }`}
                >
                  {tp.name} ({toPersianDigits(tp.count)})
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 3. Thematic Tags Section */}
        <div className="p-3.5">
          <button
            type="button"
            onClick={() => toggleFilterAccordionSection('tags')}
            className="w-full flex items-center justify-between text-right text-xs font-semibold text-[var(--foreground)]"
          >
            <span className="flex items-center gap-1.5">
              <span>{t('posts.filter.tags_heading')}</span>
              {selectedTag !== 'ALL' && (
                <span className="px-1.5 py-0.2 rounded bg-[var(--primary)]/15 text-[var(--primary)] text-[10px] ">
                  #{selectedTag}
                </span>
              )}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[var(--text-muted)] transition-transform ${
                openFilterSections.tags ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openFilterSections.tags && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedTag('ALL')}
                className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                  selectedTag === 'ALL'
                    ? 'bg-[var(--foreground)] text-white font-semibold'
                    : 'bg-[var(--surface-container-lowest)] border border-[var(--outline-variant)] text-[var(--text-secondary)]'
                }`}
              >
                {t('posts.filter.all_tags')}
              </button>
              {facetTags.map((tg) => (
                <button
                  key={tg.name}
                  type="button"
                  onClick={() =>
                    setSelectedTag(selectedTag === tg.name ? 'ALL' : tg.name)
                  }
                  className={`px-2.5 py-1 rounded-md text-xs  transition-colors ${
                    selectedTag === tg.name
                      ? 'bg-[var(--foreground)] text-white font-semibold'
                      : 'bg-[var(--surface-container-lowest)] border border-[var(--outline-variant)] text-[var(--text-secondary)] hover:border-[var(--primary)]'
                  }`}
                >
                  #{tg.name} ({toPersianDigits(tg.count)})
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 4. Dynamic Archival Fields Section */}
        <div className="p-3.5">
          <button
            type="button"
            onClick={() => toggleFilterAccordionSection('fields')}
            className="w-full flex items-center justify-between text-right text-xs font-semibold text-[var(--foreground)]"
          >
            <span className="flex items-center gap-1.5">
              <span>{t('posts.filter.fields_heading')}</span>
              {dynamicFilterActiveCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[var(--primary)] text-white text-[10px] ">
                  {toPersianDigits(dynamicFilterActiveCount)}
                </span>
              )}
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[var(--text-muted)] transition-transform ${
                openFilterSections.fields ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openFilterSections.fields && (
            <div className="mt-3 space-y-3">
              {filterableFields.map((fieldDef) => {
                const distinctValues = facets?.fieldValues?.[fieldDef.name] || [];

                return (
                  <div key={fieldDef.id} className="space-y-1">
                    <label className="block text-[11px] font-medium text-[var(--text-muted)]">
                      {fieldDef.label}
                    </label>
                    {distinctValues.length > 0 && distinctValues.length <= 8 ? (
                      <Select
                        value={dynamicFilters[fieldDef.name] || 'ALL'}
                        onValueChange={(val) =>
                          setDynamicFilters((prev) => ({
                            ...prev,
                            [fieldDef.name]: val,
                          }))
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL">
                            {t('posts.filter.all_field_values', { label: fieldDef.label })}
                          </SelectItem>
                          {distinctValues.map((val) => (
                            <SelectItem key={val} value={val}>
                              {toPersianDigits(val)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        type="text"
                        value={dynamicFilters[fieldDef.name] || ''}
                        onChange={(e) =>
                          setDynamicFilters((prev) => ({
                            ...prev,
                            [fieldDef.name]: e.target.value,
                          }))
                        }
                        placeholder={t('posts.filter.search_field_placeholder', {
                          label: fieldDef.label,
                        })}
                        className="h-8 text-xs"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* ==========================================================================
          FULL-BLEED NOCTURNE ARCHIVE HERO (Stitch index screen)
          Coordinated mesh-gradient atmosphere, dominant search box, quick-find
          tag chips and live archival counters.
         ========================================================================== */}
      <section
        aria-label={t('posts.hero.aria_label')}
        className="relative w-full overflow-hidden"
      >
        {/* Base layer: theme-aware hero artwork */}
        <img
          src="/hero-image-light.webp"
          alt=""
          aria-hidden="true"
          decoding="async"
          fetchPriority="high"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center select-none dark:hidden"
        />
        <img
          src="/hero-image-dark.webp"
          alt=""
          aria-hidden="true"
          decoding="async"
          fetchPriority="high"
          className="pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-center select-none dark:block"
        />
        {/* Atmosphere layer: Nocturne mesh gradient tinted over the artwork */}
        <div
          aria-hidden="true"
          className="hero-mesh-bg pointer-events-none absolute inset-0"
        />
        {/* Readability scrim + bottom fade into the page background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-background/15"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-linear-to-b from-transparent to-background"
        />

        <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-col items-center gap-6 px-4 pt-10 pb-10 text-center sm:px-6 sm:pt-14 sm:pb-14">
          {/* Title & Subtitle */}
          <div className="flex flex-col items-center gap-2">
            <div className="inline-flex items-center gap-2 text-[11px] uppercase tracking-wider text-[var(--primary)] font-sans-ui">
              <Compass className="w-3.5 h-3.5" />
              <span>{t('posts.hero.badge')}</span>
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-serif-display font-black text-foreground leading-tight text-balance">
              {t('posts.hero.title')}
            </h1>
            <p className="max-w-prose text-xs sm:text-sm font-serif-prose text-[var(--text-secondary)] leading-relaxed text-pretty">
              {t('posts.hero.subtitle')}
            </p>
          </div>

          {/* Live Archival Counter Pills */}
          <div className="flex items-center gap-2 font-sans-ui text-xs">
            <div className="px-3 py-1.5 rounded-full border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)]/80 backdrop-blur-sm">
              <span className="font-bold text-foreground tabular-nums">
                {toPersianDigits(facets?.total ?? archiveTotal)}
              </span>{' '}
              <span className="text-[var(--text-muted)]">
                {t('posts.hero.stat_posts')}
              </span>
            </div>
            <div className="px-3 py-1.5 rounded-full border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)]/80 backdrop-blur-sm">
              <span className="font-bold text-[var(--primary)] tabular-nums">
                {toPersianDigits(facetTags.length)}
              </span>{' '}
              <span className="text-[var(--text-muted)]">
                {t('posts.hero.stat_tags')}
              </span>
            </div>
          </div>

          {/* SECTION 2: Fluent All-Inside-Searchbox Logical Search Experience */}
          <div className="w-full max-w-2xl space-y-2.5 text-right">
            <div
              onClick={() => heroSearchInputRef.current?.focus()}
              className="cursor-text min-h-14 px-4 py-2 rounded-2xl border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)]/90 backdrop-blur-md focus-within:border-[var(--primary)] focus-within:ring-2 focus-within:ring-[var(--primary)]/20 shadow-sm transition-colors duration-150 flex flex-wrap items-center gap-1.5"
            >
              <Search className="w-5 h-5 text-[var(--primary)] shrink-0 ms-1" />

                  {/* Fluent Inline Searchbox: Search words retain normal search words style, only operators have badge-style */}
                  {inlineSearchSplit.committedClauses.map((clause, idx) => (
                    <React.Fragment key={clause.id}>
                      {/* Explicit Join Operator Badge (و / یا) */}
                      {clause.hasExplicitJoin && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleJoinOperator(idx);
                          }}
                          title={t('posts.search.toggle_operator_tooltip')}
                          className={`px-2 py-0.5 rounded-md text-xs font-sans-ui font-bold transition-colors whitespace-nowrap shrink-0 shadow-xs cursor-pointer ${
                            clause.joinWithPrev === 'OR'
                              ? 'bg-[var(--primary-hover)]/15 text-[var(--primary-hover)] dark:bg-[var(--primary)]/20 border border-[var(--primary-hover)]/30 hover:bg-[var(--primary-hover)]/25'
                              : 'bg-[var(--primary)]/15 text-[var(--primary)] border border-[var(--primary)]/30 hover:bg-[var(--primary)]/25'
                          }`}
                        >
                          {clause.joinWithPrev === 'OR'
                            ? t('posts.search.op_or')
                            : t('posts.search.op_and')}
                        </button>
                      )}

                      {/* Explicit NOT Operator Badge (بدون) */}
                      {(clause.hasLeadingNot || clause.negated) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleClauseNegation(idx);
                          }}
                          title={t('posts.search.op_not')}
                          className="px-2 py-0.5 rounded-md text-xs font-sans-ui font-bold bg-[var(--error)]/15 text-[var(--error)] dark:text-[var(--error)] border border-[var(--error)]/30 whitespace-nowrap shrink-0 shadow-xs cursor-pointer select-none hover:bg-[var(--error)]/25"
                        >
                          {t('posts.search.op_not')}
                        </button>
                      )}

                      {/* Search words keep normal search words style (NOT converted to badge-style) */}
                      <span className="text-sm sm:text-base font-sans-ui text-[var(--foreground)] px-1 select-text">
                        {clause.isExact ? `«${clause.text}»` : clause.text}
                      </span>
                    </React.Fragment>
                  ))}

                  {/* Active Pending Operator Badge */}
                  {inlineSearchSplit.trailingJoinOp && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleTrailingOperator();
                      }}
                      title={t('posts.search.toggle_operator_tooltip')}
                      className={`px-2 py-0.5 rounded-md text-xs font-sans-ui font-bold whitespace-nowrap shrink-0 border transition-colors shadow-xs cursor-pointer ${
                        inlineSearchSplit.trailingJoinOp === 'OR'
                          ? 'bg-[var(--primary-hover)]/15 text-[var(--primary-hover)] dark:bg-[var(--primary)]/20 border-[var(--primary-hover)]/30 hover:bg-[var(--primary-hover)]/25'
                          : 'bg-[var(--primary)]/15 text-[var(--primary)] border-[var(--primary)]/30 hover:bg-[var(--primary)]/25'
                      }`}
                    >
                      {inlineSearchSplit.trailingJoinOp === 'OR'
                        ? t('posts.search.op_or')
                        : t('posts.search.op_and')}
                    </button>
                  )}
                  {inlineSearchSplit.trailingNegation && (
                    <span className="px-2 py-0.5 rounded-md text-xs font-sans-ui font-bold bg-[var(--error)]/15 text-[var(--error)] dark:text-[var(--error)] border border-[var(--error)]/30 whitespace-nowrap shrink-0 shadow-xs">
                      {t('posts.search.op_not')}
                    </span>
                  )}

                  {/* Seamless Inline Text Input */}
                  <input
                    ref={heroSearchInputRef}
                    type="text"
                    value={inlineSearchSplit.draftInput}
                    onChange={(e) =>
                      setHeroSearchQuery(inlineSearchSplit.committedText + e.target.value)
                    }
                    onKeyDown={(e) => {
                      if (
                        e.key === 'Backspace' &&
                        inlineSearchSplit.draftInput === '' &&
                        heroSearchQuery.length > 0
                      ) {
                        e.preventDefault();
                        const trimmed = heroSearchQuery.trimEnd();
                        const withoutTrailingOp = trimmed.replace(
                          /\s*(?:و|یا|بدون|AND|OR|NOT|&&|\|\||[-!])\s*$/i,
                          ''
                        );
                        if (withoutTrailingOp.length < heroSearchQuery.length) {
                          setHeroSearchQuery(withoutTrailingOp);
                        } else {
                          const lastSpace = trimmed.lastIndexOf(' ');
                          setHeroSearchQuery(lastSpace !== -1 ? trimmed.slice(0, lastSpace) : '');
                        }
                      }
                    }}
                    placeholder={
                      inlineSearchSplit.committedClauses.length === 0
                        ? t('posts.search.placeholder')
                        : t('posts.search.placeholder_continue')
                    }
                    className="flex-1 min-w-[180px] py-1.5 px-1 bg-transparent text-sm sm:text-base font-sans-ui text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none"
                    aria-label={t('posts.search.aria_label')}
                  />

                  {/* Trailing Live Counter, Clear Button & '?' Search Rules Dialog Trigger */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-1.5 shrink-0 font-sans-ui mr-auto"
                  >
                    {isHeroSearchActive && (
                      <>
                        <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--primary)]/12 dark:bg-[var(--primary)]/15 text-[var(--primary)] text-xs  font-semibold whitespace-nowrap">
                          {t('posts.search.results_count', {
                            count: realtimeSearchResults.totalCount,
                          })}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setHeroSearchQuery('');
                            heroSearchInputRef.current?.focus();
                          }}
                          title={t('posts.search.clear_tooltip')}
                          className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--foreground)] dark:hover:text-white hover:bg-[var(--outline-variant)] dark:hover:bg-[var(--outline-variant)] transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => setIsSearchHelpDialogOpen(true)}
                      title={t('posts.search.help_title')}
                      aria-label={t('posts.search.help_title')}
                      className="w-7 h-7 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-low)] hover:border-[var(--primary)] text-[var(--text-secondary)] hover:text-[var(--primary)] inline-flex items-center justify-center transition-colors shrink-0"
                    >
                      <HelpCircle className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* '?' HANDY & SIMPLE SEARCH RULES DIALOG */}
                <Dialog
                  open={isSearchHelpDialogOpen}
                  onOpenChange={setIsSearchHelpDialogOpen}
                >
                  <DialogContent className="max-w-lg p-0">
                    <DialogHeader>
                      <DialogTitle className="flex items-center gap-2 text-sm sm:text-base">
                        <HelpCircle className="w-4 h-4 text-[var(--primary)]" />
                        <span>{t('posts.search.help_title')}</span>
                      </DialogTitle>
                    </DialogHeader>

                    <div className="p-5 space-y-3 text-xs leading-relaxed">
                      <p className="text-text-secondary">
                        {t('posts.search.help_intro')}
                      </p>

                      <div className="space-y-2">
                        <div className="p-3 rounded-xl border border-border bg-surface/65 flex items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="font-bold text-[var(--primary)]">
                              {t('posts.search.rule_exact_title')}
                            </div>
                            <div className="text-text-secondary">
                              {t('posts.search.rule_exact_desc')}
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              setHeroSearchQuery(`${t('posts.search.sample_exact')} `);
                              setIsSearchHelpDialogOpen(false);
                              heroSearchInputRef.current?.focus();
                            }}
                          >
                            {t('posts.search.sample_exact')}
                          </Button>
                        </div>

                        <div className="p-3 rounded-xl border border-border bg-surface/65 flex items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="font-bold text-foreground">
                              {t('posts.search.rule_and_title')}
                            </div>
                            <div className="text-text-secondary">
                              {t('posts.search.rule_and_desc')}
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              setHeroSearchQuery(`${t('posts.search.sample_and')} `);
                              setIsSearchHelpDialogOpen(false);
                              heroSearchInputRef.current?.focus();
                            }}
                          >
                            {t('posts.search.sample_and')}
                          </Button>
                        </div>

                        <div className="p-3 rounded-xl border border-border bg-surface/65 flex items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="font-bold text-[var(--primary-hover)]">
                              {t('posts.search.rule_or_title')}
                            </div>
                            <div className="text-text-secondary">
                              {t('posts.search.rule_or_desc')}
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              setHeroSearchQuery(`${t('posts.search.sample_or')} `);
                              setIsSearchHelpDialogOpen(false);
                              heroSearchInputRef.current?.focus();
                            }}
                          >
                            {t('posts.search.sample_or')}
                          </Button>
                        </div>

                        <div className="p-3 rounded-xl border border-border bg-surface/65 flex items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="font-bold text-destructive dark:text-[var(--error)]">
                              {t('posts.search.rule_not_title')}
                            </div>
                            <div className="text-text-secondary">
                              {t('posts.search.rule_not_desc')}
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              setHeroSearchQuery(`${t('posts.search.sample_not')} `);
                              setIsSearchHelpDialogOpen(false);
                              heroSearchInputRef.current?.focus();
                            }}
                          >
                            {t('posts.search.sample_not')}
                          </Button>
                        </div>
                      </div>
                    </div>

                    <DialogFooter className="sm:justify-between items-center text-[11px] text-muted-foreground">
                      <span>{t('posts.search.shortcut_hint')}</span>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setIsSearchHelpDialogOpen(false)}
                      >
                        {t('posts.search.got_it')}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                {/* Quick Interactive Search Prompts OR Active Realtime Breakdown Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-sans-ui">
                  {!isHeroSearchActive ? (
                    <div className="flex flex-wrap items-center justify-center gap-2 text-[var(--text-secondary)]">
                      <span className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                        {t('posts.search.quick_explore')}
                      </span>
                      {facetTypes.slice(0, 2).map((tp) => (
                        <button
                          key={`suggest-type-${tp.name}`}
                          type="button"
                          onClick={() => setHeroSearchQuery(`${tp.name} `)}
                          className="px-2.5 py-1 rounded-full border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)]/80 text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition-colors whitespace-nowrap shrink-0"
                        >
                          {t('posts.search.type_prefix', { name: tp.name })}
                        </button>
                      ))}
                      {facetTags.slice(0, 4).map((tg) => (
                        <button
                          key={`suggest-tag-${tg.name}`}
                          type="button"
                          onClick={() =>
                            onOpenTag ? onOpenTag(tg.name) : setHeroSearchQuery(`${tg.name} `)
                          }
                          className="px-2.5 py-1 rounded-full border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)]/80 text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition-colors whitespace-nowrap shrink-0"
                        >
                          <bdi>#{tg.name}</bdi>
                        </button>
                      ))}
                      {onOpenTagsDirectory && (
                        <button
                          type="button"
                          onClick={onOpenTagsDirectory}
                          className="px-2.5 py-1 rounded-full border border-[var(--primary)]/35 bg-[var(--primary)]/10 text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] transition-colors font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                        >
                          <Hash className="w-3 h-3" />
                          <span>{t('posts.search.tags_glossary')}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="w-full flex flex-wrap items-center justify-between gap-3 pt-0.5">
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                        <span>
                          {t('posts.search.breakdown_for')}{' '}
                          <strong className="text-[var(--primary)]">
                            «{heroSearchQuery}»
                          </strong>
                          :
                        </span>
                        <span className="">
                          {t('posts.search.cat_tags_short', {
                            count: realtimeSearchResults.matchedTags.length,
                          })}
                        </span>
                        <span aria-hidden="true">•</span>
                        <span className="">
                          {t('posts.search.cat_types_short', {
                            count: realtimeSearchResults.matchedTypes.length,
                          })}
                        </span>
                        <span aria-hidden="true">•</span>
                        <span className="">
                          {t('posts.search.cat_titles_short', {
                            count: realtimeSearchResults.matchedTitlePosts.length,
                          })}
                        </span>
                        <span aria-hidden="true">•</span>
                        <span className="">
                          {t('posts.search.cat_content_short', {
                            count: realtimeSearchResults.matchedContentPosts.length,
                          })}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setHeroSearchQuery('')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline whitespace-nowrap shrink-0"
                      >
                        <span>{t('posts.search.back_to_list')}</span>
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
          </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {/* ==========================================================================
              CONDITIONAL VIEWPORT BELOW HERO SEARCH
             ========================================================================== */}
          {isHeroSearchActive ? (
            <section className="max-w-6xl mx-auto space-y-8 pt-1 pb-12 font-sans-ui">
              {searchLoading ? (
                <div className="py-16 text-center text-xs text-[var(--text-muted)]">
                  {t('common.loading')}
                </div>
              ) : realtimeSearchResults.totalCount === 0 ? (
                <div className="py-16 px-6 text-center rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/60/60 space-y-4">
                  <Search className="w-8 h-8 text-[var(--primary)] mx-auto opacity-75" />
                  <div className="space-y-1">
                    <h2 className="text-lg font-serif-display font-bold text-[var(--foreground)]">
                      {t('posts.search.no_results_title', { query: heroSearchQuery })}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                      {t('posts.search.no_results_desc')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHeroSearchQuery('')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--primary)] text-white text-xs font-medium hover:bg-[var(--primary-hover)] transition-colors"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>{t('posts.search.back_home')}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-8">
                  {/* CATEGORY 1: TAGS */}
                  <div className="rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/65 p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-[var(--outline-variant)] pb-3">
                      <div className="flex items-center gap-2">
                        <Hash className="w-4 h-4 text-[var(--primary)]" />
                        <h2 className="text-sm font-serif-display font-bold text-[var(--foreground)]">
                          {t('posts.search.cat_tags')}
                        </h2>
                      </div>
                      <span className="text-xs  text-[var(--text-muted)]">
                        {t('posts.search.tags_count_badge', {
                          count: realtimeSearchResults.matchedTags.length,
                        })}
                      </span>
                    </div>

                    {realtimeSearchResults.matchedTags.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">
                        {t('posts.search.no_tag_match', { query: heroSearchQuery })}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {searchTagPagination.visibleItems.map((tagItem) => (
                          <div
                            key={tagItem.name}
                            className="p-3.5 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] hover:border-[var(--primary)] transition-colors flex flex-col justify-between gap-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm  font-semibold text-[var(--foreground)]">
                                #{highlightMatchedTerms(tagItem.name, parsedHeroQuery.positiveTerms)}
                              </span>
                              <span className="text-[11px]  text-[var(--text-muted)]">
                                {t('posts.count.monographs', { count: tagItem.count })}
                              </span>
                            </div>

                            {tagItem.posts.length > 0 && (
                              <div className="space-y-1 border-t border-[var(--outline-variant)]/70 pt-2">
                                {tagItem.posts.slice(0, 2).map((p) => (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => onOpenPost(p.id)}
                                    className="w-full text-right text-xs text-[var(--text-secondary)] hover:text-[var(--primary)] truncate block"
                                  >
                                    • {p.title}
                                  </button>
                                ))}
                              </div>
                            )}

                            <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                              {onOpenTag && (
                                <button
                                  type="button"
                                  onClick={() => onOpenTag(tagItem.name)}
                                  className="text-xs font-semibold text-[var(--primary)] inline-flex items-center gap-1 hover:underline"
                                >
                                  <span>
                                    {t('posts.search.open_tag_article', { tag: tagItem.name })}
                                  </span>
                                  <ArrowLeft className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleSelectTagFromHeroSearch(tagItem.name)}
                                className="text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--foreground)] dark:hover:text-white hover:underline"
                              >
                                {t('posts.search.filter_in_archive')}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <LoadMoreButton
                      hasMore={searchTagPagination.hasMore}
                      remaining={searchTagPagination.remaining}
                      onClick={searchTagPagination.loadMore}
                    />
                  </div>

                  {/* CATEGORY 2: TYPES */}
                  <div className="rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/65 p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-[var(--outline-variant)] pb-3">
                      <div className="flex items-center gap-2">
                        <Layers className="w-4 h-4 text-[var(--primary)]" />
                        <h2 className="text-sm font-serif-display font-bold text-[var(--foreground)]">
                          {t('posts.search.cat_types')}
                        </h2>
                      </div>
                      <span className="text-xs  text-[var(--text-muted)]">
                        {t('posts.search.types_count_badge', {
                          count: realtimeSearchResults.matchedTypes.length,
                        })}
                      </span>
                    </div>

                    {realtimeSearchResults.matchedTypes.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">
                        {t('posts.search.no_type_match', { query: heroSearchQuery })}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {searchTypePagination.visibleItems.map((typeItem) => (
                          <div
                            key={typeItem.name}
                            className="p-3.5 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] hover:border-[var(--primary)] transition-colors flex flex-col justify-between gap-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-serif-display font-bold text-[var(--foreground)]">
                                {highlightMatchedTerms(typeItem.name, parsedHeroQuery.positiveTerms)}
                              </span>
                              <span className="text-[11px]  text-[var(--text-muted)]">
                                {t('posts.count.monographs', { count: typeItem.count })}
                              </span>
                            </div>

                            {typeItem.posts.length > 0 && (
                              <div className="space-y-1 border-t border-[var(--outline-variant)]/70 pt-2">
                                {typeItem.posts.slice(0, 2).map((p) => (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => onOpenPost(p.id)}
                                    className="w-full text-right text-xs text-[var(--text-secondary)] hover:text-[var(--primary)] truncate block"
                                  >
                                    • {p.title}
                                  </button>
                                ))}
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() => handleSelectTypeFromHeroSearch(typeItem.name)}
                              className="pt-1 text-xs font-medium text-[var(--primary)] inline-flex items-center gap-1 hover:underline self-start"
                            >
                              <span>
                                {t('posts.search.show_all_of_type', { type: typeItem.name })}
                              </span>
                              <ArrowLeft className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <LoadMoreButton
                      hasMore={searchTypePagination.hasMore}
                      remaining={searchTypePagination.remaining}
                      onClick={searchTypePagination.loadMore}
                    />
                  </div>

                  {/* CATEGORY 3: POST TITLES, SUBTITLES & SUB-SUBTITLES */}
                  <div className="rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/65 p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-[var(--outline-variant)] pb-3">
                      <div className="flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-[var(--primary)]" />
                        <h2 className="text-sm font-serif-display font-bold text-[var(--foreground)]">
                          {t('posts.search.cat_titles')}
                        </h2>
                      </div>
                      <span className="text-xs  text-[var(--text-muted)]">
                        {t('posts.count.monographs', {
                          count: realtimeSearchResults.matchedTitlePosts.length,
                        })}
                      </span>
                    </div>

                    {realtimeSearchResults.matchedTitlePosts.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">
                        {t('posts.search.no_title_match', { query: heroSearchQuery })}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {searchTitlePagination.visibleItems.map(
                          ({ post, inTitle, inSubtitle, inSubSubtitle }) => (
                            <article
                              key={post.id}
                              onClick={() => onOpenPost(post.id)}
                              className="group cursor-pointer p-4 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] hover:border-[var(--primary)] transition-colors flex gap-4 items-start"
                            >
                              <div className="w-20 h-20 rounded-md overflow-hidden border border-[var(--outline-variant)] bg-[var(--outline-variant)] dark:bg-[var(--outline-variant)] shrink-0">
                                <ImageWithFallback
                                  src={post.coverImage || ''}
                                  alt={post.title}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              </div>

                              <div className="flex-1 min-w-0 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                                  <span className="text-[var(--primary)] font-semibold">
                                    {String(
                                      post.fields.type ||
                                        post.tags[0] ||
                                        t('post.default_type')
                                    )}
                                  </span>
                                  {inTitle && (
                                    <>
                                      <span aria-hidden="true">•</span>
                                      <span className="text-[var(--primary-hover)] font-medium">
                                        {t('posts.search.match_in_title')}
                                      </span>
                                    </>
                                  )}
                                  {inSubtitle && (
                                    <>
                                      <span aria-hidden="true">•</span>
                                      <span className="text-[var(--primary-hover)] font-medium">
                                        {t('posts.search.match_in_subtitle')}
                                      </span>
                                    </>
                                  )}
                                  {inSubSubtitle && (
                                    <>
                                      <span aria-hidden="true">•</span>
                                      <span className="text-[var(--primary-hover)] font-medium">
                                        {t('posts.search.match_in_subsubtitle')}
                                      </span>
                                    </>
                                  )}
                                </div>

                                {post.fields.subSubtitle && (
                                  <div className="text-xs font-serif-display font-semibold text-[var(--text-secondary)]">
                                    {highlightMatchedTerms(
                                      String(post.fields.subSubtitle),
                                      parsedHeroQuery.positiveTerms
                                    )}
                                  </div>
                                )}

                                <h3 className="text-base font-serif-display font-bold text-[var(--foreground)] group-hover:text-[var(--primary)] dark:group-hover:text-[var(--primary)] transition-colors leading-snug">
                                  {highlightMatchedTerms(
                                    post.title,
                                    parsedHeroQuery.positiveTerms
                                  )}
                                </h3>

                                {post.fields.subtitle && (
                                  <p className="text-xs font-serif-prose text-[var(--on-surface-variant)] leading-relaxed line-clamp-2">
                                    {highlightMatchedTerms(
                                      String(post.fields.subtitle),
                                      parsedHeroQuery.positiveTerms
                                    )}
                                  </p>
                                )}
                              </div>
                            </article>
                          )
                        )}
                      </div>
                    )}
                    <LoadMoreButton
                      hasMore={searchTitlePagination.hasMore}
                      remaining={searchTitlePagination.remaining}
                      onClick={searchTitlePagination.loadMore}
                    />
                  </div>

                  {/* CATEGORY 4: POST CONTENT & ARCHIVAL BODY MATCHES */}
                  <div className="rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/65 p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-[var(--outline-variant)] pb-3">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[var(--primary)]" />
                        <h2 className="text-sm font-serif-display font-bold text-[var(--foreground)]">
                          {t('posts.search.cat_content')}
                        </h2>
                      </div>
                      <span className="text-xs  text-[var(--text-muted)]">
                        {t('posts.count.monographs', {
                          count: realtimeSearchResults.matchedContentPosts.length,
                        })}
                      </span>
                    </div>

                    {realtimeSearchResults.matchedContentPosts.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">
                        {t('posts.search.no_content_match', { query: heroSearchQuery })}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {searchContentPagination.visibleItems.map(({ post, snippets }) => (
                          <article
                            key={post.id}
                            onClick={() => onOpenPost(post.id)}
                            className="group cursor-pointer p-4 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] hover:border-[var(--primary)] transition-colors space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-[var(--primary)]">
                                  {String(
                                    post.fields.type ||
                                      post.tags[0] ||
                                      t('post.default_type')
                                  )}
                                </span>
                                <span aria-hidden="true" className="text-[var(--text-muted)]">•</span>
                                <h3 className="text-base font-serif-display font-bold text-[var(--foreground)] group-hover:text-[var(--primary)] dark:group-hover:text-[var(--primary)] transition-colors">
                                  {highlightMatchedTerms(
                                    post.title,
                                    parsedHeroQuery.positiveTerms
                                  )}
                                </h3>
                              </div>

                              <span className="text-xs text-[var(--primary)] font-medium inline-flex items-center gap-1">
                                <span>{t('posts.card.read')}</span>
                                <ArrowLeft className="w-3.5 h-3.5" />
                              </span>
                            </div>

                            <div className="space-y-2 pt-1">
                              {snippets.map((snip, idx) => (
                                <div
                                  key={idx}
                                  className="p-2.5 rounded-md border border-[var(--outline-variant)]/80 bg-[var(--surface-container-low)]/60 text-xs font-serif-prose text-[var(--outline-variant)] leading-relaxed"
                                >
                                  <span className="font-sans-ui font-semibold text-[11px] text-[var(--text-muted)] ml-2">
                                    [{snip.sourceLabel}]:
                                  </span>
                                  <span>{snip.excerptBefore}</span>
                                  <mark className="bg-[var(--primary)]/15 dark:bg-[var(--primary)]/25 text-[var(--primary)] px-1 rounded font-semibold">
                                    {snip.matchedText}
                                  </mark>
                                  <span>{snip.excerptAfter}</span>
                                </div>
                              ))}
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                    <LoadMoreButton
                      hasMore={searchContentPagination.hasMore}
                      remaining={searchContentPagination.remaining}
                      onClick={searchContentPagination.loadMore}
                    />
                  </div>
                </div>
              )}
            </section>
          ) : (
            /* ==========================================================================
               CENTERED TRI-PANE ARCHIVE CANVAS (3 cols / 6 cols / 3 cols on lg+)
               Mid-size (md): 2 columns (Sidebar A 4 cols + Main 8 cols, Sidebar B below)
               ========================================================================== */
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-7 items-start">
              {/* SIDEBAR A (Start / Left in LTR, Right in RTL): Filters, Types & Tags */}
              <aside
                aria-label={t('posts.filter.drawer_title')}
                className="hidden md:block md:col-span-4 lg:col-span-3 md:sticky md:top-[84px]"
              >
                <div className="rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/85 shadow-xs overflow-hidden font-sans-ui">
                  {renderCollapsibleFilterMenuContent(false)}
                </div>
              </aside>

              {/* CENTER SINGLE-COLUMN MAIN CONTENT */}
              <section
                ref={archiveSectionRef}
                className="md:col-span-8 lg:col-span-6 min-w-0 space-y-6 pb-10"
              >

              {/* STICKY SECTION HEADER with Filter Trigger Button & Applied Filters Badge */}
              <div className="sticky top-[68px] z-20 -mx-2 px-2 py-3 bg-[var(--surface-container-lowest)]/95/95 backdrop-blur-md border-b border-[var(--outline-variant)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <h2 className="text-lg sm:text-xl font-serif-display font-semibold text-[var(--foreground)]">
                    {hasActiveFilters
                      ? (archiveSearchQuery
                        ? t('posts.archive.search_results_count', { count: archiveTotal, query: archiveSearchQuery })
                        : t('posts.archive.filtered_title'))
                      : t('posts.section.all_posts')}
                  </h2>
                  {archiveSearchQuery && (
                    <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[var(--outline-variant)]/50 dark:bg-[var(--outline-variant)]/50 text-xs text-[var(--text-muted)] shrink-0">
                      <span className="truncate max-w-[100px] sm:max-w-none">{archiveSearchQuery}</span>
                      <button 
                        onClick={() => setArchiveSearchInput('')}
                        className="hover:text-[var(--primary)] transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
                <div className="relative hidden sm:block">
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={archiveSearchInput}
                    onChange={(e) => setArchiveSearchInput(e.target.value)}
                    placeholder={t('posts.archive.search_placeholder')}
                    aria-label={t('posts.archive.search_aria_label')}
                    className="w-40 lg:w-56 pr-9 pl-3 py-1.5 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-low)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20 focus:border-[var(--primary)]"
                  />
                </div>

                <div className="flex items-center gap-2 font-sans-ui">
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--primary)] hover:bg-[var(--primary)]/10 transition-colors whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('common.reset')}</span>
                    </button>
                  )}

                  {/* Global Knowledge Graph Toggle */}
                  <button
                    type="button"
                    onClick={() => setShowGlobalGraph((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      showGlobalGraph
                        ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                        : 'border-[var(--outline-variant)] bg-[var(--surface-container-low)] text-[var(--foreground)] dark:text-[var(--surface-container-low)] hover:border-[var(--primary)]'
                    }`}
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">
                      {showGlobalGraph
                        ? t('posts.filter.hide_graph')
                        : t('posts.filter.show_graph')}
                    </span>
                  </button>

                  {/* Mobile Filter Trigger Button with Badge of Applied Filters (Sidebar A is persistent on md+) */}
                  <button
                    type="button"
                    onClick={() => {
                      const nextOpen = !isFilterMenuOpen;
                      setIsFilterMenuOpen(nextOpen);
                      if (nextOpen) {
                        trackVisitorEvent({
                          category: 'FEATURE_USE',
                          action: 'filter_menu_open',
                          metadata: { activeFilterCount },
                        });
                      }
                    }}
                    className={`md:hidden inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                      isFilterMenuOpen || hasActiveFilters
                        ? 'border-[var(--primary)] bg-[var(--primary)] text-white shadow-xs'
                        : 'border-[var(--outline-variant)] bg-[var(--surface-container-low)] text-[var(--foreground)] dark:text-[var(--surface-container-low)] hover:border-[var(--primary)]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{t('posts.filter.button')}</span>
                    {activeFilterCount > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px]  font-bold leading-none ${
                          isFilterMenuOpen || hasActiveFilters
                            ? 'bg-white text-[var(--primary)]'
                            : 'bg-[var(--primary)] text-white'
                        }`}
                      >
                        {toPersianDigits(activeFilterCount)}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* OPTIONAL GLOBAL KNOWLEDGE GRAPH (Lazy-loaded Cytoscape chunk) */}
              <AnimatedPresence present={showGlobalGraph} variant="panel">
                <div className="pt-1">
                  <Suspense
                    fallback={
                      <div className="h-[460px] rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/60/60 flex items-center justify-center text-xs text-[var(--text-muted)]">
                        {t('common.loading')}
                      </div>
                    }
                  >
                    <LazyKnowledgeGraphView
                      posts={graphPosts || []}
                      onNavigatePost={onOpenPost}
                      onNavigateTag={onOpenTag}
                      visitorProfile={visitorProfile}
                      heightClass="h-[460px]"
                    />
                  </Suspense>
                  {graphLoading && (
                    <p className="py-2 text-center text-[11px] text-[var(--text-muted)]">
                      {t('common.loading')}
                    </p>
                  )}
                </div>
              </AnimatedPresence>

              {/* MONOGRAPH CARDS GRID */}
              {archiveLoading && archivePosts.length === 0 ? (
                <div className="py-16 text-center text-xs text-[var(--text-muted)] font-sans-ui">
                  {t('common.loading_archive')}
                </div>
              ) : archiveTotal === 0 ? (
                !archiveSearchQuery &&
                !heroSearchQuery &&
                selectedType === 'ALL' &&
                selectedTag === 'ALL' &&
                Object.keys(dynamicFilters).length === 0 ? (
                  <div className="py-16 px-6 text-center rounded-2xl border border-dashed border-[var(--outline-variant)] bg-[var(--surface-container-low)]/50/50 space-y-4 font-sans-ui max-w-2xl mx-auto my-4">
                    <div className="w-14 h-14 rounded-2xl bg-[var(--primary)]/10 dark:bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center mx-auto shadow-xs">
                      <BookOpen className="w-7 h-7" />
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-lg font-serif-display font-bold text-[var(--foreground)]">
                        {t('posts.empty_fresh.title')}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed max-w-lg mx-auto">
                        {t('posts.empty_fresh.desc')}
                      </p>
                    </div>
                    <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                      <a
                        href="/editor"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold hover:bg-[var(--primary-hover)] transition-colors shadow-xs"
                      >
                        <PenTool className="w-3.5 h-3.5" />
                        <span>{t('posts.empty_fresh.cta_editor')}</span>
                      </a>
                      <a
                        href="/auth"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] text-xs font-semibold text-[var(--foreground)] hover:border-[var(--primary)] transition-colors"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>{t('posts.empty_fresh.cta_login')}</span>
                      </a>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] pt-2" dir="ltr">
                      Tip: Run <code className="px-1.5 py-0.5 rounded bg-[var(--outline-variant)] dark:bg-[var(--outline-variant)] text-[var(--primary)] font-mono">pnpm run dev:mock</code> or <code className="px-1.5 py-0.5 rounded bg-[var(--outline-variant)] dark:bg-[var(--outline-variant)] text-[var(--primary)] font-mono">pnpm run seed</code> to populate test data.
                    </p>
                  </div>
                ) : (
                  <div className="py-16 text-center rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/40/40 space-y-3 font-sans-ui">
                    <BookOpen className="w-7 h-7 text-[var(--text-muted)] mx-auto opacity-60" />
                    <div className="text-base font-serif-display font-medium">
                      {t('posts.empty.title')}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                      {t('posts.empty.desc')}
                    </p>
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="px-4 py-2 rounded-md bg-[var(--primary)] text-white text-xs font-medium hover:bg-[var(--primary-hover)]"
                    >
                      {t('common.clear_all')}
                    </button>
                  </div>
                )
              ) : (
                <>
                  <div className="flex flex-col gap-6">
                    {archivePosts.map((post, idx) => {
                      const itemMotion = computeListItemMotionProps(idx, {
                        reducedMotion,
                      });
                      return (
                        <article
                          key={post.id}
                          onClick={() => onOpenPost(post.id)}
                          style={itemMotion.style}
                          className={`group cursor-pointer flex flex-col justify-between rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] p-5 hover:border-[var(--primary)] transition-colors ${itemMotion.className}`}
                        >
                        <div className="space-y-3 min-w-0">
                          <div className="aspect-[16/10] w-full overflow-hidden rounded-md border border-[var(--outline-variant)] bg-[var(--outline-variant)] dark:bg-[var(--outline-variant)]">
                            <ImageWithFallback
                              src={post.coverImage || ''}
                              alt={post.title}
                              className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                            />
                          </div>

                          <div className="flex flex-nowrap items-center gap-1.5 min-w-0 text-xs text-[var(--text-muted)] font-sans-ui">
                            <span className="shrink-0 text-[var(--primary)] font-semibold">
                              {String(
                                post.fields.type ||
                                  post.tags[0] ||
                                  t('post.default_type')
                              )}
                            </span>
                            {post.fields.subSubtitle && (
                              <span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
                                <span aria-hidden="true" className="shrink-0">•</span>
                                <span className="min-w-0 truncate font-serif-display font-semibold text-[var(--text-secondary)]">
                                  {String(post.fields.subSubtitle)}
                                </span>
                              </span>
                            )}
                          </div>

                          <h3 className="text-xl sm:text-2xl font-serif-display font-bold text-[var(--foreground)] group-hover:text-[var(--primary)] dark:group-hover:text-[var(--primary)] transition-colors leading-snug">
                            <bdi>{toPersianDigits(post.title)}</bdi>
                          </h3>

                          {post.fields.subtitle && (
                            <p className="font-serif-display font-medium text-sm text-[var(--on-surface-variant)] line-clamp-3 leading-relaxed">
                              <bdi>{toPersianDigits(String(post.fields.subtitle))}</bdi>
                            </p>
                          )}

                          <p className="font-serif-prose text-sm text-[var(--text-secondary)] line-clamp-3 leading-relaxed">
                            {String(post.fields.abstract || post.fields.description || '')}
                          </p>

                          {post.tags.length > 0 && (
                            <div className="truncate pt-0.5 text-[11px] text-[var(--text-muted)]">
                              {post.tags.slice(0, 4).map((tName) => (
                                <button
                                  key={tName}
                                  type="button"
                                  onClick={(e) => {
                                    if (onOpenTag) {
                                      e.stopPropagation();
                                      onOpenTag(tName);
                                    }
                                  }}
                                  className="inline whitespace-nowrap me-1.5 hover:text-[var(--primary)] hover:underline transition-colors"
                                >
                                  <bdi>#{tName}</bdi>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="@container pt-3 flex flex-col gap-2 min-w-0 text-xs text-[var(--text-muted)] font-sans-ui">
                          <div className="flex min-w-0 items-center gap-2 overflow-hidden">
                            <span className="truncate">{post.authorName}</span>
                            <span aria-hidden="true" className="shrink-0">•</span>
                            <span className="shrink-0 whitespace-nowrap">
                              {formatDateShort(
                                String(
                                  post.fields.issueDate || post.publishedAt || post.updatedAt
                                )
                              )}
                            </span>
                          </div>

                          <div className="flex flex-nowrap items-center gap-1.5 min-w-0 overflow-hidden">
                            {(() => {
                              const histEntry = visitorProfile?.readingHistory?.find(
                                (h) => h.postId === post.id
                              );
                              const resumePct = Math.round(
                                histEntry?.lastScrollPct || histEntry?.maxScrollPct || 0
                              );
                              if (resumePct > 0 && resumePct < 98) {
                                return (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenPost(post.id, true);
                                    }}
                                    title={t('posts.section.continue_reading')}
                                    aria-label={t('posts.section.continue_reading')}
                                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-2 py-1 rounded border border-[var(--primary)]/40 bg-[var(--primary)]/10 text-[var(--primary)] hover:bg-[var(--primary)] hover:text-white text-[11px]  font-semibold transition-colors"
                                  >
                                    <PlayCircle className="w-3 h-3 shrink-0" />
                                    <span className="hidden @min-[20rem]:inline">
                                      {t('posts.card.resume_short', { percent: resumePct })}
                                    </span>
                                  </button>
                                );
                              }
                              return null;
                            })()}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleReadLaterPost?.(post.id);
                              }}
                              title={
                                visitorProfile?.readLaterPostIds?.includes(post.id)
                                  ? t('post.action.saved_read_later')
                                  : t('post.action.read_later')
                              }
                              aria-label={
                                visitorProfile?.readLaterPostIds?.includes(post.id)
                                  ? t('post.action.saved_read_later')
                                  : t('post.action.read_later')
                              }
                              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-2 py-1 rounded border text-[11px] transition-colors ${
                                visitorProfile?.readLaterPostIds?.includes(post.id)
                                  ? 'border-[var(--tertiary)] bg-[var(--tertiary)]/12 text-[var(--on-tertiary-container)] dark:text-[var(--tertiary)] font-semibold'
                                  : 'border-[var(--outline-variant)] text-[var(--text-muted)] hover:border-[var(--tertiary)] hover:text-[var(--on-tertiary-container)]'
                              }`}
                            >
                              <Bookmark
                                className={`w-3 h-3 shrink-0 ${
                                  visitorProfile?.readLaterPostIds?.includes(post.id)
                                    ? 'fill-current'
                                    : ''
                                }`}
                              />
                              <span className="hidden @min-[20rem]:inline">
                                {visitorProfile?.readLaterPostIds?.includes(post.id)
                                  ? t('post.action.saved_short')
                                  : t('post.action.read_later')}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleLikePost?.(post.id);
                              }}
                              title={t('post.action.like')}
                              aria-label={t('post.action.like')}
                              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-2 py-1 rounded border text-[11px]  transition-colors ${
                                visitorProfile?.likedPostIds?.includes(post.id)
                                  ? 'border-[var(--primary)] bg-[var(--primary)]/12 text-[var(--primary)] font-semibold'
                                  : 'border-[var(--outline-variant)] text-[var(--text-muted)] hover:border-[var(--primary)] hover:text-[var(--primary)]'
                              }`}
                            >
                              <Heart
                                className={`w-3 h-3 shrink-0 ${
                                  visitorProfile?.likedPostIds?.includes(post.id)
                                    ? 'fill-current'
                                    : ''
                                }`}
                              />
                              <span
                                className={
                                  visitorProfile?.postLikeCounts?.[post.id] ||
                                  visitorProfile?.likedPostIds?.includes(post.id)
                                    ? 'whitespace-nowrap'
                                    : 'hidden @min-[20rem]:inline'
                                }
                              >
                                {visitorProfile?.postLikeCounts?.[post.id]
                                  ? toPersianDigits(visitorProfile.postLikeCounts[post.id])
                                  : visitorProfile?.likedPostIds?.includes(post.id)
                                  ? toPersianDigits(1)
                                  : t('post.action.like')}
                              </span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                  </div>
                  <LoadMoreButton
                    hasMore={archivePage < archiveTotalPages}
                    remaining={Math.max(0, archiveTotal - archivePosts.length)}
                    loading={archiveLoadingMore}
                    onClick={loadMoreArchive}
                  />
                </>
              )}
            </section>

              {/* SIDEBAR B (End / Right in LTR, Left in RTL): Knowledge Graph Preview, Reading List & Status */}
              <aside className="md:col-span-12 lg:col-span-3 lg:sticky lg:top-[84px] grid grid-cols-1 md:grid-cols-2 lg:flex lg:flex-col gap-5 font-sans-ui">
                {/* 1. Knowledge Graph Preview Card */}
                <article className="rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/85 p-4 flex flex-col gap-3">
                  <header className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <h2 className="text-sm font-serif-display font-bold text-[var(--foreground)]">
                        {t('posts.filter.show_graph')}
                      </h2>
                      <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {toPersianDigits(facets?.total ?? archiveTotal)} {t('posts.hero.stat_posts')} • {toPersianDigits(facetTags.length)} {t('posts.hero.stat_tags')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowGlobalGraph((prev) => {
                          const next = !prev;
                          if (next) {
                            setTimeout(() => {
                              archiveSectionRef.current?.scrollIntoView({
                                behavior: 'smooth',
                                block: 'start',
                              });
                            }, 60);
                          }
                          return next;
                        });
                      }}
                      className="text-xs font-semibold text-[var(--primary)] hover:underline whitespace-nowrap shrink-0"
                    >
                      {showGlobalGraph ? t('posts.filter.hide_graph') : t('posts.filter.show_graph')}
                    </button>
                  </header>

                  <div
                    onClick={() => {
                      setShowGlobalGraph(true);
                      setTimeout(() => {
                        archiveSectionRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        });
                      }, 60);
                    }}
                    className="cursor-pointer rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] p-2 hover:border-[var(--primary)] transition-colors"
                  >
                    <svg
                      viewBox="0 0 320 170"
                      className="w-full h-36"
                      role="img"
                      aria-label={t('posts.filter.show_graph')}
                    >
                      <g className="stroke-[var(--outline-variant)]" strokeWidth="1.25">
                        <line x1="160" y1="85" x2="72" y2="48" />
                        <line x1="160" y1="85" x2="248" y2="52" />
                        <line x1="160" y1="85" x2="92" y2="136" />
                        <line x1="160" y1="85" x2="236" y2="132" />
                        <line x1="72" y1="48" x2="152" y2="26" />
                        <line x1="248" y1="52" x2="152" y2="26" />
                        <line x1="92" y1="136" x2="236" y2="132" />
                      </g>
                      <line
                        x1="160"
                        y1="85"
                        x2="248"
                        y2="52"
                        className="stroke-[var(--primary)]"
                        strokeWidth="1.75"
                        strokeDasharray="4 3"
                      />
                      <circle cx="160" cy="85" r="16" className="fill-[var(--primary)]/15" />
                      <circle cx="160" cy="85" r="7" className="fill-[var(--primary)]" />
                      <circle cx="72" cy="48" r="5" className="fill-[var(--tertiary)]" />
                      <circle cx="248" cy="52" r="5" className="fill-[var(--primary-hover)]" />
                      <circle cx="92" cy="136" r="4.5" className="fill-[var(--text-secondary)]" />
                      <circle cx="236" cy="132" r="4.5" className="fill-[var(--text-secondary)]" />
                      <circle cx="152" cy="26" r="3.5" className="fill-[var(--outline)]" />
                    </svg>
                  </div>
                </article>

                {/* 2. Reading List & Continue Reading Card */}
                {(continueReadingItems.length > 0 || readLaterQueueItems.length > 0) && (
                  <section className="rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/85 p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--outline-variant)] pb-2.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <PlayCircle className="w-4 h-4 text-[var(--primary)] shrink-0" />
                        <h2 className="text-sm font-serif-display font-bold text-[var(--foreground)] truncate">
                          {t('posts.shelf.title')}
                        </h2>
                      </div>
                      {onOpenHistoryDrawer && (
                        <button
                          type="button"
                          onClick={onOpenHistoryDrawer}
                          className="text-[11px] font-medium text-[var(--primary)] hover:underline whitespace-nowrap shrink-0"
                        >
                          {t('posts.shelf.manage_library')}
                        </button>
                      )}
                    </div>

                    {continueReadingItems.length > 0 && (
                      <div className="space-y-2">
                        {continueReadingItems.slice(0, 2).map(({ entry, post }) => {
                          const resumePct = Math.min(
                            99,
                            Math.max(5, Math.round(entry.lastScrollPct || entry.maxScrollPct || 10))
                          );
                          return (
                            <div
                              key={`side-cont-${post.id}`}
                              onClick={() => onOpenPost(post.id, true)}
                              className="cursor-pointer p-2.5 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] hover:border-[var(--primary)] transition-colors space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-serif-display font-bold text-[var(--foreground)] line-clamp-1">
                                  {post.title}
                                </span>
                                <span className="text-[10px] font-semibold text-[var(--primary)] whitespace-nowrap shrink-0 tabular-nums">
                                  {toPersianDigits(resumePct)}٪
                                </span>
                              </div>
                              <div className="h-1 w-full rounded-full bg-[var(--outline-variant)] overflow-hidden">
                                <div
                                  style={{ width: `${resumePct}%` }}
                                  className="h-full rounded-full bg-[var(--primary)]"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {readLaterQueueItems.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1">
                          <Bookmark className="w-3 h-3 text-[var(--tertiary)] fill-current" />
                          <span>
                            {t('posts.shelf.read_later_count', {
                              count: readLaterQueueItems.length,
                            })}
                          </span>
                        </div>
                        {readLaterQueueItems.slice(0, 3).map((post) => {
                          const histEntry = visitorProfile?.readingHistory?.find(
                            (h) => h.postId === post.id
                          );
                          const progressPct = Math.round(
                            histEntry?.lastScrollPct || histEntry?.maxScrollPct || 0
                          );
                          return (
                            <div
                              key={`side-rl-${post.id}`}
                              onClick={() => onOpenPost(post.id, progressPct >= 5)}
                              className="cursor-pointer px-2.5 py-2 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] hover:border-[var(--primary)] transition-colors flex items-center justify-between gap-2"
                            >
                              <span className="text-xs font-serif-display font-semibold text-[var(--foreground)] truncate">
                                {post.title}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleReadLaterPost?.(post.id);
                                }}
                                title={t('post.action.saved_read_later')}
                                className="p-1 rounded text-[var(--tertiary)] hover:bg-[var(--tertiary)]/15 transition-colors shrink-0"
                              >
                                <Bookmark className="w-3 h-3 fill-current" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}

                {/* 3. Recommended Reading Card */}
                {recommendedItems.length > 0 && (
                  <section className="rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/85 p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--outline-variant)] pb-2.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Sparkles className="w-4 h-4 text-[var(--primary)] shrink-0" />
                        <h2 className="text-sm font-serif-display font-bold text-[var(--foreground)] truncate">
                          {hasPersonalHistory
                            ? t('posts.section.recommended')
                            : t('posts.section.recommended_starter')}
                        </h2>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      {recommendedItems.slice(0, 3).map(({ post, reasons, maxScrollPct }) => (
                        <article
                          key={`side-rec-${post.id}`}
                          onClick={() => {
                            trackVisitorEvent({
                              category: 'POST_ENGAGEMENT',
                              action: 'post_recommendation_click',
                              targetId: post.id,
                              metadata: { source: 'posts_index_rail' },
                            });
                            onOpenPost(post.id, maxScrollPct >= 5);
                          }}
                          className="group cursor-pointer p-2.5 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] hover:border-[var(--primary)] transition-colors space-y-1"
                        >
                          <div className="text-[10px] font-medium text-[var(--primary-hover)] truncate">
                            {reasons[0]}
                          </div>
                          <h3 className="text-xs font-serif-display font-bold text-[var(--foreground)] group-hover:text-[var(--primary)] transition-colors line-clamp-2">
                            {post.title}
                          </h3>
                        </article>
                      ))}
                    </div>
                  </section>
                )}

                {/* 4. Archive Status Card */}
                <div className="rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/85 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--foreground)] truncate">
                      {t('posts.hero.badge')}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      {toPersianDigits(facets?.total ?? archiveTotal)} {t('posts.hero.stat_posts')}
                    </div>
                  </div>
                  <span className="w-2.5 h-2.5 rounded-full bg-[var(--primary)] shrink-0" />
                </div>
              </aside>
            </div>
          )}

        {/* MOBILE FILTER SHEET (< md) */}
        <Sheet
          open={isFilterMenuOpen && !isHeroSearchActive && !isDesktopMd}
          onOpenChange={(open) => setIsFilterMenuOpen(open)}
        >
          <SheetContent
            side="left"
            hideCloseButton
            aria-label={t('posts.filter.drawer_title')}
            className="w-[min(88vw,340px)] p-0"
          >
            <SheetTitle className="sr-only">{t('posts.filter.drawer_title')}</SheetTitle>
            {renderCollapsibleFilterMenuContent(true)}
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
};

// ============================================================================
// GUEST DOCUMENT READER VIEW (/posts/[id])
// ============================================================================
interface GuestPostDetailProps {
  post: PostRecord;
  allPosts: PostRecord[];
  /** Server-selected related posts; falls back to the local corpus when absent. */
  relatedPosts?: PostRecord[];
  fieldDefinitions: FieldDefinition[];
  canEdit: boolean;
  visitorProfile?: VisitorProfile | null;
  autoResumeOnMount?: boolean;
  onToggleLikePost?: (postId: string) => void;
  onToggleReadLaterPost?: (postId: string) => void;
  onCreateReaderNote?: (postId: string, selectedText: string, noteText: string) => void;
  onUpdateReaderNote?: (noteId: string, noteText: string) => void;
  onDeleteReaderNote?: (noteId: string) => void;
  onOpenNotesDrawer?: () => void;
  onRecordReadingProgress?: (
    postId: string,
    dwellSecondsDelta: number,
    scrollPct: number,
    incrementView?: boolean
  ) => void;
  onUpdateVisitorPreferences?: (prefs: Partial<VisitorPreferences>) => void;
  onBack: () => void;
  onNavigatePost: (postId: string) => void;
  onEditPost: (postId: string) => void;
  onOpenTag?: (tagName: string) => void;
}

export const GuestPostDetailView: React.FC<GuestPostDetailProps> = ({
  post,
  allPosts,
  relatedPosts,
  fieldDefinitions,
  canEdit,
  visitorProfile,
  autoResumeOnMount = false,
  onToggleLikePost,
  onToggleReadLaterPost,
  onCreateReaderNote,
  onUpdateReaderNote,
  onDeleteReaderNote,
  onOpenNotesDrawer,
  onRecordReadingProgress,
  onUpdateVisitorPreferences,
  onBack,
  onNavigatePost,
  onEditPost,
  onOpenTag,
}) => {
  const [readerDirection, setReaderDirection] = useState<TextDirection>(
    visitorProfile?.preferences?.readerDirection || post.direction || 'RTL'
  );
  const [readerJustify, setReaderJustify] = useState<boolean>(
    visitorProfile?.preferences?.readerJustify !== undefined
      ? visitorProfile.preferences.readerJustify
      : post.justifyParagraphs
  );
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [vaultAssets, setVaultAssets] = useState<MediaAssetRecord[]>([]);
  const [resumeBannerDismissed, setResumeBannerDismissed] = useState<boolean>(false);

  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const [hoveredOutlineId, setHoveredOutlineId] = useState<string | null>(null);
  const [outlineSheetOpen, setOutlineSheetOpen] = useState<boolean>(false);
  const [highlightedBlockId, setHighlightedBlockId] = useState<string | null>(null);
  const highlightTimeoutRef = useRef<number | null>(null);

  const [selectionMenu, setSelectionMenu] = useState<{
    text: string;
    x: number;
    y: number;
    showNoteInput: boolean;
    noteDraft: string;
  } | null>(null);
  const articleProseRef = useRef<HTMLDivElement | null>(null);

  const currentScrollRef = useRef<number>(0);
  const hasUserScrolledRef = useRef<boolean>(false);
  const recordProgressRef = useRef(onRecordReadingProgress);
  recordProgressRef.current = onRecordReadingProgress;

  const outlineHeadings = useMemo(() => {
    return (post.contentBlocks || [])
      .filter((b) => b.type === 'h1' || b.type === 'h2' || b.type === 'h3')
      .map((b) => ({
        id: b.id,
        level: (b.type === 'h1' ? 1 : b.type === 'h2' ? 2 : 3) as 1 | 2 | 3,
        type: b.type as 'h1' | 'h2' | 'h3',
        text: stripOutlineMarkdown(b.content) || t('post.outline.untitled_section'),
      }));
  }, [post.contentBlocks]);

  const triggerBlockHighlight = (blockId: string) => {
    if (highlightTimeoutRef.current) {
      window.clearTimeout(highlightTimeoutRef.current);
    }
    setHighlightedBlockId(blockId);
    highlightTimeoutRef.current = window.setTimeout(() => {
      setHighlightedBlockId(null);
      highlightTimeoutRef.current = null;
    }, 2600);
  };

  useEffect(() => {
    return () => {
      if (highlightTimeoutRef.current) {
        window.clearTimeout(highlightTimeoutRef.current);
      }
    };
  }, []);

  const handleScrollToOutlineHeading = (blockId: string) => {
    const el = document.getElementById(`folio-block-${blockId}`);
    if (el) {
      const rect = el.getBoundingClientRect();
      const targetTop = Math.max(0, window.scrollY + rect.top - 108);
      window.scrollTo({ top: targetTop, behavior: 'smooth' });
      setActiveHeadingId(blockId);
      triggerBlockHighlight(blockId);
      setOutlineSheetOpen(false);
      trackVisitorEvent({
        category: 'FEATURE_USE',
        action: 'post_outline_navigate',
        targetId: blockId,
        metadata: { postId: post.id },
      });
    }
  };

  const existingHistoryEntry = useMemo(
    () => (visitorProfile?.readingHistory || []).find((h) => h.postId === post.id) || null,
    [visitorProfile?.readingHistory, post.id]
  );

  const savedScrollPct = useMemo(
    () =>
      Math.round(
        existingHistoryEntry?.lastScrollPct || existingHistoryEntry?.maxScrollPct || 0
      ),
    [existingHistoryEntry]
  );

  const handleResumeReadingScroll = (targetPct?: number) => {
    const pctToUse = targetPct ?? savedScrollPct;
    if (pctToUse <= 0) return;
    const docHeight =
      document.documentElement.scrollHeight - document.documentElement.clientHeight;
    if (docHeight <= 0) return;

    const targetY = (pctToUse / 100) * docHeight;
    const focalDocumentY = targetY + window.innerHeight * 0.28;

    let closestBlockId: string | null = null;
    let closestDistance = Number.POSITIVE_INFINITY;
    let closestBlockScrollTop: number | null = null;

    for (const blk of post.contentBlocks || []) {
      const el = document.getElementById(`folio-block-${blk.id}`);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const elDocTop = window.scrollY + rect.top;
      const elDocCenter = elDocTop + rect.height / 2;
      const dist = Math.abs(elDocCenter - focalDocumentY);
      if (dist < closestDistance) {
        closestDistance = dist;
        closestBlockId = blk.id;
        closestBlockScrollTop = Math.max(0, elDocTop - 120);
      }
    }

    window.scrollTo({
      top: closestBlockScrollTop !== null ? closestBlockScrollTop : targetY,
      behavior: 'smooth',
    });

    if (closestBlockId) {
      triggerBlockHighlight(closestBlockId);
    }

    currentScrollRef.current = pctToUse;
    hasUserScrolledRef.current = true;
    setResumeBannerDismissed(true);
  };

  const postReaderNotes = useMemo(
    () => (visitorProfile?.notes || []).filter((n) => n.postId === post.id),
    [visitorProfile?.notes, post.id]
  );

  const handleExportNotesPdf = useCallback(() => {
    exportNotesToPdf({
      postTitle: post.title,
      notes: postReaderNotes,
      postSubtitle: typeof post.fields?.subtitle === 'string' ? post.fields.subtitle : undefined,
      authorName: post.authorName,
      issueDate:
        typeof post.fields?.issueDate === 'string'
          ? post.fields.issueDate
          : formatDateShort(post.publishedAt || post.updatedAt),
    });
  }, [post, postReaderNotes]);

  const handleExportNotesMarkdown = useCallback(() => {
    exportNotesToMarkdown({
      postTitle: post.title,
      notes: postReaderNotes,
      postSubtitle: typeof post.fields?.subtitle === 'string' ? post.fields.subtitle : undefined,
      authorName: post.authorName,
      issueDate:
        typeof post.fields?.issueDate === 'string'
          ? post.fields.issueDate
          : formatDateShort(post.publishedAt || post.updatedAt),
    });
  }, [post, postReaderNotes]);

  const handleProseTextSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      return;
    }
    const rawText = sel.toString().trim();
    if (rawText.length < 2 || rawText.length > 1000) {
      return;
    }
    if (
      articleProseRef.current &&
      sel.anchorNode &&
      !articleProseRef.current.contains(sel.anchorNode)
    ) {
      return;
    }
    try {
      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const clampedX = Math.min(
        window.innerWidth - 180,
        Math.max(180, rect.left + rect.width / 2)
      );
      const clampedY = Math.max(70, rect.top);

      setSelectionMenu((prev) => ({
        text: rawText,
        x: clampedX,
        y: clampedY,
        showNoteInput: prev?.text === rawText ? prev.showNoteInput : false,
        noteDraft: prev?.text === rawText ? prev.noteDraft : '',
      }));
    } catch {
      // ignore selection range errors
    }
  };

  useEffect(() => {
    setReaderDirection(
      visitorProfile?.preferences?.readerDirection || post.direction || 'RTL'
    );
    setReaderJustify(
      visitorProfile?.preferences?.readerJustify !== undefined
        ? visitorProfile.preferences.readerJustify
        : post.justifyParagraphs
    );
    setResumeBannerDismissed(false);
    setOutlineSheetOpen(false);
    setHighlightedBlockId(null);
    hasUserScrolledRef.current = false;
    currentScrollRef.current = 0;

    if (outlineHeadings.length > 0) {
      setActiveHeadingId(outlineHeadings[0].id);
    } else {
      setActiveHeadingId(null);
    }

    if (autoResumeOnMount && savedScrollPct >= 5) {
      const timer = window.setTimeout(() => {
        handleResumeReadingScroll(savedScrollPct);
      }, 180);
      return () => window.clearTimeout(timer);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [
    post.id,
    post.direction,
    post.justifyParagraphs,
    visitorProfile?.preferences?.readerDirection,
    visitorProfile?.preferences?.readerJustify,
    autoResumeOnMount,
  ]);

  useEffect(() => {
    recordProgressRef.current?.(post.id, 0, 0, true);

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        const scrollToReport = hasUserScrolledRef.current
          ? Math.round(currentScrollRef.current)
          : 0;
        recordProgressRef.current?.(post.id, 6, scrollToReport, false);
      }
    }, 6000);

    return () => {
      window.clearInterval(interval);
      const scrollToReport = hasUserScrolledRef.current
        ? Math.round(currentScrollRef.current)
        : 0;
      recordProgressRef.current?.(post.id, 2, scrollToReport, false);
    };
  }, [post.id]);

  useEffect(() => {
    apiFetch('/api/files')
      .then((r) => (r.ok ? r.json() : { files: [] }))
      .then((d) => setVaultAssets(d.files || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onScroll = () => {
      const docHeight =
        document.documentElement.scrollHeight - document.documentElement.clientHeight;
      if (docHeight <= 0) {
        setScrollProgress(0);
      } else {
        const pct = Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100));
        setScrollProgress(pct);
        if (window.scrollY > 40) {
          currentScrollRef.current = pct;
          hasUserScrolledRef.current = true;
        }
      }

      if (outlineHeadings.length > 0) {
        let currentActive = outlineHeadings[0].id;
        for (const h of outlineHeadings) {
          const el = document.getElementById(`folio-block-${h.id}`);
          if (el) {
            const rect = el.getBoundingClientRect();
            if (rect.top <= 170) {
              currentActive = h.id;
            }
          }
        }
        setActiveHeadingId(currentActive);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [outlineHeadings]);

  const recommendedFooterItems = useMemo(() => {
    const source =
      relatedPosts && relatedPosts.length > 0
        ? relatedPosts
        : allPosts
            .filter((candidate) => candidate.status === 'RELEASED' && candidate.id !== post.id)
            .slice(0, 3);
    return source.map((candidate) => buildRecommendedItem(candidate, visitorProfile || null));
  }, [allPosts, relatedPosts, visitorProfile, post.id]);

  const isPostLiked = Boolean(visitorProfile?.likedPostIds?.includes(post.id));
  const isPostReadLater = Boolean(
    visitorProfile?.readLaterPostIds?.includes(post.id) || existingHistoryEntry?.isReadLater
  );
  const postLikesCount =
    (visitorProfile?.postLikeCounts?.[post.id] || 0) +
    (isPostLiked && !visitorProfile?.postLikeCounts?.[post.id] ? 1 : 0);

  return (
    <div className="relative pb-24">
      {/* Thin Reading Progress Bar */}
      <div className="fixed top-0 left-0 right-0 z-40 h-0.5 bg-transparent pointer-events-none">
        <div
          style={{ width: `${scrollProgress}%` }}
          className="h-full bg-[var(--primary)] dark:bg-[var(--primary)] transition-all duration-75"
        />
      </div>

      {/* Reader Utility Ribbon */}
      <div className="border-b border-border bg-surface/75 px-6 py-2.5">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-4 font-sans-ui">
          <Button type="button" variant="ghost" size="sm" onClick={onBack} className="px-2">
            <ArrowRight className="w-3.5 h-3.5" />
            <span>{t('post.back_to_posts')}</span>
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {savedScrollPct >= 5 && savedScrollPct < 98 && (
              <Button
                type="button"
                variant="subtlePrimary"
                size="xs"
                onClick={() => handleResumeReadingScroll(savedScrollPct)}
                title={t('post.continue_reading.floating', { percent: savedScrollPct })}
              >
                <PlayCircle className="w-3.5 h-3.5" />
                <span>
                  {t('posts.section.resume_from', { percent: savedScrollPct })}
                </span>
              </Button>
            )}

            {onOpenNotesDrawer && (
              <div className="inline-flex items-center rounded-lg border border-border bg-card shadow-2xs overflow-hidden">
                <button
                  type="button"
                  onClick={onOpenNotesDrawer}
                  className="inline-flex items-center gap-1.5 px-2.5 h-8 text-xs font-medium text-text-secondary hover:text-foreground hover:bg-surface/60 transition-colors cursor-pointer"
                  title={t('post.action.notes')}
                >
                  <Highlighter className="w-3.5 h-3.5 text-[var(--tertiary)] dark:text-[var(--tertiary)]" />
                  <span>{t('post.action.notes')}</span>
                  <span className="text-[11px] font-bold text-[var(--primary)]">
                    ({toPersianDigits(postReaderNotes.length)})
                  </span>
                </button>

                <div className="h-4 w-px bg-border" />

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="px-2 h-8 text-muted-foreground hover:text-[var(--primary)] hover:bg-surface/60 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      title={t('reader.notes.more_options')}
                      aria-label={t('reader.notes.more_options')}
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel>
                      {t('reader.notes.export_dropdown')} ({toPersianDigits(postReaderNotes.length)})
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={postReaderNotes.length === 0}
                      onSelect={handleExportNotesPdf}
                    >
                      <Printer className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
                      <span>{t('reader.notes.export_pdf')}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={postReaderNotes.length === 0}
                      onSelect={handleExportNotesMarkdown}
                    >
                      <FileText className="w-3.5 h-3.5 text-[var(--tertiary)] dark:text-[var(--tertiary)] shrink-0" />
                      <span>{t('reader.notes.export_markdown')}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}

            <Button
              type="button"
              size="sm"
              variant={isPostReadLater ? 'amber' : 'outline'}
              onClick={() => onToggleReadLaterPost?.(post.id)}
            >
              <Bookmark
                className={`w-3.5 h-3.5 ${
                  isPostReadLater ? 'fill-current' : 'text-[var(--tertiary)] dark:text-[var(--tertiary)]'
                }`}
              />
              <span>
                {isPostReadLater
                  ? t('post.action.saved_read_later')
                  : t('post.action.read_later')}
              </span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant={isPostLiked ? 'default' : 'outline'}
              onClick={() => onToggleLikePost?.(post.id)}
            >
              <Heart
                className={`w-3.5 h-3.5 ${
                  isPostLiked ? 'fill-current' : 'text-[var(--primary)]'
                }`}
              />
              <span>
                {isPostLiked ? t('post.action.liked') : t('post.action.like')}
              </span>
              {postLikesCount > 0 && (
                <span className="text-[11px] opacity-90">
                  ({toPersianDigits(postLikesCount)})
                </span>
              )}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm">
                  <MoreHorizontal className="w-3.5 h-3.5 text-[var(--primary)]" />
                  <span>{t('post.reading_options.title')}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault();
                    const nextDir: TextDirection =
                      readerDirection === 'RTL' ? 'LTR' : 'RTL';
                    setReaderDirection(nextDir);
                    onUpdateVisitorPreferences?.({ readerDirection: nextDir });
                  }}
                  className="justify-between"
                >
                  <span className="flex items-center gap-2">
                    <Languages className="w-3.5 h-3.5 text-[var(--primary)]" />
                    <span>{t('tags.detail.text_direction')}</span>
                  </span>
                  <span className="font-semibold text-[var(--primary)]">
                    {readerDirection === 'RTL'
                      ? t('post.reading_options.rtl')
                      : t('post.reading_options.ltr')}
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault();
                    const nextJustify = !readerJustify;
                    setReaderJustify(nextJustify);
                    onUpdateVisitorPreferences?.({ readerJustify: nextJustify });
                  }}
                  className="justify-between"
                >
                  <span className="flex items-center gap-2">
                    {readerJustify ? (
                      <AlignJustify className="w-3.5 h-3.5 text-[var(--primary)]" />
                    ) : (
                      <AlignLeft className="w-3.5 h-3.5 text-muted-foreground" />
                    )}
                    <span>{t('post.reading_options.justify')}</span>
                  </span>
                  <span className="font-semibold">
                    {readerJustify ? t('common.active') : t('common.inactive')}
                  </span>
                </DropdownMenuItem>

                <DropdownMenuSeparator />
                <DropdownMenuLabel>
                  {t('reader.notes.export_dropdown')} ({toPersianDigits(postReaderNotes.length)})
                </DropdownMenuLabel>
                <DropdownMenuItem
                  disabled={postReaderNotes.length === 0}
                  onSelect={handleExportNotesPdf}
                >
                  <Printer className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
                  <span>{t('reader.notes.export_pdf')}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={postReaderNotes.length === 0}
                  onSelect={handleExportNotesMarkdown}
                >
                  <FileText className="w-3.5 h-3.5 text-[var(--tertiary)] dark:text-[var(--tertiary)] shrink-0" />
                  <span>{t('reader.notes.export_markdown')}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {canEdit && (
              <Button
                type="button"
                size="sm"
                onClick={() => onEditPost(post.id)}
              >
                {t('post.action.edit_in_studio')}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* EDITORIAL ARTICLE HEADER & ACCESSION METADATA */}
      <article className="max-w-3xl mx-auto px-6 pt-10 sm:pt-14">
        <header
          dir={readerDirection === 'RTL' ? 'rtl' : 'ltr'}
          className="space-y-5 pb-8 border-b border-[var(--outline-variant)]"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)] font-sans-ui">
            <span className="px-2.5 py-0.5 rounded bg-[var(--primary)]/12 text-[var(--primary)] font-semibold">
              {String(post.fields.type || post.tags[0] || t('post.default_type'))}
            </span>
            {post.fields.subSubtitle && (
              <>
                <span aria-hidden="true">•</span>
                <span className="font-serif-display font-semibold text-[var(--text-secondary)]">
                  {String(post.fields.subSubtitle)}
                </span>
              </>
            )}
            <span aria-hidden="true">•</span>
            <span>
              {t('post.published_on', {
                date: formatDateShort(
                  String(post.fields.issueDate || post.publishedAt || post.updatedAt)
                ),
              })}
            </span>
            {post.fields.readingTime && (
              <>
                <span aria-hidden="true">•</span>
                <span className="">
                  {t('post.reading_time', { minutes: post.fields.readingTime })}
                </span>
              </>
            )}
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-[52px] font-serif-display font-black text-[var(--foreground)] leading-[1.18] tracking-tight">
            <bdi>{toPersianDigits(post.title)}</bdi>
          </h1>

          {post.fields.subtitle && (
            <p className="text-xl sm:text-2xl font-serif-display font-bold text-[var(--outline-variant)] leading-relaxed">
              <bdi>{toPersianDigits(String(post.fields.subtitle))}</bdi>
            </p>
          )}

          {post.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 font-sans-ui">
              {post.tags.map((tName) => (
                <button
                  key={tName}
                  type="button"
                  onClick={() => onOpenTag?.(tName)}
                  title={`#${tName}`}
                  className="px-2.5 py-0.5 rounded bg-[var(--outline-variant)] dark:bg-[var(--outline-variant)] hover:bg-[var(--primary)] hover:text-white text-[11px]  text-[var(--text-secondary)] transition-colors"
                >
                  <bdi>#{tName}</bdi>
                </button>
              ))}
            </div>
          )}

          {(post.fields.abstract || post.fields.description) && (
            <div className="p-4 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/75 space-y-1">
              <div className="text-[10px]  uppercase tracking-wider text-[var(--primary)] font-sans-ui">
                {t('post.abstract_label')}
              </div>
              <p className="text-base sm:text-lg font-serif-prose text-[var(--outline-variant)] leading-relaxed">
                {String(post.fields.abstract || post.fields.description)}
              </p>
            </div>
          )}

          <dl className="pt-4 grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-[var(--outline-variant)] font-sans-ui text-xs">
            <div>
              <dt className="text-[var(--text-muted)]">{t('post.author')}</dt>
              <dd className="font-medium text-[var(--foreground)] mt-0.5">
                {post.authorName}
              </dd>
            </div>
            {fieldDefinitions
              .filter(
                (f) =>
                  ![
                    'description',
                    'abstract',
                    'subtitle',
                    'subSubtitle',
                    'resources',
                  ].includes(f.name) &&
                  post.fields[f.name] !== undefined &&
                  post.fields[f.name] !== null &&
                  post.fields[f.name] !== ''
              )
              .map((fieldDef) => (
                <div key={fieldDef.id}>
                  <dt className="text-[var(--text-muted)]">{fieldDef.label}</dt>
                  <dd className="font-medium  text-[var(--foreground)] mt-0.5">
                    {fieldDef.type === 'DATE'
                      ? formatDateShort(String(post.fields[fieldDef.name]))
                      : toPersianDigits(String(post.fields[fieldDef.name]))}
                  </dd>
                </div>
              ))}
          </dl>
        </header>

        {post.coverImage && (
          <figure className="my-10">
            <div className="overflow-hidden rounded-lg border border-[var(--outline-variant)] bg-[var(--outline-variant)] dark:bg-[var(--outline-variant)]">
              <ImageWithFallback
                src={post.coverImage}
                alt={post.title}
                controls={true}
                className="w-full max-h-[480px] object-cover"
              />
            </div>
          </figure>
        )}

        {/* Subtle Reader Annotation Tip Banner */}
        <div
          dir="rtl"
          className="mt-4 px-3.5 py-2 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/60/60 flex flex-wrap items-center justify-between gap-2 font-sans-ui text-[11px] text-[var(--text-secondary)]"
        >
          <span className="inline-flex items-center gap-1.5">
            <Highlighter className="w-3.5 h-3.5 text-[var(--tertiary)] dark:text-[var(--tertiary)] shrink-0" />
            <span>{t('post.annotation_tip')}</span>
          </span>
          {postReaderNotes.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[var(--on-tertiary-container)] dark:text-[var(--on-tertiary-container)] font-semibold">
                {t('post.annotation_active_count', { count: postReaderNotes.length })}
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    className="h-6 px-2 border-[var(--tertiary)]/40 bg-[var(--tertiary)]/10 hover:bg-[var(--tertiary)]/20 text-[var(--on-tertiary-container)] dark:text-[var(--on-tertiary-container)]"
                    title={t('reader.notes.more_options')}
                  >
                    <MoreHorizontal className="w-3 h-3" />
                    <span>{t('reader.notes.export_dropdown')}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onSelect={handleExportNotesPdf}>
                    <Printer className="w-3.5 h-3.5 text-[var(--primary)]" />
                    <span>{t('reader.notes.export_pdf')}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={handleExportNotesMarkdown}>
                    <FileText className="w-3.5 h-3.5 text-[var(--tertiary)] dark:text-[var(--tertiary)]" />
                    <span>{t('reader.notes.export_markdown')}</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>

        {/* FLOATING TEXT SELECTION MENU */}
        {selectionMenu && (
          <div
            dir="rtl"
            style={{
              left: `${selectionMenu.x}px`,
              top: `${selectionMenu.y}px`,
              transform: 'translate(-50%, calc(-100% - 10px))',
            }}
            onClick={(e) => e.stopPropagation()}
            onMouseUp={(e) => e.stopPropagation()}
            className="fixed z-50 font-sans-ui"
          >
            {!selectionMenu.showNoteInput ? (
              <div className="flex items-center gap-1 p-1.5 rounded-xl border border-[var(--outline-variant)] bg-[var(--foreground)] text-[var(--surface-container-lowest)] shadow-2xl">
                <button
                  type="button"
                  onClick={() => {
                    onCreateReaderNote?.(post.id, selectionMenu.text, '');
                    window.getSelection()?.removeAllRanges();
                    setSelectionMenu(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-white/15 dark:hover:bg-black/10 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <Highlighter className="w-3.5 h-3.5 text-[var(--tertiary)]" />
                  <span>{t('post.selection.highlight')}</span>
                </button>

                <span className="w-px h-4 bg-white/20 dark:bg-black/15" />

                <button
                  type="button"
                  onClick={() =>
                    setSelectionMenu((prev) =>
                      prev ? { ...prev, showNoteInput: true } : null
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <MessageSquareText className="w-3.5 h-3.5" />
                  <span>{t('post.selection.add_note')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    window.getSelection()?.removeAllRanges();
                    setSelectionMenu(null);
                  }}
                  className="p-1 rounded-md opacity-70 hover:opacity-100"
                  title={t('common.close')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="w-80 sm:w-96 p-3.5 rounded-xl border border-border bg-card text-foreground shadow-2xl space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[var(--primary)] inline-flex items-center gap-1.5">
                    <MessageSquareText className="w-3.5 h-3.5" />
                    <span>{t('post.selection.add_note')}</span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    onClick={() => setSelectionMenu(null)}
                    aria-label={t('common.close')}
                    className="h-6 w-6 rounded text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>

                <div className="p-2 rounded border-r-2 border-[var(--tertiary)] bg-[var(--tertiary)]/12 text-[11px] font-serif-prose text-text-secondary line-clamp-2">
                  «{selectionMenu.text}»
                </div>

                <Textarea
                  autoFocus
                  rows={3}
                  value={selectionMenu.noteDraft}
                  onChange={(e) =>
                    setSelectionMenu((prev) =>
                      prev ? { ...prev, noteDraft: e.target.value } : null
                    )
                  }
                  placeholder={t('post.selection.note_placeholder')}
                  className="min-h-[76px] p-2.5 bg-surface text-xs leading-relaxed"
                />

                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectionMenu(null)}
                  >
                    {t('common.cancel')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      onCreateReaderNote?.(
                        post.id,
                        selectionMenu.text,
                        selectionMenu.noteDraft
                      );
                      window.getSelection()?.removeAllRanges();
                      setSelectionMenu(null);
                    }}
                    className="font-semibold"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{t('post.selection.save_note')}</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        <div
          ref={articleProseRef}
          onMouseUp={handleProseTextSelection}
          onKeyUp={handleProseTextSelection}
          className="mt-6"
        >
          <BlockRenderer
            blocks={post.contentBlocks}
            allPosts={allPosts}
            onNavigatePost={onNavigatePost}
            documentDirection={readerDirection}
            justifyParagraphs={readerJustify}
            vaultAssets={vaultAssets}
            readerNotes={postReaderNotes}
            highlightedBlockId={highlightedBlockId}
            onUpdateReaderNote={onUpdateReaderNote}
            onDeleteReaderNote={onDeleteReaderNote}
          />
        </div>

        {/* OPTIONAL RESOURCES & ARCHIVAL REFERENCES SECTION */}
        {post.fields.resources && (
          <section
            dir={readerDirection === 'RTL' ? 'rtl' : 'ltr'}
            className="mt-14 pt-8 border-t border-[var(--outline-variant)] font-sans-ui"
          >
            <h2 className="text-xs  uppercase tracking-wider text-[var(--primary)] mb-3">
              {t('post.references_title')}
            </h2>
            <ul className="space-y-2 text-xs text-[var(--text-secondary)] bg-[var(--surface-container-low)]/60 p-4 rounded-lg border border-[var(--outline-variant)]">
              {String(post.fields.resources)
                .split(/\n|[·•]/)
                .map((r) => r.trim())
                .filter(Boolean)
                .map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className=" text-[var(--primary)] shrink-0">
                      [{toPersianDigits(idx + 1)}]
                    </span>
                    <span className="leading-relaxed">
                      {renderInlineObsidianContent(
                        item,
                        allPosts,
                        onNavigatePost,
                        vaultAssets
                      )}
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        )}

        {/* BACKLINKS & OUTGOING WIKILINKS PANEL */}
        <BacklinksPanel
          currentPost={post}
          allPosts={allPosts.filter((p) => p.status === 'RELEASED' || p.id === post.id || canEdit)}
          onNavigatePost={onNavigatePost}
          showEmptyState={false}
        />

        {/* INTERACTIVE LOCAL KNOWLEDGE GRAPH VIEW (Lazy-loaded Cytoscape chunk) */}
        <section className="mt-14 pt-10 border-t border-[var(--outline-variant)]">
          <Suspense
            fallback={
              <div className="h-[420px] rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/60/60 flex items-center justify-center text-xs text-[var(--text-muted)]">
                {t('common.loading')}
              </div>
            }
          >
            <LazyKnowledgeGraphView
              posts={allPosts.filter((p) => p.status === 'RELEASED' || p.id === post.id || canEdit)}
              centerPostId={post.id}
              onNavigatePost={onNavigatePost}
              onNavigateTag={onOpenTag}
              visitorProfile={visitorProfile}
              heightClass="h-[420px]"
            />
          </Suspense>
        </section>

        {/* PERSONALIZED ARTICLE FOOTER RECOMMENDATIONS */}
        {recommendedFooterItems.length > 0 && (
          <section className="mt-14 pt-10 border-t border-[var(--outline-variant)] font-sans-ui space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--primary)]" />
                <h2 className="text-lg font-serif-display font-semibold text-[var(--foreground)]">
                  {t('post.related_posts')}
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              {recommendedFooterItems.map(({ post: rel, reasons, isLiked }) => (
                <div
                  key={rel.id}
                  onClick={() => {
                    trackVisitorEvent({
                      category: 'POST_ENGAGEMENT',
                      action: 'post_recommendation_click',
                      targetId: rel.id,
                      metadata: { source: 'article_footer', fromPostId: post.id },
                    });
                    onNavigatePost(rel.id);
                  }}
                  className="group cursor-pointer p-4 rounded-lg border border-[var(--outline-variant)] bg-[var(--surface-container-low)]/55 hover:border-[var(--primary)] transition-colors flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="text-[var(--primary-hover)] font-medium truncate">
                        {reasons[0]}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleReadLaterPost?.(rel.id);
                          }}
                          className={`p-1 rounded border transition-colors shrink-0 ${
                            visitorProfile?.readLaterPostIds?.includes(rel.id)
                              ? 'border-[var(--tertiary)] bg-[var(--tertiary)]/12 text-[var(--on-tertiary-container)] dark:text-[var(--tertiary)]'
                              : 'border-[var(--outline-variant)] text-[var(--text-muted)] hover:text-[var(--tertiary)]'
                          }`}
                          title={t('post.action.read_later')}
                        >
                          <Bookmark
                            className={`w-3 h-3 ${
                              visitorProfile?.readLaterPostIds?.includes(rel.id)
                                ? 'fill-current'
                                : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleLikePost?.(rel.id);
                          }}
                          className={`p-1 rounded border transition-colors shrink-0 ${
                            isLiked
                              ? 'border-[var(--primary)] bg-[var(--primary)]/12 text-[var(--primary)]'
                              : 'border-[var(--outline-variant)] text-[var(--text-muted)] hover:text-[var(--primary)]'
                          }`}
                          title={t('post.action.like')}
                        >
                          <Heart className={`w-3 h-3 ${isLiked ? 'fill-current' : ''}`} />
                        </button>
                      </div>
                    </div>

                    <div className="text-xs text-[var(--text-muted)]">
                      <span className="text-[var(--primary)] font-medium">
                        {String(rel.fields.type || rel.tags[0] || t('post.default_type'))}
                      </span>
                      <span aria-hidden="true"> • </span>
                      <span>{formatDateShort(rel.publishedAt || rel.updatedAt)}</span>
                    </div>

                    <h3 className="text-base font-serif-display font-bold group-hover:text-[var(--primary)] dark:group-hover:text-[var(--primary)] transition-colors leading-snug">
                      {rel.title}
                    </h3>

                    <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                      {String(rel.fields.abstract || rel.fields.description || '')}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-[var(--outline-variant)]/70 text-xs font-medium text-[var(--primary)] inline-flex items-center gap-1">
                    <span>{t('posts.card.read')}</span>
                    <ArrowLeft className="w-3 h-3" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </article>

      {/* ==========================================================================
          1. DESKTOP VERTICAL MINIMAP OF OUTLINE (H1-H3 Hierarchical Lines)
         ========================================================================== */}
      {outlineHeadings.length > 0 && (
        <aside
          dir="rtl"
          aria-label={t('post.outline.title')}
          className="hidden lg:flex fixed right-5 xl:right-8 top-1/2 -translate-y-1/2 z-30 flex-col items-start gap-1 py-3 px-2.5 rounded-2xl border border-[var(--outline-variant)]/80/80 bg-[var(--surface-container-lowest)]/85/85 backdrop-blur-md shadow-sm font-sans-ui"
        >
          <div className="text-[9px]  text-[var(--text-muted)] pb-1 mb-0.5 border-b border-[var(--outline-variant)] w-full text-center select-none">
            {t('post.outline.title')}
          </div>

          {outlineHeadings.map((item) => {
            const isActive = activeHeadingId === item.id;
            const isHovered = hoveredOutlineId === item.id;

            const lineWidthClass =
              item.level === 1
                ? isActive
                  ? 'w-8 h-[3px]'
                  : 'w-6 h-[2.5px]'
                : item.level === 2
                ? isActive
                  ? 'w-6 h-[2.5px] mr-2'
                  : 'w-4 h-[2px] mr-2'
                : isActive
                ? 'w-4 h-[2px] mr-4'
                : 'w-3 h-[2px] mr-4';

            const lineColorClass = isActive
              ? 'bg-[var(--primary)] dark:bg-[var(--primary)]'
              : isHovered
              ? 'bg-[var(--foreground)]'
              : 'bg-[var(--text-secondary)]/75 dark:bg-[var(--text-secondary)]';

            return (
              <div
                key={item.id}
                className="relative flex items-center w-full"
                onMouseEnter={() => setHoveredOutlineId(item.id)}
                onMouseLeave={() =>
                  setHoveredOutlineId((prev) => (prev === item.id ? null : prev))
                }
              >
                <button
                  type="button"
                  onClick={() => handleScrollToOutlineHeading(item.id)}
                  aria-label={item.text}
                  className="py-1.5 px-1 flex items-center justify-start w-full group focus:outline-none"
                >
                  <span
                    className={`block rounded-full transition-all duration-200 ${lineWidthClass} ${lineColorClass}`}
                  />
                </button>

                {isHovered && (
                  <div
                    role="tooltip"
                    onClick={() => handleScrollToOutlineHeading(item.id)}
                    className="cursor-pointer absolute right-full mr-3 top-1/2 -translate-y-1/2 z-50 w-max max-w-[260px] sm:max-w-[300px] px-3 py-2 rounded-xl border border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] shadow-xl flex items-center gap-2 text-right"
                  >
                    <span className="px-1.5 py-0.5 rounded bg-[var(--primary)]/12 text-[var(--primary)] text-[10px]  font-bold shrink-0">
                      {toPersianDigits(item.type.toUpperCase())}
                    </span>
                    <span
                      className={`text-xs leading-snug truncate ${
                        item.level === 1
                          ? 'font-serif-display font-bold text-[var(--foreground)]'
                          : item.level === 2
                          ? 'font-semibold text-[var(--outline-variant)]'
                          : 'font-normal text-[var(--text-secondary)]'
                      }`}
                    >
                      {item.text}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </aside>
      )}

      {/* ==========================================================================
          2. TABLET & MOBILE FLOATING OUTLINE BUTTON + HIERARCHICAL TEXT SHEET
         ========================================================================== */}
      {outlineHeadings.length > 0 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOutlineSheetOpen(true);
            }}
            className="lg:hidden fixed bottom-6 right-5 z-40 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full border border-[var(--outline-variant)] bg-[var(--foreground)] text-[var(--surface-container-lowest)] text-xs font-sans-ui font-semibold shadow-xl hover:bg-[var(--primary)] dark:hover:bg-[var(--primary)] dark:hover:text-[var(--surface-container-lowest)] transition-colors"
            title={t('post.outline.mobile_button')}
          >
            <List className="w-4 h-4 text-[var(--primary)]" />
            <span>{t('post.outline.title')}</span>
            <span className="px-1.5 py-0.5 rounded-full bg-white/15 dark:bg-black/10 text-[10px] ">
              {toPersianDigits(outlineHeadings.length)}
            </span>
          </button>

          <Sheet open={outlineSheetOpen} onOpenChange={setOutlineSheetOpen}>
            <SheetContent side="bottom" className="max-h-[75vh] p-0">
              <SheetHeader className="px-5 py-3.5">
                <SheetTitle className="flex items-center gap-2 text-sm">
                  <List className="w-4 h-4 text-[var(--primary)]" />
                  <span>{t('post.outline.mobile_button')}</span>
                </SheetTitle>
              </SheetHeader>

              <div className="p-4 overflow-y-auto divide-y divide-border/60">
                {outlineHeadings.map((item) => {
                  const isActive = activeHeadingId === item.id;
                  const indentClass =
                    item.level === 1
                      ? 'pr-1 font-serif-display font-bold text-sm'
                      : item.level === 2
                      ? 'pr-5 font-semibold text-xs'
                      : 'pr-9 font-normal text-xs text-text-secondary';

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleScrollToOutlineHeading(item.id)}
                      className={`w-full py-2.5 px-2 text-right flex items-center justify-between gap-3 rounded-lg transition-colors cursor-pointer ${indentClass} ${
                        isActive
                          ? 'bg-[var(--primary)]/10 text-[var(--primary)]'
                          : 'text-foreground hover:bg-surface'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            isActive
                              ? 'bg-[var(--primary)] dark:bg-[var(--primary)]'
                              : 'bg-border'
                          }`}
                        />
                        <span className="truncate">{item.text}</span>
                      </div>
                      <span className="text-[10px] text-muted-foreground shrink-0">
                        {toPersianDigits(item.type.toUpperCase())}
                      </span>
                    </button>
                  );
                })}
              </div>
            </SheetContent>
          </Sheet>
        </>
      )}

      {/* ==========================================================================
          3. FLOATING BOTTOM CONTINUE READING BUTTON
         ========================================================================== */}
      {savedScrollPct >= 5 && savedScrollPct < 95 && !resumeBannerDismissed && (
        <div
          dir="rtl"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 p-1.5 pl-2.5 rounded-full border border-[var(--primary)]/45 bg-[var(--foreground)]/95/95 text-[var(--surface-container-lowest)] shadow-[0_12px_32px_rgba(15,23,42,0.28)] backdrop-blur-md font-sans-ui"
        >
          <button
            type="button"
            onClick={() => handleResumeReadingScroll(savedScrollPct)}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <PlayCircle className="w-4 h-4 shrink-0" />
            <span>
              {t('post.continue_reading.floating', { percent: savedScrollPct })}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setResumeBannerDismissed(true)}
            className="p-1 rounded-full opacity-75 hover:opacity-100 transition-opacity"
            title={t('common.close')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// GUEST DOCUMENT DEEP-LINK LOADER (/posts/[idOrSlug])
// ============================================================================
interface GuestPostDetailLoaderProps
  extends Omit<GuestPostDetailProps, 'post' | 'allPosts' | 'relatedPosts'> {
  postIdOrSlug: string;
}

/**
 * Deep links are no longer guaranteed to be part of the loaded feed page.
 * This loader fetches the single post, its server-ranked related posts, and a
 * lightweight corpus index for wiki links and the knowledge graph.
 */
export const GuestPostDetailLoader: React.FC<GuestPostDetailLoaderProps> = ({
  postIdOrSlug,
  onBack,
  ...rest
}) => {
  const [post, setPost] = useState<PostRecord | null>(null);
  const [relatedPosts, setRelatedPosts] = useState<PostRecord[]>([]);
  const [graphPosts, setGraphPosts] = useState<PostRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPost(null);
    setRelatedPosts([]);
    setGraphPosts([]);

    fetchPostDetail(postIdOrSlug)
      .then((loadedPost) => {
        if (cancelled) return;
        if (!loadedPost) {
          setLoading(false);
          return;
        }
        setPost(loadedPost);
        setLoading(false);

        fetchRecommendedPosts(loadedPost.id, 3)
          .then((posts) => {
            if (!cancelled) setRelatedPosts(posts);
          })
          .catch(() => {});

        fetchGraphPosts()
          .then((posts) => {
            if (!cancelled) setGraphPosts(posts);
          })
          .catch(() => {});
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [postIdOrSlug]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-16 text-center text-xs text-[var(--text-muted)] font-sans-ui">
        {t('common.loading')}
      </div>
    );
  }

  if (!post) {
    return (
      <div className="max-w-xl mx-auto px-6 py-20 text-center space-y-4 font-sans-ui">
        <Search className="w-8 h-8 text-[var(--primary)] mx-auto opacity-70" />
        <h1 className="text-xl font-serif-display font-semibold text-[var(--foreground)]">
          {t('posts.empty.title')}
        </h1>
        <p className="text-xs text-[var(--text-muted)]">{t('posts.empty.desc')}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--primary)] text-white text-xs font-medium hover:bg-[var(--primary-hover)] transition-colors"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>{t('post.back_to_posts')}</span>
        </button>
      </div>
    );
  }

  return (
    <GuestPostDetailView
      post={post}
      allPosts={graphPosts.length > 0 ? graphPosts : [post]}
      relatedPosts={relatedPosts}
      onBack={onBack}
      {...rest}
    />
  );
};
