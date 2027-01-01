import { startTransition, useCallback, useMemo, useState } from 'react';
import { Bookmark, Check, Info, Play, Radio, SlidersHorizontal } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import { useBrowseViewMode } from '../hooks/useBrowseViewMode';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';
import { BreezyBrandLockup } from './BreezyBrandLogo';
import { ChannelArtwork } from './ChannelArtwork';
import { ChannelListRow, FavoriteHeartButton, ViewModeToggle } from './ChannelListRow';

interface HomeViewProps {
  layout: AdaptiveLayoutState;
  liveChannels: LiveChannel[];
  recentChannelIds: string[];
  favoriteIds: string[];
  isSyncingPlaylists: boolean;
  isSyncingEpg: boolean;
  epgMatchedCount: number;
  onToggleFavorite: (id: string, label: string) => void;
  onOpenDetail: (id: string) => void;
  onWatchLive: (channel: LiveChannel) => void;
  onOpenLiveGuide: (channel?: LiveChannel) => void;
  onOpenSourcesSettings: () => void;
}

export function HomeView({
  layout,
  liveChannels,
  recentChannelIds,
  favoriteIds,
  isSyncingPlaylists,
  isSyncingEpg,
  epgMatchedCount,
  onToggleFavorite,
  onOpenDetail,
  onWatchLive,
  onOpenLiveGuide,
  onOpenSourcesSettings,
}: HomeViewProps) {
  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  const { viewMode, setViewMode } = useBrowseViewMode();
  const handlePreviewChannel = useCallback((id: string) => {
    startTransition(() => {
      setSelectedHeroId((prev) => (prev === id ? prev : id));
    });
  }, []);

  const channelById = useMemo(
    () => new Map(liveChannels.map((ch) => [ch.id, ch])),
    [liveChannels]
  );

  const heroChannel = useMemo(() => {
    if (selectedHeroId) {
      const found = channelById.get(selectedHeroId);
      if (found) return found;
    }
    return liveChannels[0] ?? null;
  }, [channelById, liveChannels, selectedHeroId]);

  const recentChannels = useMemo(
    () =>
      recentChannelIds
        .map((id) => channelById.get(id))
        .filter((ch): ch is LiveChannel => Boolean(ch))
        .slice(0, 8),
    [channelById, recentChannelIds]
  );

  const liveNowRow = useMemo(() => liveChannels.slice(0, 12), [liveChannels]);

  const movieChannels = useMemo(
    () => liveChannels.filter((c) => c.category === 'Movies').slice(0, 12),
    [liveChannels]
  );

  const newsSportsRow = useMemo(
    () =>
      liveChannels
        .filter((c) => c.category === 'News' || c.category === 'Sports')
        .slice(0, 12),
    [liveChannels]
  );

  const entertainmentKidsRow = useMemo(
    () =>
      liveChannels
        .filter(
          (c) =>
            c.category === 'Entertainment' ||
            c.category === 'Documentaries' ||
            c.category === 'Kids'
        )
        .slice(0, 12),
    [liveChannels]
  );

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const isHeroSaved = heroChannel ? favoriteSet.has(heroChannel.id) : false;

  // Responsive card grid columns derived dynamically from Material 3 Window Size Class
  const rowCols = Math.max(1, Math.min(layout.cardColumns, 4));
  const compactScroll = layout.useBottomNav;

  if (!heroChannel) {
    return (
      <div className="flex flex-1 min-w-0 flex-col gap-8">
        {!layout.useBottomNav && (
          <header className="flex items-center justify-between gap-4">
            <BreezyBrandLockup size="md" />
          </header>
        )}

        {isSyncingPlaylists ? (
          <div className="flex flex-col gap-6" aria-label="Loading live channels">
            <div className="h-[300px] animate-pulse rounded-3xl border border-outline bg-surface-container sm:h-[360px]" />
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="aspect-video animate-pulse rounded-2xl border border-outline bg-surface-container"
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-5 rounded-3xl border border-outline bg-surface-container p-10 text-center">
            <Radio className="h-10 w-10 text-primary" aria-hidden="true" />
            <h1 className="font-headline text-2xl font-bold text-on-surface">
              Connect Live TV Sources
            </h1>
            <p className="max-w-md font-body text-base text-on-surface-variant">
              Enable built-in verified playlists or add your own M3U, Xtream Codes, or HDHomeRun
              tuner to start watching live channels.
            </p>
            <button
              type="button"
              data-default-focus="true"
              onClick={onOpenSourcesSettings}
              className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-primary px-7 py-3 font-body text-base font-semibold text-on-primary shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
            >
              <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
              <span>Open Sources &amp; EPG</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  const isTv = layout.isTvMode;

  return (
    <div className={isTv ? 'flex flex-1 min-w-0 flex-col gap-6' : 'flex flex-1 min-w-0 flex-col gap-8 lg:gap-11'}>
      {/* Desktop / Tablet / TV Header with Breezy TV Brand Identity */}
      {!layout.useBottomNav && (
        <header className="flex flex-wrap items-center justify-between gap-4">
          <BreezyBrandLockup size={isTv ? 'sm' : 'md'} />
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-body text-sm font-medium text-on-surface-variant tabular-nums">
              {isSyncingPlaylists
                ? `Loading playlists · ${liveChannels.length} channels ready`
                : isSyncingEpg
                  ? `${liveChannels.length} live channels · Syncing TV guide...`
                  : `${liveChannels.length} live channels · ${epgMatchedCount} EPG synced`}
            </span>
            <ViewModeToggle mode={viewMode} onChange={setViewMode} compact />
            <button
              type="button"
              onClick={onOpenSourcesSettings}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-full border border-outline bg-surface-container px-4 font-label text-sm font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isTv ? 'min-h-[2.3rem] py-1.5' : 'min-h-[40px] py-2'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Sources</span>
            </button>
          </div>
        </header>
      )}
      {layout.useBottomNav && (
        <div className="flex items-center justify-between gap-3">
          <span className="font-body text-xs font-medium text-on-surface-variant tabular-nums">
            {liveChannels.length} live channels
          </span>
          <ViewModeToggle mode={viewMode} onChange={setViewMode} compact />
        </div>
      )}

      {/* 1. Featured Live Broadcast Hero Showcase */}
      <section
        aria-label="Featured Live Broadcast"
        className={`grid overflow-hidden rounded-3xl border border-outline bg-surface-container/90 shadow-2xl backdrop-blur-xl ${
          isTv ? 'grid-cols-12' : 'grid-cols-1 lg:grid-cols-12'
        }`}
      >
        <div
          className={`flex flex-col justify-between ${
            isTv
              ? 'col-span-7 min-h-[15.5rem] gap-3.5 p-5'
              : 'gap-5 p-6 sm:p-8 lg:col-span-7 lg:min-h-[300px] lg:p-10'
          }`}
        >
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-2 rounded-full border border-outline bg-surface-container-high px-3.5 py-1">
                <span className="h-2.5 w-2.5 rounded-full bg-live" aria-hidden="true" />
                <span className="font-label text-xs font-bold tracking-wider text-on-surface uppercase">
                  Live Now
                </span>
              </span>
              <span className="font-label text-sm font-semibold text-primary tabular-nums sm:text-base">
                CH {heroChannel.number} · {heroChannel.name}
              </span>
              <span className="font-body text-sm text-on-surface-variant">
                {heroChannel.category}
              </span>
            </div>

            <h1
              className={`line-clamp-2 font-display font-bold leading-[1.08] tracking-[-0.02em] text-on-surface text-balance ${
                isTv
                  ? 'text-[2.1rem]'
                  : 'text-[28px] sm:text-[38px] lg:text-[46px]'
              }`}
            >
              {heroChannel.currentShow}
            </h1>

            <p
              className={`max-w-2xl font-body leading-relaxed text-on-surface-variant text-pretty ${
                isTv ? 'line-clamp-2 min-h-[2.9rem] text-[0.95rem]' : 'line-clamp-2 min-h-[3.2rem] text-base sm:text-lg'
              }`}
            >
              {heroChannel.description}
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex min-h-[1.25rem] items-center gap-3">
              {heroChannel.hasEpg && heroChannel.progress > 0 && (
                <>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-container-high">
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-200"
                      style={{ width: `${heroChannel.progress}%` }}
                    />
                  </div>
                  <span className="font-label text-xs font-semibold text-primary tabular-nums">
                    {heroChannel.timeLeft}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-default-focus="true"
                onClick={() => onWatchLive(heroChannel)}
                className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-primary font-body font-semibold text-on-primary shadow-xl transition-transform duration-150 hover:scale-[1.03] focus:scale-[1.03] focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 whitespace-nowrap ${
                  isTv
                    ? 'min-h-[2.6rem] px-5 py-2 text-[0.95rem]'
                    : 'min-h-[48px] px-7 py-3 text-base sm:px-8 sm:text-lg'
                }`}
              >
                <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                <span>Watch Live</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenDetail(heroChannel.id)}
                className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-outline bg-secondary/85 font-body font-semibold text-on-secondary transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                  isTv
                    ? 'min-h-[2.6rem] px-4 py-2 text-[0.95rem]'
                    : 'min-h-[48px] px-6 py-3 text-base'
                }`}
              >
                <Info className="h-5 w-5" aria-hidden="true" />
                <span>Guide &amp; Details</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleFavorite(heroChannel.id, heroChannel.name)}
                aria-pressed={isHeroSaved}
                className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border font-body font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                  isTv
                    ? 'min-h-[2.6rem] px-4 py-2 text-[0.95rem]'
                    : 'min-h-[48px] px-5 py-3 text-base'
                } ${
                  isHeroSaved
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-outline bg-surface-container-low text-on-surface hover:border-primary'
                }`}
              >
                {isHeroSaved ? (
                  <Check className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Bookmark className="h-5 w-5" aria-hidden="true" />
                )}
                <span>{isHeroSaved ? 'In My List' : 'My List'}</span>
              </button>
            </div>
          </div>
        </div>

        <div
          className={`relative border-outline ${
            isTv
              ? 'col-span-5 min-h-[14rem] border-l'
              : 'min-h-[200px] border-t lg:col-span-5 lg:min-h-[300px] lg:border-t-0 lg:border-l'
          }`}
        >
          <ChannelArtwork
            channel={heroChannel}
            variant="hero"
            showLiveBadge
            showSourceBadge
          />
        </div>
      </section>

      {/* 2. Recently Watched Row */}
      {recentChannels.length > 0 && (
        <section aria-labelledby="recent-heading" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <h2
              id="recent-heading"
              className="font-headline text-[22px] font-bold text-on-surface sm:text-[26px]"
            >
              Recently Watched
            </h2>
          </div>

          {viewMode === 'list' ? (
            <div className="flex flex-col gap-2.5">
              {recentChannels.map((ch) => (
                <ChannelListRow
                  key={`recent-list-${ch.id}`}
                  channel={ch}
                  isSelected={ch.id === heroChannel.id}
                  isFavorite={favoriteSet.has(ch.id)}
                  onPrimaryClick={() => onWatchLive(ch)}
                  onFocusItem={() => handlePreviewChannel(ch.id)}
                  onMouseEnterItem={() => handlePreviewChannel(ch.id)}
                  onToggleFavorite={() => onToggleFavorite(ch.id, ch.name)}
                  onOpenDetail={() => onOpenDetail(ch.id)}
                />
              ))}
            </div>
          ) : (
            <div
              className={
                compactScroll
                  ? 'flex gap-4 overflow-x-auto pb-2'
                  : 'grid items-stretch gap-5'
              }
              style={
                compactScroll
                  ? undefined
                  : { gridTemplateColumns: `repeat(${rowCols}, minmax(0, 1fr))` }
              }
            >
              {recentChannels.map((ch) => (
                <div
                  key={`recent-${ch.id}`}
                  className={`cv-auto-card tv-card group relative flex flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container transition-transform duration-150 hover:scale-[1.03] hover:border-primary focus-within:border-primary ${
                    compactScroll ? 'w-[240px] shrink-0' : 'h-full'
                  }`}
                >
                  <button
                    type="button"
                    onFocus={() => handlePreviewChannel(ch.id)}
                    onMouseEnter={() => handlePreviewChannel(ch.id)}
                    onClick={() => onWatchLive(ch)}
                    className="flex h-full w-full cursor-pointer flex-col text-left focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary"
                  >
                    <div className="aspect-video w-full">
                      <ChannelArtwork channel={ch} showLiveBadge showSourceBadge />
                    </div>
                    <div className="flex flex-col gap-1 p-3.5 sm:p-4">
                      <div className="flex items-center justify-between gap-2 font-label text-xs font-semibold text-primary tabular-nums">
                        <span>CH {ch.number}</span>
                        <span>{ch.timeLeft}</span>
                      </div>
                      <span className="truncate font-headline text-base font-semibold text-on-surface sm:text-lg">
                        {ch.name}
                      </span>
                      <span className="truncate font-body text-xs text-on-surface-variant sm:text-sm">
                        {ch.currentShow}
                      </span>
                    </div>
                  </button>
                  <FavoriteHeartButton
                    overlay
                    isFavorite={favoriteSet.has(ch.id)}
                    channelName={ch.name}
                    onFocus={() => handlePreviewChannel(ch.id)}
                    onToggle={() => onToggleFavorite(ch.id, ch.name)}
                    className="absolute top-2.5 right-2.5 z-30"
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. Live Now · Top Guide-Synced Channels */}
      <section aria-labelledby="live-now-heading" className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <h2
            id="live-now-heading"
            className="font-headline text-[22px] font-bold text-on-surface sm:text-[26px]"
          >
            Live Now
          </h2>
          <button
            type="button"
            onClick={() => onOpenLiveGuide(heroChannel)}
            className="min-h-[40px] cursor-pointer rounded-full px-3 font-label text-sm font-semibold text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Full TV Guide ({liveChannels.length})
          </button>
        </div>

        {viewMode === 'list' ? (
          <div className="flex flex-col gap-2.5">
            {liveNowRow.map((ch) => (
              <ChannelListRow
                key={`live-list-${ch.id}`}
                channel={ch}
                isSelected={ch.id === heroChannel.id}
                isFavorite={favoriteSet.has(ch.id)}
                onPrimaryClick={() => onWatchLive(ch)}
                onFocusItem={() => handlePreviewChannel(ch.id)}
                onMouseEnterItem={() => handlePreviewChannel(ch.id)}
                onToggleFavorite={() => onToggleFavorite(ch.id, ch.name)}
                onOpenDetail={() => onOpenDetail(ch.id)}
              />
            ))}
          </div>
        ) : (
          <div
            className={
              compactScroll ? 'flex gap-4 overflow-x-auto pb-2' : 'grid items-stretch gap-5'
            }
            style={
              compactScroll
                ? undefined
                : { gridTemplateColumns: `repeat(${rowCols}, minmax(0, 1fr))` }
            }
          >
            {liveNowRow.map((ch, idx) => (
              <div
                key={ch.id}
                className={`cv-auto-card tv-card group relative flex flex-col overflow-hidden rounded-2xl bg-surface-container transition-transform duration-150 focus-within:border-primary ${
                  compactScroll ? 'w-[248px] shrink-0' : 'h-full'
                } ${
                  idx === 0 && ch.id === heroChannel.id
                    ? 'border border-primary/70'
                    : 'border border-outline hover:scale-[1.03] hover:border-primary'
                }`}
              >
                <button
                  type="button"
                  onFocus={() => handlePreviewChannel(ch.id)}
                  onMouseEnter={() => handlePreviewChannel(ch.id)}
                  onClick={() => onWatchLive(ch)}
                  className="flex h-full w-full cursor-pointer flex-col text-left focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary"
                >
                  <div className="relative aspect-video w-full">
                    <ChannelArtwork channel={ch} showLiveBadge showSourceBadge />
                    {ch.hasEpg && ch.progress > 0 && (
                      <div className="absolute inset-x-0 bottom-0 z-20 h-1 bg-black/60">
                        <div
                          className="h-full bg-primary"
                          style={{ width: `${ch.progress}%` }}
                        />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-1 p-3.5 sm:p-4">
                    <div className="flex items-center justify-between gap-2 font-label text-xs font-semibold text-primary tabular-nums">
                      <span>CH {ch.number}</span>
                      <span>{ch.category}</span>
                    </div>
                    <span className="truncate font-headline text-base font-semibold text-on-surface sm:text-lg">
                      {ch.name}
                    </span>
                    <span className="truncate font-body text-xs text-on-surface-variant sm:text-sm">
                      {ch.currentShow}
                    </span>
                  </div>
                </button>
                <FavoriteHeartButton
                  overlay
                  isFavorite={favoriteSet.has(ch.id)}
                  channelName={ch.name}
                  onFocus={() => handlePreviewChannel(ch.id)}
                  onToggle={() => onToggleFavorite(ch.id, ch.name)}
                  className="absolute top-2.5 right-2.5 z-30"
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. 24/7 Movies & Cinema Row */}
      {movieChannels.length > 0 && (
        <section aria-labelledby="movies-row-heading" className="flex flex-col gap-4">
          <h2
            id="movies-row-heading"
            className="font-headline text-[22px] font-bold text-on-surface sm:text-[26px]"
          >
            24/7 Movies &amp; Cinema
          </h2>
          {viewMode === 'list' ? (
            <div className="flex flex-col gap-2.5">
              {movieChannels.map((ch) => (
                <ChannelListRow
                  key={`mv-list-${ch.id}`}
                  channel={ch}
                  isSelected={ch.id === heroChannel.id}
                  isFavorite={favoriteSet.has(ch.id)}
                  onPrimaryClick={() => onWatchLive(ch)}
                  onFocusItem={() => handlePreviewChannel(ch.id)}
                  onMouseEnterItem={() => handlePreviewChannel(ch.id)}
                  onToggleFavorite={() => onToggleFavorite(ch.id, ch.name)}
                  onOpenDetail={() => onOpenDetail(ch.id)}
                />
              ))}
            </div>
          ) : (
            <div
              className={
                compactScroll ? 'flex gap-4 overflow-x-auto pb-2' : 'grid items-stretch gap-5'
              }
              style={
                compactScroll
                  ? undefined
                  : { gridTemplateColumns: `repeat(${rowCols}, minmax(0, 1fr))` }
              }
            >
              {movieChannels.map((ch) => (
                <div
                  key={`mv-${ch.id}`}
                  className={`cv-auto-card tv-card group relative flex flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container transition-transform duration-150 hover:scale-[1.03] hover:border-primary focus-within:border-primary ${
                    compactScroll ? 'w-[240px] shrink-0' : 'h-full'
                  }`}
                >
                  <button
                    type="button"
                    onFocus={() => handlePreviewChannel(ch.id)}
                    onMouseEnter={() => handlePreviewChannel(ch.id)}
                    onClick={() => onOpenDetail(ch.id)}
                    className="flex h-full w-full cursor-pointer flex-col text-left focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary"
                  >
                    <div className="aspect-video w-full">
                      <ChannelArtwork channel={ch} showSourceBadge />
                    </div>
                    <div className="flex flex-col gap-1 p-3.5 sm:p-4">
                      <span className="truncate font-headline text-base font-semibold text-on-surface sm:text-lg">
                        {ch.name}
                      </span>
                      <span className="truncate font-body text-xs text-on-surface-variant sm:text-sm">
                        {ch.currentShow}
                      </span>
                    </div>
                  </button>
                  <FavoriteHeartButton
                    overlay
                    isFavorite={favoriteSet.has(ch.id)}
                    channelName={ch.name}
                    onFocus={() => handlePreviewChannel(ch.id)}
                    onToggle={() => onToggleFavorite(ch.id, ch.name)}
                    className="absolute top-2.5 right-2.5 z-30"
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 5. Live News & Sports Row */}
      {newsSportsRow.length > 0 && (
        <section aria-labelledby="news-sports-heading" className="flex flex-col gap-4">
          <h2
            id="news-sports-heading"
            className="font-headline text-[22px] font-bold text-on-surface sm:text-[26px]"
          >
            Live News &amp; Sports
          </h2>
          {viewMode === 'list' ? (
            <div className="flex flex-col gap-2.5">
              {newsSportsRow.map((ch) => (
                <ChannelListRow
                  key={`ns-list-${ch.id}`}
                  channel={ch}
                  isSelected={ch.id === heroChannel.id}
                  isFavorite={favoriteSet.has(ch.id)}
                  onPrimaryClick={() => onWatchLive(ch)}
                  onFocusItem={() => handlePreviewChannel(ch.id)}
                  onMouseEnterItem={() => handlePreviewChannel(ch.id)}
                  onToggleFavorite={() => onToggleFavorite(ch.id, ch.name)}
                  onOpenDetail={() => onOpenDetail(ch.id)}
                />
              ))}
            </div>
          ) : (
            <div
              className={
                compactScroll ? 'flex gap-4 overflow-x-auto pb-2' : 'grid items-stretch gap-5'
              }
              style={
                compactScroll
                  ? undefined
                  : { gridTemplateColumns: `repeat(${rowCols}, minmax(0, 1fr))` }
              }
            >
              {newsSportsRow.map((ch) => (
                <div
                  key={`ns-${ch.id}`}
                  className={`cv-auto-card tv-card group relative flex flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container transition-transform duration-150 hover:scale-[1.03] hover:border-primary focus-within:border-primary ${
                    compactScroll ? 'w-[240px] shrink-0' : 'h-full'
                  }`}
                >
                  <button
                    type="button"
                    onFocus={() => handlePreviewChannel(ch.id)}
                    onMouseEnter={() => handlePreviewChannel(ch.id)}
                    onClick={() => onWatchLive(ch)}
                    className="flex h-full w-full cursor-pointer flex-col text-left focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary"
                  >
                    <div className="aspect-video w-full">
                      <ChannelArtwork channel={ch} showLiveBadge showSourceBadge />
                    </div>
                    <div className="flex flex-col gap-1 p-3.5 sm:p-4">
                      <span className="font-label text-xs font-semibold text-primary">
                        {ch.category} · CH {ch.number}
                      </span>
                      <span className="truncate font-headline text-base font-semibold text-on-surface sm:text-lg">
                        {ch.name}
                      </span>
                      <span className="truncate font-body text-xs text-on-surface-variant sm:text-sm">
                        {ch.currentShow}
                      </span>
                    </div>
                  </button>
                  <FavoriteHeartButton
                    overlay
                    isFavorite={favoriteSet.has(ch.id)}
                    channelName={ch.name}
                    onFocus={() => handlePreviewChannel(ch.id)}
                    onToggle={() => onToggleFavorite(ch.id, ch.name)}
                    className="absolute top-2.5 right-2.5 z-30"
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 6. Entertainment, Documentaries & Kids Row */}
      {entertainmentKidsRow.length > 0 && (
        <section aria-labelledby="ent-kids-heading" className="flex flex-col gap-4">
          <h2
            id="ent-kids-heading"
            className="font-headline text-[22px] font-bold text-on-surface sm:text-[26px]"
          >
            Shows, Documentaries &amp; Family
          </h2>
          {viewMode === 'list' ? (
            <div className="flex flex-col gap-2.5">
              {entertainmentKidsRow.map((ch) => (
                <ChannelListRow
                  key={`ek-list-${ch.id}`}
                  channel={ch}
                  isSelected={ch.id === heroChannel.id}
                  isFavorite={favoriteSet.has(ch.id)}
                  onPrimaryClick={() => onWatchLive(ch)}
                  onFocusItem={() => handlePreviewChannel(ch.id)}
                  onMouseEnterItem={() => handlePreviewChannel(ch.id)}
                  onToggleFavorite={() => onToggleFavorite(ch.id, ch.name)}
                  onOpenDetail={() => onOpenDetail(ch.id)}
                />
              ))}
            </div>
          ) : (
            <div
              className={
                compactScroll ? 'flex gap-4 overflow-x-auto pb-2' : 'grid items-stretch gap-5'
              }
              style={
                compactScroll
                  ? undefined
                  : { gridTemplateColumns: `repeat(${rowCols}, minmax(0, 1fr))` }
              }
            >
              {entertainmentKidsRow.map((ch) => (
                <div
                  key={`ek-${ch.id}`}
                  className={`cv-auto-card tv-card group relative flex flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container transition-transform duration-150 hover:scale-[1.03] hover:border-primary focus-within:border-primary ${
                    compactScroll ? 'w-[240px] shrink-0' : 'h-full'
                  }`}
                >
                  <button
                    type="button"
                    onFocus={() => handlePreviewChannel(ch.id)}
                    onMouseEnter={() => handlePreviewChannel(ch.id)}
                    onClick={() => onOpenDetail(ch.id)}
                    className="flex h-full w-full cursor-pointer flex-col text-left focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary"
                  >
                    <div className="aspect-video w-full">
                      <ChannelArtwork channel={ch} showSourceBadge />
                    </div>
                    <div className="flex flex-col gap-1 p-3.5 sm:p-4">
                      <span className="font-label text-xs font-semibold text-primary">
                        {ch.category} · CH {ch.number}
                      </span>
                      <span className="truncate font-headline text-base font-semibold text-on-surface sm:text-lg">
                        {ch.name}
                      </span>
                      <span className="truncate font-body text-xs text-on-surface-variant sm:text-sm">
                        {ch.currentShow}
                      </span>
                    </div>
                  </button>
                  <FavoriteHeartButton
                    overlay
                    isFavorite={favoriteSet.has(ch.id)}
                    channelName={ch.name}
                    onFocus={() => handlePreviewChannel(ch.id)}
                    onToggle={() => onToggleFavorite(ch.id, ch.name)}
                    className="absolute top-2.5 right-2.5 z-30"
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
