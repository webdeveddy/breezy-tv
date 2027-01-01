import {
  DEFAULT_EPG_FEEDS,
  DEFAULT_SOURCES_REGISTRY,
  type CustomPlaylistSource,
  type PlaylistSourceKind,
} from '../data/defaultSources';
import type { EpgProgram, LiveChannel } from '../data/catalog';
import {
  buildDeduplicatedChannels,
  isSafeHttpUrl,
  parseM3uAsync,
  type ParsedM3uEntry,
} from './m3uParser';
import { enforceLogoCacheCap, pruneExpiredEpgPrograms } from './storageCacheManager';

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
  nativeProxyMigrated?: boolean;
}

const REGISTRY_CONFIG_KEY = 'breezy_tv_source_registry_v1';
const CACHE_DB_NAME = 'breezy_tv_cache_v1';
const CACHE_STORE_NAME = 'kv';
const ENTRIES_CACHE_KEY = 'parsed_entries_v2';
const EPG_CACHE_KEY = 'epg_programmes_v2';

export const PLAYLIST_CACHE_FRESH_MS = 15 * 60 * 1000; // 15 minutes
export const EPG_CACHE_FRESH_MS = 25 * 60 * 1000; // 25 minutes

const PRIORITY_SOURCE_ORDER = new Map<string, number>([
  ['plutotv-ca', 0],
  ['plutotv-us', 1],
  ['plex-ca', 2],
  ['plex-us', 3],
  ['samsung-tv-plus', 4],
  ['samsung-tv-plus-ca', 5],
  ['roku-all', 6],
  ['m3u-codes-world', 7],
  ['m3u-codes-football', 8],
  ['free-tv-iptv', 9],
  ['iptv-org-movies', 10],
  ['iptv-org-news', 11],
  ['iptv-org-sports', 12],
  ['iptv-org-kids', 13],
  ['iptv-org-documentary', 14],
]);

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
    const validSourceIds = new Set(DEFAULT_SOURCES_REGISTRY.map((s) => s.id));
    const validFeedIds = new Set(DEFAULT_EPG_FEEDS.map((f) => f.id));

    const migratedEpgIds = Array.isArray(parsed.enabledEpgFeedIds)
      ? Array.from(
          new Set(
            parsed.enabledEpgFeedIds
              .map((id) => (id === 'epg-plex-us' ? 'epg-plex-ca' : id))
              .filter((id) => validFeedIds.has(id))
          )
        )
      : defaults.enabledEpgFeedIds;

    const migratedSourceIds = Array.isArray(parsed.enabledDefaultSourceIds)
      ? Array.from(new Set(parsed.enabledDefaultSourceIds.filter((id) => validSourceIds.has(id))))
      : defaults.enabledDefaultSourceIds;

    const isNativeProxyNow = hasNativeProxyBridge();
    const shouldClearStaleDead = isNativeProxyNow && !parsed.nativeProxyMigrated;

    return {
      enabledDefaultSourceIds:
        migratedSourceIds.length > 0 || (Array.isArray(parsed.customSources) && parsed.customSources.length > 0)
          ? migratedSourceIds
          : defaults.enabledDefaultSourceIds,
      enabledEpgFeedIds: migratedEpgIds.length > 0 ? migratedEpgIds : defaults.enabledEpgFeedIds,
      customSources: Array.isArray(parsed.customSources) ? parsed.customSources : [],
      deadStreamUrls:
        !shouldClearStaleDead && parsed.deadStreamUrls && typeof parsed.deadStreamUrls === 'object'
          ? parsed.deadStreamUrls
          : {},
      showFlaggedDead: Boolean(parsed.showFlaggedDead),
      nativeProxyMigrated: Boolean(parsed.nativeProxyMigrated) || isNativeProxyNow,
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

const MAC_RE = /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/;

function formatMac(raw?: string): string {
  const cleaned = (raw ?? '').trim().toUpperCase().replace(/-/g, ':');
  if (MAC_RE.test(cleaned)) return cleaned;
  const hex = cleaned.replace(/[^0-9A-F]/g, '');
  return hex.length === 12 ? hex.match(/.{2}/g)!.join(':') : cleaned;
}

export function createCustomSource(input: {
  name: string;
  kind: PlaylistSourceKind;
  url?: string;
  xtreamServer?: string;
  xtreamUsername?: string;
  xtreamPassword?: string;
  stalkerPortalUrl?: string;
  stalkerMac?: string;
}): CustomPlaylistSource {
  let finalUrl = (input.url ?? '').trim();
  let formattedMac: string | undefined;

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
  } else if (input.kind === 'stalker') {
    const portal = (input.stalkerPortalUrl ?? '').trim().replace(/\/+$/, '');
    formattedMac = formatMac(input.stalkerMac);
    if (!portal || !isSafeHttpUrl(portal)) {
      throw new Error('Stalker / MAG requires a valid http:// or https:// Portal URL.');
    }
    if (!MAC_RE.test(formattedMac)) {
      throw new Error('Stalker / MAG requires a valid MAC address (e.g. 00:1A:79:12:34:56).');
    }
    finalUrl = portal;
  }

  if (!isSafeHttpUrl(finalUrl)) {
    throw new Error('Please enter a valid http:// or https:// playlist URL.');
  }

  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name:
      input.name.trim() ||
      (input.kind === 'hdhomerun'
        ? 'Local HDHomeRun'
        : input.kind === 'stalker'
          ? 'Stalker / MAG Portal'
          : input.kind === 'xtream'
            ? 'Xtream Codes Server'
            : 'Custom Playlist'),
    kind: input.kind,
    url: finalUrl,
    enabled: true,
    xtreamServer: input.xtreamServer?.trim(),
    xtreamUsername: input.xtreamUsername?.trim(),
    xtreamPassword: input.xtreamPassword?.trim(),
    stalkerPortalUrl: input.kind === 'stalker' ? finalUrl : undefined,
    stalkerMac: formattedMac,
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
    stalkerPortalUrl?: string;
    stalkerMac?: string;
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

// Lightweight IndexedDB helper for Firestick / mobile local-first instant-resume cache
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

export async function loadCachedPlaylistEntriesWithMeta(): Promise<{
  entries: ParsedM3uEntry[];
  savedAt: number;
}> {
  const cached = await idbGet<{ entries: ParsedM3uEntry[]; savedAt: number }>(ENTRIES_CACHE_KEY);
  return {
    entries: Array.isArray(cached?.entries) ? cached.entries : [],
    savedAt: cached?.savedAt ?? 0,
  };
}

export async function loadCachedPlaylistEntries(): Promise<ParsedM3uEntry[]> {
  const { entries } = await loadCachedPlaylistEntriesWithMeta();
  return entries;
}

export async function saveCachedPlaylistEntries(entries: ParsedM3uEntry[]): Promise<void> {
  await idbSet(ENTRIES_CACHE_KEY, { entries, savedAt: Date.now() });
}

export async function loadCachedEpgMapWithMeta(): Promise<{
  map: Record<string, EpgProgrammeItem[]>;
  savedAt: number;
}> {
  const cached = await idbGet<{ map: Record<string, EpgProgrammeItem[]>; savedAt: number }>(
    EPG_CACHE_KEY
  );
  const rawMap = cached?.map && typeof cached.map === 'object' ? cached.map : {};
  const { prunedMap, removedPrograms } = pruneExpiredEpgPrograms(rawMap);
  if (removedPrograms > 0) {
    // Persist the cleaned map asynchronously so expired schedules (>2h old) free Firestick space
    void idbSet(EPG_CACHE_KEY, { map: prunedMap, savedAt: cached?.savedAt ?? Date.now() });
  }
  return {
    map: prunedMap,
    savedAt: cached?.savedAt ?? 0,
  };
}

export async function loadCachedEpgMap(): Promise<Record<string, EpgProgrammeItem[]>> {
  const { map } = await loadCachedEpgMapWithMeta();
  return map;
}

export async function saveCachedEpgMap(map: Record<string, EpgProgrammeItem[]>): Promise<void> {
  const { prunedMap } = pruneExpiredEpgPrograms(map);
  await idbSet(EPG_CACHE_KEY, { map: prunedMap, savedAt: Date.now() });
  void enforceLogoCacheCap();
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

function hasNativeProxyBridge(): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.BreezyFireRemote as
    | (typeof window.BreezyFireRemote & { hasNativeProxy?: () => boolean })
    | undefined;
  try {
    return Boolean(bridge?.hasNativeProxy?.());
  } catch {
    return false;
  }
}

function buildNativeProxyRawUrl(url: string): string {
  return `/__native_proxy?mode=raw&url=${encodeURIComponent(url)}`;
}

async function fetchPlaylistText(
  params: { sourceId?: string; url?: string; bypassCache?: boolean }
): Promise<string> {
  const fallbackUrl =
    params.url || DEFAULT_SOURCES_REGISTRY.find((s) => s.id === params.sourceId)?.url;

  // On standalone Firestick / Android APK, bypass Express /api and use built-in same-origin native proxy
  // so m3u.codes, iptv-org, Xtream Codes, and local HDHomeRun never hit WebView CORS or mixed-content blocks.
  if (hasNativeProxyBridge()) {
    if (!fallbackUrl || !isSafeHttpUrl(fallbackUrl)) {
      throw new Error('Unable to resolve verified playlist URL.');
    }
    try {
      const proxied = await fetch(buildNativeProxyRawUrl(fallbackUrl), {
        cache: params.bypassCache ? 'no-store' : 'default',
      });
      if (proxied.ok) {
        return proxied.text();
      }
    } catch {
      // Fall back to direct fetch below
    }
    const direct = await fetch(fallbackUrl, { cache: params.bypassCache ? 'no-store' : 'default' });
    if (!direct.ok) {
      throw new Error(`Playlist host returned HTTP ${direct.status}.`);
    }
    return direct.text();
  }

  if (params.url && isLocalLanUrl(params.url)) {
    const directRes = await fetch(params.url, { mode: 'cors' });
    if (!directRes.ok) {
      throw new Error(`HDHomeRun / local device returned HTTP ${directRes.status}.`);
    }
    return directRes.text();
  }

  // Try Express server proxy first (web / dev server with 15-min memory cache)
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
    // Fall through to direct fetch on standalone Android / Firestick APK
  }

  if (!fallbackUrl || !isSafeHttpUrl(fallbackUrl)) {
    throw new Error('Unable to resolve verified playlist URL.');
  }

  const direct = await fetch(fallbackUrl, { cache: params.bypassCache ? 'no-store' : 'default' });
  if (!direct.ok) {
    throw new Error(`Playlist host returned HTTP ${direct.status}.`);
  }
  return direct.text();
}

