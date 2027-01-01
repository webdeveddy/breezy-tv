import { formatByteSize } from './githubUpdaterClient';

export const MAX_LOGO_CACHE_BYTES = 25 * 1024 * 1024; // 25 MB hard LRU cap for channel logos
export const EPG_EXPIRY_GRACE_MS = 2 * 60 * 60 * 1000; // Auto-purge EPG entries older than 2 hours

const LOGO_CACHE_NAME = 'breezy-channel-logos-v1';
const LOGO_LRU_INDEX_KEY = 'breezy_tv_logo_lru_v1';
const CACHE_DB_NAME = 'breezy_tv_cache_v1';
const CACHE_STORE_NAME = 'kv';

interface LogoLruEntry {
  url: string;
  bytes: number;
  lastUsedAt: number;
}

export interface AppCacheFootprint {
  totalBytes: number;
  imageCacheBytes: number;
  epgAndPlaylistBytes: number;
  logoCapBytes: number;
  formattedTotal: string;
  formattedImageCache: string;
  formattedEpgCache: string;
  measuredAt: number;
}

/**
 * Strips any EPG programme whose stop time is older than 2 hours so Firestick
 * internal storage never accumulates stale schedule history over time.
 */
export function pruneExpiredEpgPrograms<T extends { stopMs: number }>(
  map: Record<string, T[]>,
  nowMs: number = Date.now()
): { prunedMap: Record<string, T[]>; removedPrograms: number } {
  const cutoffMs = nowMs - EPG_EXPIRY_GRACE_MS;
  const prunedMap: Record<string, T[]> = {};
  let removedPrograms = 0;

  for (const [channelId, programmes] of Object.entries(map)) {
    if (!Array.isArray(programmes) || programmes.length === 0) continue;
    const fresh = programmes.filter((p) => typeof p?.stopMs === 'number' && p.stopMs >= cutoffMs);
    removedPrograms += programmes.length - fresh.length;
    if (fresh.length > 0) {
      prunedMap[channelId] = fresh;
    }
  }

  return { prunedMap, removedPrograms };
}

function readLogoLruIndex(): LogoLruEntry[] {
  try {
    const raw = window.localStorage.getItem(LOGO_LRU_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LogoLruEntry[]) : [];
  } catch {
    return [];
  }
}

function writeLogoLruIndex(entries: LogoLruEntry[]): void {
  try {
    window.localStorage.setItem(LOGO_LRU_INDEX_KEY, JSON.stringify(entries.slice(0, 1200)));
  } catch {
    // Ignore storage quota limitations on constrained Firesticks
  }
}

/**
 * Enforces the strict 25 MB LRU cap on cached channel logos (Cache API + native Android WebView cache).
 */
export async function enforceLogoCacheCap(): Promise<void> {
  // Trigger native Android 25 MB cacheDir LRU sweep when running on Firestick APK
  try {
    window.BreezyFireRemote?.enforceNativeCacheCap?.();
  } catch {
    // Non-fatal outside APK
  }

  if (typeof window === 'undefined') return;
  const entries = readLogoLruIndex();
  let totalBytes = entries.reduce((sum, e) => sum + (e.bytes || 0), 0);
  if (totalBytes <= MAX_LOGO_CACHE_BYTES) return;

  // Sort oldest-accessed first and evict until comfortably under 85% of the 25 MB cap
  const targetBytes = Math.floor(MAX_LOGO_CACHE_BYTES * 0.85);
  entries.sort((a, b) => a.lastUsedAt - b.lastUsedAt);
  const evictedUrls: string[] = [];
  const kept: LogoLruEntry[] = [];

  for (const item of entries) {
    if (totalBytes > targetBytes) {
      totalBytes -= item.bytes || 0;
      evictedUrls.push(item.url);
    } else {
      kept.push(item);
    }
  }

  writeLogoLruIndex(kept);

  if (evictedUrls.length > 0 && 'caches' in window) {
    try {
      const cache = await caches.open(LOGO_CACHE_NAME);
      await Promise.allSettled(evictedUrls.map((url) => cache.delete(url)));
    } catch {
      // Ignore Cache API errors on private/sandboxed origins
    }
  }
}

