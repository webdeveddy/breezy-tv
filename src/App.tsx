import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_FAVORITE_IDS,
  DEFAULT_SETTINGS,
  MEDIA_CATALOG,
  getMediaById,
  getNextEpisode,
  type Episode,
  type LiveChannel,
  type MediaTitle,
  type NavRoute,
  type SettingsState,
} from './data/catalog';
import {
  cacheHomeFeedSnapshot,
  clearAppCaches,
  getProgressKey,
  loadWatchProgress,
  updateWatchProgress,
  type WatchProgressMap,
} from './services/playbackStore';
import {
  MobileBottomNav,
  MobileTopBar,
  NavigationRail,
} from './components/NavigationRail';
import { HomeView } from './components/HomeView';
import { ScreenSkeleton } from './components/ScreenSkeleton';
import { ErrorBoundary } from './components/ErrorBoundary';
import type { NextEpisodeTarget, PlayerSession } from './components/PlayerOverlay';

// Lazy-load secondary screens and HLS video player for fast <2s Fire TV cold start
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

const FAVORITES_KEY = 'breezy_tv_favorites_v1';
const SETTINGS_KEY = 'breezy_tv_settings_v1';
const DPAD_HOLD_THROTTLE_MS = 85;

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
    if (!raw) return DEFAULT_FAVORITE_IDS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_FAVORITE_IDS;
  } catch {
    return DEFAULT_FAVORITE_IDS;
  }
}

function loadStoredSettings(): SettingsState {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function moveSpatialFocus(direction: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight') {
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')
  ).filter((el) => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && el.offsetParent !== null;
  });

  if (candidates.length === 0) return;

  const active = document.activeElement as HTMLElement | null;
  if (!active || !candidates.includes(active)) {
    candidates[0].focus();
    return;
  }

  const from = active.getBoundingClientRect();
  const fromCx = from.left + from.width / 2;
  const fromCy = from.top + from.height / 2;

  let bestEl: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const el of candidates) {
    if (el === active) continue;
    const rect = el.getBoundingClientRect();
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
      bestEl = el;
    }
  }

  if (bestEl) {
    bestEl.focus();
    bestEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }
}

