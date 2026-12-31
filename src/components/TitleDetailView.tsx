import { useState } from 'react';
import { ArrowLeft, Check, Play, Plus } from 'lucide-react';
import type { Episode, MediaTitle } from '../data/catalog';
import {
  formatRemainingTime,
  getProgressKey,
  type WatchProgressMap,
} from '../services/playbackStore';
import { TvImage } from './TvImage';

interface TitleDetailViewProps {
  title: MediaTitle;
  backLabel: string;
  isSaved: boolean;
  watchProgress: WatchProgressMap;
  onBack: () => void;
  onToggleFavorite: () => void;
  onPlayEpisode: (episode?: Episode) => void;
}

export function TitleDetailView({
  title,
  backLabel,
  isSaved,
  watchProgress,
  onBack,
  onToggleFavorite,
  onPlayEpisode,
}: TitleDetailViewProps) {
  const [selectedSeason, setSelectedSeason] = useState<number>(1);

  const seasons = title.episodes
    ? Array.from(new Set(title.episodes.map((e) => e.season))).sort((a, b) => a - b)
    : [];

  const visibleEpisodes = title.episodes
    ? title.episodes.filter((ep) => ep.season === selectedSeason)
    : [];

  const activeEpisodeProgress = title.episodes?.find(
    (ep) => watchProgress[getProgressKey(title.id, ep.id)]
  );
  const defaultResumeEpisode =
    activeEpisodeProgress ?? title.episodes?.find((ep) => ep.progress !== undefined);

  const primaryCtaLabel = defaultResumeEpisode
    ? `Resume S${defaultResumeEpisode.season} E${defaultResumeEpisode.number}`
    : watchProgress[title.id]
      ? `Resume · ${formatRemainingTime(
          watchProgress[title.id].positionSec,
          watchProgress[title.id].durationSec
        )}`
      : title.kind === 'movie'
        ? 'Watch Movie'
        : 'Play Episode 1';

  return (
    <div className="flex flex-1 min-w-0 flex-col gap-10">
      {/* Contextual Back Header */}
      <header className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-2.5 rounded-full border border-outline bg-surface-container/85 px-6 py-2.5 font-body text-[18px] font-semibold text-on-surface backdrop-blur-md transition-transform duration-150 hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
      </header>

      {/* Title Hero Summary */}
      <section aria-label="Title Overview" className="flex max-w-3xl flex-col gap-4">
        <span className="font-label text-sm font-semibold tracking-[0.14em] text-primary uppercase">
          {title.kicker}
        </span>
        <h1 className="font-display text-[36px] font-bold leading-[1.1] tracking-tight text-on-surface text-balance sm:text-[48px] lg:text-[64px]">
          {title.title}
        </h1>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 font-label text-base font-semibold text-on-surface tabular-nums lg:text-[20px]">
          <span>{title.year}</span>
          <span aria-hidden="true">•</span>
          <span>{title.rating}</span>
          <span aria-hidden="true">•</span>
          <span>
            {title.seasonsCount
              ? `${title.seasonsCount} ${title.seasonsCount === 1 ? 'Season' : 'Seasons'}`
              : title.duration}
          </span>
          <span aria-hidden="true">•</span>
          <span className="rounded-md border border-outline bg-surface-container-high px-2.5 py-0.5 text-sm font-semibold text-on-surface">
            {title.quality}
          </span>
          {title.audio && (
            <span className="rounded-md border border-outline bg-surface-container-high px-2.5 py-0.5 text-sm font-semibold text-on-surface">
              {title.audio}
            </span>
          )}
        </div>

        <p className="font-body text-[18px] leading-relaxed text-on-surface-variant text-pretty lg:text-[21px]">
          {title.synopsis} {title.cast ?? ''}
        </p>

        <div className="flex flex-wrap items-center gap-4 pt-2">
          <button
            type="button"
            onClick={() => onPlayEpisode(defaultResumeEpisode ?? title.episodes?.[0])}
            className="inline-flex cursor-pointer items-center justify-center gap-3 rounded-full bg-primary px-8 py-3.5 font-body text-[20px] font-semibold text-on-primary shadow-xl transition-transform duration-150 hover:scale-105 focus:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 whitespace-nowrap"
          >
            <Play className="h-6 w-6 fill-current" aria-hidden="true" />
            <span>{primaryCtaLabel}</span>
          </button>

          <button
            type="button"
            onClick={onToggleFavorite}
            aria-pressed={isSaved}
            className={`inline-flex cursor-pointer items-center justify-center gap-3 rounded-full border px-8 py-3.5 font-body text-[20px] font-semibold backdrop-blur-md transition-transform duration-150 hover:scale-105 focus:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
              isSaved
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-outline bg-secondary/85 text-on-secondary'
            }`}
          >
            {isSaved ? (
              <Check className="h-6 w-6" aria-hidden="true" />
            ) : (
              <Plus className="h-6 w-6" aria-hidden="true" />
            )}
            <span>{isSaved ? 'In My List' : 'My List'}</span>
          </button>
        </div>
      </section>

      {/* Season Tabs & Episode Grid */}
      {visibleEpisodes.length > 0 && (
        <section aria-labelledby="episodes-heading" className="flex flex-col gap-6 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2
              id="episodes-heading"
              className="font-headline text-[28px] font-bold text-on-surface lg:text-[32px]"
            >
              Episodes
            </h2>

            {seasons.length > 1 && (
              <div
                role="tablist"
                aria-label="Seasons"
                className="flex items-center gap-1.5 rounded-full border border-outline bg-surface-container-low/90 p-1.5"
              >
                {seasons.map((seasonNum) => {
                  const active = selectedSeason === seasonNum;
                  return (
                    <button
                      key={seasonNum}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedSeason(seasonNum)}
                      className={`cursor-pointer rounded-full px-6 py-2 font-label text-base font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                        active
                          ? 'bg-primary text-on-primary'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      Season {seasonNum}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {visibleEpisodes.map((ep) => {
              const saved = watchProgress[getProgressKey(title.id, ep.id)];
              const epPercent = saved?.percent ?? ep.progress;
              const isResume = epPercent !== undefined && epPercent > 0;
              const timeLabel = saved
                ? formatRemainingTime(saved.positionSec, saved.durationSec)
                : ep.remaining ?? ep.duration;

              return (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => onPlayEpisode(ep)}
                  className={`group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl bg-surface-container/90 text-left transition-transform duration-150 ease-[cubic-bezier(0.2,0,0,1)] hover:scale-[1.04] hover:ring-[3px] hover:ring-primary focus:scale-[1.04] focus:outline-none focus:ring-[3px] focus:ring-primary focus:tv-focus-card ${
                    isResume
                      ? 'scale-[1.02] ring-[3px] ring-primary tv-focus-card'
                      : 'border border-outline'
                  }`}
                >
                  <div className="relative aspect-video w-full bg-surface-container-high">
                    <TvImage
                      src={ep.image}
                      alt={`Episode ${ep.number}: ${ep.title}`}
                      width={400}
                      height={225}
                    />
                    {epPercent !== undefined && (
                      <div className="absolute inset-x-0 bottom-0 h-1.5 bg-surface-container-high/90">
                        <div className="h-full bg-primary" style={{ width: `${epPercent}%` }} />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <div className="flex items-center justify-between gap-2 font-label text-sm font-semibold tabular-nums">
                      <span className={isResume ? 'text-primary' : 'text-on-surface-variant'}>
                        {isResume ? `E${ep.number} · RESUME` : `E${ep.number}`}
                      </span>
                      <span className={isResume ? 'text-primary' : 'text-on-surface-variant'}>
                        {timeLabel}
                      </span>
                    </div>
                    <h3 className="font-headline text-[20px] font-semibold text-on-surface">
                      {ep.title}
                    </h3>
                    <p className="line-clamp-3 font-body text-sm leading-relaxed text-on-surface-variant">
                      {ep.synopsis}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
