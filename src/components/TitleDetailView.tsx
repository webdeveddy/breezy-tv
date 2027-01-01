import { ArrowLeft, Bookmark, Check, Clock, Play, Radio } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import { ChannelArtwork } from './ChannelArtwork';

interface TitleDetailViewProps {
  channel: LiveChannel | null;
  backLabel: string;
  isSaved: boolean;
  onBack: () => void;
  onToggleFavorite: () => void;
  onWatchLive: (channel: LiveChannel) => void;
}

export function TitleDetailView({
  channel,
  backLabel,
  isSaved,
  onBack,
  onToggleFavorite,
  onWatchLive,
}: TitleDetailViewProps) {
  if (!channel) {
    return (
      <div className="flex flex-1 flex-col items-start gap-6">
        <button
          type="button"
          data-default-focus="true"
          onClick={onBack}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-outline bg-surface-container px-5 py-2.5 font-body text-base font-medium text-on-surface hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
        <div className="flex w-full flex-col items-center gap-4 rounded-2xl border border-outline bg-surface-container p-10 text-center">
          <Radio className="h-10 w-10 text-primary" aria-hidden="true" />
          <h1 className="font-headline text-2xl font-bold text-on-surface">
            Channel Currently Unavailable
          </h1>
          <p className="max-w-md font-body text-base text-on-surface-variant">
            This channel is no longer in your active playlist lineup. Try refreshing sources or
            selecting another channel.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-w-0 flex-col gap-8">
      {/* Back Navigation */}
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-outline bg-surface-container/85 px-5 py-2.5 font-body text-base font-medium text-on-surface backdrop-blur-md transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
      </div>

      {/* Live Channel Detail Header */}
      <section className="grid grid-cols-1 overflow-hidden rounded-3xl border border-outline bg-surface-container/90 shadow-2xl lg:grid-cols-12">
        <div className="flex flex-col justify-between gap-5 p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-2 rounded-full border border-outline bg-surface-container-high px-3.5 py-1">
                <span className="h-2.5 w-2.5 rounded-full bg-live" aria-hidden="true" />
                <span className="font-label text-xs font-bold tracking-wider text-on-surface uppercase">
                  Live Broadcast
                </span>
              </span>
              <span className="font-label text-base font-semibold text-primary tabular-nums">
                CH {channel.number} · {channel.name}
              </span>
              <span className="font-body text-sm text-on-surface-variant">
                {channel.category}
              </span>
            </div>

            <h1 className="font-display text-[30px] font-bold leading-tight text-on-surface text-balance sm:text-[40px]">
              {channel.currentShow}
            </h1>

            <p className="font-body text-base leading-relaxed text-on-surface-variant text-pretty sm:text-lg">
              {channel.description}
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1 font-body text-sm text-on-surface-variant tabular-nums">
              {channel.sourceName && (
                <span>
                  <strong className="text-on-surface">Source:</strong> {channel.sourceName}
                </span>
              )}
              <span>
                <strong className="text-on-surface">Streams:</strong> {channel.streamSources.length}{' '}
                {channel.streamSources.length === 1 ? 'verified feed' : 'failover mirrors'}
              </span>
              <span>
                <strong className="text-on-surface">Schedule:</strong> {channel.timeSlot}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              data-default-focus="true"
              onClick={() => onWatchLive(channel)}
              className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2.5 rounded-full bg-primary px-8 py-3 font-body text-lg font-semibold text-on-primary shadow-xl transition-transform hover:scale-[1.03] focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 whitespace-nowrap"
            >
              <Play className="h-5 w-5 fill-current" aria-hidden="true" />
              <span>Watch Live</span>
            </button>

            <button
              type="button"
              onClick={onToggleFavorite}
              aria-pressed={isSaved}
              className={`inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2.5 rounded-full border px-6 py-3 font-body text-base font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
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
              <span>{isSaved ? 'Saved in My List' : 'Add to My List'}</span>
            </button>
          </div>
        </div>

        <div className="relative min-h-[210px] border-t border-outline lg:col-span-5 lg:min-h-[300px] lg:border-t-0 lg:border-l">
          <ChannelArtwork channel={channel} variant="hero" showLiveBadge showSourceBadge />
        </div>
      </section>

      {/* XMLTV EPG Program Schedule */}
      <section aria-labelledby="schedule-heading" className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <h2
            id="schedule-heading"
            className="font-headline text-[24px] font-bold text-on-surface sm:text-[28px]"
          >
            Live Program Guide
          </h2>
          <span className="inline-flex items-center gap-1.5 font-label text-sm font-semibold text-primary">
            <Clock className="h-4 w-4" aria-hidden="true" />
            <span>{channel.hasEpg ? 'XMLTV EPG Synced' : 'Live Stream Feed'}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {channel.programs.map((prog, idx) => (
            <button
              key={`${channel.id}-sched-${idx}`}
              type="button"
              onClick={() => onWatchLive(channel)}
              className={`flex cursor-pointer flex-col justify-between gap-3 rounded-2xl border p-5 text-left transition-transform hover:scale-[1.02] focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary ${
                prog.isLive
                  ? 'border-primary bg-surface-container ring-2 ring-primary/40'
                  : 'border-outline bg-surface-container-low hover:border-primary'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-label text-xs font-semibold tabular-nums">
                {prog.isLive ? (
                  <span className="inline-flex items-center gap-1.5 text-on-surface">
                    <span className="h-2 w-2 rounded-full bg-live" aria-hidden="true" />
                    ON NOW · {prog.time}
                  </span>
                ) : (
                  <span className="text-on-surface-variant">{prog.time}</span>
                )}
                {prog.timeLeft && <span className="text-primary">{prog.timeLeft}</span>}
              </div>

              <div className="flex flex-col gap-1.5">
                <h3 className="font-headline text-lg font-semibold text-on-surface">
                  {prog.title}
                </h3>
                <p className="line-clamp-3 font-body text-sm text-on-surface-variant">
                  {prog.description}
                </p>
              </div>

              {prog.progress !== undefined && prog.progress > 0 && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${prog.progress}%` }}
                  />
                </div>
              )}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
