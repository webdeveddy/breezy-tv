import {
  DEFAULT_EPG_FEEDS,
  DEFAULT_SOURCES_REGISTRY,
  type CustomPlaylistSource,
  type PlaylistSourceKind,
} from '../data/defaultSources';
import { isSafeHttpUrl } from './m3uParser';
import type { SourceRegistryConfig } from './sourceRegistry';

export type ServerVerificationBadge = 'verified' | 'unreachable' | 'invalid_playlist';

export type ServerSyncStatus = 'UNCHANGED' | 'ADDED' | 'UPDATED' | 'REJECTED';

export interface ServerVerificationResult {
  ok: boolean;
  badge: ServerVerificationBadge;
  httpStatus?: number;
  reason: string;
  detail?: string;
  latencyMs: number;
  checkedAt: number;
}

export interface ServerVerificationRecord extends ServerVerificationResult {
  sourceId: string;
  sourceName: string;
  kind: PlaylistSourceKind | 'epg';
  syncStatus?: ServerSyncStatus;
}

export interface ServerVerifyTarget {
  kind: PlaylistSourceKind | 'epg';
  sourceId?: string;
  url?: string;
  xtreamServer?: string;
  xtreamUsername?: string;
  xtreamPassword?: string;
  stalkerPortalUrl?: string;
  stalkerMac?: string;
}

export interface DuplicateMatch {
  sourceId: string;
  sourceName: string;
  isDefault: boolean;
  canonicalKey: string;
}

export interface ServerSyncCandidate {
  id: string;
  name: string;
  kind: PlaylistSourceKind;
  url: string;
  xtreamServer?: string;
  xtreamUsername?: string;
  xtreamPassword?: string;
  stalkerPortalUrl?: string;
  stalkerMac?: string;
}

export interface ServerSyncReport {
  activeCount: number;
  alreadyInstalledCount: number;
  addedOrUpdatedCount: number;
  offlineCount: number;
  checkedAt: number;
  records: Record<string, ServerVerificationRecord>;
  offlineSourceIds: string[];
  nextConfig: SourceRegistryConfig;
}

const VERIFY_TIMEOUT_MS = 6_000;
const MAC_ADDRESS_RE = /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/;

/**
 * Normalizes a URL for idempotent duplicate comparison:
 * - Ignores http:// vs https:// differences
 * - Lowercases hostname and trims whitespace
 * - Collapses GitHub /refs/heads/main/ -> /main/ and /refs/heads/master/ -> /master/
 * - Strips trailing slashes
 */
