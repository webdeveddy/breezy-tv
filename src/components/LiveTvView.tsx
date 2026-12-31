import { useMemo, useState } from 'react';
import { Bell, BellRing, Play, Radio, RefreshCw, SlidersHorizontal } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import { isLogoFailed, markLogoFailed } from '../services/m3uParser';

interface LiveTvViewProps {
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

const PAGE_SIZE = 24;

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
  channels,
  initialChannelId,
  isSyncingPlaylists,
  isSyncingEpg,
  epgMatchedCount,
  onWatchLive,
  onOpenSourcesSettings,
  onRefreshSources,
}: LiveTvViewProps) {
  const [activeCategory, setActiveCategory] =
    useState<(typeof CATEGORIES)[number]>('All Channels');
  const [selectedChannelId, setSelectedChannelId] = useState<string>(
    initialChannelId ?? channels[0]?.id ?? 'breezy-news'
  );
  const [visibleLimit, setVisibleLimit] = useState<number>(PAGE_SIZE);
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
          className="cursor-pointer rounded-full bg-primary px-7 py-3 font-body text-lg font-semibold text-on-primary shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
        >
          Manage Sources
        </button>
      </div>
    );
  }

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

      {/* 2. Category Filter Bar + Sync Status */}
      <section
        aria-label="Channel Categories"
        className="flex flex-wrap items-center justify-between gap-4"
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
                  setVisibleLimit(PAGE_SIZE);
                }}
                className={`cursor-pointer rounded-full px-5 py-2 font-label text-base font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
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

        <div className="flex items-center gap-3">
          <span className="font-body text-sm font-medium text-on-surface-variant tabular-nums">
            {isSyncingPlaylists
              ? 'Loading verified playlists...'
              : isSyncingEpg
                ? `${visibleChannels.length} channels · Updating XMLTV guide...`
                : `${visibleChannels.length} channels · ${epgMatchedCount} EPG synced`}
          </span>
          <button
            type="button"
            onClick={onRefreshSources}
            disabled={isSyncingPlaylists || isSyncingEpg}
            aria-label="Refresh playlists and TV guide"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-outline bg-surface-container text-on-surface hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${isSyncingPlaylists || isSyncingEpg ? 'animate-spin text-primary' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </section>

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

        {/* Firestick DOM-Friendly Windowed Pagination */}
        {visibleChannels.length > renderedChannels.length && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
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
