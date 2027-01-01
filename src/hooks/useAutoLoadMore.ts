import { startTransition, useCallback, useEffect, useRef, useState, type RefObject } from 'react';

interface UseAutoLoadMoreOptions {
  totalCount: number;
  pageSize: number;
  /** Optional scroll container ref (defaults to viewport). */
  scrollRootRef?: RefObject<HTMLElement | null>;
  /** Reset visible limit whenever this key changes (e.g. active category or query). */
  resetKey: string;
  /** Optional minimum initial visible count (e.g. to include currently playing channel). */
  minInitialCount?: number;
  /** How many items from the end should trigger D-Pad focus pre-loading. */
  focusLeadItems?: number;
}

/**
 * Automatically loads more channels as the user scrolls near the bottom (IntersectionObserver)
 * OR navigates near the end of rendered items with a Fire TV D-Pad / keyboard.
 */
export function useAutoLoadMore({
  totalCount,
  pageSize,
  scrollRootRef,
  resetKey,
  minInitialCount,
  focusLeadItems = 6,
}: UseAutoLoadMoreOptions) {
  const initialCount = Math.max(pageSize, minInitialCount ?? pageSize);
  const [visibleLimit, setVisibleLimit] = useState<number>(initialCount);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const prevResetKeyRef = useRef<string>(resetKey);

  // Reset limit cleanly when category/filter/query changes
  useEffect(() => {
    if (prevResetKeyRef.current !== resetKey) {
      prevResetKeyRef.current = resetKey;
      setVisibleLimit(Math.max(pageSize, minInitialCount ?? pageSize));
    }
  }, [minInitialCount, pageSize, resetKey]);

  const hasMore = visibleLimit < totalCount;

  const loadMore = useCallback(() => {
    startTransition(() => {
      setVisibleLimit((prev) => {
        if (prev >= totalCount) return prev;
        return Math.min(totalCount, prev + pageSize);
      });
    });
  }, [pageSize, totalCount]);

  // Viewport or scroll-container IntersectionObserver with generous prefetch margin
  useEffect(() => {
    if (!hasMore) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    if (typeof IntersectionObserver === 'undefined') {
      // Fallback for legacy WebViews: load next chunk immediately on scroll
      const rootEl = scrollRootRef?.current;
      const onScroll = () => {
        const rect = sentinel.getBoundingClientRect();
        const limitY = rootEl ? rootEl.getBoundingClientRect().bottom + 420 : window.innerHeight + 420;
        if (rect.top <= limitY) {
          loadMore();
        }
      };
      const target: EventTarget = rootEl ?? window;
      target.addEventListener('scroll', onScroll, { passive: true });
      return () => target.removeEventListener('scroll', onScroll);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            loadMore();
            break;
          }
        }
      },
      {
        root: scrollRootRef?.current ?? null,
        rootMargin: '480px 0px',
        threshold: 0,
      }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMore, scrollRootRef, visibleLimit]);

  // Triggered when a Fire TV D-Pad / keyboard user focuses an item near the end of rendered rows
  const handleItemFocusNearEnd = useCallback(
    (itemIndex: number) => {
      if (!hasMore) return;
      if (itemIndex >= visibleLimit - focusLeadItems) {
        loadMore();
      }
    },
    [focusLeadItems, hasMore, loadMore, visibleLimit]
  );

  return {
    visibleLimit,
    hasMore,
    sentinelRef,
    loadMore,
    handleItemFocusNearEnd,
  };
}
