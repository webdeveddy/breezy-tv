import { memo, startTransition, useMemo, useState } from 'react';
import { Bell, BellRing, Layers, Play, Radio, RefreshCw, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import { useAutoLoadMore } from '../hooks/useAutoLoadMore';
import { useBrowseViewMode } from '../hooks/useBrowseViewMode';
import {
  MAIN_CATEGORIES,
  SUB_CATEGORIES_BY_MAIN,
  type MainCategory,
} from '../services/categoryNormalizer';
import { isLogoFailed, markLogoFailed } from '../services/m3uParser';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';
import { ChannelArtwork } from './ChannelArtwork';
import { AutoLoadSentinel, ChannelListRow, ViewModeToggle } from './ChannelListRow';

interface LiveTvViewProps {
  layout: AdaptiveLayoutState;
  channels: LiveChannel[];
  initialChannelId?: string;
  isSyncingPlaylists: boolean;
  isSyncingEpg: boolean;
  epgMatchedCount: number;
  onWatchLive: (channel: LiveChannel) => void;
  onOpenSourcesSettings: () => void;
  onRefreshSources: () => void;
}

type CategoryFilterMode = 'smart' | 'raw';

const SMART_MAIN_TABS: readonly ('All Channels' | MainCategory)[] = [
  'All Channels',
  ...MAIN_CATEGORIES,
];

const ChannelBadge = memo(function ChannelBadge({ channel }: { channel: LiveChannel }) {
  const [imgFailed, setImgFailed] = useState(isLogoFailed(channel.logo));

  if (channel.logo && !imgFailed) {
    return (
      <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-outline bg-surface-container-high p-1">
        <img
          src={channel.logo}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            markLogoFailed(channel.logo!);
            setImgFailed(true);
          }}
          className="h-full w-full object-contain"
        />
      </span>
    );
  }

  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-outline bg-surface-container-high font-headline text-base font-bold text-primary">
      {channel.code}
    </span>
  );
});

