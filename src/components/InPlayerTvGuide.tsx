import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Loader2, Play, Radio, Search, Server, Sparkles, X } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import { DEFAULT_SOURCES_REGISTRY } from '../data/defaultSources';
import { useVirtualChannelWindow } from '../hooks/useVirtualChannelWindow';
import { MAIN_CATEGORIES, type MainCategory } from '../services/categoryNormalizer';
import { mapKeyboardEventToFireAction, type FireRemoteAction } from '../services/fireTvRemote';
import { isLogoFailed, markLogoFailed } from '../services/m3uParser';
import { getAutocompleteSuggestions } from '../services/smartSearchEngine';
import type { SourceLoadStatus, SourceRegistryConfig } from '../services/sourceRegistry';
import { FavoriteHeartButton } from './ChannelListRow';

interface InPlayerTvGuideProps {
  channels: LiveChannel[];
  favoriteIds?: string[];
  sourceConfig?: SourceRegistryConfig;
  sourceStatuses?: Record<string, SourceLoadStatus>;
  currentMediaId: string;
  isTvMode: boolean;
  onToggleFavorite?: (id: string, label: string) => void;
  onLoadServerOnDemand?: (sourceId: string, options?: { bypassCache?: boolean }) => Promise<void>;
  onSelectChannel: (channel: LiveChannel) => void;
  onClose: () => void;
}

type GuideBrowseMode = 'categories' | 'servers';

interface GuideServerEntry {
  id: string;
  name: string;
  enabled: boolean;
  loadedCount: number;
  status?: SourceLoadStatus;
}

const GUIDE_ROW_HEIGHT = 114;

const GuideChannelThumb = memo(function GuideChannelThumb({ channel }: { channel: LiveChannel }) {
  const [failed, setFailed] = useState(isLogoFailed(channel.logo));

  if (channel.logo && !failed) {
    return (
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-[#1B2232] p-1.5">
        <img
          src={channel.logo}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            markLogoFailed(channel.logo!);
            setFailed(true);
          }}
          className="h-full w-full object-contain"
        />
      </span>
    );
  }

  return (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[#1B2232] font-headline text-sm font-bold text-[#6AE8FF]">
      {channel.code}
    </span>
  );
});