async function fetchStalkerM3uText(portalUrl: string, mac: string): Promise<string> {
  if (!hasNativeProxyBridge()) {
    const res = await fetch('/api/sources/stalker-m3u', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ portalUrl, mac }),
    });
    const ct = res.headers.get('content-type') ?? '';
    if (res.ok && ct.includes('application/json')) {
      const data = (await res.json()) as { content?: string; error?: string };
      if (data.content) return data.content;
    }
    const errJson = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errJson.error || `Stalker portal returned HTTP ${res.status}.`);
  }

  // Native Firestick APK bridge fallback via /__native_proxy
  const base = portalUrl.replace(/\/+$/, '');
  const endpoint = base.endsWith('.php') ? base : `${base}/portal.php`;
  const hsRes = await fetch(
    buildNativeProxyRawUrl(
      `${endpoint}?type=stb&action=handshake&token=&JsHttpRequest=1-xml`
    )
  );
  if (!hsRes.ok) throw new Error(`Stalker handshake returned HTTP ${hsRes.status}.`);
  const hs = (await hsRes.json()) as { js?: { token?: string } };
  if (!hs?.js?.token) throw new Error('Stalker portal rejected handshake.');

  const chRes = await fetch(
    buildNativeProxyRawUrl(
      `${endpoint}?type=itv&action=get_all_channels&JsHttpRequest=1-xml&token=${encodeURIComponent(hs.js.token)}`
    )
  );
  if (!chRes.ok) throw new Error(`Stalker channels returned HTTP ${chRes.status}.`);
  const chJson = (await chRes.json()) as {
    js?: { data?: Array<{ name?: string; number?: string | number; cmd?: string; logo?: string }> };
  };
  const lines = ['#EXTM3U'];
  for (const ch of (chJson.js?.data ?? []).slice(0, 1500)) {
    const url = (ch.cmd ?? '').replace(/^(ffmpeg|ffrt\d*|auto)\s+/i, '').trim();
    if (!isSafeHttpUrl(url)) continue;
    lines.push(
      `#EXTINF:-1 tvg-chno="${ch.number ?? ''}" tvg-logo="${ch.logo ?? ''}" group-title="Stalker Live",${ch.name ?? 'Live Channel'}`
    );
    lines.push(url);
  }
  return lines.join('\n');
}

