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

  const loadMore = useCallback((immediate = false) => {
    const update = () => {
      setVisibleLimit((prev) => {
        if (prev >= totalCount) return prev;
        return Math.min(totalCount, prev + pageSize);
      });
    };
    if (immediate) {
      update();
    } else {
      startTransition(update);
    }
  }, [pageSize, totalCount]);

  // Viewport or scroll-container IntersectionObserver with generous prefetch margin
  useEffect(() => {
    if (!hasMore) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const rootEl = scrollRootRef?.current ?? null;
    const checkNearBottom = () => {
      const rect = sentinel.getBoundingClientRect();
      const limitY = rootEl
        ? rootEl.getBoundingClientRect().bottom + 520
        : window.innerHeight + 520;
      if (rect.top <= limitY) {
        loadMore(false);
      }
    };

    // Immediately verify after a batch renders in case sentinel is still inside the prefetch band
    const raf = requestAnimationFrame(checkNearBottom);

    if (typeof IntersectionObserver === 'undefined') {
      const target: EventTarget = rootEl ?? window;
      target.addEventListener('scroll', checkNearBottom, { passive: true });
      return () => {
        cancelAnimationFrame(raf);
        target.removeEventListener('scroll', checkNearBottom);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            loadMore(false);
            break;
          }
        }
      },
      {
        root: rootEl,
        rootMargin: '520px 0px',
        threshold: 0,
      }
    );

    observer.observe(sentinel);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [hasMore, loadMore, scrollRootRef, visibleLimit]);

  // Triggered when a Fire TV D-Pad / keyboard user focuses an item near the end of rendered rows
  const handleItemFocusNearEnd = useCallback(
    (itemIndex: number) => {
      if (!hasMore) return;
      if (itemIndex >= visibleLimit - focusLeadItems) {
        loadMore(true);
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