export function LiveTvView({
  layout,
  channels,
  initialChannelId,
  isSyncingPlaylists,
  isSyncingEpg,
  epgMatchedCount,
  onWatchLive,
  onOpenSourcesSettings,
  onRefreshSources,
}: LiveTvViewProps) {
  const pageSize = layout.isLowRam ? 16 : layout.isTvMode ? 22 : 28;
  const [filterMode, setFilterMode] = useState<CategoryFilterMode>('smart');
  const [activeMainCategory, setActiveMainCategory] = useState<'All Channels' | MainCategory>(
    'All Channels'
  );
  const [activeSubCategory, setActiveSubCategory] = useState<string>('All');
  const [activeRawGroup, setActiveRawGroup] = useState<string>('All Groups');
  const [selectedChannelId, setSelectedChannelId] = useState<string>(
    initialChannelId ?? channels[0]?.id ?? ''
  );
  const { viewMode, setViewMode } = useBrowseViewMode();
  const [selectedShow, setSelectedShow] = useState<{
    channelId: string;
    title: string;
    time: string;
    description: string;
    progress: number;
  } | null>(null);
  const [remindedIds, setRemindedIds] = useState<string[]>([]);

  // O(1) channel lookup avoids scanning thousands of channels on every focus change
  const channelById = useMemo(
    () => new Map(channels.map((c) => [c.id, c])),
    [channels]
  );

  // Count per Main Category for smart badges
  const mainCategoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    counts.set('All Channels', channels.length);
    for (const ch of channels) {
      counts.set(ch.mainCategory, (counts.get(ch.mainCategory) ?? 0) + 1);
    }
    return counts;
  }, [channels]);

  // Channels within active Smart Main Category
  const mainFilteredChannels = useMemo(() => {
    if (activeMainCategory === 'All Channels') return channels;
    return channels.filter((c) => c.mainCategory === activeMainCategory);
  }, [activeMainCategory, channels]);

  // Non-empty Sub-Category pills for the selected Main Category (auto-hides empty sub-categories)
  const availableSubCategories = useMemo(() => {
    if (filterMode !== 'smart' || activeMainCategory === 'All Channels') return [];
    const counts = new Map<string, number>();
    for (const ch of mainFilteredChannels) {
      counts.set(ch.subCategory, (counts.get(ch.subCategory) ?? 0) + 1);
    }
    const ordered = SUB_CATEGORIES_BY_MAIN[activeMainCategory];
    const nonEmpty: { label: string; count: number }[] = [];
    for (const sub of ordered) {
      const count = counts.get(sub) ?? 0;
      if (count > 0) nonEmpty.push({ label: sub, count });
    }
    // Include any extra sub-categories that exist on channels
    for (const [sub, count] of counts.entries()) {
      if (count > 0 && !nonEmpty.some((item) => item.label === sub)) {
        nonEmpty.push({ label: sub, count });
      }
    }
    return nonEmpty;
  }, [activeMainCategory, filterMode, mainFilteredChannels]);

  // Raw server groups (derived directly from raw M3U group-title / sourceName, hiding empties)
  const rawServerGroups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ch of channels) {
      const raw = ch.groupTitle?.trim() || ch.sourceName?.trim() || 'Ungrouped';
      counts.set(raw, (counts.get(raw) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 60)
      .map(([label, count]) => ({ label, count }));
  }, [channels]);

  const visibleChannels = useMemo(() => {
    if (filterMode === 'raw') {
      if (activeRawGroup === 'All Groups') return channels;
      return channels.filter(
        (c) => (c.groupTitle?.trim() || c.sourceName?.trim() || 'Ungrouped') === activeRawGroup
      );
    }
    if (activeMainCategory === 'All Channels') return channels;
    if (activeSubCategory === 'All') return mainFilteredChannels;
    return mainFilteredChannels.filter((c) => c.subCategory === activeSubCategory);
  }, [activeMainCategory, activeRawGroup, activeSubCategory, channels, filterMode, mainFilteredChannels]);

  const {
    visibleLimit,
    hasMore,
    sentinelRef,
    handleItemFocusNearEnd,
  } = useAutoLoadMore({
    totalCount: visibleChannels.length,
    pageSize,
    resetKey: `${filterMode}:${activeMainCategory}:${activeSubCategory}:${activeRawGroup}`,
  });

  const renderedChannels = useMemo(
    () => visibleChannels.slice(0, visibleLimit),
    [visibleChannels, visibleLimit]
  );

  const activeChannel =
    channelById.get(selectedChannelId) ?? visibleChannels[0] ?? channels[0];

  const previewTitle =
    selectedShow && selectedShow.channelId === activeChannel?.id
      ? selectedShow.title
      : activeChannel?.currentShow ?? 'Live Broadcast';
  const previewTime =
    selectedShow && selectedShow.channelId === activeChannel?.id
      ? selectedShow.time
      : activeChannel?.timeSlot ?? 'Live Now';
  const previewDesc =
    selectedShow && selectedShow.channelId === activeChannel?.id
      ? selectedShow.description
      : activeChannel?.description ?? '';
  const previewProgress =
    selectedShow && selectedShow.channelId === activeChannel?.id
      ? selectedShow.progress
      : activeChannel?.progress ?? 50;

  const isReminded = activeChannel ? remindedIds.includes(activeChannel.id) : false;

  const toggleReminder = () => {
    if (!activeChannel) return;
    setRemindedIds((prev) =>
      prev.includes(activeChannel.id)
        ? prev.filter((id) => id !== activeChannel.id)
        : [...prev, activeChannel.id]
    );
  };

  if (!activeChannel) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 rounded-2xl border border-outline bg-surface-container p-10 text-center">
        <Radio
          className={`h-10 w-10 text-primary ${isSyncingPlaylists ? 'animate-pulse' : ''}`}
          aria-hidden="true"
        />
        <h1 className="font-headline text-2xl font-bold text-on-surface">
          {isSyncingPlaylists ? 'Loading Live TV Channels...' : 'No Active Live Sources'}
        </h1>
        <p className="max-w-md font-body text-base text-on-surface-variant">
          {isSyncingPlaylists
            ? 'Fetching verified FTA and FAST channel playlists right now.'
            : 'Enable built-in playlists or add a custom M3U, Xtream Codes, Stalker/MAG, or HDHomeRun feed in Sources.'}
        </p>
        {!isSyncingPlaylists && (
          <button
            type="button"
            data-default-focus="true"
            onClick={onOpenSourcesSettings}
            className="min-h-[48px] cursor-pointer rounded-full bg-primary px-7 py-3 font-body text-lg font-semibold text-on-primary shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
          >
            Manage Sources
          </button>
        )}
      </div>
    );
  }

  // Canonical Material 3 List-Detail split for Medium & Expanded non-TV screens (foldables & tablets)
  const useSideBySideSplit = !layout.isTvMode && layout.useSplitLiveGuide;
  const isCompactPhone = !layout.isTvMode && !layout.useSplitLiveGuide;

  const categoryFilterBar = (
    <section aria-label="Channel Categories" className="flex flex-col gap-3">
      {/* Mode Toggle Row: Smart Categories vs Raw Server Groups + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Category Grouping Mode"
          className="inline-flex items-center rounded-full border border-outline bg-surface-container p-1"
        >
          <button
            type="button"
            aria-pressed={filterMode === 'smart'}
            onClick={() => setFilterMode('smart')}
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 font-label text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-sm whitespace-nowrap ${
              filterMode === 'smart'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Smart Categories</span>
          </button>
          <button
            type="button"
            aria-pressed={filterMode === 'raw'}
            onClick={() => setFilterMode('raw')}
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 font-label text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-sm whitespace-nowrap ${
              filterMode === 'raw'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Raw Server Groups</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-body text-xs font-medium text-on-surface-variant tabular-nums sm:text-sm">
            {isSyncingPlaylists
              ? 'Loading verified playlists...'
              : isSyncingEpg
                ? `${visibleChannels.length} channels · Updating guide...`
                : `${visibleChannels.length} channels · ${epgMatchedCount} EPG synced`}
          </span>
          <ViewModeToggle
            mode={viewMode}
            onChange={setViewMode}
            gridLabel="Guide"
            listLabel="List"
            compact
          />
          <button
            type="button"
            onClick={onOpenSourcesSettings}
            aria-label="Manage live sources"
            className="inline-flex h-11 min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-outline bg-surface-container px-3.5 font-label text-xs font-semibold text-on-surface hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-sm"
          >
            <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
            <span className="hidden sm:inline">Sources</span>
          </button>
          <button
            type="button"
            onClick={onRefreshSources}
            disabled={isSyncingPlaylists || isSyncingEpg}
            aria-label="Refresh playlists and TV guide"
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-outline bg-surface-container text-on-surface hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${isSyncingPlaylists || isSyncingEpg ? 'animate-spin text-primary' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Tier 1: All Popular Main Smart Categories OR Raw Server Groups */}
      {filterMode === 'smart' ? (
        <>
          <div
            className="flex items-center gap-2 overflow-x-auto pb-1"
            role="tablist"
            aria-label="Main Smart Categories"
          >
            {SMART_MAIN_TABS.map((category) => {
              const active = activeMainCategory === category;
              const count = mainCategoryCounts.get(category) ?? 0;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveMainCategory(category);
                    setActiveSubCategory('All');
                  }}
                  className={`inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap sm:text-base ${
                    active
                      ? 'bg-primary text-on-primary'
                      : count === 0
                        ? 'border border-outline/60 bg-surface-container/60 text-on-surface-variant/60 hover:text-on-surface'
                        : 'border border-outline bg-surface-container text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <span>{category}</span>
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

          {/* Tier 2: Horizontal Sub-Category Filter Pills (Auto-Hides Empty Sub-Categories) */}
          {availableSubCategories.length > 0 && (
            <div
              className="flex items-center gap-2 overflow-x-auto pb-1"
              role="tablist"
              aria-label={`${activeMainCategory} Sub-Categories`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeSubCategory === 'All'}
                onClick={() => setActiveSubCategory('All')}
                className={`min-h-[38px] shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 font-label text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap sm:text-sm ${
                  activeSubCategory === 'All'
                    ? 'border border-primary bg-primary/20 text-primary'
                    : 'border border-outline/80 bg-surface-container-low text-on-surface-variant hover:border-primary/60 hover:text-on-surface'
                }`}
              >
                All {activeMainCategory}
              </button>
              {availableSubCategories.map((sub) => {
                const active = activeSubCategory === sub.label;
                return (
                  <button
                    key={sub.label}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveSubCategory(sub.label)}
                    className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 font-label text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap sm:text-sm ${
                      active
                        ? 'border border-primary bg-primary/20 text-primary'
                        : 'border border-outline/80 bg-surface-container-low text-on-surface-variant hover:border-primary/60 hover:text-on-surface'
                    }`}
                  >
                    <span>{sub.label}</span>
                    <span className="text-[11px] opacity-75 tabular-nums">{sub.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div
          className="flex items-center gap-2 overflow-x-auto pb-1"
          role="tablist"
          aria-label="Raw Server Groups"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeRawGroup === 'All Groups'}
            onClick={() => setActiveRawGroup('All Groups')}
            className={`min-h-[44px] shrink-0 cursor-pointer rounded-full px-4 py-2 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
              activeRawGroup === 'All Groups'
                ? 'bg-primary text-on-primary'
                : 'border border-outline bg-surface-container text-on-surface-variant hover:text-on-surface'
            }`}
          >
            All Groups ({channels.length})
          </button>
          {rawServerGroups.map((grp) => {
            const active = activeRawGroup === grp.label;
            return (
              <button
                key={grp.label}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveRawGroup(grp.label)}
                className={`inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'border border-outline bg-surface-container text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span>{grp.label}</span>
                <span
                  className={`text-xs tabular-nums ${
                    active ? 'text-on-primary/80' : 'text-on-surface-variant/75'
                  }`}
                >
                  {grp.count}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );

  // 1. Medium / Expanded Foldables & Tablets: Canonical Side-by-Side List-Detail Split View
  if (useSideBySideSplit) {
    return (
      <div className="flex flex-1 min-w-0 flex-col gap-6">
        {categoryFilterBar}

        <div className="grid grid-cols-12 items-start gap-6">
          {/* Left Pane: Scrollable Channel List & EPG Guide */}
          <section
            aria-label="Channel List and EPG"
            className="col-span-7 flex flex-col gap-3 xl:col-span-7"
          >
            {renderedChannels.length === 0 && (
              <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-outline bg-surface-container-low p-8 text-center">
                <p className="font-headline text-lg font-semibold text-on-surface">
                  No channels in this category yet
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveMainCategory('All Channels');
                    setActiveSubCategory('All');
                    setActiveRawGroup('All Groups');
                  }}
                  className="min-h-[44px] cursor-pointer rounded-full bg-primary px-5 py-2 font-label text-sm font-semibold text-on-primary"
                >
                  Show All Channels
                </button>
              </div>
            )}
            {renderedChannels.map((ch, idx) => {
              const isSelected = ch.id === activeChannel.id;
              if (viewMode === 'list') {
                return (
                  <ChannelListRow
                    key={ch.id}
                    channel={ch}
                    isSelected={isSelected}
                    onPrimaryClick={() => {
                      setSelectedChannelId(ch.id);
                      setSelectedShow(null);
                      onWatchLive(ch);
                    }}
                    onFocusItem={() => {
                      handleItemFocusNearEnd(idx);
                      startTransition(() => {
                        setSelectedChannelId(ch.id);
                        setSelectedShow(null);
                      });
                    }}
                    onMouseEnterItem={() => {
                      startTransition(() => {
                        setSelectedChannelId(ch.id);
                        setSelectedShow(null);
                      });
                    }}
                  />
                );
              }
              return (
                <div
                  key={ch.id}
                  className={`cv-auto-row flex flex-col gap-2.5 rounded-2xl border p-3.5 transition-colors ${
                    isSelected
                      ? 'border-primary bg-surface-container ring-2 ring-primary/50'
                      : 'border-outline bg-surface-container-low hover:border-primary/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedChannelId(ch.id);
                      setSelectedShow(null);
                    }}
                    onFocus={() => handleItemFocusNearEnd(idx)}
                    onDoubleClick={() => onWatchLive(ch)}
                    className="flex min-h-[48px] w-full cursor-pointer items-center gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <ChannelBadge channel={ch} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 font-label text-xs font-semibold text-primary tabular-nums">
                        <span>CH {ch.number}</span>
                        <span className="inline-flex items-center gap-1 text-on-surface">
                          <span className="h-2 w-2 rounded-full bg-live" aria-hidden="true" />
                          LIVE
                        </span>
                        {ch.streamSources.length > 1 && (
                          <span className="text-on-surface-variant">
                            · {ch.streamSources.length} mirrors
                          </span>
                        )}
                      </div>
                      <div className="truncate font-headline text-lg font-semibold text-on-surface">
                        {ch.name}
                      </div>
                      <div className="truncate font-body text-sm text-on-surface-variant">
                        {ch.currentShow} · {ch.timeSlot}
                      </div>
                    </div>
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedChannelId(ch.id);
                        onWatchLive(ch);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          onWatchLive(ch);
                        }
                      }}
                      aria-label={`Watch ${ch.name} live`}
                      className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary/15 text-primary transition-colors hover:bg-primary hover:text-on-primary"
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    </span>
                  </button>

                  {/* Compact Program Schedule Strip */}
                  {ch.programs.length > 0 && (
                    <div className="grid grid-cols-2 gap-2 pt-0.5 xl:grid-cols-3">
                      {ch.programs.slice(0, 3).map((prog, progIdx) => {
                        const isActiveSlot =
                          isSelected &&
                          ((selectedShow && selectedShow.title === prog.title) ||
                            (!selectedShow && prog.isLive));
                        return (
                          <button
                            key={`${ch.id}-epg-${progIdx}`}
                            type="button"
                            onFocus={() => handleItemFocusNearEnd(idx)}
                            onClick={() => {
                              setSelectedChannelId(ch.id);
                              setSelectedShow({
                                channelId: ch.id,
                                title: prog.title,
                                time: prog.isLive ? ch.timeSlot : prog.time,
                                description: prog.description,
                                progress: prog.progress ?? 0,
                              });
                            }}
                            className={`flex min-h-[44px] cursor-pointer flex-col justify-between gap-1 rounded-xl border px-3 py-2 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                              isActiveSlot
                                ? 'border-primary bg-primary/10'
                                : 'border-outline/70 bg-surface-container-high/50 hover:border-primary/60'
                            }`}
                          >
                            <span className="font-label text-[11px] font-semibold text-on-surface-variant tabular-nums">
                              {prog.isLive ? 'ON NOW' : prog.time}
                            </span>
                            <span className="truncate font-body text-xs font-semibold text-on-surface">
                              {prog.title}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            <AutoLoadSentinel
              sentinelRef={sentinelRef}
              hasMore={hasMore}
              shownCount={renderedChannels.length}
              totalCount={visibleChannels.length}
            />
          </section>

          {/* Right Pane: Sticky Live Preview & Program Details */}
          <aside
            aria-label="Selected Channel Details"
            className="sticky top-6 col-span-5 flex flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container/90 shadow-2xl backdrop-blur-xl xl:col-span-5"
          >
            <div className="relative aspect-video w-full bg-surface-container-high">
              <ChannelArtwork
                channel={activeChannel}
                variant="hero"
                showLiveBadge
                showSourceBadge
              />
            </div>

            <div className="flex flex-col gap-4 p-5">
              <div className="flex flex-col gap-1.5">
                <span className="font-label text-sm font-semibold text-primary tabular-nums">
                  CH {activeChannel.number} · {activeChannel.name} · {previewTime}
                </span>
                <h1 className="font-display text-2xl font-bold leading-tight text-on-surface text-balance">
                  {previewTitle}
                </h1>
                <p className="line-clamp-3 font-body text-sm leading-relaxed text-on-surface-variant text-pretty">
                  {previewDesc}
                </p>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-200"
                  style={{ width: `${previewProgress}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  data-default-focus="true"
                  onClick={() => onWatchLive(activeChannel)}
                  className="inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 font-body text-base font-semibold text-on-primary shadow-xl transition-transform hover:scale-[1.02] focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 whitespace-nowrap"
                >
                  <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                  <span>Watch Live</span>
                </button>

                <button
                  type="button"
                  onClick={toggleReminder}
                  aria-pressed={isReminded}
                  className={`inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-full border px-5 py-3 font-body text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                    isReminded
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-outline bg-secondary/85 text-on-secondary'
                  }`}
                >
                  {isReminded ? (
                    <BellRing className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Bell className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{isReminded ? 'Reminded' : 'Remind'}</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // 2. Compact Phones (<600dp): Streamlined single-pane list opening playback directly on tap
  if (isCompactPhone) {
    return (
      <div className="flex flex-1 min-w-0 flex-col gap-5">
        {/* Compact Now-Playing Spotlight Card */}
        <section
          aria-label="Featured Live Channel"
          className="overflow-hidden rounded-2xl border border-outline bg-surface-container/90 shadow-xl"
        >
          <div className="relative aspect-[16/9] w-full bg-surface-container-high">
            <ChannelArtwork channel={activeChannel} variant="hero" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
            <div className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-label text-xs font-semibold text-primary">
                  <span className="h-2 w-2 rounded-full bg-live" aria-hidden="true" />
                  <span>LIVE · CH {activeChannel.number} · {activeChannel.name}</span>
                </div>
                <h1 className="truncate font-headline text-xl font-bold text-white">
                  {previewTitle}
                </h1>
              </div>
              <button
                type="button"
                data-default-focus="true"
                onClick={() => onWatchLive(activeChannel)}
                className="inline-flex min-h-[48px] shrink-0 cursor-pointer items-center gap-2 rounded-full bg-primary px-5 py-2.5 font-label text-sm font-bold text-on-primary shadow-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Watch</span>
              </button>
            </div>
          </div>
        </section>

        {categoryFilterBar}

        {/* Single-Pane Touch Channel List (min 48dp touch targets) */}
        <section aria-label="Live Channels" className="flex flex-col gap-3">
          {renderedChannels.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-outline bg-surface-container-low p-7 text-center">
              <p className="font-headline text-base font-semibold text-on-surface">
                No channels in this category yet
              </p>
              <button
                type="button"
                onClick={() => {
                  setActiveMainCategory('All Channels');
                  setActiveSubCategory('All');
                  setActiveRawGroup('All Groups');
                }}
                className="min-h-[44px] cursor-pointer rounded-full bg-primary px-5 py-2 font-label text-sm font-semibold text-on-primary"
              >
                Show All Channels
              </button>
            </div>
          )}
          {renderedChannels.map((ch, idx) => {
            const isSelected = ch.id === activeChannel.id;
            return (
              <button
                key={ch.id}
                type="button"
                onFocus={() => handleItemFocusNearEnd(idx)}
                onClick={() => {
                  setSelectedChannelId(ch.id);
                  setSelectedShow(null);
                  onWatchLive(ch);
                }}
                className={`cv-auto-row flex min-h-[68px] w-full cursor-pointer items-center gap-3.5 rounded-2xl border p-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isSelected
                    ? 'border-primary/80 bg-surface-container'
                    : 'border-outline bg-surface-container-low active:bg-surface-container'
                }`}
              >
                <ChannelBadge channel={ch} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-label text-xs font-semibold text-primary tabular-nums">
                    <span>CH {ch.number}</span>
                    <span className="inline-flex items-center gap-1 text-on-surface">
                      <span className="h-1.5 w-1.5 rounded-full bg-live" aria-hidden="true" />
                      LIVE
                    </span>
                    <span className="truncate text-on-surface-variant">{ch.timeSlot}</span>
                  </div>
                  <div className="truncate font-headline text-base font-semibold text-on-surface">
                    {ch.name}
                  </div>
                  <div className="truncate font-body text-xs text-on-surface-variant">
                    {ch.currentShow}
                  </div>
                </div>
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-outline bg-surface-container-high text-primary">
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                </span>
              </button>
            );
          })}

          <AutoLoadSentinel
            sentinelRef={sentinelRef}
            hasMore={hasMore}
            shownCount={renderedChannels.length}
            totalCount={visibleChannels.length}
          />
        </section>
      </div>
    );
  }

  // 3. Fire TV / Android TV 10-Foot EPG Timeline Grid (Preserved exactly with 3px cyan focus rings)
  return (
    <div className="flex flex-1 min-w-0 flex-col gap-8">
      {/* 1. Live Now Preview Banner */}
      <section
        aria-label="Now Playing Live Preview"
        className="grid grid-cols-1 items-stretch overflow-hidden rounded-2xl border border-outline bg-surface-container/85 shadow-2xl backdrop-blur-xl lg:grid-cols-12"
      >
        {/* Left Info Panel */}
        <div className="flex flex-col justify-between gap-5 p-6 lg:col-span-7 lg:p-8">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-outline bg-surface-container-high px-3.5 py-1">
                <span className="h-2.5 w-2.5 rounded-full bg-live" aria-hidden="true" />
                <span className="font-label text-sm font-semibold text-on-surface">LIVE NOW</span>
              </div>
              <span className="font-label text-lg font-semibold text-primary">
                {activeChannel.number} · {activeChannel.name}
              </span>
              <span className="font-body text-base text-on-surface-variant tabular-nums">
                {previewTime}
              </span>
            </div>

            <h1 className="line-clamp-1 font-display text-[30px] font-bold leading-tight text-on-surface lg:text-[38px]">
              {previewTitle}
            </h1>

            <p className="line-clamp-2 min-h-[3.2rem] font-body text-lg leading-relaxed text-on-surface-variant text-pretty">
              {previewDesc}
            </p>
          </div>

          <div className="flex flex-col gap-4 pt-1">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-200"
                style={{ width: `${previewProgress}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                data-default-focus="true"
                onClick={() => onWatchLive(activeChannel)}
                className="inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full bg-primary px-7 py-3 font-body text-[19px] font-semibold text-on-primary shadow-xl transition-transform duration-150 hover:scale-105 focus:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 whitespace-nowrap"
              >
                <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                <span>Watch Live</span>
              </button>

              <button
                type="button"
                onClick={toggleReminder}
                aria-pressed={isReminded}
                className={`inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full border px-7 py-3 font-body text-[19px] font-semibold backdrop-blur-md transition-transform duration-150 hover:scale-105 focus:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                  isReminded
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-outline bg-secondary/85 text-on-secondary'
                }`}
              >
                {isReminded ? (
                  <BellRing className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Bell className="h-5 w-5" aria-hidden="true" />
                )}
                <span>{isReminded ? 'Reminder Set' : 'Remind Next'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenSourcesSettings}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-outline bg-surface-container-low px-5 py-3 font-label text-base font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
              >
                <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Sources</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right 16:9 Live Preview Feed */}
        <div className="relative min-h-[210px] bg-surface-container-high lg:col-span-5 lg:min-h-[260px]">
          <ChannelArtwork channel={activeChannel} variant="hero" showSourceBadge />
        </div>
      </section>

      {categoryFilterBar}

      {/* 3. Electronic Program Guide (EPG) Timeline Grid OR Compact List View */}
      <section aria-label="TV Schedule Guide" className="flex flex-col gap-4">
        {viewMode === 'grid' && (
          <div className="hidden grid-cols-12 gap-4 px-3 font-label text-sm font-semibold text-on-surface-variant tabular-nums lg:grid">
            <div className="col-span-3">Channel</div>
            <div className="col-span-3 text-primary">On Now</div>
            <div className="col-span-3">Up Next</div>
            <div className="col-span-3">Later</div>
          </div>
        )}

        <div className={viewMode === 'list' ? 'flex flex-col gap-2.5' : 'flex flex-col gap-4'}>
          {renderedChannels.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-outline bg-surface-container-low p-8 text-center">
              <p className="font-headline text-xl font-semibold text-on-surface">
                No channels in this category yet
              </p>
              <button
                type="button"
                onClick={() => {
                  setActiveMainCategory('All Channels');
                  setActiveSubCategory('All');
                  setActiveRawGroup('All Groups');
                }}
                className="min-h-[48px] cursor-pointer rounded-full bg-primary px-6 py-2.5 font-label text-base font-semibold text-on-primary"
              >
                Show All Channels
              </button>
            </div>
          )}
          {viewMode === 'list'
            ? renderedChannels.map((ch, rowIdx) => (
                <ChannelListRow
                  key={ch.id}
                  channel={ch}
                  isSelected={ch.id === activeChannel.id}
                  onPrimaryClick={() => {
                    setSelectedChannelId(ch.id);
                    setSelectedShow(null);
                    onWatchLive(ch);
                  }}
                  onFocusItem={() => {
                    handleItemFocusNearEnd(rowIdx);
                    startTransition(() => {
                      setSelectedChannelId(ch.id);
                      setSelectedShow(null);
                    });
                  }}
                />
              ))
            : renderedChannels.map((ch, rowIdx) => {
                const isSelectedChannel = ch.id === activeChannel.id;
                return (
                  <div
                    key={ch.id}
                    className="cv-auto-row tv-row grid grid-cols-1 items-stretch gap-3 lg:grid-cols-12 lg:gap-4"
                  >
                    {/* Channel Cell */}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChannelId(ch.id);
                        setSelectedShow(null);
                        onWatchLive(ch);
                      }}
                      onFocus={() => {
                        handleItemFocusNearEnd(rowIdx);
                        startTransition(() => {
                          setSelectedChannelId(ch.id);
                          setSelectedShow(null);
                        });
                      }}
                      className={`flex cursor-pointer items-center gap-3.5 rounded-2xl border p-4 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:col-span-3 ${
                        isSelectedChannel
                          ? 'border-primary/70 bg-surface-container'
                          : 'border-outline bg-surface-container-low hover:border-primary/50'
                      }`}
                    >
                      <ChannelBadge channel={ch} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 font-label text-xs font-semibold text-primary tabular-nums">
                          <span>CH {ch.number}</span>
                          {ch.streamSources.length > 1 && (
                            <span className="text-on-surface-variant">
                              · {ch.streamSources.length} mirrors
                            </span>
                          )}
                        </div>
                        <div className="truncate font-headline text-[18px] font-semibold text-on-surface">
                          {ch.name}
                        </div>
                        {ch.flaggedDead && (
                          <div className="font-label text-xs font-semibold text-live">
                            Flagged Offline
                          </div>
                        )}
                      </div>
                    </button>

                    {/* Program Slots */}
                    {ch.programs.map((prog, idx) => {
                      const isActiveSlot =
                        isSelectedChannel &&
                        ((selectedShow && selectedShow.title === prog.title) ||
                          (!selectedShow && prog.isLive));
                      const spanClass =
                        ch.programs.length === 1
                          ? 'lg:col-span-9'
                          : prog.colSpan === 2
                            ? 'lg:col-span-6'
                            : 'lg:col-span-3';
                      return (
                        <button
                          key={`${ch.id}-${idx}`}
                          type="button"
                          onFocus={() => {
                            handleItemFocusNearEnd(rowIdx);
                            startTransition(() => {
                              setSelectedChannelId(ch.id);
                              setSelectedShow({
                                channelId: ch.id,
                                title: prog.title,
                                time: prog.isLive ? ch.timeSlot : prog.time,
                                description: prog.description,
                                progress: prog.progress ?? 0,
                              });
                            });
                          }}
                          onClick={() => {
                            setSelectedChannelId(ch.id);
                            setSelectedShow({
                              channelId: ch.id,
                              title: prog.title,
                              time: prog.isLive ? ch.timeSlot : prog.time,
                              description: prog.description,
                              progress: prog.progress ?? 0,
                            });
                            if (prog.isLive) {
                              onWatchLive(ch);
                            }
                          }}
                          className={`flex cursor-pointer flex-col justify-between gap-2 rounded-2xl border p-4 text-left transition-transform duration-150 focus:scale-[1.02] focus:outline-none ${spanClass} ${
                            isActiveSlot
                              ? 'border-primary/80 bg-surface-container'
                              : 'border-outline bg-surface-container-low hover:border-primary/70 hover:bg-surface-container'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-label text-xs font-semibold tabular-nums">
                            {prog.isLive ? (
                              <span className="inline-flex items-center gap-1.5 text-on-surface">
                                <span className="h-2 w-2 rounded-full bg-live" aria-hidden="true" />
                                LIVE
                              </span>
                            ) : (
                              <span className="text-on-surface-variant">{prog.time}</span>
                            )}
                            {prog.timeLeft && <span className="text-primary">{prog.timeLeft}</span>}
                          </div>

                          <div className="truncate font-headline text-[18px] font-semibold text-on-surface">
                            {prog.title}
                          </div>

                          {prog.progress !== undefined && (
                            <div className="h-1 w-full overflow-hidden rounded-full bg-surface-container-high">
                              <div
                                className="h-full rounded-full bg-primary"
                                style={{ width: `${prog.progress}%` }}
                              />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
        </div>

        {/* Seamless Auto-Load Sentinel (scroll or D-Pad focus triggers next batch automatically) */}
        <AutoLoadSentinel
          sentinelRef={sentinelRef}
          hasMore={hasMore}
          shownCount={renderedChannels.length}
          totalCount={visibleChannels.length}
        />
      </section>
    </div>
  );
}
