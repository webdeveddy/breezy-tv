import { Suspense, lazy, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  SLEEP_TIMER_PRESETS,
  type CellularQualityCap,
  type LiveChannel,
  type NavRoute,
  type SettingsState,
  type SleepTimerMinutes,
} from './data/catalog';
import type { CustomPlaylistSource } from './data/defaultSources';
import { useAdaptiveLayout } from './hooks/useAdaptiveLayout';
import { detectMeteredConnection } from './services/adaptiveDisplayEngine';
import {
  clearAppCaches,
  loadRecentChannels,
  loadWatchProgress,
  recordRecentChannel,
  updateWatchProgress,
  type RecentChannelEntry,
  type WatchProgressMap,
} from './services/playbackStore';
import {
  EPG_CACHE_FRESH_MS,
  PLAYLIST_CACHE_FRESH_MS,
  loadCachedEpgMapWithMeta,
  loadCachedPlaylistEntriesWithMeta,
  loadRegistryConfig,
  mergeChannelsWithEpg,
  saveRegistryConfig,
  syncAllActivePlaylists,
  syncXmltvEpgForChannels,
  type EpgFeedStatus,
  type EpgProgrammeItem,
  type SourceLoadStatus,
  type SourceRegistryConfig,
} from './services/sourceRegistry';
import type { ParsedM3uEntry } from './services/m3uParser';
import {
  MobileBottomNav,
  MobileTopBar,
  NavigationRail,
} from './components/NavigationRail';
import { HomeView } from './components/HomeView';
import { ScreenSkeleton } from './components/ScreenSkeleton';
import { SplashScreen } from './components/SplashScreen';
import { BreezyBrandMark } from './components/BreezyBrandLogo';
import { VoiceSearchModal } from './components/VoiceSearchModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  mapKeyboardEventToFireAction,
  parseVoiceCommand,
  type FireRemoteAction,
} from './services/fireTvRemote';
import type { PlayerSession } from './components/PlayerOverlay';
import type { BooleanSettingKey, SettingsTab } from './components/SettingsView';

