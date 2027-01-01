import { memo, useMemo, useState } from 'react';
import { Bookmark, Check, Film, Play, SlidersHorizontal } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import { useAutoLoadMore } from '../hooks/useAutoLoadMore';
import { useBrowseViewMode } from '../hooks/useBrowseViewMode';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';
import { ChannelArtwork } from './ChannelArtwork';
import {
  AutoLoadSentinel,
  ChannelListRow,
  FavoriteHeartButton,
  ViewModeToggle,
} from './ChannelListRow';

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
  'Action',
  'Thriller & Suspense',
  'Comedy',
  'Drama',
  'Horror',
  'Sci-Fi & Fantasy',
  'Romance',
  'Crime & Mystery',
  'Adventure & Family',
  'Animation & Anime',
  'Western',
  'War & History',
  'Documentary',
  'Classics & Retro',
  'Indie & Foreign',
  'Music & Musical',
] as const;

type MovieGenre = (typeof GENRES)[number];

const MOVIE_GENRE_PATTERNS: readonly [Exclude<MovieGenre, 'All Movies'>, RegExp][] = [
  ['Action', /\b(action|martial|kung fu|blockbuster|combat|hero|superhero|chase)\b/],
  ['Thriller & Suspense', /\b(thriller|suspense|spy|espionage|noir|heist|psycho)\b/],
  ['Comedy', /\b(comedy|funny|laugh|rom-?com|sitcom|humor|parody)\b/],
  ['Drama', /\b(drama|prestige|award|oscar|biography|biopic|emotional)\b/],
  ['Horror', /\b(horror|terror|ghost|zombie|slasher|monster|scary|chiller|supernatural|vampire)\b/],
  ['Sci-Fi & Fantasy', /\b(sci-?fi|scifi|fantasy|alien|space|cyber|future|magic|dystopia)\b/],
  ['Romance', /\b(romance|romantic|rom-?com|love|hallmark|lifetime|wedding)\b/],
  ['Crime & Mystery', /\b(crime|mystery|detective|gangster|mafia|police|murder|investigation)\b/],
  ['Adventure & Family', /\b(adventure|family|kids|holiday|christmas|pixar|disney|quest)\b/],
  ['Animation & Anime', /\b(animation|animated|anime|cartoon|toon|manga)\b/],
  ['Western', /\b(western|cowboy|frontier|outlaw|wild west)\b/],
  ['War & History', /\b(war|military|battle|history|historical|epic|wwii)\b/],
  ['Documentary', /\b(doc|documentary|true story|nature|biography)\b/],
  ['Classics & Retro', /\b(classic|retro|vintage|noir|golden age|50s|60s|70s|80s|90s|tcm|oldies)\b/],
  ['Indie & Foreign', /\b(indie|foreign|world|festival|arthouse|criterion|sundance|mubi|french|spanish|bollywood|asian)\b/],
  ['Music & Musical', /\b(music|musical|concert|opera|rock|hip-?hop|dance)\b/],
];

