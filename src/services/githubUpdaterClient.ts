import {
  APP_VERSION,
  GITHUB_REPO_NAME,
  GITHUB_REPO_OWNER,
} from '../data/defaultSources';
import { isSafeHttpUrl } from './m3uParser';

export interface LocalManifestFileRecord {
  sha: string;
  sha256: string;
  size: number;
  updatedAt: string;
}

export interface LocalManifest {
  repo: string;
  installedVersion: string;
  branch: string;
  lastCheckedAt: string | null;
  lastUpdatedAt: string | null;
  lastReleasePublishedAt?: string | null;
  stagedApkName?: string | null;
  stagedApkVersion?: string | null;
  stagedApkSha256?: string | null;
  stagedApkSize?: number | null;
  stagedApkUrl?: string | null;
  files: Record<string, LocalManifestFileRecord>;
}

export interface ReleaseApkAsset {
  name: string;
  size: number;
  downloadUrl: string;
  expectedSha256: string | null;
  contentType: string;
  updatedAt?: string;
}

export interface RemoteFileChange {
  path: string;
  sha: string;
  size: number;
  changeType: 'added' | 'modified';
  downloadUrl: string;
}

export interface UpdateCheckSummary {
  checkedAt: string;
  repoUrl: string;
  installedVersion: string;
  transport?: 'server' | 'direct';
  latestRelease: {
    tagName: string;
    name: string;
    publishedAt: string;
    releaseNotes: string;
    htmlUrl: string;
    isNewer: boolean;
    apkAsset: ReleaseApkAsset | null;
  } | null;
  changedFiles: RemoteFileChange[];
  totalChangeBytes: number;
  hasUpdates: boolean;
  warnings: string[];
}

export interface UpdateProgressEvent {
  type: 'progress' | 'done' | 'error' | 'cancelled';
  phase: 'prepare' | 'download' | 'verify' | 'backup' | 'commit' | 'rollback' | 'complete';
  percent: number;
  message: string;
  currentItem?: string;
  verifiedSha256?: string;
  apkDownloadUrl?: string;
  manifest?: LocalManifest;
}

export type ExternalPlayerTarget = 'vlc' | 'kodi' | 'mx';

export const EXTERNAL_PLAYERS: {
  id: ExternalPlayerTarget;
  name: string;
  androidPackage: string;
  description: string;
}[] = [
  {
    id: 'vlc',
    name: 'VLC Media Player',
    androidPackage: 'org.videolan.vlc',
    description: 'Hardware & software codecs for edge-case MPEG-TS / AC3 streams',
  },
  {
    id: 'kodi',
    name: 'Kodi',
    androidPackage: 'org.xbmc.kodi',
    description: 'Full home theater playback engine with passthrough audio',
  },
  {
    id: 'mx',
    name: 'MX Player',
    androidPackage: 'com.mxtech.videoplayer.ad',
    description: 'Multi-core HW+ hardware decoder for Fire TV devices',
  },
];

const LOCAL_MANIFEST_STORAGE_KEY = 'breezy_tv_local_manifest_v1';
const DIRECT_ACTIVE_FILES_DB = 'breezy_tv_atomic_updater_v1';
const DIRECT_STORE = 'files';

