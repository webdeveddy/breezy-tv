import {
  DEFAULT_EPG_FEEDS,
  DEFAULT_SOURCES_REGISTRY,
  type CustomPlaylistSource,
  type PlaylistSourceKind,
} from '../data/defaultSources';
import { LIVE_CHANNELS, type EpgProgram, type LiveChannel } from '../data/catalog';
import {
  buildDeduplicatedChannels,
  isSafeHttpUrl,
  parseM3uAsync,
  type ParsedM3uEntry,
} from './m3uParser';

export interface SourceLoadStatus {
  sourceId: string;
  state: 'idle' | 'loading' | 'ready' | 'error';
  channelCount: number;
  error?: string;
  updatedAt?: number;
}

export interface EpgProgrammeItem {
  channelId: string;
  startMs: number;
  stopMs: number;
  title: string;
  description: string;
  category?: string;
}

export interface EpgFeedStatus {
  feedId: string;
  sourceUrl: string;
  usedBackup: boolean;
  programCount: number;
  error?: string;
}

export interface SourceRegistryConfig {
  enabledDefaultSourceIds: string[];
  enabledEpgFeedIds: string[];
  customSources: CustomPlaylistSource[];
  deadStreamUrls: Record<string, number>;
  showFlaggedDead: boolean;
}

const REGISTRY_CONFIG_KEY = 'breezy_tv_source_registry_v1';
const CACHE_DB_NAME = 'breezy_tv_cache_v1';
const CACHE_STORE_NAME = 'kv';
const ENTRIES_CACHE_KEY = 'parsed_entries_v1';
const EPG_CACHE_KEY = 'epg_programmes_v1';

export function getDefaultRegistryConfig(): SourceRegistryConfig {
  return {
    enabledDefaultSourceIds: DEFAULT_SOURCES_REGISTRY.filter((s) => s.enabledByDefault).map(
      (s) => s.id
    ),
    enabledEpgFeedIds: DEFAULT_EPG_FEEDS.filter((f) => f.enabledByDefault).map((f) => f.id),
    customSources: [],
    deadStreamUrls: {},
    showFlaggedDead: false,
  };
}

export function loadRegistryConfig(): SourceRegistryConfig {
  try {
    const raw = window.localStorage.getItem(REGISTRY_CONFIG_KEY);
    if (!raw) return getDefaultRegistryConfig();
    const parsed = JSON.parse(raw) as Partial<SourceRegistryConfig>;
    const defaults = getDefaultRegistryConfig();
    return {
      enabledDefaultSourceIds: Array.isArray(parsed.enabledDefaultSourceIds)
        ? parsed.enabledDefaultSourceIds
        : defaults.enabledDefaultSourceIds,
      enabledEpgFeedIds: Array.isArray(parsed.enabledEpgFeedIds)
        ? parsed.enabledEpgFeedIds
        : defaults.enabledEpgFeedIds,
      customSources: Array.isArray(parsed.customSources) ? parsed.customSources : [],
      deadStreamUrls:
        parsed.deadStreamUrls && typeof parsed.deadStreamUrls === 'object'
          ? parsed.deadStreamUrls
          : {},
      showFlaggedDead: Boolean(parsed.showFlaggedDead),
    };
  } catch {
    return getDefaultRegistryConfig();
  }
}

export function saveRegistryConfig(config: SourceRegistryConfig): void {
  try {
    window.localStorage.setItem(REGISTRY_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota limitations
  }
}

/**
 * Builds an Xtream Codes M3U+ HLS URL from server, username, and password.
 */
export function buildXtreamPlaylistUrl(
  server: string,
  username: string,
  password: string
): string {
  const cleanServer = server.trim().replace(/\/+$/, '');
  const u = new URL(`${cleanServer}/get.php`);
  u.searchParams.set('username', username.trim());
  u.searchParams.set('password', password.trim());
  u.searchParams.set('type', 'm3u_plus');
  u.searchParams.set('output', 'hls');
  return u.toString();
}

export function createCustomSource(input: {
  name: string;
  kind: PlaylistSourceKind;
  url?: string;
  xtreamServer?: string;
  xtreamUsername?: string;
  xtreamPassword?: string;
}): CustomPlaylistSource {
  let finalUrl = (input.url ?? '').trim();

  if (input.kind === 'hdhomerun' && !finalUrl) {
    finalUrl = 'http://hdhomerun.local/lineup.m3u';
  } else if (input.kind === 'xtream') {
    if (!input.xtreamServer || !input.xtreamUsername || !input.xtreamPassword) {
      throw new Error('Xtream Codes requires Server URL, Username, and Password.');
    }
    finalUrl = buildXtreamPlaylistUrl(
      input.xtreamServer,
      input.xtreamUsername,
      input.xtreamPassword
    );
  }

  if (!isSafeHttpUrl(finalUrl)) {
    throw new Error('Please enter a valid http:// or https:// playlist URL.');
  }

  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: input.name.trim() || (input.kind === 'hdhomerun' ? 'Local HDHomeRun' : 'Custom Playlist'),
    kind: input.kind,
    url: finalUrl,
    enabled: true,
    xtreamServer: input.xtreamServer?.trim(),
    xtreamUsername: input.xtreamUsername?.trim(),
    xtreamPassword: input.xtreamPassword?.trim(),
    addedAt: Date.now(),
  };
}

