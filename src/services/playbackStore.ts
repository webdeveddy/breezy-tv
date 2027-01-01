export interface WatchProgressEntry {
  mediaId: string;
  episodeId?: string;
  positionSec: number;
  durationSec: number;
  percent: number;
  updatedAt: number;
}

export interface RecentChannelEntry {
  channelId: string;
  watchedAt: number;
}

export type WatchProgressMap = Record<string, WatchProgressEntry>;

const PROGRESS_KEY = 'breezy_tv_watch_progress_v3';
const RECENT_CHANNELS_KEY = 'breezy_tv_recent_channels_v1';
const CACHE_DB_NAME = 'breezy_tv_cache_v1';

export const COMPLETION_THRESHOLD_PERCENT = 92;

export function getProgressKey(mediaId: string, episodeId?: string): string {
  return episodeId ? `${mediaId}::${episodeId}` : mediaId;
}

export function loadWatchProgress(): WatchProgressMap {
  try {
    const raw = window.localStorage.getItem(PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as WatchProgressMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveWatchProgressMap(map: WatchProgressMap): void {
  try {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues on constrained WebViews
  }
}

export function loadRecentChannels(): RecentChannelEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_CHANNELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentChannelEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordRecentChannel(
  current: RecentChannelEntry[],
  channelId: string
): RecentChannelEntry[] {
  const next: RecentChannelEntry[] = [
    { channelId, watchedAt: Date.now() },
    ...current.filter((item) => item.channelId !== channelId),
  ].slice(0, 12);
  try {
    window.localStorage.setItem(RECENT_CHANNELS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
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

export function clearAppCaches(): void {
  try {
    window.localStorage.removeItem(PROGRESS_KEY);
    window.localStorage.removeItem(RECENT_CHANNELS_KEY);
    if (typeof indexedDB !== 'undefined') {
      indexedDB.deleteDatabase(CACHE_DB_NAME);
    }
    if (typeof window !== 'undefined' && 'caches' in window) {
      caches.keys().then((names) => {
        names.forEach((n) => void caches.delete(n));
      }).catch(() => {});
    }
    window.BreezyFireRemote?.clearNativeCache?.();
  } catch {
    // Ignore storage errors
  }
}
