import { useMemo, useState } from 'react';
import { Delete, Mic, Play, Search } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import { useCatalogSearch } from '../hooks/useCatalogSearch';
import type { SearchIndexItem } from '../workers/catalogWorker';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';
import { ChannelArtwork } from './ChannelArtwork';

interface SearchViewProps {
  layout: AdaptiveLayoutState;
  liveChannels: LiveChannel[];
  query: string;
  onQueryChange: (next: string) => void;
  onActivateVoiceSearch: () => void;
  onOpenDetail: (id: string) => void;
  onWatchLive: (channel: LiveChannel) => void;
}

const SEARCH_FILTERS = [
  'All',
  'News',
  'Sports',
  'Movies',
  'Entertainment',
  'Documentaries',
  'Kids',
] as const;

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const POPULAR_SEARCHES = ['News', 'Movies', 'Sports', 'Pluto', 'Plex', 'Kids'] as const;

export function SearchView({
  layout,
  liveChannels,
  query,
  onQueryChange,
  onActivateVoiceSearch,
  onOpenDetail,
  onWatchLive,
}: SearchViewProps) {
  const [activeFilter, setActiveFilter] = useState<(typeof SEARCH_FILTERS)[number]>('All');

  const setQuery = (updater: string | ((prev: string) => string)) => {
    if (typeof updater === 'function') {
      onQueryChange(updater(query));
    } else {
      onQueryChange(updater);
    }
  };

  const channelById = useMemo(
    () => new Map(liveChannels.map((ch) => [ch.id, ch])),
    [liveChannels]
  );

  const indexPayload = useMemo<SearchIndexItem[]>(
    () =>
      liveChannels.slice(0, 1500).map((ch) => ({
        id: ch.id,
        title: ch.name,
        filterKey: ch.category,
        meta: `CH ${ch.number} · ${ch.category}${ch.sourceName ? ` · ${ch.sourceName}` : ''}`,
        keywords: `${ch.name} ${ch.currentShow} ${ch.category} ${ch.groupTitle ?? ''} ${ch.sourceName ?? ''} ${ch.description}`,
      })),
    [liveChannels]
  );

  // Off-main-thread Web Worker search with 65ms debounce
  const { matchedIds, isFiltering } = useCatalogSearch(indexPayload, query, activeFilter);

  const results = useMemo(
    () =>
      matchedIds
        .slice(0, 48)
        .map((id) => channelById.get(id))
        .filter((item): item is LiveChannel => Boolean(item)),
    [channelById, matchedIds]
  );

  return (
    <div className="flex flex-1 min-w-0 flex-col gap-7">
      {/* Search Bar & Category Filters */}
      <section aria-label="Search Controls" className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-5 h-5 w-5 -translate-y-1/2 text-primary"
              aria-hidden="true"
            />
            <input
              type="text"
              data-default-focus={!layout.isTvMode && !query.trim() ? 'true' : undefined}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search live channels, shows, or providers..."
              aria-label="Search live channels"
              className="w-full rounded-full border border-outline bg-surface-container py-3.5 pr-6 pl-14 font-body text-[18px] text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary sm:text-[19px]"
            />
          </div>

          <button
            type="button"
            onClick={onActivateVoiceSearch}
            className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2.5 rounded-full border border-primary/60 bg-surface-container px-6 py-3 font-label text-base font-semibold text-on-surface transition-colors hover:bg-primary hover:text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
          >
            <Mic className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>Alexa / Voice</span>
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Search Categories"
          className="flex flex-wrap items-center gap-2"
        >
          {SEARCH_FILTERS.map((filter) => {
            const active = activeFilter === filter;
            return (
              <button
                key={filter}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveFilter(filter)}
                className={`min-h-[44px] cursor-pointer rounded-full px-5 py-2 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-base whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'border border-outline bg-surface-container text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {filter}
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Split: D-Pad Keyboard (TV/Non-Touch) + Results Grid */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {(layout.isTvMode || !layout.isTouchDevice) && (
          <section
            aria-label="On-Screen D-Pad Keyboard"
            className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container-low/90 p-5 lg:col-span-4"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-sm font-semibold text-on-surface-variant">
                D-Pad Keyboard
              </span>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="cursor-pointer rounded-md px-2.5 py-1 font-label text-sm font-semibold text-primary hover:bg-surface-container-high focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Clear
              </button>
            </div>

            <div className="grid grid-cols-6 gap-2">
              {LETTERS.map((letter, idx) => (
                <button
                  key={letter}
                  type="button"
                  data-default-focus={
                    layout.isTvMode && idx === 0 && (!query.trim() || results.length === 0)
                      ? 'true'
                      : undefined
                  }
                  onClick={() => setQuery((prev) => prev + letter.toLowerCase())}
                  className="h-11 cursor-pointer rounded-lg border border-outline bg-surface-container font-headline text-[18px] font-semibold text-on-surface transition-colors hover:border-primary focus:bg-primary focus:text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {letter}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setQuery((prev) => prev + ' ')}
                className="col-span-4 h-11 cursor-pointer rounded-lg border border-outline bg-surface-container font-label text-sm font-semibold text-on-surface transition-colors hover:border-primary focus:bg-primary focus:text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                SPACE
              </button>

              <button
                type="button"
                aria-label="Backspace"
                onClick={() => setQuery((prev) => prev.slice(0, -1))}
                className="col-span-2 flex h-11 cursor-pointer items-center justify-center rounded-lg border border-outline bg-surface-container-high text-on-surface transition-colors hover:border-primary focus:bg-primary focus:text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Delete className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <span className="font-label text-sm font-semibold text-on-surface-variant">
                Quick Searches
              </span>
              <div className="flex flex-wrap gap-2">
                {POPULAR_SEARCHES.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setQuery(term)}
                    className="cursor-pointer rounded-full border border-outline bg-surface-container px-4 py-1.5 font-label text-sm font-semibold text-on-surface-variant transition-colors hover:border-primary hover:text-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Quick Popular Chips on Touch Mobile */}
        {!layout.isTvMode && layout.isTouchDevice && (
          <div className="flex flex-wrap items-center gap-2 lg:col-span-12">
            <span className="font-label text-xs font-semibold text-on-surface-variant uppercase">
              Quick:
            </span>
            {POPULAR_SEARCHES.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setQuery(term)}
                className="min-h-[40px] cursor-pointer rounded-full border border-outline bg-surface-container px-4 py-1.5 font-label text-sm font-semibold text-on-surface-variant active:border-primary active:text-primary"
              >
                {term}
              </button>
            ))}
          </div>
        )}

        {/* Live Channel Results Grid */}
        <section
          aria-labelledby="results-heading"
          className={`flex flex-col gap-5 ${
            layout.isTvMode || !layout.isTouchDevice ? 'lg:col-span-8' : 'lg:col-span-12'
          }`}
        >
          <div className="flex items-center justify-between gap-4">
            <h1
              id="results-heading"
              className="font-headline text-[24px] font-bold text-on-surface lg:text-[30px]"
            >
              {query.trim() ? `Results for "${query.trim()}"` : 'Top Live Channels'}
            </h1>
            <span className="font-body text-sm font-medium text-on-surface-variant tabular-nums sm:text-base">
              {isFiltering
                ? 'Searching...'
                : `${matchedIds.length} ${matchedIds.length === 1 ? 'channel' : 'channels'}`}
            </span>
          </div>

          {results.length === 0 ? (
            <div className="flex flex-col items-center gap-4 rounded-2xl border border-outline bg-surface-container p-10 text-center">
              <p className="font-body text-lg text-on-surface-variant">
                No matching live channels found. Try clearing your filter or search query.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveFilter('All');
                }}
                className="min-h-[48px] cursor-pointer rounded-full bg-primary px-6 py-2.5 font-label text-base font-semibold text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Reset Search
              </button>
            </div>
          ) : (
            <div
              className="grid items-stretch gap-5"
              style={{
                gridTemplateColumns: `repeat(${Math.max(1, Math.min(layout.cardColumns, 3))}, minmax(0, 1fr))`,
              }}
            >
              {results.map((ch, idx) => (
                <div
                  key={ch.id}
                  className="flex h-full flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container transition-transform duration-150 hover:border-primary"
                >
                  <button
                    type="button"
                    onClick={() => onWatchLive(ch)}
                    className="aspect-video w-full cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <ChannelArtwork channel={ch} showLiveBadge showSourceBadge />
                  </button>
                  <div className="flex flex-1 flex-col justify-between gap-2.5 p-4">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-label text-xs font-semibold text-primary tabular-nums">
                        CH {ch.number} · {ch.category}
                      </span>
                      <span className="truncate font-headline text-lg font-semibold text-on-surface">
                        {ch.name}
                      </span>
                      <span className="truncate font-body text-xs text-on-surface-variant">
                        {ch.currentShow}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        data-default-focus={query.trim().length > 0 && idx === 0 ? 'true' : undefined}
                        onClick={() => onWatchLive(ch)}
                        className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 font-label text-xs font-semibold text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span>Watch</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(ch.id)}
                        className="min-h-[40px] cursor-pointer rounded-full border border-outline bg-surface-container-low px-3.5 py-1.5 font-label text-xs font-semibold text-on-surface hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        Guide
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
