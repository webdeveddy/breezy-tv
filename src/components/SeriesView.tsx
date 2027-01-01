import { useMemo, useState } from 'react';
import { Clapperboard, Info, Play, SlidersHorizontal } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';
import { ChannelArtwork } from './ChannelArtwork';

interface SeriesViewProps {
  layout: AdaptiveLayoutState;
  liveChannels: LiveChannel[];
  isSyncingPlaylists: boolean;
  onOpenDetail: (id: string) => void;
  onWatchLive: (channel: LiveChannel) => void;
  onOpenSourcesSettings: () => void;
}

const SERIES_TABS = ['All Shows', 'Entertainment', 'Documentaries', 'Kids & Family'] as const;

export function SeriesView({
  layout,
  liveChannels,
  isSyncingPlaylists,
  onOpenDetail,
  onWatchLive,
  onOpenSourcesSettings,
}: SeriesViewProps) {
  const pageSize = layout.isLowRam ? 16 : 24;
  const [activeTab, setActiveTab] = useState<(typeof SERIES_TABS)[number]>('All Shows');
  const [visibleLimit, setVisibleLimit] = useState<number>(pageSize);

  const allSeriesChannels = useMemo(
    () =>
      liveChannels.filter(
        (c) =>
          c.category === 'Entertainment' ||
          c.category === 'Documentaries' ||
          c.category === 'Kids'
      ),
    [liveChannels]
  );

  const filteredChannels = useMemo(() => {
    if (activeTab === 'All Shows') return allSeriesChannels;
    if (activeTab === 'Entertainment') {
      return allSeriesChannels.filter((c) => c.category === 'Entertainment');
    }
    if (activeTab === 'Documentaries') {
      return allSeriesChannels.filter((c) => c.category === 'Documentaries');
    }
    return allSeriesChannels.filter((c) => c.category === 'Kids');
  }, [activeTab, allSeriesChannels]);

  const renderedChannels = useMemo(
    () => filteredChannels.slice(0, visibleLimit),
    [filteredChannels, visibleLimit]
  );

  const featured = filteredChannels[0] ?? allSeriesChannels[0] ?? null;

  if (!featured) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 rounded-3xl border border-outline bg-surface-container p-10 text-center">
        <Clapperboard className="h-10 w-10 text-primary" aria-hidden="true" />
        <h1 className="font-headline text-2xl font-bold text-on-surface">
          {isSyncingPlaylists ? 'Loading Series & TV Channels...' : 'No Series Channels Active'}
        </h1>
        <p className="max-w-md font-body text-base text-on-surface-variant">
          {isSyncingPlaylists
            ? 'Syncing verified FAST entertainment, documentary, and kids channels.'
            : 'Enable Pluto TV, Plex, Samsung TV Plus, or curated categories under Sources & EPG.'}
        </p>
        {!isSyncingPlaylists && (
          <button
            type="button"
            data-default-focus="true"
            onClick={onOpenSourcesSettings}
            className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-primary px-7 py-3 font-body text-base font-semibold text-on-primary shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
          >
            <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            <span>Manage Sources</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-w-0 flex-col gap-7 lg:gap-9">
      {/* 1. Featured Series / TV Show Channel Hero */}
      <section
        aria-label="Featured Series Channel"
        className="grid grid-cols-1 overflow-hidden rounded-3xl border border-outline bg-surface-container/90 shadow-2xl lg:grid-cols-12"
      >
        <div className="flex flex-col justify-between gap-5 p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5 font-label text-sm font-semibold text-primary">
              <span>{featured.category.toUpperCase()} · CH {featured.number}</span>
              {featured.sourceName && (
                <span className="text-on-surface-variant">· {featured.sourceName}</span>
              )}
            </div>

            <h1 className="font-display text-[28px] font-bold leading-tight text-on-surface text-balance sm:text-[38px] lg:text-[44px]">
              {featured.currentShow}
            </h1>

            <p className="line-clamp-3 font-body text-base leading-relaxed text-on-surface-variant text-pretty sm:text-lg">
              {featured.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-default-focus="true"
              onClick={() => onWatchLive(featured)}
              className="inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-primary px-7 py-3 font-body text-base font-semibold text-on-primary shadow-xl transition-transform hover:scale-[1.03] focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 sm:text-lg whitespace-nowrap"
            >
              <Play className="h-5 w-5 fill-current" aria-hidden="true" />
              <span>Watch Live</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenDetail(featured.id)}
              className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full border border-outline bg-secondary/85 px-6 py-3 font-body text-base font-semibold text-on-secondary transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
            >
              <Info className="h-5 w-5" aria-hidden="true" />
              <span>Schedule &amp; Info</span>
            </button>
          </div>
        </div>

        <div className="relative min-h-[200px] border-t border-outline lg:col-span-5 lg:min-h-[280px] lg:border-t-0 lg:border-l">
          <ChannelArtwork channel={featured} variant="hero" showLiveBadge showSourceBadge />
        </div>
      </section>

      {/* 2. Series Category Tabs */}
      <section aria-label="Series Categories" className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filter series channels" className="flex flex-wrap items-center gap-2">
          {SERIES_TABS.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(tab);
                  setVisibleLimit(pageSize);
                }}
                className={`min-h-[44px] cursor-pointer rounded-full px-5 py-2 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-base whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'border border-outline bg-surface-container text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        <span className="font-body text-sm font-medium text-on-surface-variant tabular-nums">
          {filteredChannels.length} {filteredChannels.length === 1 ? 'channel' : 'channels'}
        </span>
      </section>

      {/* 3. Live Series & Shows Grid */}
      <section
        aria-label="Live Series Channels"
        className="grid items-stretch gap-5"
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, Math.min(layout.cardColumns, 4))}, minmax(0, 1fr))`,
        }}
      >
        {renderedChannels.map((ch) => (
          <button
            key={ch.id}
            type="button"
            onClick={() => onOpenDetail(ch.id)}
            className="tv-card group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container text-left transition-transform duration-150 hover:scale-[1.03] hover:border-primary focus:scale-[1.03] focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary"
          >
            <div className="aspect-video w-full">
              <ChannelArtwork channel={ch} showLiveBadge showSourceBadge />
            </div>
            <div className="flex flex-col gap-1 p-4">
              <span className="font-label text-xs font-semibold text-primary tabular-nums">
                {ch.category} · CH {ch.number}
              </span>
              <span className="truncate font-headline text-lg font-semibold text-on-surface">
                {ch.name}
              </span>
              <span className="truncate font-body text-sm text-on-surface-variant">
                {ch.currentShow}
              </span>
            </div>
          </button>
        ))}
      </section>

      {filteredChannels.length > renderedChannels.length && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + pageSize)}
            className="min-h-[48px] cursor-pointer rounded-full border border-outline bg-surface-container px-8 py-3 font-label text-sm font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Load More Channels ({filteredChannels.length - renderedChannels.length} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