const GuideChannelRow = memo(function GuideChannelRow({
  channel,
  rowIndex,
  isCurrent,
  isFavorite,
  onFocusIndex,
  onToggleFavorite,
  onSelect,
}: {
  channel: LiveChannel;
  rowIndex: number;
  isCurrent: boolean;
  isFavorite: boolean;
  onFocusIndex: (idx: number) => void;
  onToggleFavorite?: (id: string, label: string) => void;
  onSelect: (ch: LiveChannel) => void;
}) {
  const nextProgram = channel.programs.find((p) => !p.isLive);
  return (
    <div data-vrow-index={rowIndex} className="flex items-center gap-2">
      <button
        type="button"
        data-guide-channel="true"
        data-guide-current={isCurrent ? 'true' : undefined}
        onFocus={() => onFocusIndex(rowIndex)}
        onClick={() => onSelect(channel)}
        className={`flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 rounded-xl border p-3.5 text-left transition-colors ${
          isCurrent
            ? 'border-[#00D4FF] bg-[#102436]'
            : 'border-white/15 bg-[#151B27] hover:border-[#00D4FF]/70 hover:bg-[#1C2434]'
        }`}
      >
        <GuideChannelThumb channel={channel} />

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-headline text-base font-bold text-white">
              {channel.name}
            </span>
            {isCurrent ? (
              <span className="shrink-0 font-label text-xs font-bold text-[#00D4FF]">Watching</span>
            ) : (
              <span className="shrink-0 font-label text-xs font-medium text-white/65 tabular-nums">
                {channel.timeLeft}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 font-label text-xs font-semibold tabular-nums">
            <span className="text-[#6AE8FF]">CH {channel.number}</span>
            <span className="text-white/35" aria-hidden="true">·</span>
            <span className="truncate text-white/75">{channel.mainCategory}</span>
            {channel.sourceName && (
              <>
                <span className="text-white/35" aria-hidden="true">·</span>
                <span className="truncate text-white/55">{channel.sourceName}</span>
              </>
            )}
          </div>

          <div className="truncate font-body text-sm font-medium text-white/95">
            <span className="text-white/55">On now: </span>
            {channel.currentShow}
          </div>

          {nextProgram && (
            <div className="truncate font-body text-xs text-white/65">
              <span className="text-white/45">Up next ({nextProgram.time}): </span>
              {nextProgram.title}
            </div>
          )}

          {channel.hasEpg && channel.progress > 0 && (
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-[#00D4FF]"
                style={{ width: `${channel.progress}%` }}
              />
            </div>
          )}
        </div>

        {!isCurrent && (
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-[#1E2636] text-white"
            aria-hidden="true"
          >
            <Play className="h-4 w-4 fill-current" />
          </span>
        )}
      </button>

      {onToggleFavorite && (
        <FavoriteHeartButton
          overlay
          size="md"
          isFavorite={isFavorite}
          channelName={channel.name}
          onFocus={() => onFocusIndex(rowIndex)}
          onToggle={() => onToggleFavorite(channel.id, channel.name)}
        />
      )}
    </div>
  );
});

/**
 * Picture-behind-guide virtualized live TV schedule drawer that opens over the active video player
 * so users can browse ALL 2,685+ channels and ALL servers (with on-demand loading) while watching.
 */
export function InPlayerTvGuide({
  channels,
  favoriteIds = [],
  sourceConfig,
  sourceStatuses = {},
  currentMediaId,
  isTvMode,
  onToggleFavorite,
  onLoadServerOnDemand,
  onSelectChannel,
  onClose,
}: InPlayerTvGuideProps) {
  const [browseMode, setBrowseMode] = useState<GuideBrowseMode>('categories');
  const [activeCategory, setActiveCategory] = useState<'All' | MainCategory>('All');
  const [activeServerId, setActiveServerId] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [loadingServerIds, setLoadingServerIds] = useState<Record<string, boolean>>({});
  const deferredQuery = useDeferredValue(query);
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const panelRef = useRef<HTMLElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const modeRowRef = useRef<HTMLDivElement | null>(null);
  const catRowRef = useRef<HTMLDivElement | null>(null);
  const rangeRowRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  // Single-pass index for instant category & server switching
  const guideIndexes = useMemo(() => {
    const byCategory = new Map<string, LiveChannel[]>();
    const byServer = new Map<string, LiveChannel[]>();

    for (let i = 0; i < channels.length; i += 1) {
      const ch = channels[i];
      const catList = byCategory.get(ch.mainCategory);
      if (catList) catList.push(ch);
      else byCategory.set(ch.mainCategory, [ch]);

      const ids =
        ch.sourceIds && ch.sourceIds.length > 0 ? ch.sourceIds : ch.sourceId ? [ch.sourceId] : [];
      for (let s = 0; s < ids.length; s += 1) {
        const sid = ids[s];
        const sList = byServer.get(sid);
        if (sList) sList.push(ch);
        else byServer.set(sid, [ch]);
      }
    }

    return { byCategory, byServer };
  }, [channels]);

  const availableCategories = useMemo(() => {
    const list: { id: 'All' | MainCategory; count: number }[] = [
      { id: 'All', count: channels.length },
    ];
    for (const cat of MAIN_CATEGORIES) {
      const count = guideIndexes.byCategory.get(cat)?.length ?? 0;
      if (count > 0) {
        list.push({ id: cat, count });
      }
    }
    return list;
  }, [channels.length, guideIndexes.byCategory]);

  const allServers = useMemo<GuideServerEntry[]>(() => {
    const enabledDefaults = new Set(
      sourceConfig?.enabledDefaultSourceIds ??
        DEFAULT_SOURCES_REGISTRY.filter((s) => s.enabledByDefault).map((s) => s.id)
    );
    const items: GuideServerEntry[] = [];
    for (const custom of sourceConfig?.customSources ?? []) {
      items.push({
        id: custom.id,
        name: custom.name,
        enabled: custom.enabled,
        loadedCount: guideIndexes.byServer.get(custom.id)?.length ?? 0,
        status: sourceStatuses[custom.id],
      });
    }
    for (const def of DEFAULT_SOURCES_REGISTRY) {
      items.push({
        id: def.id,
        name: def.name,
        enabled: enabledDefaults.has(def.id),
        loadedCount: guideIndexes.byServer.get(def.id)?.length ?? 0,
        status: sourceStatuses[def.id],
      });
    }
    items.sort((a, b) => {
      if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
      if (a.loadedCount !== b.loadedCount) return b.loadedCount - a.loadedCount;
      return a.name.localeCompare(b.name);
    });
    return items;
  }, [guideIndexes.byServer, sourceConfig, sourceStatuses]);

  const guideAutocomplete = useMemo(() => {
    if (!query.trim()) return [];
    return getAutocompleteSuggestions(channels, query, 5);
  }, [channels, query]);

  const filteredChannels = useMemo(() => {
    const base =
      browseMode === 'servers'
        ? activeServerId === 'all'
          ? channels
          : guideIndexes.byServer.get(activeServerId) ?? []
        : activeCategory === 'All'
          ? channels
          : guideIndexes.byCategory.get(activeCategory) ?? [];

    const trimmed = deferredQuery.trim().toLowerCase();
    if (!trimmed) return base;
    return base.filter(
      (ch) =>
        ch.name.toLowerCase().includes(trimmed) ||
        ch.currentShow.toLowerCase().includes(trimmed) ||
        ch.number.toLowerCase().includes(trimmed) ||
        ch.subCategory.toLowerCase().includes(trimmed) ||
        (ch.sourceName?.toLowerCase().includes(trimmed) ?? false)
    );
  }, [
    activeCategory,
    activeServerId,
    browseMode,
    channels,
    deferredQuery,
    guideIndexes.byCategory,
    guideIndexes.byServer,
  ]);

  const currentChannelIndex = useMemo(
    () => filteredChannels.findIndex((c) => c.id === currentMediaId),
    [currentMediaId, filteredChannels]
  );

  const resetKey = `${browseMode}:${activeCategory}:${activeServerId}:${deferredQuery.trim().toLowerCase()}`;

  const {
    startIndex,
    endIndex,
    topSpacerHeight,
    bottomSpacerHeight,
    handleFocusIndex,
    jumpToIndex,
  } = useVirtualChannelWindow({
    totalCount: filteredChannels.length,
    estimatedRowHeight: GUIDE_ROW_HEIGHT,
    overscan: 6,
    scrollContainerRef: listRef,
    listContainerRef: listRef,
    resetKey,
    initialIndex: currentChannelIndex >= 0 ? currentChannelIndex : 0,
  });

  const windowedChannels = useMemo(
    () => filteredChannels.slice(startIndex, endIndex),
    [endIndex, filteredChannels, startIndex]
  );

  const rangeBuckets = useMemo(() => {
    const total = filteredChannels.length;
    if (total <= 200) return [];
    const step = total > 1500 ? 500 : 250;
    const buckets: { start: number; end: number; label: string }[] = [];
    for (let start = 0; start < total; start += step) {
      const end = Math.min(total - 1, start + step - 1);
      buckets.push({ start, end, label: `${start + 1}–${end + 1}` });
    }
    return buckets;
  }, [filteredChannels.length]);

  const totalCountRef = useRef(filteredChannels.length);
  totalCountRef.current = filteredChannels.length;
  const jumpToIndexRef = useRef(jumpToIndex);
  jumpToIndexRef.current = jumpToIndex;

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

  const handleSelectChannelAndClose = useCallback(
    (ch: LiveChannel) => {
      onSelectChannel(ch);
      onClose();
    },
    [onClose, onSelectChannel]
  );

  // Auto-jump & focus currently playing channel (even if it is channel #2,400!) when opening the guide
  useEffect(() => {
    const targetIdx = currentChannelIndex >= 0 ? currentChannelIndex : 0;
    if (filteredChannels.length > 0) {
      jumpToIndex(targetIdx, { focus: true, smooth: false });
    } else {
      closeBtnRef.current?.focus({ preventScroll: true });
    }
    // Only on initial mount of the guide drawer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Predictable D-pad & Firestick remote navigation across ALL 2,685+ virtualized rows
  useEffect(() => {
    const scrollBehavior: ScrollBehavior = isTvMode ? 'auto' : 'smooth';
    let lastRepeatMoveAt = 0;

    const getRowButtons = (container: HTMLElement | null) =>
      Array.from(container?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? []);

    const focusAndFrame = (el: HTMLElement | undefined, block: ScrollLogicalPosition = 'nearest') => {
      if (!el) return;
      document.documentElement.classList.add('keyboard-nav');
      el.focus({ preventScroll: true });
      el.scrollIntoView({ behavior: scrollBehavior, block, inline: 'center' });
    };

    const handleGuideAction = (action: FireRemoteAction, isRepeat = false) => {
      if (action === 'BACK' || action === 'GUIDE') {
        onClose();
        return;
      }

      if (
        isRepeat &&
        (action === 'UP' || action === 'DOWN' || action === 'LEFT' || action === 'RIGHT')
      ) {
        const now = performance.now();
        if (now - lastRepeatMoveAt < 75) return;
        lastRepeatMoveAt = now;
      }

      const active = document.activeElement as HTMLElement | null;
      const modeButtons = getRowButtons(modeRowRef.current);
      const catButtons = getRowButtons(catRowRef.current);
      const rangeButtons = getRowButtons(rangeRowRef.current);
      const listButtons = Array.from(
        listRef.current?.querySelectorAll<HTMLElement>(
          'button[data-guide-channel="true"]:not([disabled])'
        ) ?? []
      );

      const modeIdx = active ? modeButtons.indexOf(active) : -1;
      const catIdx = active ? catButtons.indexOf(active) : -1;
      const rangeIdx = active ? rangeButtons.indexOf(active) : -1;
      const listIdx = active ? listButtons.indexOf(active) : -1;
      const isCloseBtn = active === closeBtnRef.current;

      const activeVRowEl = active?.closest<HTMLElement>('[data-vrow-index]') ?? null;
      const activeVRowAttr = activeVRowEl?.getAttribute('data-vrow-index');
      const activeVRow =
        activeVRowAttr !== null && activeVRowAttr !== undefined ? Number(activeVRowAttr) : -1;
      const total = totalCountRef.current;

      // Menu button jumps directly between the category/server strip and channel list
      if (action === 'MENU') {
        if (catIdx !== -1 || modeIdx !== -1) {
          focusAndFrame(listButtons[0], 'nearest');
        } else {
          const activeCatBtn =
            catButtons.find((b) => b.getAttribute('aria-selected') === 'true') ?? catButtons[0];
          focusAndFrame(activeCatBtn);
        }
        return;
      }

      // Fast page-step across the ENTIRE virtualized 2,685+ channel list with Rewind/FF or CH+/CH-
      if (
        action === 'REWIND' ||
        action === 'FAST_FORWARD' ||
        action === 'CHANNEL_UP' ||
        action === 'CHANNEL_DOWN'
      ) {
        if (total === 0) return;
        const step = action === 'REWIND' || action === 'CHANNEL_UP' ? -15 : 15;
        const baseIdx = activeVRow >= 0 ? activeVRow : 0;
        const nextIdx = Math.max(0, Math.min(total - 1, baseIdx + step));
        jumpToIndexRef.current(nextIdx, { focus: true, smooth: false });
        return;
      }

      if (action === 'DOWN') {
        if (isCloseBtn) {
          focusAndFrame(modeButtons[0] ?? catButtons[0] ?? listButtons[0]);
        } else if (modeIdx !== -1) {
          const activeCatBtn =
            catButtons.find((b) => b.getAttribute('aria-selected') === 'true') ?? catButtons[0];
          focusAndFrame(activeCatBtn ?? listButtons[0]);
        } else if (catIdx !== -1) {
          focusAndFrame(rangeButtons[0] ?? listButtons[0], 'nearest');
        } else if (rangeIdx !== -1) {
          focusAndFrame(listButtons[0], 'nearest');
        } else if (activeVRow >= 0) {
          const nextVRow = activeVRow + 1;
          if (nextVRow < total) {
            const nextBtn = listRef.current?.querySelector<HTMLElement>(
              `[data-vrow-index="${nextVRow}"] button[data-guide-channel="true"]`
            );
            if (nextBtn) {
              focusAndFrame(nextBtn, 'nearest');
            } else {
              jumpToIndexRef.current(nextVRow, { focus: true, smooth: false });
            }
          }
        } else if (listIdx !== -1 && listIdx + 1 < listButtons.length) {
          focusAndFrame(listButtons[listIdx + 1], 'nearest');
        } else {
          focusAndFrame(listButtons[0] ?? catButtons[0]);
        }
        return;
      }

      if (action === 'UP') {
        if (activeVRow > 0) {
          const prevVRow = activeVRow - 1;
          const prevBtn = listRef.current?.querySelector<HTMLElement>(
            `[data-vrow-index="${prevVRow}"] button[data-guide-channel="true"]`
          );
          if (prevBtn) {
            focusAndFrame(prevBtn, 'nearest');
          } else {
            jumpToIndexRef.current(prevVRow, { focus: true, smooth: false });
          }
        } else if (activeVRow === 0 || listIdx === 0) {
          if (rangeButtons.length > 0) {
            focusAndFrame(rangeButtons[0]);
          } else {
            const activeCatBtn =
              catButtons.find((b) => b.getAttribute('aria-selected') === 'true') ?? catButtons[0];
            focusAndFrame(activeCatBtn ?? closeBtnRef.current ?? undefined);
          }
        } else if (rangeIdx !== -1) {
          const activeCatBtn =
            catButtons.find((b) => b.getAttribute('aria-selected') === 'true') ?? catButtons[0];
          focusAndFrame(activeCatBtn ?? modeButtons[0]);
        } else if (catIdx !== -1) {
          focusAndFrame(modeButtons[0] ?? closeBtnRef.current ?? undefined);
        } else if (modeIdx !== -1) {
          focusAndFrame(closeBtnRef.current ?? undefined);
        } else if (!isCloseBtn) {
          focusAndFrame(listButtons[0] ?? catButtons[0]);
        }
        return;
      }

      if (action === 'LEFT' || action === 'RIGHT') {
        const delta = action === 'RIGHT' ? 1 : -1;
        if (modeIdx !== -1 && modeButtons.length > 0) {
          const next = Math.max(0, Math.min(modeButtons.length - 1, modeIdx + delta));
          focusAndFrame(modeButtons[next]);
        } else if (catIdx !== -1 && catButtons.length > 0) {
          const next = Math.max(0, Math.min(catButtons.length - 1, catIdx + delta));
          focusAndFrame(catButtons[next]);
        } else if (rangeIdx !== -1 && rangeButtons.length > 0) {
          const next = Math.max(0, Math.min(rangeButtons.length - 1, rangeIdx + delta));
          focusAndFrame(rangeButtons[next]);
        } else if (action === 'RIGHT' && activeVRowEl) {
          const favBtn = activeVRowEl.querySelector<HTMLElement>('button[data-fav-toggle="true"]');
          if (favBtn && active !== favBtn) {
            focusAndFrame(favBtn, 'nearest');
          }
        } else if (action === 'LEFT' && activeVRowEl && active?.getAttribute('data-fav-toggle') === 'true') {
          const chBtn = activeVRowEl.querySelector<HTMLElement>('button[data-guide-channel="true"]');
          if (chBtn) {
            focusAndFrame(chBtn, 'nearest');
          }
        } else if (action === 'LEFT' && isCloseBtn) {
          focusAndFrame(modeButtons[0] ?? catButtons[0]);
        }
        return;
      }

      if (
        (action === 'SELECT' || action === 'PLAY_PAUSE' || action === 'PLAY') &&
        active &&
        active.tagName === 'BUTTON'
      ) {
        active.click();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target?.tagName === 'INPUT';
      if (isTyping && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (isTyping && e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        handleGuideAction('DOWN');
        return;
      }
      if (isTyping) return;

      if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      const mapped = mapKeyboardEventToFireAction(e, false);
      if (mapped && mapped !== 'VOICE_SEARCH') {
        e.preventDefault();
        e.stopPropagation();
        handleGuideAction(mapped, e.repeat);
      }
    };

    const onNativeRemoteKey = (evt: Event) => {
      const detail = (evt as CustomEvent<{ action?: FireRemoteAction; repeat?: boolean }>).detail;
      if (detail?.action && detail.action !== 'VOICE_SEARCH') {
        evt.stopImmediatePropagation();
        handleGuideAction(detail.action, Boolean(detail.repeat));
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('breezy-remote-key', onNativeRemoteKey, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('breezy-remote-key', onNativeRemoteKey, true);
    };
  }, [isTvMode, onClose]);

  const currentChannel = useMemo(
    () => channels.find((c) => c.id === currentMediaId) ?? null,
    [channels, currentMediaId]
  );

  const selectedServerObj = useMemo(
    () =>
      browseMode === 'servers' && activeServerId !== 'all'
        ? allServers.find((s) => s.id === activeServerId) ?? null
        : null,
    [activeServerId, allServers, browseMode]
  );

  const showingFrom = filteredChannels.length === 0 ? 0 : startIndex + 1;
  const showingTo = Math.min(filteredChannels.length, endIndex);

  return (
    <aside
      ref={panelRef}
      data-inplayer-guide="true"
      aria-label="Live TV Guide Overlay"
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-x-0 bottom-0 z-40 flex h-[78dvh] flex-col border-t border-white/15 bg-[#0B0D12] text-white shadow-[0_-12px_48px_rgba(0,0,0,0.9)] sm:inset-y-0 sm:right-0 sm:left-auto sm:h-full sm:w-[480px] sm:max-w-[92vw] sm:border-t-0 sm:border-l sm:shadow-[-16px_0_56px_rgba(0,0,0,0.9)] lg:w-[560px]"
    >
      {/* Guide Header */}
      <div
        style={
          isTvMode
            ? {
                paddingTop: 'max(calc(var(--safe-top) + 22px), 4.5vh)',
                paddingRight: 'max(calc(var(--safe-right) + 28px), 3.5vw)',
              }
            : {
                paddingTop: 'calc(var(--safe-top) + 14px)',
                paddingRight: 'calc(var(--safe-right) + 16px)',
              }
        }
        className="flex shrink-0 items-center justify-between gap-3 border-b border-white/15 bg-[#101521] px-4 pb-3"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#00D4FF]/40 bg-[#132234] text-[#00D4FF]">
            <Radio className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate font-headline text-lg font-bold text-white sm:text-xl">
              Live TV Guide
            </h3>
            <p className="truncate font-label text-xs font-medium text-white/75 tabular-nums sm:text-sm">
              {filteredChannels.length > 0
                ? `${showingFrom.toLocaleString()}–${showingTo.toLocaleString()} of ${filteredChannels.length.toLocaleString()} channels · ${allServers.length} servers`
                : `0 channels · ${allServers.length} servers`}
            </p>
          </div>
        </div>

        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Close TV Guide"
          className="inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-white/25 bg-[#182030] px-4 py-2 font-label text-sm font-semibold text-white whitespace-nowrap transition-colors hover:border-[#00D4FF] hover:bg-[#202B40]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
          <span>Close</span>
        </button>
      </div>

      {/* Currently Watching Context Strip */}
      {currentChannel && (
        <div className="flex shrink-0 flex-col gap-0.5 border-b border-white/10 bg-[#131926] px-4 py-2">
          <div className="flex items-center gap-2 font-label text-xs font-semibold text-[#6AE8FF] tabular-nums">
            <span className="text-white">Now Watching</span>
            <span className="text-white/35" aria-hidden="true">·</span>
            <span>CH {currentChannel.number}</span>
            <span className="text-white/35" aria-hidden="true">·</span>
            <span className="truncate text-white">{currentChannel.name}</span>
          </div>
          <p className="truncate font-body text-xs text-white/75">{currentChannel.currentShow}</p>
        </div>
      )}

      {/* Mode Switcher: Categories vs All Servers */}
      <div
        ref={modeRowRef}
        role="group"
        aria-label="In-Player Guide Mode"
        className="flex shrink-0 items-center gap-2 border-b border-white/10 bg-[#0E131D] px-4 py-2"
      >
        <button
          type="button"
          aria-pressed={browseMode === 'categories'}
          onClick={() => setBrowseMode('categories')}
          className={`inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-label text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
            browseMode === 'categories'
              ? 'bg-[#00D4FF] font-bold text-[#001F27]'
              : 'border border-white/15 bg-[#161D2B] text-white/80 hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Categories</span>
        </button>
        <button
          type="button"
          aria-pressed={browseMode === 'servers'}
          onClick={() => setBrowseMode('servers')}
          className={`inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 font-label text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
            browseMode === 'servers'
              ? 'bg-[#00D4FF] font-bold text-[#001F27]'
              : 'border border-white/15 bg-[#161D2B] text-white/80 hover:text-white'
          }`}
        >
          <Server className="h-3.5 w-3.5" aria-hidden="true" />
          <span>All Servers ({allServers.length})</span>
        </button>
      </div>

      {/* Quick Filter Input + Instant Auto-Complete (Non-TV / Desktop & Mobile) */}
      {!isTvMode && (
        <div className="flex shrink-0 flex-col gap-2 border-b border-white/10 bg-[#0E131D] px-4 py-2">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-3.5 h-4 w-4 text-white/60"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search channels, shows, servers, or #..."
              aria-label="Filter TV guide channels"
              className="min-h-[40px] w-full rounded-xl border border-white/20 bg-[#151C2A] py-2 pr-3 pl-10 font-body text-sm text-white placeholder:text-white/55 focus:outline-none"
            />
          </div>
          {guideAutocomplete.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {guideAutocomplete.map((sug) => (
                <button
                  key={sug.id}
                  type="button"
                  onClick={() => setQuery(sug.label)}
                  className="min-h-[34px] shrink-0 cursor-pointer rounded-lg border border-[#00D4FF]/45 bg-[#122233] px-3 py-1 font-label text-xs font-semibold text-[#6AE8FF] whitespace-nowrap transition-colors hover:bg-[#00D4FF] hover:text-[#001F27]"
                >
                  {sug.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* High-Contrast Category OR Server Strip */}
      <div
        ref={catRowRef}
        role="tablist"
        aria-label={browseMode === 'servers' ? 'TV Guide Servers' : 'TV Guide Categories'}
        className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-white/15 bg-[#0F141F] px-4 py-2.5"
      >
        {browseMode === 'categories' ? (
          availableCategories.map((cat) => {
            const selected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setActiveCategory(cat.id);
                  listRef.current?.scrollTo({ top: 0 });
                }}
                className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 font-label text-sm font-semibold whitespace-nowrap transition-colors ${
                  selected
                    ? 'bg-[#00D4FF] font-bold text-[#001F27]'
                    : 'border border-white/15 bg-[#171E2C] text-white/85 hover:border-[#00D4FF]/60 hover:text-white'
                }`}
              >
                <span>{cat.id}</span>
                <span className={`text-xs tabular-nums ${selected ? 'opacity-80' : 'text-white/55'}`}>
                  {cat.count.toLocaleString()}
                </span>
              </button>
            );
          })
        ) : (
          <>
            <button
              type="button"
              role="tab"
              aria-selected={activeServerId === 'all'}
              onClick={() => {
                setActiveServerId('all');
                listRef.current?.scrollTo({ top: 0 });
              }}
              className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 font-label text-sm font-semibold whitespace-nowrap transition-colors ${
                activeServerId === 'all'
                  ? 'bg-[#00D4FF] font-bold text-[#001F27]'
                  : 'border border-white/15 bg-[#171E2C] text-white/85 hover:border-[#00D4FF]/60 hover:text-white'
              }`}
            >
              <span>All Servers</span>
              <span className="text-xs opacity-80 tabular-nums">{channels.length.toLocaleString()}</span>
            </button>
            {allServers.map((srv) => {
              const selected = activeServerId === srv.id;
              const isLoading =
                Boolean(loadingServerIds[srv.id]) || srv.status?.state === 'loading';
              const isUnloaded = srv.loadedCount === 0 && !isLoading;
              return (
                <button
                  key={srv.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setActiveServerId(srv.id);
                    listRef.current?.scrollTo({ top: 0 });
                    if (isUnloaded) {
                      void triggerServerLoad(srv.id, false);
                    }
                  }}
                  className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-label text-sm font-semibold whitespace-nowrap transition-colors ${
                    selected
                      ? 'bg-[#00D4FF] font-bold text-[#001F27]'
                      : isUnloaded
                        ? 'border border-dashed border-white/25 bg-[#131926] text-white/75 hover:border-[#00D4FF]/60 hover:text-white'
                        : 'border border-white/15 bg-[#171E2C] text-white/90 hover:border-[#00D4FF]/60 hover:text-white'
                  }`}
                >
                  {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  {isUnloaded && !srv.enabled && (
                    <Download className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                  )}
                  <span>{srv.name}</span>
                  <span
                    className={`text-xs tabular-nums ${selected ? 'opacity-80' : 'text-white/55'}`}
                  >
                    {isLoading
                      ? '...'
                      : srv.loadedCount > 0
                        ? srv.loadedCount.toLocaleString()
                        : srv.enabled
                          ? '0'
                          : 'Load'}
                  </span>
                </button>
              );
            })}
          </>
        )}
      </div>

      {/* Quick Channel Range Jump Strip (for 200+ channels so channel #2,500 is 1 click away) */}
      {rangeBuckets.length > 0 && (
        <div
          ref={rangeRowRef}
          role="group"
          aria-label="Jump to channel range"
          className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-white/10 bg-[#0C111B] px-4 py-2"
        >
          <span className="shrink-0 font-label text-xs text-white/55">Jump:</span>
          {rangeBuckets.map((bucket) => {
            const isActiveRange = startIndex >= bucket.start && startIndex <= bucket.end;
            return (
              <button
                key={bucket.label}
                type="button"
                onClick={() => jumpToIndex(bucket.start, { focus: isTvMode, smooth: !isTvMode })}
                className={`min-h-[34px] shrink-0 cursor-pointer rounded-md px-2.5 py-1 font-label text-xs font-semibold tabular-nums whitespace-nowrap transition-colors ${
                  isActiveRange
                    ? 'bg-[#00D4FF] font-bold text-[#001F27]'
                    : 'border border-white/15 bg-[#151C2A] text-white/75 hover:border-[#00D4FF]/60 hover:text-white'
                }`}
              >
                {bucket.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Virtualized Scrollable High-Contrast Channel & Live Schedule Rows */}
      <div
        ref={listRef}
        style={
          isTvMode
            ? {
                paddingRight: 'max(calc(var(--safe-right) + 24px), 3vw)',
              }
            : undefined
        }
        className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3.5 py-3.5"
      >
        {filteredChannels.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            {selectedServerObj &&
            (loadingServerIds[selectedServerObj.id] ||
              selectedServerObj.status?.state === 'loading') ? (
              <>
                <Loader2 className="h-6 w-6 animate-spin text-[#00D4FF]" aria-hidden="true" />
                <p className="font-body text-sm text-white/85">
                  Loading {selectedServerObj.name} on demand...
                </p>
              </>
            ) : selectedServerObj ? (
              <>
                <p className="font-body text-sm text-white/80">
                  {selectedServerObj.name} has no channels loaded yet.
                </p>
                {onLoadServerOnDemand && (
                  <button
                    type="button"
                    onClick={() => void triggerServerLoad(selectedServerObj.id, true)}
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#00D4FF] px-5 py-2 font-label text-sm font-bold text-[#001F27]"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Load Server</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <p className="font-body text-sm text-white/75">No channels match this filter.</p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory('All');
                    setActiveServerId('all');
                    setQuery('');
                  }}
                  className="min-h-[44px] cursor-pointer rounded-xl bg-[#00D4FF] px-5 py-2 font-label text-sm font-bold text-[#001F27]"
                >
                  Show All Channels
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            {topSpacerHeight > 0 && (
              <div style={{ height: `${topSpacerHeight}px`, flexShrink: 0 }} aria-hidden="true" />
            )}
            {windowedChannels.map((ch, offset) => {
              const rowIndex = startIndex + offset;
              return (
                <GuideChannelRow
                  key={ch.id}
                  channel={ch}
                  rowIndex={rowIndex}
                  isCurrent={ch.id === currentMediaId}
                  isFavorite={favoriteSet.has(ch.id)}
                  onFocusIndex={handleFocusIndex}
                  onToggleFavorite={onToggleFavorite}
                  onSelect={handleSelectChannelAndClose}
                />
              );
            })}
            {bottomSpacerHeight > 0 && (
              <div
                style={{ height: `${bottomSpacerHeight}px`, flexShrink: 0 }}
                aria-hidden="true"
              />
            )}
          </>
        )}
      </div>

      {/* Clear Bottom Navigation Legend */}
      <div
        style={
          isTvMode
            ? {
                paddingBottom: 'max(calc(var(--safe-bottom) + 18px), 3.5vh)',
                paddingRight: 'max(calc(var(--safe-right) + 24px), 3vw)',
              }
            : { paddingBottom: 'max(calc(var(--safe-bottom) + 10px), 10px)' }
        }
        aria-hidden="true"
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/15 bg-[#101521] px-4 pt-2.5 font-label text-xs text-white/70"
      >
        <span>
          {isTvMode
            ? 'Up/Down Browse · RW/FF Skip 15 · Menu Categories/Servers · OK Watch · Back Close'
            : 'Scroll or jump ranges to browse all channels & servers · Back / Esc to close'}
        </span>
      </div>
    </aside>
  );
}
