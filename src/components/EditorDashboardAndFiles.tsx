import React, { useCallback, useEffect, useRef, useState, Suspense, lazy } from 'react';
import {
  Plus,
  FolderUp,
  Search,
  Lock,
  Edit3,
  Eye,
  Trash2,
  HardDrive,
  Upload,
  CheckCircle2,
  FileText,
  Copy,
  Check,
  Film,
  Share2,
} from 'lucide-react';
import type {
  FieldDefinition,
  MediaAssetRecord,
  PostRecord,
  UserRecord,
} from '../types/folio';
import { ImageWithFallback } from './MediaGroupAndLightbox';

const LazyKnowledgeGraphView = lazy(() =>
  import('./KnowledgeGraphView').then((m) => ({ default: m.KnowledgeGraphView }))
);
import {
  apiFetch,
  formatBytes,
  formatDateShort,
  isVideoMedia,
  uploadMediaFileToMinio,
} from '../lib/utils';
import { t, toPersianDigits } from '../lib/i18n';
import { fetchGraphPosts, fetchPostsPage } from '../lib/postsApi';
import { LoadMoreButton, PaginationControls, usePagination } from './Pagination';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';

interface EditorDashboardProps {
  fieldDefinitions: FieldDefinition[];
  currentUser: UserRecord;
  offlineModeActive?: boolean;
  onOpenEditor: (postId: string) => void;
  onPreviewPost: (postId: string) => void;
  onCreateNewPost: () => void;
  onOpenObsidianModal: () => void;
  onOpenTeamSyncModal?: () => void;
  onSubmitPostForReview?: (postId: string) => Promise<boolean>;
  onDeletePost: (postId: string) => Promise<boolean>;
  onNavigateFiles: () => void;
}

