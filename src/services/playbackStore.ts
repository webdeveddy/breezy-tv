export interface WatchProgressEntry {
  mediaId: string;
  episodeId?: string;
  positionSec: number;
  durationSec: number;
  percent: number;
  updatedAt: number;
}

export type WatchProgressMap = Record<string, WatchProgressEntry>;

const PROGRESS_KEY = 'breezy_tv_watch_progress_v2';
const HOME_CACHE_KEY = 'breezy_tv_home_feed_cache_v1';
const CUSTOM_PLAYLIST_KEY = 'breezy_tv_custom_channels_v1';

export const COMPLETION_THRESHOLD_PERCENT = 92;

export function getProgressKey(mediaId: string, episodeId?: string): string {
  return episodeId ? `${mediaId}::${episodeId}` : mediaId;
}

const SEED_PROGRESS: WatchProgressMap = {
  'neon-harbor': {
    mediaId: 'neon-harbor',
    positionSec: 2120,
    durationSec: 3120,
    percent: 68,
    updatedAt: Date.now() - 1000 * 60 * 15,
  },
  'alpine-echo': {
    mediaId: 'alpine-echo',
    positionSec: 3376,
    durationSec: 8040,
    percent: 42,
    updatedAt: Date.now() - 1000 * 60 * 45,
  },
  'velvet-circuit': {
    mediaId: 'velvet-circuit',
    positionSec: 5508,
    durationSec: 6480,
    percent: 85,
    updatedAt: Date.now() - 1000 * 60 * 90,
  },
  'deep-trench': {
    mediaId: 'deep-trench',
    positionSec: 1656,
    durationSec: 5520,
    percent: 30,
    updatedAt: Date.now() - 1000 * 60 * 120,
  },
  'solaris-drift::sd-s1e3': {
    mediaId: 'solaris-drift',
    episodeId: 'sd-s1e3',
    positionSec: 1814,
    durationSec: 3240,
    percent: 56,
    updatedAt: Date.now() - 1000 * 60 * 5,
  },
};

export function loadWatchProgress(): WatchProgressMap {
  try {
    const raw = window.localStorage.getItem(PROGRESS_KEY);
    if (!raw) return SEED_PROGRESS;
    const parsed = JSON.parse(raw) as WatchProgressMap;
    return parsed && typeof parsed === 'object' ? parsed : SEED_PROGRESS;
  } catch {
    return SEED_PROGRESS;
  }
}

export function saveWatchProgressMap(map: WatchProgressMap): void {
  try {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues on constrained WebViews
  }
}

export function updateWatchProgress(
  current: WatchProgressMap,
  mediaId: string,
  positionSec: number,
  durationSec: number,
  episodeId?: string
): { next: WatchProgressMap; completed: boolean } {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return { next: current, completed: false };
  }

  const clampedPos = Math.max(0, Math.min(positionSec, durationSec));
  const percent = Math.round((clampedPos / durationSec) * 100);
  const key = getProgressKey(mediaId, episodeId);

  if (percent >= COMPLETION_THRESHOLD_PERCENT) {
    const next = { ...current };
    delete next[key];
    if (episodeId) {
      delete next[mediaId];
    }
    saveWatchProgressMap(next);
    return { next, completed: true };
  }

  const entry: WatchProgressEntry = {
    mediaId,
    episodeId,
    positionSec: Math.floor(clampedPos),
    durationSec: Math.floor(durationSec),
    percent,
    updatedAt: Date.now(),
  };

  const next: WatchProgressMap = {
    ...current,
    [key]: entry,
  };
  if (episodeId) {
    next[mediaId] = entry;
  }
  saveWatchProgressMap(next);
  return { next, completed: false };
}

export function formatRemainingTime(positionSec: number, durationSec: number): string {
  const remainingSec = Math.max(0, durationSec - positionSec);
  const mins = Math.max(1, Math.ceil(remainingSec / 60));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m left` : `${h}h left`;
  }
  return `${mins}m left`;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function cacheHomeFeedSnapshot(snapshot: { ids: string[]; cachedAt: number }): void {
  try {
    window.localStorage.setItem(HOME_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore cache errors
  }
}

export function clearAppCaches(): void {
  try {
    window.localStorage.removeItem(HOME_CACHE_KEY);
    window.localStorage.removeItem(CUSTOM_PLAYLIST_KEY);
  } catch {
    // Ignore storage errors
  }
}
