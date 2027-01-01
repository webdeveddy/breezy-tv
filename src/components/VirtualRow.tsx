import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

interface VirtualRowProps<T> {
  items: T[];
  itemWidthPx: number;
  gapPx?: number;
  overscan?: number;
  className?: string;
  style?: CSSProperties;
  renderItem: (item: T, index: number) => ReactNode;
  getKey: (item: T, index: number) => string;
}

/**
 * Lightweight horizontal DOM windowing for Fire TV memory efficiency.
 * For small rows (<= 10 items) it renders directly into responsive CSS grids/flex
 * with content-visibility optimization; for large catalogs it recycles off-screen slots.
 */
export function VirtualRow<T>({
  items,
  itemWidthPx,
  gapPx = 20,
  overscan = 3,
  className = '',
  style,
  renderItem,
  getKey,
}: VirtualRowProps<T>) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [range, setRange] = useState({ start: 0, end: Math.min(items.length, 10) });

  const shouldVirtualize = items.length > 10;

  useEffect(() => {
    if (!shouldVirtualize) return;
    const container = scrollRef.current;
    if (!container) return;

    const stride = itemWidthPx + gapPx;
    const updateWindow = () => {
      const scrollLeft = container.scrollLeft;
      const viewWidth = container.clientWidth || 1280;
      const start = Math.max(0, Math.floor(scrollLeft / stride) - overscan);
      const visibleCount = Math.ceil(viewWidth / stride) + overscan * 2;
      const end = Math.min(items.length, start + visibleCount);
      setRange((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };

    updateWindow();
    container.addEventListener('scroll', updateWindow, { passive: true });
    window.addEventListener('resize', updateWindow, { passive: true });
    return () => {
      container.removeEventListener('scroll', updateWindow);
      window.removeEventListener('resize', updateWindow);
    };
  }, [shouldVirtualize, items.length, itemWidthPx, gapPx, overscan]);

  if (!shouldVirtualize) {
    return (
      <div className={className} style={{ contentVisibility: 'auto', ...style }}>
        {items.map((item, idx) => (
          <div key={getKey(item, idx)}>{renderItem(item, idx)}</div>
        ))}
      </div>
    );
  }

  const stride = itemWidthPx + gapPx;
  const totalWidth = items.length * stride - gapPx;
  const slice = items.slice(range.start, range.end);

  return (
    <div
      ref={scrollRef}
      className="overflow-x-auto pb-2"
      style={{ contentVisibility: 'auto' }}
    >
      <div className="relative" style={{ width: `${totalWidth}px`, minHeight: '220px' }}>
        {slice.map((item, offset) => {
          const idx = range.start + offset;
          return (
            <div
              key={getKey(item, idx)}
              className="absolute top-0"
              style={{
                width: `${itemWidthPx}px`,
                transform: `translate3d(${idx * stride}px, 0, 0)`,
              }}
            >
              {renderItem(item, idx)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