export default function App() {
  const [route, setRoute] = useState<NavRoute>('home');
  const [previousRoute, setPreviousRoute] = useState<Exclude<NavRoute, 'detail'>>('home');
  const [selectedTitleId, setSelectedTitleId] = useState<string>('solaris-drift');
  const [homeBackdrop, setHomeBackdrop] = useState<string>('/assets/stitch/img_01.jpg');
  const [activeLiveChannelId, setActiveLiveChannelId] = useState<string>('breezy-news');
  const [railPinned, setRailPinned] = useState<boolean>(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(loadStoredFavorites);
  const [settings, setSettings] = useState<SettingsState>(loadStoredSettings);
  const [watchProgress, setWatchProgress] = useState<WatchProgressMap>(loadWatchProgress);
  const [playerSession, setPlayerSession] = useState<PlayerSession | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const lastDpadMoveRef = useRef<number>(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2400);
  }, []);

  // Cache home feed snapshot locally for instant cold start
  useEffect(() => {
    cacheHomeFeedSnapshot({
      ids: MEDIA_CATALOG.map((m) => m.id),
      cachedAt: Date.now(),
    });
  }, []);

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

  const handleNavigate = useCallback((nextRoute: NavRoute) => {
    if (nextRoute !== 'detail') {
      setPreviousRoute(nextRoute);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenDetail = useCallback(
    (id: string) => {
      restoreFocusRef.current = document.activeElement as HTMLElement | null;
      if (route !== 'detail') {
        setPreviousRoute(route);
      }
      setSelectedTitleId(id);
      setRoute('detail');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [route]
  );

  const handleBackFromDetail = useCallback(() => {
    setRoute(previousRoute);
    requestAnimationFrame(() => {
      restoreFocusRef.current?.focus();
    });
  }, [previousRoute]);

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

  const buildNextEpisodeTarget = useCallback(
    (item: MediaTitle, episodeId?: string): NextEpisodeTarget | undefined => {
      const nextEp = getNextEpisode(item, episodeId);
      if (!nextEp) return undefined;
      return {
        mediaId: item.id,
        episodeId: nextEp.id,
        label: `S${nextEp.season} E${nextEp.number}`,
        title: nextEp.title,
        image: nextEp.image,
        duration: nextEp.duration,
        durationSec: nextEp.durationSec,
        sources: nextEp.streamSources,
      };
    },
    []
  );

  const handlePlayMedia = useCallback(
    (item: MediaTitle, episode?: Episode) => {
      restoreFocusRef.current = document.activeElement as HTMLElement | null;
      const resolvedEpisode =
        episode ??
        item.episodes?.find((ep) => watchProgress[getProgressKey(item.id, ep.id)]) ??
        item.episodes?.[0];

      const progressKey = getProgressKey(item.id, resolvedEpisode?.id);
      const saved = watchProgress[progressKey] ?? watchProgress[item.id];

      setPlayerSession({
        mediaId: item.id,
        episodeId: resolvedEpisode?.id,
        title: resolvedEpisode
          ? `${item.title} · S${resolvedEpisode.season} E${resolvedEpisode.number}`
          : item.title,
        subtitle: resolvedEpisode
          ? `${resolvedEpisode.title} — ${resolvedEpisode.duration}`
          : `${item.year} · ${item.subGenreLabel} · ${item.duration}`,
        image: resolvedEpisode ? resolvedEpisode.image : item.backdrop,
        quality: item.quality,
        sources: resolvedEpisode ? resolvedEpisode.streamSources : item.streamSources,
        resumeTimeSec: saved?.positionSec ?? 0,
        fallbackDurationSec: resolvedEpisode?.durationSec ?? item.durationSec,
        nextEpisode: buildNextEpisodeTarget(item, resolvedEpisode?.id),
      });
    },
    [buildNextEpisodeTarget, watchProgress]
  );

  const handlePlayNextEpisode = useCallback(
    (next: NextEpisodeTarget) => {
      const media = getMediaById(next.mediaId);
      if (!media) return;
      const ep = media.episodes?.find((e) => e.id === next.episodeId);
      if (ep) {
        handlePlayMedia(media, ep);
      }
    },
    [handlePlayMedia]
  );

  const handleWatchLive = useCallback((channel: LiveChannel) => {
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    setPlayerSession({
      mediaId: channel.id,
      title: `${channel.name} · CH ${channel.number}`,
      subtitle: `${channel.currentShow} (${channel.timeSlot})`,
      image: channel.previewImage,
      quality: channel.category === 'Nature & 4K' ? '4K HDR' : '1080p 60fps',
      sources: channel.streamSources,
      isLive: true,
    });
  }, []);

  const handleTuneChannel = useCallback((channel: LiveChannel) => {
    setActiveLiveChannelId(channel.id);
    setPreviousRoute('live');
    setRoute('live');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleClosePlayer = useCallback(() => {
    setPlayerSession(null);
    requestAnimationFrame(() => {
      restoreFocusRef.current?.focus();
    });
  }, []);

  const handleToggleSetting = useCallback((key: keyof SettingsState) => {
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleClearCache = useCallback(() => {
    clearAppCaches();
    showToast('Local media cache cleared');
  }, [showToast]);

  // Global debounced/throttled 10-foot D-pad spatial navigation & predictable Back step-up
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (playerSession) return;

      const target = event.target as HTMLElement | null;
      const isTyping = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';

      if (
        event.key === 'Escape' ||
        event.key === 'BrowserBack' ||
        (event.key === 'Backspace' && !isTyping)
      ) {
        if (route === 'detail') {
          event.preventDefault();
          handleBackFromDetail();
          return;
        }
        const railFirstBtn = document.querySelector<HTMLElement>(
          '[data-tv-zone="rail"] nav button'
        );
        if (railFirstBtn && !target?.closest('[data-tv-zone="rail"]')) {
          event.preventDefault();
          railFirstBtn.focus();
        }
        return;
      }

      if (
        !isTyping &&
        (event.key === 'ArrowUp' ||
          event.key === 'ArrowDown' ||
          event.key === 'ArrowLeft' ||
          event.key === 'ArrowRight')
      ) {
        event.preventDefault();
        const now = performance.now();
        if (event.repeat && now - lastDpadMoveRef.current < DPAD_HOLD_THROTTLE_MS) {
          return;
        }
        lastDpadMoveRef.current = now;
        moveSpatialFocus(event.key);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playerSession, route, handleBackFromDetail]);

  const activeDetailTitle = getMediaById(selectedTitleId) ?? getMediaById('solaris-drift')!;

  const backdropUrl =
    route === 'home'
      ? homeBackdrop
      : route === 'detail'
        ? activeDetailTitle.backdrop
        : null;

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-surface text-on-surface">
      {/* Full-Bleed Upper Widescreen Backdrop (Home & Title Detail) */}
      {backdropUrl && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[460px] select-none sm:h-[520px] lg:h-[600px]">
          <img
            src={backdropUrl}
            alt=""
            aria-hidden="true"
            decoding="async"
            fetchPriority="high"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-center opacity-90 transition-opacity duration-300"
          />
          <div className="hero-vignette-left absolute inset-0" />
          <div className="hero-vignette-bottom absolute inset-0" />
        </div>
      )}

      <div className="ambient-bleed pointer-events-none absolute inset-0" />

      {/* 5% Overscan Safe Margin TV Container */}
      <div
        className={`relative z-10 flex min-h-screen flex-col gap-6 px-5 py-5 pb-24 lg:flex-row lg:gap-10 ${
          settings.overscanSafe
            ? 'lg:px-16 lg:py-10 xl:px-24 xl:py-[54px]'
            : 'lg:px-8 lg:py-6'
        }`}
      >
        <MobileTopBar onNavigate={handleNavigate} />

        <NavigationRail
          activeRoute={route}
          pinned={railPinned}
          onTogglePin={() => setRailPinned((p) => !p)}
          onNavigate={handleNavigate}
        />

        <main className="flex min-w-0 flex-1 flex-col">
          <ErrorBoundary onReset={() => handleNavigate('home')}>
            <Suspense fallback={<ScreenSkeleton />}>
              {route === 'home' && (
                <HomeView
                  favoriteIds={favoriteIds}
                  watchProgress={watchProgress}
                  onToggleFavorite={handleToggleFavorite}
                  onOpenDetail={handleOpenDetail}
                  onPlayMedia={(item) => handlePlayMedia(item)}
                  onTuneChannel={handleTuneChannel}
                  onBackdropChange={setHomeBackdrop}
                />
              )}

              {route === 'detail' && (
                <TitleDetailView
                  title={activeDetailTitle}
                  backLabel={ROUTE_BACK_LABELS[previousRoute]}
                  isSaved={favoriteIds.includes(activeDetailTitle.id)}
                  watchProgress={watchProgress}
                  onBack={handleBackFromDetail}
                  onToggleFavorite={() =>
                    handleToggleFavorite(activeDetailTitle.id, activeDetailTitle.title)
                  }
                  onPlayEpisode={(ep) => handlePlayMedia(activeDetailTitle, ep)}
                />
              )}

              {route === 'live' && (
                <LiveTvView
                  initialChannelId={activeLiveChannelId}
                  onWatchLive={handleWatchLive}
                />
              )}

              {route === 'movies' && (
                <MoviesView
                  favoriteIds={favoriteIds}
                  onToggleFavorite={handleToggleFavorite}
                  onOpenDetail={handleOpenDetail}
                  onPlayMedia={(item) => handlePlayMedia(item)}
                />
              )}

              {route === 'series' && (
                <SeriesView
                  onOpenDetail={handleOpenDetail}
                  onPlayMedia={(item) => handlePlayMedia(item)}
                />
              )}

              {route === 'favorites' && (
                <FavoritesView
                  favoriteIds={favoriteIds}
                  onRemoveFavorite={handleRemoveFavorite}
                  onRestoreDefaults={() => {
                    setFavoriteIds(DEFAULT_FAVORITE_IDS);
                    showToast('Restored default favorites');
                  }}
                  onOpenDetail={handleOpenDetail}
                  onPlayMedia={(item) => handlePlayMedia(item)}
                  onTuneChannel={handleTuneChannel}
                />
              )}

              {route === 'search' && (
                <SearchView
                  onOpenDetail={handleOpenDetail}
                  onTuneChannel={handleTuneChannel}
                />
              )}

              {route === 'settings' && (
                <SettingsView
                  settings={settings}
                  onToggleSetting={handleToggleSetting}
                  onClearCache={handleClearCache}
                  onSignOut={() => {
                    handleNavigate('home');
                    showToast('Signed out of Living Room TV');
                  }}
                />
              )}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <MobileBottomNav activeRoute={route} onNavigate={handleNavigate} />

      {/* 10-Foot Low-Latency Adaptive HLS Video Player */}
      {playerSession && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black">
              <div className="h-14 w-14 animate-spin rounded-full border-4 border-surface-container-high border-t-primary" />
            </div>
          }
        >
          <PlayerOverlay
            session={playerSession}
            settings={settings}
            onSaveProgress={handleSaveProgress}
            onPlayNextEpisode={handlePlayNextEpisode}
            onClose={handleClosePlayer}
          />
        </Suspense>
      )}

      {/* Subtle Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-6 bottom-24 z-50 rounded-full border border-primary/60 bg-surface-container/95 px-6 py-3 font-label text-base font-semibold text-on-surface shadow-2xl backdrop-blur-xl lg:right-12 lg:bottom-10"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
