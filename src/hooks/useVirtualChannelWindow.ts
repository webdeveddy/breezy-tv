import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

interface UseVirtualChannelWindowOptions {
  totalCount: number;
  estimatedRowHeight: number;
  /** Extra rows mounted above and below the viewport so scrolling & D-pad never stall. */
  overscan?: number;
  /** Dedicated vertical scroll container (e.g. InPlayerTvGuide). Omit to track window scroll. */
  scrollContainerRef?: RefObject<HTMLElement | null>;
  /** Wrapper element directly containing the virtualized rows (used for window-scroll offset). */
  listContainerRef: RefObject<HTMLElement | null>;
  /** Resets virtual window whenever filter/category/server/query changes. */
  resetKey: string;
  /** Optional index to center initially (e.g. currently watching channel). */
  initialIndex?: number;
}

export interface VirtualChannelWindowResult {
  startIndex: number;
  endIndex: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
  /** Synchronously ensures rows around a focused index stay mounted for seamless D-Pad traversal. */
  handleFocusIndex: (index: number) => void;
  /** Jumps smoothly or instantly to any channel index (0..totalCount-1) and optionally focuses it. */
  jumpToIndex: (
    index: number,
    options?: { focus?: boolean; smooth?: boolean; focusSelector?: string }
  ) => void;
}

/**
 * Constant-memory DOM windowing hook engineered for 2,500–10,000+ Live TV channels.
 * Renders only ~18–26 visible rows at any instant using flow-preserving top/bottom spacers,
 * keeping Firestick / mobile frame times locked at 60fps while allowing instant access to every channel.
 */