async function estimateIndexedDbCacheBytes(): Promise<number> {
  if (typeof indexedDB === 'undefined') return 0;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CACHE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(CACHE_STORE_NAME)) {
          req.result.createObjectStore(CACHE_STORE_NAME);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CACHE_STORE_NAME)) {
          db.close();
          resolve(0);
          return;
        }
        try {
          const tx = db.transaction(CACHE_STORE_NAME, 'readonly');
          const getAllReq = tx.objectStore(CACHE_STORE_NAME).getAll();
          getAllReq.onsuccess = () => {
            let bytes = 0;
            const values = Array.isArray(getAllReq.result) ? getAllReq.result : [];
            for (const val of values) {
              try {
                bytes += JSON.stringify(val).length * 2;
              } catch {
                // Skip unserializable records
              }
            }
            db.close();
            resolve(bytes);
          };
          getAllReq.onerror = () => {
            db.close();
            resolve(0);
          };
        } catch {
          db.close();
          resolve(0);
        }
      };
      req.onerror = () => resolve(0);
    } catch {
      resolve(0);
    }
  });
}

async function estimateLogoCacheApiBytes(): Promise<number> {
  const lruBytes = readLogoLruIndex().reduce((sum, e) => sum + (e.bytes || 0), 0);
  if (typeof window === 'undefined' || !('caches' in window)) return lruBytes;
  try {
    const cache = await caches.open(LOGO_CACHE_NAME);
    const keys = await cache.keys();
    if (keys.length === 0) return lruBytes;
    // Sample up to 40 cached responses to estimate average logo weight quickly
    const sample = keys.slice(0, 40);
    let sampledBytes = 0;
    for (const req of sample) {
      const res = await cache.match(req);
      const len = Number(res?.headers.get('content-length') || '0');
      sampledBytes += len > 0 ? len : 8192;
    }
    const avg = sampledBytes / sample.length;
    return Math.max(lruBytes, Math.round(avg * keys.length));
  } catch {
    return lruBytes;
  }
}

export function formatStorageMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
  if (bytes < 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return formatByteSize(bytes);
}

/**
 * Measures exact current storage footprint across Android native cacheDir,
 * Cache API logo store, and IndexedDB EPG/playlist caches.
 */
export async function measureAppCacheUsage(): Promise<AppCacheFootprint> {
  let nativeImageCacheBytes = 0;
  try {
    const nativeBytes = window.BreezyFireRemote?.getNativeCacheBytes?.();
    if (typeof nativeBytes === 'number' && Number.isFinite(nativeBytes) && nativeBytes > 0) {
      nativeImageCacheBytes = nativeBytes;
    }
  } catch {
    // Non-fatal outside Firestick APK
  }

  const [idbBytes, webLogoBytes] = await Promise.all([
    estimateIndexedDbCacheBytes(),
    estimateLogoCacheApiBytes(),
  ]);

  let storageEstimateBytes = 0;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number' && est.usage > 0) {
        storageEstimateBytes = est.usage;
      }
    } catch {
      // Ignore on browsers without StorageManager
    }
  }

  const imageCacheBytes = Math.max(nativeImageCacheBytes, webLogoBytes);
  const epgAndPlaylistBytes = idbBytes;
  const totalBytes = Math.max(imageCacheBytes + epgAndPlaylistBytes, storageEstimateBytes);

  return {
    totalBytes,
    imageCacheBytes,
    epgAndPlaylistBytes,
    logoCapBytes: MAX_LOGO_CACHE_BYTES,
    formattedTotal: formatStorageMb(totalBytes),
    formattedImageCache: formatStorageMb(imageCacheBytes),
    formattedEpgCache: formatStorageMb(epgAndPlaylistBytes),
    measuredAt: Date.now(),
  };
}

/**
 * One-click cleaner for channel logo image caches + EPG/playlist IndexedDB caches.
 * Preserves user settings, favorites, and custom M3U/Xtream/Stalker servers.
 */
export async function clearImageAndEpgCaches(): Promise<AppCacheFootprint> {
  try {
    window.localStorage.removeItem(LOGO_LRU_INDEX_KEY);
  } catch {
    // Ignore storage errors
  }

  // Clear Cache API logo & media caches
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const names = await caches.keys();
      await Promise.allSettled(names.map((name) => caches.delete(name)));
    } catch {
      // Ignore Cache API errors
    }
  }

  // Clear IndexedDB playlist & EPG cache store
  if (typeof indexedDB !== 'undefined') {
    await new Promise<void>((resolve) => {
      try {
        const req = indexedDB.deleteDatabase(CACHE_DB_NAME);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  // Clear native Android WebView & disk image cache inside Firestick APK
  try {
    window.BreezyFireRemote?.clearNativeCache?.();
  } catch {
    // Non-fatal outside APK
  }

  return measureAppCacheUsage();
}
