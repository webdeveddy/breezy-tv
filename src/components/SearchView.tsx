import { useMemo, useState } from 'react';
import { Delete, Mic, Search } from 'lucide-react';
import { LIVE_CHANNELS, MEDIA_CATALOG, type LiveChannel } from '../data/catalog';
import { useCatalogSearch } from '../hooks/useCatalogSearch';
import type { SearchIndexItem } from '../workers/catalogWorker';
import { TvImage } from './TvImage';

interface SearchViewProps {
  liveChannels: LiveChannel[];
  onOpenDetail: (id: string) => void;
  onTuneChannel: (channel: LiveChannel) => void;
}

const SEARCH_FILTERS = ['All', 'Sci-Fi', 'Drama', 'Documentary', 'Live TV'] as const;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const POPULAR_SEARCHES = ['Solaris', 'News', 'Sports', 'Pluto'] as const;

interface SearchResultItem extends SearchIndexItem {
  image: string;
  isLive?: boolean;
}

export function SearchView({ liveChannels, onOpenDetail, onTuneChannel }: SearchViewProps) {
  const [query, setQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<(typeof SEARCH_FILTERS)[number]>('All');
  const [voiceActive, setVoiceActive] = useState(false);

  const searchCatalog = useMemo<SearchResultItem[]>(
    () => [
      ...MEDIA_CATALOG.map((m) => ({
        id: m.id,
        title: m.title,
        filterKey: (m.genre === 'Adventure' ? 'Sci-Fi' : m.genre) as (typeof SEARCH_FILTERS)[number],
        meta:
          m.id === 'solaris-drift'
            ? `${m.year} · ${m.genre} · ${m.quality}`
            : m.kind === 'series'
              ? `Series · ${m.genre} · ${m.quality}`
              : m.genre === 'Documentary'
                ? `Documentary · ${m.quality}`
                : `Movie · ${m.genre} · ${m.quality}`,
        keywords: `${m.genre} ${m.subGenreLabel} ${m.synopsis} ${m.cast ?? ''} ${m.quality}`,
        image: m.id === 'solaris-drift' ? m.backdrop : m.cardImage,
      })),
      ...liveChannels.slice(0, 250).map((ch) => ({
        id: ch.id,
        title: ch.id === 'breezy-news' ? 'Breezy News 24' : ch.name,
        filterKey: 'Live TV' as const,
        meta: `Live TV · CH ${ch.number}${ch.sourceName ? ` · ${ch.sourceName}` : ''}`,
        keywords: `${ch.name} ${ch.currentShow} ${ch.category} ${ch.sourceName ?? ''} ${ch.description}`,
        image: ch.id === 'breezy-news' ? '/assets/stitch/aida_16.jpg' : ch.previewImage,
        isLive: true,
      })),
    ],
    [liveChannels]
  );

  const searchById = useMemo(
    () => new Map(searchCatalog.map((item) => [item.id, item])),
    [searchCatalog]
  );

  const indexPayload = useMemo<SearchIndexItem[]>(
    () =>
      searchCatalog.map(({ id, title, filterKey, meta, keywords }) => ({
        id,
        title,
        filterKey,
        meta,
        keywords,
      })),
    [searchCatalog]
  );

  // Off-main-thread Web Worker search with 65ms debounce
  const { matchedIds, isFiltering } = useCatalogSearch(indexPayload, query, activeFilter);

  const results = useMemo(
    () =>
      matchedIds
        .slice(0, 36)
        .map((id) => searchById.get(id))
        .filter((item): item is SearchResultItem => Boolean(item)),
    [matchedIds, searchById]
  );

  const handleVoiceClick = () => {
    setVoiceActive(true);
    window.setTimeout(() => {
      setQuery('Solaris');
      setVoiceActive(false);
    }, 650);
  };

  return (
    <div className="flex flex-1 min-w-0 flex-col gap-7">
      {/* Search Bar & Filters */}
      <section aria-label="Search Controls" className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-5 h-5 w-5 -translate-y-1/2 text-primary"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search movies, series, or live channels..."
              aria-label="Search catalog"
              className="w-full rounded-full border border-outline bg-surface-container py-3.5 pr-6 pl-14 font-body text-[19px] text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <button
            type="button"
            onClick={handleVoiceClick}
            className={`inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full border px-6 py-3.5 font-label text-base font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
              voiceActive
                ? 'border-primary bg-primary text-on-primary'
                : 'border-outline bg-surface-container text-on-surface hover:border-primary'
            }`}
          >
            <Mic className="h-5 w-5" aria-hidden="true" />
            <span>{voiceActive ? 'Listening...' : 'Voice'}</span>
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
                className={`cursor-pointer rounded-full px-5 py-2 font-label text-base font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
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

      {/* Main Split: D-Pad Keyboard (4 cols) + Results Grid (8 cols) */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* On-Screen D-Pad Keyboard */}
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
            {LETTERS.map((letter) => (
              <button
                key={letter}
                type="button"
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
              Popular Searches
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

        {/* Results Grid */}
        <section
          aria-labelledby="results-heading"
          className="flex flex-col gap-5 lg:col-span-8"
        >
          <div className="flex items-center justify-between gap-4">
            <h1
              id="results-heading"
              className="font-headline text-[26px] font-bold text-on-surface lg:text-[32px]"
            >
              Top Results
            </h1>
            <span className="font-body text-base font-medium text-on-surface-variant tabular-nums">
              {isFiltering
                ? 'Searching...'
                : `${results.length} ${results.length === 1 ? 'title' : 'titles'}`}
            </span>
          </div>

          {results.length === 0 ? (
            <div className="flex flex-col items-center gap-4 rounded-2xl border border-outline bg-surface-container p-10 text-center">
              <p className="font-body text-lg text-on-surface-variant">
                No matching titles found. Try clearing your filter or search query.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveFilter('All');
                }}
                className="cursor-pointer rounded-full bg-primary px-6 py-2.5 font-label text-base font-semibold text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Reset Search
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((item, idx) => {
                const isFirst = idx === 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.isLive) {
                        const ch =
                          liveChannels.find((c) => c.id === item.id) ??
                          LIVE_CHANNELS[0];
                        onTuneChannel(ch);
                      } else {
                        onOpenDetail(item.id);
                      }
                    }}
                    className={`flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl bg-surface-container text-left transition-transform duration-150 focus:outline-none focus:ring-[3px] focus:ring-primary ${
                      isFirst
                        ? 'ring-[3px] ring-primary tv-focus-card'
                        : 'border border-outline hover:scale-[1.03] hover:ring-2 hover:ring-primary'
                    }`}
                  >
                    <div className="aspect-video w-full bg-surface-container-high">
                      <TvImage src={item.image} alt={item.title} width={380} height={214} />
                    </div>
                    <div className="flex flex-col gap-1 p-4">
                      <span className="truncate font-headline text-[20px] font-semibold text-on-surface">
                        {item.title}
                      </span>
                      <span
                        className={`truncate font-body text-sm ${
                          isFirst ? 'text-primary' : 'text-on-surface-variant'
                        }`}
                      >
                        {item.meta}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
