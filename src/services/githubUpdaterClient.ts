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
  stagedApkName?: string | null;
  stagedApkVersion?: string | null;
  stagedApkSha256?: string | null;
  stagedApkSize?: number | null;
  files: Record<string, LocalManifestFileRecord>;
}

export interface ReleaseApkAsset {
  name: string;
  size: number;
  downloadUrl: string;
  expectedSha256: string | null;
  contentType: string;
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

/**
 * Reads local_manifest.json status ONLY — never makes any outbound GitHub requests.
 */
export async function fetchLocalUpdaterStatus(): Promise<LocalManifest> {
  const res = await fetch('/api/updater/status');
  const data = (await res.json()) as { manifest?: LocalManifest; error?: string };
  if (!res.ok || !data.manifest) {
    throw new Error(data.error || 'Could not load local update manifest.');
  }
  return data.manifest;
}

/**
 * MANUAL-ONLY update check. Triggered solely when the user clicks "Check for Updates".
 */
export async function checkForGitHubUpdates(): Promise<UpdateCheckSummary> {
  const res = await fetch('/api/updater/check', { method: 'POST' });
  const data = (await res.json()) as UpdateCheckSummary & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Update check failed (HTTP ${res.status}).`);
  }
  return data;
}

/**
 * Streams atomic download, checksum/syntax verification, backup, and swap progress from the server.
 * Supports immediate user cancellation via AbortSignal.
 */
export async function runAtomicGitHubInstall(
  summary: UpdateCheckSummary,
  options: { installApk?: boolean; installFiles?: boolean },
  onEvent: (event: UpdateProgressEvent) => void,
  signal: AbortSignal
): Promise<UpdateProgressEvent | null> {
  const res = await fetch('/api/updater/install', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      summary,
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
