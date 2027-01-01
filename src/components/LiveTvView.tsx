import { useMemo, useState } from 'react';
import { Bell, BellRing, Play, Radio, RefreshCw, SlidersHorizontal } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import { isLogoFailed, markLogoFailed } from '../services/m3uParser';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';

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

const CATEGORIES = [
  'All Channels',
  'News',
  'Sports',
  'Kids',
  'Movies',
  'Documentaries',
  'Entertainment',
] as const;

function ChannelBadge({ channel }: { channel: LiveChannel }) {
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
}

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
  const pageSize = layout.isLowRam ? 14 : 24;
  const [activeCategory, setActiveCategory] =
    useState<(typeof CATEGORIES)[number]>('All Channels');
  const [selectedChannelId, setSelectedChannelId] = useState<string>(
    initialChannelId ?? channels[0]?.id ?? 'breezy-news'
  );
  const [visibleLimit, setVisibleLimit] = useState<number>(pageSize);
  const [selectedShow, setSelectedShow] = useState<{
    channelId: string;
    title: string;
    time: string;
    description: string;
    progress: number;
  } | null>(null);
  const [remindedIds, setRemindedIds] = useState<string[]>([]);

  const visibleChannels = useMemo(() => {
    if (activeCategory === 'All Channels') return channels;
    return channels.filter((c) => {
      if (activeCategory === 'Documentaries') {
        return c.category === 'Documentaries' || c.category === 'Nature & 4K';
      }
      return c.category === activeCategory;
    });
  }, [activeCategory, channels]);

  const renderedChannels = useMemo(
    () => visibleChannels.slice(0, visibleLimit),
    [visibleChannels, visibleLimit]
  );

  const activeChannel =
    channels.find((c) => c.id === selectedChannelId) ?? visibleChannels[0] ?? channels[0];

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
        <Radio className="h-10 w-10 text-primary" aria-hidden="true" />
        <h1 className="font-headline text-2xl font-bold text-on-surface">No Active Live Sources</h1>
        <p className="max-w-md font-body text-base text-on-surface-variant">
          Enable built-in playlists or add a custom M3U, Xtream Codes, or HDHomeRun feed in Sources.
        </p>
        <button
          type="button"
          onClick={onOpenSourcesSettings}
          className="min-h-[48px] cursor-pointer rounded-full bg-primary px-7 py-3 font-body text-lg font-semibold text-on-primary shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
        >
          Manage Sources
        </button>
      </div>
    );
  }

  // Canonical Material 3 List-Detail split for Medium & Expanded non-TV screens (foldables & tablets)
  const useSideBySideSplit = !layout.isTvMode && layout.useSplitLiveGuide;
  const isCompactPhone = !layout.isTvMode && !layout.useSplitLiveGuide;

  const categoryFilterBar = (
    <section
      aria-label="Channel Categories"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <div
        className="flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label="Filter Live Channels"
      >
        {CATEGORIES.map((category) => {
          const active = activeCategory === category;
          return (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveCategory(category);
                setVisibleLimit(pageSize);
              }}
              className={`min-h-[44px] cursor-pointer rounded-full px-4 py-2 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap sm:text-base ${
                active
                  ? 'bg-primary text-on-primary'
                  : 'border border-outline bg-surface-container text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2.5">
        <span className="font-body text-xs font-medium text-on-surface-variant tabular-nums sm:text-sm">
          {isSyncingPlaylists
            ? 'Loading verified playlists...'
            : isSyncingEpg
              ? `${visibleChannels.length} channels · Updating guide...`
              : `${visibleChannels.length} channels · ${epgMatchedCount} EPG synced`}
        </span>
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
            {renderedChannels.map((ch) => {
              const isSelected = ch.id === activeChannel.id;
              return (
                <div
                  key={ch.id}
                  className={`flex flex-col gap-2.5 rounded-2xl border p-3.5 transition-colors ${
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
                      {ch.programs.slice(0, 3).map((prog, idx) => {
                        const isActiveSlot =
                          isSelected &&
                          ((selectedShow && selectedShow.title === prog.title) ||
                            (!selectedShow && prog.isLive));
                        return (
                          <button
                            key={`${ch.id}-epg-${idx}`}
                            type="button"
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

            {visibleChannels.length > renderedChannels.length && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + pageSize)}
                  className="min-h-[48px] cursor-pointer rounded-full border border-outline bg-surface-container px-7 py-3 font-label text-sm font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Load More ({visibleChannels.length - renderedChannels.length} remaining)
                </button>
              </div>
            )}
          </section>

          {/* Right Pane: Sticky Live Preview & Program Details */}
          <aside
            aria-label="Selected Channel Details"
            className="sticky top-6 col-span-5 flex flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container/90 shadow-2xl backdrop-blur-xl xl:col-span-5"
          >
            <div className="relative aspect-video w-full bg-surface-container-high">
              <img
                src={activeChannel.previewImage}
                alt={`${activeChannel.name} live broadcast preview`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
              <div className="absolute top-3 left-3 inline-flex items-center gap-2 rounded-full border border-outline bg-surface-container/90 px-3 py-1 backdrop-blur-md">
                <span className="h-2.5 w-2.5 rounded-full bg-live" aria-hidden="true" />
                <span className="font-label text-xs font-semibold text-on-surface">LIVE NOW</span>
              </div>
              {activeChannel.sourceName && (
                <span className="absolute right-3 bottom-3 rounded-md border border-outline bg-surface-container/90 px-2.5 py-1 font-label text-xs font-semibold text-primary backdrop-blur-md">
                  {activeChannel.sourceName}
                </span>
              )}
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
            <img
              src={activeChannel.previewImage}
              alt={`${activeChannel.name} live preview`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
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
          {renderedChannels.map((ch) => {
            const isSelected = ch.id === activeChannel.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setSelectedChannelId(ch.id);
                  setSelectedShow(null);
                  onWatchLive(ch);
                }}
                className={`flex min-h-[68px] w-full cursor-pointer items-center gap-3.5 rounded-2xl border p-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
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

          {visibleChannels.length > renderedChannels.length && (
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + pageSize)}
              className="min-h-[48px] w-full cursor-pointer rounded-full border border-outline bg-surface-container py-3 font-label text-sm font-semibold text-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Load More Channels ({visibleChannels.length - renderedChannels.length} remaining)
            </button>
          )}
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

            <h1 className="font-display text-[30px] font-bold leading-tight text-on-surface text-balance lg:text-[38px]">
              {previewTitle}
            </h1>

            <p className="line-clamp-2 font-body text-lg leading-relaxed text-on-surface-variant text-pretty">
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
          <img
            src={activeChannel.previewImage}
            alt={`${activeChannel.name} live broadcast preview`}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
          {activeChannel.sourceName && (
            <span className="absolute right-4 bottom-4 rounded-md border border-outline bg-surface-container/90 px-3 py-1 font-label text-xs font-semibold text-primary backdrop-blur-md">
              {activeChannel.sourceName}
            </span>
          )}
        </div>
      </section>

      {categoryFilterBar}

      {/* 3. Electronic Program Guide (EPG) Timeline Grid */}
      <section aria-label="TV Schedule Guide" className="flex flex-col gap-4">
        <div className="hidden grid-cols-12 gap-4 px-3 font-label text-sm font-semibold text-on-surface-variant tabular-nums lg:grid">
          <div className="col-span-3">Channel</div>
          <div className="col-span-3 text-primary">On Now</div>
          <div className="col-span-3">Up Next</div>
          <div className="col-span-3">Later</div>
        </div>

        <div className="flex flex-col gap-4">
          {renderedChannels.map((ch) => {
            const isSelectedChannel = ch.id === activeChannel.id;
            return (
              <div
                key={ch.id}
                className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-12 lg:gap-4"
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
                    setSelectedChannelId(ch.id);
                    setSelectedShow(null);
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
                        setSelectedChannelId(ch.id);
                        setSelectedShow({
                          channelId: ch.id,
                          title: prog.title,
                          time: prog.isLive ? ch.timeSlot : prog.time,
                          description: prog.description,
                          progress: prog.progress ?? 0,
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
                      className={`flex cursor-pointer flex-col justify-between gap-2 rounded-2xl p-4 text-left transition-transform duration-150 focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary ${spanClass} ${
                        isActiveSlot
                          ? 'scale-[1.02] bg-surface-container ring-[3px] ring-primary tv-focus-card'
                          : 'border border-outline bg-surface-container-low hover:border-primary/70 hover:bg-surface-container'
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

        {/* Windowed Pagination */}
        {visibleChannels.length > renderedChannels.length && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + pageSize)}
              className="cursor-pointer rounded-full border border-outline bg-surface-container px-8 py-3 font-label text-base font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Load More Channels ({visibleChannels.length - renderedChannels.length} remaining)
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
