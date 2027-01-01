import { memo, useMemo, useState } from 'react';
import { Clapperboard, Heart, Info, Play, SlidersHorizontal } from 'lucide-react';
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

interface SeriesViewProps {
  layout: AdaptiveLayoutState;
  liveChannels: LiveChannel[];
  favoriteIds?: string[];
  isSyncingPlaylists: boolean;
  onToggleFavorite?: (id: string, label: string) => void;
  onOpenDetail: (id: string) => void;
  onWatchLive: (channel: LiveChannel) => void;
  onOpenSourcesSettings: () => void;
}

const SERIES_TABS = [
  'All Shows',
  'Comedy & Sitcoms',
  'Drama',
  'Crime & Mystery',
  'True Crime',
  'Action & Adventure',
  'Sci-Fi & Fantasy',
  'Horror & Supernatural',
  'Reality & Competition',
  'Game Shows',
  'Documentary & Nature',
  'Kids & Family',
  'Anime & Animation',
  'Food & Cooking',
  'Home & Lifestyle',
  'Talk & Late Night',
  'Gaming & Tech',
  'Classic TV & Retro',
  'Music & Culture',
] as const;

type SeriesGenreTab = (typeof SERIES_TABS)[number];

interface SeriesRule {
  tab: Exclude<SeriesGenreTab, 'All Shows'>;
  mainMatch?: LiveChannel['mainCategory'];
  legacyCat?: LiveChannel['category'];
  pattern: RegExp;
}

