import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Hash,
  Search,
  ArrowRight,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  AlignJustify,
  AlignLeft,
  Languages,
  MoreHorizontal,
  SlidersHorizontal,
  Edit3,
  Check,
  Sparkles,
} from 'lucide-react';
import type { TextDirection } from '../types/folio';
import {
  fetchTagsDirectory,
  fetchTagSynthesis,
  type SynthesizedParagraphDTO,
  type SynthesizedPostRef,
  type TagDirectoryEntryDTO,
  type TagDirectorySortMode,
  type TagSynthesisSortMode,
} from '../lib/postsApi';
import { apiFetch, formatDateShort } from '../lib/utils';
import { t, toPersianDigits } from '../lib/i18n';
import { LoadMoreButton, useLoadMore } from './Pagination';
import { usePrefersReducedMotion } from './MotionPrimitives';
import { computeListItemMotionProps } from '../lib/motion';
import { useTagsDirectoryController } from '../logic/controllers/useTagsDirectoryController';
import { Button } from './ui/button';
import { Card } from './ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Input } from './ui/input';
import { Tabs, TabsList, TabsTrigger } from './ui/tabs';
import { Textarea } from './ui/textarea';

export {
  countTagMentionsInText,
  extractSynthesizedTagParagraphs,
} from '../lib/tagSynthesis';

