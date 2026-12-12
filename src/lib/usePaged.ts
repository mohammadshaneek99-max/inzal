import { useCallback, useEffect, useRef, useState } from 'react';
import { memory } from './useQuery';

/**
 * Loads a list one page at a time. The first page loads on mount and whenever deps change;
 * `loadMore` appends the next page (ignored while a page is loading or when the last page
 * came back short). Rows are de-duplicated by `key`, so a row that moved between pages
 * (a new order arriving at the top, say) never shows twice.
 *
 * `merged`: loadPage reads several sources with the same offset/limit and concatenates them
 * (buy + sell orders, top-ups + withdrawals). The offset then advances by one page per
 * source rather than by the merged row count, and any page that fills at least one source
 * (≥ pageSize rows) means there may be more.
 *
 * `cacheKey`: the first page is remembered while the app is open, so coming back to the same list
 * (same filters) shows it at once and refreshes it behind. The key must include every filter.
 */
export function usePaged<T>(
  loadPage: (offset: number, limit: number) => Promise<T[]>,
  deps: unknown[],
  key: (row: T) => string,
  pageSize = 20,
  merged = false,
  cacheKey?: string | null,
) {
  const memoKey = cacheKey ? `paged:${cacheKey}` : null;
  const [items, setItems] = useState<T[]>(() => (memoKey && memory.has(memoKey) ? memory.get(memoKey) as T[] : []));
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const offset = useRef(0);
  const busy = useRef(false);
  const generation = useRef(0);

  const fetchPage = useCallback(async (reset: boolean) => {
    if (busy.current && !reset) return;
    busy.current = true;
    const gen = reset ? ++generation.current : generation.current;
    if (reset) {
      offset.current = 0;
      if (memoKey && memory.has(memoKey)) setItems(memory.get(memoKey) as T[]);
    }
    setLoading(true);
    setError(null);
    try {
      const rows = await loadPage(offset.current, pageSize);
      if (gen !== generation.current) return; // a newer reset started meanwhile
      offset.current += merged ? pageSize : rows.length;
      setHasMore(rows.length >= pageSize);
      if (reset && memoKey) memory.set(memoKey, rows);
      setItems((prev) => {
        const base = reset ? [] : prev;
        const seen = new Set(base.map(key));
        return [...base, ...rows.filter((r) => !seen.has(key(r)))];
      });
    } catch (e) {
      if (gen === generation.current) { setHasMore(false); setError(e); }
    } finally {
      if (gen === generation.current) { setLoading(false); busy.current = false; }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, memoKey]);

  useEffect(() => { fetchPage(true); }, [fetchPage]);

  const loadMore = useCallback(() => { if (hasMore) fetchPage(false); }, [hasMore, fetchPage]);
  const reload = useCallback(() => fetchPage(true), [fetchPage]);
  return { items, loading, hasMore, loadMore, reload, error };
}
