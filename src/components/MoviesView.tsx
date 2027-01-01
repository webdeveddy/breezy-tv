import { useMemo, useState } from 'react';
import { Bookmark, Check, Film, Play, SlidersHorizontal } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';
import { ChannelArtwork } from './ChannelArtwork';

interface MoviesViewProps {
  layout: AdaptiveLayoutState;
  liveChannels: LiveChannel[];
  favoriteIds: string[];
  isSyncingPlaylists: boolean;
  onToggleFavorite: (id: string, label: string) => void;
  onOpenDetail: (id: string) => void;
  onWatchLive: (channel: LiveChannel) => void;
  onOpenSourcesSettings: () => void;
}

const GENRES = [
  'All Movies',
  'Action & Thriller',
  'Comedy',
  'Sci-Fi & Horror',
  'Classics & Drama',
  'Western & Indie',
] as const;

function matchesMovieSubGenre(channel: LiveChannel, filter: (typeof GENRES)[number]): boolean {
  if (filter === 'All Movies') return true;
  const hay = `${channel.name} ${channel.groupTitle ?? ''} ${channel.currentShow} ${channel.description}`.toLowerCase();
  if (filter === 'Action & Thriller') return /\b(action|thriller|crime|spy|war|martial|chase|suspense)\b/.test(hay);
  if (filter === 'Comedy') return /\b(comedy|funny|laugh|romcom|sitcom|humor)\b/.test(hay);
  if (filter === 'Sci-Fi & Horror') return /\b(sci-fi|scifi|horror|terror|ghost|alien|monster|fantasy|supernatural)\b/.test(hay);
  if (filter === 'Classics & Drama') return /\b(classic|drama|retro|vintage|romance|hallmark|noir|golden)\b/.test(hay);
  if (filter === 'Western & Indie') return /\b(western|indie|cowboy|festival|arthouse|cinema)\b/.test(hay);
  return true;
}

export function MoviesView({
  layout,
  liveChannels,
  favoriteIds,
  isSyncingPlaylists,
  onToggleFavorite,
  onOpenDetail,
  onWatchLive,
  onOpenSourcesSettings,
}: MoviesViewProps) {
  const pageSize = layout.isLowRam ? 16 : 24;
  const [activeGenre, setActiveGenre] = useState<(typeof GENRES)[number]>('All Movies');
  const [visibleLimit, setVisibleLimit] = useState<number>(pageSize);

  const allMovieChannels = useMemo(
    () => liveChannels.filter((c) => c.category === 'Movies'),
    [liveChannels]
  );

  const filteredMovies = useMemo(
    () => allMovieChannels.filter((c) => matchesMovieSubGenre(c, activeGenre)),
    [activeGenre, allMovieChannels]
  );

  const renderedMovies = useMemo(
    () => filteredMovies.slice(0, visibleLimit),
    [filteredMovies, visibleLimit]
  );

  const featured = filteredMovies[0] ?? allMovieChannels[0] ?? null;
  const isSaved = featured ? favoriteIds.includes(featured.id) : false;

  if (!featured) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 rounded-3xl border border-outline bg-surface-container p-10 text-center">
        <Film className="h-10 w-10 text-primary" aria-hidden="true" />
        <h1 className="font-headline text-2xl font-bold text-on-surface">
          {isSyncingPlaylists ? 'Loading Movie Channels...' : 'No Movie Channels Enabled'}
        </h1>
        <p className="max-w-md font-body text-base text-on-surface-variant">
          {isSyncingPlaylists
            ? 'Fetching verified 24/7 cinema and FAST movie playlists.'
            : 'Enable Pluto TV, Plex, Samsung TV Plus, or iptv-org Movies under Sources & EPG.'}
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
      {/* 1. Featured 24/7 Movie Channel Banner */}
      <section
        aria-label="Featured Movie Channel"
        className="grid grid-cols-1 overflow-hidden rounded-3xl border border-outline bg-surface-container/90 shadow-2xl lg:grid-cols-12"
      >
        <div className="flex flex-col justify-between gap-5 p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5 font-label text-sm font-semibold text-primary">
              <span>24/7 CINEMA · CH {featured.number}</span>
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
              onClick={() => onToggleFavorite(featured.id, featured.name)}
              aria-pressed={isSaved}
              className={`inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full border px-6 py-3 font-body text-base font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                isSaved
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-outline bg-secondary/85 text-on-secondary'
              }`}
            >
              {isSaved ? (
                <Check className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Bookmark className="h-5 w-5" aria-hidden="true" />
              )}
              <span>{isSaved ? 'In My List' : 'Add to My List'}</span>
            </button>
          </div>
        </div>

        <div className="relative min-h-[200px] border-t border-outline lg:col-span-5 lg:min-h-[280px] lg:border-t-0 lg:border-l">
          <ChannelArtwork channel={featured} variant="hero" showLiveBadge showSourceBadge />
        </div>
      </section>

      {/* 2. Movie Sub-Genre Filters */}
      <section aria-label="Movie Genres" className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filter movie channels" className="flex flex-wrap items-center gap-2">
          {GENRES.map((genre) => {
            const active = activeGenre === genre;
            return (
              <button
                key={genre}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveGenre(genre);
                  setVisibleLimit(pageSize);
                }}
                className={`min-h-[44px] cursor-pointer rounded-full px-5 py-2 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-base whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'border border-outline bg-surface-container text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {genre}
              </button>
            );
          })}
        </div>

        <span className="font-body text-sm font-medium text-on-surface-variant tabular-nums">
          {filteredMovies.length} {filteredMovies.length === 1 ? 'channel' : 'channels'}
        </span>
      </section>

      {/* 3. Live Movie Channels Grid */}
      {renderedMovies.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-outline bg-surface-container p-10 text-center">
          <p className="font-body text-base text-on-surface-variant">
            No movie channels matched &ldquo;{activeGenre}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => setActiveGenre('All Movies')}
            className="min-h-[44px] cursor-pointer rounded-full bg-primary px-6 py-2.5 font-label text-sm font-semibold text-on-primary"
          >
            Show All Movies
          </button>
        </div>
      ) : (
        <>
          <section
            aria-label="Live Movie Channels"
            className="grid items-stretch gap-5"
            style={{
              gridTemplateColumns: `repeat(${Math.max(1, Math.min(layout.cardColumns, 4))}, minmax(0, 1fr))`,
            }}
          >
            {renderedMovies.map((ch) => (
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
                    CH {ch.number} · {ch.timeLeft}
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

          {filteredMovies.length > renderedMovies.length && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + pageSize)}
                className="min-h-[48px] cursor-pointer rounded-full border border-outline bg-surface-container px-8 py-3 font-label text-sm font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Load More Movie Channels ({filteredMovies.length - renderedMovies.length} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