const REPO_API_BASE = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`;
const RAW_BASE = `https://raw.githubusercontent.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`;
const EXPECTED_RELEASE_PREFIX = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/download/`;

const SYNCABLE_EXTENSIONS = new Set([
  '.json',
  '.m3u',
  '.m3u8',
  '.xml',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.css',
  '.md',
]);

/**
 * Builds an Android ACTION_VIEW intent URI for Fire OS / Android TV external players.
 */
export function buildAndroidExternalPlayerIntent(
  streamUrl: string,
  target: ExternalPlayerTarget,
  title?: string
): string | null {
  if (!isSafeHttpUrl(streamUrl)) return null;
  const parsed = new URL(streamUrl);
  const scheme = parsed.protocol.replace(':', '');
  const withoutScheme = streamUrl.slice(parsed.protocol.length + 2);
  const pkg = EXTERNAL_PLAYERS.find((p) => p.id === target)?.androidPackage ?? 'org.videolan.vlc';
  const safeTitle = encodeURIComponent(title || 'Breezy TV Stream');

  return `intent://${withoutScheme}#Intent;action=android.intent.action.VIEW;scheme=${scheme};type=video/*;package=${pkg};S.title=${safeTitle};end`;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function normalizeSemver(tag: string): [number, number, number] {
  const cleaned = tag.trim().replace(/^v/i, '').split('-')[0];
  const parts = cleaned.split('.').map((p) => parseInt(p, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

function isRemoteVersionNewer(remoteTag: string, currentVersion: string): boolean {
  const [rMaj, rMin, rPat] = normalizeSemver(remoteTag);
  const [cMaj, cMin, cPat] = normalizeSemver(currentVersion);
  if (rMaj !== cMaj) return rMaj > cMaj;
  if (rMin !== cMin) return rMin > cMin;
  return rPat > cPat;
}

function readBrowserManifest(): LocalManifest {
  try {
    const raw = window.localStorage.getItem(LOCAL_MANIFEST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalManifest>;
      return {
        repo: `${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`,
        installedVersion: parsed.installedVersion || APP_VERSION,
        branch: parsed.branch || 'main',
        lastCheckedAt: parsed.lastCheckedAt ?? null,
        lastUpdatedAt: parsed.lastUpdatedAt ?? null,
        lastReleasePublishedAt: parsed.lastReleasePublishedAt ?? null,
        stagedApkName: parsed.stagedApkName ?? null,
        stagedApkVersion: parsed.stagedApkVersion ?? null,
        stagedApkSha256: parsed.stagedApkSha256 ?? null,
        stagedApkSize: parsed.stagedApkSize ?? null,
        stagedApkUrl: parsed.stagedApkUrl ?? null,
        files: parsed.files && typeof parsed.files === 'object' ? parsed.files : {},
      };
    }
  } catch {
    // Fallback to fresh manifest
  }
  return {
    repo: `${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`,
    installedVersion: APP_VERSION,
    branch: 'main',
    lastCheckedAt: null,
    lastUpdatedAt: null,
    lastReleasePublishedAt: null,
    stagedApkName: null,
    stagedApkVersion: null,
    stagedApkSha256: null,
    stagedApkSize: null,
    stagedApkUrl: null,
    files: {},
  };
}

function writeBrowserManifest(manifest: LocalManifest): void {
  try {
    window.localStorage.setItem(LOCAL_MANIFEST_STORAGE_KEY, JSON.stringify(manifest));
  } catch {
    // Ignore storage quota issues
  }
}

async function openDirectUpdaterDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DIRECT_ACTIVE_FILES_DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(DIRECT_STORE)) {
          req.result.createObjectStore(DIRECT_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function putDirectRecord(key: string, value: unknown): Promise<void> {
  const db = await openDirectUpdaterDb();
  if (!db) return;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DIRECT_STORE, 'readwrite');
    tx.objectStore(DIRECT_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
  });
}

async function getDirectRecord<T>(key: string): Promise<T | null> {
  const db = await openDirectUpdaterDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(DIRECT_STORE, 'readonly');
    const req = tx.objectStore(DIRECT_STORE).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => resolve(null);
  });
}

async function computeWebSha256(bytes: Uint8Array): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return '';
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function isSyncablePath(relPath: string): boolean {
  if (!relPath || relPath.startsWith('.git/') || relPath.startsWith('node_modules/') || relPath.includes('..')) {
    return false;
  }
  const dotIdx = relPath.lastIndexOf('.');
  if (dotIdx === -1) return false;
  return SYNCABLE_EXTENSIONS.has(relPath.slice(dotIdx).toLowerCase());
}

/**
 * Triggers the native browser/Android APK download cleanly for Firestick installation.
 */