/**
 * Fetches and parses a single built-in or custom server strictly on demand,
 * avoiding redundant downloads of already-loaded playlists.
 */
export async function syncSingleSourceOnDemand(
  sourceId: string,
  config: SourceRegistryConfig,
  options: {
    bypassCache?: boolean;
    onSourceStatus?: (status: SourceLoadStatus) => void;
  } = {}
): Promise<{ entries: ParsedM3uEntry[]; status: SourceLoadStatus }> {
  const defaultSrc = DEFAULT_SOURCES_REGISTRY.find((s) => s.id === sourceId);
  const customSrc = config.customSources.find((s) => s.id === sourceId);

  if (!defaultSrc && !customSrc) {
    const missing: SourceLoadStatus = {
      sourceId,
      state: 'error',
      channelCount: 0,
      error: 'Server not found in registry',
      updatedAt: Date.now(),
    };
    options.onSourceStatus?.(missing);
    return { entries: [], status: missing };
  }

  const loading: SourceLoadStatus = { sourceId, state: 'loading', channelCount: 0 };
  options.onSourceStatus?.(loading);

  try {
    let parsed: ParsedM3uEntry[];
    if (defaultSrc) {
      const text = await fetchPlaylistText({
        sourceId: defaultSrc.id,
        bypassCache: options.bypassCache,
      });
      parsed = await parseM3uAsync(text, {
        sourceId: defaultSrc.id,
        sourceName: defaultSrc.name,
        defaultCategory: defaultSrc.defaultCategory,
        maxEntries: defaultSrc.providerGroup === 'FAST Channels' ? 1200 : 800,
      });
    } else {
      const src = customSrc!;
      const text =
        src.kind === 'stalker' && src.stalkerPortalUrl && src.stalkerMac
          ? await fetchStalkerM3uText(src.stalkerPortalUrl, src.stalkerMac)
          : await fetchPlaylistText({
              url: src.url,
              bypassCache: options.bypassCache,
            });
      parsed = await parseM3uAsync(text, {
        sourceId: src.id,
        sourceName: src.name,
        maxEntries: 1500,
      });
    }

    const ready: SourceLoadStatus = {
      sourceId,
      state: 'ready',
      channelCount: parsed.length,
      updatedAt: Date.now(),
    };
    options.onSourceStatus?.(ready);
    return { entries: parsed, status: ready };
  } catch (err) {
    const failed: SourceLoadStatus = {
      sourceId,
      state: 'error',
      channelCount: 0,
      error: err instanceof Error ? err.message : 'Unable to reach server',
      updatedAt: Date.now(),
    };
    options.onSourceStatus?.(failed);
    return { entries: [], status: failed };
  }
}

