import { useState, useEffect, useCallback, useRef } from 'react';
import type { ArchitectureContainer } from '../../architecture/ports';
import { defaultArchitecture } from '../../architecture/repositories';
import type {
  TagDirectoryEntryDTO,
  TagDirectorySortMode,
} from '../../lib/tagSynthesis';

const TAGS_PAGE_SIZE = 24;

/**
 * LAYER 2 (LOGIC / CONTROLLERS) — HEADLESS TAGS DIRECTORY VIEWMODEL
 */
export function useTagsDirectoryController(
  arch: ArchitectureContainer = defaultArchitecture
) {
  const [filterQuery, setFilterQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sortBy, setSortBy] = useState<TagDirectorySortMode>('PASSAGES');
  const [items, setItems] = useState<TagDirectoryEntryDTO[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalTags, setTotalTags] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(filterQuery.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [filterQuery]);

  const loadDirectoryPage = useCallback(
    async (targetPage: number, append: boolean) => {
      const seq = ++requestSeqRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const res = await arch.tags.fetchDirectory({
          q: debouncedQuery,
          sort: sortBy,
          page: targetPage,
          pageSize: TAGS_PAGE_SIZE,
        });
        if (seq !== requestSeqRef.current) return;
        setItems((prev) => {
          if (!append) return res.items;
          const seen = new Set(prev.map((item) => item.id));
          return [...prev, ...res.items.filter((item) => !seen.has(item.id))];
        });
        setPage(res.pagination.page);
        setTotal(res.pagination.total);
        setTotalTags(res.totalTags);
      } catch {
        if (seq === requestSeqRef.current && !append) {
          setItems([]);
          setTotal(0);
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [arch, debouncedQuery, sortBy]
  );

  useEffect(() => {
    void loadDirectoryPage(1, false);
  }, [loadDirectoryPage]);

  const remaining = Math.max(0, total - items.length);
  const hasMore = remaining > 0;

  const loadMore = useCallback(() => {
    void loadDirectoryPage(page + 1, true);
  }, [loadDirectoryPage, page]);

  return {
    filterQuery,
    setFilterQuery,
    debouncedQuery,
    sortBy,
    setSortBy,
    items,
    total,
    totalTags,
    loading,
    loadingMore,
    remaining,
    hasMore,
    loadMore,
  };
}
