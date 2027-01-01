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
  saveCachedPlaylistEntries,
  saveRegistryConfig,
  syncAllActivePlaylists,
  syncSingleSourceOnDemand,
  syncXmltvEpgForChannels,
  type EpgFeedStatus,
  type EpgProgrammeItem,
  type SourceLoadStatus,
  type SourceRegistryConfig,
} from './services/sourceRegistry';
import { DEFAULT_SOURCES_REGISTRY } from './data/defaultSources';
import type { ParsedM3uEntry } from './services/m3uParser';
import { runSmartCatalogSearch } from './services/smartSearchEngine';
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
  stopNativeFireVoiceSearch,
  type FireRemoteAction,
} from './services/fireTvRemote';
import {
  findLogicalDefaultTarget,
  installFocusInputModeTracking,
  moveSpatialFocus,
  resetSpatialNavMemory,
} from './services/spatialNavigation';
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
  const [voiceSearchNonce, setVoiceSearchNonce] = useState<number>(0);
  const [lastVoiceSource, setLastVoiceSource] = useState<'alexa' | 'voice' | 'manual'>('manual');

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
  const lastBackPressRef = useRef<number>(0);
  const wasStreamingRef = useRef<boolean>(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const parsedEntriesRef = useRef<ParsedM3uEntry[]>(parsedEntries);
  parsedEntriesRef.current = parsedEntries;
  const sourceConfigRef = useRef<SourceRegistryConfig>(sourceConfig);
  sourceConfigRef.current = sourceConfig;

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

  // Idle-preload PlayerOverlay (HLS.js) and main navigation screens right after first paint
  // so switching tabs or opening any stream on Firestick / mobile is instantaneous.
  useEffect(() => {
    const preloadPrimary = () => {
      void import('./components/PlayerOverlay');
      void import('./components/LiveTvView');
    };
    const preloadSecondary = () => {
      void import('./components/SearchView');
      void import('./components/MoviesView');
      void import('./components/SeriesView');
      void import('./components/FavoritesView');
    };
    const t1 = window.setTimeout(preloadPrimary, 400);
    const t2 = window.setTimeout(preloadSecondary, 1200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  const handleManualSearchQueryChange = useCallback((next: string) => {
    setLastVoiceSource('manual');
    setSearchQuery(next);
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

  // Track keyboard/D-pad vs pointer mode so the Gold selection highlight is always clearly visible
  useEffect(() => installFocusInputModeTracking(), []);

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

    resetSpatialNavMemory();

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
        showToast(exists ? `Removed ${label} from Favorites` : `Added ${label} to Favorites`);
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

  const loadSingleServerOnly = useCallback(
    async (
      sourceId: string,
      cfg: SourceRegistryConfig,
      options: { bypassCache?: boolean; silent?: boolean } = {}
    ) => {
      const serverName =
        DEFAULT_SOURCES_REGISTRY.find((s) => s.id === sourceId)?.name ??
        cfg.customSources.find((s) => s.id === sourceId)?.name ??
        'Server';

      const { entries: freshEntries, status } = await syncSingleSourceOnDemand(sourceId, cfg, {
        bypassCache: options.bypassCache,
        onSourceStatus: (st) => {
          setSourceStatuses((prev) => ({ ...prev, [st.sourceId]: st }));
        },
      });

      if (status.state === 'error') {
        if (!options.silent) {
          showToast(`${serverName}: ${status.error ?? 'Unable to load server'}`);
        }
        return;
      }

      const merged = [
        ...parsedEntriesRef.current.filter((e) => e.sourceId !== sourceId),
        ...freshEntries,
      ];
      parsedEntriesRef.current = merged;
      startTransition(() => {
        setParsedEntries(merged);
      });
      void saveCachedPlaylistEntries(merged);

      if (!options.silent) {
        showToast(`Loaded ${serverName} (${freshEntries.length} streams)`);
      }

      // Hydrate EPG lazily for newly added server channels in the background
      if (freshEntries.length > 0 && cfg.enabledEpgFeedIds.length > 0) {
        const { channels: newCh } = mergeChannelsWithEpg(freshEntries, {}, cfg);
        if (newCh.length > 0) {
          try {
            const { map } = await syncXmltvEpgForChannels(newCh, cfg.enabledEpgFeedIds);
            if (Object.keys(map).length > 0) {
              startTransition(() => {
                setEpgMap((prev) => ({ ...prev, ...map }));
              });
            }
          } catch {
            // Keep existing EPG map if optional server EPG fails
          }
        }
      }
    },
    [showToast]
  );

  const removeServerEntriesInstantly = useCallback((sourceIdsToRemove: string[]) => {
    const removeSet = new Set(sourceIdsToRemove);
    const remaining = parsedEntriesRef.current.filter((e) => !removeSet.has(e.sourceId));
    parsedEntriesRef.current = remaining;
    startTransition(() => {
      setParsedEntries(remaining);
    });
    void saveCachedPlaylistEntries(remaining);
  }, []);

  const handleLoadServerOnDemand = useCallback(
    async (sourceId: string, options: { bypassCache?: boolean } = {}) => {
      const prev = sourceConfigRef.current;
      const isDefault = DEFAULT_SOURCES_REGISTRY.some((s) => s.id === sourceId);
      const isCustom = prev.customSources.some((s) => s.id === sourceId);

      let nextConfig = prev;
      if (isDefault && !prev.enabledDefaultSourceIds.includes(sourceId)) {
        nextConfig = {
          ...prev,
          enabledDefaultSourceIds: [...prev.enabledDefaultSourceIds, sourceId],
        };
        sourceConfigRef.current = nextConfig;
        setSourceConfig(nextConfig);
      } else if (isCustom) {
        const target = prev.customSources.find((s) => s.id === sourceId);
        if (target && !target.enabled) {
          nextConfig = {
            ...prev,
            customSources: prev.customSources.map((s) =>
              s.id === sourceId ? { ...s, enabled: true } : s
            ),
          };
          sourceConfigRef.current = nextConfig;
          setSourceConfig(nextConfig);
        }
      }

      await loadSingleServerOnly(sourceId, nextConfig, { bypassCache: options.bypassCache });
    },
    [loadSingleServerOnly]
  );

  const handleToggleDefaultSource = useCallback(
    (sourceId: string) => {
      const prev = sourceConfigRef.current;
      const enabled = prev.enabledDefaultSourceIds.includes(sourceId);
      const next: SourceRegistryConfig = {
        ...prev,
        enabledDefaultSourceIds: enabled
          ? prev.enabledDefaultSourceIds.filter((id) => id !== sourceId)
          : [...prev.enabledDefaultSourceIds, sourceId],
      };
      sourceConfigRef.current = next;
      setSourceConfig(next);

      if (enabled) {
        // Instant local removal — zero network requests
        removeServerEntriesInstantly([sourceId]);
      } else {
        // Load ONLY this single server on demand
        void loadSingleServerOnly(sourceId, next, { bypassCache: false });
      }
    },
    [loadSingleServerOnly, removeServerEntriesInstantly]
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
          skipPlaylists: parsedEntriesRef.current.length > 0,
          existingEntries: parsedEntriesRef.current,
        });
        return next;
      });
    },
    [runSourcesAndEpgSync]
  );

  const handleAddCustomSource = useCallback(
    (source: CustomPlaylistSource) => {
      const prev = sourceConfigRef.current;
      const next: SourceRegistryConfig = {
        ...prev,
        customSources: [source, ...prev.customSources],
      };
      sourceConfigRef.current = next;
      setSourceConfig(next);
      showToast(`Added ${source.name} — loading channels...`);
      void loadSingleServerOnly(source.id, next, { bypassCache: true });
    },
    [loadSingleServerOnly, showToast]
  );

  const handleUpdateCustomSource = useCallback(
    (updated: CustomPlaylistSource) => {
      const prev = sourceConfigRef.current;
      const next: SourceRegistryConfig = {
        ...prev,
        customSources: prev.customSources.map((s) => (s.id === updated.id ? updated : s)),
      };
      sourceConfigRef.current = next;
      setSourceConfig(next);
      showToast(`Updated ${updated.name}`);
      if (updated.enabled) {
        void loadSingleServerOnly(updated.id, next, { bypassCache: true });
      } else {
        removeServerEntriesInstantly([updated.id]);
      }
    },
    [loadSingleServerOnly, removeServerEntriesInstantly, showToast]
  );

  const handleToggleCustomSource = useCallback(
    (sourceId: string) => {
      const prev = sourceConfigRef.current;
      const target = prev.customSources.find((s) => s.id === sourceId);
      const willEnable = target ? !target.enabled : true;
      const next: SourceRegistryConfig = {
        ...prev,
        customSources: prev.customSources.map((s) =>
          s.id === sourceId ? { ...s, enabled: willEnable } : s
        ),
      };
      sourceConfigRef.current = next;
      setSourceConfig(next);

      if (willEnable) {
        void loadSingleServerOnly(sourceId, next, { bypassCache: false });
      } else {
        removeServerEntriesInstantly([sourceId]);
      }
    },
    [loadSingleServerOnly, removeServerEntriesInstantly]
  );

  const handleRemoveCustomSource = useCallback(
    (sourceId: string) => {
      const prev = sourceConfigRef.current;
      const next: SourceRegistryConfig = {
        ...prev,
        customSources: prev.customSources.filter((s) => s.id !== sourceId),
      };
      sourceConfigRef.current = next;
      setSourceConfig(next);
      removeServerEntriesInstantly([sourceId]);
      showToast('Removed custom source');
    },
    [removeServerEntriesInstantly, showToast]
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

  const openVoiceSearchResults = useCallback(
    (queryText: string, source: 'alexa' | 'voice') => {
      const cleaned = queryText.trim();
      if (!cleaned) return;
      setShowSplash(false);
      if (playerSession) setPlayerSession(null);
      setSearchQuery(cleaned);
      setLastVoiceSource(source);
      setVoiceSearchNonce((n) => n + 1);
      setPreviousRoute('search');
      setRoute('search');
      window.scrollTo({ top: 0, behavior: layout.isTvMode ? 'auto' : 'smooth' });

      const preview = runSmartCatalogSearch(liveChannels, cleaned, 'All', {
        maxMatches: 12,
        maxRecommendations: 6,
      });
      const label = source === 'alexa' ? 'Alexa Search' : 'Voice Search';
      if (preview.matches.length > 0 && preview.matchMode === 'direct') {
        showToast(
          `${label}: "${cleaned}" — ${preview.matches.length}+ matches & similar shows`
        );
      } else {
        showToast(`${label}: "${cleaned}" — closest matches & recommended alternatives`);
      }
    },
    [layout.isTvMode, liveChannels, playerSession, showToast]
  );

  const executeVoiceTranscript = useCallback(
    (transcript: string, source: 'alexa' | 'voice' = 'voice') => {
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
        setShowSplash(false);
        if (playerSession) setPlayerSession(null);
        if (intent.route === 'settings' && intent.settingsTab) {
          setSettingsTab(intent.settingsTab);
        }
        setPreviousRoute(intent.route);
        setRoute(intent.route);
        window.scrollTo({ top: 0, behavior: layout.isTvMode ? 'auto' : 'smooth' });
        showToast(`Voice: Opened ${intent.route === 'live' ? 'Live TV' : intent.route}`);
        return;
      }

      // Any content query (both play_query and search_query) always brings up ranked
      // search results / closest matches followed by recommended alternatives & similar shows.
      openVoiceSearchResults(intent.query, source);
    },
    [handleSetSleepTimer, layout.isTvMode, openVoiceSearchResults, playerSession, showToast]
  );

  // Listen for in-app voice search results delivered while Breezy TV is active in the foreground.
  // Never hijack external Fire TV Alexa searches when the user exits or backgrounds Breezy TV.
  useEffect(() => {
    const onInAppVoiceResult = (evt: Event) => {
      if (voiceModalOpen || document.visibilityState !== 'visible') return;
      const detail = (evt as CustomEvent<{ query?: string; interim?: string }>).detail;
      if (!detail?.query) return;
      executeVoiceTranscript(detail.query, 'alexa');
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopNativeFireVoiceSearch();
        setVoiceModalOpen(false);
      }
    };

    window.addEventListener('breezy-voice-result', onInAppVoiceResult);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('breezy-voice-result', onInAppVoiceResult);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [executeVoiceTranscript, voiceModalOpen]);

  // Global Fire TV Remote Mapping (D-Pad, Select, Back, Menu, Guide, Play/Pause, RW/FF, CH+/CH-, Alexa Voice)
  useEffect(() => {
    const dispatchGlobalAction = (action: FireRemoteAction, isRepeat = false) => {
      if (showSplash || voiceModalOpen) return;

      // Trap Fire TV remote navigation cleanly inside the Cellular Streaming Confirmation modal
      if (pendingCellularSession) {
        if (action === 'BACK') {
          setPendingCellularSession(null);
          return;
        }
        const modal = document.querySelector<HTMLElement>('[data-cellular-modal="true"]');
        const buttons = modal
          ? Array.from(modal.querySelectorAll<HTMLElement>('button:not([disabled])'))
          : [];
        if (action === 'UP' || action === 'DOWN' || action === 'LEFT' || action === 'RIGHT') {
          if (buttons.length > 0) {
            const active = document.activeElement as HTMLElement | null;
            const idx = active ? buttons.indexOf(active) : -1;
            const delta = action === 'UP' || action === 'LEFT' ? -1 : 1;
            const nextIdx = idx === -1 ? 0 : (idx + delta + buttons.length) % buttons.length;
            buttons[nextIdx].focus({ preventScroll: true });
          }
          return;
        }
        if (action === 'SELECT' || action === 'PLAY_PAUSE' || action === 'PLAY') {
          const active = document.activeElement as HTMLElement | null;
          if (active && modal?.contains(active) && active.tagName === 'BUTTON') {
            active.click();
          } else {
            buttons[0]?.click();
          }
        }
        return;
      }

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
        if (route === 'settings') {
          const tabOrder: SettingsTab[] = ['general', 'sources', 'updates', 'about'];
          const tabNames: Record<SettingsTab, string> = {
            general: 'General Settings',
            sources: 'Sources & EPG',
            updates: 'System & Updates',
            about: 'About Breezy TV',
          };
          const nextTab = tabOrder[(tabOrder.indexOf(settingsTab) + 1) % tabOrder.length];
          setSettingsTab(nextTab);
          showToast(tabNames[nextTab]);
          return;
        }
        setSettingsTab(route === 'live' ? 'sources' : 'general');
        setPreviousRoute('settings');
        setRoute('settings');
        window.scrollTo({ top: 0, behavior: layout.isTvMode ? 'auto' : 'smooth' });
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

      // Fast-scroll channel/catalog rows while browsing using Rewind / Fast Forward buttons
      if (action === 'REWIND' || action === 'FAST_FORWARD') {
        const dir = action === 'REWIND' ? 'ArrowUp' : 'ArrowDown';
        for (let step = 0; step < 3; step += 1) {
          moveSpatialFocus(dir);
        }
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
        if (!active || active === document.body) {
          focusMainLogicalDefault();
          return;
        }
        if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT') {
          active.focus();
          active.click();
          return;
        }
        if (
          active.tagName === 'BUTTON' ||
          active.tagName === 'A' ||
          active.getAttribute('role') === 'button' ||
          active.getAttribute('role') === 'tab' ||
          active.getAttribute('role') === 'switch' ||
          active.getAttribute('role') === 'menuitem'
        ) {
          active.click();
        }
        return;
      }

      if (action === 'BACK') {
        const active = document.activeElement as HTMLElement | null;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
          active.blur();
          focusMainLogicalDefault();
          return;
        }
        if (route === 'detail') {
          handleBackFromDetail();
          return;
        }
        const activeRailBtn =
          document.querySelector<HTMLElement>('[data-tv-zone="rail"] [aria-current="page"]') ??
          document.querySelector<HTMLElement>('[data-tv-zone="rail"] nav button');
        if (activeRailBtn && !active?.closest('[data-tv-zone="rail"]')) {
          activeRailBtn.focus({ preventScroll: layout.isTvMode });
          return;
        }
        if (route !== 'home') {
          handleNavigate('home');
          return;
        }
        // On Home navigation rail: require deliberate double-Back within 2.5s to exit APK
        const now = Date.now();
        if (now - lastBackPressRef.current < 2500) {
          lastBackPressRef.current = 0;
          window.BreezyFireRemote?.exitApp?.();
        } else {
          lastBackPressRef.current = now;
          showToast('Press Back again to exit Breezy TV');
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
      if (showSplash || voiceModalOpen) return;
      const target = event.target as HTMLElement | null;
      const isTyping = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      const action = mapKeyboardEventToFireAction(event, isTyping);
      if (!action) return;

      if (playerSession && action !== 'VOICE_SEARCH') return;

      event.preventDefault();
      dispatchGlobalAction(action, event.repeat);
    };

    const onNativeRemoteKey = (evt: Event) => {
      const detail = (evt as CustomEvent<{ action?: FireRemoteAction; repeat?: boolean }>).detail;
      if (detail?.action) {
        dispatchGlobalAction(detail.action, Boolean(detail.repeat));
      }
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
    layout.isTvMode,
    liveChannels,
    pendingCellularSession,
    playerSession,
    route,
    selectedChannelId,
    settingsTab,
    showSplash,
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
                  favoriteIds={favoriteIds}
                  sourceConfig={sourceConfig}
                  sourceStatuses={sourceStatuses}
                  initialChannelId={activeLiveChannelId}
                  isSyncingPlaylists={isSyncingPlaylists}
                  isSyncingEpg={isSyncingEpg}
                  epgMatchedCount={epgMatchedCount}
                  onToggleFavorite={handleToggleFavorite}
                  onWatchLive={handleWatchLive}
                  onLoadServerOnDemand={handleLoadServerOnDemand}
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
                  favoriteIds={favoriteIds}
                  isSyncingPlaylists={isSyncingPlaylists}
                  onToggleFavorite={handleToggleFavorite}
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
                  favoriteIds={favoriteIds}
                  query={searchQuery}
                  voiceSearchNonce={voiceSearchNonce}
                  lastVoiceSource={lastVoiceSource}
                  onToggleFavorite={handleToggleFavorite}
                  onQueryChange={handleManualSearchQueryChange}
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
            favoriteIds={favoriteIds}
            sourceConfig={sourceConfig}
            sourceStatuses={sourceStatuses}
            onToggleFavorite={handleToggleFavorite}
            onLoadServerOnDemand={handleLoadServerOnDemand}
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
