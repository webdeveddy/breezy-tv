import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Radio, Search, X } from 'lucide-react';
import type { LiveChannel } from '../data/catalog';
import { MAIN_CATEGORIES, type MainCategory } from '../services/categoryNormalizer';
import { mapKeyboardEventToFireAction, type FireRemoteAction } from '../services/fireTvRemote';
import { isLogoFailed, markLogoFailed } from '../services/m3uParser';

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
      <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-outline bg-surface-container-high p-1">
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
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-outline bg-surface-container-high font-headline text-xs font-bold text-primary">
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
  const [visibleLimit, setVisibleLimit] = useState<number>(() => {
    const curIdx = channels.findIndex((c) => c.id === currentMediaId);
    return Math.max(GUIDE_PAGE_STEP, curIdx >= 0 ? curIdx + 20 : GUIDE_PAGE_STEP);
  });

  const panelRef = useRef<HTMLElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const catRowRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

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

  const filteredChannels = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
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
  }, [activeCategory, channels, query]);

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

  return (
    <aside
      ref={panelRef}
      data-inplayer-guide="true"
      aria-label="Live TV Guide Overlay"
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-x-0 bottom-0 z-40 flex h-[72dvh] flex-col border-t border-outline bg-[#0B0D12]/94 text-on-surface shadow-2xl backdrop-blur-xl sm:inset-y-0 sm:right-0 sm:left-auto sm:h-full sm:w-[440px] sm:max-w-[88vw] sm:border-t-0 sm:border-l lg:w-[520px]"
    >
      {/* Guide Header */}
      <div
        style={{
          paddingTop: 'calc(var(--safe-top) + 12px)',
          paddingRight: 'calc(var(--safe-right) + 16px)',
        }}
        className="flex shrink-0 items-center justify-between gap-3 border-b border-outline/80 px-4 pb-3"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/40 bg-primary/15 text-primary">
            <Radio className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="font-headline text-base font-bold text-on-surface sm:text-lg">
              Live TV Guide
            </h3>
            <p className="font-label text-xs text-on-surface-variant tabular-nums">
              {filteredChannels.length} channels · Playing in background
            </p>
          </div>
        </div>

        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Close TV Guide"
          className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-outline bg-surface-container px-3.5 font-label text-xs font-semibold text-on-surface transition-colors hover:border-primary"
        >
          <X className="h-4 w-4" aria-hidden="true" />
          <span>Close</span>
        </button>
      </div>

      {/* Quick Filter Input (Non-TV / Desktop & Mobile) */}
      {!isTvMode && (
        <div className="shrink-0 border-b border-outline/60 px-4 py-2.5">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-3 h-4 w-4 text-on-surface-variant"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleLimit(GUIDE_PAGE_STEP);
              }}
              placeholder="Filter channels or shows..."
              aria-label="Filter TV guide channels"
              className="min-h-[40px] w-full rounded-xl border border-outline bg-surface-container-low py-1.5 pr-3 pl-9 font-body text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Smart Category Filter Strip */}
      <div
        ref={catRowRef}
        role="tablist"
        aria-label="TV Guide Categories"
        className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-outline/70 px-4 py-2.5"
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
                setVisibleLimit(GUIDE_PAGE_STEP);
                listRef.current?.scrollTo({ top: 0 });
              }}
              className={`inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1 font-label text-xs font-semibold whitespace-nowrap transition-colors ${
                selected
                  ? 'bg-primary text-on-primary'
                  : 'border border-outline bg-surface-container text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span>{cat.id}</span>
              <span className="text-[11px] opacity-75 tabular-nums">{cat.count}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Channel & Live Schedule Rows */}
      <div
        ref={listRef}
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-3"
      >
        {renderedChannels.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <p className="font-body text-sm text-on-surface-variant">
              No channels match this filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveCategory('All');
                setQuery('');
              }}
              className="min-h-[40px] cursor-pointer rounded-full bg-primary px-5 py-1.5 font-label text-xs font-semibold text-on-primary"
            >
              Show All Channels
            </button>
          </div>
        ) : (
          renderedChannels.map((ch) => {
            const isCurrent = ch.id === currentMediaId;
            const nextProgram = ch.programs.find((p) => !p.isLive);
            return (
              <button
                key={ch.id}
                type="button"
                data-guide-channel="true"
                data-guide-current={isCurrent ? 'true' : undefined}
                onClick={() => {
                  onSelectChannel(ch);
                  onClose();
                }}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                  isCurrent
                    ? 'border-primary/80 bg-primary/12'
                    : 'border-outline/80 bg-surface-container/90 hover:border-primary/60 hover:bg-surface-container-high'
                }`}
              >
                <GuideChannelThumb channel={ch} />

                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 font-label text-xs font-bold text-primary tabular-nums">
                        CH {ch.number}
                      </span>
                      <span className="truncate font-headline text-sm font-bold text-on-surface">
                        {ch.name}
                      </span>
                    </div>
                    {isCurrent ? (
                      <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 font-label text-[10px] font-bold tracking-wide text-on-primary uppercase">
                        Watching
                      </span>
                    ) : (
                      <span className="shrink-0 font-label text-[11px] font-medium text-on-surface-variant tabular-nums">
                        {ch.timeLeft}
                      </span>
                    )}
                  </div>

                  <div className="truncate font-body text-xs font-medium text-on-surface">
                    {ch.currentShow}
                  </div>

                  {nextProgram && (
                    <div className="truncate font-body text-[11px] text-on-surface-variant">
                      Next ({nextProgram.time}): {nextProgram.title}
                    </div>
                  )}

                  {ch.hasEpg && ch.progress > 0 && (
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-surface-container-high">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${ch.progress}%` }}
                      />
                    </div>
                  )}
                </div>

                {!isCurrent && (
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-outline bg-surface-container-low text-on-surface-variant"
                    aria-hidden="true"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </span>
                )}
              </button>
            );
          })
        )}

        {filteredChannels.length > renderedChannels.length && (
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + GUIDE_PAGE_STEP)}
            className="mt-1 min-h-[44px] w-full cursor-pointer rounded-xl border border-outline bg-surface-container py-2.5 font-label text-xs font-semibold text-on-surface hover:border-primary"
          >
            Load More Channels ({filteredChannels.length - renderedChannels.length} more)
          </button>
        )}
      </div>
    </aside>
  );
}
