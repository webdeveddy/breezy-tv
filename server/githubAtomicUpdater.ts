import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  APP_VERSION,
  GITHUB_REPO_NAME,
  GITHUB_REPO_OWNER,
} from '../src/data/defaultSources.ts';

const UPDATER_ROOT = path.resolve(process.cwd(), 'data', 'updater');
const STAGING_DIR = path.join(UPDATER_ROOT, 'update_staging');
const ACTIVE_DIR = path.join(UPDATER_ROOT, 'active');
const BACKUP_DIR = path.join(UPDATER_ROOT, 'active_backup');
const MANIFEST_PATH = path.join(UPDATER_ROOT, 'local_manifest.json');

const REPO_API_BASE = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`;
const RAW_BASE = `https://raw.githubusercontent.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`;

// Syncable repo assets (configs, playlists, UI assets, metadata)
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

const MAX_SYNC_FILE_BYTES = 20 * 1024 * 1024;
const MAX_APK_BYTES = 250 * 1024 * 1024;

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

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': `BreezyTV-Updater/${APP_VERSION}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

function normalizeSemver(tag: string): [number, number, number] {
  const cleaned = tag.trim().replace(/^v/i, '').split('-')[0];
  const parts = cleaned.split('.').map((p) => parseInt(p, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function isRemoteVersionNewer(remoteTag: string, currentVersion: string): boolean {
  const [rMaj, rMin, rPat] = normalizeSemver(remoteTag);
  const [cMaj, cMin, cPat] = normalizeSemver(currentVersion);
  if (rMaj !== cMaj) return rMaj > cMaj;
  if (rMin !== cMin) return rMin > cMin;
  return rPat > cPat;
}

/**
 * Ensures any relative repo path resolves strictly inside baseDir (blocks path traversal).
 */
function resolveConfinedPath(baseDir: string, relativeRepoPath: string): string {
  if (!relativeRepoPath || relativeRepoPath.includes('\0') || path.isAbsolute(relativeRepoPath)) {
    throw new Error(`Invalid repository file path: "${relativeRepoPath}"`);
  }
  const normalized = path.posix.normalize(relativeRepoPath).replace(/^\/+/, '');
  if (normalized.startsWith('..') || normalized.includes('/../')) {
    throw new Error(`Path traversal rejected: "${relativeRepoPath}"`);
  }
  const resolvedBase = path.resolve(baseDir);
  const target = path.resolve(resolvedBase, normalized);
  if (!target.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Resolved path escapes staging boundary: "${relativeRepoPath}"`);
  }
  return target;
}

function computeGitBlobSha1(buffer: Buffer): string {
  const header = Buffer.from(`blob ${buffer.length}\0`, 'utf8');
  return crypto.createHash('sha1').update(header).update(buffer).digest('hex');
}

function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function isSyncableRepoPath(relPath: string): boolean {
  if (relPath.startsWith('.git/') || relPath.startsWith('node_modules/')) return false;
  const ext = path.posix.extname(relPath).toLowerCase();
  return SYNCABLE_EXTENSIONS.has(ext);
}

/**
 * Strict syntax & magic-byte validation prior to atomic commit.
 */
function verifyDownloadedIntegrity(
  relPath: string,
  buffer: Buffer,
  expectedSize?: number,
  expectedGitBlobSha?: string,
  expectedSha256?: string | null
): { sha256: string } {
  if (expectedSize !== undefined && expectedSize > 0 && buffer.length !== expectedSize) {
    throw new Error(
      `Size mismatch for ${relPath}: expected ${expectedSize} bytes, received ${buffer.length} bytes.`
    );
  }

  const sha256 = computeSha256(buffer);
  if (expectedSha256) {
    const cleanExpected = expectedSha256.replace(/^sha256:/i, '').trim().toLowerCase();
    if (cleanExpected && sha256 !== cleanExpected) {
      throw new Error(`SHA-256 checksum mismatch for ${relPath}. Update aborted.`);
    }
  }

  if (expectedGitBlobSha) {
    const actualBlobSha = computeGitBlobSha1(buffer);
    if (actualBlobSha !== expectedGitBlobSha.toLowerCase()) {
      throw new Error(`Git blob integrity check failed for ${relPath}. Update aborted.`);
    }
  }

  const ext = path.posix.extname(relPath).toLowerCase();
  if (ext === '.json') {
    try {
      JSON.parse(buffer.toString('utf8'));
    } catch {
      throw new Error(`Invalid JSON syntax in ${relPath}. Update aborted.`);
    }
  } else if (ext === '.m3u' || ext === '.m3u8') {
    const text = buffer.toString('utf8').trim();
    if (!text.includes('#EXTM3U') && !text.includes('http://') && !text.includes('https://')) {
      throw new Error(`Invalid M3U playlist syntax in ${relPath}. Update aborted.`);
    }
  } else if (ext === '.apk') {
    // APK is a signed ZIP archive starting with PK\x03\x04
    if (
      buffer.length < 64 ||
      buffer[0] !== 0x50 ||
      buffer[1] !== 0x4b ||
      buffer[2] !== 0x03 ||
      buffer[3] !== 0x04
    ) {
      throw new Error(`Downloaded APK "${relPath}" failed ZIP/APK package signature header verification.`);
    }
  }

  return { sha256 };
}

async function ensureUpdaterDirs(): Promise<void> {
  await fs.mkdir(UPDATER_ROOT, { recursive: true });
  await fs.mkdir(ACTIVE_DIR, { recursive: true });
}

export async function readLocalManifest(): Promise<LocalManifest> {
  await ensureUpdaterDirs();
  try {
    const raw = await fs.readFile(MANIFEST_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalManifest>;
    return {
      repo: `${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`,
      installedVersion: parsed.installedVersion || APP_VERSION,
      branch: parsed.branch || 'main',
      lastCheckedAt: parsed.lastCheckedAt ?? null,
      lastUpdatedAt: parsed.lastUpdatedAt ?? null,
      stagedApkName: parsed.stagedApkName ?? null,
      stagedApkVersion: parsed.stagedApkVersion ?? null,
      stagedApkSha256: parsed.stagedApkSha256 ?? null,
      stagedApkSize: parsed.stagedApkSize ?? null,
      files: parsed.files && typeof parsed.files === 'object' ? parsed.files : {},
    };
  } catch {
    return {
      repo: `${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`,
      installedVersion: APP_VERSION,
      branch: 'main',
      lastCheckedAt: null,
      lastUpdatedAt: null,
      stagedApkName: null,
      stagedApkVersion: null,
      stagedApkSha256: null,
      stagedApkSize: null,
      files: {},
    };
  }
}

async function writeLocalManifestAtomic(manifest: LocalManifest): Promise<void> {
  await ensureUpdaterDirs();
  const tmpPath = path.join(UPDATER_ROOT, `local_manifest.${Date.now()}.tmp`);
  await fs.writeFile(tmpPath, JSON.stringify(manifest, null, 2), 'utf8');
  await fs.rename(tmpPath, MANIFEST_PATH);
}

/**
 * MANUAL-ONLY repository & release scanner.
 * Never invoked automatically; runs only when triggered by user from Settings -> Updates.
 */
export async function checkGitHubForUpdates(): Promise<UpdateCheckSummary> {
  const manifest = await readLocalManifest();
  const checkedAt = new Date().toISOString();
  const warnings: string[] = [];

  // 1. Scan latest GitHub Release (APK / version tag)
  let latestRelease: UpdateCheckSummary['latestRelease'] = null;
  try {
    const relRes = await fetch(`${REPO_API_BASE}/releases/latest`, {
      headers: githubHeaders(),
      signal: AbortSignal.timeout(12000),
    });

    if (relRes.status === 200) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rel = (await relRes.json()) as any;
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const apkRaw = assets.find((a: any) =>
        typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.apk')
      );

      // Look for SHA-256 digest either from GitHub's native asset digest or release notes
      let expectedSha256: string | null =
        typeof apkRaw?.digest === 'string' ? apkRaw.digest : null;
      if (!expectedSha256 && typeof rel.body === 'string') {
        const shaMatch = rel.body.match(/\b([a-f0-9]{64})\b/i);
        if (shaMatch) expectedSha256 = shaMatch[1].toLowerCase();
      }

      const tagName = String(rel.tag_name ?? 'v0.0.0');
      latestRelease = {
        tagName,
        name: String(rel.name || tagName),
        publishedAt: String(rel.published_at || checkedAt),
        releaseNotes: String(rel.body || 'No release notes provided.'),
        htmlUrl: String(rel.html_url || `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`),
        isNewer: isRemoteVersionNewer(tagName, manifest.installedVersion),
        apkAsset: apkRaw
          ? {
              name: String(apkRaw.name),
              size: Number(apkRaw.size) || 0,
              downloadUrl: String(apkRaw.browser_download_url),
              expectedSha256,
              contentType: String(apkRaw.content_type || 'application/vnd.android.package-archive'),
            }
          : null,
      };
    } else if (relRes.status === 404) {
      warnings.push('No published GitHub Releases found yet; scanning main branch files.');
    } else if (relRes.status === 403) {
      warnings.push('GitHub API rate limit reached for releases. Try again shortly or set GITHUB_TOKEN.');
    } else {
      warnings.push(`Release check returned HTTP ${relRes.status}.`);
    }
  } catch (err) {
    warnings.push(
      `Could not reach GitHub Releases: ${err instanceof Error ? err.message : 'Network error'}`
    );
  }

  // 2. Scan recursive Git tree on main branch for changed configs/playlists/assets
  const changedFiles: RemoteFileChange[] = [];
  let totalChangeBytes = 0;

  try {
    const treeRes = await fetch(`${REPO_API_BASE}/git/trees/main?recursive=1`, {
      headers: githubHeaders(),
      signal: AbortSignal.timeout(12000),
    });

    if (treeRes.status === 200) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const treeJson = (await treeRes.json()) as any;
      const entries = Array.isArray(treeJson.tree) ? treeJson.tree : [];

      for (const entry of entries) {
        if (entry?.type !== 'blob' || typeof entry.path !== 'string' || typeof entry.sha !== 'string') {
          continue;
        }
        if (!isSyncableRepoPath(entry.path)) continue;
        const size = Number(entry.size) || 0;
        if (size > MAX_SYNC_FILE_BYTES) continue;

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
      warnings.push('GitHub API rate limit reached while scanning repository tree.');
    } else {
      warnings.push(`Repository file scan returned HTTP ${treeRes.status}.`);
    }
  } catch (err) {
    warnings.push(
      `Could not scan repository tree: ${err instanceof Error ? err.message : 'Network error'}`
    );
  }

  if (latestRelease?.isNewer && latestRelease.apkAsset) {
    totalChangeBytes += latestRelease.apkAsset.size;
  }

  manifest.lastCheckedAt = checkedAt;
  await writeLocalManifestAtomic(manifest);

  const hasUpdates = Boolean(
    (latestRelease && latestRelease.isNewer) || changedFiles.length > 0
  );

  return {
    checkedAt,
    repoUrl: `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`,
    installedVersion: manifest.installedVersion,
    latestRelease,
    changedFiles,
    totalChangeBytes,
    hasUpdates,
    warnings,
  };
}

async function copyDirContents(srcDir: string, destDir: string): Promise<void> {
  await fs.mkdir(destDir, { recursive: true });
  const entries = await fs.readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      await copyDirContents(srcPath, destPath);
    } else if (entry.isFile()) {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function downloadBufferWithProgress(
  url: string,
  maxBytes: number,
  signal: AbortSignal,
  onChunk?: (receivedBytes: number) => void
): Promise<Buffer> {
  // Strictly lock downloads to official GitHub domains for webdeveddy/breezy-tv
  const parsed = new URL(url);
  const allowedHosts = new Set([
    'raw.githubusercontent.com',
    'github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'api.github.com',
  ]);
  if (parsed.protocol !== 'https:' || !allowedHosts.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Untrusted download host rejected: ${parsed.hostname}`);
  }

  const res = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    signal,
    headers: {
      'User-Agent': `BreezyTV-Updater/${APP_VERSION}`,
      ...(process.env.GITHUB_TOKEN && parsed.hostname === 'api.github.com'
        ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
        : {}),
    },
  });

  if (res.status !== 200 || !res.body) {
    throw new Error(`Download failed with HTTP ${res.status}`);
  }

  // Re-verify final redirected host is still an official GitHub domain
  const finalHost = new URL(res.url).hostname.toLowerCase();
  if (!allowedHosts.has(finalHost)) {
    await res.body.cancel().catch(() => {});
    throw new Error(`Redirect to untrusted host rejected: ${finalHost}`);
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    if (signal.aborted) {
      await reader.cancel().catch(() => {});
      throw new Error('Update cancelled by user.');
    }
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`Downloaded asset exceeded safety limit (${Math.round(maxBytes / 1024 / 1024)} MB).`);
      }
      chunks.push(value);
      onChunk?.(total);
    }
  }

  return Buffer.concat(chunks);
}

