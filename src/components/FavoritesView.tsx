import { useState } from 'react';
import { Play, Radio, RotateCcw, Trash2 } from 'lucide-react';
import {
  LIVE_CHANNELS,
  getMediaById,
  type LiveChannel,
  type MediaTitle,
} from '../data/catalog';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';

interface FavoritesViewProps {
  layout: AdaptiveLayoutState;
  favoriteIds: string[];
  onRemoveFavorite: (id: string, label: string) => void;
  onRestoreDefaults: () => void;
  onOpenDetail: (id: string) => void;
  onPlayMedia: (item: MediaTitle) => void;
  onTuneChannel: (channel: LiveChannel) => void;
}

const FILTERS = ['All Saved', 'Series', 'Movies', 'Live Channels'] as const;

interface SavedEntry {
  id: string;
  type: 'series' | 'movie' | 'live';
  title: string;
  meta: string;
  image: string;
  badge: string;
  media?: MediaTitle;
  channel?: LiveChannel;
}

export function FavoritesView({
  layout,
  favoriteIds,
  onRemoveFavorite,
  onRestoreDefaults,
  onOpenDetail,
  onPlayMedia,
  onTuneChannel,
}: FavoritesViewProps) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All Saved');

  const entries: SavedEntry[] = favoriteIds
    .map((id): SavedEntry | null => {
      const media = getMediaById(id);
      if (media) {
        return {
          id: media.id,
          type: media.kind === 'series' ? 'series' : 'movie',
          title: media.title,
          meta:
            media.kind === 'series'
              ? `${media.seasonsCount ?? 2} Seasons · ${media.quality} · ${media.genre}`
              : `${media.duration} · ${media.quality} · ${media.subGenreLabel}`,
          image: media.id === 'solaris-drift' ? media.backdrop : media.cardImage,
          badge: media.kind === 'series' ? 'Series' : 'Movie',
          media,
        };
      }
      const ch = LIVE_CHANNELS.find((c) => c.id === id);
      if (ch) {
        return {
          id: ch.id,
          type: 'live',
          title: `${ch.name} 24`,
          meta: `CH ${ch.number} · ${ch.currentShow}`,
          image: '/assets/stitch/aida_16.jpg',
          badge: 'LIVE',
          channel: ch,
        };
      }
      return null;
    })
    .filter((entry): entry is SavedEntry => Boolean(entry));

  const visibleEntries = entries.filter((entry) => {
    if (filter === 'All Saved') return true;
    if (filter === 'Series') return entry.type === 'series';
    if (filter === 'Movies') return entry.type === 'movie';
    return entry.type === 'live';
  });

  return (
    <div className="flex flex-1 min-w-0 flex-col gap-8">
      {/* Header & Filter Bar */}
      <header className="flex flex-col gap-5">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <h1 className="font-display text-[34px] font-bold text-on-surface lg:text-[44px]">
            My Favorites
          </h1>
          <span className="font-body text-lg font-medium text-on-surface-variant tabular-nums">
            {entries.length} saved
          </span>
        </div>

        <div role="tablist" aria-label="Filter Favorites" className="flex flex-wrap items-center gap-2">
          {FILTERS.map((item) => {
            const active = filter === item;
            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(item)}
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
      </header>

      {/* Favorites Grid */}
      {visibleEntries.length === 0 ? (
        <section className="flex flex-col items-center justify-center gap-5 rounded-2xl border border-outline bg-surface-container p-12 text-center">
          <p className="font-headline text-[24px] font-semibold text-on-surface">
            No saved titles in this view
          </p>
          <p className="max-w-md font-body text-base text-on-surface-variant">
            Save shows, films, or live channels using the My List button anywhere in Breezy TV.
          </p>
          {entries.length === 0 && (
            <button
              type="button"
              onClick={onRestoreDefaults}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-primary px-6 py-3 font-label text-base font-semibold text-on-primary transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Restore Sample Favorites</span>
            </button>
          )}
        </section>
      ) : (
        <section aria-label="Saved Items">
          <div
            className="grid gap-5 sm:gap-6"
            style={{
              gridTemplateColumns: `repeat(${Math.max(1, Math.min(layout.cardColumns, 3))}, minmax(0, 1fr))`,
            }}
          >
            {visibleEntries.map((entry, idx) => {
              const isFirst = idx === 0;
              return (
                <article
                  key={entry.id}
                  className={`flex h-full flex-col justify-between overflow-hidden rounded-2xl bg-surface-container transition-transform duration-150 ${
                    isFirst ? 'ring-[3px] ring-primary tv-focus-card' : 'border border-outline'
                  }`}
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        if (entry.media) onOpenDetail(entry.media.id);
                        else if (entry.channel) onTuneChannel(entry.channel);
                      }}
                      className="relative block aspect-video w-full cursor-pointer bg-surface-container-high text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <img
                        src={entry.image}
                        alt={entry.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-md border border-outline bg-surface/85 px-2.5 py-1 font-label text-xs font-semibold text-on-surface">
                        {entry.type === 'live' && (
                          <span className="h-2 w-2 rounded-full bg-live" aria-hidden="true" />
                        )}
                        {entry.badge}
                      </span>
                    </button>

                    <div className="flex flex-col gap-1 p-5">
                      <h2 className="truncate font-headline text-[22px] font-semibold text-on-surface">
                        {entry.title}
                      </h2>
                      <p className="truncate font-body text-base text-on-surface-variant">
                        {entry.meta}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 px-5 pb-5">
                    <button
                      type="button"
                      onClick={() => {
                        if (entry.media) onPlayMedia(entry.media);
                        else if (entry.channel) onTuneChannel(entry.channel);
                      }}
                      className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-full py-2.5 font-label text-base font-semibold transition-transform hover:scale-[1.02] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        isFirst
                          ? 'bg-primary text-on-primary'
                          : 'border border-outline bg-surface-container-high text-on-surface hover:border-primary'
                      }`}
                    >
                      {entry.type === 'live' ? (
                        <>
                          <Radio className="h-4 w-4" aria-hidden="true" />
                          <span>Tune In</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                          <span>Play</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onRemoveFavorite(entry.id, entry.title)}
                      aria-label={`Remove ${entry.title} from Favorites`}
                      className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-outline bg-surface-container-high text-on-surface-variant transition-colors hover:border-primary hover:text-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
