import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { t, toPersianDigits } from '../lib/i18n';
import { Button } from './ui/button';

type ItemKeyGetter<T> = (item: T, index: number) => string | number;

function defaultItemKey<T>(item: T, index: number): string | number {
  if (item && typeof item === 'object') {
    const record = item as Record<string, unknown>;
    const candidate = record.id ?? record.name ?? record.key ?? record.slug;
    if (typeof candidate === 'string' || typeof candidate === 'number') return candidate;
  }
  return index;
}

function buildSignature<T>(items: T[], getItemKey?: ItemKeyGetter<T>): string {
  if (items.length === 0) return '0';
  const keyOf = getItemKey ?? defaultItemKey<T>;
  let head: string | number = 0;
  let tail: string | number = 0;
  try {
    head = keyOf(items[0], 0);
    tail = keyOf(items[items.length - 1], items.length - 1);
  } catch {
    // ignore key extraction errors and fall back to a length-only signature
  }
  return `${items.length}:${head}:${tail}`;
}

export interface UsePaginationResult<T> {
  page: number;
  setPage: (page: number) => void;
  totalPages: number;
  totalItems: number;
  visibleItems: T[];
  rangeStart: number;
  rangeEnd: number;
  hasPrev: boolean;
  hasNext: boolean;
  goPrev: () => void;
  goNext: () => void;
}

export function usePagination<T>(
  items: T[],
  pageSize: number,
  options?: { resetSignature?: string; getItemKey?: ItemKeyGetter<T> }
): UsePaginationResult<T> {
  const safePageSize = Math.max(1, pageSize);
  const signature = options?.resetSignature ?? buildSignature(items, options?.getItemKey);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));

  const [paginationState, setPaginationState] = useState({ signature, page: 1 });

  let page = paginationState.page;
  if (paginationState.signature !== signature) {
    page = 1;
    setPaginationState({ signature, page: 1 });
  }

  useEffect(() => {
    if (page > totalPages) {
      setPaginationState((prev) => ({ ...prev, page: totalPages }));
    }
  }, [page, totalPages]);

  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (safePage - 1) * safePageSize;
  const visibleItems = useMemo(
    () => items.slice(startIndex, startIndex + safePageSize),
    [items, startIndex, safePageSize]
  );

  const setPage = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    setPaginationState({ signature, page: clamped });
  };

  return {
    page: safePage,
    setPage,
    totalPages,
    totalItems,
    visibleItems,
    rangeStart: totalItems === 0 ? 0 : startIndex + 1,
    rangeEnd: Math.min(startIndex + safePageSize, totalItems),
    hasPrev: safePage > 1,
    hasNext: safePage < totalPages,
    goPrev: () => setPage(safePage - 1),
    goNext: () => setPage(safePage + 1),
  };
}

export interface UseLoadMoreResult<T> {
  visibleItems: T[];
  hasMore: boolean;
  remaining: number;
  shownCount: number;
  loadMore: () => void;
  showAll: () => void;
}

export function useLoadMore<T>(
  items: T[],
  pageSize: number,
  options?: { resetSignature?: string; getItemKey?: ItemKeyGetter<T> }
): UseLoadMoreResult<T> {
  const safePageSize = Math.max(1, pageSize);
  const signature = options?.resetSignature ?? buildSignature(items, options?.getItemKey);

  const [loadState, setLoadState] = useState({ signature, visibleCount: safePageSize });

  let visibleCount = loadState.visibleCount;
  if (loadState.signature !== signature) {
    visibleCount = safePageSize;
    setLoadState({ signature, visibleCount: safePageSize });
  }

  const shownCount = Math.min(visibleCount, items.length);
  const visibleItems = useMemo(() => items.slice(0, shownCount), [items, shownCount]);

  return {
    visibleItems,
    hasMore: shownCount < items.length,
    remaining: Math.max(0, items.length - shownCount),
    shownCount,
    loadMore: () =>
      setLoadState({ signature, visibleCount: Math.min(shownCount + safePageSize, items.length) }),
    showAll: () => setLoadState({ signature, visibleCount: items.length }),
  };
}