export function updateCustomSource(
  existing: CustomPlaylistSource,
  input: {
    name: string;
    kind: PlaylistSourceKind;
    url?: string;
    xtreamServer?: string;
    xtreamUsername?: string;
    xtreamPassword?: string;
  }
): CustomPlaylistSource {
  const rebuilt = createCustomSource(input);
  return {
    ...rebuilt,
    id: existing.id,
    enabled: existing.enabled,
    addedAt: existing.addedAt,
  };
}

// Lightweight IndexedDB helper for Firestick local-first offline cache
function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CACHE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(CACHE_STORE_NAME)) {
          req.result.createObjectStore(CACHE_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CACHE_STORE_NAME, 'readonly');
      const req = tx.objectStore(CACHE_STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      tx.objectStore(CACHE_STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadCachedPlaylistEntries(): Promise<ParsedM3uEntry[]> {
  const cached = await idbGet<{ entries: ParsedM3uEntry[]; savedAt: number }>(ENTRIES_CACHE_KEY);
  return cached?.entries ?? [];
}

export async function saveCachedPlaylistEntries(entries: ParsedM3uEntry[]): Promise<void> {
  await idbSet(ENTRIES_CACHE_KEY, { entries, savedAt: Date.now() });
}

export async function loadCachedEpgMap(): Promise<Record<string, EpgProgrammeItem[]>> {
  const cached = await idbGet<{ map: Record<string, EpgProgrammeItem[]>; savedAt: number }>(
    EPG_CACHE_KEY
  );
  return cached?.map ?? {};
}

export async function saveCachedEpgMap(map: Record<string, EpgProgrammeItem[]>): Promise<void> {
  await idbSet(EPG_CACHE_KEY, { map, savedAt: Date.now() });
}

function isLocalLanUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host.endsWith('.local') ||
      /^192\.168\./.test(host) ||
      /^10\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    );
  } catch {
    return false;
  }
}

