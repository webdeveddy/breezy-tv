import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Delete, Hash, Mic, Play, Radio, Search, Sparkles, Tag, Tv, X } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import { useAutoLoadMore } from '../hooks/useAutoLoadMore';
import { useBrowseViewMode } from '../hooks/useBrowseViewMode';
import {
  getAutocompleteSuggestions,
  runSmartCatalogSearch,
  type AutocompleteSuggestion,
  type ScoredSearchChannel,
} from '../services/smartSearchEngine';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';
import { ChannelArtwork } from './ChannelArtwork';
import {
  AutoLoadSentinel,
  ChannelListRow,
  FavoriteHeartButton,
  ViewModeToggle,
} from './ChannelListRow';

interface SearchViewProps {
  layout: AdaptiveLayoutState;
  liveChannels: LiveChannel[];
  favoriteIds?: string[];
  query: string;
  /** Increments whenever an Alexa / Voice search triggers from any screen */
  voiceSearchNonce?: number;
  lastVoiceSource?: 'alexa' | 'voice' | 'manual';
  onToggleFavorite?: (id: string, label: string) => void;
  onQueryChange: (next: string) => void;
  onActivateVoiceSearch: () => void;
  onOpenDetail: (id: string) => void;
  onWatchLive: (channel: LiveChannel) => void;
}

const SEARCH_FILTERS = [
  'All',
  'Live TV',
  'Movies',
  'TV Series',
  'Sports',
  'News',
  'Action',
  'Comedy',
  'Drama',
  'Horror',
  'Sci-Fi',
  'Crime & Mystery',
  'Reality & Game',
  'Documentaries',
  'Kids & Family',
  'Anime',
  'Food & Lifestyle',
  'Gaming & Tech',
  'Music',
  'Western & Classics',
  'International',
] as const;

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const;
const POPULAR_SEARCHES = [
  'Action',
  'Comedy',
  'Horror',
  'Sci-Fi',
  'Sports',
  'News',
  'True Crime',
  'Anime',
  'Kids',
  '24/7',
  'Cooking',
  'Music',
] as const;

interface SearchResultCardProps {
  item: ScoredSearchChannel;
  defaultFocus?: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: (id: string, label: string) => void;
  onWatchLive: (channel: LiveChannel) => void;
  onOpenDetail: (id: string) => void;
  onFocusItem?: () => void;
}

const SearchResultCard = memo(function SearchResultCard({
  item,
  defaultFocus = false,
  isFavorite = false,
  onToggleFavorite,
  onWatchLive,
  onOpenDetail,
  onFocusItem,
}: SearchResultCardProps) {
  const { channel: ch, badge, matchedProgramTitle } = item;
  const isStrongMatch = badge === 'Exact Match' || badge === 'On Now' || badge === 'Channel Match';

  return (
    <div className="cv-auto-card flex h-full flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container transition-transform duration-150 hover:border-primary">
      <div className="relative aspect-video w-full">
        <button
          type="button"
          onClick={() => onWatchLive(ch)}
          onFocus={onFocusItem}
          className="h-full w-full cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ChannelArtwork channel={ch} showLiveBadge showSourceBadge />
        </button>
        {onToggleFavorite && (
          <FavoriteHeartButton
            overlay
            isFavorite={isFavorite}
            channelName={ch.name}
            onFocus={onFocusItem}
            onToggle={() => onToggleFavorite(ch.id, ch.name)}
            className="absolute top-2.5 right-2.5 z-30"
          />
        )}
      </div>
      <div className="flex flex-1 flex-col justify-between gap-2.5 p-4">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-label text-xs font-semibold text-primary tabular-nums">
              CH {ch.number} · {ch.mainCategory}
            </span>
            <span
              className={`shrink-0 font-label text-[11px] font-bold whitespace-nowrap ${
                isStrongMatch ? 'text-accent-teal' : 'text-on-surface-variant'
              }`}
            >
              {badge}
            </span>
          </div>
          <span className="truncate font-headline text-lg font-semibold text-on-surface">
            {ch.name}
          </span>
          <span className="truncate font-body text-xs text-on-surface-variant">
            {matchedProgramTitle && matchedProgramTitle !== ch.currentShow
              ? `Next: ${matchedProgramTitle}`
              : ch.currentShow}
          </span>
        </div>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            data-default-focus={defaultFocus ? 'true' : undefined}
            onClick={() => onWatchLive(ch)}
            onFocus={onFocusItem}
            className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 font-label text-xs font-semibold text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            <span>Watch</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenDetail(ch.id)}
            onFocus={onFocusItem}
            className="min-h-[40px] cursor-pointer rounded-full border border-outline bg-surface-container-low px-3.5 py-1.5 font-label text-xs font-semibold text-on-surface hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Guide
          </button>
        </div>
      </div>
    </div>
  );
});

