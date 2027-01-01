import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileCode2,
  GitBranch,
  HardDrive,
  Package,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  checkForGitHubUpdates,
  fetchLocalUpdaterStatus,
  formatByteSize,
  runAtomicGitHubInstall,
  triggerApkDownload,
  type LocalManifest,
  type UpdateCheckSummary,
  type UpdateProgressEvent,
} from '../services/githubUpdaterClient';
import {
  clearImageAndEpgCaches,
  measureAppCacheUsage,
  type AppCacheFootprint,
} from '../services/storageCacheManager';

interface UpdatesSettingsPanelProps {
  /** Only set true when user explicitly clicked "Check for Updates" from Settings -> General */
  triggerManualCheckNonce?: number;
  onUpdateCommitted?: (message: string) => void;
  onCacheCleared?: () => void;
}

export function UpdatesSettingsPanel({
  triggerManualCheckNonce = 0,
  onUpdateCommitted,
  onCacheCleared,
}: UpdatesSettingsPanelProps) {
  const [manifest, setManifest] = useState<LocalManifest | null>(null);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [summary, setSummary] = useState<UpdateCheckSummary | null>(null);
  const [progress, setProgress] = useState<UpdateProgressEvent | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cacheFootprint, setCacheFootprint] = useState<AppCacheFootprint | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheJustCleared, setCacheJustCleared] = useState(false);

  const installAbortRef = useRef<AbortController | null>(null);
  const lastHandledNonceRef = useRef<number>(0);

  // Read local_manifest.json ONLY on open — NEVER contacts GitHub automatically
  useEffect(() => {
    let active = true;
    fetchLocalUpdaterStatus()
      .then((m) => {
        if (active) setManifest(m);
      })
      .catch(() => {
        // Non-fatal if manifest hasn't been created yet
      });
    measureAppCacheUsage()
      .then((footprint) => {
        if (active) setCacheFootprint(footprint);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleClearImageAndEpgCache = useCallback(async () => {
    setClearingCache(true);
    setCacheJustCleared(false);
    try {
      const next = await clearImageAndEpgCaches();
      setCacheFootprint(next);
      setCacheJustCleared(true);
      onCacheCleared?.();
    } finally {
      setClearingCache(false);
    }
  }, [onCacheCleared]);

  const handleManualCheck = useCallback(async () => {
    setChecking(true);
    setErrorMessage(null);
    setProgress(null);
    try {
      const result = await checkForGitHubUpdates();
      setSummary(result);
      const refreshed = await fetchLocalUpdaterStatus();
      setManifest(refreshed);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to check GitHub for updates right now. Your installed app was not changed.'
      );
    } finally {
      setChecking(false);
    }
  }, []);

  // Only triggers when user explicitly pressed the "Check for Updates" button from Settings -> General
  useEffect(() => {
    if (
      triggerManualCheckNonce > 0 &&
      triggerManualCheckNonce !== lastHandledNonceRef.current
    ) {
      lastHandledNonceRef.current = triggerManualCheckNonce;
      void handleManualCheck();
    }
  }, [handleManualCheck, triggerManualCheckNonce]);

  const handleInstallUpdate = async (forceApk = false) => {
    if (!summary) return;
    setInstalling(true);
    setErrorMessage(null);
    setProgress({
      type: 'progress',
      phase: 'prepare',
      percent: 2,
      message: 'Starting atomic update pipeline...',
    });

    const controller = new AbortController();
    installAbortRef.current = controller;

    try {
      const terminal = await runAtomicGitHubInstall(
        summary,
        { installApk: true, installFiles: true, forceApk },
        (evt) => {
          setProgress(evt);
          if (evt.manifest) {
            setManifest(evt.manifest);
          }
        },
        controller.signal
      );

      if (terminal?.type === 'done') {
        setSummary(null);
        onUpdateCommitted?.(terminal.message);
      } else if (terminal?.type === 'error') {
        setErrorMessage(terminal.message);
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setProgress({
          type: 'cancelled',
          phase: 'rollback',
          percent: 0,
          message: 'Update cancelled cleanly. Staging directory removed and app untouched.',
        });
      } else {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Update failed and rolled back cleanly without changing your app.'
        );
      }
    } finally {
      installAbortRef.current = null;
      setInstalling(false);
    }
  };

  const handleCancelInstall = () => {
    installAbortRef.current?.abort();
  };

  const syncedFileCount = manifest ? Object.keys(manifest.files).length : 0;
  const apkInstallHref =
    manifest?.stagedApkUrl ||
    '/api/updater/staged-apk';

  return (
    <div className="flex flex-col gap-7">
      {/* Manual-Only GitHub Updater Header Card */}
      <section
        aria-label="GitHub Atomic Updater Status"
        className="flex flex-col justify-between gap-5 rounded-2xl border border-outline bg-surface-container p-6 sm:flex-row sm:items-center lg:p-7"
      >
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <GitBranch className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2 className="font-headline text-[24px] font-bold text-on-surface">
              GitHub Atomic Updater
            </h2>
            <span className="font-label text-xs font-semibold text-accent-teal">
              · Manual Only
            </span>
          </div>
          <p className="font-body text-base text-on-surface-variant tabular-nums">
            Repository: <span className="font-semibold text-on-surface">webdeveddy/breezy-tv</span> ·
            Installed v{manifest?.installedVersion ?? '4.2.0'} · {syncedFileCount} synced files
          </p>
          <p className="font-body text-xs text-on-surface-variant">
            Click Check GitHub for Updates as often as needed—never polls automatically in the background.
            {manifest?.lastCheckedAt
              ? ` Last checked ${new Date(manifest.lastCheckedAt).toLocaleString()}.`
              : ' Ready for your first manual check.'}
          </p>
        </div>

        <button
          type="button"
          data-default-focus="true"
          onClick={handleManualCheck}
          disabled={checking || installing}
          className="inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full bg-primary px-7 py-3.5 font-body text-lg font-semibold text-on-primary shadow-xl transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 disabled:opacity-60 whitespace-nowrap"
        >
          <RefreshCw className={`h-5 w-5 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{checking ? 'Scanning Repo...' : 'Check GitHub for Updates'}</span>
        </button>
      </section>

      {/* Error / Rollback Banner */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3.5 rounded-2xl border border-live/70 bg-live/10 p-5"
        >
          <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-live" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <span className="font-headline text-lg font-semibold text-on-surface">
              Update Aborted — Zero-Corruption Rollback Verified
            </span>
            <p className="font-body text-base text-on-surface-variant">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Real-Time Staging / Verification / Atomic Commit Progress */}
      {(installing || progress) && (
        <section
          aria-live="polite"
          aria-label="Update Progress"
          className="flex flex-col gap-4 rounded-2xl border border-primary/60 bg-surface-container p-6 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {progress?.type === 'done' ? (
                <CheckCircle2 className="h-6 w-6 text-primary" aria-hidden="true" />
              ) : progress?.type === 'cancelled' || progress?.type === 'error' ? (
                <XCircle className="h-6 w-6 text-live" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-6 w-6 text-primary" aria-hidden="true" />
              )}
              <span className="font-headline text-xl font-semibold text-on-surface">
                {progress?.message ?? 'Staging verified update...'}
              </span>
            </div>

            <span className="font-label text-base font-bold text-primary tabular-nums">
              {progress?.percent ?? 0}%
            </span>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-container-high">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-200"
              style={{ width: `${progress?.percent ?? 0}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-body text-sm text-on-surface-variant">
              Phase: <strong className="text-on-surface uppercase">{progress?.phase ?? 'prepare'}</strong>
              {progress?.currentItem ? ` · ${progress.currentItem}` : ''}
            </span>

            {installing ? (
              <button
                type="button"
                onClick={handleCancelInstall}
                className="cursor-pointer rounded-full border border-live bg-surface-container-low px-5 py-2 font-label text-sm font-semibold text-on-surface hover:bg-live hover:text-on-live focus:outline-none focus-visible:ring-2 focus-visible:ring-live"
              >
                Cancel &amp; Rollback
              </button>
            ) : (
              <button
                type="button"
                onClick={handleManualCheck}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-outline bg-surface-container-low px-5 py-2 font-label text-sm font-semibold text-primary hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Check Again</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* 10-Foot Update Summary Review Screen */}
      {summary && (
        <section
          aria-label="Available Update Summary"
          className="flex flex-col gap-5 rounded-2xl border-2 border-primary/70 bg-surface-container p-6 shadow-2xl lg:p-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h3 className="font-headline text-[24px] font-bold text-on-surface">
                {summary.hasUpdates ? 'Verified Updates Available' : 'Latest Build Verified'}
              </h3>
              <p className="font-body text-base text-on-surface-variant">
                {summary.hasUpdates
                  ? `Review changes below before staging into update_staging/ (${formatByteSize(summary.totalChangeBytes)} total).`
                  : 'You are on the latest version. You can still reinstall the latest APK or re-check anytime.'}
              </p>
            </div>
            <span className="rounded-full border border-outline bg-surface-container-high px-4 py-1.5 font-label text-sm font-semibold text-primary tabular-nums">
              {summary.changedFiles.length} file{summary.changedFiles.length === 1 ? '' : 's'} ·{' '}
              {summary.latestRelease ? summary.latestRelease.tagName : `v${summary.installedVersion}`}
            </span>
          </div>

          {summary.warnings.length > 0 && (
            <div className="flex flex-col gap-1 rounded-xl border border-outline bg-surface-container-low p-4 font-body text-sm text-on-surface-variant">
              {summary.warnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          )}

          {/* Compiled APK Release Details */}
          {summary.latestRelease && (
            <div className="flex flex-col gap-3 rounded-2xl border border-outline bg-surface-container-low p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Package className="h-5 w-5 text-primary" aria-hidden="true" />
                  <span className="font-headline text-xl font-semibold text-on-surface">
                    Release {summary.latestRelease.tagName}
                    {summary.latestRelease.isNewer ? ' (New Version)' : ' (Current Release)'}
                  </span>
                </div>
                {summary.latestRelease.apkAsset && (
                  <span className="font-label text-sm font-semibold text-primary tabular-nums">
                    {summary.latestRelease.apkAsset.name} ·{' '}
                    {formatByteSize(summary.latestRelease.apkAsset.size)}
                  </span>
                )}
              </div>
              <p className="whitespace-pre-line font-body text-sm leading-relaxed text-on-surface-variant">
                {summary.latestRelease.releaseNotes}
              </p>
            </div>
          )}

          {/* Changed Repository Files List */}
          {summary.changedFiles.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <span className="font-label text-sm font-semibold text-on-surface-variant uppercase">
                Repository Files to Sync ({summary.changedFiles.length})
              </span>
              <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {summary.changedFiles.map((file) => (
                  <div
                    key={file.path}
                    className="flex items-center justify-between gap-3 rounded-xl border border-outline bg-surface-container-low px-4 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FileCode2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <span className="truncate font-body text-sm font-medium text-on-surface">
                        {file.path}
                      </span>
                    </div>
                    <span className="shrink-0 font-label text-xs font-semibold text-primary tabular-nums">
                      {file.changeType === 'added' ? 'NEW' : 'MOD'} · {formatByteSize(file.size)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Explicit Install / Reinstall / Cancel D-Pad Buttons */}
          <div className="flex flex-wrap items-center gap-3.5 pt-2">
            {summary.hasUpdates ? (
              <button
                type="button"
                disabled={installing}
                onClick={() => handleInstallUpdate(false)}
                className="inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-primary px-7 py-3 font-body text-lg font-semibold text-on-primary shadow-xl transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 disabled:opacity-60"
              >
                <Download className="h-5 w-5" aria-hidden="true" />
                <span>Install Update</span>
              </button>
            ) : summary.latestRelease?.apkAsset ? (
              <button
                type="button"
                disabled={installing}
                onClick={() => handleInstallUpdate(true)}
                className="inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-primary px-7 py-3 font-body text-lg font-semibold text-on-primary shadow-xl transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 disabled:opacity-60"
              >
                <Download className="h-5 w-5" aria-hidden="true" />
                <span>Reinstall Latest APK ({summary.latestRelease.tagName})</span>
              </button>
            ) : null}

            <button
              type="button"
              disabled={checking || installing}
              onClick={handleManualCheck}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-outline bg-surface-container-low px-6 py-3 font-body text-lg font-semibold text-on-surface hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
            >
              <RefreshCw className={`h-5 w-5 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Check Again</span>
            </button>

            <button
              type="button"
              disabled={installing}
              onClick={() => setSummary(null)}
              className="cursor-pointer rounded-full border border-outline bg-surface-container-low px-7 py-3 font-body text-lg font-semibold text-on-surface-variant hover:border-primary hover:text-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      {/* Verified Staged Fire TV APK Installer Handoff */}
      {manifest?.stagedApkName && (
        <section
          aria-label="Verified Staged APK"
          className="flex flex-col justify-between gap-4 rounded-2xl border border-primary/50 bg-surface-container-low p-6 sm:flex-row sm:items-center"
        >
          <div className="flex flex-col gap-1">
            <span className="font-headline text-xl font-semibold text-on-surface">
              Verified APK Ready: {manifest.stagedApkName} ({manifest.stagedApkVersion})
            </span>
            <span className="font-body text-sm text-on-surface-variant tabular-nums">
              Size: {formatByteSize(manifest.stagedApkSize ?? 0)}
              {manifest.stagedApkSha256
                ? ` · SHA-256: ${manifest.stagedApkSha256.slice(0, 16)}...`
                : ''}
            </span>
            <span className="font-body text-xs text-on-surface-variant">
              On Fire TV Stick: allow Install Unknown Apps (REQUEST_INSTALL_PACKAGES) under Settings → My Fire TV → Developer Options to install directly.
            </span>
          </div>
          <button
            type="button"
            onClick={() => triggerApkDownload(apkInstallHref, manifest.stagedApkName || 'breezy-tv.apk')}
            className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full bg-primary px-6 py-3 font-label text-base font-semibold text-on-primary shadow-lg transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 whitespace-nowrap"
          >
            <Download className="h-5 w-5" aria-hidden="true" />
            <span>Install Verified APK</span>
          </button>
        </section>
      )}

      {/* Firestick Storage & Disk Cache Cap Manager */}
      <section
        aria-label="Storage and Cache Management"
        className="flex flex-col justify-between gap-5 rounded-2xl border border-outline bg-surface-container p-6 sm:flex-row sm:items-center lg:p-7"
      >
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <HardDrive className="h-5 w-5 text-primary" aria-hidden="true" />
            <h3 className="font-headline text-[22px] font-bold text-on-surface">
              Storage &amp; Disk Cache
            </h3>
            <span className="rounded-full border border-primary/40 bg-primary/15 px-3 py-0.5 font-label text-xs font-bold text-primary tabular-nums">
              Cache: {cacheFootprint ? cacheFootprint.formattedTotal : 'Measuring...'}
            </span>
          </div>
          <p className="font-body text-sm text-on-surface-variant tabular-nums">
            Channel Logo LRU Cap: <strong className="text-on-surface">25 MB</strong> · EPG
            Auto-Purge: <strong className="text-on-surface">Expired &gt; 2 hours</strong>
            {cacheFootprint
              ? ` · Images ${cacheFootprint.formattedImageCache} · Guide ${cacheFootprint.formattedEpgCache}`
              : ''}
          </p>
          <p className="font-body text-xs text-on-surface-variant">
            Clears cached channel logos and guide data to reclaim Firestick storage without removing your settings or custom servers.
          </p>
        </div>

        <button
          type="button"
          disabled={clearingCache}
          onClick={handleClearImageAndEpgCache}
          className="inline-flex min-h-[48px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border border-outline bg-surface-container-low px-6 py-3 font-label text-sm font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none disabled:opacity-60 sm:text-base whitespace-nowrap"
        >
          {cacheJustCleared ? (
            <CheckCircle2 className="h-4 w-4 text-accent-teal" aria-hidden="true" />
          ) : (
            <Trash2 className="h-4 w-4 text-primary" aria-hidden="true" />
          )}
          <span>
            {clearingCache
              ? 'Clearing Cache...'
              : cacheJustCleared
                ? `Cleared (Cache: ${cacheFootprint?.formattedTotal ?? '0.0 MB'})`
                : `Clear Image & EPG Cache (${cacheFootprint ? cacheFootprint.formattedTotal : '0.0 MB'})`}
          </span>
        </button>
      </section>
    </div>
  );
}
