import { useMemo, useState } from 'react';
import { Bookmark, Play, Radio, Trash2 } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import { useAutoLoadMore } from '../hooks/useAutoLoadMore';
import { useBrowseViewMode } from '../hooks/useBrowseViewMode';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';
import { ChannelArtwork } from './ChannelArtwork';
import { AutoLoadSentinel, ChannelListRow, ViewModeToggle } from './ChannelListRow';

interface FavoritesViewProps {
  layout: AdaptiveLayoutState;
  liveChannels: LiveChannel[];
  favoriteIds: string[];
  onRemoveFavorite: (id: string, label: string) => void;
  onOpenDetail: (id: string) => void;
  onWatchLive: (channel: LiveChannel) => void;
  onBrowseLive: () => void;
}

const TABS = ['All Saved', 'Movies', 'News', 'Sports', 'Entertainment', 'Kids', 'Documentaries'] as const;

export function FavoritesView({
  layout,
  liveChannels,
  favoriteIds,
  onRemoveFavorite,
  onOpenDetail,
  onWatchLive,
  onBrowseLive,
}: FavoritesViewProps) {
  const pageSize = layout.isLowRam ? 16 : 24;
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]>('All Saved');
  const { viewMode, setViewMode } = useBrowseViewMode();

  const savedChannels = useMemo(() => {
    const byId = new Map(liveChannels.map((c) => [c.id, c]));
    return favoriteIds
      .map((id) => byId.get(id))
      .filter((ch): ch is LiveChannel => Boolean(ch));
  }, [favoriteIds, liveChannels]);

  const visibleChannels = useMemo(() => {
    if (activeTab === 'All Saved') return savedChannels;
    return savedChannels.filter((c) => c.category === activeTab);
  }, [activeTab, savedChannels]);

  const {
    visibleLimit,
    hasMore,
    sentinelRef,
    handleItemFocusNearEnd,
  } = useAutoLoadMore({
    totalCount: visibleChannels.length,
    pageSize,
    resetKey: activeTab,
  });

  const renderedChannels = useMemo(
    () => visibleChannels.slice(0, visibleLimit),
    [visibleChannels, visibleLimit]
  );

  return (
    <div className="flex flex-1 min-w-0 flex-col gap-7">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-[30px] font-bold text-on-surface sm:text-[38px]">
            My Favorites
          </h1>
          <div className="flex items-center gap-3">
            <span className="font-body text-base font-medium text-on-surface-variant tabular-nums">
              {savedChannels.length} {savedChannels.length === 1 ? 'saved channel' : 'saved channels'}
            </span>
            <ViewModeToggle mode={viewMode} onChange={setViewMode} compact />
          </div>
        </div>

        <div role="tablist" aria-label="Filter Favorites" className="flex items-center gap-2 overflow-x-auto pb-1">
          {TABS.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab)}
                className={`min-h-[44px] shrink-0 cursor-pointer rounded-full px-5 py-2 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-base whitespace-nowrap ${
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
      </header>

      {visibleChannels.length === 0 ? (
        <section className="flex flex-col items-center justify-center gap-5 rounded-3xl border border-outline bg-surface-container p-12 text-center">
          <Bookmark className="h-10 w-10 text-primary" aria-hidden="true" />
          <div className="flex flex-col gap-1.5">
            <h2 className="font-headline text-2xl font-bold text-on-surface">
              {savedChannels.length === 0 ? 'Your List Is Empty' : `No Saved ${activeTab} Channels`}
            </h2>
            <p className="max-w-md font-body text-base text-on-surface-variant">
              {savedChannels.length === 0
                ? 'Save any live channel from Home, Movies, Series, or the Live TV Guide for instant one-click access.'
                : 'Switch back to All Saved or browse the Live TV Guide to add more channels.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {savedChannels.length > 0 && activeTab !== 'All Saved' && (
              <button
                type="button"
                onClick={() => setActiveTab('All Saved')}
                className="min-h-[48px] cursor-pointer rounded-full border border-outline bg-surface-container-low px-6 py-2.5 font-label text-sm font-semibold text-on-surface hover:border-primary"
              >
                Show All Saved
              </button>
            )}
            <button
              type="button"
              data-default-focus="true"
              onClick={onBrowseLive}
              className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-primary px-7 py-3 font-body text-base font-semibold text-on-primary shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
            >
              <Radio className="h-5 w-5" aria-hidden="true" />
              <span>Browse Live TV</span>
            </button>
          </div>
        </section>
      ) : viewMode === 'list' ? (
        <section aria-label="Saved Favorite Channels" className="flex flex-col gap-2.5">
          {renderedChannels.map((ch, idx) => (
            <ChannelListRow
              key={ch.id}
              channel={ch}
              defaultFocus={idx === 0}
              onPrimaryClick={() => onWatchLive(ch)}
              onFocusItem={() => handleItemFocusNearEnd(idx)}
              onOpenDetail={() => onOpenDetail(ch.id)}
              onRemove={() => onRemoveFavorite(ch.id, ch.name)}
              removeLabel={`Remove ${ch.name} from Favorites`}
            />
          ))}
          <AutoLoadSentinel
            sentinelRef={sentinelRef}
            hasMore={hasMore}
            shownCount={renderedChannels.length}
            totalCount={visibleChannels.length}
            label="saved channels"
          />
        </section>
      ) : (
        <>
          <section
            aria-label="Saved Favorite Channels"
            className="grid items-stretch gap-5"
            style={{
              gridTemplateColumns: `repeat(${Math.max(1, Math.min(layout.cardColumns, 4))}, minmax(0, 1fr))`,
            }}
          >
            {renderedChannels.map((ch, idx) => (
              <div
                key={ch.id}
                className="cv-auto-card flex h-full flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container transition-transform duration-150 hover:border-primary"
              >
                <button
                  type="button"
                  onClick={() => onOpenDetail(ch.id)}
                  onFocus={() => handleItemFocusNearEnd(idx)}
                  className="aspect-video w-full cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <ChannelArtwork channel={ch} showLiveBadge showSourceBadge />
                </button>

                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="flex flex-col gap-1">
                    <span className="font-label text-xs font-semibold text-primary tabular-nums">
                      CH {ch.number} · {ch.category}
                    </span>
                    <h2 className="truncate font-headline text-lg font-semibold text-on-surface">
                      {ch.name}
                    </h2>
                    <p className="truncate font-body text-sm text-on-surface-variant">
                      {ch.currentShow}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      data-default-focus={idx === 0 ? 'true' : undefined}
                      onClick={() => onWatchLive(ch)}
                      onFocus={() => handleItemFocusNearEnd(idx)}
                      className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-4 py-2 font-label text-sm font-semibold text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      <span>Watch Live</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onRemoveFavorite(ch.id, ch.name)}
                      onFocus={() => handleItemFocusNearEnd(idx)}
                      aria-label={`Remove ${ch.name} from Favorites`}
                      className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-outline bg-surface-container-low text-on-surface-variant transition-colors hover:border-live hover:text-live focus:outline-none focus-visible:ring-2 focus-visible:ring-live"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </section>
          <AutoLoadSentinel
            sentinelRef={sentinelRef}
            hasMore={hasMore}
            shownCount={renderedChannels.length}
            totalCount={visibleChannels.length}
            label="saved channels"
          />
        </>
      )}
    </div>
  );
}