export function useVirtualChannelWindow({
  totalCount,
  estimatedRowHeight,
  overscan = 6,
  scrollContainerRef,
  listContainerRef,
  resetKey,
  initialIndex = 0,
}: UseVirtualChannelWindowOptions): VirtualChannelWindowResult {
  const safeRowHeight = Math.max(48, estimatedRowHeight);

  const computeInitialRange = useCallback(
    (anchorIdx: number) => {
      if (totalCount <= 0) return { start: 0, end: 0 };
      const viewportH =
        scrollContainerRef?.current?.clientHeight ||
        (typeof window !== 'undefined' ? window.innerHeight : 720);
      const visibleRows = Math.max(8, Math.ceil(viewportH / safeRowHeight));
      const clampedAnchor = Math.max(0, Math.min(totalCount - 1, anchorIdx));
      const start = Math.max(0, clampedAnchor - overscan);
      const end = Math.min(totalCount, start + visibleRows + overscan * 2);
      return { start, end };
    },
    [overscan, safeRowHeight, scrollContainerRef, totalCount]
  );

  const [range, setRange] = useState<{ start: number; end: number }>(() =>
    computeInitialRange(initialIndex)
  );
  const rangeRef = useRef(range);
  rangeRef.current = range;

  const prevResetKeyRef = useRef(resetKey);
  const rafIdRef = useRef<number | null>(null);
  const pendingFocusRafRef = useRef<number | null>(null);

  // Reset cleanly when active filter/category/server changes
  useEffect(() => {
    if (prevResetKeyRef.current !== resetKey) {
      prevResetKeyRef.current = resetKey;
      const next = computeInitialRange(initialIndex);
      rangeRef.current = next;
      setRange(next);
    }
  }, [computeInitialRange, initialIndex, resetKey]);

  // Clamp range if totalCount shrinks or expands dynamically (e.g. progressive server hydration)
  useEffect(() => {
    setRange((prev) => {
      if (totalCount <= 0) return prev.start === 0 && prev.end === 0 ? prev : { start: 0, end: 0 };
      const viewportH =
        scrollContainerRef?.current?.clientHeight ||
        (typeof window !== 'undefined' ? window.innerHeight : 720);
      const minWindow = Math.max(12, Math.ceil(viewportH / safeRowHeight) + overscan * 2);
      const nextStart = Math.min(prev.start, Math.max(0, totalCount - 1));
      const desiredEnd = Math.max(prev.end, nextStart + minWindow);
      const nextEnd = Math.min(totalCount, desiredEnd);
      if (nextStart === prev.start && nextEnd === prev.end) return prev;
      return { start: nextStart, end: nextEnd };
    });
  }, [overscan, safeRowHeight, scrollContainerRef, totalCount]);

  // Recalculate visible slice on scroll/resize using a single coalesced rAF
  useEffect(() => {
    if (totalCount <= 0) return;

    const updateFromScroll = () => {
      rafIdRef.current = null;
      const scrollEl = scrollContainerRef?.current ?? null;
      const listEl = listContainerRef.current;

      let relativeScrollTop = 0;
      let viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 720;

      if (scrollEl) {
        relativeScrollTop = scrollEl.scrollTop;
        viewportHeight = scrollEl.clientHeight || viewportHeight;
      } else if (listEl) {
        const rect = listEl.getBoundingClientRect();
        relativeScrollTop = Math.max(0, -rect.top);
      } else {
        relativeScrollTop = window.scrollY;
      }

      const firstVisible = Math.floor(relativeScrollTop / safeRowHeight);
      const visibleCount = Math.max(8, Math.ceil(viewportHeight / safeRowHeight));

      const nextStart = Math.max(0, firstVisible - overscan);
      const nextEnd = Math.min(totalCount, firstVisible + visibleCount + overscan);

      const cur = rangeRef.current;
      // Avoid tiny churn when scroll only moved a few pixels inside the existing overscan cushion
      const nearEdges =
        Math.abs(nextStart - cur.start) >= 2 ||
        Math.abs(nextEnd - cur.end) >= 2 ||
        nextStart === 0 ||
        nextEnd === totalCount;

      if (nearEdges && (nextStart !== cur.start || nextEnd !== cur.end)) {
        const next = { start: nextStart, end: nextEnd };
        rangeRef.current = next;
        setRange(next);
      }
    };

    const scheduleUpdate = () => {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = requestAnimationFrame(updateFromScroll);
    };

    const target: EventTarget = scrollContainerRef?.current ?? window;
    target.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    scheduleUpdate();

    return () => {
      target.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [listContainerRef, overscan, safeRowHeight, scrollContainerRef, totalCount]);

  // Keep rows ahead/behind D-Pad focus mounted immediately so arrow-key holds never stall
  const handleFocusIndex = useCallback(
    (index: number) => {
      if (totalCount <= 0) return;
      const cur = rangeRef.current;
      const lead = Math.max(3, Math.floor(overscan / 2));
      if (index <= cur.start + lead || index >= cur.end - lead) {
        const viewportH =
          scrollContainerRef?.current?.clientHeight ||
          (typeof window !== 'undefined' ? window.innerHeight : 720);
        const visibleCount = Math.max(10, Math.ceil(viewportH / safeRowHeight));
        const nextStart = Math.max(0, index - overscan);
        const nextEnd = Math.min(totalCount, Math.max(index + overscan + 1, nextStart + visibleCount + overscan));
        if (nextStart !== cur.start || nextEnd !== cur.end) {
          const next = { start: nextStart, end: nextEnd };
          rangeRef.current = next;
          setRange(next);
        }
      }
    },
    [overscan, safeRowHeight, scrollContainerRef, totalCount]
  );

  const jumpToIndex = useCallback(
    (
      index: number,
      options: { focus?: boolean; smooth?: boolean; focusSelector?: string } = {}
    ) => {
      if (totalCount <= 0) return;
      const clamped = Math.max(0, Math.min(totalCount - 1, index));
      const viewportH =
        scrollContainerRef?.current?.clientHeight ||
        (typeof window !== 'undefined' ? window.innerHeight : 720);
      const visibleCount = Math.max(10, Math.ceil(viewportH / safeRowHeight));
      const nextStart = Math.max(0, clamped - overscan);
      const nextEnd = Math.min(totalCount, nextStart + visibleCount + overscan * 2);

      const next = { start: nextStart, end: nextEnd };
      rangeRef.current = next;
      setRange(next);

      const behavior: ScrollBehavior = options.smooth ? 'smooth' : 'auto';
      const scrollEl = scrollContainerRef?.current ?? null;
      const listEl = listContainerRef.current;

      if (scrollEl) {
        const targetTop = Math.max(0, clamped * safeRowHeight - Math.round(viewportH * 0.25));
        scrollEl.scrollTo({ top: targetTop, behavior });
      } else if (listEl) {
        const listTopAbs = listEl.getBoundingClientRect().top + window.scrollY;
        const targetY = Math.max(0, listTopAbs + clamped * safeRowHeight - 120);
        window.scrollTo({ top: targetY, behavior });
      }

      if (options.focus) {
        if (pendingFocusRafRef.current !== null) {
          cancelAnimationFrame(pendingFocusRafRef.current);
        }
        pendingFocusRafRef.current = requestAnimationFrame(() => {
          pendingFocusRafRef.current = requestAnimationFrame(() => {
            pendingFocusRafRef.current = null;
            const root = listContainerRef.current ?? scrollContainerRef?.current ?? document;
            const row = root.querySelector<HTMLElement>(`[data-vrow-index="${clamped}"]`);
            if (!row) return;
            const targetBtn =
              (options.focusSelector ? row.querySelector<HTMLElement>(options.focusSelector) : null) ??
              (row.tagName === 'BUTTON' ? row : row.querySelector<HTMLElement>('button:not([disabled])'));
            if (targetBtn) {
              targetBtn.focus({ preventScroll: true });
              targetBtn.scrollIntoView({ behavior: 'auto', block: 'center' });
            }
          });
        });
      }
    },
    [listContainerRef, overscan, safeRowHeight, scrollContainerRef, totalCount]
  );

  useEffect(
    () => () => {
      if (pendingFocusRafRef.current !== null) {
        cancelAnimationFrame(pendingFocusRafRef.current);
      }
    },
    []
  );

  const clampedStart = Math.max(0, Math.min(range.start, totalCount));
  const clampedEnd = Math.max(clampedStart, Math.min(range.end, totalCount));

  return {
    startIndex: clampedStart,
    endIndex: clampedEnd,
    topSpacerHeight: clampedStart * safeRowHeight,
    bottomSpacerHeight: Math.max(0, (totalCount - clampedEnd) * safeRowHeight),
    handleFocusIndex,
    jumpToIndex,
  };
}