export function normalizeServerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    const host = u.host.toLowerCase();
    const pathname = u.pathname
      .replace(/\/refs\/heads\/(main|master)\//i, '/$1/')
      .replace(/\/+$/, '');
    const search = u.search ? u.search : '';
    return `${host}${pathname}${search}`;
  } catch {
    return trimmed
      .replace(/^https?:\/\//i, '')
      .replace(/\/refs\/heads\/(main|master)\//i, '/$1/')
      .replace(/\/+$/, '')
      .toLowerCase();
  }
}

export function normalizeMacAddress(rawMac: string): string {
  const compact = rawMac.trim().toUpperCase().replace(/-/g, ':');
  if (MAC_ADDRESS_RE.test(compact)) return compact;
  const hex = compact.replace(/[^0-9A-F]/g, '');
  if (hex.length === 12) {
    return hex.match(/.{2}/g)!.join(':');
  }
  return compact;
}

export function isValidMacAddress(rawMac: string): boolean {
  return MAC_ADDRESS_RE.test(normalizeMacAddress(rawMac));
}

function normalizeHostOnly(rawUrl: string): string {
  try {
    return new URL(rawUrl.trim()).host.toLowerCase();
  } catch {
    return rawUrl.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
  }
}

/**
 * Computes a deterministic canonical identity key for any server entry:
 * - Xtream Codes: xtream:<host>:<username>
 * - Stalker / MAG: stalker:<host>:<MAC>
 * - M3U / HDHomeRun / EPG: url:<normalized-url>
 */
export function getCanonicalServerKey(target: {
  kind?: PlaylistSourceKind | 'epg';
  url?: string;
  xtreamServer?: string;
  xtreamUsername?: string;
  stalkerPortalUrl?: string;
  stalkerMac?: string;
}): string {
  if (target.kind === 'xtream' && target.xtreamServer && target.xtreamUsername) {
    return `xtream:${normalizeHostOnly(target.xtreamServer)}:${target.xtreamUsername.trim().toLowerCase()}`;
  }
  if (target.kind === 'stalker' && target.stalkerPortalUrl && target.stalkerMac) {
    return `stalker:${normalizeHostOnly(target.stalkerPortalUrl)}:${normalizeMacAddress(target.stalkerMac)}`;
  }
  return `url:${normalizeServerUrl(target.url ?? '')}`;
}

/**
 * Checks all built-in registry entries and installed custom sources for an existing match.
 */
export function findDuplicateServer(
  candidate: {
    kind: PlaylistSourceKind | 'epg';
    url?: string;
    xtreamServer?: string;
    xtreamUsername?: string;
    stalkerPortalUrl?: string;
    stalkerMac?: string;
  },
  config: SourceRegistryConfig,
  excludeSourceId?: string
): DuplicateMatch | null {
  const candidateKey = getCanonicalServerKey(candidate);
  if (!candidateKey || candidateKey === 'url:') return null;

  for (const def of DEFAULT_SOURCES_REGISTRY) {
    if (def.id === excludeSourceId) continue;
    const defKey = getCanonicalServerKey({ kind: 'm3u', url: def.url });
    if (defKey === candidateKey) {
      return {
        sourceId: def.id,
        sourceName: def.name,
        isDefault: true,
        canonicalKey: candidateKey,
      };
    }
  }

  for (const custom of config.customSources) {
    if (custom.id === excludeSourceId) continue;
    const customKey = getCanonicalServerKey({
      kind: custom.kind,
      url: custom.url,
      xtreamServer: custom.xtreamServer,
      xtreamUsername: custom.xtreamUsername,
      stalkerPortalUrl: custom.stalkerPortalUrl,
      stalkerMac: custom.stalkerMac,
    });
    if (customKey === candidateKey) {
      return {
        sourceId: custom.id,
        sourceName: custom.name,
        isDefault: false,
        canonicalKey: candidateKey,
      };
    }
  }

  return null;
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

async function readPrefixBytes(res: Response, maxBytes: number): Promise<Uint8Array> {
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        const take = Math.min(value.byteLength, maxBytes - total);
        chunks.push(take === value.byteLength ? value : value.subarray(0, take));
        total += take;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function inspectM3uPrefix(bytes: Uint8Array, httpStatus: number, latencyMs: number): ServerVerificationResult {
  const checkedAt = Date.now();
  const first512 = new TextDecoder('utf-8')
    .decode(bytes.subarray(0, Math.min(512, bytes.byteLength)))
    .replace(/^\uFEFF/, '');
  const fullPrefix = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');

  const startsWithExtM3u = first512.trimStart().startsWith('#EXTM3U');
  const hasExtInf = /#EXTINF\s*:/i.test(fullPrefix);

  if (startsWithExtM3u && hasExtInf) {
    return {
      ok: true,
      badge: 'verified',
      httpStatus,
      reason: 'Verified M3U playlist (#EXTM3U + #EXTINF)',
      latencyMs,
      checkedAt,
    };
  }

  return {
    ok: false,
    badge: 'invalid_playlist',
    httpStatus,
    reason: startsWithExtM3u
      ? 'Invalid Playlist: Missing #EXTINF channel entries'
      : 'Invalid Playlist: Response does not begin with #EXTM3U',
    latencyMs,
    checkedAt,
  };
}

function inspectEpgPrefix(bytes: Uint8Array, httpStatus: number, latencyMs: number): ServerVerificationResult {
  const checkedAt = Date.now();
  const isGzip = bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (isGzip) {
    return {
      ok: true,
      badge: 'verified',
      httpStatus,
      reason: 'Verified compressed XMLTV (.xml.gz)',
      latencyMs,
      checkedAt,
    };
  }

  const head = new TextDecoder('utf-8')
    .decode(bytes.subarray(0, Math.min(512, bytes.byteLength)))
    .replace(/^\uFEFF/, '')
    .trimStart();

  if (head.includes('<tv') || head.startsWith('<?xml')) {
    return {
      ok: true,
      badge: 'verified',
      httpStatus,
      reason: 'Verified XMLTV guide feed',
      latencyMs,
      checkedAt,
    };
  }

  return {
    ok: false,
    badge: 'invalid_playlist',
    httpStatus,
    reason: 'Invalid Playlist: Missing gzip magic bytes (0x1F 0x8B) or <tv XML root',
    latencyMs,
    checkedAt,
  };
}

async function verifyDirectlyInClient(
  target: ServerVerifyTarget,
  useNativeProxy: boolean
): Promise<ServerVerificationResult> {
  const started = performance.now();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);

  const wrapUrl = (raw: string) =>
    useNativeProxy ? `/__native_proxy?mode=raw&url=${encodeURIComponent(raw)}` : raw;

  try {
    if (target.kind === 'xtream') {
      const server = (target.xtreamServer ?? '').trim().replace(/\/+$/, '');
      const user = (target.xtreamUsername ?? '').trim();
      const pass = (target.xtreamPassword ?? '').trim();
      if (!isSafeHttpUrl(server) || !user || !pass) {
        return {
          ok: false,
          badge: 'invalid_playlist',
          reason: 'Xtream Codes requires a valid server URL, username, and password.',
          latencyMs: Math.round(performance.now() - started),
          checkedAt: Date.now(),
        };
      }
      const authUrl = new URL(`${server}/player_api.php`);
      authUrl.searchParams.set('username', user);
      authUrl.searchParams.set('password', pass);

      const res = await fetch(wrapUrl(authUrl.toString()), {
        signal: controller.signal,
        cache: 'no-store',
      });
      const latencyMs = Math.round(performance.now() - started);
      if (!res.ok) {
        return {
          ok: false,
          badge: 'unreachable',
          httpStatus: res.status,
          reason: `Unreachable: Xtream portal returned HTTP ${res.status}`,
          latencyMs,
          checkedAt: Date.now(),
        };
      }
      const json = (await res.json().catch(() => null)) as {
        user_info?: { auth?: number | string; status?: string };
        server_info?: { url?: string };
      } | null;

      const authOk =
        json &&
        (json.user_info?.auth === 1 ||
          json.user_info?.auth === '1' ||
          json.user_info?.status?.toLowerCase() === 'active');

      if (!authOk) {
        return {
          ok: false,
          badge: 'invalid_playlist',
          httpStatus: res.status,
          reason: 'Invalid Playlist: Xtream authentication rejected or malformed JSON',
          latencyMs,
          checkedAt: Date.now(),
        };
      }
      return {
        ok: true,
        badge: 'verified',
        httpStatus: res.status,
        reason: 'Verified Xtream Codes portal credentials',
        latencyMs,
        checkedAt: Date.now(),
      };
    }

    if (target.kind === 'stalker') {
      const portal = (target.stalkerPortalUrl ?? '').trim().replace(/\/+$/, '');
      const mac = normalizeMacAddress(target.stalkerMac ?? '');
      if (!isSafeHttpUrl(portal) || !isValidMacAddress(mac)) {
        return {
          ok: false,
          badge: 'invalid_playlist',
          reason: 'Stalker / MAG requires a valid Portal URL and MAC address (e.g. 00:1A:79:XX:XX:XX).',
          latencyMs: Math.round(performance.now() - started),
          checkedAt: Date.now(),
        };
      }

      const handshakeUrl = portal.endsWith('.php')
        ? `${portal}?type=stb&action=handshake&token=&JsHttpRequest=1-xml`
        : `${portal}/portal.php?type=stb&action=handshake&token=&JsHttpRequest=1-xml`;

      const res = await fetch(wrapUrl(handshakeUrl), {
        signal: controller.signal,
        cache: 'no-store',
        headers: useNativeProxy ? undefined : { Accept: 'application/json, text/plain, */*' },
      });
      const latencyMs = Math.round(performance.now() - started);
      if (!res.ok) {
        return {
          ok: false,
          badge: 'unreachable',
          httpStatus: res.status,
          reason: `Unreachable: Stalker portal returned HTTP ${res.status}`,
          latencyMs,
          checkedAt: Date.now(),
        };
      }
      const text = await res.text();
      let parsed: { js?: { token?: string } } | null = null;
      try {
        parsed = JSON.parse(text) as { js?: { token?: string } };
      } catch {
        parsed = null;
      }
      if (!parsed?.js?.token) {
        return {
          ok: false,
          badge: 'invalid_playlist',
          httpStatus: res.status,
          reason: 'Invalid Playlist: Stalker portal handshake did not return a valid token',
          latencyMs,
          checkedAt: Date.now(),
        };
      }
      return {
        ok: true,
        badge: 'verified',
        httpStatus: res.status,
        reason: 'Verified Stalker / MAG portal handshake',
        latencyMs,
        checkedAt: Date.now(),
      };
    }

    const rawUrl = (target.url ?? '').trim();
    if (!isSafeHttpUrl(rawUrl)) {
      return {
        ok: false,
        badge: 'invalid_playlist',
        reason: 'Invalid Playlist: URL must start with http:// or https://',
        latencyMs: Math.round(performance.now() - started),
        checkedAt: Date.now(),
      };
    }

    const res = await fetch(wrapUrl(rawUrl), {
      signal: controller.signal,
      cache: 'no-store',
      redirect: 'follow',
    });
    const latencyMs = Math.round(performance.now() - started);

    if (!res.ok) {
      return {
        ok: false,
        badge: 'unreachable',
        httpStatus: res.status,
        reason: `Unreachable: Server returned HTTP ${res.status}`,
        latencyMs,
        checkedAt: Date.now(),
      };
    }

    const prefix = await readPrefixBytes(res, 6144);
    if (target.kind === 'epg') {
      return inspectEpgPrefix(prefix, res.status, latencyMs);
    }
    return inspectM3uPrefix(prefix, res.status, latencyMs);
  } catch (err) {
    const latencyMs = Math.round(performance.now() - started);
    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      badge: 'unreachable',
      reason: isTimeout
        ? 'Unreachable: Timed out after 6 seconds'
        : err instanceof Error
          ? `Unreachable: ${err.message}`
          : 'Unreachable: Network error',
      latencyMs,
      checkedAt: Date.now(),
    };
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Pre-Commit Live Link Verification (6-second timeout):
 * - Confirms HTTP 200 OK (following valid redirects)
 * - M3U/M3U8: inspects prefix to confirm #EXTM3U header + at least one #EXTINF entry
 * - XMLTV .xml.gz: checks gzip magic bytes (0x1F 0x8B) or <tv XML root
 * - Xtream / Stalker: validates JSON auth/handshake before committing
 */
export async function verifyServerUrl(
  target: ServerVerifyTarget
): Promise<ServerVerificationResult> {
  const nativeProxy = hasNativeProxyBridge();

  // Local LAN HDHomeRun tuners are always verified directly from the user's device
  if (target.kind === 'hdhomerun' || (target.url && isLocalLanUrl(target.url))) {
    return verifyDirectlyInClient(target, nativeProxy);
  }

  // Standalone Capacitor Firestick / Android APK verifies through same-origin /__native_proxy
  if (nativeProxy) {
    return verifyDirectlyInClient(target, true);
  }

  // Express web/dev backend verifies safely via SSRF-protected /api/sources/verify
  const started = performance.now();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS + 1500);
  try {
    const res = await fetch('/api/sources/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify(target),
    });
    const ct = res.headers.get('content-type') ?? '';
    if (ct.includes('application/json')) {
      const data = (await res.json()) as Partial<ServerVerificationResult>;
      if (typeof data.ok === 'boolean' && data.badge && data.reason) {
        return {
          ok: data.ok,
          badge: data.badge,
          httpStatus: data.httpStatus,
          reason: data.reason,
          detail: data.detail,
          latencyMs: data.latencyMs ?? Math.round(performance.now() - started),
          checkedAt: Date.now(),
        };
      }
    }
  } catch {
    // Fall back to direct browser verification if Express endpoint isn't running
  } finally {
    window.clearTimeout(timer);
  }

  return verifyDirectlyInClient(target, false);
}

/**
 * Idempotent, non-destructive candidate sync:
 * - Normalizes canonical URL / Xtream host+user / Stalker host+MAC before comparing
 * - Skips already-installed unchanged servers (status = UNCHANGED)
 * - Verifies live BEFORE adding a missing server or updating an existing server ID's URL
 * - Rejects dead/invalid links while keeping existing working servers untouched
 */
export async function syncServerCandidates(
  candidates: ServerSyncCandidate[],
  config: SourceRegistryConfig
): Promise<{
  results: Record<string, ServerVerificationRecord>;
  nextConfig: SourceRegistryConfig;
  addedOrUpdatedCount: number;
  unchangedCount: number;
  rejectedCount: number;
}> {
  const results: Record<string, ServerVerificationRecord> = {};
  const nextCustomSources = [...config.customSources];
  let addedOrUpdatedCount = 0;
  let unchangedCount = 0;
  let rejectedCount = 0;

  for (const cand of candidates) {
    const existingByIdIdx = nextCustomSources.findIndex((s) => s.id === cand.id);
    const candKey = getCanonicalServerKey(cand);

    // Case 1: Same server ID already exists — check if URL changed
    if (existingByIdIdx !== -1) {
      const current = nextCustomSources[existingByIdIdx];
      const currentKey = getCanonicalServerKey(current);
      if (currentKey === candKey) {
        unchangedCount += 1;
        results[cand.id] = {
          sourceId: cand.id,
          sourceName: current.name,
          kind: current.kind,
          ok: true,
          badge: 'verified',
          reason: 'Already installed and unchanged',
          latencyMs: 0,
          checkedAt: Date.now(),
          syncStatus: 'UNCHANGED',
        };
        continue;
      }

      // Newer URL for same ID: verify BEFORE replacing in place
      const check = await verifyServerUrl({
        kind: cand.kind,
        url: cand.url,
        xtreamServer: cand.xtreamServer,
        xtreamUsername: cand.xtreamUsername,
        xtreamPassword: cand.xtreamPassword,
        stalkerPortalUrl: cand.stalkerPortalUrl,
        stalkerMac: cand.stalkerMac,
      });

      if (check.ok) {
        nextCustomSources[existingByIdIdx] = {
          ...current,
          name: cand.name || current.name,
          url: cand.url,
          xtreamServer: cand.xtreamServer ?? current.xtreamServer,
          xtreamUsername: cand.xtreamUsername ?? current.xtreamUsername,
          xtreamPassword: cand.xtreamPassword ?? current.xtreamPassword,
          stalkerPortalUrl: cand.stalkerPortalUrl ?? current.stalkerPortalUrl,
          stalkerMac: cand.stalkerMac ?? current.stalkerMac,
        };
        addedOrUpdatedCount += 1;
        results[cand.id] = {
          ...check,
          sourceId: cand.id,
          sourceName: cand.name,
          kind: cand.kind,
          syncStatus: 'UPDATED',
        };
      } else {
        rejectedCount += 1;
        results[cand.id] = {
          ...check,
          sourceId: cand.id,
          sourceName: current.name,
          kind: current.kind,
          reason: `Kept previous working URL (${check.reason})`,
          syncStatus: 'REJECTED',
        };
      }
      continue;
    }

    // Case 2: Check duplicate across installed defaults + custom servers
    const dup = findDuplicateServer(cand, { ...config, customSources: nextCustomSources });
    if (dup) {
      unchangedCount += 1;
      results[dup.sourceId] = {
        sourceId: dup.sourceId,
        sourceName: dup.sourceName,
        kind: cand.kind,
        ok: true,
        badge: 'verified',
        reason: 'Already installed',
        latencyMs: 0,
        checkedAt: Date.now(),
        syncStatus: 'UNCHANGED',
      };
      continue;
    }

    // Case 3: Missing server — verify BEFORE committing
    const check = await verifyServerUrl({
      kind: cand.kind,
      url: cand.url,
      xtreamServer: cand.xtreamServer,
      xtreamUsername: cand.xtreamUsername,
      xtreamPassword: cand.xtreamPassword,
      stalkerPortalUrl: cand.stalkerPortalUrl,
      stalkerMac: cand.stalkerMac,
    });

    if (check.ok) {
      const added: CustomPlaylistSource = {
        id: cand.id,
        name: cand.name,
        kind: cand.kind,
        url: cand.url,
        enabled: true,
        xtreamServer: cand.xtreamServer,
        xtreamUsername: cand.xtreamUsername,
        xtreamPassword: cand.xtreamPassword,
        stalkerPortalUrl: cand.stalkerPortalUrl,
        stalkerMac: cand.stalkerMac ? normalizeMacAddress(cand.stalkerMac) : undefined,
        addedAt: Date.now(),
      };
      nextCustomSources.push(added);
      addedOrUpdatedCount += 1;
      results[cand.id] = {
        ...check,
        sourceId: cand.id,
        sourceName: cand.name,
        kind: cand.kind,
        syncStatus: 'ADDED',
      };
    } else {
      rejectedCount += 1;
      results[cand.id] = {
        ...check,
        sourceId: cand.id,
        sourceName: cand.name,
        kind: cand.kind,
        syncStatus: 'REJECTED',
      };
    }
  }

  return {
    results,
    nextConfig: {
      ...config,
      customSources: nextCustomSources,
    },
    addedOrUpdatedCount,
    unchangedCount,
    rejectedCount,
  };
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;

  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx]);
    }
  });

  await Promise.all(runners);
  return results;
}