// Lazy-load secondary screens and HLS video player for fast cold start
const TitleDetailView = lazy(() =>
  import('./components/TitleDetailView').then((m) => ({ default: m.TitleDetailView }))
);
const LiveTvView = lazy(() =>
  import('./components/LiveTvView').then((m) => ({ default: m.LiveTvView }))
);
const MoviesView = lazy(() =>
  import('./components/MoviesView').then((m) => ({ default: m.MoviesView }))
);
const SeriesView = lazy(() =>
  import('./components/SeriesView').then((m) => ({ default: m.SeriesView }))
);
const FavoritesView = lazy(() =>
  import('./components/FavoritesView').then((m) => ({ default: m.FavoritesView }))
);
const SearchView = lazy(() =>
  import('./components/SearchView').then((m) => ({ default: m.SearchView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const PlayerOverlay = lazy(() =>
  import('./components/PlayerOverlay').then((m) => ({ default: m.PlayerOverlay }))
);

const FAVORITES_KEY = 'breezy_tv_favorites_v2';
const SETTINGS_KEY = 'breezy_tv_settings_v1';
const DPAD_HOLD_THROTTLE_MS = 55;

const ROUTE_BACK_LABELS: Record<Exclude<NavRoute, 'detail'>, string> = {
  home: 'Back to Home',
  live: 'Back to Live TV',
  movies: 'Back to Movies',
  series: 'Back to Series',
  favorites: 'Back to Favorites',
  search: 'Back to Search',
  settings: 'Back to Settings',
};

function loadStoredFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function loadStoredSettings(): SettingsState {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const merged = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } as SettingsState;
    if (!SLEEP_TIMER_PRESETS.includes(merged.sleepTimerMinutes)) {
      merged.sleepTimerMinutes = 0;
    }
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function findLogicalDefaultTarget(
  container: ParentNode | null,
  allowInputFocus = true
): HTMLElement | null {
  if (!container) return null;
  const preferredNodes = container.querySelectorAll<HTMLElement>(
    '[data-default-focus="true"]:not([disabled])'
  );
  for (let i = 0; i < preferredNodes.length; i++) {
    const el = preferredNodes[i];
    if (!allowInputFocus && el.tagName === 'INPUT') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return el;
  }

  const fallbackNodes = container.querySelectorAll<HTMLElement>(
    allowInputFocus
      ? 'button:not([disabled]), input:not([disabled]), a[href]'
      : 'button:not([disabled]), a[href]'
  );
  for (let i = 0; i < fallbackNodes.length; i++) {
    const el = fallbackNodes[i];
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return el;
  }
  return null;
}

function moveSpatialFocus(direction: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight') {
  const nodes = document.querySelectorAll<HTMLElement>(
    'button:not([disabled]), input:not([disabled]), a[href]'
  );

  // Single-pass DOMRect cache eliminates layout thrashing during rapid Firestick D-pad navigation
  const items: { el: HTMLElement; rect: DOMRect; inRail: boolean }[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      items.push({ el, rect, inRail: Boolean(el.closest('[data-tv-zone="rail"]')) });
    }
  }

  if (items.length === 0) return;

  const isTv = document.documentElement.classList.contains('tv-mode');
  const scrollBehavior: ScrollBehavior = isTv ? 'auto' : 'smooth';

  const active = document.activeElement as HTMLElement | null;
  const activeItem = active ? items.find((item) => item.el === active) : undefined;
  if (!activeItem) {
    const mainLogical = findLogicalDefaultTarget(document.querySelector('main'), !isTv);
    const preferred =
      mainLogical ??
      items.find((item) => item.inRail && item.el.getAttribute('aria-current') === 'page')?.el ??
      items[0].el;
    preferred.focus({ preventScroll: isTv });
    return;
  }

  const railItems = items.filter((item) => item.inRail);
  const mainItems = items.filter((item) => !item.inRail);

  // Inside the TV Navigation Rail: Up/Down moves cleanly down the vertical menu without jumping into main
  if (activeItem.inRail && (direction === 'ArrowUp' || direction === 'ArrowDown')) {
    const idx = railItems.indexOf(activeItem);
    if (idx !== -1) {
      const nextIdx = direction === 'ArrowDown' ? idx + 1 : idx - 1;
      if (nextIdx >= 0 && nextIdx < railItems.length) {
        const nextEl = railItems[nextIdx].el;
        nextEl.focus({ preventScroll: true });
        nextEl.scrollIntoView({ behavior: scrollBehavior, block: 'nearest', inline: 'nearest' });
      }
      return;
    }
  }

  // Pressing Right from the Navigation Rail lands directly on the screen's logical primary button if visible
  if (activeItem.inRail && direction === 'ArrowRight' && mainItems.length > 0) {
    const mainDefault = findLogicalDefaultTarget(document.querySelector('main'), !isTv);
    if (mainDefault) {
      const r = mainDefault.getBoundingClientRect();
      if (r.top >= -40 && r.bottom <= window.innerHeight + 120) {
        mainDefault.focus({ preventScroll: true });
        mainDefault.scrollIntoView({ behavior: scrollBehavior, block: 'nearest', inline: 'nearest' });
        return;
      }
    }
  }

  // Pressing Right from the Navigation Rail always enters main content smoothly
  const pool =
    activeItem.inRail && direction === 'ArrowRight' && mainItems.length > 0
      ? mainItems
      : !activeItem.inRail && direction === 'ArrowLeft'
        ? mainItems
        : items;

  const from = activeItem.rect;
  const fromCx = from.left + from.width / 2;
  const fromCy = from.top + from.height / 2;

  let bestEl: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = 0; i < pool.length; i++) {
    const item = pool[i];
    if (item.el === activeItem.el) continue;
    const rect = item.rect;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = cx - fromCx;
    const dy = cy - fromCy;

    let primary = 0;
    let secondary = 0;

    if (direction === 'ArrowRight') {
      if (dx <= 10) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === 'ArrowLeft') {
      if (dx >= -10) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === 'ArrowDown') {
      if (dy <= 10) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (direction === 'ArrowUp') {
      if (dy >= -10) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    const score = primary + secondary * 2.4;
    if (score < bestScore) {
      bestScore = score;
      bestEl = item.el;
    }
  }

  // If pressing Left from the leftmost item in main content, cleanly return focus to the active rail item
  if (!bestEl && !activeItem.inRail && direction === 'ArrowLeft' && railItems.length > 0) {
    const activeRail =
      railItems.find((item) => item.el.getAttribute('aria-current') === 'page') ??
      railItems.reduce((closest, item) => {
        const cCy = closest.rect.top + closest.rect.height / 2;
        const eCy = item.rect.top + item.rect.height / 2;
        return Math.abs(eCy - fromCy) < Math.abs(cCy - fromCy) ? item : closest;
      }, railItems[0]);
    bestEl = activeRail.el;
  }

  if (bestEl) {
    bestEl.focus({ preventScroll: true });
    bestEl.scrollIntoView({ behavior: scrollBehavior, block: 'nearest', inline: 'nearest' });
  }
}

export default function App() {
  const layout = useAdaptiveLayout();
  const [route, setRoute] = useState<NavRoute>('home');
  const [previousRoute, setPreviousRoute] = useState<Exclude<NavRoute, 'detail'>>('home');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [activeLiveChannelId, setActiveLiveChannelId] = useState<string>('');
  const [railPinned, setRailPinned] = useState<boolean>(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(loadStoredFavorites);
  const [recentChannels, setRecentChannels] = useState<RecentChannelEntry[]>(loadRecentChannels);
  const [settings, setSettings] = useState<SettingsState>(loadStoredSettings);
  const [, setWatchProgress] = useState<WatchProgressMap>(loadWatchProgress);
  const [playerSession, setPlayerSession] = useState<PlayerSession | null>(null);
  const [pendingCellularSession, setPendingCellularSession] = useState<PlayerSession | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState<boolean>(true);
  const [voiceModalOpen, setVoiceModalOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Verified live sources & XMLTV EPG state
  const [sourceConfig, setSourceConfig] = useState<SourceRegistryConfig>(loadRegistryConfig);
  const [parsedEntries, setParsedEntries] = useState<ParsedM3uEntry[]>([]);
  const [epgMap, setEpgMap] = useState<Record<string, EpgProgrammeItem[]>>({});
  const [sourceStatuses, setSourceStatuses] = useState<Record<string, SourceLoadStatus>>({});
  const [epgFeedStatuses, setEpgFeedStatuses] = useState<EpgFeedStatus[]>([]);
  const [isSyncingPlaylists, setIsSyncingPlaylists] = useState<boolean>(false);
  const [isSyncingEpg, setIsSyncingEpg] = useState<boolean>(false);
  const [sleepTimerEndsAt, setSleepTimerEndsAt] = useState<number | null>(null);
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const skipNextRouteFocusRef = useRef<boolean>(false);
  const lastDpadMoveRef = useRef<number>(0);
  const wasStreamingRef = useRef<boolean>(false);
  const mainRef = useRef<HTMLElement | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2600);
  }, []);

  // Merge 100% real verified M3U sources + compressed XMLTV EPG
  const {
    channels: liveChannels,
    hiddenDeadCount,
    duplicateMergedCount,
    epgMatchedCount,
  } = useMemo(
    () => mergeChannelsWithEpg(parsedEntries, epgMap, sourceConfig),
    [epgMap, parsedEntries, sourceConfig]
  );

  const recentChannelIds = useMemo(
    () => recentChannels.map((item) => item.channelId),
    [recentChannels]
  );

  const runSourcesAndEpgSync = useCallback(
    async (
      cfg: SourceRegistryConfig,
      options: { bypassCache?: boolean; skipPlaylists?: boolean; existingEntries?: ParsedM3uEntry[] } = {}
    ) => {
      let entries = options.existingEntries ?? [];

      if (!options.skipPlaylists) {
        setIsSyncingPlaylists(true);
        try {
          const result = await syncAllActivePlaylists(cfg, {
            bypassCache: options.bypassCache,
            onSourceStatus: (status) => {
              setSourceStatuses((prev) => ({ ...prev, [status.sourceId]: status }));
            },
            onEntriesUpdate: (partial) => {
              startTransition(() => setParsedEntries(partial));
            },
          });
          entries = result.entries;
          startTransition(() => {
            setParsedEntries(entries);
            setSourceStatuses(result.statuses);
          });
        } finally {
          setIsSyncingPlaylists(false);
        }
      }

      const { channels: nextChannels } = mergeChannelsWithEpg(entries, {}, cfg);
      if (nextChannels.length === 0) return;

      setIsSyncingEpg(true);
      try {
        const { map, feedResults } = await syncXmltvEpgForChannels(
          nextChannels,
          cfg.enabledEpgFeedIds
        );
        if (Object.keys(map).length > 0) {
          startTransition(() => setEpgMap(map));
        }
        startTransition(() => setEpgFeedStatuses(feedResults));
      } catch {
        // Keep cached EPG if remote feed times out
      } finally {
        setIsSyncingEpg(false);
      }
    },
    []
  );

  // Instant-resume boot: hydrate from IndexedDB cache first; skip redundant fetches if fresh
  // (NOTE: GitHub updater is NEVER called automatically — strict manual-only in Settings -> System & Updates)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [cachedPlaylistMeta, cachedEpgMeta] = await Promise.all([
        loadCachedPlaylistEntriesWithMeta(),
        loadCachedEpgMapWithMeta(),
      ]);
      if (cancelled) return;

      const now = Date.now();
      const hasCachedPlaylists = cachedPlaylistMeta.entries.length > 0;
      const hasCachedEpg = Object.keys(cachedEpgMeta.map).length > 0;
      const playlistsFresh =
        hasCachedPlaylists && now - cachedPlaylistMeta.savedAt < PLAYLIST_CACHE_FRESH_MS;
      const epgFresh = hasCachedEpg && now - cachedEpgMeta.savedAt < EPG_CACHE_FRESH_MS;

      if (hasCachedPlaylists) setParsedEntries(cachedPlaylistMeta.entries);
      if (hasCachedEpg) setEpgMap(cachedEpgMeta.map);

      if (playlistsFresh && epgFresh) {
        return;
      }

      await runSourcesAndEpgSync(loadRegistryConfig(), {
        bypassCache: false,
        skipPlaylists: playlistsFresh,
        existingEntries: cachedPlaylistMeta.entries,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [runSourcesAndEpgSync]);

  useEffect(() => {
    saveRegistryConfig(sourceConfig);
  }, [sourceConfig]);

  useEffect(() => {
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(favoriteIds));
    } catch {
      // Ignore storage quota issues
    }
  }, [favoriteIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota issues
    }
  }, [settings]);

  // Idle-preload PlayerOverlay (HLS.js) and LiveTvView chunks right after first paint
  // so selecting any channel or Live TV on Firestick opens instantaneously with zero chunk wait.
  useEffect(() => {
    const preload = () => {
      void import('./components/PlayerOverlay');
      void import('./components/LiveTvView');
    };
    const timer = window.setTimeout(preload, 550);
    return () => window.clearTimeout(timer);
  }, []);

  const handleNavigate = useCallback((nextRoute: NavRoute) => {
    startTransition(() => {
      if (nextRoute !== 'detail') {
        setPreviousRoute(nextRoute);
      }
      if (nextRoute === 'settings') {
        setSettingsTab('general');
      }
      setRoute(nextRoute);
    });
    window.scrollTo({
      top: 0,
      behavior: document.documentElement.classList.contains('tv-mode') ? 'auto' : 'smooth',
    });
  }, []);

  const handleOpenSourcesSettings = useCallback(() => {
    setSettingsTab('sources');
    setPreviousRoute('settings');
    setRoute('settings');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenDetail = useCallback(
    (id: string) => {
      restoreFocusRef.current = document.activeElement as HTMLElement | null;
      if (route !== 'detail') {
        setPreviousRoute(route);
      }
      setSelectedChannelId(id);
      setRoute('detail');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [route]
  );

  const focusMainLogicalDefault = useCallback(() => {
    const main = mainRef.current ?? document.querySelector('main');
    if (!main) return false;
    const allowInput = !layout.isTvMode && !layout.isTouchDevice;
    const target = findLogicalDefaultTarget(main, allowInput);
    if (target) {
      target.focus({ preventScroll: layout.isTvMode });
      return true;
    }
    return false;
  }, [layout.isTouchDevice, layout.isTvMode]);

  const prevNavFocusKeyRef = useRef<string>('');

  // Automatically place focus on the most logical primary button whenever navigating to a new screen or menu
  useEffect(() => {
    if (showSplash || playerSession || voiceModalOpen || pendingCellularSession) return;
    if (!layout.isTvMode && layout.isTouchDevice) return;

    const navKey = `${route}:${route === 'settings' ? settingsTab : ''}`;
    if (prevNavFocusKeyRef.current === navKey) return;
    prevNavFocusKeyRef.current = navKey;

    if (skipNextRouteFocusRef.current) {
      skipNextRouteFocusRef.current = false;
      return;
    }

    const main = mainRef.current ?? document.querySelector('main');
    if (!main) return;

    let done = false;
    let observer: MutationObserver | null = null;
    let timeoutId: number | null = null;

    const tryFocus = () => {
      if (done) return;
      const allowInput = !layout.isTvMode && !layout.isTouchDevice;
      // Wait for explicit [data-default-focus="true"] while lazy chunk/skeleton is mounting
      const preferred = main.querySelector<HTMLElement>(
        '[data-default-focus="true"]:not([disabled])'
      );
      if (preferred && (allowInput || preferred.tagName !== 'INPUT')) {
        const rect = preferred.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          done = true;
          preferred.focus({ preventScroll: layout.isTvMode });
          observer?.disconnect();
          if (timeoutId) window.clearTimeout(timeoutId);
        }
      }
    };

    const rafId = requestAnimationFrame(tryFocus);

    observer = new MutationObserver(() => {
      tryFocus();
    });
    observer.observe(main, { childList: true, subtree: true });

    timeoutId = window.setTimeout(() => {
      if (!done) {
        done = true;
        observer?.disconnect();
        focusMainLogicalDefault();
      }
    }, 650);

    return () => {
      done = true;
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, [
    focusMainLogicalDefault,
    layout.isTouchDevice,
    layout.isTvMode,
    pendingCellularSession,
    playerSession,
    route,
    settingsTab,
    showSplash,
    voiceModalOpen,
  ]);

  // Auto-focus primary CTA when Mobile Data warning dialog opens
  useEffect(() => {
    if (!pendingCellularSession) return;
    requestAnimationFrame(() => {
      const btn = document.querySelector<HTMLElement>(
        '[data-cellular-modal="true"] [data-default-focus="true"]'
      );
      btn?.focus({ preventScroll: true });
    });
  }, [pendingCellularSession]);

  const handleBackFromDetail = useCallback(() => {
    skipNextRouteFocusRef.current = true;
    setRoute(previousRoute);
    requestAnimationFrame(() => {
      const el = restoreFocusRef.current;
      if (el && document.contains(el)) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          el.focus({ preventScroll: layout.isTvMode });
          return;
        }
      }
      focusMainLogicalDefault();
    });
  }, [focusMainLogicalDefault, layout.isTvMode, previousRoute]);

  const handleToggleFavorite = useCallback(
    (id: string, label: string) => {
      setFavoriteIds((prev) => {
        const exists = prev.includes(id);
        showToast(exists ? `Removed ${label} from My List` : `Added ${label} to My List`);
        return exists ? prev.filter((item) => item !== id) : [id, ...prev];
      });
    },
    [showToast]
  );

  const handleRemoveFavorite = useCallback(
    (id: string, label: string) => {
      setFavoriteIds((prev) => prev.filter((item) => item !== id));
      showToast(`Removed ${label} from Favorites`);
    },
    [showToast]
  );

  const handleSaveProgress = useCallback(
    (mediaId: string, positionSec: number, durationSec: number, episodeId?: string) => {
      setWatchProgress((prev) => {
        const { next, completed } = updateWatchProgress(
          prev,
          mediaId,
          positionSec,
          durationSec,
          episodeId
        );
        if (completed) {
          showToast('Marked as watched');
        }
        return next;
      });
    },
    [showToast]
  );

  const startSessionWithCellularGuard = useCallback(
    (nextSession: PlayerSession) => {
      if (settings.warnOnMobileData && !layout.isTvMode && detectMeteredConnection()) {
        setPendingCellularSession(nextSession);
        return;
      }
      setPlayerSession(nextSession);
    },
    [layout.isTvMode, settings.warnOnMobileData]
  );

  const handleWatchLive = useCallback(
    (channel: LiveChannel) => {
      restoreFocusRef.current = document.activeElement as HTMLElement | null;
      setActiveLiveChannelId(channel.id);
      setRecentChannels((prev) => recordRecentChannel(prev, channel.id));
      startSessionWithCellularGuard({
        mediaId: channel.id,
        title: `${channel.name} · CH ${channel.number}`,
        subtitle: `${channel.currentShow} (${channel.timeSlot})`,
        image: channel.previewImage,
        quality: 'Auto HD',
        sources: channel.streamSources,
        isLive: true,
      });
    },
    [startSessionWithCellularGuard]
  );

  const handleOpenLiveGuide = useCallback((channel?: LiveChannel) => {
    if (channel) setActiveLiveChannelId(channel.id);
    setPreviousRoute('live');
    setRoute('live');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleStreamDead = useCallback(
    (url: string, title: string) => {
      setSourceConfig((prev) => {
        if (prev.deadStreamUrls[url]) return prev;
        return {
          ...prev,
          deadStreamUrls: { ...prev.deadStreamUrls, [url]: Date.now() },
        };
      });
      showToast(`Flagged offline stream on ${title}`);
    },
    [showToast]
  );

  const handleToggleDefaultSource = useCallback(
    (sourceId: string) => {
      setSourceConfig((prev) => {
        const enabled = prev.enabledDefaultSourceIds.includes(sourceId);
        const next: SourceRegistryConfig = {
          ...prev,
          enabledDefaultSourceIds: enabled
            ? prev.enabledDefaultSourceIds.filter((id) => id !== sourceId)
            : [...prev.enabledDefaultSourceIds, sourceId],
        };
        void runSourcesAndEpgSync(next, { bypassCache: false });
        return next;
      });
    },
    [runSourcesAndEpgSync]
  );

  const handleToggleEpgFeed = useCallback(
    (feedId: string) => {
      setSourceConfig((prev) => {
        const enabled = prev.enabledEpgFeedIds.includes(feedId);
        const next: SourceRegistryConfig = {
          ...prev,
          enabledEpgFeedIds: enabled
            ? prev.enabledEpgFeedIds.filter((id) => id !== feedId)
            : [...prev.enabledEpgFeedIds, feedId],
        };
        void runSourcesAndEpgSync(next, {
          bypassCache: false,
          skipPlaylists: parsedEntries.length > 0,
          existingEntries: parsedEntries,
        });
        return next;
      });
    },
    [parsedEntries, runSourcesAndEpgSync]
  );

  const handleAddCustomSource = useCallback(
    (source: CustomPlaylistSource) => {
      setSourceConfig((prev) => {
        const next: SourceRegistryConfig = {
          ...prev,
          customSources: [source, ...prev.customSources],
        };
        void runSourcesAndEpgSync(next, { bypassCache: true });
        return next;
      });
      showToast(`Added ${source.name}`);
    },
    [runSourcesAndEpgSync, showToast]
  );

  const handleUpdateCustomSource = useCallback(
    (updated: CustomPlaylistSource) => {
      setSourceConfig((prev) => {
        const next: SourceRegistryConfig = {
          ...prev,
          customSources: prev.customSources.map((s) => (s.id === updated.id ? updated : s)),
        };
        void runSourcesAndEpgSync(next, { bypassCache: true });
        return next;
      });
      showToast(`Updated ${updated.name}`);
    },
    [runSourcesAndEpgSync, showToast]
  );

  const handleToggleCustomSource = useCallback(
    (sourceId: string) => {
      setSourceConfig((prev) => {
        const next: SourceRegistryConfig = {
          ...prev,
          customSources: prev.customSources.map((s) =>
            s.id === sourceId ? { ...s, enabled: !s.enabled } : s
          ),
        };
        void runSourcesAndEpgSync(next, { bypassCache: false });
        return next;
      });
    },
    [runSourcesAndEpgSync]
  );

  const handleRemoveCustomSource = useCallback(
    (sourceId: string) => {
      setSourceConfig((prev) => {
        const next: SourceRegistryConfig = {
          ...prev,
          customSources: prev.customSources.filter((s) => s.id !== sourceId),
        };
        void runSourcesAndEpgSync(next, { bypassCache: false });
        return next;
      });
      showToast('Removed custom source');
    },
    [runSourcesAndEpgSync, showToast]
  );

  const handleDisableOfflineSources = useCallback(
    (offlineIds: string[]) => {
      if (offlineIds.length === 0) return;
      const offlineSet = new Set(offlineIds);
      setSourceConfig((prev) => {
        const next: SourceRegistryConfig = {
          ...prev,
          enabledDefaultSourceIds: prev.enabledDefaultSourceIds.filter((id) => !offlineSet.has(id)),
          enabledEpgFeedIds: prev.enabledEpgFeedIds.filter((id) => !offlineSet.has(id)),
          customSources: prev.customSources.map((s) =>
            offlineSet.has(s.id) ? { ...s, enabled: false } : s
          ),
        };
        void runSourcesAndEpgSync(next, { bypassCache: false });
        return next;
      });
      showToast(`Disabled ${offlineIds.length} offline server${offlineIds.length === 1 ? '' : 's'}`);
    },
    [runSourcesAndEpgSync, showToast]
  );

  const handleToggleShowDead = useCallback(() => {
    setSourceConfig((prev) => ({ ...prev, showFlaggedDead: !prev.showFlaggedDead }));
  }, []);

  const handleResetDeadStreams = useCallback(() => {
    setSourceConfig((prev) => ({ ...prev, deadStreamUrls: {} }));
    showToast('Reset dead stream health flags');
  }, [showToast]);

  const handleRefreshAllSources = useCallback(() => {
    showToast('Refreshing live playlists & XMLTV guide...');
    void runSourcesAndEpgSync(sourceConfig, { bypassCache: true });
  }, [runSourcesAndEpgSync, showToast, sourceConfig]);

  const handleClosePlayer = useCallback(() => {
    setPlayerSession(null);
    requestAnimationFrame(() => {
      const el = restoreFocusRef.current;
      if (el && document.contains(el)) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          el.focus({ preventScroll: layout.isTvMode });
          return;
        }
      }
      focusMainLogicalDefault();
    });
  }, [focusMainLogicalDefault, layout.isTvMode]);

  const handleToggleSetting = useCallback((key: BooleanSettingKey) => {
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleSetCellularCap = useCallback(
    (cap: CellularQualityCap) => {
      setSettings((prev) => ({ ...prev, cellularQualityCap: cap }));
      showToast(`Cellular quality cap set to ${cap === 'auto' ? 'Auto' : cap.toUpperCase()}`);
    },
    [showToast]
  );

  const handleSetSleepTimer = useCallback(
    (minutes: SleepTimerMinutes) => {
      setSettings((prev) => ({ ...prev, sleepTimerMinutes: minutes }));
      if (minutes === 0) {
        setSleepTimerEndsAt(null);
        setSleepTimerRemainingSec(null);
        showToast('Sleep timer turned off');
        return;
      }
      if (playerSession) {
        const endsAt = Date.now() + minutes * 60_000;
        setSleepTimerEndsAt(endsAt);
        setSleepTimerRemainingSec(minutes * 60);
        showToast(`Sleep timer set for ${minutes} min`);
      } else {
        setSleepTimerEndsAt(null);
        setSleepTimerRemainingSec(null);
        showToast(`Sleep timer set to ${minutes} min (arms when streaming starts)`);
      }
    },
    [playerSession, showToast]
  );

  const handleExtendSleepTimer = useCallback(
    (extraMinutes: number) => {
      const base = Math.max(Date.now(), sleepTimerEndsAt ?? Date.now());
      const nextEndsAt = base + extraMinutes * 60_000;
      setSleepTimerEndsAt(nextEndsAt);
      setSleepTimerRemainingSec(Math.max(1, Math.ceil((nextEndsAt - Date.now()) / 1000)));
      showToast(`Sleep timer extended by ${extraMinutes} min`);
    },
    [showToast, sleepTimerEndsAt]
  );

  // Automatically arm configured sleep timer when streaming begins; clear active countdown when player closes
  useEffect(() => {
    const isStreaming = Boolean(playerSession);
    if (isStreaming && !wasStreamingRef.current) {
      if (settings.sleepTimerMinutes > 0) {
        const endsAt = Date.now() + settings.sleepTimerMinutes * 60_000;
        setSleepTimerEndsAt(endsAt);
        setSleepTimerRemainingSec(settings.sleepTimerMinutes * 60);
      }
    } else if (!isStreaming && wasStreamingRef.current) {
      setSleepTimerEndsAt(null);
      setSleepTimerRemainingSec(null);
    }
    wasStreamingRef.current = isStreaming;
  }, [playerSession, settings.sleepTimerMinutes]);

  // Live 1-second sleep timer countdown & automatic stream shutdown
  useEffect(() => {
    if (!playerSession || sleepTimerEndsAt === null) return;

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((sleepTimerEndsAt - Date.now()) / 1000));
      setSleepTimerRemainingSec(remaining);
      if (remaining <= 0) {
        window.dispatchEvent(new CustomEvent('breezy-sleep-shutdown'));
        setSleepTimerEndsAt(null);
        setSleepTimerRemainingSec(null);
        setPlayerSession(null);
        requestAnimationFrame(() => {
          restoreFocusRef.current?.focus();
        });
        showToast('Sleep timer ended — streaming stopped');
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [playerSession, showToast, sleepTimerEndsAt]);

  const handleClearCache = useCallback(() => {
    clearAppCaches();
    setRecentChannels([]);
    showToast('Local playlist & guide cache cleared');
  }, [showToast]);

  const handleChannelStep = useCallback(
    (delta: 1 | -1) => {
      if (liveChannels.length === 0) return;
      const currentId = playerSession?.isLive ? playerSession.mediaId : activeLiveChannelId;
      const idx = liveChannels.findIndex((c) => c.id === currentId);
      const nextIdx =
        idx === -1 ? 0 : (idx + delta + liveChannels.length) % liveChannels.length;
      const nextCh = liveChannels[nextIdx];
      setActiveLiveChannelId(nextCh.id);
      if (playerSession?.isLive) {
        handleWatchLive(nextCh);
      } else {
        showToast(`CH ${nextCh.number} · ${nextCh.name}`);
      }
    },
    [activeLiveChannelId, handleWatchLive, liveChannels, playerSession, showToast]
  );

  const handleActivateVoiceSearch = useCallback(() => {
    setVoiceModalOpen(true);
  }, []);

  const executeVoiceTranscript = useCallback(
    (transcript: string) => {
      setVoiceModalOpen(false);
      const intent = parseVoiceCommand(transcript);

      if (intent.type === 'sleep_timer') {
        handleSetSleepTimer(intent.minutes);
        return;
      }

      if (intent.type === 'player_control') {
        if (playerSession) {
          window.dispatchEvent(
            new CustomEvent('breezy-player-voice-command', {
              detail: { command: intent.command },
            })
          );
          showToast(`Voice: ${transcript}`);
        } else {
          showToast(`Voice: "${transcript}" (start a channel first)`);
        }
        return;
      }

      if (intent.type === 'navigate') {
        if (playerSession) setPlayerSession(null);
        if (intent.route === 'settings' && intent.settingsTab) {
          setSettingsTab(intent.settingsTab);
        }
        setPreviousRoute(intent.route);
        setRoute(intent.route);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        showToast(`Voice: Opened ${intent.route === 'live' ? 'Live TV' : intent.route}`);
        return;
      }

      if (intent.type === 'play_query') {
        const needle = intent.query.toLowerCase();
        const matchedChannel = liveChannels.find(
          (ch) =>
            ch.name.toLowerCase().includes(needle) ||
            ch.currentShow.toLowerCase().includes(needle) ||
            ch.category.toLowerCase().includes(needle) ||
            (ch.sourceName?.toLowerCase().includes(needle) ?? false) ||
            (ch.groupTitle?.toLowerCase().includes(needle) ?? false)
        );
        if (matchedChannel) {
          handleWatchLive(matchedChannel);
          showToast(`Watching ${matchedChannel.name}`);
          return;
        }
        if (playerSession) setPlayerSession(null);
        setSearchQuery(intent.query);
        setPreviousRoute('search');
        setRoute('search');
        showToast(`Searching for "${intent.query}"`);
        return;
      }

      if (playerSession) setPlayerSession(null);
      setSearchQuery(intent.query);
      setPreviousRoute('search');
      setRoute('search');
      showToast(`Voice Search: "${intent.query}"`);
    },
    [handleSetSleepTimer, handleWatchLive, liveChannels, playerSession, showToast]
  );

  // Listen for direct Alexa / Fire OS Search Intents delivered from native MainActivity
  useEffect(() => {
    const onDirectAlexaIntent = (evt: Event) => {
      if (voiceModalOpen) return;
      const detail = (evt as CustomEvent<{ query?: string; autoPlay?: boolean }>).detail;
      if (!detail?.query) return;
      const phrase = detail.autoPlay ? `Play ${detail.query}` : detail.query;
      executeVoiceTranscript(phrase);
    };
    window.addEventListener('breezy-voice-result', onDirectAlexaIntent);
    return () => window.removeEventListener('breezy-voice-result', onDirectAlexaIntent);
  }, [executeVoiceTranscript, voiceModalOpen]);

  // Global Fire TV Remote Mapping (D-Pad, Back, Menu, Guide, Play/Pause, CH+/CH-, Alexa Voice)
  useEffect(() => {
    const dispatchGlobalAction = (action: FireRemoteAction, isRepeat = false) => {
      if (voiceModalOpen) return;

      if (action === 'VOICE_SEARCH') {
        handleActivateVoiceSearch();
        return;
      }

      if (playerSession) return;

      if (action === 'GUIDE') {
        handleNavigate('live');
        showToast('Live TV Guide');
        return;
      }

      if (action === 'MENU') {
        setSettingsTab(route === 'live' ? 'sources' : 'general');
        setPreviousRoute('settings');
        setRoute('settings');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        showToast('Opened Settings');
        return;
      }

      if (action === 'HOME') {
        handleNavigate('home');
        return;
      }

      if (action === 'CHANNEL_UP') {
        handleChannelStep(1);
        return;
      }

      if (action === 'CHANNEL_DOWN') {
        handleChannelStep(-1);
        return;
      }

      if (action === 'PLAY_PAUSE' || action === 'PLAY') {
        const active = document.activeElement as HTMLElement | null;
        if (active && active.tagName === 'BUTTON' && !active.closest('[data-tv-zone="rail"]')) {
          active.click();
          return;
        }
        const targetChannel =
          liveChannels.find((c) => c.id === activeLiveChannelId) ??
          liveChannels.find((c) => c.id === selectedChannelId) ??
          liveChannels[0];
        if (targetChannel) handleWatchLive(targetChannel);
        return;
      }

      if (action === 'SELECT') {
        const active = document.activeElement as HTMLElement | null;
        if (active && (active.tagName === 'BUTTON' || active.tagName === 'A')) {
          active.click();
        }
        return;
      }

      if (action === 'BACK') {
        if (route === 'detail') {
          handleBackFromDetail();
          return;
        }
        const target = document.activeElement as HTMLElement | null;
        const activeRailBtn =
          document.querySelector<HTMLElement>('[data-tv-zone="rail"] [aria-current="page"]') ??
          document.querySelector<HTMLElement>('[data-tv-zone="rail"] nav button');
        if (activeRailBtn && !target?.closest('[data-tv-zone="rail"]')) {
          activeRailBtn.focus({ preventScroll: layout.isTvMode });
        } else if (route !== 'home') {
          handleNavigate('home');
        }
        return;
      }

      if (action === 'UP' || action === 'DOWN' || action === 'LEFT' || action === 'RIGHT') {
        const now = performance.now();
        if (isRepeat && now - lastDpadMoveRef.current < DPAD_HOLD_THROTTLE_MS) {
          return;
        }
        lastDpadMoveRef.current = now;
        const dirMap = {
          UP: 'ArrowUp',
          DOWN: 'ArrowDown',
          LEFT: 'ArrowLeft',
          RIGHT: 'ArrowRight',
        } as const;
        moveSpatialFocus(dirMap[action]);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (voiceModalOpen) return;
      const target = event.target as HTMLElement | null;
      const isTyping = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      const action = mapKeyboardEventToFireAction(event, isTyping);
      if (!action) return;

      if (playerSession && action !== 'VOICE_SEARCH') return;

      event.preventDefault();
      dispatchGlobalAction(action, event.repeat);
    };

    const onNativeRemoteKey = (evt: Event) => {
      const action = (evt as CustomEvent<{ action?: FireRemoteAction }>).detail?.action;
      if (action) dispatchGlobalAction(action, false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('breezy-remote-key', onNativeRemoteKey);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('breezy-remote-key', onNativeRemoteKey);
    };
  }, [
    activeLiveChannelId,
    handleActivateVoiceSearch,
    handleBackFromDetail,
    handleChannelStep,
    handleNavigate,
    handleWatchLive,
    liveChannels,
    playerSession,
    route,
    selectedChannelId,
    showToast,
    voiceModalOpen,
  ]);

  const activeDetailChannel = useMemo(
    () => liveChannels.find((c) => c.id === selectedChannelId) ?? liveChannels[0] ?? null,
    [liveChannels, selectedChannelId]
  );

  return (
    <div className="safe-edge-root relative min-h-screen w-full overflow-x-hidden bg-surface text-on-surface">
      {showSplash && (
        <SplashScreen
          ready={liveChannels.length > 0}
          onDismiss={() => {
            setShowSplash(false);
            if (layout.isTvMode) {
              requestAnimationFrame(() => {
                if (!focusMainLogicalDefault()) {
                  const activeNav = document.querySelector<HTMLElement>(
                    '[data-tv-zone="rail"] [aria-current="page"]'
                  );
                  activeNav?.focus({ preventScroll: true });
                }
              });
            }
          }}
        />
      )}

      <div className="ambient-bleed pointer-events-none absolute inset-0" />

      {/* Universal Adaptive Shell: Proportional TV Overscan when isTvMode, Edge-to-Edge Window-Class layout on Mobile/Foldables/Tablets */}
      <div
        className={`relative z-10 flex min-h-screen ${
          layout.useBottomNav
            ? 'flex-col gap-5 px-4 pt-3 pb-28'
            : layout.isTvMode
              ? settings.overscanSafe
                ? 'flex-row gap-5 px-[3vw] py-[2.5vh]'
                : 'flex-row gap-4 px-4 py-3'
              : 'flex-row gap-6 px-5 py-5 md:gap-8 md:px-7 md:py-6'
        }`}
      >
        <MobileTopBar layout={layout} onNavigate={handleNavigate} />

        <NavigationRail
          layout={layout}
          activeRoute={route}
          pinned={railPinned}
          onTogglePin={() => setRailPinned((p) => !p)}
          onNavigate={handleNavigate}
        />

        <main ref={mainRef} className="flex min-w-0 flex-1 flex-col">
          <ErrorBoundary onReset={() => handleNavigate('home')}>
            <Suspense fallback={<ScreenSkeleton />}>
              {route === 'home' && (
                <HomeView
                  layout={layout}
                  liveChannels={liveChannels}
                  recentChannelIds={recentChannelIds}
                  favoriteIds={favoriteIds}
                  isSyncingPlaylists={isSyncingPlaylists}
                  isSyncingEpg={isSyncingEpg}
                  epgMatchedCount={epgMatchedCount}
                  onToggleFavorite={handleToggleFavorite}
                  onOpenDetail={handleOpenDetail}
                  onWatchLive={handleWatchLive}
                  onOpenLiveGuide={handleOpenLiveGuide}
                  onOpenSourcesSettings={handleOpenSourcesSettings}
                />
              )}

              {route === 'detail' && (
                <TitleDetailView
                  channel={activeDetailChannel}
                  backLabel={ROUTE_BACK_LABELS[previousRoute]}
                  isSaved={
                    activeDetailChannel ? favoriteIds.includes(activeDetailChannel.id) : false
                  }
                  onBack={handleBackFromDetail}
                  onToggleFavorite={() => {
                    if (activeDetailChannel) {
                      handleToggleFavorite(activeDetailChannel.id, activeDetailChannel.name);
                    }
                  }}
                  onWatchLive={handleWatchLive}
                />
              )}

              {route === 'live' && (
                <LiveTvView
                  layout={layout}
                  channels={liveChannels}
                  initialChannelId={activeLiveChannelId}
                  isSyncingPlaylists={isSyncingPlaylists}
                  isSyncingEpg={isSyncingEpg}
                  epgMatchedCount={epgMatchedCount}
                  onWatchLive={handleWatchLive}
                  onOpenSourcesSettings={handleOpenSourcesSettings}
                  onRefreshSources={handleRefreshAllSources}
                />
              )}

              {route === 'movies' && (
                <MoviesView
                  layout={layout}
                  liveChannels={liveChannels}
                  favoriteIds={favoriteIds}
                  isSyncingPlaylists={isSyncingPlaylists}
                  onToggleFavorite={handleToggleFavorite}
                  onOpenDetail={handleOpenDetail}
                  onWatchLive={handleWatchLive}
                  onOpenSourcesSettings={handleOpenSourcesSettings}
                />
              )}

              {route === 'series' && (
                <SeriesView
                  layout={layout}
                  liveChannels={liveChannels}
                  isSyncingPlaylists={isSyncingPlaylists}
                  onOpenDetail={handleOpenDetail}
                  onWatchLive={handleWatchLive}
                  onOpenSourcesSettings={handleOpenSourcesSettings}
                />
              )}

              {route === 'favorites' && (
                <FavoritesView
                  layout={layout}
                  liveChannels={liveChannels}
                  favoriteIds={favoriteIds}
                  onRemoveFavorite={handleRemoveFavorite}
                  onOpenDetail={handleOpenDetail}
                  onWatchLive={handleWatchLive}
                  onBrowseLive={() => handleNavigate('live')}
                />
              )}

              {route === 'search' && (
                <SearchView
                  layout={layout}
                  liveChannels={liveChannels}
                  query={searchQuery}
                  onQueryChange={setSearchQuery}
                  onActivateVoiceSearch={handleActivateVoiceSearch}
                  onOpenDetail={handleOpenDetail}
                  onWatchLive={handleWatchLive}
                />
              )}

              {route === 'settings' && (
                <SettingsView
                  layout={layout}
                  initialTab={settingsTab}
                  settings={settings}
                  sourceConfig={sourceConfig}
                  sourceStatuses={sourceStatuses}
                  epgFeedStatuses={epgFeedStatuses}
                  isSyncingPlaylists={isSyncingPlaylists}
                  isSyncingEpg={isSyncingEpg}
                  totalLiveChannels={liveChannels.length}
                  epgMatchedCount={epgMatchedCount}
                  hiddenDeadCount={hiddenDeadCount}
                  duplicateMergedCount={duplicateMergedCount}
                  onToggleSetting={handleToggleSetting}
                  onSetCellularCap={handleSetCellularCap}
                  onSetSleepTimer={handleSetSleepTimer}
                  sleepTimerRemainingSec={sleepTimerRemainingSec}
                  onToggleDefaultSource={handleToggleDefaultSource}
                  onToggleEpgFeed={handleToggleEpgFeed}
                  onAddCustomSource={handleAddCustomSource}
                  onUpdateCustomSource={handleUpdateCustomSource}
                  onToggleCustomSource={handleToggleCustomSource}
                  onRemoveCustomSource={handleRemoveCustomSource}
                  onDisableOfflineSources={handleDisableOfflineSources}
                  onToggleShowDead={handleToggleShowDead}
                  onResetDeadStreams={handleResetDeadStreams}
                  onRefreshAllSources={handleRefreshAllSources}
                  onTestVoiceSearch={handleActivateVoiceSearch}
                  onUpdateCommitted={(msg) => showToast(msg)}
                  onClearCache={handleClearCache}
                  onSignOut={() => {
                    handleNavigate('home');
                    showToast('Signed out of Breezy TV');
                  }}
                />
              )}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <MobileBottomNav layout={layout} activeRoute={route} onNavigate={handleNavigate} />

      {/* Mobile Data Cellular Streaming Confirmation Modal */}
      {pendingCellularSession && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cellular-warn-title"
          data-cellular-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-5 backdrop-blur-md"
        >
          <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-primary/50 bg-surface-container p-6 shadow-2xl">
            <h2 id="cellular-warn-title" className="font-headline text-xl font-bold text-on-surface">
              Streaming on Mobile Data
            </h2>
            <p className="font-body text-sm leading-relaxed text-on-surface-variant">
              You are currently on a metered cellular connection. Continue playing{' '}
              <strong className="text-on-surface">{pendingCellularSession.title}</strong>? Your
              Cellular Data Saver cap is set to{' '}
              <strong className="text-primary">
                {settings.cellularQualityCap === 'auto'
                  ? 'Auto'
                  : settings.cellularQualityCap.toUpperCase()}
              </strong>
              .
            </p>
            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                data-default-focus="true"
                onClick={() => {
                  const s = pendingCellularSession;
                  setPendingCellularSession(null);
                  setPlayerSession(s);
                }}
                className="min-h-[48px] w-full cursor-pointer rounded-full bg-primary px-5 py-2.5 font-label text-base font-semibold text-on-primary shadow-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
              >
                Continue Playing
              </button>
              <button
                type="button"
                onClick={() => {
                  const s = pendingCellularSession;
                  setSettings((prev) => ({ ...prev, warnOnMobileData: false }));
                  setPendingCellularSession(null);
                  setPlayerSession(s);
                }}
                className="min-h-[48px] w-full cursor-pointer rounded-full border border-outline bg-surface-container-low px-5 py-2.5 font-label text-sm font-semibold text-on-surface hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Always Allow on Cellular
              </button>
              <button
                type="button"
                onClick={() => setPendingCellularSession(null)}
                className="min-h-[44px] w-full cursor-pointer rounded-full px-5 py-2 font-label text-sm font-semibold text-on-surface-variant hover:text-on-surface"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Universal Adaptive HLS Video Player (TV 10-Foot, Mobile Gestures, PiP & Foldable Tabletop) */}
      {playerSession && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#0B0D12]">
              <div className="relative flex h-20 w-20 items-center justify-center">
                <div className="absolute inset-0 animate-spin rounded-full border-4 border-surface-container-high border-t-[#00D4FF] border-r-[#00FFB2]" />
                <BreezyBrandMark size="sm" glow={false} className="border-none bg-transparent shadow-none" />
              </div>
              <span className="font-body text-sm font-medium text-on-surface-variant">
                Opening stream player...
              </span>
            </div>
          }
        >
          <PlayerOverlay
            layout={layout}
            session={playerSession}
            settings={settings}
            liveChannels={liveChannels}
            onSelectChannel={handleWatchLive}
            onSaveProgress={handleSaveProgress}
            onStreamDead={handleStreamDead}
            onChannelStep={handleChannelStep}
            onActivateVoiceSearch={handleActivateVoiceSearch}
            sleepTimerRemainingSec={sleepTimerRemainingSec}
            onSetSleepTimer={handleSetSleepTimer}
            onExtendSleepTimer={handleExtendSleepTimer}
            onClose={handleClosePlayer}
          />
        </Suspense>
      )}

      {/* Fire TV Alexa & Voice Remote Overlay */}
      {voiceModalOpen && (
        <VoiceSearchModal
          voiceMicEnabled={settings.voiceMic}
          onResult={executeVoiceTranscript}
          onOpenSettings={() => {
            setSettingsTab('general');
            setPreviousRoute('settings');
            setRoute('settings');
          }}
          onClose={() => setVoiceModalOpen(false)}
        />
      )}

      {/* Subtle Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-5 z-50 rounded-full border border-primary/60 bg-surface-container/95 px-5 py-2.5 font-label text-sm font-semibold text-on-surface shadow-2xl backdrop-blur-xl sm:right-10 sm:text-base ${
            layout.useBottomNav ? 'bottom-24' : 'bottom-8'
          }`}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
