import { memo, startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Download,
  Layers,
  Loader2,
  Play,
  Radio,
  RefreshCw,
  Search,
  Server,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type { EpgProgram, LiveChannel } from '../data/catalog';
import { DEFAULT_SOURCES_REGISTRY } from '../data/defaultSources';
import { useBrowseViewMode } from '../hooks/useBrowseViewMode';
import { useVirtualChannelWindow } from '../hooks/useVirtualChannelWindow';
import {
  MAIN_CATEGORIES,
  SUB_CATEGORIES_BY_MAIN,
  type MainCategory,
} from '../services/categoryNormalizer';
import { isLogoFailed, markLogoFailed } from '../services/m3uParser';
import type { FireRemoteAction } from '../services/fireTvRemote';
import type { SourceLoadStatus, SourceRegistryConfig } from '../services/sourceRegistry';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';
import { ChannelArtwork } from './ChannelArtwork';
import { ChannelListRow, FavoriteHeartButton, ViewModeToggle } from './ChannelListRow';

interface LiveTvViewProps {
  layout: AdaptiveLayoutState;
  channels: LiveChannel[];
  favoriteIds?: string[];
  sourceConfig?: SourceRegistryConfig;
  sourceStatuses?: Record<string, SourceLoadStatus>;
  initialChannelId?: string;
  isSyncingPlaylists: boolean;
  isSyncingEpg: boolean;
  epgMatchedCount: number;
  onToggleFavorite?: (id: string, label: string) => void;
  onWatchLive: (channel: LiveChannel) => void;
  onLoadServerOnDemand?: (sourceId: string, options?: { bypassCache?: boolean }) => Promise<void>;
  onOpenSourcesSettings: () => void;
  onRefreshSources: () => void;
}

type CategoryFilterMode = 'smart' | 'servers' | 'raw';

interface SelectedShowInfo {
  channelId: string;
  title: string;
  time: string;
  description: string;
  progress: number;
}

interface ServerCatalogItem {
  id: string;
  name: string;
  group: string;
  isCustom: boolean;
  enabled: boolean;
  loadedCount: number;
  status?: SourceLoadStatus;
}

const SMART_MAIN_TABS: readonly ('All Channels' | MainCategory)[] = [
  'All Channels',
  ...MAIN_CATEGORIES,
];

const INITIAL_RAW_GROUPS_VISIBLE = 40;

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

const SplitChannelRow = memo(function SplitChannelRow({
  channel,
  rowIndex,
  isSelected,
  isFavorite,
  selectedShowTitle,
  onSelectChannel,
  onSelectProgram,
  onToggleFavorite,
  onWatch,
  onFocusIndex,
}: {
  channel: LiveChannel;
  rowIndex: number;
  isSelected: boolean;
  isFavorite: boolean;
  selectedShowTitle: string | null;
  onSelectChannel: (ch: LiveChannel) => void;
  onSelectProgram: (ch: LiveChannel, prog: EpgProgram) => void;
  onToggleFavorite?: (id: string, label: string) => void;
  onWatch: (ch: LiveChannel) => void;
  onFocusIndex: (idx: number) => void;
}) {
  return (
    <div
      data-vrow-index={rowIndex}
      className={`flex flex-col gap-2.5 rounded-2xl border p-3.5 transition-colors ${
        isSelected
          ? 'border-primary bg-surface-container ring-2 ring-primary/50'
          : 'border-outline bg-surface-container-low hover:border-primary/60'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => onSelectChannel(channel)}
          onFocus={() => onFocusIndex(rowIndex)}
          onDoubleClick={() => onWatch(channel)}
          className="flex min-h-[48px] min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ChannelBadge channel={channel} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-label text-xs font-semibold text-primary tabular-nums">
              <span>CH {channel.number}</span>
              <span className="text-on-surface">LIVE</span>
              {channel.sourceName && (
                <span className="truncate text-on-surface-variant">· {channel.sourceName}</span>
              )}
              {channel.streamSources.length > 1 && (
                <span className="text-on-surface-variant">
                  · {channel.streamSources.length} mirrors
                </span>
              )}
            </div>
            <div className="truncate font-headline text-lg font-semibold text-on-surface">
              {channel.name}
            </div>
            <div className="truncate font-body text-sm text-on-surface-variant">
              {channel.currentShow} · {channel.timeSlot}
            </div>
          </div>
        </button>

        {onToggleFavorite && (
          <FavoriteHeartButton
            isFavorite={isFavorite}
            channelName={channel.name}
            onFocus={() => onFocusIndex(rowIndex)}
            onToggle={() => onToggleFavorite(channel.id, channel.name)}
          />
        )}

        <button
          type="button"
          onClick={() => {
            onSelectChannel(channel);
            onWatch(channel);
          }}
          onFocus={() => onFocusIndex(rowIndex)}
          aria-label={`Watch ${channel.name} live`}
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary/15 text-primary transition-colors hover:bg-primary hover:text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
        </button>
      </div>

      {channel.programs.length > 0 && (
        <div className="grid grid-cols-2 gap-2 pt-0.5 xl:grid-cols-3">
          {channel.programs.slice(0, 3).map((prog, progIdx) => {
            const isActiveSlot =
              isSelected &&
              ((selectedShowTitle && selectedShowTitle === prog.title) ||
                (!selectedShowTitle && prog.isLive));
            return (
              <button
                key={`${channel.id}-epg-${progIdx}`}
                type="button"
                onFocus={() => onFocusIndex(rowIndex)}
                onClick={() => onSelectProgram(channel, prog)}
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
});

const CompactChannelRow = memo(function CompactChannelRow({
  channel,
  rowIndex,
  isSelected,
  isFavorite,
  onSelectAndWatch,
  onToggleFavorite,
  onFocusIndex,
}: {
  channel: LiveChannel;
  rowIndex: number;
  isSelected: boolean;
  isFavorite: boolean;
  onSelectAndWatch: (ch: LiveChannel) => void;
  onToggleFavorite?: (id: string, label: string) => void;
  onFocusIndex: (idx: number) => void;
}) {
  return (
    <div
      data-vrow-index={rowIndex}
      className={`flex min-h-[68px] w-full items-center gap-2 rounded-2xl border p-2.5 transition-colors ${
        isSelected
          ? 'border-primary/80 bg-surface-container'
          : 'border-outline bg-surface-container-low active:bg-surface-container'
      }`}
    >
      <button
        type="button"
        onFocus={() => onFocusIndex(rowIndex)}
        onClick={() => onSelectAndWatch(channel)}
        className="flex min-h-[52px] min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl px-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <ChannelBadge channel={channel} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-label text-xs font-semibold text-primary tabular-nums">
            <span>CH {channel.number}</span>
            <span className="text-on-surface">LIVE</span>
            <span className="truncate text-on-surface-variant">
              {channel.sourceName ?? channel.timeSlot}
            </span>
          </div>
          <div className="truncate font-headline text-base font-semibold text-on-surface">
            {channel.name}
          </div>
          <div className="truncate font-body text-xs text-on-surface-variant">
            {channel.currentShow}
          </div>
        </div>
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-outline bg-surface-container-high text-primary">
          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
        </span>
      </button>
      {onToggleFavorite && (
        <FavoriteHeartButton
          isFavorite={isFavorite}
          channelName={channel.name}
          onFocus={() => onFocusIndex(rowIndex)}
          onToggle={() => onToggleFavorite(channel.id, channel.name)}
        />
      )}
    </div>
  );
});

const TvEpgGuideRow = memo(function TvEpgGuideRow({
  channel,
  rowIndex,
  isSelected,
  isFavorite,
  selectedShowTitle,
  onFocusChannel,
  onFocusProgram,
  onClickProgram,
  onToggleFavorite,
  onWatch,
}: {
  channel: LiveChannel;
  rowIndex: number;
  isSelected: boolean;
  isFavorite: boolean;
  selectedShowTitle: string | null;
  onFocusChannel: (ch: LiveChannel, idx: number) => void;
  onFocusProgram: (ch: LiveChannel, prog: EpgProgram, idx: number) => void;
  onClickProgram: (ch: LiveChannel, prog: EpgProgram) => void;
  onToggleFavorite?: (id: string, label: string) => void;
  onWatch: (ch: LiveChannel) => void;
}) {
  return (
    <div
      data-vrow-index={rowIndex}
      className="tv-row grid grid-cols-1 items-stretch gap-3 lg:grid-cols-12 lg:gap-4"
    >
      {/* Channel Cell */}
      <div
        className={`flex items-center gap-2 rounded-2xl border p-3 transition-colors lg:col-span-3 ${
          isSelected
            ? 'border-primary/70 bg-surface-container'
            : 'border-outline bg-surface-container-low hover:border-primary/50'
        }`}
      >
        <button
          type="button"
          onClick={() => onWatch(channel)}
          onFocus={() => onFocusChannel(channel, rowIndex)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl p-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ChannelBadge channel={channel} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-label text-xs font-semibold text-primary tabular-nums">
              <span>CH {channel.number}</span>
              {channel.sourceName && (
                <span className="truncate text-on-surface-variant">· {channel.sourceName}</span>
              )}
            </div>
            <div className="truncate font-headline text-[18px] font-semibold text-on-surface">
              {channel.name}
            </div>
            {channel.streamSources.length > 1 && (
              <div className="font-label text-xs text-on-surface-variant tabular-nums">
                {channel.streamSources.length} mirrors
              </div>
            )}
            {channel.flaggedDead && (
              <div className="font-label text-xs font-semibold text-live">Flagged Offline</div>
            )}
          </div>
        </button>

        {onToggleFavorite && (
          <FavoriteHeartButton
            isFavorite={isFavorite}
            channelName={channel.name}
            onFocus={() => onFocusChannel(channel, rowIndex)}
            onToggle={() => onToggleFavorite(channel.id, channel.name)}
          />
        )}
      </div>

      {/* Program Slots */}
      {channel.programs.map((prog, idx) => {
        const isActiveSlot =
          isSelected &&
          ((selectedShowTitle && selectedShowTitle === prog.title) ||
            (!selectedShowTitle && prog.isLive));
        const spanClass =
          channel.programs.length === 1
            ? 'lg:col-span-9'
            : prog.colSpan === 2
              ? 'lg:col-span-6'
              : 'lg:col-span-3';
        return (
          <button
            key={`${channel.id}-${idx}`}
            type="button"
            onFocus={() => onFocusProgram(channel, prog, rowIndex)}
            onClick={() => onClickProgram(channel, prog)}
            className={`flex cursor-pointer flex-col justify-between gap-2 rounded-2xl border p-4 text-left transition-transform duration-150 focus:scale-[1.02] focus:outline-none ${spanClass} ${
              isActiveSlot
                ? 'border-primary/80 bg-surface-container'
                : 'border-outline bg-surface-container-low hover:border-primary/70 hover:bg-surface-container'
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-label text-xs font-semibold tabular-nums">
              {prog.isLive ? (
                <span className="text-on-surface">ON NOW</span>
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
});

export function LiveTvView({
  layout,
  channels,
  favoriteIds = [],
  sourceConfig,
  sourceStatuses = {},
  initialChannelId,
  isSyncingPlaylists,
  isSyncingEpg,
  epgMatchedCount,
  onToggleFavorite,
  onWatchLive,
  onLoadServerOnDemand,
  onOpenSourcesSettings,
  onRefreshSources,
}: LiveTvViewProps) {
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const [filterMode, setFilterMode] = useState<CategoryFilterMode>('smart');
  const [activeMainCategory, setActiveMainCategory] = useState<'All Channels' | MainCategory>(
    'All Channels'
  );
  const [activeSubCategory, setActiveSubCategory] = useState<string>('All');
  const [activeServerId, setActiveServerId] = useState<string>('all');
  const [activeRawGroup, setActiveRawGroup] = useState<string>('All Groups');
  const [showAllRawGroups, setShowAllRawGroups] = useState<boolean>(false);
  const [quickQuery, setQuickQuery] = useState<string>('');
  const deferredQuickQuery = useDeferredValue(quickQuery);

  const [selectedChannelId, setSelectedChannelId] = useState<string>(
    initialChannelId ?? channels[0]?.id ?? ''
  );
  const { viewMode, setViewMode } = useBrowseViewMode();
  const [selectedShow, setSelectedShow] = useState<SelectedShowInfo | null>(null);
  const [remindedIds, setRemindedIds] = useState<string[]>([]);
  const [loadingServerIds, setLoadingServerIds] = useState<Record<string, boolean>>({});

  const listContainerRef = useRef<HTMLDivElement | null>(null);

  // Single-pass O(N) index build so switching categories, servers, or raw groups is instant O(1)
  const channelIndexes = useMemo(() => {
    const byId = new Map<string, LiveChannel>();
    const byMain = new Map<string, LiveChannel[]>();
    const byServer = new Map<string, LiveChannel[]>();
    const byRawGroup = new Map<string, LiveChannel[]>();

    for (let i = 0; i < channels.length; i += 1) {
      const ch = channels[i];
      byId.set(ch.id, ch);

      const mainList = byMain.get(ch.mainCategory);
      if (mainList) mainList.push(ch);
      else byMain.set(ch.mainCategory, [ch]);

      const rawGrp = ch.groupTitle?.trim() || ch.sourceName?.trim() || 'Ungrouped';
      const rawList = byRawGroup.get(rawGrp);
      if (rawList) rawList.push(ch);
      else byRawGroup.set(rawGrp, [ch]);

      const ids = ch.sourceIds && ch.sourceIds.length > 0 ? ch.sourceIds : ch.sourceId ? [ch.sourceId] : [];
      for (let s = 0; s < ids.length; s += 1) {
        const sid = ids[s];
        const sList = byServer.get(sid);
        if (sList) sList.push(ch);
        else byServer.set(sid, [ch]);
      }
    }

    const rawGroupsSorted = Array.from(byRawGroup.entries())
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .map(([label, list]) => ({ label, count: list.length }));

    return { byId, byMain, byServer, byRawGroup, rawGroupsSorted };
  }, [channels]);

  // Complete server catalog: ALL custom + built-in servers (both loaded and available on-demand)
  const allServersCatalog = useMemo<ServerCatalogItem[]>(() => {
    const enabledDefaults = new Set(
      sourceConfig?.enabledDefaultSourceIds ??
        DEFAULT_SOURCES_REGISTRY.filter((s) => s.enabledByDefault).map((s) => s.id)
    );
    const items: ServerCatalogItem[] = [];

    for (const custom of sourceConfig?.customSources ?? []) {
      items.push({
        id: custom.id,
        name: custom.name,
        group: custom.kind.toUpperCase(),
        isCustom: true,
        enabled: custom.enabled,
        loadedCount: channelIndexes.byServer.get(custom.id)?.length ?? 0,
        status: sourceStatuses[custom.id],
      });
    }

    for (const def of DEFAULT_SOURCES_REGISTRY) {
      items.push({
        id: def.id,
        name: def.name,
        group: def.providerGroup,
        isCustom: false,
        enabled: enabledDefaults.has(def.id),
        loadedCount: channelIndexes.byServer.get(def.id)?.length ?? 0,
        status: sourceStatuses[def.id],
      });
    }

    // Active/loaded servers first, followed by optional unloaded servers ready to load on demand
    items.sort((a, b) => {
      if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
      if (a.loadedCount !== b.loadedCount) return b.loadedCount - a.loadedCount;
      return a.name.localeCompare(b.name);
    });

    return items;
  }, [channelIndexes.byServer, sourceConfig, sourceStatuses]);

  const activeServerMeta = useMemo(
    () => (activeServerId === 'all' ? null : allServersCatalog.find((s) => s.id === activeServerId) ?? null),
    [activeServerId, allServersCatalog]
  );

  const mainFilteredChannels = useMemo(() => {
    if (activeMainCategory === 'All Channels') return channels;
    return channelIndexes.byMain.get(activeMainCategory) ?? [];
  }, [activeMainCategory, channelIndexes.byMain, channels]);

  // Non-empty Sub-Category filters for the selected Smart Main Category
  const availableSubCategories = useMemo(() => {
    if (filterMode !== 'smart' || activeMainCategory === 'All Channels') return [];
    const counts = new Map<string, number>();
    for (let i = 0; i < mainFilteredChannels.length; i += 1) {
      const sub = mainFilteredChannels[i].subCategory;
      counts.set(sub, (counts.get(sub) ?? 0) + 1);
    }
    const ordered = SUB_CATEGORIES_BY_MAIN[activeMainCategory];
    const nonEmpty: { label: string; count: number }[] = [];
    for (const sub of ordered) {
      const count = counts.get(sub) ?? 0;
      if (count > 0) nonEmpty.push({ label: sub, count });
    }
    for (const [sub, count] of counts.entries()) {
      if (count > 0 && !nonEmpty.some((item) => item.label === sub)) {
        nonEmpty.push({ label: sub, count });
      }
    }
    return nonEmpty;
  }, [activeMainCategory, filterMode, mainFilteredChannels]);

  const baseFilteredChannels = useMemo(() => {
    if (filterMode === 'servers') {
      if (activeServerId === 'all') return channels;
      return channelIndexes.byServer.get(activeServerId) ?? [];
    }
    if (filterMode === 'raw') {
      if (activeRawGroup === 'All Groups') return channels;
      return channelIndexes.byRawGroup.get(activeRawGroup) ?? [];
    }
    if (activeMainCategory === 'All Channels') return channels;
    if (activeSubCategory === 'All') return mainFilteredChannels;
    return mainFilteredChannels.filter((c) => c.subCategory === activeSubCategory);
  }, [
    activeMainCategory,
    activeRawGroup,
    activeServerId,
    activeSubCategory,
    channelIndexes.byRawGroup,
    channelIndexes.byServer,
    channels,
    filterMode,
    mainFilteredChannels,
  ]);

  const visibleChannels = useMemo(() => {
    const q = deferredQuickQuery.trim().toLowerCase();
    if (!q) return baseFilteredChannels;
    return baseFilteredChannels.filter(
      (ch) =>
        ch.name.toLowerCase().includes(q) ||
        ch.currentShow.toLowerCase().includes(q) ||
        ch.number.toLowerCase().includes(q) ||
        (ch.sourceName?.toLowerCase().includes(q) ?? false) ||
        ch.subCategory.toLowerCase().includes(q)
    );
  }, [baseFilteredChannels, deferredQuickQuery]);

  // Canonical Material 3 List-Detail split for Medium & Expanded non-TV screens (foldables & tablets)
  const useSideBySideSplit = !layout.isTvMode && layout.useSplitLiveGuide;
  const isCompactPhone = !layout.isTvMode && !layout.useSplitLiveGuide;

  const estimatedRowHeight = useMemo(() => {
    if (isCompactPhone) return 82;
    if (viewMode === 'list') return 88;
    if (useSideBySideSplit) return 156;
    return 118;
  }, [isCompactPhone, useSideBySideSplit, viewMode]);

  const resetKey = `${filterMode}:${activeMainCategory}:${activeSubCategory}:${activeServerId}:${activeRawGroup}:${deferredQuickQuery.trim().toLowerCase()}:${viewMode}`;

  const {
    startIndex,
    endIndex,
    topSpacerHeight,
    bottomSpacerHeight,
    handleFocusIndex,
    jumpToIndex,
  } = useVirtualChannelWindow({
    totalCount: visibleChannels.length,
    estimatedRowHeight,
    overscan: layout.isLowRam ? 5 : 7,
    listContainerRef,
    resetKey,
  });

  const windowedChannels = useMemo(
    () => visibleChannels.slice(startIndex, endIndex),
    [endIndex, startIndex, visibleChannels]
  );

  // Fire TV / Keyboard virtualized fast-skip (Rewind/FF/PageUp/PageDown skips 25 channels)
  // and edge-guard so holding Down/Up across 2,685+ channels never stalls at a window boundary
  const totalVisibleRef = useRef(visibleChannels.length);
  totalVisibleRef.current = visibleChannels.length;
  const startIndexRef = useRef(startIndex);
  startIndexRef.current = startIndex;
  const endIndexRef = useRef(endIndex);
  endIndexRef.current = endIndex;
  const jumpToIndexRef = useRef(jumpToIndex);
  jumpToIndexRef.current = jumpToIndex;

  useEffect(() => {
    const getFocusedRowIndex = (): number => {
      const active = document.activeElement as HTMLElement | null;
      if (!active) return -1;
      const rowEl = active.closest<HTMLElement>('[data-vrow-index]');
      if (!rowEl || !listContainerRef.current?.contains(rowEl)) return -1;
      const parsed = Number(rowEl.getAttribute('data-vrow-index'));
      return Number.isFinite(parsed) ? parsed : -1;
    };

    const handleStep = (delta: number): boolean => {
      const curIdx = getFocusedRowIndex();
      const total = totalVisibleRef.current;
      if (curIdx < 0 || total <= 0) return false;
      const nextIdx = Math.max(0, Math.min(total - 1, curIdx + delta));
      if (nextIdx === curIdx) return false;
      jumpToIndexRef.current(nextIdx, { focus: true, smooth: false });
      return true;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;

      if (e.key === 'PageDown' || e.key === 'MediaFastForward') {
        if (handleStep(25)) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }
      if (e.key === 'PageUp' || e.key === 'MediaRewind') {
        if (handleStep(-25)) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        const curIdx = getFocusedRowIndex();
        if (curIdx >= 0 && curIdx >= endIndexRef.current - 2 && curIdx + 1 < totalVisibleRef.current) {
          e.preventDefault();
          e.stopImmediatePropagation();
          jumpToIndexRef.current(curIdx + 1, { focus: true, smooth: false });
        }
      } else if (e.key === 'ArrowUp') {
        const curIdx = getFocusedRowIndex();
        if (curIdx > 0 && curIdx <= startIndexRef.current + 1) {
          e.preventDefault();
          e.stopImmediatePropagation();
          jumpToIndexRef.current(curIdx - 1, { focus: true, smooth: false });
        }
      }
    };

    const onRemoteKey = (evt: Event) => {
      const detail = (evt as CustomEvent<{ action?: FireRemoteAction }>).detail;
      if (!detail?.action) return;
      if (detail.action === 'FAST_FORWARD' && handleStep(25)) {
        evt.stopImmediatePropagation();
      } else if (detail.action === 'REWIND' && handleStep(-25)) {
        evt.stopImmediatePropagation();
      } else if (detail.action === 'DOWN') {
        const curIdx = getFocusedRowIndex();
        if (curIdx >= 0 && curIdx >= endIndexRef.current - 2 && curIdx + 1 < totalVisibleRef.current) {
          evt.stopImmediatePropagation();
          jumpToIndexRef.current(curIdx + 1, { focus: true, smooth: false });
        }
      } else if (detail.action === 'UP') {
        const curIdx = getFocusedRowIndex();
        if (curIdx > 0 && curIdx <= startIndexRef.current + 1) {
          evt.stopImmediatePropagation();
          jumpToIndexRef.current(curIdx - 1, { focus: true, smooth: false });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('breezy-remote-key', onRemoteKey, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('breezy-remote-key', onRemoteKey, true);
    };
  }, []);

  // Quick range jump buckets whenever the list has >120 channels so all 2,685+ channels are 1 click away
  const rangeBuckets = useMemo(() => {
    const total = visibleChannels.length;
    if (total <= 120) return [];
    const step = total > 1800 ? 500 : total > 600 ? 250 : 100;
    const buckets: { start: number; end: number; label: string }[] = [];
    for (let start = 0; start < total; start += step) {
      const end = Math.min(total - 1, start + step - 1);
      buckets.push({
        start,
        end,
        label: `${start + 1}–${end + 1}`,
      });
    }
    return buckets;
  }, [visibleChannels.length]);

  const activeChannel =
    channelIndexes.byId.get(selectedChannelId) ?? visibleChannels[0] ?? channels[0];

  const triggerServerLoad = useCallback(
    async (serverId: string, bypassCache = false) => {
      if (!onLoadServerOnDemand) return;
      setLoadingServerIds((prev) => ({ ...prev, [serverId]: true }));
      try {
        await onLoadServerOnDemand(serverId, { bypassCache });
      } finally {
        setLoadingServerIds((prev) => ({ ...prev, [serverId]: false }));
      }
    },
    [onLoadServerOnDemand]
  );

  const handleSelectServerTab = useCallback(
    (srv: ServerCatalogItem) => {
      setActiveServerId(srv.id);
      // Lazy-load server on demand only when the user selects an unloaded server
      if (srv.loadedCount === 0 && !loadingServerIds[srv.id] && srv.status?.state !== 'loading') {
        void triggerServerLoad(srv.id, false);
      }
    },
    [loadingServerIds, triggerServerLoad]
  );

  const handleSelectChannelPreview = useCallback((ch: LiveChannel) => {
    startTransition(() => {
      setSelectedChannelId(ch.id);
      setSelectedShow(null);
    });
  }, []);

  const handleSelectProgramPreview = useCallback((ch: LiveChannel, prog: EpgProgram) => {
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
  }, []);

  const handleFocusTvChannel = useCallback(
    (ch: LiveChannel, idx: number) => {
      handleFocusIndex(idx);
      startTransition(() => {
        setSelectedChannelId(ch.id);
        setSelectedShow(null);
      });
    },
    [handleFocusIndex]
  );

  const handleFocusTvProgram = useCallback(
    (ch: LiveChannel, prog: EpgProgram, idx: number) => {
      handleFocusIndex(idx);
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
    },
    [handleFocusIndex]
  );

  const handleClickTvProgram = useCallback(
    (ch: LiveChannel, prog: EpgProgram) => {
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
    },
    [onWatchLive]
  );

  const handleCompactWatch = useCallback(
    (ch: LiveChannel) => {
      setSelectedChannelId(ch.id);
      setSelectedShow(null);
      onWatchLive(ch);
    },
    [onWatchLive]
  );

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

  const visibleRawGroups = showAllRawGroups
    ? channelIndexes.rawGroupsSorted
    : channelIndexes.rawGroupsSorted.slice(0, INITIAL_RAW_GROUPS_VISIBLE);

  const loadedServersCount = allServersCatalog.filter((s) => s.enabled || s.loadedCount > 0).length;

  const resetAllFilters = () => {
    setActiveMainCategory('All Channels');
    setActiveSubCategory('All');
    setActiveServerId('all');
    setActiveRawGroup('All Groups');
    setQuickQuery('');
  };

  const emptyGuideState = (() => {
    if (filterMode === 'servers' && activeServerMeta) {
      const isLoadingThis =
        Boolean(loadingServerIds[activeServerMeta.id]) ||
        activeServerMeta.status?.state === 'loading';
      const hasError = activeServerMeta.status?.state === 'error';
      return (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-outline bg-surface-container-low p-8 text-center">
          {isLoadingThis ? (
            <>
              <Loader2 className="h-7 w-7 animate-spin text-primary" aria-hidden="true" />
              <p className="font-headline text-lg font-semibold text-on-surface">
                Loading {activeServerMeta.name}...
              </p>
              <p className="font-body text-sm text-on-surface-variant">
                Fetching only this server on demand while keeping the rest of your guide fast.
              </p>
            </>
          ) : (
            <>
              <p className="font-headline text-lg font-semibold text-on-surface">
                {hasError
                  ? `${activeServerMeta.name} did not respond`
                  : `${activeServerMeta.name} is not loaded yet`}
              </p>
              <p className="max-w-md font-body text-sm text-on-surface-variant">
                {hasError
                  ? activeServerMeta.status?.error ?? 'The playlist host returned an error.'
                  : 'Load this server on demand to browse all of its live channels.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {onLoadServerOnDemand && (
                  <button
                    type="button"
                    onClick={() => void triggerServerLoad(activeServerMeta.id, true)}
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-primary px-6 py-2 font-label text-sm font-semibold text-on-primary"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>{hasError ? 'Retry Server' : 'Load Server Now'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveServerId('all')}
                  className="min-h-[44px] cursor-pointer rounded-full border border-outline bg-surface-container px-5 py-2 font-label text-sm font-semibold text-on-surface"
                >
                  Show All Servers
                </button>
              </div>
            </>
          )}
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-outline bg-surface-container-low p-8 text-center">
        <p className="font-headline text-lg font-semibold text-on-surface">
          No channels match this filter
        </p>
        <button
          type="button"
          onClick={resetAllFilters}
          className="min-h-[44px] cursor-pointer rounded-full bg-primary px-5 py-2 font-label text-sm font-semibold text-on-primary"
        >
          Show All {channels.length.toLocaleString()} Channels
        </button>
      </div>
    );
  })();

  const showingFrom = visibleChannels.length === 0 ? 0 : startIndex + 1;
  const showingTo = Math.min(visibleChannels.length, endIndex);

  const rangeJumpBar = visibleChannels.length > 0 && (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-outline/80 bg-surface-container-low px-3.5 py-2.5">
      <span className="font-label text-xs font-semibold text-on-surface-variant tabular-nums sm:text-sm">
        Viewing {showingFrom.toLocaleString()}–{showingTo.toLocaleString()} of{' '}
        <span className="text-on-surface">{visibleChannels.length.toLocaleString()}</span> channels
        {activeServerMeta ? ` · ${activeServerMeta.name}` : ''}
      </span>

      {rangeBuckets.length > 0 && (
        <div
          role="group"
          aria-label="Jump to channel range"
          className="flex items-center gap-1.5 overflow-x-auto"
        >
          <span className="hidden font-label text-xs text-on-surface-variant sm:inline">Jump:</span>
          {rangeBuckets.map((bucket) => {
            const isActiveRange = startIndex >= bucket.start && startIndex <= bucket.end;
            return (
              <button
                key={bucket.label}
                type="button"
                onClick={() =>
                  jumpToIndex(bucket.start, { focus: layout.isTvMode, smooth: !layout.isTvMode })
                }
                className={`min-h-[36px] shrink-0 cursor-pointer rounded-lg px-2.5 py-1 font-label text-xs font-semibold tabular-nums whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActiveRange
                    ? 'bg-primary text-on-primary'
                    : 'border border-outline bg-surface-container text-on-surface-variant hover:border-primary hover:text-on-surface'
                }`}
              >
                {bucket.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const categoryFilterBar = (
    <section aria-label="Channel Categories and Servers" className="flex flex-col gap-3">
      {/* Mode Toggle Row: Smart Categories | All Servers | Raw Groups + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Guide Browsing Mode"
          className="inline-flex items-center rounded-full border border-outline bg-surface-container p-1"
        >
          <button
            type="button"
            aria-pressed={filterMode === 'smart'}
            onClick={() => setFilterMode('smart')}
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 font-label text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-4 sm:text-sm whitespace-nowrap ${
              filterMode === 'smart'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Categories</span>
          </button>
          <button
            type="button"
            aria-pressed={filterMode === 'servers'}
            onClick={() => setFilterMode('servers')}
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 font-label text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-4 sm:text-sm whitespace-nowrap ${
              filterMode === 'servers'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Server className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Servers ({allServersCatalog.length})</span>
          </button>
          <button
            type="button"
            aria-pressed={filterMode === 'raw'}
            onClick={() => setFilterMode('raw')}
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 font-label text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-4 sm:text-sm whitespace-nowrap ${
              filterMode === 'raw'
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Raw Groups ({channelIndexes.rawGroupsSorted.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-body text-xs font-medium text-on-surface-variant tabular-nums sm:text-sm">
            {isSyncingPlaylists
              ? `Loading playlists · ${channels.length.toLocaleString()} ready`
              : isSyncingEpg
                ? `${visibleChannels.length.toLocaleString()} channels · ${loadedServersCount} servers · Syncing guide...`
                : `${visibleChannels.length.toLocaleString()} channels · ${loadedServersCount}/${allServersCatalog.length} servers · ${epgMatchedCount.toLocaleString()} EPG`}
          </span>
          {!isCompactPhone && (
            <ViewModeToggle
              mode={viewMode}
              onChange={setViewMode}
              gridLabel="Guide"
              listLabel="List"
              compact
            />
          )}
          <button
            type="button"
            onClick={onOpenSourcesSettings}
            aria-label="Manage live sources"
            className="inline-flex h-11 min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-outline bg-surface-container px-3.5 font-label text-xs font-semibold text-on-surface hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-sm"
          >
            <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
            <span className="hidden sm:inline">Manage Sources</span>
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

      {/* Quick In-Guide Search Filter (Desktop / Tablet / Phone) */}
      {!layout.isTvMode && (
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-3.5 h-4 w-4 text-on-surface-variant"
            aria-hidden="true"
          />
          <input
            type="search"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder={`Filter ${baseFilteredChannels.length.toLocaleString()} channels by name, show, server, or #...`}
            aria-label="Filter guide channels"
            className="min-h-[44px] w-full rounded-xl border border-outline bg-surface-container py-2 pr-10 pl-10 font-body text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {quickQuery && (
            <button
              type="button"
              onClick={() => setQuickQuery('')}
              aria-label="Clear guide filter"
              className="absolute right-2 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-on-surface-variant hover:text-on-surface"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Tier 1: Smart Categories OR All Servers (with On-Demand Load) OR All Raw Groups */}
      {filterMode === 'smart' ? (
        <>
          <div
            className="flex items-center gap-2 overflow-x-auto pb-1"
            role="tablist"
            aria-label="Main Smart Categories"
          >
            {SMART_MAIN_TABS.map((category) => {
              const active = activeMainCategory === category;
              const count =
                category === 'All Channels'
                  ? channels.length
                  : channelIndexes.byMain.get(category)?.length ?? 0;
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
                    {count.toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>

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
                    <span className="text-[11px] opacity-75 tabular-nums">
                      {sub.count.toLocaleString()}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : filterMode === 'servers' ? (
        <div className="flex flex-col gap-2">
          <div
            className="flex items-center gap-2 overflow-x-auto pb-1"
            role="tablist"
            aria-label="All Streaming Servers"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeServerId === 'all'}
              onClick={() => setActiveServerId('all')}
              className={`inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                activeServerId === 'all'
                  ? 'bg-primary text-on-primary'
                  : 'border border-outline bg-surface-container text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span>All Servers</span>
              <span className="text-xs opacity-80 tabular-nums">
                {channels.length.toLocaleString()}
              </span>
            </button>

            {allServersCatalog.map((srv) => {
              const active = activeServerId === srv.id;
              const isLoading =
                Boolean(loadingServerIds[srv.id]) || srv.status?.state === 'loading';
              const isUnloaded = srv.loadedCount === 0 && !isLoading;
              return (
                <button
                  key={srv.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectServerTab(srv)}
                  className={`inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                    active
                      ? 'bg-primary text-on-primary'
                      : isUnloaded
                        ? 'border border-dashed border-outline bg-surface-container-low text-on-surface-variant hover:border-primary hover:text-on-surface'
                        : 'border border-outline bg-surface-container text-on-surface hover:border-primary'
                  }`}
                >
                  {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  {isUnloaded && !srv.enabled && (
                    <Download className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                  )}
                  <span>{srv.name}</span>
                  <span
                    className={`text-xs tabular-nums ${
                      active ? 'text-on-primary/80' : 'text-on-surface-variant/80'
                    }`}
                  >
                    {isLoading
                      ? 'Loading...'
                      : srv.loadedCount > 0
                        ? srv.loadedCount.toLocaleString()
                        : srv.enabled
                          ? '0'
                          : 'Load'}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="font-body text-xs text-on-surface-variant">
            Every built-in and custom server is listed above. Dashed servers stay unloaded until you
            select them to keep startup fast.
          </p>
        </div>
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
            All Groups ({channels.length.toLocaleString()})
          </button>
          {visibleRawGroups.map((grp) => {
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
                  {grp.count.toLocaleString()}
                </span>
              </button>
            );
          })}
          {!showAllRawGroups &&
            channelIndexes.rawGroupsSorted.length > INITIAL_RAW_GROUPS_VISIBLE && (
              <button
                type="button"
                onClick={() => setShowAllRawGroups(true)}
                className="min-h-[44px] shrink-0 cursor-pointer rounded-full border border-primary/60 bg-primary/15 px-4 py-2 font-label text-sm font-semibold text-primary whitespace-nowrap hover:bg-primary hover:text-on-primary"
              >
                Show All {channelIndexes.rawGroupsSorted.length} Groups
              </button>
            )}
        </div>
      )}
    </section>
  );

  // 1. Medium / Expanded Foldables & Tablets: Canonical Side-by-Side List-Detail Split View
  if (useSideBySideSplit) {
    return (
      <div className="flex flex-1 min-w-0 flex-col gap-6">
        {categoryFilterBar}
        {rangeJumpBar}

        <div className="grid grid-cols-12 items-start gap-6">
          {/* Left Pane: Virtualized Channel List & EPG Guide */}
          <section
            ref={listContainerRef}
            aria-label="Channel List and EPG"
            className="col-span-7 flex flex-col gap-3 xl:col-span-7"
          >
            {visibleChannels.length === 0 ? (
              emptyGuideState
            ) : (
              <>
                {topSpacerHeight > 0 && (
                  <div style={{ height: `${topSpacerHeight}px` }} aria-hidden="true" />
                )}
                {windowedChannels.map((ch, offset) => {
                  const rowIndex = startIndex + offset;
                  const isSelected = ch.id === activeChannel.id;
                  if (viewMode === 'list') {
                    return (
                      <ChannelListRow
                        key={ch.id}
                        rowIndex={rowIndex}
                        channel={ch}
                        isSelected={isSelected}
                        isFavorite={favoriteSet.has(ch.id)}
                        onPrimaryClick={() => handleCompactWatch(ch)}
                        onFocusItem={() => {
                          handleFocusIndex(rowIndex);
                          handleSelectChannelPreview(ch);
                        }}
                        onMouseEnterItem={() => handleSelectChannelPreview(ch)}
                        onToggleFavorite={
                          onToggleFavorite
                            ? () => onToggleFavorite(ch.id, ch.name)
                            : undefined
                        }
                      />
                    );
                  }
                  return (
                    <SplitChannelRow
                      key={ch.id}
                      channel={ch}
                      rowIndex={rowIndex}
                      isSelected={isSelected}
                      isFavorite={favoriteSet.has(ch.id)}
                      selectedShowTitle={
                        selectedShow && selectedShow.channelId === ch.id
                          ? selectedShow.title
                          : null
                      }
                      onSelectChannel={handleSelectChannelPreview}
                      onSelectProgram={handleSelectProgramPreview}
                      onToggleFavorite={onToggleFavorite}
                      onWatch={onWatchLive}
                      onFocusIndex={handleFocusIndex}
                    />
                  );
                })}
                {bottomSpacerHeight > 0 && (
                  <div style={{ height: `${bottomSpacerHeight}px` }} aria-hidden="true" />
                )}
              </>
            )}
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

  // 2. Compact Phones (<600dp): Streamlined virtualized single-pane list
  if (isCompactPhone) {
    return (
      <div className="flex flex-1 min-w-0 flex-col gap-5">
        <section
          aria-label="Featured Live Channel"
          className="overflow-hidden rounded-2xl border border-outline bg-surface-container/90 shadow-xl"
        >
          <div className="relative aspect-[16/9] w-full bg-surface-container-high">
            <ChannelArtwork channel={activeChannel} variant="hero" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
            <div className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-label text-xs font-semibold text-primary tabular-nums">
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
        {rangeJumpBar}

        <section
          ref={listContainerRef}
          aria-label="Live Channels"
          className="flex flex-col gap-3"
        >
          {visibleChannels.length === 0 ? (
            emptyGuideState
          ) : (
            <>
              {topSpacerHeight > 0 && (
                <div style={{ height: `${topSpacerHeight}px` }} aria-hidden="true" />
              )}
              {windowedChannels.map((ch, offset) => {
                const rowIndex = startIndex + offset;
                return (
                  <CompactChannelRow
                    key={ch.id}
                    channel={ch}
                    rowIndex={rowIndex}
                    isSelected={ch.id === activeChannel.id}
                    isFavorite={favoriteSet.has(ch.id)}
                    onSelectAndWatch={handleCompactWatch}
                    onToggleFavorite={onToggleFavorite}
                    onFocusIndex={handleFocusIndex}
                  />
                );
              })}
              {bottomSpacerHeight > 0 && (
                <div style={{ height: `${bottomSpacerHeight}px` }} aria-hidden="true" />
              )}
            </>
          )}
        </section>
      </div>
    );
  }

  // 3. Fire TV / Android TV 10-Foot Virtualized EPG Timeline Grid & List
  return (
    <div className="flex flex-1 min-w-0 flex-col gap-7">
      {/* 1. Live Now Preview Banner */}
      <section
        aria-label="Now Playing Live Preview"
        className="grid grid-cols-1 items-stretch overflow-hidden rounded-2xl border border-outline bg-surface-container/85 shadow-2xl backdrop-blur-xl lg:grid-cols-12"
      >
        <div className="flex flex-col justify-between gap-5 p-6 lg:col-span-7 lg:p-8">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-label text-sm font-bold text-live">LIVE NOW</span>
              <span className="text-on-surface-variant/40" aria-hidden="true">·</span>
              <span className="font-label text-lg font-semibold text-primary tabular-nums">
                CH {activeChannel.number} · {activeChannel.name}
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

        <div className="relative min-h-[210px] bg-surface-container-high lg:col-span-5 lg:min-h-[260px]">
          <ChannelArtwork channel={activeChannel} variant="hero" showSourceBadge />
        </div>
      </section>

      {categoryFilterBar}
      {rangeJumpBar}

      {/* 3. Virtualized Electronic Program Guide (EPG) Timeline Grid OR Compact List View */}
      <section aria-label="TV Schedule Guide" className="flex flex-col gap-4">
        {viewMode === 'grid' && visibleChannels.length > 0 && (
          <div className="hidden grid-cols-12 gap-4 px-3 font-label text-sm font-semibold text-on-surface-variant tabular-nums lg:grid">
            <div className="col-span-3">Channel</div>
            <div className="col-span-3 text-primary">On Now</div>
            <div className="col-span-3">Up Next</div>
            <div className="col-span-3">Later</div>
          </div>
        )}

        <div
          ref={listContainerRef}
          className={viewMode === 'list' ? 'flex flex-col gap-2.5' : 'flex flex-col gap-4'}
        >
          {visibleChannels.length === 0 ? (
            emptyGuideState
          ) : (
            <>
              {topSpacerHeight > 0 && (
                <div style={{ height: `${topSpacerHeight}px` }} aria-hidden="true" />
              )}
              {viewMode === 'list'
                ? windowedChannels.map((ch, offset) => {
                    const rowIndex = startIndex + offset;
                    return (
                      <ChannelListRow
                        key={ch.id}
                        rowIndex={rowIndex}
                        channel={ch}
                        isSelected={ch.id === activeChannel.id}
                        isFavorite={favoriteSet.has(ch.id)}
                        onPrimaryClick={() => handleCompactWatch(ch)}
                        onFocusItem={() => handleFocusTvChannel(ch, rowIndex)}
                        onToggleFavorite={
                          onToggleFavorite
                            ? () => onToggleFavorite(ch.id, ch.name)
                            : undefined
                        }
                      />
                    );
                  })
                : windowedChannels.map((ch, offset) => {
                    const rowIndex = startIndex + offset;
                    return (
                      <TvEpgGuideRow
                        key={ch.id}
                        channel={ch}
                        rowIndex={rowIndex}
                        isSelected={ch.id === activeChannel.id}
                        isFavorite={favoriteSet.has(ch.id)}
                        selectedShowTitle={
                          selectedShow && selectedShow.channelId === ch.id
                            ? selectedShow.title
                            : null
                        }
                        onFocusChannel={handleFocusTvChannel}
                        onFocusProgram={handleFocusTvProgram}
                        onClickProgram={handleClickTvProgram}
                        onToggleFavorite={onToggleFavorite}
                        onWatch={onWatchLive}
                      />
                    );
                  })}
              {bottomSpacerHeight > 0 && (
                <div style={{ height: `${bottomSpacerHeight}px` }} aria-hidden="true" />
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
