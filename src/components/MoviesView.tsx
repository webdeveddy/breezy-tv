import { useState } from 'react';
import { Bookmark, BookmarkCheck, Play } from 'lucide-react';
import { MOVIES_GRID_IDS, getMediaById, type MediaTitle } from '../data/catalog';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';

interface MoviesViewProps {
  layout: AdaptiveLayoutState;
  favoriteIds: string[];
  onToggleFavorite: (id: string, label: string) => void;
  onOpenDetail: (id: string) => void;
  onPlayMedia: (item: MediaTitle) => void;
}

const GENRES = ['All Films', 'Sci-Fi', 'Drama', 'Documentary', 'Adventure'] as const;

export function MoviesView({
  layout,
  favoriteIds,
  onToggleFavorite,
  onOpenDetail,
  onPlayMedia,
}: MoviesViewProps) {
  const [genre, setGenre] = useState<(typeof GENRES)[number]>('All Films');
  const featured = getMediaById('alpine-echo')!;
  const allMovies = MOVIES_GRID_IDS.map((id) => getMediaById(id)).filter(
    (m): m is MediaTitle => Boolean(m)
  );

  const filteredMovies =
    genre === 'All Films' ? allMovies : allMovies.filter((m) => m.genre === genre);

  const isFeaturedSaved = favoriteIds.includes(featured.id);

  return (
    <div className="flex flex-1 min-w-0 flex-col gap-9">
      {/* Featured Premiere Banner */}
      <section
        aria-label="Featured Premiere"
        className="relative overflow-hidden rounded-2xl border border-outline bg-surface-container shadow-2xl"
      >
        <div className="pointer-events-none absolute inset-0">
          <img
            src={featured.backdrop}
            alt={`${featured.title} backdrop`}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-center"
          />
          <div className="hero-vignette-left absolute inset-0" />
          <div className="hero-vignette-bottom absolute inset-0" />
        </div>

        <div className="relative z-10 flex max-w-2xl flex-col gap-4 p-7 lg:p-12">
          <span className="font-label text-sm font-semibold tracking-[0.14em] text-primary uppercase">
            Featured Premiere
          </span>
          <h1 className="font-display text-[36px] font-bold leading-tight text-on-surface text-balance lg:text-[54px]">
            {featured.title}
          </h1>
          <p className="font-body text-[18px] leading-relaxed text-on-surface-variant text-pretty lg:text-[20px]">
            {featured.year} · {featured.genre} · {featured.duration} · {featured.quality}.{' '}
            {featured.synopsis}
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="button"
              onClick={() => onPlayMedia(featured)}
              className="inline-flex cursor-pointer items-center justify-center gap-3 rounded-full bg-primary px-8 py-3.5 font-body text-[19px] font-semibold text-on-primary shadow-xl transition-transform duration-150 hover:scale-105 focus:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 whitespace-nowrap"
            >
              <Play className="h-5 w-5 fill-current" aria-hidden="true" />
              <span>Watch Movie</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleFavorite(featured.id, featured.title)}
              aria-pressed={isFeaturedSaved}
              className={`inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full border px-7 py-3.5 font-body text-[19px] font-semibold backdrop-blur-md transition-transform duration-150 hover:scale-105 focus:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                isFeaturedSaved
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-outline bg-secondary/85 text-on-secondary'
              }`}
            >
              {isFeaturedSaved ? (
                <BookmarkCheck className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Bookmark className="h-5 w-5" aria-hidden="true" />
              )}
              <span>{isFeaturedSaved ? 'Saved' : 'Save'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Genre Filters & Count */}
      <section aria-label="Movie Genres" className="flex flex-wrap items-center justify-between gap-4">
        <div role="tablist" aria-label="Filter Movies" className="flex flex-wrap items-center gap-2">
          {GENRES.map((item) => {
            const active = genre === item;
            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setGenre(item)}
                className={`cursor-pointer rounded-full px-5 py-2 font-label text-base font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'border border-outline bg-surface-container text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>

        <span className="font-body text-base font-medium text-on-surface-variant tabular-nums">
          {filteredMovies.length} {filteredMovies.length === 1 ? 'movie' : 'movies'}
        </span>
      </section>

      {/* Movies Poster Grid */}
      <section aria-label="Movies Library">
        <div
          className="grid gap-4 sm:gap-6"
          style={{
            gridTemplateColumns: `repeat(${layout.posterColumns}, minmax(0, 1fr))`,
          }}
        >
          {filteredMovies.map((movie, idx) => {
            const isFirst = idx === 0;
            const badge = movie.quality.startsWith('4K') ? '4K' : 'HD';
            return (
              <button
                key={movie.id}
                type="button"
                onClick={() => onOpenDetail(movie.id)}
                className="group flex cursor-pointer flex-col gap-3 text-left focus:outline-none"
              >
                <div
                  className={`relative aspect-[2/3] w-full overflow-hidden rounded-2xl bg-surface-container transition-transform duration-150 ease-[cubic-bezier(0.2,0,0,1)] group-hover:scale-[1.06] group-hover:ring-[3px] group-hover:ring-primary group-focus:scale-[1.06] group-focus:ring-[3px] group-focus:ring-primary group-focus:tv-focus-card ${
                    isFirst ? 'ring-[3px] ring-primary tv-focus-card' : 'border border-outline'
                  }`}
                >
                  <img
                    src={movie.posterImage}
                    alt={movie.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute top-3 right-3 rounded-md border border-outline bg-surface/85 px-2 py-0.5 font-label text-xs font-bold text-primary">
                    {badge}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="truncate font-headline text-[19px] font-semibold text-on-surface">
                    {movie.title}
                  </span>
                  <span className="truncate font-body text-sm text-on-surface-variant tabular-nums">
                    {movie.subGenreLabel} · {movie.duration}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
