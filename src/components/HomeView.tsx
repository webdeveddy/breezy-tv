import { useMemo, useState } from 'react';
import { Check, Play, Plus } from 'lucide-react';
import {
  CONTINUE_WATCHING_IDS,
  LIVE_CHANNELS,
  TRENDING_IDS,
  getMediaById,
  type LiveChannel,
  type MediaTitle,
} from '../data/catalog';
import {
  formatRemainingTime,
  type WatchProgressMap,
} from '../services/playbackStore';
import { BreezyBrandLockup } from './BreezyBrandLogo';
import { TvImage } from './TvImage';
import { VirtualRow } from './VirtualRow';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';

interface HomeViewProps {
  layout: AdaptiveLayoutState;
  favoriteIds: string[];
  watchProgress: WatchProgressMap;
  onToggleFavorite: (id: string, label: string) => void;
  onOpenDetail: (id: string) => void;
  onPlayMedia: (item: MediaTitle) => void;
  onTuneChannel: (channel: LiveChannel) => void;
  onBackdropChange: (backdropUrl: string) => void;
}

export function HomeView({
  layout,
  favoriteIds,
  watchProgress,
  onToggleFavorite,
  onOpenDetail,
  onPlayMedia,
  onTuneChannel,
  onBackdropChange,
}: HomeViewProps) {
  const defaultHero = getMediaById('solaris-drift')!;
  const [heroItem, setHeroItem] = useState<MediaTitle>(defaultHero);
  const [focusedCwId, setFocusedCwId] = useState<string>('neon-harbor');

  const selectHero = (item: MediaTitle) => {
    setHeroItem(item);
    onBackdropChange(item.backdrop);
  };

  // Build Continue Watching dynamically from persistent watchProgress (auto-removes >92% completed)
  const continueWatching = useMemo(() => {
    const activeIds = new Set<string>();
    const entries: { item: MediaTitle; progress: number; timeLeft: string; updatedAt: number }[] =
      [];

    for (const entry of Object.values(watchProgress)) {
      if (activeIds.has(entry.mediaId)) continue;
      const media = getMediaById(entry.mediaId);
      if (!media) continue;
      activeIds.add(entry.mediaId);
      entries.push({
        item: media,
        progress: entry.percent,
        timeLeft: formatRemainingTime(entry.positionSec, entry.durationSec),
        updatedAt: entry.updatedAt,
      });
    }

    if (entries.length === 0) {
      return CONTINUE_WATCHING_IDS.map((id) => getMediaById(id))
        .filter((item): item is MediaTitle => Boolean(item))
        .map((item) => ({
          item,
          progress: item.continueWatching?.progress ?? 40,
          timeLeft: item.continueWatching?.timeLeft ?? '25m left',
          updatedAt: 0,
        }));
    }

    return entries.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4);
  }, [watchProgress]);

  const trending = useMemo(
    () =>
      TRENDING_IDS.map((id) => getMediaById(id)).filter(
        (item): item is MediaTitle => Boolean(item)
      ),
    []
  );

  const isHeroSaved = favoriteIds.includes(heroItem.id);

  return (
    <div className="relative flex flex-1 min-w-0 flex-col justify-between gap-8">
      {/* Brand Header (hidden on Compact phones where MobileTopBar displays it) */}
      {!layout.useBottomNav && (
        <header className="flex items-center justify-between gap-6">
          <BreezyBrandLockup size="md" />
        </header>
      )}

      {/* Upper Full-Bleed Hero Showcase */}
      <section
        aria-label="Featured Title"
        className="relative flex max-w-3xl flex-col justify-end gap-4 pt-1 pb-2 lg:min-h-[310px]"
      >
        <div className="flex items-center gap-3">
          <span className="font-label text-sm font-semibold tracking-[0.08em] text-primary">
            {heroItem.kicker}
          </span>
        </div>

        <h1 className="font-display text-[36px] font-bold leading-[1.1] tracking-tight text-on-surface text-balance sm:text-[48px] lg:text-[64px]">
          {heroItem.title}
        </h1>

        {/* 1-Line Clean Metadata Bar */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 font-label text-base font-semibold text-on-surface-variant tabular-nums lg:text-[20px]">
          <span>{heroItem.year}</span>
          <span aria-hidden="true">·</span>
          <span>{heroItem.rating}</span>
          <span aria-hidden="true">·</span>
          <span>{heroItem.duration}</span>
          <span aria-hidden="true">·</span>
          <span className="text-accent-teal">{heroItem.quality}</span>
        </div>

        {/* 2-Line Synopsis */}
        <p className="line-clamp-2 max-w-2xl font-body text-[18px] leading-relaxed text-on-surface-variant text-pretty lg:text-[21px]">
          {heroItem.synopsis}
        </p>

        {/* Hero Pill CTAs */}
        <div className="flex flex-wrap items-center gap-4 pt-2">
          <button
            type="button"
            onClick={() => onOpenDetail(heroItem.id)}
            className="inline-flex cursor-pointer items-center justify-center gap-3 rounded-full bg-primary px-8 py-3.5 font-body text-[20px] font-semibold text-on-primary shadow-xl transition-transform duration-150 ease-[cubic-bezier(0.2,0,0,1)] hover:scale-105 focus:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 whitespace-nowrap"
          >
            <Play className="h-6 w-6 fill-current" aria-hidden="true" />
            <span>Play Now</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(heroItem.id, heroItem.title)}
            aria-pressed={isHeroSaved}
            className={`inline-flex cursor-pointer items-center justify-center gap-3 rounded-full border px-8 py-3.5 font-body text-[20px] font-semibold backdrop-blur-md transition-transform duration-150 ease-[cubic-bezier(0.2,0,0,1)] hover:scale-105 focus:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
              isHeroSaved
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-outline bg-secondary/85 text-on-secondary'
            }`}
          >
            {isHeroSaved ? (
              <Check className="h-6 w-6" aria-hidden="true" />
            ) : (
              <Plus className="h-6 w-6" aria-hidden="true" />
            )}
            <span>{isHeroSaved ? 'In My List' : 'My List'}</span>
          </button>
        </div>
      </section>

      {/* Horizontal Content Rows */}
      <div className="flex flex-col gap-10">
        {/* Row 1: Continue Watching */}
        <section aria-labelledby="row-continue-watching" className="flex flex-col gap-4">
          <h2
            id="row-continue-watching"
            className="font-headline text-[26px] font-bold tracking-tight text-on-surface lg:text-[32px]"
          >
            Continue Watching
          </h2>

          <VirtualRow
            items={continueWatching}
            itemWidthPx={320}
            className="grid items-start gap-5 pt-1"
            style={{
              gridTemplateColumns: `repeat(${layout.cardColumns}, minmax(0, 1fr))`,
            }}
            getKey={(entry) => entry.item.id}
            renderItem={({ item, progress, timeLeft }) => {
              const isHighlighted = focusedCwId === item.id;
              return (
                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    onFocus={() => {
                      setFocusedCwId(item.id);
                      selectHero(item);
                    }}
                    onMouseEnter={() => {
                      setFocusedCwId(item.id);
                      selectHero(item);
                    }}
                    onClick={() => onPlayMedia(item)}
                    className={`group relative block aspect-video w-full cursor-pointer overflow-hidden rounded-2xl bg-surface-container text-left transition-transform duration-150 ease-[cubic-bezier(0.2,0,0,1)] focus:scale-[1.06] focus:outline-none focus:ring-[3px] focus:ring-primary ${
                      isHighlighted
                        ? 'scale-[1.04] ring-[3px] ring-primary tv-focus-card'
                        : 'border border-outline hover:scale-[1.05] hover:ring-[3px] hover:ring-primary'
                    }`}
                  >
                    <TvImage
                      src={item.cardImage}
                      alt={item.title}
                      width={480}
                      height={270}
                      priority="high"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-1.5 bg-surface-container-high/90">
                      <div className="h-full bg-primary" style={{ width: `${progress}%` }} />
                    </div>
                  </button>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span
                      className={`truncate font-headline text-[20px] font-semibold transition-colors ${
                        isHighlighted ? 'text-on-surface' : 'text-on-surface-variant'
                      }`}
                    >
                      {item.title}
                    </span>
                    <span
                      className={`shrink-0 font-body text-base font-medium tabular-nums ${
                        isHighlighted ? 'text-primary' : 'text-on-surface-variant'
                      }`}
                    >
                      {timeLeft}
                    </span>
                  </div>
                </div>
              );
            }}
          />
        </section>

        {/* Row 2: Trending Now (2:3 Poster Cards) */}
        <section aria-labelledby="row-trending-now" className="flex flex-col gap-4">
          <h2
            id="row-trending-now"
            className="font-headline text-[26px] font-bold tracking-tight text-on-surface lg:text-[32px]"
          >
            Trending Now
          </h2>

          <VirtualRow
            items={trending}
            itemWidthPx={210}
            className="grid gap-4 sm:gap-5"
            style={{
              gridTemplateColumns: `repeat(${layout.posterColumns}, minmax(0, 1fr))`,
            }}
            getKey={(item) => item.id}
            renderItem={(item) => (
              <button
                type="button"
                onFocus={() => selectHero(item)}
                onMouseEnter={() => selectHero(item)}
                onClick={() => onOpenDetail(item.id)}
                className="group flex w-full cursor-pointer flex-col gap-2.5 text-left focus:outline-none"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-2xl border border-outline bg-surface-container transition-transform duration-150 ease-[cubic-bezier(0.2,0,0,1)] group-hover:scale-[1.06] group-hover:ring-[3px] group-hover:ring-primary group-focus:scale-[1.06] group-focus:ring-[3px] group-focus:ring-primary group-focus:tv-focus-card">
                  <TvImage
                    src={item.posterImage}
                    alt={item.title}
                    width={300}
                    height={450}
                    priority="low"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-3 pt-10">
                    <span className="block truncate font-headline text-base font-semibold text-on-surface">
                      {item.title}
                    </span>
                    <span className="block truncate font-body text-xs text-on-surface-variant">
                      {item.subGenreLabel} · {item.quality}
                    </span>
                  </div>
                </div>
              </button>
            )}
          />
        </section>

        {/* Row 3: Live Channels */}
        <section aria-labelledby="row-live-channels" className="flex flex-col gap-4">
          <h2
            id="row-live-channels"
            className="font-headline text-[26px] font-bold tracking-tight text-on-surface lg:text-[32px]"
          >
            Live Channels
          </h2>
          <div
            className="grid gap-4 sm:gap-5"
            style={{
              gridTemplateColumns: `repeat(${layout.cardColumns}, minmax(0, 1fr))`,
            }}
          >
            {LIVE_CHANNELS.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onTuneChannel(ch)}
                className="group flex cursor-pointer flex-col gap-3 rounded-2xl border border-outline bg-surface-container p-5 text-left transition-transform duration-150 ease-[cubic-bezier(0.2,0,0,1)] hover:scale-[1.04] hover:ring-[3px] hover:ring-primary focus:scale-[1.04] focus:outline-none focus:ring-[3px] focus:ring-primary focus:tv-focus-card"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-outline bg-surface-container-high font-headline text-base font-bold text-primary">
                      {ch.code}
                    </span>
                    <span className="truncate font-headline text-[20px] font-semibold text-on-surface">
                      {ch.name}
                    </span>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 font-label text-xs font-semibold tracking-wide text-on-surface">
                    <span className="h-2.5 w-2.5 rounded-full bg-live" aria-hidden="true" />
                    LIVE
                  </span>
                </div>
                <span className="truncate font-body text-base text-on-surface-variant">
                  {ch.currentShow}
                </span>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${ch.progress}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