/**
 * Fetches and parses all active default + custom playlists asynchronously in parallel.
 * Emits progressive batches via onEntriesUpdate so the UI renders real channels in <250ms.
 */
export async function syncAllActivePlaylists(
  config: SourceRegistryConfig,
  options: {
    bypassCache?: boolean;
    onSourceStatus?: (status: SourceLoadStatus) => void;
    onEntriesUpdate?: (entries: ParsedM3uEntry[]) => void;
  } = {}
): Promise<{ entries: ParsedM3uEntry[]; statuses: Record<string, SourceLoadStatus> }> {
  const activeDefaults = DEFAULT_SOURCES_REGISTRY.filter((s) =>
    config.enabledDefaultSourceIds.includes(s.id)
  );
  const activeCustoms = config.customSources.filter((s) => s.enabled);

  const statuses: Record<string, SourceLoadStatus> = {};
  const entriesBySource = new Map<string, ParsedM3uEntry[]>();

  const emitProgress = () => {
    if (!options.onEntriesUpdate) return;
    const snapshot: ParsedM3uEntry[] = [];
    for (const list of entriesBySource.values()) {
      snapshot.push(...list);
    }
    options.onEntriesUpdate(snapshot);
  };

  const FAST_WAVE_IDS = new Set([
    'm3u-codes-world',
    'plutotv-ca',
    'plutotv-us',
    'plex-ca',
    'plex-us',
    'samsung-tv-plus',
    'samsung-tv-plus-ca',
    'roku-all',
  ]);

  const loadDefaultSource = async (src: (typeof activeDefaults)[number], emitImmediately: boolean) => {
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
        maxEntries: src.providerGroup === 'FAST Channels' ? 1200 : 800,
      });
      entriesBySource.set(src.id, parsed);
      if (emitImmediately) emitProgress();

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
  };

  const loadCustomSource = async (src: (typeof activeCustoms)[number]) => {
    const loading: SourceLoadStatus = { sourceId: src.id, state: 'loading', channelCount: 0 };
    statuses[src.id] = loading;
    options.onSourceStatus?.(loading);

    try {
      const text =
        src.kind === 'stalker' && src.stalkerPortalUrl && src.stalkerMac
          ? await fetchStalkerM3uText(src.stalkerPortalUrl, src.stalkerMac)
          : await fetchPlaylistText({
              url: src.url,
              bypassCache: options.bypassCache,
            });
      const parsed = await parseM3uAsync(text, {
        sourceId: src.id,
        sourceName: src.name,
        maxEntries: 1500,
      });
      entriesBySource.set(src.id, parsed);
      emitProgress();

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
  };

  // Wave 1: Fast-booting FAST & custom playlists first so channels appear immediately
  const fastDefaults = activeDefaults.filter((s) => FAST_WAVE_IDS.has(s.id));
  const secondaryDefaults = activeDefaults.filter((s) => !FAST_WAVE_IDS.has(s.id));

  await Promise.allSettled([
    ...fastDefaults.map((src) => loadDefaultSource(src, true)),
    ...activeCustoms.map((src) => loadCustomSource(src)),
  ]);

  // Wave 2: Larger category packs batch-hydrate without interrupting D-pad smoothness
  if (secondaryDefaults.length > 0) {
    await Promise.allSettled(secondaryDefaults.map((src) => loadDefaultSource(src, false)));
    emitProgress();
  }

  const allEntries: ParsedM3uEntry[] = [];
  for (const list of entriesBySource.values()) {
    allEntries.push(...list);
  }
  await saveCachedPlaylistEntries(allEntries);
  return { entries: allEntries, statuses };
}