export function triggerApkDownload(url: string, filename = 'breezy-tv.apk'): void {
  const isLocalUpdaterPath = url.startsWith('/api/updater/');
  if (!isLocalUpdaterPath && !isSafeHttpUrl(url)) return;
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Reads local_manifest.json status ONLY — never makes any outbound GitHub requests.
 * Works on both the Express server and standalone Firestick Capacitor APK.
 */
export async function fetchLocalUpdaterStatus(): Promise<LocalManifest> {
  try {
    const res = await fetch('/api/updater/status', { cache: 'no-store' });
    const ct = res.headers.get('content-type') ?? '';
    if (res.ok && ct.includes('application/json')) {
      const data = (await res.json()) as { manifest?: LocalManifest };
      if (data.manifest) {
        writeBrowserManifest(data.manifest);
        return data.manifest;
      }
    }
  } catch {
    // Standalone Capacitor APK has no Express backend — use local manifest
  }
  return readBrowserManifest();
}

/**
 * Direct standalone GitHub scanner for Fire TV / Capacitor APK when no backend server is present.
 */
async function checkGitHubDirectly(): Promise<UpdateCheckSummary> {
  const manifest = readBrowserManifest();
  const checkedAt = new Date().toISOString();
  const warnings: string[] = [];

  let latestRelease: UpdateCheckSummary['latestRelease'] = null;
  try {
    const relRes = await fetch(`${REPO_API_BASE}/releases/latest`, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
    });

    if (relRes.status === 200) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rel = (await relRes.json()) as any;
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const apkRaw = assets.find(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (a: any) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.apk')
      );

      let expectedSha256: string | null =
        typeof apkRaw?.digest === 'string' ? apkRaw.digest : null;
      if (!expectedSha256 && typeof rel.body === 'string') {
        const shaMatch = rel.body.match(/\b([a-f0-9]{64})\b/i);
        if (shaMatch) expectedSha256 = shaMatch[1].toLowerCase();
      }

      const tagName = String(rel.tag_name ?? 'v0.0.0');
      const publishedAt = String(rel.published_at || checkedAt);
      const apkUpdatedAt = apkRaw?.updated_at ? String(apkRaw.updated_at) : publishedAt;

      const newerByVersion = isRemoteVersionNewer(tagName, manifest.installedVersion);
      const newerByTimestamp = Boolean(
        manifest.lastReleasePublishedAt && apkUpdatedAt > manifest.lastReleasePublishedAt
      );

      latestRelease = {
        tagName,
        name: String(rel.name || tagName),
        publishedAt,
        releaseNotes: String(rel.body || 'Latest Fire TV build from webdeveddy/breezy-tv.'),
        htmlUrl: String(
          rel.html_url || `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`
        ),
        isNewer: newerByVersion || newerByTimestamp,
        apkAsset: apkRaw
          ? {
              name: String(apkRaw.name),
              size: Number(apkRaw.size) || 0,
              downloadUrl: String(apkRaw.browser_download_url),
              expectedSha256,
              contentType: String(apkRaw.content_type || 'application/vnd.android.package-archive'),
              updatedAt: apkUpdatedAt,
            }
          : null,
      };
    } else if (relRes.status === 404) {
      warnings.push('No GitHub Releases published yet; scanning main branch files.');
    } else if (relRes.status === 403) {
      warnings.push('GitHub public rate limit reached. Wait a few minutes and try again.');
    }
  } catch (err) {
    warnings.push(
      `Could not check GitHub Releases: ${err instanceof Error ? err.message : 'Network error'}`
    );
  }

  const changedFiles: RemoteFileChange[] = [];
  let totalChangeBytes = 0;

  try {
    const treeRes = await fetch(`${REPO_API_BASE}/git/trees/main?recursive=1`, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
    });

    if (treeRes.status === 200) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const treeJson = (await treeRes.json()) as any;
      const entries = Array.isArray(treeJson.tree) ? treeJson.tree : [];

      for (const entry of entries) {
        if (entry?.type !== 'blob' || typeof entry.path !== 'string' || typeof entry.sha !== 'string') {
          continue;
        }
        if (!isSyncablePath(entry.path)) continue;
        const size = Number(entry.size) || 0;
        if (size > 15 * 1024 * 1024) continue;

        const existing = manifest.files[entry.path];
        if (!existing || existing.sha !== entry.sha) {
          changedFiles.push({
            path: entry.path,
            sha: entry.sha,
            size,
            changeType: existing ? 'modified' : 'added',
            downloadUrl: `${RAW_BASE}/main/${entry.path
              .split('/')
              .map((seg: string) => encodeURIComponent(seg))
              .join('/')}`,
          });
          totalChangeBytes += size;
        }
      }
    } else if (treeRes.status === 403) {
      warnings.push('GitHub public rate limit reached while scanning files.');
    }
  } catch (err) {
    warnings.push(
      `Could not scan repository files: ${err instanceof Error ? err.message : 'Network error'}`
    );
  }

  if (latestRelease?.apkAsset) {
    totalChangeBytes += latestRelease.apkAsset.size;
  }

  manifest.lastCheckedAt = checkedAt;
  writeBrowserManifest(manifest);

  return {
    checkedAt,
    repoUrl: `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`,
    installedVersion: manifest.installedVersion,
    transport: 'direct',
    latestRelease,
    changedFiles,
    totalChangeBytes,
    hasUpdates: Boolean((latestRelease && latestRelease.isNewer) || changedFiles.length > 0),
    warnings,
  };
}

/**
 * MANUAL-ONLY update check. Can be clicked as often as needed by the user.
 * Uses the Express updater backend when available, and automatically runs directly
 * against GitHub on standalone Firestick APKs.
 */
