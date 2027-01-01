import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Radio, Search, X } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import { useAutoLoadMore } from '../hooks/useAutoLoadMore';
import { MAIN_CATEGORIES, type MainCategory } from '../services/categoryNormalizer';
import { mapKeyboardEventToFireAction, type FireRemoteAction } from '../services/fireTvRemote';
import { isLogoFailed, markLogoFailed } from '../services/m3uParser';
import { getAutocompleteSuggestions } from '../services/smartSearchEngine';
import { AutoLoadSentinel } from './ChannelListRow';

interface InPlayerTvGuideProps {
  channels: LiveChannel[];
  currentMediaId: string;
  isTvMode: boolean;
  onSelectChannel: (channel: LiveChannel) => void;
  onClose: () => void;
}

const GUIDE_PAGE_STEP = 45;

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

/**
 * Picture-behind-guide live TV schedule drawer that opens over the active video player
 * so users can browse categories, see what is on now and up next, and jump to another channel
 * while their current stream keeps playing uninterrupted.
 */
export function InPlayerTvGuide({
  channels,
  currentMediaId,
  isTvMode,
  onSelectChannel,
  onClose,
}: InPlayerTvGuideProps) {
  const [activeCategory, setActiveCategory] = useState<'All' | MainCategory>('All');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);

  const panelRef = useRef<HTMLElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const catRowRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const initialChannelMin = useMemo(() => {
    const curIdx = channels.findIndex((c) => c.id === currentMediaId);
    return Math.max(GUIDE_PAGE_STEP, curIdx >= 0 ? curIdx + 20 : GUIDE_PAGE_STEP);
  }, [channels, currentMediaId]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    map.set('All', channels.length);
    for (const ch of channels) {
      map.set(ch.mainCategory, (map.get(ch.mainCategory) ?? 0) + 1);
    }
    return map;
  }, [channels]);

  const availableCategories = useMemo(() => {
    const list: { id: 'All' | MainCategory; count: number }[] = [
      { id: 'All', count: channels.length },
    ];
    for (const cat of MAIN_CATEGORIES) {
      const count = categoryCounts.get(cat) ?? 0;
      if (count > 0) {
        list.push({ id: cat, count });
      }
    }
    return list;
  }, [categoryCounts, channels.length]);

  const guideAutocomplete = useMemo(() => {
    if (!query.trim()) return [];
    return getAutocompleteSuggestions(channels, query, 5);
  }, [channels, query]);

  const filteredChannels = useMemo(() => {
    const trimmed = deferredQuery.trim().toLowerCase();
    return channels.filter((ch) => {
      if (activeCategory !== 'All' && ch.mainCategory !== activeCategory) {
        return false;
      }
      if (!trimmed) return true;
      return (
        ch.name.toLowerCase().includes(trimmed) ||
        ch.currentShow.toLowerCase().includes(trimmed) ||
        ch.number.toLowerCase().includes(trimmed) ||
        ch.subCategory.toLowerCase().includes(trimmed)
      );
    });
  }, [activeCategory, channels, deferredQuery]);

  const {
    visibleLimit,
    hasMore,
    sentinelRef,
    handleItemFocusNearEnd,
  } = useAutoLoadMore({
    totalCount: filteredChannels.length,
    pageSize: GUIDE_PAGE_STEP,
    scrollRootRef: listRef,
    resetKey: `${activeCategory}:${deferredQuery.trim().toLowerCase()}`,
    minInitialCount: activeCategory === 'All' && !deferredQuery.trim() ? initialChannelMin : GUIDE_PAGE_STEP,
    focusLeadItems: 8,
  });

  const renderedChannels = useMemo(
    () => filteredChannels.slice(0, visibleLimit),
    [filteredChannels, visibleLimit]
  );

  // Auto-focus currently playing channel (or first channel) when opening the guide
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const list = listRef.current;
      if (!list) return;
      const currentBtn =
        list.querySelector<HTMLElement>('[data-guide-current="true"]') ??
        list.querySelector<HTMLElement>('button[data-guide-channel="true"]');
      if (currentBtn) {
        currentBtn.focus({ preventScroll: true });
        currentBtn.scrollIntoView({
          behavior: isTvMode ? 'auto' : 'smooth',
          block: 'center',
        });
      } else {
        closeBtnRef.current?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [isTvMode]);

  // Dedicated predictable D-pad & Firestick remote navigation inside the In-Player TV Guide
  useEffect(() => {
    const scrollBehavior: ScrollBehavior = isTvMode ? 'auto' : 'smooth';
    let lastRepeatMoveAt = 0;

    const getCatButtons = () =>
      Array.from(catRowRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? []);
    const getListButtons = () =>
      Array.from(listRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? []);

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
        if (now - lastRepeatMoveAt < 85) return;
        lastRepeatMoveAt = now;
      }

      const active = document.activeElement as HTMLElement | null;
      const catButtons = getCatButtons();
      const listButtons = getListButtons();

      const catIdx = active ? catButtons.indexOf(active) : -1;
      const listIdx = active ? listButtons.indexOf(active) : -1;
      const isCloseBtn = active === closeBtnRef.current;

      // Menu button jumps directly between the category strip and channel list
      if (action === 'MENU') {
        if (catIdx !== -1) {
          focusAndFrame(listButtons[0], 'nearest');
        } else {
          const activeCatBtn =
            catButtons.find((b) => b.getAttribute('aria-selected') === 'true') ?? catButtons[0];
          focusAndFrame(activeCatBtn);
        }
        return;
      }

      // Fast page-step through long channel guides with Rewind/FF or CH+/CH-
      if (
        action === 'REWIND' ||
        action === 'FAST_FORWARD' ||
        action === 'CHANNEL_UP' ||
        action === 'CHANNEL_DOWN'
      ) {
        if (listButtons.length === 0) return;
        const step = action === 'REWIND' || action === 'CHANNEL_UP' ? -6 : 6;
        const baseIdx = listIdx === -1 ? 0 : listIdx;
        const nextIdx = Math.max(0, Math.min(listButtons.length - 1, baseIdx + step));
        focusAndFrame(listButtons[nextIdx], 'center');
        return;
      }

      if (action === 'DOWN') {
        if (isCloseBtn) {
          focusAndFrame(catButtons[0] ?? listButtons[0]);
        } else if (catIdx !== -1) {
          focusAndFrame(listButtons[0], 'nearest');
        } else if (listIdx !== -1) {
          if (listIdx + 1 < listButtons.length) {
            focusAndFrame(listButtons[listIdx + 1], 'nearest');
          }
        } else {
          focusAndFrame(listButtons[0] ?? catButtons[0]);
        }
        return;
      }

      if (action === 'UP') {
        if (listIdx > 0) {
          focusAndFrame(listButtons[listIdx - 1], 'nearest');
        } else if (listIdx === 0) {
          const activeCatBtn =
            catButtons.find((b) => b.getAttribute('aria-selected') === 'true') ?? catButtons[0];
          focusAndFrame(activeCatBtn ?? closeBtnRef.current ?? undefined);
        } else if (catIdx !== -1) {
          focusAndFrame(closeBtnRef.current ?? undefined);
        } else if (!isCloseBtn) {
          focusAndFrame(listButtons[0] ?? catButtons[0]);
        }
        return;
      }

      if (action === 'LEFT' || action === 'RIGHT') {
        const delta = action === 'RIGHT' ? 1 : -1;
        if (catIdx !== -1 && catButtons.length > 0) {
          const next = Math.max(0, Math.min(catButtons.length - 1, catIdx + delta));
          focusAndFrame(catButtons[next]);
        } else if (action === 'LEFT' && isCloseBtn) {
          const activeCatBtn =
            catButtons.find((b) => b.getAttribute('aria-selected') === 'true') ?? catButtons[0];
          focusAndFrame(activeCatBtn);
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

  return (
    <aside
      ref={panelRef}
      data-inplayer-guide="true"
      aria-label="Live TV Guide Overlay"
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-x-0 bottom-0 z-40 flex h-[74dvh] flex-col border-t border-white/15 bg-[#0B0D12] text-white shadow-[0_-12px_48px_rgba(0,0,0,0.9)] sm:inset-y-0 sm:right-0 sm:left-auto sm:h-full sm:w-[460px] sm:max-w-[90vw] sm:border-t-0 sm:border-l sm:shadow-[-16px_0_56px_rgba(0,0,0,0.9)] lg:w-[540px]"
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
        className="flex shrink-0 items-center justify-between gap-3 border-b border-white/15 bg-[#101521] px-4 pb-3.5"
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
              {filteredChannels.length} channels · Stream keeps playing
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
        <div className="flex shrink-0 flex-col gap-0.5 border-b border-white/10 bg-[#131926] px-4 py-2.5">
          <div className="flex items-center gap-2 font-label text-xs font-semibold text-[#6AE8FF] tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-white">
              <span className="h-2 w-2 rounded-full bg-live" aria-hidden="true" />
              Now Watching
            </span>
            <span className="text-white/35" aria-hidden="true">
              ·
            </span>
            <span>CH {currentChannel.number}</span>
            <span className="text-white/35" aria-hidden="true">
              ·
            </span>
            <span className="truncate text-white">{currentChannel.name}</span>
          </div>
          <p className="truncate font-body text-xs text-white/75">{currentChannel.currentShow}</p>
        </div>
      )}

      {/* Quick Filter Input + Instant Auto-Complete (Non-TV / Desktop & Mobile) */}
      {!isTvMode && (
        <div className="flex shrink-0 flex-col gap-2 border-b border-white/10 bg-[#0E131D] px-4 py-2.5">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-3.5 h-4 w-4 text-white/60"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search channels, shows, or channel #..."
              aria-label="Filter TV guide channels"
              className="min-h-[42px] w-full rounded-xl border border-white/20 bg-[#151C2A] py-2 pr-3 pl-10 font-body text-sm text-white placeholder:text-white/55 focus:outline-none"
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

      {/* High-Contrast Category Filter Strip */}
      <div
        ref={catRowRef}
        role="tablist"
        aria-label="TV Guide Categories"
        className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-white/15 bg-[#0F141F] px-4 py-2.5"
      >
        {availableCategories.map((cat) => {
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
                {cat.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Scrollable High-Contrast Channel & Live Schedule Rows */}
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
        {renderedChannels.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <p className="font-body text-sm text-white/75">
              No channels match this filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveCategory('All');
                setQuery('');
              }}
              className="min-h-[44px] cursor-pointer rounded-xl bg-[#00D4FF] px-5 py-2 font-label text-sm font-bold text-[#001F27]"
            >
              Show All Channels
            </button>
          </div>
        ) : (
          renderedChannels.map((ch, idx) => {
            const isCurrent = ch.id === currentMediaId;
            const nextProgram = ch.programs.find((p) => !p.isLive);
            return (
              <button
                key={ch.id}
                type="button"
                data-guide-channel="true"
                data-guide-current={isCurrent ? 'true' : undefined}
                onFocus={() => handleItemFocusNearEnd(idx)}
                onClick={() => {
                  onSelectChannel(ch);
                  onClose();
                }}
                className={`cv-auto-row flex w-full cursor-pointer items-center gap-3.5 rounded-xl border p-3.5 text-left transition-colors ${
                  isCurrent
                    ? 'border-[#00D4FF] bg-[#102436]'
                    : 'border-white/15 bg-[#151B27] hover:border-[#00D4FF]/70 hover:bg-[#1C2434]'
                }`}
              >
                <GuideChannelThumb channel={ch} />

                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-headline text-base font-bold text-white">
                      {ch.name}
                    </span>
                    {isCurrent ? (
                      <span className="shrink-0 font-label text-xs font-bold text-[#00D4FF]">
                        Watching
                      </span>
                    ) : (
                      <span className="shrink-0 font-label text-xs font-medium text-white/65 tabular-nums">
                        {ch.timeLeft}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 font-label text-xs font-semibold tabular-nums">
                    <span className="text-[#6AE8FF]">CH {ch.number}</span>
                    <span className="text-white/35" aria-hidden="true">
                      ·
                    </span>
                    <span className="truncate text-white/70">{ch.mainCategory}</span>
                  </div>

                  <div className="truncate font-body text-sm font-medium text-white/95">
                    <span className="text-white/55">On now: </span>
                    {ch.currentShow}
                  </div>

                  {nextProgram && (
                    <div className="truncate font-body text-xs text-white/65">
                      <span className="text-white/45">Up next ({nextProgram.time}): </span>
                      {nextProgram.title}
                    </div>
                  )}

                  {ch.hasEpg && ch.progress > 0 && (
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full bg-[#00D4FF]"
                        style={{ width: `${ch.progress}%` }}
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
            );
          })
        )}

        <AutoLoadSentinel
          sentinelRef={sentinelRef}
          hasMore={hasMore}
          shownCount={renderedChannels.length}
          totalCount={filteredChannels.length}
        />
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
            ? 'Up/Down Browse · Left/Right Categories · OK Watch · Back Close'
            : 'Tap any channel to switch immediately · Back / Esc to close'}
        </span>
      </div>
    </aside>
  );
}