export const EditorDashboardView: React.FC<EditorDashboardProps> = ({
  fieldDefinitions,
  currentUser,
  offlineModeActive = false,
  onOpenEditor,
  onPreviewPost,
  onCreateNewPost,
  onOpenObsidianModal,
  onOpenTeamSyncModal,
  onSubmitPostForReview,
  onDeletePost,
  onNavigateFiles,
}) => {
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'RELEASED' | 'PENDING_REVIEW' | 'REJECTED' | 'DRAFT' | 'LOCKED'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [fieldFilters, setFieldFilters] = useState<Record<string, string>>({});
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery);
  const [debouncedFieldFilters, setDebouncedFieldFilters] =
    useState(fieldFilters);
  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [archiveLoading, setArchiveLoading] = useState(true);
  const [archiveLoadingMore, setArchiveLoadingMore] = useState(false);
  const [archivePage, setArchivePage] = useState(1);
  const [archiveTotal, setArchiveTotal] = useState(0);
  const [archiveTotalPages, setArchiveTotalPages] = useState(1);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [reloadToken, setReloadToken] = useState(0);
  const archiveRequestRef = useRef(0);
  const graphRequestedRef = useRef(false);
  const [showVaultGraph, setShowVaultGraph] = useState<boolean>(false);
  const [graphPosts, setGraphPosts] = useState<PostRecord[] | null>(null);
  const [graphLoading, setGraphLoading] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setDebouncedFieldFilters(fieldFilters);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery, fieldFilters]);

  useEffect(() => {
    let cancelled = false;
    const requestId = ++archiveRequestRef.current;
    setArchiveLoading(true);
    setPosts([]);
    fetchPostsPage({
      page: 1,
      pageSize: 24,
      sort: 'NEWEST',
      status:
        statusFilter === 'ALL' || statusFilter === 'LOCKED'
          ? undefined
          : statusFilter,
      locked: statusFilter === 'LOCKED' ? true : undefined,
      search: debouncedSearch,
      dynamicFilters: debouncedFieldFilters,
      includeCounts: true,
    })
      .then((data) => {
        if (cancelled || archiveRequestRef.current !== requestId) return;
        setPosts(data.posts);
        setArchivePage(data.pagination.page);
        setArchiveTotal(data.pagination.total);
        setArchiveTotalPages(data.pagination.totalPages);
        if (data.counts) setStatusCounts(data.counts);
      })
      .catch(() => {
        if (cancelled || archiveRequestRef.current !== requestId) return;
        setPosts([]);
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
  }, [statusFilter, debouncedSearch, debouncedFieldFilters, reloadToken, offlineModeActive]);

  const loadMorePosts = useCallback(async () => {
    if (archiveLoading || archiveLoadingMore || archivePage >= archiveTotalPages) return;
    const requestId = ++archiveRequestRef.current;
    setArchiveLoadingMore(true);
    try {
      const data = await fetchPostsPage({
        page: archivePage + 1,
        pageSize: 24,
        sort: 'NEWEST',
        status:
          statusFilter === 'ALL' || statusFilter === 'LOCKED'
            ? undefined
            : statusFilter,
        locked: statusFilter === 'LOCKED' ? true : undefined,
        search: debouncedSearch,
        dynamicFilters: debouncedFieldFilters,
      });
      if (archiveRequestRef.current !== requestId) return;
      setPosts((previous) => {
        const seen = new Set(previous.map((post) => post.id));
        return [...previous, ...data.posts.filter((post) => !seen.has(post.id))];
      });
      setArchivePage(data.pagination.page);
      setArchiveTotal(data.pagination.total);
      setArchiveTotalPages(data.pagination.totalPages);
    } catch {
      // Keep the current page on failure.
    } finally {
      setArchiveLoadingMore(false);
    }
  }, [
    archiveLoading,
    archiveLoadingMore,
    archivePage,
    archiveTotalPages,
    statusFilter,
    debouncedSearch,
    debouncedFieldFilters,
  ]);

  useEffect(() => {
    if (!showVaultGraph || graphRequestedRef.current) return;
    graphRequestedRef.current = true;
    let cancelled = false;
    setGraphLoading(true);
    fetchGraphPosts()
      .then((fetched) => {
        if (!cancelled) setGraphPosts(fetched);
      })
      .catch(() => {
        if (!cancelled) setGraphPosts([]);
      })
      .finally(() => {
        if (!cancelled) setGraphLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showVaultGraph]);

  const draftCount = statusCounts.DRAFT || 0;
  const pendingCount = statusCounts.PENDING_REVIEW || 0;
  const rejectedCount = statusCounts.REJECTED || 0;
  const releasedCount = statusCounts.RELEASED || 0;
  const lockedCount = statusCounts.LOCKED || 0;
  const allCount = draftCount + pendingCount + rejectedCount + releasedCount;
  const isLocalZeroAuth = currentUser.id === 'usr-local-vault' || offlineModeActive;

  const handleDelete = async (postId: string) => {
    const deleted = await onDeletePost(postId);
    if (deleted) setReloadToken((value) => value + 1);
  };

  const handleSubmitForReview = async (postId: string) => {
    if (!onSubmitPostForReview) return;
    const submitted = await onSubmitPostForReview(postId);
    if (submitted) setReloadToken((value) => value + 1);
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-8 font-sans-ui space-y-6" dir="rtl">
      {/* Studio Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] pb-5">
        <div>
          <h1 className="text-2xl font-serif-display font-semibold text-[var(--foreground)] dark:text-[var(--surface-container-lowest)]">
            {t('editor.dashboard.title')}
          </h1>
          <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] mt-0.5">
            {isLocalZeroAuth
              ? t('editor.dashboard.subtitle_local')
              : currentUser.role === 'ADMIN'
              ? t('editor.dashboard.subtitle_server_admin', {
                  name: currentUser.displayName,
                })
              : t('editor.dashboard.subtitle_server_writer', {
                  name: currentUser.displayName,
                })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenTeamSyncModal && (
            <Button
              type="button"
              variant="subtlePrimary"
              size="sm"
              onClick={onOpenTeamSyncModal}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {isLocalZeroAuth
                  ? t('editor.action.connect_server')
                  : t('editor.action.sync_server')}
              </span>
            </Button>
          )}

          <Button
            type="button"
            variant={showVaultGraph ? 'default' : 'outline'}
            size="sm"
            onClick={() => setShowVaultGraph((v) => !v)}
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>
              {showVaultGraph
                ? t('posts.filter.hide_graph')
                : t('posts.filter.show_graph')}
            </span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onNavigateFiles}
          >
            <HardDrive className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)]" />
            <span>{t('editor.action.media_files')}</span>
          </Button>

          <Button
            type="button"
            variant="subtlePrimary"
            size="sm"
            onClick={onOpenObsidianModal}
          >
            <FolderUp className="w-3.5 h-3.5" />
            <span>{t('editor.action.import_obsidian')}</span>
          </Button>

          <Button type="button" size="sm" onClick={onCreateNewPost}>
            <Plus className="w-3.5 h-3.5" />
            <span>{t('editor.action.new_post')}</span>
          </Button>
        </div>
      </div>

      {showVaultGraph && (
        graphLoading && !graphPosts ? (
          <div className="rounded-lg border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] px-5 py-10 text-center text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
            {t('common.loading')}
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="rounded-lg border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] px-5 py-10 text-center text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                {t('common.loading')}
              </div>
            }
          >
            <LazyKnowledgeGraphView
              posts={graphPosts || []}
              onNavigatePost={onOpenEditor}
              heightClass="h-[440px]"
            />
          </Suspense>
        )
      )}

      {/* Editor Filter Bar (Status Tabs + Dynamic Field Filters) */}
      <div className="p-4 rounded-xl border border-border bg-surface/65 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            value={statusFilter}
            onValueChange={(val) =>
              setStatusFilter(
                val as
                  | 'ALL'
                  | 'RELEASED'
                  | 'PENDING_REVIEW'
                  | 'REJECTED'
                  | 'DRAFT'
                  | 'LOCKED'
              )
            }
          >
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="ALL">
                {`${t('editor.filter.all')} (${toPersianDigits(allCount)})`}
              </TabsTrigger>
              <TabsTrigger value="RELEASED">
                {`${t('editor.filter.released')} (${toPersianDigits(releasedCount)})`}
              </TabsTrigger>
              {(!isLocalZeroAuth || pendingCount > 0) && (
                <TabsTrigger value="PENDING_REVIEW">
                  {`${t('editor.filter.pending')} (${toPersianDigits(pendingCount)})`}
                </TabsTrigger>
              )}
              {(!isLocalZeroAuth || rejectedCount > 0) && (
                <TabsTrigger value="REJECTED">
                  {`${t('editor.filter.rejected')} (${toPersianDigits(rejectedCount)})`}
                </TabsTrigger>
              )}
              <TabsTrigger value="DRAFT">
                {`${t('editor.filter.draft')} (${toPersianDigits(draftCount)})`}
              </TabsTrigger>
              <TabsTrigger value="LOCKED">
                {`${t('editor.filter.locked')} (${toPersianDigits(lockedCount)})`}
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('editor.search.placeholder')}
              className="pl-8 h-8 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2.5 border-t border-border">
          {fieldDefinitions
            .filter(
              (f) =>
                !['description', 'abstract', 'subtitle', 'subSubtitle', 'resources'].includes(
                  f.name
                )
            )
            .map((fieldDef) => (
              <div key={fieldDef.id} className="flex items-center gap-2">
                <label className="text-[11px] font-medium text-muted-foreground shrink-0 w-24 truncate">
                  {fieldDef.label}:
                </label>
                {fieldDef.type === 'KEYWORD' && fieldDef.options && fieldDef.options.length > 0 ? (
                  <Select
                    value={fieldFilters[fieldDef.name] || 'ALL'}
                    onValueChange={(val) =>
                      setFieldFilters((prev) => ({ ...prev, [fieldDef.name]: val }))
                    }
                  >
                    <SelectTrigger className="flex-1 h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">{t('common.all')}</SelectItem>
                      {fieldDef.options.map((opt) => (
                        <SelectItem key={opt} value={opt}>
                          {opt}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    type="text"
                    value={fieldFilters[fieldDef.name] || ''}
                    onChange={(e) =>
                      setFieldFilters((prev) => ({ ...prev, [fieldDef.name]: e.target.value }))
                    }
                    placeholder={fieldDef.label}
                    className="flex-1 h-8 text-xs"
                  />
                )}
              </div>
            ))}
        </div>
      </div>

      {/* Editor Post Cards Grid */}
      {archiveLoading && posts.length === 0 ? (
        <div className="rounded-lg border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] px-5 py-12 text-center text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
          {t('common.loading')}
        </div>
      ) : posts.length === 0 ? (
        !searchQuery && statusFilter === 'ALL' && Object.keys(fieldFilters).length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/50 dark:bg-[var(--surface-container-low)]/50 px-6 py-14 text-center space-y-4 max-w-xl mx-auto my-4 font-sans-ui">
            <div className="w-14 h-14 rounded-2xl bg-[var(--primary)]/10 dark:bg-[var(--primary)]/10 text-[var(--primary)] dark:text-[var(--primary)] flex items-center justify-center mx-auto shadow-xs">
              <Plus className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-serif-display font-bold text-[var(--foreground)] dark:text-[var(--surface-container-lowest)]">
                {t('editor.empty_fresh.title')}
              </h3>
              <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] leading-relaxed max-w-md mx-auto">
                {t('editor.empty_fresh.desc')}
              </p>
            </div>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <Button type="button" size="sm" onClick={onCreateNewPost}>
                <Plus className="w-3.5 h-3.5" />
                <span>{t('editor.empty_fresh.new_post')}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenObsidianModal}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t('editor.empty_fresh.import_obsidian')}</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/70 dark:bg-[var(--surface-container-low)] px-5 py-12 text-center space-y-1.5">
            <h3 className="text-sm font-serif-display font-semibold text-[var(--foreground)] dark:text-[var(--surface-container-lowest)]">
              {t('editor.empty.title')}
            </h3>
            <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              {t('editor.empty.desc')}
            </p>
          </div>
        )
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {posts.map((post) => {
          const isLocked = Boolean(post.lock);
          const lockedByOther = Boolean(post.lock && post.lock.userId !== currentUser.id);

          return (
            <div
              key={post.id}
              className="group rounded-lg border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/60 dark:bg-[var(--surface-container-low)] overflow-hidden flex flex-col justify-between transition-colors hover:border-[var(--primary)]/60"
            >
              <div>
                <div
                  onClick={() => onOpenEditor(post.id)}
                  className="relative aspect-[16/9] bg-[var(--outline-variant)] dark:bg-[var(--outline-variant)] cursor-pointer overflow-hidden border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)]"
                >
                  <ImageWithFallback
                    src={post.coverImage || ''}
                    alt={post.title}
                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                  />

                  {isLocked && post.lock && (
                    <div
                      className={`absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium shadow-md ${
                        lockedByOther
                          ? 'bg-[var(--tertiary)] text-white'
                          : 'bg-[var(--primary)] text-white'
                      }`}
                    >
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>
                        {t('editor.lock.active_by', { name: post.lock.displayName })}
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)] ">
                    <span className="flex items-center gap-1.5">
                      {post.status === 'RELEASED' ? (
                        <strong className="text-[var(--primary-hover)] dark:text-[var(--primary)] font-sans-ui">
                          {t('editor.status.released')}
                        </strong>
                      ) : post.status === 'PENDING_REVIEW' ? (
                        <strong className="text-[var(--primary)] dark:text-[var(--primary)] font-sans-ui">
                          {t('editor.status.pending')}
                        </strong>
                      ) : post.status === 'REJECTED' ? (
                        <strong className="text-[var(--error)] dark:text-[var(--error)] font-sans-ui">
                          {t('editor.status.rejected')}
                        </strong>
                      ) : (
                        <strong className="text-[var(--on-tertiary-container)] dark:text-[var(--tertiary)] font-sans-ui">
                          {t('editor.status.draft')}
                        </strong>
                      )}
                      <span aria-hidden="true">•</span>
                      <span className="text-[var(--primary)] dark:text-[var(--primary)] font-sans-ui font-medium text-[11px]">
                        {String(post.fields.type || post.tags[0] || t('post.default_type'))}
                      </span>
                    </span>
                    <span>{formatDateShort(post.updatedAt)}</span>
                  </div>

                  {post.reviewNote && (
                    <div
                      className={`p-2.5 rounded border text-[11px] leading-relaxed ${
                        post.status === 'REJECTED'
                          ? 'border-red-500/30 bg-red-500/10 text-red-800 dark:text-red-300'
                          : 'border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] dark:bg-[var(--surface-container-lowest)] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]'
                      }`}
                    >
                      <strong>
                        {t('editor.card.review_note_by', {
                          reviewer: post.reviewedBy || t('app.role.admin'),
                        })}
                      </strong>{' '}
                      {post.reviewNote}
                    </div>
                  )}

                  {post.fields.subSubtitle && (
                    <div className="text-[11px] font-serif-display font-semibold text-[var(--text-secondary)] dark:text-[var(--text-secondary)] truncate">
                      {String(post.fields.subSubtitle)}
                    </div>
                  )}

                  <h2
                    onClick={() => onOpenEditor(post.id)}
                    className="text-xl font-serif-display font-bold text-[var(--foreground)] dark:text-[var(--surface-container-lowest)] cursor-pointer hover:text-[var(--primary)] dark:hover:text-[var(--primary)] leading-snug"
                  >
                    {post.title}
                  </h2>

                  {post.fields.subtitle && (
                    <p className="text-xs font-serif-display font-medium text-[var(--on-surface-variant)] dark:text-[var(--outline-variant)] line-clamp-1">
                      {String(post.fields.subtitle)}
                    </p>
                  )}

                  <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                    {String(
                      post.fields.abstract ||
                        post.fields.description ||
                        t('editor.card.no_abstract')
                    )}
                  </p>

                  {post.tags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      {post.tags.map((tName) => (
                        <span
                          key={tName}
                          className="px-1.5 py-0.5 rounded bg-[var(--outline-variant)] dark:bg-[var(--outline-variant)] text-[10px]  text-[var(--text-secondary)] dark:text-[var(--text-secondary)]"
                        >
                          #{tName}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="pt-2 border-t border-[var(--outline-variant)] dark:border-[var(--outline-variant)] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]">
                    <span>
                      <strong className="text-[var(--outline-variant)] dark:text-[var(--outline-variant)]">
                        {t('post.author')}:
                      </strong>{' '}
                      <span>{post.authorName}</span>
                    </span>
                    {fieldDefinitions
                      .filter(
                        (f) =>
                          ![
                            'description',
                            'abstract',
                            'subtitle',
                            'subSubtitle',
                            'type',
                            'resources',
                          ].includes(f.name) &&
                          post.fields[f.name] !== undefined &&
                          post.fields[f.name] !== null &&
                          post.fields[f.name] !== ''
                      )
                      .map((f) => (
                        <span key={f.id}>
                          <strong className="text-[var(--outline-variant)] dark:text-[var(--outline-variant)]">
                            {f.label}:
                          </strong>{' '}
                          <span className="">
                            {toPersianDigits(String(post.fields[f.name]))}
                          </span>
                        </span>
                      ))}
                  </div>
                </div>
              </div>

              <div className="px-5 py-3 border-t border-border bg-card/70 flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={() => onOpenEditor(post.id)}
                  className="px-0"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>
                    {lockedByOther
                      ? t('editor.card.locked_by_peer')
                      : t('post.action.edit_in_studio')}
                  </span>
                </Button>

                <div className="flex items-center gap-1.5">
                  {!isLocalZeroAuth &&
                    currentUser.role === 'EDITOR' &&
                    (post.status === 'DRAFT' || post.status === 'REJECTED') &&
                    onSubmitPostForReview && (
                      <Button
                        type="button"
                        size="xs"
                        onClick={() => void handleSubmitForReview(post.id)}
                      >
                        {t('editor.action.submit_for_review')}
                      </Button>
                    )}

                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => onPreviewPost(post.id)}
                    title={t('editor.action.preview')}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{t('editor.action.preview')}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="iconSm"
                    onClick={() => void handleDelete(post.id)}
                    className="text-muted-foreground hover:text-destructive"
                    title={t('common.delete')}
                    aria-label={t('common.delete')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      )}
      <LoadMoreButton
        hasMore={archivePage < archiveTotalPages}
        remaining={Math.max(0, archiveTotal - posts.length)}
        onClick={() => void loadMorePosts()}
        loading={archiveLoadingMore}
      />
    </div>
  );
};

// ============================================================================
// MEDIA VAULT PAGE (/editor/files)
// ============================================================================
interface EditorFilesViewProps {
  onBackToEditor: () => void;
  onOpenPost: (postId: string) => void;
}

export const EditorFilesView: React.FC<EditorFilesViewProps> = ({
  onBackToEditor,
  onOpenPost,
}) => {
  const [files, setFiles] = useState<MediaAssetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const filesTableRef = useRef<HTMLDivElement | null>(null);

  const fetchFiles = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/files');
      if (res.ok) {
        const data = await res.json();
        setFiles(data.files || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFiles();
  }, []);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setUploadNotice(null);
    setUploading(true);

    try {
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const data = await uploadMediaFileToMinio(file, {
          usageContext: 'vault-upload',
        });
        if (data && data.asset) {
          setUploadNotice(
            data.deduplicated
              ? t('files.upload.deduplicated_notice', { name: file.name })
              : t('files.upload.stored_notice', {
                  name: file.name,
                  size: formatBytes(data.asset.sizeBytes),
                })
          );
        }
      }
      await fetchFiles();
    } finally {
      setUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const totalBytes = files.reduce((acc, f) => acc + f.sizeBytes, 0);
  const totalReferences = files.reduce((acc, f) => acc + f.linkedPosts.length, 0);

  const filesPagination = usePagination(files, 20, {
    getItemKey: (asset) => asset.id,
  });

  return (
    <div className="max-w-7xl mx-auto px-6 py-8 font-sans-ui space-y-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] pb-5">
        <div>
          <h1 className="text-2xl font-serif-display font-semibold text-[var(--foreground)] dark:text-[var(--surface-container-lowest)]">
            {t('files.title')}
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5 ">
            {t('files.subtitle_stats', {
              count: files.length,
              refs: totalReferences,
              size: formatBytes(totalBytes),
            })}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button type="button" variant="outline" size="sm" onClick={onBackToEditor}>
            {t('editor.action.back_to_dashboard')}
          </Button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*,audio/*,.mp4,.webm,.mov,.m4v,.ogv,.mkv,.avi,.mp3,.wav,.ogg,.m4a,.pdf"
            multiple
            onChange={handleUploadFile}
            className="hidden"
          />
          <Button
            type="button"
            size="sm"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>
              {uploading ? t('common.loading') : t('files.upload')}
            </span>
          </Button>
        </div>
      </div>

      {uploadNotice && (
        <div className="p-4 rounded-lg border border-[var(--primary)]/40 bg-[var(--primary)]/10 text-xs text-[var(--primary)] dark:text-[var(--primary)] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{uploadNotice}</span>
        </div>
      )}

      <div
        ref={filesTableRef}
        className="rounded-lg border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-lowest)] dark:bg-[var(--surface-container-lowest)] overflow-hidden"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)] dark:bg-[var(--surface-container-low)] text-[var(--text-muted)]">
                <th className="py-3 px-4 font-semibold">{t('files.table.preview')}</th>
                <th className="py-3 px-4 font-semibold">{t('files.table.name')}</th>
                <th className="py-3 px-4 font-semibold">{t('files.table.dedup_status')}</th>
                <th className="py-3 px-4 font-semibold text-left">{t('files.table.size')}</th>
                <th className="py-3 px-4 font-semibold">{t('files.table.linked_posts')}</th>
                <th className="py-3 px-4 font-semibold text-left">{t('files.table.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--outline-variant)] dark:divide-[var(--outline-variant)]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[var(--text-muted)]">
                    {t('common.loading')}
                  </td>
                </tr>
              ) : filesPagination.visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 px-4 text-center">
                    <div className="max-w-md mx-auto space-y-3 font-sans-ui">
                      <div className="w-12 h-12 rounded-2xl bg-[var(--primary)]/10 dark:bg-[var(--primary)]/10 text-[var(--primary)] dark:text-[var(--primary)] flex items-center justify-center mx-auto shadow-xs">
                        <Upload className="w-6 h-6" />
                      </div>
                      <div className="text-sm font-serif-display font-bold text-[var(--foreground)] dark:text-[var(--surface-container-lowest)]">
                        {t('files.empty.title')}
                      </div>
                      <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] leading-relaxed">
                        {t('files.empty.desc')}
                      </p>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-semibold hover:bg-[var(--primary-hover)] transition-colors shadow-xs"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{t('files.upload_btn')}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filesPagination.visibleItems.map((asset) => {
                  const isVid = isVideoMedia(asset.originalName, asset.mimeType);
                  return (
                    <tr
                      key={asset.id}
                      className="hover:bg-[var(--surface-container-low)]/60 dark:hover:bg-[var(--surface-container-low)]/60 transition-colors"
                    >
                      <td className="py-3 px-4 w-20">
                        <div className="w-16 h-12 rounded overflow-hidden border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--outline-variant)]">
                          <ImageWithFallback
                            src={asset.publicUrl}
                            alt={asset.originalName}
                            mimeType={asset.mimeType}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-medium text-[var(--foreground)] dark:text-[var(--surface-container-lowest)] flex items-center gap-1.5">
                          {isVid && (
                            <Film className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)] shrink-0" />
                          )}
                          <span>{asset.originalName}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                        {asset.linkedPosts.length > 1 ? (
                          <span className="text-[var(--primary-hover)] dark:text-[var(--primary)] font-medium">
                            {t('files.table.reused_count', {
                              count: asset.linkedPosts.length,
                            })}
                          </span>
                        ) : (
                          <span>{t('files.table.unique_asset')}</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-left  text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                        {formatBytes(asset.sizeBytes)}
                      </td>

                      <td className="py-3 px-4">
                        {asset.linkedPosts.length === 0 ? (
                          <span className="text-[var(--text-muted)]">{t('files.table.unlinked')}</span>
                        ) : (
                          <div className="space-y-1">
                            {asset.linkedPosts.map((lp, idx) => (
                              <button
                                key={`${lp.postId}-${idx}`}
                                type="button"
                                onClick={() => onOpenPost(lp.postId)}
                                className="flex items-center gap-1.5 text-right text-xs text-[var(--primary)] dark:text-[var(--primary)] hover:underline"
                              >
                                <FileText className="w-3 h-3 shrink-0" />
                                <span className="truncate max-w-[220px]">{lp.postTitle}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-left">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(`![[${asset.originalName}]]`);
                              setCopiedId(asset.id);
                              setTimeout(() => setCopiedId(null), 1500);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] text-[11px] hover:border-[var(--primary)]"
                          >
                            {copiedId === asset.id ? (
                              <>
                                <Check className="w-3 h-3 text-[var(--primary-hover)]" />
                                <span>{t('common.copied')}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>{t('files.copy_link')}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <PaginationControls
        page={filesPagination.page}
        totalPages={filesPagination.totalPages}
        onChange={filesPagination.setPage}
        rangeStart={filesPagination.rangeStart}
        rangeEnd={filesPagination.rangeEnd}
        totalItems={filesPagination.totalItems}
        showSummary
        scrollTargetRef={filesTableRef}
      />
    </div>
  );
};