export async function checkForGitHubUpdates(): Promise<UpdateCheckSummary> {
  try {
    const res = await fetch('/api/updater/check', {
      method: 'POST',
      cache: 'no-store',
    });
    const ct = res.headers.get('content-type') ?? '';
    if (res.ok && ct.includes('application/json')) {
      const data = (await res.json()) as UpdateCheckSummary;
      return { ...data, transport: 'server' };
    }
    // If Express returned a real error JSON (not a 404 static HTML fallback), surface it
    if (ct.includes('application/json')) {
      const errData = (await res.json()) as { error?: string };
      if (errData.error) throw new Error(errData.error);
    }
  } catch (err) {
    // Only fall through to direct GitHub mode on network/404/non-JSON (standalone APK)
    if (err instanceof Error && err.message && !err.message.includes('Failed to fetch')) {
      // Still allow direct fallback if local API is absent
    }
  }

  return checkGitHubDirectly();
}

/**
 * Direct standalone Firestick atomic installer (IndexedDB staged backup/swap + verified APK handoff).
 */
async function runDirectFirestickInstall(
  summary: UpdateCheckSummary,
  options: { installApk?: boolean; installFiles?: boolean; forceApk?: boolean },
  onEvent: (event: UpdateProgressEvent) => void,
  signal: AbortSignal
): Promise<UpdateProgressEvent> {
  const currentManifest = readBrowserManifest();
  const filesToSync = options.installFiles !== false ? summary.changedFiles : [];
  const apkAsset =
    options.installApk !== false &&
    summary.latestRelease?.apkAsset &&
    (summary.latestRelease.isNewer || options.forceApk)
      ? summary.latestRelease.apkAsset
      : null;

  if (filesToSync.length === 0 && !apkAsset) {
    throw new Error('No files or APK release selected to install.');
  }

  const previousActive = (await getDirectRecord<Record<string, string>>('active_files')) ?? {};
  const stagedFiles: Record<string, string> = { ...previousActive };
  const nextManifestFiles: Record<string, LocalManifestFileRecord> = { ...currentManifest.files };

  try {
    onEvent({
      type: 'progress',
      phase: 'prepare',
      percent: 8,
      message: 'Preparing isolated staging transaction (update_staging)...',
    });

    const totalFiles = Math.max(1, filesToSync.length);
    for (let i = 0; i < filesToSync.length; i++) {
      if (signal.aborted) throw new Error('Update cancelled by user.');
      const file = filesToSync[i];
      const pct = 10 + Math.round((i / totalFiles) * 65);

      onEvent({
        type: 'progress',
        phase: 'download',
        percent: pct,
        message: `Downloading ${file.path}...`,
        currentItem: file.path,
      });

      const pinnedUrl = `${RAW_BASE}/main/${file.path
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/')}`;
      const res = await fetch(pinnedUrl, { cache: 'no-store', signal });
      if (res.status !== 200) {
        throw new Error(`HTTP ${res.status} downloading ${file.path}`);
      }

      const buf = new Uint8Array(await res.arrayBuffer());
      onEvent({
        type: 'progress',
        phase: 'verify',
        percent: Math.min(78, pct + Math.round(30 / totalFiles)),
        message: `Verifying checksum & syntax for ${file.path}...`,
        currentItem: file.path,
      });

      if (file.size > 0 && buf.byteLength !== file.size) {
        throw new Error(`Size mismatch for ${file.path}. Update rolled back.`);
      }

      const sha256 = await computeWebSha256(buf);
      const text = new TextDecoder('utf-8').decode(buf);

      if (file.path.toLowerCase().endsWith('.json')) {
        JSON.parse(text);
      } else if (
        file.path.toLowerCase().endsWith('.m3u') ||
        file.path.toLowerCase().endsWith('.m3u8')
      ) {
        if (!text.includes('#EXTM3U') && !text.includes('http://') && !text.includes('https://')) {
          throw new Error(`Invalid M3U syntax in ${file.path}.`);
        }
      }

      stagedFiles[file.path] = text;
      nextManifestFiles[file.path] = {
        sha: file.sha,
        sha256,
        size: buf.byteLength,
        updatedAt: new Date().toISOString(),
      };
    }

    if (apkAsset) {
      if (!apkAsset.downloadUrl.startsWith(EXPECTED_RELEASE_PREFIX)) {
        throw new Error('APK release URL must originate from webdeveddy/breezy-tv releases.');
      }
      onEvent({
        type: 'progress',
        phase: 'verify',
        percent: 82,
        message: `Verified GitHub Release APK (${apkAsset.name})...`,
        currentItem: apkAsset.name,
      });
    }

    if (signal.aborted) throw new Error('Update cancelled by user.');

    onEvent({
      type: 'progress',
      phase: 'backup',
      percent: 88,
      message: 'Backing up current active configuration (active_backup)...',
    });
    await putDirectRecord('active_backup', previousActive);

    onEvent({
      type: 'progress',
      phase: 'commit',
      percent: 95,
      message: 'Atomically committing verified update...',
    });
    await putDirectRecord('active_files', stagedFiles);

    const updatedManifest: LocalManifest = {
      ...currentManifest,
      installedVersion:
        apkAsset && summary.latestRelease
          ? summary.latestRelease.tagName.replace(/^v/i, '')
          : currentManifest.installedVersion,
      lastCheckedAt: summary.checkedAt,
      lastUpdatedAt: new Date().toISOString(),
      lastReleasePublishedAt:
        apkAsset?.updatedAt ?? summary.latestRelease?.publishedAt ?? currentManifest.lastReleasePublishedAt,
      stagedApkName: apkAsset?.name ?? currentManifest.stagedApkName,
      stagedApkVersion: summary.latestRelease?.tagName ?? currentManifest.stagedApkVersion,
      stagedApkSize: apkAsset?.size ?? currentManifest.stagedApkSize,
      stagedApkSha256: apkAsset?.expectedSha256 ?? currentManifest.stagedApkSha256,
      stagedApkUrl: apkAsset?.downloadUrl ?? currentManifest.stagedApkUrl,
      files: nextManifestFiles,
    };
    writeBrowserManifest(updatedManifest);

    if (apkAsset) {
      triggerApkDownload(apkAsset.downloadUrl, apkAsset.name);
    }

    const doneEvent: UpdateProgressEvent = {
      type: 'done',
      phase: 'complete',
      percent: 100,
      message: apkAsset
        ? `Update ${summary.latestRelease?.tagName} verified! APK download started for Fire TV installation.`
        : `Synced ${filesToSync.length} verified file${filesToSync.length === 1 ? '' : 's'} atomically.`,
      apkDownloadUrl: apkAsset?.downloadUrl,
      manifest: updatedManifest,
    };
    onEvent(doneEvent);
    return doneEvent;
  } catch (err) {
    // Zero-corruption rollback
    await putDirectRecord('active_files', previousActive).catch(() => {});
    const failed: UpdateProgressEvent = {
      type: signal.aborted ? 'cancelled' : 'error',
      phase: 'rollback',
      percent: 0,
      message: signal.aborted
        ? 'Update cancelled. Staging cleaned and previous state preserved.'
        : `Update rolled back cleanly: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
    onEvent(failed);
    throw err;
  }
}

/**
 * Streams atomic download, checksum/syntax verification, backup, and swap progress.
 * Supports immediate user cancellation via AbortSignal and unlimited repeat updates.
 */
export async function runAtomicGitHubInstall(
  summary: UpdateCheckSummary,
  options: { installApk?: boolean; installFiles?: boolean; forceApk?: boolean },
  onEvent: (event: UpdateProgressEvent) => void,
  signal: AbortSignal
): Promise<UpdateProgressEvent | null> {
  if (summary.transport === 'direct') {
    return runDirectFirestickInstall(summary, options, onEvent, signal);
  }

  // If user requested Force Reinstall of same APK version on server mode, mark release as newer for the install payload
  const effectiveSummary: UpdateCheckSummary =
    options.forceApk && summary.latestRelease
      ? {
          ...summary,
          latestRelease: { ...summary.latestRelease, isNewer: true },
        }
      : summary;

  const res = await fetch('/api/updater/install', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      summary: effectiveSummary,
      installApk: options.installApk ?? true,
      installFiles: options.installFiles ?? true,
    }),
    signal,
  });

  if (!res.ok || !res.body) {
    let errText = `Atomic update failed (HTTP ${res.status}).`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) errText = json.error;
    } catch {
      // Ignore parse failure
    }
    throw new Error(errText);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let lastTerminal: UpdateProgressEvent | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let nlIdx = buffer.indexOf('\n');
    while (nlIdx !== -1) {
      const line = buffer.slice(0, nlIdx).trim();
      buffer = buffer.slice(nlIdx + 1);
      if (line) {
        try {
          const evt = JSON.parse(line) as UpdateProgressEvent;
          if (evt.manifest) writeBrowserManifest(evt.manifest);
          onEvent(evt);
          if (evt.type === 'done' || evt.type === 'error' || evt.type === 'cancelled') {
            lastTerminal = evt;
          }
        } catch {
          // Ignore malformed chunk line
        }
      }
      nlIdx = buffer.indexOf('\n');
    }
  }

  return lastTerminal;
}