async function fetchPlaylistText(
  params: { sourceId?: string; url?: string; bypassCache?: boolean }
): Promise<string> {
  // Local LAN sources (e.g. http://hdhomerun.local/lineup.m3u) are fetched directly from the user's device
  if (params.url && isLocalLanUrl(params.url)) {
    const directRes = await fetch(params.url, { mode: 'cors' });
    if (!directRes.ok) {
      throw new Error(`HDHomeRun / local device returned HTTP ${directRes.status}.`);
    }
    return directRes.text();
  }

  // Try Express server proxy first (web / dev server)
  try {
    const res = await fetch('/api/sources/fetch-m3u', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const ct = res.headers.get('content-type') ?? '';
    if (res.ok && ct.includes('application/json')) {
      const data = (await res.json()) as { content?: string; error?: string };
      if (data.content) return data.content;
    }
  } catch {
    // Fall through to direct fetch on standalone Firestick Capacitor APK
  }

  // Direct CORS fallback for standalone Fire TV Stick APK (GitHub raw, iptv-org, m3u.codes)
  const fallbackUrl =
    params.url ||
    DEFAULT_SOURCES_REGISTRY.find((s) => s.id === params.sourceId)?.url;

  if (!fallbackUrl || !isSafeHttpUrl(fallbackUrl)) {
    throw new Error('Unable to resolve verified playlist URL.');
  }

  const direct = await fetch(fallbackUrl, { cache: params.bypassCache ? 'no-store' : 'default' });
  if (!direct.ok) {
    throw new Error(`Playlist host returned HTTP ${direct.status}.`);
  }
  return direct.text();
}

/**
 * Fetches and parses all active default + custom playlists asynchronously in parallel.
 */
export async function syncAllActivePlaylists(
  config: SourceRegistryConfig,
  options: {
    bypassCache?: boolean;
    onSourceStatus?: (status: SourceLoadStatus) => void;
  } = {}
): Promise<{ entries: ParsedM3uEntry[]; statuses: Record<string, SourceLoadStatus> }> {
  const activeDefaults = DEFAULT_SOURCES_REGISTRY.filter((s) =>
    config.enabledDefaultSourceIds.includes(s.id)
  );
  const activeCustoms = config.customSources.filter((s) => s.enabled);

  const statuses: Record<string, SourceLoadStatus> = {};
  const allEntries: ParsedM3uEntry[] = [];

  const tasks = [
    ...activeDefaults.map(async (src) => {
      const loading: SourceLoadStatus = { sourceId: src.id, state: 'loading', channelCount: 0 };
      statuses[src.id] = loading;
      options.onSourceStatus?.(loading);

      try {
        const text = await fetchPlaylistText({
          sourceId: src.id,
          bypassCache: options.bypassCache,
        });
        const parsed = await parseM3uAsync(text, {
          sourceId: src.id,
          sourceName: src.name,
          defaultCategory: src.defaultCategory,
          maxEntries: 350,
        });
        allEntries.push(...parsed);
        const ready: SourceLoadStatus = {
          sourceId: src.id,
          state: 'ready',
          channelCount: parsed.length,
          updatedAt: Date.now(),
        };
        statuses[src.id] = ready;
        options.onSourceStatus?.(ready);
      } catch (err) {
        const failed: SourceLoadStatus = {
          sourceId: src.id,
          state: 'error',
          channelCount: 0,
          error: err instanceof Error ? err.message : 'Unable to reach source',
          updatedAt: Date.now(),
        };
        statuses[src.id] = failed;
        options.onSourceStatus?.(failed);
      }
    }),
    ...activeCustoms.map(async (src) => {
      const loading: SourceLoadStatus = { sourceId: src.id, state: 'loading', channelCount: 0 };
      statuses[src.id] = loading;
      options.onSourceStatus?.(loading);

      try {
        const text = await fetchPlaylistText({
          url: src.url,
          bypassCache: options.bypassCache,
        });
        const parsed = await parseM3uAsync(text, {
          sourceId: src.id,
          sourceName: src.name,
          maxEntries: 600,
        });
        allEntries.push(...parsed);
        const ready: SourceLoadStatus = {
          sourceId: src.id,
          state: 'ready',
          channelCount: parsed.length,
          updatedAt: Date.now(),
        };
        statuses[src.id] = ready;
        options.onSourceStatus?.(ready);
      } catch (err) {
        const failed: SourceLoadStatus = {
          sourceId: src.id,
          state: 'error',
          channelCount: 0,
          error: err instanceof Error ? err.message : 'Unable to load custom source',
          updatedAt: Date.now(),
        };
        statuses[src.id] = failed;
        options.onSourceStatus?.(failed);
      }
    }),
  ];

  await Promise.allSettled(tasks);
  await saveCachedPlaylistEntries(allEntries);
  return { entries: allEntries, statuses };
}

async function syncXmltvEpgInWorker(
  channelIds: string[],
  enabledFeedIds: string[]
): Promise<{ map: Record<string, EpgProgrammeItem[]>; feedResults: EpgFeedStatus[] }> {
  const feeds = DEFAULT_EPG_FEEDS.filter((f) => enabledFeedIds.includes(f.id)).map((f) => ({
    id: f.id,
    url: f.url,
    backupUrl: f.backupUrl,
  }));
  if (feeds.length === 0 || typeof Worker === 'undefined') {
    return { map: {}, feedResults: [] };
  }

  return new Promise((resolve) => {
    try {
      const worker = new Worker(
        new URL('../workers/epgDecompressWorker.ts', import.meta.url),
        { type: 'module' }
      );
      const timer = window.setTimeout(() => {
        worker.terminate();
        resolve({ map: {}, feedResults: [] });
      }, 25_000);

      worker.onmessage = (e: MessageEvent<{ programmes?: Record<string, EpgProgrammeItem[]>; feedResults?: EpgFeedStatus[] }>) => {
        window.clearTimeout(timer);
        worker.terminate();
        resolve({
          map: e.data?.programmes ?? {},
          feedResults: e.data?.feedResults ?? [],
        });
      };
      worker.onerror = () => {
        window.clearTimeout(timer);
        worker.terminate();
        resolve({ map: {}, feedResults: [] });
      };
      worker.postMessage({ feeds, channelIds, nowMs: Date.now() });
    } catch {
      resolve({ map: {}, feedResults: [] });
    }
  });
}

/**
 * Fetches compressed XMLTV EPG programmes off the main thread strictly for active playlist tvg-ids.
 */
export async function syncXmltvEpgForChannels(
  channels: LiveChannel[],
  enabledFeedIds: string[]
): Promise<{ map: Record<string, EpgProgrammeItem[]>; feedResults: EpgFeedStatus[] }> {
  const channelIds = Array.from(
    new Set(
      channels
        .map((c) => c.tvgId?.trim())
        .filter((id): id is string => Boolean(id && id.length > 0))
    )
  ).slice(0, 1500);

  if (channelIds.length === 0 || enabledFeedIds.length === 0) {
    return { map: {}, feedResults: [] };
  }

  try {
    const res = await fetch('/api/epg/fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ feedIds: enabledFeedIds, channelIds }),
    });
    const ct = res.headers.get('content-type') ?? '';
    if (res.ok && ct.includes('application/json')) {
      const data = (await res.json()) as {
        programmes?: Record<string, EpgProgrammeItem[]>;
        feedResults?: EpgFeedStatus[];
      };
      const map = data.programmes ?? {};
      await saveCachedEpgMap(map);
      return { map, feedResults: data.feedResults ?? [] };
    }
  } catch {
    // Standalone Firestick APK has no Express backend — run off-thread Web Worker gzip stream
  }

  const workerResult = await syncXmltvEpgInWorker(channelIds, enabledFeedIds);
  if (Object.keys(workerResult.map).length > 0) {
    await saveCachedEpgMap(workerResult.map);
  }
  return workerResult;
}