/**
 * Manual-Only "Verify & Sync Servers" workflow (Settings -> Sources):
 * - Checks liveness of all installed default playlists, custom servers, and enabled EPG feeds
 * - Non-destructively preserves existing enabled/disabled states and user custom sources
 * - Reports clean counts: X Active, Y Already Installed, Z Added/Updated, W Offline
 */
export async function verifyAndSyncAllServers(
  config: SourceRegistryConfig,
  options: {
    onProgress?: (checked: number, total: number) => void;
    candidates?: ServerSyncCandidate[];
  } = {}
): Promise<ServerSyncReport> {
  // Step 1: If any external candidates were supplied (e.g. from a manual GitHub update), merge safely first
  let workingConfig = config;
  let addedOrUpdatedCount = 0;
  const records: Record<string, ServerVerificationRecord> = {};

  if (options.candidates && options.candidates.length > 0) {
    const syncOutcome = await syncServerCandidates(options.candidates, config);
    workingConfig = syncOutcome.nextConfig;
    addedOrUpdatedCount = syncOutcome.addedOrUpdatedCount;
    Object.assign(records, syncOutcome.results);
  }

  // Step 2: Check all installed default playlists + custom sources + enabled EPG feeds
  type AuditTask = {
    sourceId: string;
    sourceName: string;
    isEnabled: boolean;
    target: ServerVerifyTarget;
  };

  const enabledDefaults = new Set(workingConfig.enabledDefaultSourceIds);
  const enabledEpgs = new Set(workingConfig.enabledEpgFeedIds);

  const tasks: AuditTask[] = [
    ...DEFAULT_SOURCES_REGISTRY.map((src) => ({
      sourceId: src.id,
      sourceName: src.name,
      isEnabled: enabledDefaults.has(src.id),
      target: {
        kind: 'm3u' as const,
        sourceId: src.id,
        url: src.url,
      },
    })),
    ...workingConfig.customSources.map((src) => ({
      sourceId: src.id,
      sourceName: src.name,
      isEnabled: src.enabled,
      target: {
        kind: src.kind,
        sourceId: src.id,
        url: src.url,
        xtreamServer: src.xtreamServer,
        xtreamUsername: src.xtreamUsername,
        xtreamPassword: src.xtreamPassword,
        stalkerPortalUrl: src.stalkerPortalUrl,
        stalkerMac: src.stalkerMac,
      },
    })),
    ...DEFAULT_EPG_FEEDS.filter((f) => enabledEpgs.has(f.id)).map((feed) => ({
      sourceId: feed.id,
      sourceName: feed.name,
      isEnabled: true,
      target: {
        kind: 'epg' as const,
        sourceId: feed.id,
        url: feed.url,
      },
    })),
  ];

  let checked = 0;
  let activeCount = 0;
  let alreadyInstalledCount = 0;
  let offlineCount = 0;
  const offlineSourceIds: string[] = [];

  await runWithConcurrency(tasks, 6, async (task) => {
    const res = await verifyServerUrl(task.target);
    checked += 1;
    options.onProgress?.(checked, tasks.length);

    const existingRecord = records[task.sourceId];
    const syncStatus: ServerSyncStatus = existingRecord?.syncStatus ?? 'UNCHANGED';

    records[task.sourceId] = {
      ...res,
      sourceId: task.sourceId,
      sourceName: task.sourceName,
      kind: task.target.kind,
      syncStatus,
    };

    if (syncStatus === 'UNCHANGED') {
      alreadyInstalledCount += 1;
    }
    if (res.ok) {
      activeCount += 1;
    } else {
      offlineCount += 1;
      offlineSourceIds.push(task.sourceId);
    }
  });

  return {
    activeCount,
    alreadyInstalledCount,
    addedOrUpdatedCount,
    offlineCount,
    checkedAt: Date.now(),
    records,
    offlineSourceIds,
    nextConfig: workingConfig,
  };
}