async function fetchFeedBufferViaNativeProxy(
  url: string,
  timeoutMs = 15_000
): Promise<ArrayBuffer> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(buildNativeProxyRawUrl(url), { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.arrayBuffer();
  } finally {
    window.clearTimeout(timer);
  }
}

async function syncXmltvEpgInWorker(
  channelIds: string[],
  enabledFeedIds: string[],
  useNativeProxy: boolean
): Promise<{ map: Record<string, EpgProgrammeItem[]>; feedResults: EpgFeedStatus[] }> {
  const selectedFeeds = DEFAULT_EPG_FEEDS.filter((f) => enabledFeedIds.includes(f.id));
  if (selectedFeeds.length === 0 || typeof Worker === 'undefined') {
    return { map: {}, feedResults: [] };
  }

  // On Firestick / Android APK, pre-fetch compressed .xml.gz buffers via same-origin /__native_proxy
  // on the main thread (guaranteed to hit WebViewClient.shouldInterceptRequest on Fire OS 6/7/8),
  // then transfer the ArrayBuffers zero-copy into the Web Worker for off-thread gzip decompression.
  const transferables: Transferable[] = [];
  const feeds = await Promise.all(
    selectedFeeds.map(async (f) => {
      if (!useNativeProxy) {
        return { id: f.id, url: f.url, backupUrl: f.backupUrl };
      }
      try {
        const buffer = await fetchFeedBufferViaNativeProxy(f.url);
        transferables.push(buffer);
        return { id: f.id, url: f.url, backupUrl: f.backupUrl, preloadedBuffer: buffer, usedBackup: false };
      } catch {
        if (f.backupUrl) {
          try {
            const buffer = await fetchFeedBufferViaNativeProxy(f.backupUrl);
            transferables.push(buffer);
            return {
              id: f.id,
              url: f.backupUrl,
              backupUrl: undefined,
              preloadedBuffer: buffer,
              usedBackup: true,
            };
          } catch {
            // Let worker report error cleanly
          }
        }
        return { id: f.id, url: f.url, backupUrl: f.backupUrl };
      }
    })
  );

  return new Promise((resolve) => {
    try {
      const worker = new Worker(
        new URL('../workers/epgDecompressWorker.ts', import.meta.url),
        { type: 'module' }
      );
      const timer = window.setTimeout(() => {
        worker.terminate();
        resolve({ map: {}, feedResults: [] });
      }, 28_000);

      worker.onmessage = (
        e: MessageEvent<{
          programmes?: Record<string, EpgProgrammeItem[]>;
          feedResults?: EpgFeedStatus[];
        }>
      ) => {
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
      worker.postMessage({ feeds, channelIds, nowMs: Date.now() }, transferables);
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
  ).slice(0, 1800);

  if (channelIds.length === 0 || enabledFeedIds.length === 0) {
    return { map: {}, feedResults: [] };
  }

  const nativeProxy = hasNativeProxyBridge();

  if (!nativeProxy) {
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
      // Fall through to off-thread Web Worker gzip stream
    }
  }

  const workerResult = await syncXmltvEpgInWorker(channelIds, enabledFeedIds, nativeProxy);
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
 * Merges 100% real parsed M3U sources + timezone-aware XMLTV EPG with zero dummy channels.
 * Prioritizes EPG-hydrated channels with verified logos so the best guide experience appears first.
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
      startingNumber: 101,
    });

  // Build lowercase EPG lookup
  const epgLookup = new Map<string, EpgProgrammeItem[]>();
  for (const [k, progs] of Object.entries(epgMap)) {
    epgLookup.set(k.toLowerCase(), progs);
  }

  let epgMatchedCount = 0;

  const hydrated = parsedChannels.map((ch) => {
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
      hasEpg: true,
      currentShow: current.title,
      timeSlot: `${formatClock(current.startMs)} – ${formatClock(current.stopMs)}`,
      description: current.description || ch.description,
      timeLeft: isNowPlaying ? formatRemainingMins(current.stopMs - nowMs) : 'Up Next',
      progress: pct,
      programs: slots,
    };
  });

  // Sort channels so live EPG-hydrated channels with real logos & FAST sources appear first
  hydrated.sort((a, b) => {
    const scoreA =
      (a.hasEpg ? 40 : 0) +
      (a.logo ? 15 : 0) +
      (a.streamSources.length > 1 ? 5 : 0) -
      (PRIORITY_SOURCE_ORDER.get(a.sourceId ?? '') ?? 12);
    const scoreB =
      (b.hasEpg ? 40 : 0) +
      (b.logo ? 15 : 0) +
      (b.streamSources.length > 1 ? 5 : 0) -
      (PRIORITY_SOURCE_ORDER.get(b.sourceId ?? '') ?? 12);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.name.localeCompare(b.name);
  });

  return {
    channels: hydrated,
    hiddenDeadCount,
    duplicateMergedCount,
    epgMatchedCount,
  };
}