function getPageNumbers(current: number, total: number): Array<number | 'ellipsis-start' | 'ellipsis-end'> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: Array<number | 'ellipsis-start' | 'ellipsis-end'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push('ellipsis-start');
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < total - 1) pages.push('ellipsis-end');
  pages.push(total);
  return pages;
}

export interface PaginationControlsProps {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  rangeStart?: number;
  rangeEnd?: number;
  totalItems?: number;
  showSummary?: boolean;
  className?: string;
  size?: 'sm' | 'md';
  scrollTargetRef?: React.RefObject<HTMLElement | null>;
}

export const PaginationControls: React.FC<PaginationControlsProps> = ({
  page,
  totalPages,
  onChange,
  rangeStart,
  rangeEnd,
  totalItems,
  showSummary = false,
  className = '',
  size = 'md',
  scrollTargetRef,
}) => {
  if (totalPages <= 1) return null;

  const handleChange = (nextPage: number) => {
    onChange(nextPage);
    scrollTargetRef?.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const pageNumbers = getPageNumbers(page, totalPages);
  const btnSizeClass = size === 'sm' ? 'h-8 min-w-[32px] px-2 text-[11px]' : 'h-9 min-w-[36px] px-2.5 text-xs';

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 font-sans-ui ${className}`}
      role="navigation"
      aria-label={t('common.pagination')}
    >
      {showSummary && typeof totalItems === 'number' ? (
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {t('common.pagination_range', {
            start: rangeStart ?? 0,
            end: rangeEnd ?? 0,
            total: totalItems,
          })}
        </span>
      ) : (
        <span />
      )}

      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size={size === 'sm' ? 'iconSm' : 'icon'}
          onClick={() => handleChange(page - 1)}
          disabled={page <= 1}
          aria-label={t('common.prev_page')}
        >
          <ChevronRight className="w-4 h-4" />
        </Button>

        {pageNumbers.map((pageNumber) =>
          typeof pageNumber === 'number' ? (
            <Button
              key={pageNumber}
              variant={pageNumber === page ? 'default' : 'outline'}
              onClick={() => handleChange(pageNumber)}
              aria-current={pageNumber === page ? 'page' : undefined}
              aria-label={t('common.pagination_page', { page: pageNumber })}
              className={`${btnSizeClass} tabular-nums`}
            >
              {toPersianDigits(pageNumber)}
            </Button>
          ) : (
            <span
              key={pageNumber}
              aria-hidden="true"
              className={`${btnSizeClass} inline-flex items-center justify-center text-muted-foreground select-none`}
            >
              …
            </span>
          )
        )}

        <Button
          variant="outline"
          size={size === 'sm' ? 'iconSm' : 'icon'}
          onClick={() => handleChange(page + 1)}
          disabled={page >= totalPages}
          aria-label={t('common.next_page')}
        >
          <ChevronLeft className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
};

export interface LoadMoreButtonProps {
  hasMore: boolean;
  remaining: number;
  onClick: () => void;
  loading?: boolean;
  className?: string;
  label?: string;
}

export const LoadMoreButton: React.FC<LoadMoreButtonProps> = ({
  hasMore,
  remaining,
  onClick,
  loading = false,
  className = '',
  label,
}) => {
  if (!hasMore) return null;
  return (
    <div className={`flex justify-center font-sans-ui ${className}`}>
      <Button
        variant="outline"
        size="lg"
        onClick={onClick}
        disabled={loading}
        className="text-xs font-semibold text-[var(--primary)] dark:text-[var(--primary)] hover:border-[var(--primary)] dark:hover:border-[var(--primary)]"
      >
        <ChevronLeft className="w-4 h-4 -rotate-90" />
        <span>
          {loading
            ? t('common.loading')
            : label ?? t('common.load_more_count', { count: remaining })}
        </span>
      </Button>
    </div>
  );
};