function formatClock(ms: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

function formatRemainingMins(msLeft: number): string {
  const mins = Math.max(1, Math.round(msLeft / 60000));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m left` : `${h}h left`;
  }
  return `${mins}m left`;
}

/**
 * Merges verified built-in starter channels + live parsed M3U channels + timezone-aware XMLTV EPG.
 */
export function mergeChannelsWithEpg(
  entries: ParsedM3uEntry[],
  epgMap: Record<string, EpgProgrammeItem[]>,
  config: SourceRegistryConfig,
  nowMs: number = Date.now()
): {
  channels: LiveChannel[];
  hiddenDeadCount: number;
  duplicateMergedCount: number;
  epgMatchedCount: number;
} {
  const deadSet = new Set(Object.keys(config.deadStreamUrls));
  const { channels: parsedChannels, hiddenDeadCount, duplicateMergedCount } =
    buildDeduplicatedChannels(entries, deadSet, {
      includeDead: config.showFlaggedDead,
      startingNumber: 201,
    });

  // Always keep the 4 verified instant-watch starter channels at the top so first launch plays immediately
  const combined = [...LIVE_CHANNELS, ...parsedChannels];

  // Build lowercase EPG lookup
  const epgLookup = new Map<string, EpgProgrammeItem[]>();
  for (const [k, progs] of Object.entries(epgMap)) {
    epgLookup.set(k.toLowerCase(), progs);
  }

  let epgMatchedCount = 0;

  const hydrated = combined.map((ch) => {
    const lookupKey = ch.tvgId?.toLowerCase();
    const rawProgs = lookupKey ? epgLookup.get(lookupKey) : undefined;
    if (!rawProgs || rawProgs.length === 0) return ch;

    const upcoming = rawProgs.filter((p) => p.stopMs > nowMs).slice(0, 3);
    if (upcoming.length === 0) return ch;

    epgMatchedCount += 1;
    const current = upcoming[0];
    const isNowPlaying = current.startMs <= nowMs && current.stopMs > nowMs;
    const totalDur = Math.max(1, current.stopMs - current.startMs);
    const pct = isNowPlaying
      ? Math.min(99, Math.max(2, Math.round(((nowMs - current.startMs) / totalDur) * 100)))
      : 0;

    const slots: EpgProgram[] = upcoming.map((p, idx) => {
      const live = p.startMs <= nowMs && p.stopMs > nowMs;
      const pDur = Math.max(1, p.stopMs - p.startMs);
      const pPct = live
        ? Math.min(99, Math.max(2, Math.round(((nowMs - p.startMs) / pDur) * 100)))
        : undefined;
      return {
        time: `${formatClock(p.startMs)} – ${formatClock(p.stopMs)}`,
        title: p.title,
        description: p.description,
        isLive: live || idx === 0,
        timeLeft: live ? formatRemainingMins(p.stopMs - nowMs) : undefined,
        progress: pPct,
        colSpan: upcoming.length === 2 && idx === 0 ? 2 : 1,
      };
    });

    return {
      ...ch,
      currentShow: current.title,
      timeSlot: `${formatClock(current.startMs)} – ${formatClock(current.stopMs)}`,
      description: current.description || ch.description,
      timeLeft: isNowPlaying ? formatRemainingMins(current.stopMs - nowMs) : 'Up Next',
      progress: pct,
      programs: slots,
    };
  });

  return {
    channels: hydrated,
    hiddenDeadCount,
    duplicateMergedCount,
    epgMatchedCount,
  };
}