function SuggestionIcon({ type }: { type: AutocompleteSuggestion['type'] }) {
  switch (type) {
    case 'channel':
      return <Radio className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />;
    case 'show':
      return <Tv className="h-3.5 w-3.5 shrink-0 text-accent-teal" aria-hidden="true" />;
    case 'number':
      return <Hash className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />;
    default:
      return <Tag className="h-3.5 w-3.5 shrink-0 text-on-surface-variant" aria-hidden="true" />;
  }
}

export function SearchView({
  layout,
  liveChannels,
  favoriteIds = [],
  query,
  voiceSearchNonce = 0,
  lastVoiceSource = 'manual',
  onToggleFavorite,
  onQueryChange,
  onActivateVoiceSearch,
  onOpenDetail,
  onWatchLive,
}: SearchViewProps) {
  const pageSize = layout.isLowRam ? 15 : 24;
  const [activeFilter, setActiveFilter] = useState<(typeof SEARCH_FILTERS)[number]>('All');
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(-1);
  const { viewMode, setViewMode } = useBrowseViewMode();
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const resultsSectionRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Keep keystrokes & autocomplete instant while deferring large result grid re-renders
  const deferredQuery = useDeferredValue(query);

  const setQuery = (updater: string | ((prev: string) => string)) => {
    setSuggestionsDismissed(false);
    setHighlightedIdx(-1);
    if (typeof updater === 'function') {
      onQueryChange(updater(query));
    } else {
      onQueryChange(updater);
    }
  };

  // Instant (<1ms) autocomplete suggestions powered by WeakMap catalog index
  const autocompleteSuggestions = useMemo(() => {
    if (suggestionsDismissed || !query.trim()) return [];
    return getAutocompleteSuggestions(liveChannels, query, 7);
  }, [liveChannels, query, suggestionsDismissed]);

  // Inline ghost completion suffix when the top suggestion starts with the exact typed prefix
  const inlineGhostCompletion = useMemo(() => {
    const trimmed = query.trimStart();
    if (!trimmed || autocompleteSuggestions.length === 0) return null;
    const top = autocompleteSuggestions[0].label;
    if (top.toLowerCase().startsWith(trimmed.toLowerCase()) && top.length > trimmed.length) {
      return {
        full: top,
        suffix: top.slice(trimmed.length),
      };
    }
    return null;
  }, [autocompleteSuggestions, query]);

  const applyAutocomplete = (suggestion: AutocompleteSuggestion) => {
    onQueryChange(suggestion.label);
    setSuggestionsDismissed(true);
    setHighlightedIdx(-1);
  };

  // Whenever an Alexa or Voice search fires from anywhere in the app,
  // reset category filter to 'All' and focus the top result or top recommended alternative.
  useEffect(() => {
    if (voiceSearchNonce === 0) return;
    setActiveFilter('All');
    setSuggestionsDismissed(true);
    const raf = requestAnimationFrame(() => {
      const container = resultsSectionRef.current;
      if (!container) return;
      const topBtn =
        container.querySelector<HTMLElement>('[data-default-focus="true"]:not([disabled])') ??
        container.querySelector<HTMLElement>('button:not([disabled])');
      if (topBtn) {
        if (layout.isTvMode) {
          document.documentElement.classList.add('keyboard-nav');
        }
        topBtn.focus({ preventScroll: true });
      }
      window.scrollTo({ top: 0, behavior: layout.isTvMode ? 'auto' : 'smooth' });
    });
    return () => cancelAnimationFrame(raf);
  }, [layout.isTvMode, voiceSearchNonce]);

  const searchOutcome = useMemo(
    () =>
      runSmartCatalogSearch(liveChannels, deferredQuery, activeFilter, {
        maxMatches: 240,
        maxRecommendations: 36,
      }),
    [activeFilter, deferredQuery, liveChannels]
  );

  const hasQuery = deferredQuery.trim().length > 0;
  const primaryMatches = searchOutcome.matches;
  const recommendations = searchOutcome.recommendations;
  const showVoiceBadge = hasQuery && voiceSearchNonce > 0 && lastVoiceSource !== 'manual';

  // Auto-load more search results seamlessly on scroll or Fire TV D-Pad focus near end
  const {
    visibleLimit,
    hasMore,
    sentinelRef,
    handleItemFocusNearEnd,
  } = useAutoLoadMore({
    totalCount: primaryMatches.length,
    pageSize,
    resetKey: `${activeFilter}:${deferredQuery.trim().toLowerCase()}`,
  });

  const renderedMatches = useMemo(
    () => primaryMatches.slice(0, visibleLimit),
    [primaryMatches, visibleLimit]
  );

  const headingLabel = !hasQuery
    ? 'Top Live Channels'
    : primaryMatches.length > 0
      ? searchOutcome.matchMode === 'closest'
        ? `Closest Matches for "${deferredQuery.trim()}"`
        : `Results for "${deferredQuery.trim()}"`
      : `Closest Matches for "${deferredQuery.trim()}"`;

  return (
    <div className="flex flex-1 min-w-0 flex-col gap-7">
      {/* Search Bar, Live Autocomplete & Category Filters */}
      <section aria-label="Search Controls" className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-5 z-10 h-5 w-5 -translate-y-1/2 text-primary"
              aria-hidden="true"
            />

            {/* Inline Tab-to-complete ghost preview */}
            {inlineGhostCompletion && !query.endsWith('  ') && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center overflow-hidden rounded-full py-3.5 pr-24 pl-14 font-body text-[18px] whitespace-pre sm:text-[19px]"
              >
                <span className="invisible">{query}</span>
                <span className="text-on-surface-variant/45">{inlineGhostCompletion.suffix}</span>
              </div>
            )}

            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-autocomplete="both"
              aria-expanded={autocompleteSuggestions.length > 0}
              aria-controls="breezy-search-autocomplete"
              data-default-focus={!layout.isTvMode && !hasQuery ? 'true' : undefined}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setSuggestionsDismissed(false)}
              onKeyDown={(e) => {
                if (e.key === 'Tab' && inlineGhostCompletion) {
                  e.preventDefault();
                  applyAutocomplete(autocompleteSuggestions[0]);
                  return;
                }
                if (
                  e.key === 'ArrowRight' &&
                  inlineGhostCompletion &&
                  e.currentTarget.selectionStart === query.length
                ) {
                  e.preventDefault();
                  applyAutocomplete(autocompleteSuggestions[0]);
                  return;
                }
                if (e.key === 'ArrowDown' && autocompleteSuggestions.length > 0) {
                  e.preventDefault();
                  setHighlightedIdx((prev) => (prev + 1) % autocompleteSuggestions.length);
                  return;
                }
                if (e.key === 'ArrowUp' && autocompleteSuggestions.length > 0 && highlightedIdx >= 0) {
                  e.preventDefault();
                  setHighlightedIdx((prev) =>
                    prev <= 0 ? autocompleteSuggestions.length - 1 : prev - 1
                  );
                  return;
                }
                if (e.key === 'Enter' && highlightedIdx >= 0 && autocompleteSuggestions[highlightedIdx]) {
                  e.preventDefault();
                  applyAutocomplete(autocompleteSuggestions[highlightedIdx]);
                  return;
                }
                if (e.key === 'Escape') {
                  setSuggestionsDismissed(true);
                  setHighlightedIdx(-1);
                }
              }}
              placeholder="Search live channels, shows, genres, or channel #..."
              aria-label="Search live channels"
              className="relative w-full rounded-full border border-outline bg-surface-container/90 py-3.5 pr-24 pl-14 font-body text-[18px] text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary sm:text-[19px]"
            />

            <div className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1.5">
              {inlineGhostCompletion && !layout.isTouchDevice && (
                <button
                  type="button"
                  onClick={() => applyAutocomplete(autocompleteSuggestions[0])}
                  title="Accept auto-complete (Tab)"
                  className="hidden cursor-pointer rounded-md border border-outline bg-surface-container-high px-2 py-0.5 font-label text-[11px] font-bold text-primary hover:border-primary sm:inline-flex"
                >
                  TAB
                </button>
              )}
              {query.length > 0 && (
                <button
                  type="button"
                  aria-label="Clear search query"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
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

        {/* Live Auto-Complete Suggestions Strip (works seamlessly with Typing & Fire TV D-Pad Keypad) */}
        {autocompleteSuggestions.length > 0 && (
          <div
            id="breezy-search-autocomplete"
            role="listbox"
            aria-label="Auto-complete suggestions"
            className="flex flex-col gap-2 rounded-2xl border border-primary/35 bg-surface-container/95 p-3 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="font-label text-xs font-bold tracking-wider text-primary uppercase">
                Suggestions
              </span>
              <span className="font-label text-[11px] text-on-surface-variant">
                Select to auto-complete{!layout.isTouchDevice ? ' · Tab for top match' : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {autocompleteSuggestions.map((item, idx) => {
                const isHighlighted = idx === highlightedIdx;
                return (
                  <div
                    key={item.id}
                    role="option"
                    aria-selected={isHighlighted}
                    className={`inline-flex max-w-full items-center overflow-hidden rounded-full border transition-colors ${
                      isHighlighted
                        ? 'border-primary bg-primary/20'
                        : 'border-outline bg-surface-container-low hover:border-primary/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => applyAutocomplete(item)}
                      className="inline-flex min-h-[38px] max-w-[260px] cursor-pointer items-center gap-2 px-3.5 py-1.5 text-left focus:outline-none"
                    >
                      <SuggestionIcon type={item.type} />
                      <span className="truncate font-label text-sm font-semibold text-on-surface">
                        {item.label}
                      </span>
                      {item.subLabel && (
                        <span className="hidden truncate font-body text-xs text-on-surface-variant sm:inline">
                          · {item.subLabel}
                        </span>
                      )}
                    </button>
                    {item.channel && (
                      <button
                        type="button"
                        aria-label={`Watch ${item.channel.name} now`}
                        onClick={() => onWatchLive(item.channel!)}
                        className="inline-flex h-[38px] shrink-0 cursor-pointer items-center justify-center border-l border-outline/70 bg-primary/15 px-2.5 text-primary transition-colors hover:bg-primary hover:text-on-primary focus:outline-none"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div
          role="tablist"
          aria-label="Search Categories"
          className="flex items-center gap-2 overflow-x-auto pb-1"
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
                className={`min-h-[42px] shrink-0 cursor-pointer rounded-full px-4 py-1.5 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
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

      {/* Main Split: D-Pad Keyboard (TV/Non-Touch) + Results & Recommended Alternatives */}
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

            {/* Letters A–Z + Space & Backspace */}
            <div className="grid grid-cols-6 gap-2">
              {LETTERS.map((letter, idx) => (
                <button
                  key={letter}
                  type="button"
                  data-default-focus={
                    layout.isTvMode &&
                    idx === 0 &&
                    (!hasQuery || (primaryMatches.length === 0 && recommendations.length === 0))
                      ? 'true'
                      : undefined
                  }
                  onClick={() => setQuery((prev) => prev + letter.toLowerCase())}
                  className="h-10 cursor-pointer rounded-lg border border-outline bg-surface-container font-headline text-[17px] font-semibold text-on-surface transition-colors hover:border-primary focus:bg-primary focus:text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {letter}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setQuery((prev) => prev + ' ')}
                className="col-span-2 h-10 cursor-pointer rounded-lg border border-outline bg-surface-container font-label text-xs font-bold tracking-wide text-on-surface transition-colors hover:border-primary focus:bg-primary focus:text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                SPACE
              </button>

              <button
                type="button"
                aria-label="Backspace"
                onClick={() => setQuery((prev) => prev.slice(0, -1))}
                className="col-span-2 flex h-10 cursor-pointer items-center justify-center rounded-lg border border-outline bg-surface-container-high text-on-surface transition-colors hover:border-primary focus:bg-primary focus:text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Delete className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Number Pad 1–9, 0 (for channel numbers, 24/7, 4K, 80s, 90s, F1, etc.) */}
            <div className="flex flex-col gap-2 border-t border-outline/60 pt-3">
              <span className="font-label text-xs font-semibold text-on-surface-variant">
                Numbers (0–9)
              </span>
              <div className="grid grid-cols-5 gap-2">
                {NUMBERS.map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    aria-label={`Number ${digit}`}
                    onClick={() => setQuery((prev) => prev + digit)}
                    className="h-10 cursor-pointer rounded-lg border border-primary/35 bg-surface-container font-headline text-[17px] font-bold text-primary tabular-nums transition-colors hover:border-primary hover:bg-surface-container-high focus:bg-primary focus:text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {digit}
                  </button>
                ))}
              </div>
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
                    onClick={() => {
                      onQueryChange(term);
                      setSuggestionsDismissed(true);
                    }}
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
                onClick={() => {
                  onQueryChange(term);
                  setSuggestionsDismissed(true);
                }}
                className="min-h-[40px] cursor-pointer rounded-full border border-outline bg-surface-container px-4 py-1.5 font-label text-sm font-semibold text-on-surface-variant active:border-primary active:text-primary"
              >
                {term}
              </button>
            ))}
          </div>
        )}

        {/* Live Channel Results + Recommended Alternatives & Similar Shows */}
        <section
          ref={resultsSectionRef}
          aria-labelledby="results-heading"
          className={`flex flex-col gap-8 ${
            layout.isTvMode || !layout.isTouchDevice ? 'lg:col-span-8' : 'lg:col-span-12'
          }`}
        >
          {/* Tier 1: Exact Matches or Closest Matches */}
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <h1
                  id="results-heading"
                  className="font-headline text-[24px] font-bold text-on-surface lg:text-[30px]"
                >
                  {headingLabel}
                </h1>
                {showVoiceBadge && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/50 bg-primary/15 px-3 py-1 font-label text-xs font-bold text-primary">
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{lastVoiceSource === 'alexa' ? 'Alexa Search' : 'Voice Search'}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="font-body text-sm font-medium text-on-surface-variant tabular-nums sm:text-base">
                  {primaryMatches.length > 0
                    ? `${primaryMatches.length} ${primaryMatches.length === 1 ? 'match' : 'matches'}`
                    : recommendations.length > 0
                      ? `${recommendations.length} alternatives`
                      : '0 channels'}
                </span>
                <ViewModeToggle mode={viewMode} onChange={setViewMode} compact />
              </div>
            </div>

            {primaryMatches.length === 0 ? (
              <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-outline bg-surface-container p-6 sm:flex-row sm:items-center">
                <div className="flex flex-col gap-1">
                  <span className="font-headline text-lg font-semibold text-on-surface">
                    No exact live channel match for &ldquo;{deferredQuery.trim()}&rdquo;
                  </span>
                  <p className="font-body text-sm text-on-surface-variant">
                    {recommendations.length > 0
                      ? 'Explore the closest recommended alternatives and similar shows airing live below.'
                      : 'Try speaking a genre, show, or channel name with Alexa, or reset your filter.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onActivateVoiceSearch}
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-primary px-5 py-2 font-label text-sm font-semibold text-on-primary focus:outline-none whitespace-nowrap"
                  >
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    <span>Try Voice Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setActiveFilter('All');
                    }}
                    className="min-h-[44px] cursor-pointer rounded-full border border-outline bg-surface-container-low px-5 py-2 font-label text-sm font-semibold text-on-surface hover:border-primary focus:outline-none whitespace-nowrap"
                  >
                    Reset Search
                  </button>
                </div>
              </div>
            ) : viewMode === 'list' ? (
              <div className="flex flex-col gap-2.5">
                {renderedMatches.map((item, idx) => {
                  const isStrongMatch =
                    item.badge === 'Exact Match' ||
                    item.badge === 'On Now' ||
                    item.badge === 'Channel Match';
                  return (
                    <ChannelListRow
                      key={item.channel.id}
                      channel={item.channel}
                      defaultFocus={hasQuery && idx === 0}
                      isFavorite={favoriteSet.has(item.channel.id)}
                      badgeText={item.badge}
                      badgeStrong={isStrongMatch}
                      subtitleOverride={
                        item.matchedProgramTitle && item.matchedProgramTitle !== item.channel.currentShow
                          ? `Next: ${item.matchedProgramTitle}`
                          : item.channel.currentShow
                      }
                      onPrimaryClick={() => onWatchLive(item.channel)}
                      onFocusItem={() => handleItemFocusNearEnd(idx)}
                      onToggleFavorite={
                        onToggleFavorite
                          ? () => onToggleFavorite(item.channel.id, item.channel.name)
                          : undefined
                      }
                      onOpenDetail={() => onOpenDetail(item.channel.id)}
                    />
                  );
                })}
                <AutoLoadSentinel
                  sentinelRef={sentinelRef}
                  hasMore={hasMore}
                  shownCount={renderedMatches.length}
                  totalCount={primaryMatches.length}
                  label="results"
                />
              </div>
            ) : (
              <>
                <div
                  className="grid items-stretch gap-5"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, Math.min(layout.cardColumns, 3))}, minmax(0, 1fr))`,
                  }}
                >
                  {renderedMatches.map((item, idx) => (
                    <SearchResultCard
                      key={item.channel.id}
                      item={item}
                      defaultFocus={hasQuery && idx === 0}
                      isFavorite={favoriteSet.has(item.channel.id)}
                      onToggleFavorite={onToggleFavorite}
                      onWatchLive={onWatchLive}
                      onOpenDetail={onOpenDetail}
                      onFocusItem={() => handleItemFocusNearEnd(idx)}
                    />
                  ))}
                </div>
                <AutoLoadSentinel
                  sentinelRef={sentinelRef}
                  hasMore={hasMore}
                  shownCount={renderedMatches.length}
                  totalCount={primaryMatches.length}
                  label="results"
                />
              </>
            )}
          </div>

          {/* Tier 2: Recommended Alternatives & Similar Shows */}
          {hasQuery && recommendations.length > 0 && (
            <div
              aria-labelledby="recommended-alternatives-heading"
              className="flex flex-col gap-5 border-t border-outline/70 pt-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />
                  <h2
                    id="recommended-alternatives-heading"
                    className="font-headline text-[20px] font-bold text-on-surface lg:text-[24px]"
                  >
                    {searchOutcome.recommendationHeading}
                  </h2>
                </div>
                <span className="font-body text-xs font-medium text-on-surface-variant tabular-nums sm:text-sm">
                  {recommendations.length} similar picks airing now
                </span>
              </div>

              {viewMode === 'list' ? (
                <div className="flex flex-col gap-2.5">
                  {recommendations.map((item, idx) => (
                    <ChannelListRow
                      key={item.channel.id}
                      channel={item.channel}
                      defaultFocus={primaryMatches.length === 0 && idx === 0}
                      isFavorite={favoriteSet.has(item.channel.id)}
                      badgeText={item.badge}
                      onPrimaryClick={() => onWatchLive(item.channel)}
                      onToggleFavorite={
                        onToggleFavorite
                          ? () => onToggleFavorite(item.channel.id, item.channel.name)
                          : undefined
                      }
                      onOpenDetail={() => onOpenDetail(item.channel.id)}
                    />
                  ))}
                </div>
              ) : (
                <div
                  className="grid items-stretch gap-5"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, Math.min(layout.cardColumns, 3))}, minmax(0, 1fr))`,
                  }}
                >
                  {recommendations.map((item, idx) => (
                    <SearchResultCard
                      key={item.channel.id}
                      item={item}
                      defaultFocus={primaryMatches.length === 0 && idx === 0}
                      isFavorite={favoriteSet.has(item.channel.id)}
                      onToggleFavorite={onToggleFavorite}
                      onWatchLive={onWatchLive}
                      onOpenDetail={onOpenDetail}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