const SERIES_GENRE_RULES: readonly SeriesRule[] = [
  { tab: 'Comedy & Sitcoms', mainMatch: 'Comedy', pattern: /\b(comedy|sitcom|stand-?up|funny|laugh|humor|improv|failarmy)\b/ },
  { tab: 'Drama', pattern: /\b(drama|soap|telenovela|heartland|degrassi|beverly hills|romance|prestige)\b/ },
  { tab: 'Crime & Mystery', mainMatch: 'Crime & Mystery', pattern: /\b(crime|mystery|detective|csi|ncis|midsomer|matlock|perry mason|police|law)\b/ },
  { tab: 'True Crime', pattern: /\b(true crime|forensic|cold case|court|judge|unsolved|murder|first 48|dateline|48 hours|investigation)\b/ },
  { tab: 'Action & Adventure', pattern: /\b(action|adventure|macgyver|baywatch|thriller|hero|spy|survival)\b/ },
  { tab: 'Sci-Fi & Fantasy', pattern: /\b(sci-?fi|scifi|fantasy|star trek|doctor who|stargate|space|alien|future)\b/ },
  { tab: 'Horror & Supernatural', pattern: /\b(horror|supernatural|paranormal|ghost|ufo|haunted|terror|monster|zombie)\b/ },
  { tab: 'Reality & Competition', mainMatch: 'Reality & Game Shows', pattern: /\b(reality|survivor|bachelor|hell'?s kitchen|masterchef|top chef|pawn|storage|auction|talent|bar rescue|shark tank)\b/ },
  { tab: 'Game Shows', pattern: /\b(game show|feud|jeopardy|wheel of fortune|price is right|deal or no deal|trivia|quiz)\b/ },
  { tab: 'Documentary & Nature', mainMatch: 'Documentary & Science', legacyCat: 'Documentaries', pattern: /\b(doc|documentary|nature|wildlife|science|history|discovery|nat geo|travel)\b/ },
  { tab: 'Kids & Family', mainMatch: 'Kids & Animation', legacyCat: 'Kids', pattern: /\b(kids|family|preschool|nick|disney|pbs kids|treehouse)\b/ },
  { tab: 'Anime & Animation', mainMatch: 'Anime', pattern: /\b(anime|manga|crunchyroll|cartoon|toon|animation|pokemon|naruto|one piece|dragon ball)\b/ },
  { tab: 'Food & Cooking', pattern: /\b(food|cooking|kitchen|chef|tasty|culinary|bake|recipe|gordon)\b/ },
  { tab: 'Home & Lifestyle', mainMatch: 'Entertainment & Lifestyle', pattern: /\b(home|hgtv|diy|design|garden|real estate|property|fashion|beauty|fitness|wellness|pets|automotive)\b/ },
  { tab: 'Talk & Late Night', pattern: /\b(talk|late night|pop culture|celebrity|interview|conan|tonight|daily show)\b/ },
  { tab: 'Gaming & Tech', mainMatch: 'Gaming & Tech', pattern: /\b(gaming|esports|gamer|twitch|ign|arcade|minecraft|tech|gadget)\b/ },
  { tab: 'Classic TV & Retro', pattern: /\b(classic|retro|vintage|oldies|throwback|50s|60s|70s|80s|90s|bonanza|love boat|three'?s company)\b/ },
  { tab: 'Music & Culture', mainMatch: 'Music & Radio', pattern: /\b(music|mtv|vevo|concert|radio|rock|pop|hip-?hop|jazz|country|culture|art)\b/ },
];

const SeriesGridCard = memo(function SeriesGridCard({
  channel,
  isFavorite,
  onToggleFavorite,
  onOpenDetail,
  onFocusItem,
}: {
  channel: LiveChannel;
  isFavorite: boolean;
  onToggleFavorite?: (id: string, label: string) => void;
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
            {channel.mainCategory} · CH {channel.number}
          </span>
          <span className="truncate font-headline text-lg font-semibold text-on-surface">
            {channel.name}
          </span>
          <span className="truncate font-body text-sm text-on-surface-variant">
            {channel.currentShow}
          </span>
        </div>
      </button>
      {onToggleFavorite && (
        <FavoriteHeartButton
          overlay
          isFavorite={isFavorite}
          channelName={channel.name}
          onFocus={onFocusItem}
          onToggle={() => onToggleFavorite(channel.id, channel.name)}
          className="absolute top-2.5 right-2.5 z-30"
        />
      )}
    </div>
  );
});

export function SeriesView({
  layout,
  liveChannels,
  favoriteIds = [],
  isSyncingPlaylists,
  onToggleFavorite,
  onOpenDetail,
  onWatchLive,
  onOpenSourcesSettings,
}: SeriesViewProps) {
  const pageSize = layout.isLowRam ? 16 : 24;
  const [activeTab, setActiveTab] = useState<SeriesGenreTab>('All Shows');
  const { viewMode, setViewMode } = useBrowseViewMode();

  const allSeriesChannels = useMemo(
    () =>
      liveChannels.filter(
        (c) =>
          c.category === 'Entertainment' ||
          c.category === 'Documentaries' ||
          c.category === 'Kids' ||
          c.mainCategory === 'TV Series & 24/7' ||
          c.mainCategory === 'Comedy' ||
          c.mainCategory === 'Crime & Mystery' ||
          c.mainCategory === 'Reality & Game Shows' ||
          c.mainCategory === 'Anime' ||
          c.mainCategory === 'Gaming & Tech'
      ),
    [liveChannels]
  );

  // Single-pass genre bucketing so switching genre tabs is O(1) instant
  const channelsByTab = useMemo(() => {
    const map = new Map<SeriesGenreTab, LiveChannel[]>();
    map.set('All Shows', allSeriesChannels);
    for (const rule of SERIES_GENRE_RULES) {
      map.set(rule.tab, []);
    }
    for (let i = 0; i < allSeriesChannels.length; i += 1) {
      const ch = allSeriesChannels[i];
      const hay = `${ch.mainCategory} ${ch.subCategory} ${ch.name} ${ch.groupTitle ?? ''} ${ch.currentShow} ${ch.description}`.toLowerCase();
      for (let r = 0; r < SERIES_GENRE_RULES.length; r += 1) {
        const rule = SERIES_GENRE_RULES[r];
        if (
          (rule.mainMatch && ch.mainCategory === rule.mainMatch) ||
          (rule.legacyCat && ch.category === rule.legacyCat) ||
          rule.pattern.test(hay)
        ) {
          map.get(rule.tab)!.push(ch);
        }
      }
    }
    return map;
  }, [allSeriesChannels]);

  const filteredChannels = channelsByTab.get(activeTab) ?? allSeriesChannels;

  const {
    visibleLimit,
    hasMore,
    sentinelRef,
    handleItemFocusNearEnd,
  } = useAutoLoadMore({
    totalCount: filteredChannels.length,
    pageSize,
    resetKey: activeTab,
  });

  const renderedChannels = useMemo(
    () => filteredChannels.slice(0, visibleLimit),
    [filteredChannels, visibleLimit]
  );

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const featured = filteredChannels[0] ?? allSeriesChannels[0] ?? null;
  const isFeaturedSaved = featured ? favoriteSet.has(featured.id) : false;

  if (!featured) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 rounded-3xl border border-outline bg-surface-container p-10 text-center">
        <Clapperboard className="h-10 w-10 text-primary" aria-hidden="true" />
        <h1 className="font-headline text-2xl font-bold text-on-surface">
          {isSyncingPlaylists ? 'Loading Series & TV Channels...' : 'No Series Channels Active'}
        </h1>
        <p className="max-w-md font-body text-base text-on-surface-variant">
          {isSyncingPlaylists
            ? 'Syncing verified FAST entertainment, documentary, and kids channels.'
            : 'Enable Pluto TV, Plex, Samsung TV Plus, or curated categories under Sources & EPG.'}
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
      {/* 1. Featured Series / TV Show Channel Hero */}
      <section
        aria-label="Featured Series Channel"
        className="grid grid-cols-1 overflow-hidden rounded-3xl border border-outline bg-surface-container/90 shadow-2xl lg:grid-cols-12"
      >
        <div className="flex flex-col justify-between gap-5 p-6 sm:p-8 lg:col-span-7 lg:p-10">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5 font-label text-sm font-semibold text-primary">
              <span>{featured.category.toUpperCase()} · CH {featured.number}</span>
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
              onClick={() => onOpenDetail(featured.id)}
              className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full border border-outline bg-secondary/85 px-6 py-3 font-body text-base font-semibold text-on-secondary transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
            >
              <Info className="h-5 w-5" aria-hidden="true" />
              <span>Schedule &amp; Info</span>
            </button>

            {onToggleFavorite && (
              <button
                type="button"
                onClick={() => onToggleFavorite(featured.id, featured.name)}
                aria-pressed={isFeaturedSaved}
                className={`inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full border px-5 py-3 font-body text-base font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4D6D] whitespace-nowrap ${
                  isFeaturedSaved
                    ? 'border-[#FF4D6D]/70 bg-[#FF4D6D]/15 text-[#FF4D6D]'
                    : 'border-outline bg-surface-container-low text-on-surface hover:border-[#FF4D6D]/70 hover:text-[#FF4D6D]'
                }`}
              >
                <Heart
                  className={`h-5 w-5 ${isFeaturedSaved ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
                <span>{isFeaturedSaved ? 'Favorited' : 'Favorite'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="relative min-h-[200px] border-t border-outline lg:col-span-5 lg:min-h-[280px] lg:border-t-0 lg:border-l">
          <ChannelArtwork channel={featured} variant="hero" showLiveBadge showSourceBadge />
        </div>
      </section>

      {/* 2. All Popular Series & Show Genres + View Mode Toggle */}
      <section aria-label="Series Categories" className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-label text-xs font-bold tracking-wider text-on-surface-variant uppercase">
            Popular Show &amp; Series Genres
          </span>
          <div className="flex items-center gap-3">
            <span className="font-body text-sm font-medium text-on-surface-variant tabular-nums">
              {filteredChannels.length} {filteredChannels.length === 1 ? 'channel' : 'channels'}
            </span>
            <ViewModeToggle mode={viewMode} onChange={setViewMode} compact />
          </div>
        </div>
        <div
          role="tablist"
          aria-label="Filter series channels"
          className="flex items-center gap-2 overflow-x-auto pb-1"
        >
          {SERIES_TABS.map((tab) => {
            const active = activeTab === tab;
            const count = channelsByTab.get(tab)?.length ?? 0;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab)}
                className={`inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary'
                    : count === 0
                      ? 'border border-outline/60 bg-surface-container/60 text-on-surface-variant/65 hover:text-on-surface'
                      : 'border border-outline bg-surface-container text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span>{tab}</span>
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

      {/* 3. Live Series & Shows (Grid or List View with Auto-Load) */}
      {renderedChannels.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-outline bg-surface-container p-10 text-center">
          <p className="font-body text-base text-on-surface-variant">
            No show channels matched &ldquo;{activeTab}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('All Shows')}
            className="min-h-[44px] cursor-pointer rounded-full bg-primary px-6 py-2.5 font-label text-sm font-semibold text-on-primary"
          >
            Show All Shows
          </button>
        </div>
      ) : viewMode === 'list' ? (
        <section aria-label="Live Series Channels" className="flex flex-col gap-2.5">
          {renderedChannels.map((ch, idx) => (
            <ChannelListRow
              key={ch.id}
              channel={ch}
              isFavorite={favoriteSet.has(ch.id)}
              onPrimaryClick={() => onWatchLive(ch)}
              onFocusItem={() => handleItemFocusNearEnd(idx)}
              onToggleFavorite={
                onToggleFavorite ? () => onToggleFavorite(ch.id, ch.name) : undefined
              }
              onOpenDetail={() => onOpenDetail(ch.id)}
            />
          ))}
          <AutoLoadSentinel
            sentinelRef={sentinelRef}
            hasMore={hasMore}
            shownCount={renderedChannels.length}
            totalCount={filteredChannels.length}
            label="show channels"
          />
        </section>
      ) : (
        <>
          <section
            aria-label="Live Series Channels"
            className="grid items-stretch gap-5"
            style={{
              gridTemplateColumns: `repeat(${Math.max(1, Math.min(layout.cardColumns, 4))}, minmax(0, 1fr))`,
            }}
          >
            {renderedChannels.map((ch, idx) => (
              <SeriesGridCard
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
            shownCount={renderedChannels.length}
            totalCount={filteredChannels.length}
            label="show channels"
          />
        </>
      )}
    </div>
  );
}