/**
 * Atomically stages, verifies, backs up, and swaps updates from webdeveddy/breezy-tv.
 * Guarantees zero-corruption rollback on any network, checksum, syntax, or user-abort error.
 */
export async function installGitHubUpdate(
  summary: UpdateCheckSummary,
  options: { installApk?: boolean; installFiles?: boolean },
  onProgress: (event: UpdateProgressEvent) => void,
  signal: AbortSignal
): Promise<LocalManifest> {
  await ensureUpdaterDirs();
  const currentManifest = await readLocalManifest();
  const filesToSync = options.installFiles !== false ? summary.changedFiles : [];
  const apkToStage =
    options.installApk !== false && summary.latestRelease?.isNewer && summary.latestRelease.apkAsset
      ? summary.latestRelease.apkAsset
      : null;

  if (filesToSync.length === 0 && !apkToStage) {
    throw new Error('No pending files or APK release selected to install.');
  }

  let swappedActive = false;

  try {
    onProgress({
      type: 'progress',
      phase: 'prepare',
      percent: 5,
      message: 'Preparing isolated staging directory (update_staging/)...',
    });

    // Clean any stale staging/backup leftovers before starting
    await fs.rm(STAGING_DIR, { recursive: true, force: true });
    await fs.rm(BACKUP_DIR, { recursive: true, force: true });
    await fs.mkdir(STAGING_DIR, { recursive: true });

    // Seed staging with existing active files so swap preserves unmodified synced assets
    await copyDirContents(ACTIVE_DIR, STAGING_DIR);

    const totalSteps = filesToSync.length + (apkToStage ? 1 : 0);
    let completedSteps = 0;
    const nextFilesMap: Record<string, LocalManifestFileRecord> = { ...currentManifest.files };
    let stagedApkName = currentManifest.stagedApkName ?? null;
    let stagedApkVersion = currentManifest.stagedApkVersion ?? null;
    let stagedApkSha256 = currentManifest.stagedApkSha256 ?? null;
    let stagedApkSize = currentManifest.stagedApkSize ?? null;

    // 1. Download & verify changed repository files into update_staging/
    for (const file of filesToSync) {
      if (signal.aborted) throw new Error('Update cancelled by user.');

      const stepStartPct = 10 + Math.round((completedSteps / totalSteps) * 65);
      onProgress({
        type: 'progress',
        phase: 'download',
        percent: stepStartPct,
        message: `Downloading ${file.path}...`,
        currentItem: file.path,
      });

      // Always reconstruct the raw GitHub URL strictly from webdeveddy/breezy-tv + validated relative path
      resolveConfinedPath(STAGING_DIR, file.path);
      const pinnedFileUrl = `${RAW_BASE}/main/${file.path
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/')}`;

      const buffer = await downloadBufferWithProgress(
        pinnedFileUrl,
        MAX_SYNC_FILE_BYTES,
        signal
      );

      onProgress({
        type: 'progress',
        phase: 'verify',
        percent: Math.min(78, stepStartPct + Math.round(32 / totalSteps)),
        message: `Verifying checksum & syntax for ${file.path}...`,
        currentItem: file.path,
      });

      const { sha256 } = verifyDownloadedIntegrity(
        file.path,
        buffer,
        file.size > 0 ? file.size : undefined,
        file.sha
      );

      const stagedTarget = resolveConfinedPath(STAGING_DIR, file.path);
      await fs.mkdir(path.dirname(stagedTarget), { recursive: true });
      await fs.writeFile(stagedTarget, buffer);

      nextFilesMap[file.path] = {
        sha: file.sha,
        sha256,
        size: buffer.length,
        updatedAt: new Date().toISOString(),
      };
      completedSteps += 1;
    }

    // 2. Download & verify compiled APK asset (if a newer release exists)
    if (apkToStage && summary.latestRelease) {
      if (signal.aborted) throw new Error('Update cancelled by user.');

      const safeApkFileName = path.basename(apkToStage.name).replace(/[^a-zA-Z0-9._-]/g, '_');
      onProgress({
        type: 'progress',
        phase: 'download',
        percent: 55,
        message: `Downloading verified APK (${safeApkFileName})...`,
        currentItem: safeApkFileName,
      });

      const expectedReleasePrefix = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/download/`;
      if (!apkToStage.downloadUrl.startsWith(expectedReleasePrefix)) {
        throw new Error(
          `APK download URL must originate from ${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME} releases.`
        );
      }

      const apkBuffer = await downloadBufferWithProgress(
        apkToStage.downloadUrl,
        MAX_APK_BYTES,
        signal,
        (received) => {
          if (apkToStage.size > 0) {
            const pct = 55 + Math.min(20, Math.round((received / apkToStage.size) * 20));
            onProgress({
              type: 'progress',
              phase: 'download',
              percent: pct,
              message: `Downloading ${safeApkFileName} (${Math.round((received / apkToStage.size) * 100)}%)...`,
              currentItem: safeApkFileName,
            });
          }
        }
      );

      onProgress({
        type: 'progress',
        phase: 'verify',
        percent: 80,
        message: `Verifying APK package integrity & SHA-256 digest...`,
        currentItem: safeApkFileName,
      });

      const { sha256 } = verifyDownloadedIntegrity(
        safeApkFileName,
        apkBuffer,
        apkToStage.size > 0 ? apkToStage.size : undefined,
        undefined,
        apkToStage.expectedSha256
      );

      const stagedApkPath = resolveConfinedPath(STAGING_DIR, path.posix.join('releases', safeApkFileName));
      await fs.mkdir(path.dirname(stagedApkPath), { recursive: true });
      await fs.writeFile(stagedApkPath, apkBuffer);

      stagedApkName = safeApkFileName;
      stagedApkVersion = summary.latestRelease.tagName;
      stagedApkSha256 = sha256;
      stagedApkSize = apkBuffer.length;
    }

    if (signal.aborted) throw new Error('Update cancelled by user.');

    // 3. Create active_backup/ and perform Atomic Swap
    onProgress({
      type: 'progress',
      phase: 'backup',
      percent: 88,
      message: 'Backing up current active directory (active_backup/)...',
    });

    await fs.rename(ACTIVE_DIR, BACKUP_DIR);
    swappedActive = true;

    onProgress({
      type: 'progress',
      phase: 'commit',
      percent: 94,
      message: 'Atomically committing verified update...',
    });

    await fs.rename(STAGING_DIR, ACTIVE_DIR);

    const updatedManifest: LocalManifest = {
      repo: `${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`,
      installedVersion:
        apkToStage && summary.latestRelease
          ? summary.latestRelease.tagName.replace(/^v/i, '')
          : currentManifest.installedVersion,
      branch: 'main',
      lastCheckedAt: summary.checkedAt,
      lastUpdatedAt: new Date().toISOString(),
      stagedApkName,
      stagedApkVersion,
      stagedApkSha256,
      stagedApkSize,
      files: nextFilesMap,
    };

    await writeLocalManifestAtomic(updatedManifest);

    // Clean backup once commit + manifest write succeeded
    await fs.rm(BACKUP_DIR, { recursive: true, force: true });

    onProgress({
      type: 'done',
      phase: 'complete',
      percent: 100,
      message: apkToStage
        ? `Update ${summary.latestRelease?.tagName} verified and ready for Fire TV installation.`
        : `Synced ${filesToSync.length} verified file${filesToSync.length === 1 ? '' : 's'} atomically.`,
      verifiedSha256: stagedApkSha256 ?? undefined,
      manifest: updatedManifest,
    });

    return updatedManifest;
  } catch (err) {
    // ZERO-CORRUPTION ROLLBACK
    const isCancelled = signal.aborted;
    onProgress({
      type: isCancelled ? 'cancelled' : 'error',
      phase: 'rollback',
      percent: 0,
      message: isCancelled
        ? 'Update cancelled. Staging cleaned and previous state preserved.'
        : `Update failed and rolled back cleanly: ${
            err instanceof Error ? err.message : 'Unknown error'
          }`,
    });

    await fs.rm(STAGING_DIR, { recursive: true, force: true }).catch(() => {});

    if (swappedActive) {
      await fs.rm(ACTIVE_DIR, { recursive: true, force: true }).catch(() => {});
      await fs.rename(BACKUP_DIR, ACTIVE_DIR).catch(() => {});
    } else {
      await fs.rm(BACKUP_DIR, { recursive: true, force: true }).catch(() => {});
    }

    throw err;
  }
}

export async function getStagedApkFilePath(): Promise<{ filePath: string; fileName: string } | null> {
  const manifest = await readLocalManifest();
  if (!manifest.stagedApkName) return null;
  const safeName = path.basename(manifest.stagedApkName);
  const target = resolveConfinedPath(ACTIVE_DIR, path.posix.join('releases', safeName));
  try {
    await fs.access(target);
    return { filePath: target, fileName: safeName };
  } catch {
    return null;
  }
}
