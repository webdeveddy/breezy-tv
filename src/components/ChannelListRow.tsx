import { memo, useState, type RefObject } from 'react';
import { Info, LayoutGrid, List, Play, Trash2 } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import type { BrowseViewMode } from '../hooks/useBrowseViewMode';
import { isLogoFailed, markLogoFailed } from '../services/m3uParser';

interface ViewModeToggleProps {
  mode: BrowseViewMode;
  onChange: (mode: BrowseViewMode) => void;
  gridLabel?: string;
  listLabel?: string;
  compact?: boolean;
}

/**
 * Accessible, Fire TV D-Pad-friendly Grid / List View switcher.
 */
export const ViewModeToggle = memo(function ViewModeToggle({
  mode,
  onChange,
  gridLabel = 'Grid',
  listLabel = 'List',
  compact = false,
}: ViewModeToggleProps) {
  const btnHeight = compact ? 'min-h-[36px] px-3 py-1 text-xs' : 'min-h-[38px] px-3.5 py-1.5 text-xs sm:text-sm';
  return (
    <div
      role="group"
      aria-label="Browse Layout Mode"
      className="inline-flex shrink-0 items-center rounded-full border border-outline bg-surface-container p-1"
    >
      <button
        type="button"
        aria-pressed={mode === 'grid'}
        onClick={() => onChange('grid')}
        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full font-label font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${btnHeight} ${
          mode === 'grid'
            ? 'bg-primary text-on-primary shadow-sm'
            : 'text-on-surface-variant hover:text-on-surface'
        }`}
      >
        <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{gridLabel}</span>
      </button>
      <button
        type="button"
        aria-pressed={mode === 'list'}
        onClick={() => onChange('list')}
        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full font-label font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${btnHeight} ${
          mode === 'list'
            ? 'bg-primary text-on-primary shadow-sm'
            : 'text-on-surface-variant hover:text-on-surface'
        }`}
      >
        <List className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{listLabel}</span>
      </button>
    </div>
  );
});

const CompactChannelLogo = memo(function CompactChannelLogo({ channel }: { channel: LiveChannel }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const logoUrl =
    channel.logo && !isLogoFailed(channel.logo) && failedUrl !== channel.logo
      ? channel.logo
      : undefined;

  if (logoUrl) {
    return (
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-outline bg-surface-container-high p-1.5">
        <img
          src={logoUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            markLogoFailed(logoUrl);
            setFailedUrl(logoUrl);
          }}
          className="h-full w-full object-contain"
        />
      </span>
    );
  }

  return (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-outline bg-surface-container-high font-headline text-sm font-bold text-primary">
      {channel.code}
    </span>
  );
});

interface ChannelListRowProps {
  channel: LiveChannel;
  defaultFocus?: boolean;
  isSelected?: boolean;
  badgeText?: string;
  badgeStrong?: boolean;
  subtitleOverride?: string;
  onPrimaryClick: () => void;
  onFocusItem?: () => void;
  onMouseEnterItem?: () => void;
  onOpenDetail?: () => void;
  onRemove?: () => void;
  removeLabel?: string;
}

/**
 * Memoized, high-contrast compact list row engineered for rapid D-Pad, keyboard,
 * and touch scrolling across thousands of channels without layout jank.
 */
export const ChannelListRow = memo(function ChannelListRow({
  channel,
  defaultFocus = false,
  isSelected = false,
  badgeText,
  badgeStrong = false,
  subtitleOverride,
  onPrimaryClick,
  onFocusItem,
  onMouseEnterItem,
  onOpenDetail,
  onRemove,
  removeLabel,
}: ChannelListRowProps) {
  return (
    <div
      className={`cv-auto-row flex items-center gap-2 rounded-2xl border p-2.5 transition-colors sm:p-3 ${
        isSelected
          ? 'border-primary/80 bg-surface-container'
          : 'border-outline bg-surface-container-low hover:border-primary/60 hover:bg-surface-container'
      }`}
    >
      <button
        type="button"
        data-default-focus={defaultFocus ? 'true' : undefined}
        onClick={onPrimaryClick}
        onFocus={onFocusItem}
        onMouseEnter={onMouseEnterItem}
        className="flex min-h-[52px] min-w-0 flex-1 cursor-pointer items-center gap-3.5 rounded-xl px-1.5 py-1 text-left focus:outline-none"
      >
        <CompactChannelLogo channel={channel} />

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-label text-xs font-semibold tabular-nums">
            <span className="text-primary">CH {channel.number}</span>
            <span className="inline-flex items-center gap-1 text-on-surface">
              <span className="h-1.5 w-1.5 rounded-full bg-live" aria-hidden="true" />
              LIVE
            </span>
            <span className="truncate text-on-surface-variant">{channel.mainCategory}</span>
            {channel.sourceName && (
              <span className="hidden truncate text-on-surface-variant/80 sm:inline">
                · {channel.sourceName}
              </span>
            )}
            {badgeText && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  badgeStrong
                    ? 'bg-accent-teal/15 text-accent-teal'
                    : 'bg-surface-container-high text-on-surface-variant'
                }`}
              >
                {badgeText}
              </span>
            )}
          </div>

          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate font-headline text-base font-bold text-on-surface sm:text-lg">
              {channel.name}
            </span>
            {channel.timeLeft && (
              <span className="hidden shrink-0 font-label text-xs font-medium text-on-surface-variant tabular-nums md:inline">
                {channel.timeLeft}
              </span>
            )}
          </div>

          <span className="truncate font-body text-xs text-on-surface-variant sm:text-sm">
            {subtitleOverride ?? channel.currentShow}
          </span>

          {channel.hasEpg && channel.progress > 0 && (
            <div className="mt-1 h-1 w-full max-w-md overflow-hidden rounded-full bg-surface-container-high">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${channel.progress}%` }}
              />
            </div>
          )}
        </div>

        <span
          aria-hidden="true"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary"
        >
          <Play className="h-4 w-4 fill-current" />
        </span>
      </button>

      {onOpenDetail && (
        <button
          type="button"
          onClick={onOpenDetail}
          aria-label={`Schedule and info for ${channel.name}`}
          className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-outline bg-surface-container px-3 font-label text-xs font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none"
        >
          <Info className="h-4 w-4 text-primary" aria-hidden="true" />
          <span className="hidden sm:inline">Guide</span>
        </button>
      )}

      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel ?? `Remove ${channel.name}`}
          className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-outline bg-surface-container text-on-surface-variant transition-colors hover:border-live hover:text-live focus:outline-none"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
});

interface AutoLoadSentinelProps {
  sentinelRef: RefObject<HTMLDivElement | null>;
  hasMore: boolean;
  shownCount: number;
  totalCount: number;
  label?: string;
}

/**
 * Passive auto-load sentinel watched by IntersectionObserver — automatically pulls in the next
 * batch of channels as the user scrolls or navigates down without needing to click a button.
 */
export const AutoLoadSentinel = memo(function AutoLoadSentinel({
  sentinelRef,
  hasMore,
  shownCount,
  totalCount,
  label = 'channels',
}: AutoLoadSentinelProps) {
  if (!hasMore) return null;
  return (
    <div
      ref={sentinelRef}
      aria-live="polite"
      className="flex items-center justify-center gap-2.5 py-4 font-label text-xs font-semibold text-on-surface-variant tabular-nums sm:text-sm"
    >
      <span className="h-2 w-2 animate-pulse rounded-full bg-primary" aria-hidden="true" />
      <span>
        Loading more {label}… ({shownCount} of {totalCount})
      </span>
    </div>
  );
});