const MovieGridCard = memo(function MovieGridCard({
  channel,
  isFavorite,
  onToggleFavorite,
  onOpenDetail,
  onFocusItem,
}: {
  channel: LiveChannel;
  isFavorite: boolean;
  onToggleFavorite: (id: string, label: string) => void;
  onOpenDetail: (id: string) => void;
  onFocusItem: () => void;
}) {
  return (
    <div className="cv-auto-card tv-card group relative flex h-full flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container transition-transform duration-150 hover:scale-[1.03] hover:border-primary focus-within:border-primary">
      <button
        type="button"
        onClick={() => onOpenDetail(channel.id)}
        onFocus={onFocusItem}
        className="flex h-full w-full cursor-pointer flex-col text-left focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary"
      >
        <div className="aspect-video w-full">
          <ChannelArtwork channel={channel} showLiveBadge showSourceBadge />
        </div>
        <div className="flex flex-col gap-1 p-4">
          <span className="font-label text-xs font-semibold text-primary tabular-nums">
            CH {channel.number} · {channel.timeLeft}
          </span>
          <span className="truncate font-headline text-lg font-semibold text-on-surface">
            {channel.name}
          </span>
          <span className="truncate font-body text-sm text-on-surface-variant">
            {channel.currentShow}
          </span>
        </div>
      </button>
      <FavoriteHeartButton
        overlay
        isFavorite={isFavorite}
        channelName={channel.name}
        onFocus={onFocusItem}
        onToggle={() => onToggleFavorite(channel.id, channel.name)}
        className="absolute top-2.5 right-2.5 z-30"
      />
    </div>
  );
});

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
  const [activeGenre, setActiveGenre] = useState<MovieGenre>('All Movies');
  const { viewMode, setViewMode } = useBrowseViewMode();

  const allMovieChannels = useMemo(
    () => liveChannels.filter((c) => c.category === 'Movies' || c.mainCategory === 'Movies'),
    [liveChannels]
  );

  // Single-pass genre bucketing so switching genre tabs is O(1) instant
  const channelsByGenre = useMemo(() => {
    const map = new Map<MovieGenre, LiveChannel[]>();
    map.set('All Movies', allMovieChannels);
    for (const [genre] of MOVIE_GENRE_PATTERNS) {
      map.set(genre, []);
    }
    for (let i = 0; i < allMovieChannels.length; i += 1) {
      const ch = allMovieChannels[i];
      const hay = `${ch.name} ${ch.subCategory} ${ch.groupTitle ?? ''} ${ch.currentShow} ${ch.description}`.toLowerCase();
      for (let g = 0; g < MOVIE_GENRE_PATTERNS.length; g += 1) {
        const [genre, regex] = MOVIE_GENRE_PATTERNS[g];
        if (regex.test(hay)) {
          map.get(genre)!.push(ch);
        }
      }
    }
    return map;
  }, [allMovieChannels]);

  const filteredMovies = channelsByGenre.get(activeGenre) ?? allMovieChannels;

  const {
    visibleLimit,
    hasMore,
    sentinelRef,
    handleItemFocusNearEnd,
  } = useAutoLoadMore({
    totalCount: filteredMovies.length,
    pageSize,
    resetKey: activeGenre,
  });

  const renderedMovies = useMemo(
    () => filteredMovies.slice(0, visibleLimit),
    [filteredMovies, visibleLimit]
  );

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const featured = filteredMovies[0] ?? allMovieChannels[0] ?? null;
  const isSaved = featured ? favoriteSet.has(featured.id) : false;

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

      {/* 2. All Popular Movie Genres + View Mode Toggle */}
      <section aria-label="Movie Genres" className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-label text-xs font-bold tracking-wider text-on-surface-variant uppercase">
            Popular Movie Genres
          </span>
          <div className="flex items-center gap-3">
            <span className="font-body text-sm font-medium text-on-surface-variant tabular-nums">
              {filteredMovies.length} {filteredMovies.length === 1 ? 'channel' : 'channels'}
            </span>
            <ViewModeToggle mode={viewMode} onChange={setViewMode} compact />
          </div>
        </div>
        <div
          role="tablist"
          aria-label="Filter movie channels"
          className="flex items-center gap-2 overflow-x-auto pb-1"
        >
          {GENRES.map((genre) => {
            const active = activeGenre === genre;
            const count = channelsByGenre.get(genre)?.length ?? 0;
            return (
              <button
                key={genre}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveGenre(genre)}
                className={`inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary'
                    : count === 0
                      ? 'border border-outline/60 bg-surface-container/60 text-on-surface-variant/65 hover:text-on-surface'
                      : 'border border-outline bg-surface-container text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span>{genre}</span>
                <span
                  className={`text-xs tabular-nums ${
                    active ? 'text-on-primary/80' : 'text-on-surface-variant/75'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Live Movie Channels (Grid or List View with Auto-Load) */}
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
      ) : viewMode === 'list' ? (
        <section aria-label="Live Movie Channels" className="flex flex-col gap-2.5">
          {renderedMovies.map((ch, idx) => (
            <ChannelListRow
              key={ch.id}
              channel={ch}
              isFavorite={favoriteSet.has(ch.id)}
              onPrimaryClick={() => onWatchLive(ch)}
              onFocusItem={() => handleItemFocusNearEnd(idx)}
              onToggleFavorite={() => onToggleFavorite(ch.id, ch.name)}
              onOpenDetail={() => onOpenDetail(ch.id)}
            />
          ))}
          <AutoLoadSentinel
            sentinelRef={sentinelRef}
            hasMore={hasMore}
            shownCount={renderedMovies.length}
            totalCount={filteredMovies.length}
            label="movie channels"
          />
        </section>
      ) : (
        <>
          <section
            aria-label="Live Movie Channels"
            className="grid items-stretch gap-5"
            style={{
              gridTemplateColumns: `repeat(${Math.max(1, Math.min(layout.cardColumns, 4))}, minmax(0, 1fr))`,
            }}
          >
            {renderedMovies.map((ch, idx) => (
              <MovieGridCard
                key={ch.id}
                channel={ch}
                isFavorite={favoriteSet.has(ch.id)}
                onToggleFavorite={onToggleFavorite}
                onOpenDetail={onOpenDetail}
                onFocusItem={() => handleItemFocusNearEnd(idx)}
              />
            ))}
          </section>

          <AutoLoadSentinel
            sentinelRef={sentinelRef}
            hasMore={hasMore}
            shownCount={renderedMovies.length}
            totalCount={filteredMovies.length}
            label="movie channels"
          />
        </>
      )}
    </div>
  );
}
