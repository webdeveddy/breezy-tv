import { List, Play } from 'lucide-react';
import {
  ACTIVE_SERIES_IDS,
  TOP_ORIGINAL_SERIES_IDS,
  getMediaById,
  type MediaTitle,
} from '../data/catalog';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';

interface SeriesViewProps {
  layout: AdaptiveLayoutState;
  onOpenDetail: (id: string) => void;
  onPlayMedia: (item: MediaTitle) => void;
}

export function SeriesView({ layout, onOpenDetail, onPlayMedia }: SeriesViewProps) {
  const featured = getMediaById('solaris-drift')!;
  const activeSeries = ACTIVE_SERIES_IDS.map((id) => getMediaById(id)).filter(
    (s): s is MediaTitle => Boolean(s)
  );
  const topOriginals = TOP_ORIGINAL_SERIES_IDS.map((id) => getMediaById(id)).filter(
    (s): s is MediaTitle => Boolean(s)
  );

  return (
    <div className="flex flex-1 min-w-0 flex-col gap-10">
      {/* Featured Series Hero */}
      <section
        aria-label="Featured Series"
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
            Breezy Original Series · New Episode
          </span>
          <h1 className="font-display text-[36px] font-bold leading-tight text-on-surface text-balance lg:text-[54px]">
            {featured.title}
          </h1>
          <p className="font-body text-[18px] leading-relaxed text-on-surface-variant text-pretty lg:text-[20px]">
            {featured.seasonsCount} Seasons · {featured.episodesCount} Episodes · 4K HDR. Resume
            Season 1, Episode 3: &ldquo;Airlock Zero&rdquo;.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="button"
              onClick={() => onPlayMedia(featured)}
              className="inline-flex cursor-pointer items-center justify-center gap-3 rounded-full bg-primary px-8 py-3.5 font-body text-[19px] font-semibold text-on-primary shadow-xl transition-transform duration-150 hover:scale-105 focus:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 whitespace-nowrap"
            >
              <Play className="h-5 w-5 fill-current" aria-hidden="true" />
              <span>Resume S1:E3</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenDetail(featured.id)}
              className="inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full border border-outline bg-secondary/85 px-7 py-3.5 font-body text-[19px] font-semibold text-on-secondary backdrop-blur-md transition-transform duration-150 hover:scale-105 focus:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
            >
              <List className="h-5 w-5" aria-hidden="true" />
              <span>Episodes</span>
            </button>
          </div>
        </div>
      </section>

      {/* Active Series */}
      <section aria-labelledby="active-series-heading" className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-4">
          <h2
            id="active-series-heading"
            className="font-headline text-[26px] font-bold text-on-surface lg:text-[32px]"
          >
            Active Series
          </h2>
          <span className="font-body text-base font-medium text-on-surface-variant tabular-nums">
            {activeSeries.length} shows
          </span>
        </div>

        <div
          className="grid gap-5 sm:gap-6"
          style={{
            gridTemplateColumns: `repeat(${layout.cardColumns}, minmax(0, 1fr))`,
          }}
        >
          {activeSeries.map((show, idx) => {
            const isFirst = idx === 0;
            const cw = show.continueWatching;
            return (
              <button
                key={show.id}
                type="button"
                onClick={() => onOpenDetail(show.id)}
                className="group flex cursor-pointer flex-col gap-3 text-left focus:outline-none"
              >
                <div
                  className={`relative aspect-video w-full overflow-hidden rounded-2xl bg-surface-container transition-transform duration-150 ease-[cubic-bezier(0.2,0,0,1)] group-hover:scale-[1.05] group-hover:ring-[3px] group-hover:ring-primary group-focus:scale-[1.05] group-focus:ring-[3px] group-focus:ring-primary group-focus:tv-focus-card ${
                    isFirst ? 'scale-[1.02] ring-[3px] ring-primary tv-focus-card' : 'border border-outline'
                  }`}
                >
                  <img
                    src={show.cardImage}
                    alt={show.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  {cw?.episodeTag && (
                    <span className="absolute top-3 left-3 rounded-md border border-outline bg-surface/85 px-2.5 py-0.5 font-label text-xs font-semibold text-primary tabular-nums">
                      {cw.episodeTag}
                    </span>
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-1.5 bg-surface-container-high/90">
                    <div
                      className="h-full bg-primary"
                      style={{ width: `${cw?.progress ?? 40}%` }}
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="truncate font-headline text-[20px] font-semibold text-on-surface">
                    {show.title}
                  </span>
                  <span className="truncate font-body text-sm text-on-surface-variant tabular-nums">
                    {cw?.timeLeft ? `${cw.timeLeft} · ` : ''}
                    {show.subGenreLabel}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Top Original Series */}
      <section aria-labelledby="top-originals-heading" className="flex flex-col gap-5">
        <h2
          id="top-originals-heading"
          className="font-headline text-[26px] font-bold text-on-surface lg:text-[32px]"
        >
          Top Original Series
        </h2>

        <div
          className="grid gap-5 sm:gap-6"
          style={{
            gridTemplateColumns: `repeat(${Math.max(2, layout.cardColumns)}, minmax(0, 1fr))`,
          }}
        >
          {topOriginals.map((show) => (
            <button
              key={show.id}
              type="button"
              onClick={() => onOpenDetail(show.id)}
              className="group flex cursor-pointer flex-col gap-3 text-left focus:outline-none"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-outline bg-surface-container transition-transform duration-150 ease-[cubic-bezier(0.2,0,0,1)] group-hover:scale-[1.04] group-hover:ring-[3px] group-hover:ring-primary group-focus:scale-[1.04] group-focus:ring-[3px] group-focus:ring-primary group-focus:tv-focus-card">
                <img
                  src={show.posterImage}
                  alt={show.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="truncate font-headline text-[20px] font-semibold text-on-surface">
                  {show.title}
                </span>
                <span className="truncate font-body text-sm text-on-surface-variant">
                  {show.seasonsCount ?? 1} {(show.seasonsCount ?? 1) === 1 ? 'Season' : 'Seasons'} ·{' '}
                  {show.subGenreLabel}
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