function renderHighlightedTagProse(
  rawText: string,
  tagName: string,
  tagSlug?: string
): React.ReactNode {
  if (!rawText) return null;

  const displayProse = toPersianDigits(
    rawText.replace(
      /\[\[([^\]|#\^]+)(?:[#\^][^\]|]*)?(?:\|([^\]]+))?\]\]/g,
      (_, target, alias) => (alias ? alias.trim() : target.trim())
    )
  );

  const cleanTag = tagName.replace(/^#/, '').trim();
  if (!cleanTag) return displayProse;

  const escapedWords = cleanTag
    .split(/[\s\u200C]+/)
    .filter(Boolean)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  if (escapedWords.length === 0) return displayProse;

  const flexiblePhrasePattern = escapedWords.join('[\\s\\u200C\\-]+');
  const slugPattern = tagSlug
    ? `|#${tagSlug.replace(/^#/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`
    : '';
  const regex = new RegExp(`(#?${flexiblePhrasePattern}${slugPattern})`, 'gi');

  const parts = displayProse.split(regex);
  return parts.map((part, idx) => {
    if (regex.test(part)) {
      regex.lastIndex = 0;
      return (
        <mark
          key={idx}
          className="bg-[var(--primary)]/12 dark:bg-[var(--primary)]/20 text-[var(--primary)] dark:text-[var(--primary)] px-1.5 py-0.5 rounded font-semibold"
        >
          {part}
        </mark>
      );
    }
    regex.lastIndex = 0;
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

// ============================================================================
// 1. TAGS DIRECTORY PAGE (/tags) — Server-Paginated Editorial Glossary Cards
// ============================================================================
interface TagsDirectoryViewProps {
  onOpenTag: (tagName: string) => void;
  onBackToPosts: () => void;
}

export const TagsDirectoryView: React.FC<TagsDirectoryViewProps> = ({
  onOpenTag,
  onBackToPosts,
}) => {
  const reducedMotion = usePrefersReducedMotion();
  const {
    filterQuery,
    setFilterQuery,
    debouncedQuery,
    sortBy,
    setSortBy,
    items,
    totalTags,
    loading,
    loadingMore,
    remaining,
    hasMore,
    loadMore,
  } = useTagsDirectoryController();

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 sm:py-10 space-y-8 font-sans-ui" dir="rtl">
      {/* Header Banner */}
      <section className="rounded-xl border border-border bg-surface p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
              <Hash className="w-3.5 h-3.5" />
              <span>{t('tags.index.eyebrow')}</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-serif-display font-black text-foreground leading-tight">
              {t('tags.index.title')}
            </h1>
            <p className="font-serif-prose text-sm sm:text-base text-text-secondary leading-relaxed">
              {t('tags.index.subtitle')}
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onBackToPosts}
            className="bg-background self-start"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>{t('reader.back_to_posts')}</span>
          </Button>
        </div>

        {/* Search & Sort Controls */}
        <div className="pt-4 border-t border-border flex flex-wrap items-center justify-between gap-4">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-muted-foreground absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder={t('tags.index.search_placeholder')}
              aria-label={t('tags.index.search_placeholder')}
              className="h-9 pr-10 pl-3 bg-background text-xs"
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">{t('tags.index.sort_label')}</span>
            <Tabs
              dir="rtl"
              value={sortBy}
              onValueChange={(value) => setSortBy(value as TagDirectorySortMode)}
            >
              <TabsList>
                <TabsTrigger value="PASSAGES">{t('tags.index.sort_passages')}</TabsTrigger>
                <TabsTrigger value="POSTS">{t('tags.index.sort_posts')}</TabsTrigger>
                <TabsTrigger value="ALPHA">{t('tags.index.sort_alpha')}</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </div>
      </section>

      {/* Editorial Glossary Cards Grid or Empty/Loading States */}
      {loading && items.length === 0 ? (
        <div className="py-16 px-6 text-center text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] font-sans-ui">
          {t('common.loading_archive')}
        </div>
      ) : totalTags === 0 && !debouncedQuery ? (
        <div className="py-16 px-6 text-center rounded-2xl border border-dashed border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/50 dark:bg-[var(--surface-container-low)]/50 space-y-4 font-sans-ui max-w-xl mx-auto my-6">
          <div className="w-14 h-14 rounded-2xl bg-[var(--primary)]/10 dark:bg-[var(--primary)]/10 text-[var(--primary)] dark:text-[var(--primary)] flex items-center justify-center mx-auto shadow-xs">
            <Hash className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-lg font-serif-display font-bold text-[var(--foreground)] dark:text-[var(--surface-container-lowest)]">
              {t('tags.empty_fresh.title')}
            </h3>
            <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] leading-relaxed max-w-md mx-auto">
              {t('tags.empty_fresh.desc')}
            </p>
          </div>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <Button type="button" onClick={onBackToPosts} className="rounded-xl font-semibold">
              <ArrowRight className="w-3.5 h-3.5" />
              <span>{t('reader.back_to_posts')}</span>
            </Button>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="py-16 px-6 text-center rounded-xl border border-border bg-surface/40 space-y-3 font-sans-ui max-w-lg mx-auto my-6">
          <Search className="w-7 h-7 text-muted-foreground mx-auto opacity-60" />
          <h3 className="text-base font-serif-display font-semibold text-foreground">
            {t('tags.empty_search.title')}
          </h3>
          <p className="text-xs text-muted-foreground">{t('tags.empty_search.desc')}</p>
          <Button type="button" size="sm" onClick={() => setFilterQuery('')}>
            {t('tags.empty_search.clear')}
          </Button>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((tag, idx) => {
              const itemMotion = computeListItemMotionProps(idx, {
                reducedMotion,
              });
              return (
              <Card
                key={tag.id}
                role="link"
                tabIndex={0}
                style={itemMotion.style}
                onClick={() => onOpenTag(tag.name)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenTag(tag.name);
                  }
                }}
                className={`group cursor-pointer hover:border-[var(--primary)] dark:hover:border-[var(--primary)] p-6 transition-all flex flex-col justify-between gap-5 shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${itemMotion.className}`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {t('tags.index.card_stats', {
                        passages: tag.passageCount,
                        posts: tag.sourcePostCount,
                      })}
                    </span>
                    <ArrowUpRight className="w-4 h-4 text-muted-foreground group-hover:text-[var(--primary)] dark:group-hover:text-[var(--primary)] transition-colors" />
                  </div>

                  <h2 className="text-xl sm:text-2xl font-serif-display font-bold text-foreground group-hover:text-[var(--primary)] dark:group-hover:text-[var(--primary)] transition-colors">
                    #{tag.name}
                  </h2>

                  <p className="font-serif-prose text-sm text-text-secondary leading-relaxed line-clamp-3">
                    {toPersianDigits(
                      tag.description || t('tags.index.default_desc', { tag: tag.name })
                    )}
                  </p>
                </div>

                <div className="pt-4 border-t border-border space-y-3">
                  {tag.relatedTags.length > 0 && (
                    <div
                      className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span>{t('tags.index.co_occurring')}</span>
                      {tag.relatedTags.map((rt) => (
                        <button
                          key={rt}
                          type="button"
                          onClick={() => onOpenTag(rt)}
                          className="text-text-secondary hover:text-[var(--primary)] dark:hover:text-[var(--primary)] hover:underline cursor-pointer"
                        >
                          #{rt}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-xs font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
                    <span>{t('tags.index.view_topic')}</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </div>
                </div>
              </Card>
              );
            })}
          </section>
          <LoadMoreButton
            hasMore={hasMore}
            remaining={remaining}
            loading={loadingMore}
            onClick={loadMore}
          />
        </>
      )}
    </div>
  );
};

// ============================================================================
// 2. AUTOMATED SYNTHESIZED TAG MONOGRAPH PAGE (/tags/:tag)
// ============================================================================
interface TagSynthesizedArticleViewProps {
  tagNameOrSlug: string;
  isAdmin: boolean;
  onOpenPost: (postId: string) => void;
  onOpenTag: (tagName: string) => void;
  onBackToTags: () => void;
  onBackToPosts: () => void;
  onTagUpdated: () => void;
}

const PASSAGES_PAGE_SIZE = 20;

export const TagSynthesizedArticleView: React.FC<TagSynthesizedArticleViewProps> = ({
  tagNameOrSlug,
  isAdmin,
  onOpenPost,
  onOpenTag,
  onBackToTags,
  onBackToPosts,
  onTagUpdated,
}) => {
  const decodedParam = decodeURIComponent(tagNameOrSlug).replace(/^#/, '').trim();

  const [readerDirection, setReaderDirection] = useState<TextDirection>('RTL');
  const [readerJustify, setReaderJustify] = useState<boolean>(true);
  const [sortMode, setSortMode] = useState<TagSynthesisSortMode>('NEWEST');
  const [scrollProgress, setScrollProgress] = useState<number>(0);

  const [tagMeta, setTagMeta] = useState<{
    id: string | null;
    name: string;
    slug: string;
    color: string;
    description: string;
  }>({
    id: null,
    name: decodedParam,
    slug: decodedParam.replace(/\s+/g, '-'),
    color: '#1E40AF',
    description: '',
  });
  const [passages, setPassages] = useState<SynthesizedParagraphDTO[]>([]);
  const [page, setPage] = useState<number>(1);
  const [totalPassages, setTotalPassages] = useState<number>(0);
  const [sourcePosts, setSourcePosts] = useState<SynthesizedPostRef[]>([]);
  const [relatedTags, setRelatedTags] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);

  const [isEditingDescription, setIsEditingDescription] = useState<boolean>(false);
  const [descriptionDraft, setDescriptionDraft] = useState<string>('');
  const [savingDescription, setSavingDescription] = useState<boolean>(false);
  const requestSeqRef = useRef(0);

  const loadSynthesisPage = useCallback(
    async (targetPage: number, append: boolean) => {
      const seq = ++requestSeqRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await fetchTagSynthesis(tagNameOrSlug, {
          sort: sortMode,
          page: targetPage,
          pageSize: PASSAGES_PAGE_SIZE,
        });
        if (seq !== requestSeqRef.current) return;
        setTagMeta(res.tag);
        if (!append) {
          setDescriptionDraft(res.tag.description || '');
          setSourcePosts(res.sourcePosts);
          setRelatedTags(res.relatedTags);
        }
        setPassages((prev) => {
          if (!append) return res.passages;
          const seen = new Set(prev.map((item) => item.id));
          return [...prev, ...res.passages.filter((item) => !seen.has(item.id))];
        });
        setPage(res.pagination.page);
        setTotalPassages(res.totalPassages);
      } catch {
        if (seq === requestSeqRef.current && !append) {
          setPassages([]);
          setTotalPassages(0);
          setSourcePosts([]);
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [tagNameOrSlug, sortMode]
  );

  useEffect(() => {
    setIsEditingDescription(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [tagNameOrSlug]);

  useEffect(() => {
    void loadSynthesisPage(1, false);
  }, [loadSynthesisPage]);

  useEffect(() => {
    const onScroll = () => {
      const docHeight =
        document.documentElement.scrollHeight - document.documentElement.clientHeight;
      if (docHeight <= 0) {
        setScrollProgress(0);
      } else {
        setScrollProgress(Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100)));
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const sourcePostsPagination = useLoadMore(sourcePosts, 24, {
    getItemKey: (post) => post.id,
  });

  const remainingPassages = Math.max(0, totalPassages - passages.length);
  const hasMorePassages = remainingPassages > 0;

  const activeTagName = tagMeta.name || decodedParam;
  const activeTagSlug = tagMeta.slug || decodedParam.replace(/\s+/g, '-');

  const handleSaveTagDescription = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDescription(true);
    try {
      const trimmedDesc = descriptionDraft.trim();
      if (tagMeta.id) {
        await apiFetch(`/api/admin/tags/${tagMeta.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: activeTagName,
            description: trimmedDesc,
          }),
        });
      } else {
        await apiFetch('/api/admin/tags', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: activeTagName,
            description: trimmedDesc,
          }),
        });
      }
      setIsEditingDescription(false);
      onTagUpdated();
      await loadSynthesisPage(1, false);
    } finally {
      setSavingDescription(false);
    }
  };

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
      <div className="border-b border-border bg-surface/70 px-6 py-2.5">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-4 font-sans-ui">
          <div className="flex items-center gap-2 text-xs">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onBackToTags}
              className="gap-1.5 text-text-secondary hover:text-foreground px-2"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>{t('tags.detail.back_tags')}</span>
            </Button>
            <span aria-hidden="true" className="text-muted-foreground">
              •
            </span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onBackToPosts}
              className="text-muted-foreground hover:text-foreground px-2"
            >
              {t('tags.detail.back_posts')}
            </Button>
          </div>

          <div className="flex items-center gap-2">
            {isAdmin && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setIsEditingDescription((v) => !v)}
                className="gap-1.5 bg-background text-[var(--primary)] dark:text-[var(--primary)]"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{t('tags.detail.edit_overview')}</span>
              </Button>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="gap-1.5 bg-background"
                >
                  <MoreHorizontal className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)]" />
                  <span>{t('tags.detail.reading_options')}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault();
                    setReaderDirection((prev) => (prev === 'RTL' ? 'LTR' : 'RTL'));
                  }}
                  className="justify-between"
                >
                  <span className="flex items-center gap-2">
                    <Languages className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)]" />
                    <span>{t('tags.detail.text_direction')}</span>
                  </span>
                  <span className="font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
                    {readerDirection === 'RTL'
                      ? t('reader.direction_rtl')
                      : t('reader.direction_ltr')}
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault();
                    setReaderJustify((prev) => !prev);
                  }}
                  className="justify-between"
                >
                  <span className="flex items-center gap-2">
                    {readerJustify ? (
                      <AlignJustify className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)]" />
                    ) : (
                      <AlignLeft className="w-3.5 h-3.5 text-muted-foreground" />
                    )}
                    <span>{t('reader.justify_on')}</span>
                  </span>
                  <span className="font-semibold">
                    {readerJustify ? t('common.active') : t('common.inactive')}
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* MAIN SYNTHESIZED TAG MONOGRAPH CANVAS */}
      <article
        dir={readerDirection === 'RTL' ? 'rtl' : 'ltr'}
        className="max-w-3xl mx-auto px-6 pt-10 sm:pt-12 space-y-8"
      >
        <header className="space-y-5 pb-7 border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)]">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] font-sans-ui">
            <span className="text-[var(--primary)] dark:text-[var(--primary)] font-semibold inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('tags.detail.overview_badge')}</span>
            </span>
            <span aria-hidden="true">•</span>
            <span>{t('tags.detail.passages_count', { count: totalPassages })}</span>
            <span aria-hidden="true">•</span>
            <span>{t('tags.detail.sources_count', { count: sourcePosts.length })}</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-serif-display font-black text-[var(--foreground)] dark:text-[var(--surface-container-lowest)] leading-[1.15] tracking-tight">
            #{activeTagName}
          </h1>

          {/* Related Tags Rail */}
          {relatedTags.length > 0 && (
            <div className="pt-1 flex flex-wrap items-center gap-2 font-sans-ui text-xs">
              <span className="text-[var(--text-muted)] shrink-0">{t('tags.detail.related_tags')}</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {relatedTags.map((relTag) => (
                  <button
                    key={relTag}
                    type="button"
                    onClick={() => onOpenTag(relTag)}
                    className="px-2.5 py-1 rounded-md border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)] dark:bg-[var(--surface-container-low)] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)] dark:hover:text-[var(--primary)] transition-colors whitespace-nowrap shrink-0"
                  >
                    #{relTag}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Admin-Stored Tag Description Intro */}
          {isEditingDescription ? (
            <form
              onSubmit={handleSaveTagDescription}
              className="p-4 rounded-lg border border-[var(--primary)] bg-surface space-y-3 font-sans-ui"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--primary)] dark:text-[var(--primary)]">
                  {t('tags.detail.edit_overview')} (#{activeTagName})
                </span>
              </div>
              <Textarea
                rows={3}
                value={descriptionDraft}
                onChange={(e) => setDescriptionDraft(e.target.value)}
                placeholder={t('tags.detail.overview_placeholder')}
                className="bg-background text-sm font-serif-prose leading-relaxed"
              />
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsEditingDescription(false)}
                >
                  {t('common.cancel')}
                </Button>
                <Button type="submit" size="sm" disabled={savingDescription}>
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {savingDescription ? t('common.saving') : t('tags.detail.save_overview')}
                  </span>
                </Button>
              </div>
            </form>
          ) : (
            (tagMeta.description || descriptionDraft) && (
              <div className="p-5 rounded-lg border border-border bg-surface/85 space-y-1.5">
                <div className="text-[11px] text-[var(--primary)] dark:text-[var(--primary)] font-sans-ui font-semibold">
                  {t('tags.detail.overview_heading')}
                </div>
                <p className="text-base sm:text-lg font-serif-prose text-foreground leading-relaxed">
                  {toPersianDigits(tagMeta.description || descriptionDraft)}
                </p>
              </div>
            )
          )}

          {/* Paragraph Ordering / Sort Bar */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 font-sans-ui text-xs">
            <div className="flex items-center gap-2 text-text-secondary">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--primary)] dark:text-[var(--primary)]" />
              <span>{t('tags.detail.sort_passages_label')}</span>
            </div>

            <Tabs
              dir="rtl"
              value={sortMode}
              onValueChange={(value) => setSortMode(value as TagSynthesisSortMode)}
            >
              <TabsList className="flex-wrap h-auto">
                <TabsTrigger value="NEWEST">{t('tags.detail.sort_newest')}</TabsTrigger>
                <TabsTrigger value="OLDEST">{t('tags.detail.sort_oldest')}</TabsTrigger>
                <TabsTrigger value="BY_POST">{t('tags.detail.sort_by_post')}</TabsTrigger>
                <TabsTrigger value="DENSITY">{t('tags.detail.sort_density')}</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </header>

        {/* Synthesized Prose Body */}
        {loading && passages.length === 0 ? (
          <div className="py-16 px-6 text-center text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] font-sans-ui">
            {t('common.loading_archive')}
          </div>
        ) : passages.length === 0 ? (
          <div className="py-16 px-6 text-center rounded-xl border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/40 dark:bg-[var(--surface-container-low)]/40 space-y-3 font-sans-ui">
            <BookOpen className="w-7 h-7 text-[var(--text-muted)] mx-auto opacity-60" />
            <div className="text-base font-serif-display font-bold text-[var(--foreground)] dark:text-[var(--surface-container-lowest)]">
              {t('tags.detail.no_articles')}
            </div>
          </div>
        ) : (
          <section className="space-y-7">
            {passages.map((item, index) => {
              const prevItem = index > 0 ? passages[index - 1] : null;
              const showPostSubheader =
                sortMode === 'BY_POST' &&
                (!prevItem || prevItem.post.id !== item.post.id);

              return (
                <React.Fragment key={item.id}>
                  {showPostSubheader && (
                    <div className="pt-4 pb-1 border-b border-[var(--outline-variant)] dark:border-[var(--outline-variant)] flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => onOpenPost(item.post.id)}
                        className="text-base font-serif-display font-bold text-[var(--primary)] dark:text-[var(--primary)] hover:underline text-right"
                      >
                        {item.post.title}
                      </button>
                      <span className="text-xs text-[var(--text-muted)] font-sans-ui">
                        {formatDateShort(
                          String(
                            item.post.issueDate ||
                              item.post.publishedAt ||
                              item.post.updatedAt
                          )
                        )}
                      </span>
                    </div>
                  )}

                  <div
                    role="link"
                    tabIndex={0}
                    onClick={() => onOpenPost(item.post.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenPost(item.post.id);
                      }
                    }}
                    className={`group cursor-pointer rounded-lg -mx-3 px-3 py-2.5 transition-colors hover:bg-[var(--surface-container-low)]/80 dark:hover:bg-[var(--surface-container-low)]/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
                      readerJustify ? 'text-justify' : ''
                    }`}
                  >
                    <p
                      className={`font-serif-prose text-base sm:text-[18px] text-[var(--foreground)] dark:text-[var(--outline-variant)] leading-[1.98] ${
                        index === 0
                          ? 'first-letter:text-3xl first-letter:font-serif-display first-letter:font-bold first-letter:text-[var(--primary)] dark:first-letter:text-[var(--primary)]'
                          : ''
                      }`}
                    >
                      {item.blockType === 'callout' && item.calloutTitle && (
                        <strong className="font-serif-display text-[var(--primary)] dark:text-[var(--primary)] ml-1.5">
                          [{toPersianDigits(item.calloutTitle)}]:
                        </strong>
                      )}
                      {renderHighlightedTagProse(
                        item.text,
                        activeTagName,
                        activeTagSlug
                      )}

                      <span className="inline-flex items-center gap-1 mr-2.5 text-xs font-sans-ui text-[var(--text-muted)] dark:text-[var(--text-secondary)] group-hover:text-[var(--primary)] dark:group-hover:text-[var(--primary)] transition-colors align-baseline whitespace-nowrap">
                        <span aria-hidden="true">—</span>
                        <span className="underline decoration-[var(--outline-variant)] dark:decoration-[var(--outline-variant)] group-hover:decoration-[var(--primary)] underline-offset-4">
                          {toPersianDigits(item.post.title)}
                        </span>
                        <ArrowUpRight className="w-3 h-3 inline shrink-0 opacity-75 group-hover:opacity-100" />
                      </span>
                    </p>
                  </div>
                </React.Fragment>
              );
            })}
          </section>
        )}
        <LoadMoreButton
          hasMore={hasMorePassages}
          remaining={remainingPassages}
          loading={loadingMore}
          onClick={() => void loadSynthesisPage(page + 1, true)}
        />

        {/* Source Monographs Footer Summary */}
        {sourcePosts.length > 0 && (
          <footer className="mt-14 pt-8 border-t border-[var(--outline-variant)] dark:border-[var(--outline-variant)] font-sans-ui space-y-4">
            <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              {t('tags.detail.related_articles', {
                tag: activeTagName,
                count: sourcePosts.length,
              })}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {sourcePostsPagination.visibleItems.map((srcPost) => (
                <button
                  key={srcPost.id}
                  type="button"
                  onClick={() => onOpenPost(srcPost.id)}
                  className="group text-right p-3.5 rounded-lg border border-[var(--outline-variant)] dark:border-[var(--outline-variant)] bg-[var(--surface-container-low)]/60 dark:bg-[var(--surface-container-low)] hover:border-[var(--primary)] dark:hover:border-[var(--primary)] transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] text-[var(--primary)] dark:text-[var(--primary)] font-semibold">
                      {toPersianDigits(
                        String(srcPost.type || srcPost.tags[0] || t('app.new_post.default_type'))
                      )}
                    </div>
                    <div className="text-sm font-serif-display font-bold text-[var(--foreground)] dark:text-[var(--surface-container-low)] group-hover:text-[var(--primary)] dark:group-hover:text-[var(--primary)] truncate mt-0.5">
                      {toPersianDigits(srcPost.title)}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] mt-0.5">
                      {toPersianDigits(srcPost.authorName)} •{' '}
                      {formatDateShort(
                        String(
                          srcPost.issueDate ||
                            srcPost.publishedAt ||
                            srcPost.updatedAt
                        )
                      )}
                    </div>
                  </div>
                  <ArrowLeft className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--primary)] shrink-0" />
                </button>
              ))}
            </div>
            <LoadMoreButton
              hasMore={sourcePostsPagination.hasMore}
              remaining={sourcePostsPagination.remaining}
              onClick={sourcePostsPagination.loadMore}
            />
          </footer>
        )}
      </article>
    </div>
  );
};
