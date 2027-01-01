import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Tv,
  WifiOff,
  X,
} from 'lucide-react';
import {
  DEFAULT_EPG_FEEDS,
  DEFAULT_SOURCES_REGISTRY,
  type CustomPlaylistSource,
  type PlaylistSourceKind,
} from '../data/defaultSources';
import {
  createCustomSource,
  updateCustomSource,
  type EpgFeedStatus,
  type SourceLoadStatus,
  type SourceRegistryConfig,
} from '../services/sourceRegistry';
import {
  findDuplicateServer,
  normalizeMacAddress,
  verifyAndSyncAllServers,
  verifyServerUrl,
  type ServerSyncReport,
  type ServerVerificationBadge,
  type ServerVerificationRecord,
  type ServerVerificationResult,
} from '../services/serverSyncManager';

interface SourcesSettingsPanelProps {
  config: SourceRegistryConfig;
  sourceStatuses: Record<string, SourceLoadStatus>;
  epgFeedStatuses: EpgFeedStatus[];
  isSyncingPlaylists: boolean;
  isSyncingEpg: boolean;
  totalLiveChannels: number;
  epgMatchedCount: number;
  hiddenDeadCount: number;
  duplicateMergedCount: number;
  onToggleDefaultSource: (sourceId: string) => void;
  onToggleEpgFeed: (feedId: string) => void;
  onAddCustomSource: (source: CustomPlaylistSource) => void;
  onUpdateCustomSource: (source: CustomPlaylistSource) => void;
  onToggleCustomSource: (sourceId: string) => void;
  onRemoveCustomSource: (sourceId: string) => void;
  onDisableOfflineSources?: (offlineIds: string[]) => void;
  onToggleShowDead: () => void;
  onResetDeadStreams: () => void;
  onRefreshAll: () => void;
}

function VerificationBadgePill({ record }: { record?: ServerVerificationRecord }) {
  if (!record) return null;

  if (record.badge === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 font-label text-[11px] font-semibold text-emerald-300 whitespace-nowrap">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        <span>Verified</span>
      </span>
    );
  }

  const label = record.badge === 'invalid_playlist' ? 'Invalid Playlist' : 'Unreachable';
  return (
    <span
      title={record.reason}
      className="inline-flex items-center gap-1 rounded-full border border-live/50 bg-live/15 px-2.5 py-0.5 font-label text-[11px] font-semibold text-live whitespace-nowrap"
    >
      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function SourcesSettingsPanel({
  config,
  sourceStatuses,
  epgFeedStatuses,
  isSyncingPlaylists,
  isSyncingEpg,
  totalLiveChannels,
  epgMatchedCount,
  hiddenDeadCount,
  duplicateMergedCount,
  onToggleDefaultSource,
  onToggleEpgFeed,
  onAddCustomSource,
  onUpdateCustomSource,
  onToggleCustomSource,
  onRemoveCustomSource,
  onDisableOfflineSources,
  onToggleShowDead,
  onResetDeadStreams,
  onRefreshAll,
}: SourcesSettingsPanelProps) {
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [addMode, setAddMode] = useState<PlaylistSourceKind>('m3u');
  const [customName, setCustomName] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [xtreamServer, setXtreamServer] = useState('');
  const [xtreamUser, setXtreamUser] = useState('');
  const [xtreamPass, setXtreamPass] = useState('');
  const [stalkerPortalUrl, setStalkerPortalUrl] = useState('');
  const [stalkerMac, setStalkerMac] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formBadge, setFormBadge] = useState<ServerVerificationBadge | null>(null);
  const [testResult, setTestResult] = useState<ServerVerificationResult | null>(null);
  const [isTestingConnection, setIsTestingConnection] = useState(false);

  // Manual-only Verify & Sync Servers state (zero background polling)
  const [isVerifyingAll, setIsVerifyingAll] = useState(false);
  const [verifyProgress, setVerifyProgress] = useState<{ checked: number; total: number } | null>(
    null
  );
  const [syncReport, setSyncReport] = useState<ServerSyncReport | null>(null);

  const deadCount = Object.keys(config.deadStreamUrls).length;

  const resetForm = () => {
    setEditingSourceId(null);
    setCustomName('');
    setCustomUrl('');
    setXtreamServer('');
    setXtreamUser('');
    setXtreamPass('');
    setStalkerPortalUrl('');
    setStalkerMac('');
    setFormError(null);
    setFormBadge(null);
    setTestResult(null);
  };

  const handleStartEdit = (src: CustomPlaylistSource) => {
    setEditingSourceId(src.id);
    setAddMode(src.kind);
    setCustomName(src.name);
    setCustomUrl(src.kind === 'xtream' || src.kind === 'stalker' ? '' : src.url);
    setXtreamServer(src.xtreamServer ?? '');
    setXtreamUser(src.xtreamUsername ?? '');
    setXtreamPass(src.xtreamPassword ?? '');
    setStalkerPortalUrl(src.stalkerPortalUrl ?? '');
    setStalkerMac(src.stalkerMac ?? '');
    setFormError(null);
    setFormBadge(null);
    setTestResult(null);
  };

  const buildDraftPayload = () => ({
    name: customName,
    kind: addMode,
    url:
      addMode === 'hdhomerun' && !customUrl.trim()
        ? 'http://hdhomerun.local/lineup.m3u'
        : customUrl,
    xtreamServer,
    xtreamUsername: xtreamUser,
    xtreamPassword: xtreamPass,
    stalkerPortalUrl,
    stalkerMac: stalkerMac ? normalizeMacAddress(stalkerMac) : '',
  });

  const runLiveVerificationForForm = async (): Promise<
    { ok: true; draft: CustomPlaylistSource; result: ServerVerificationResult } | { ok: false }
  > => {
    setFormError(null);
    setFormBadge(null);
    setTestResult(null);

    let draft: CustomPlaylistSource;
    try {
      const payload = buildDraftPayload();
      const existing = editingSourceId
        ? config.customSources.find((s) => s.id === editingSourceId)
        : undefined;
      draft = existing ? updateCustomSource(existing, payload) : createCustomSource(payload);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Please check your server details.');
      setFormBadge('invalid_playlist');
      return { ok: false };
    }

    // 1. Canonical duplicate check across installed defaults + custom servers
    const dup = findDuplicateServer(
      {
        kind: draft.kind,
        url: draft.url,
        xtreamServer: draft.xtreamServer,
        xtreamUsername: draft.xtreamUsername,
        stalkerPortalUrl: draft.stalkerPortalUrl,
        stalkerMac: draft.stalkerMac,
      },
      config,
      editingSourceId ?? undefined
    );

    if (dup) {
      setFormError(
        `Already installed as "${dup.sourceName}" — duplicate server skipped to prevent conflicts.`
      );
      return { ok: false };
    }

    // 2. Live 6-second pre-commit verification
    setIsTestingConnection(true);
    try {
      const verification = await verifyServerUrl({
        kind: draft.kind,
        url: draft.url,
        xtreamServer: draft.xtreamServer,
        xtreamUsername: draft.xtreamUsername,
        xtreamPassword: draft.xtreamPassword,
        stalkerPortalUrl: draft.stalkerPortalUrl,
        stalkerMac: draft.stalkerMac,
      });

      setTestResult(verification);
      if (!verification.ok) {
        setFormBadge(verification.badge);
        setFormError(verification.reason);
        return { ok: false };
      }

      setFormBadge('verified');
      return { ok: true, draft, result: verification };
    } finally {
      setIsTestingConnection(false);
    }
  };

  const handleTestConnectionOnly = async () => {
    await runLiveVerificationForForm();
  };

  const handleSubmitCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const outcome = await runLiveVerificationForForm();
    if (!outcome.ok) return;

    if (editingSourceId) {
      onUpdateCustomSource(outcome.draft);
    } else {
      onAddCustomSource(outcome.draft);
    }
    resetForm();
  };

  const handleVerifyAndSyncAll = async () => {
    if (isVerifyingAll) return;
    setIsVerifyingAll(true);
    setVerifyProgress({ checked: 0, total: DEFAULT_SOURCES_REGISTRY.length + config.customSources.length });
    try {
      const report = await verifyAndSyncAllServers(config, {
        onProgress: (checked, total) => setVerifyProgress({ checked, total }),
      });
      setSyncReport(report);
    } finally {
      setIsVerifyingAll(false);
      setVerifyProgress(null);
    }
  };

  const handleDisableAllOffline = () => {
    if (!syncReport || syncReport.offlineSourceIds.length === 0) return;
    if (onDisableOfflineSources) {
      onDisableOfflineSources(syncReport.offlineSourceIds);
      return;
    }
    for (const id of syncReport.offlineSourceIds) {
      if (config.enabledDefaultSourceIds.includes(id)) {
        onToggleDefaultSource(id);
      } else {
        const custom = config.customSources.find((c) => c.id === id && c.enabled);
        if (custom) onToggleCustomSource(id);
      }
    }
  };

  const epgStatusById = new Map(epgFeedStatuses.map((s) => [s.feedId, s]));
  const verificationRecords = syncReport?.records ?? {};

  return (
    <div className="flex flex-col gap-7">
      {/* Live Channel & EPG Summary Bar + Manual Verify & Sync */}
      <section
        aria-label="Streaming Sources Summary"
        className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-6"
      >
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-[24px] font-bold text-on-surface">
              Live TV Sources &amp; XMLTV Guide
            </h2>
            <p className="font-body text-base text-on-surface-variant tabular-nums">
              {totalLiveChannels} ready channels · {epgMatchedCount} with live EPG ·{' '}
              {duplicateMergedCount} duplicates merged
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-default-focus="true"
              onClick={handleVerifyAndSyncAll}
              disabled={isVerifyingAll}
              className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2.5 rounded-full bg-primary px-6 py-3 font-label text-sm font-semibold text-on-primary shadow-xl transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 disabled:opacity-60 whitespace-nowrap sm:text-base"
            >
              {isVerifyingAll ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              )}
              <span>
                {isVerifyingAll && verifyProgress
                  ? `Verifying ${verifyProgress.checked}/${verifyProgress.total}...`
                  : 'Verify & Sync Servers'}
              </span>
            </button>

            <button
              type="button"
              onClick={onRefreshAll}
              disabled={isSyncingPlaylists || isSyncingEpg}
              className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2.5 rounded-full border border-outline bg-surface-container-low px-5 py-3 font-label text-sm font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60 whitespace-nowrap sm:text-base"
            >
              <RefreshCw
                className={`h-4 w-4 text-primary ${isSyncingPlaylists || isSyncingEpg ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {isSyncingPlaylists
                  ? 'Syncing Playlists...'
                  : isSyncingEpg
                    ? 'Refreshing EPG...'
                    : 'Refresh Playlists & EPG'}
              </span>
            </button>
          </div>
        </div>

        {/* Manual Server Verification Summary Banner */}
        {syncReport && (
          <div
            role="status"
            aria-live="polite"
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
              syncReport.offlineCount > 0
                ? 'border-live/50 bg-live/10'
                : 'border-emerald-400/40 bg-emerald-500/10'
            }`}
          >
            <div className="flex flex-wrap items-center gap-3 font-label text-xs font-semibold tabular-nums sm:text-sm">
              <span className="text-emerald-300">{syncReport.activeCount} Active</span>
              <span className="text-on-surface-variant">·</span>
              <span className="text-on-surface">
                {syncReport.alreadyInstalledCount} Already Installed
              </span>
              <span className="text-on-surface-variant">·</span>
              <span className="text-primary">{syncReport.addedOrUpdatedCount} Added/Updated</span>
              <span className="text-on-surface-variant">·</span>
              <span className={syncReport.offlineCount > 0 ? 'text-live' : 'text-on-surface-variant'}>
                {syncReport.offlineCount} Offline
              </span>
            </div>

            {syncReport.offlineCount > 0 && (
              <button
                type="button"
                onClick={handleDisableAllOffline}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-live/60 bg-surface-container px-4 py-1.5 font-label text-xs font-semibold text-live transition-colors hover:bg-live hover:text-on-live focus:outline-none focus-visible:ring-2 focus-visible:ring-live whitespace-nowrap"
              >
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Disable Offline ({syncReport.offlineCount})</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* Pre-Loaded Verified Server Registry */}
      <section
        aria-labelledby="default-sources-heading"
        className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-6 lg:p-7"
      >
        <div className="flex flex-col gap-1">
          <h3
            id="default-sources-heading"
            className="font-headline text-[22px] font-semibold text-on-surface"
          >
            Verified Built-In Servers ({DEFAULT_SOURCES_REGISTRY.length})
          </h3>
          <p className="font-body text-sm text-on-surface-variant">
            FAST networks, Free-to-Air broadcasters, and regional packs verified live before inclusion. Toggle any server ON or OFF at any time.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {DEFAULT_SOURCES_REGISTRY.map((src) => {
            const enabled = config.enabledDefaultSourceIds.includes(src.id);
            const status = sourceStatuses[src.id];
            const verified = verificationRecords[src.id];
            const isBroken = verified && !verified.ok;

            return (
              <div
                key={src.id}
                className={`flex items-center justify-between gap-3 rounded-2xl border p-4 transition-colors ${
                  isBroken
                    ? 'border-live/60 bg-live/5'
                    : enabled
                      ? 'border-primary/60 bg-surface-container-low'
                      : 'border-outline bg-surface-container-low/50 opacity-85'
                }`}
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => onToggleDefaultSource(src.id)}
                  className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 text-left focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary rounded-xl"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Radio className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate font-headline text-[18px] font-semibold text-on-surface">
                      {src.name}
                    </span>
                    <VerificationBadgePill record={verified} />
                  </div>
                  <span className="line-clamp-1 font-body text-sm text-on-surface-variant">
                    {src.description}
                  </span>
                  <span className="font-label text-xs font-semibold text-primary tabular-nums">
                    {isBroken
                      ? verified.reason
                      : !enabled
                        ? `${src.providerGroup} · Off`
                        : status?.state === 'loading'
                          ? 'Loading playlist...'
                          : status?.state === 'error'
                            ? `Unreachable (${status.error ?? 'offline'})`
                            : status?.state === 'ready'
                              ? `${status.channelCount} channels loaded`
                              : src.providerGroup}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleDefaultSource(src.id)}
                  className={`shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 font-label text-xs font-semibold whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-sm ${
                    isBroken && enabled
                      ? 'bg-live text-on-live'
                      : enabled
                        ? 'bg-primary text-on-primary'
                        : 'border border-outline bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  {isBroken && enabled ? 'Disable' : enabled ? 'On' : 'Off'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Multi-Protocol Add Server Wizard (M3U Plus, Xtream Codes, Stalker/MAG, Local HDHomeRun) */}
      <section
        aria-labelledby="custom-sources-heading"
        className="flex flex-col gap-5 rounded-2xl border border-outline bg-surface-container p-6 lg:p-7"
      >
        <div className="flex flex-col gap-1">
          <h3
            id="custom-sources-heading"
            className="font-headline text-[22px] font-semibold text-on-surface"
          >
            {editingSourceId ? 'Edit Custom Server' : 'Add Server Wizard'}
          </h3>
          <p className="font-body text-sm text-on-surface-variant">
            Connect Xtream Codes API, Stalker / MAG Portal, Custom M3U Plus, or Local HDHomeRun. Every link is checked for duplicates and live-verified before saving.
          </p>
        </div>

        {/* Protocol Selector */}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Server Protocol Type">
          {(
            [
              { id: 'm3u', label: 'M3U Plus URL' },
              { id: 'xtream', label: 'Xtream Codes API' },
              { id: 'stalker', label: 'Stalker / MAG Portal' },
              { id: 'hdhomerun', label: 'Local HDHomeRun' },
            ] as const
          ).map((tab) => {
            const active = addMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setAddMode(tab.id);
                  setFormError(null);
                  setFormBadge(null);
                  setTestResult(null);
                  if (tab.id === 'hdhomerun' && !customUrl) {
                    setCustomUrl('http://hdhomerun.local/lineup.m3u');
                  }
                }}
                className={`min-h-[44px] cursor-pointer rounded-full px-5 py-2 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'border border-outline bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmitCustom} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-sm font-semibold text-on-surface-variant">
              Display Name
            </span>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder={
                addMode === 'hdhomerun'
                  ? 'Living Room HDHomeRun'
                  : addMode === 'xtream'
                    ? 'My Xtream IPTV'
                    : addMode === 'stalker'
                      ? 'My MAG Portal'
                      : 'My Custom Playlist'
              }
              className="rounded-xl border border-outline bg-surface-container-low px-4 py-3 font-body text-base text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </label>

          {addMode === 'm3u' || addMode === 'hdhomerun' ? (
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-sm font-semibold text-on-surface-variant">
                {addMode === 'hdhomerun' ? 'HDHomeRun Lineup URL' : 'Playlist URL (.m3u / .m3u8)'}
              </span>
              <input
                type="url"
                required
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder={
                  addMode === 'hdhomerun'
                    ? 'http://hdhomerun.local/lineup.m3u'
                    : 'https://example.com/playlist.m3u8'
                }
                className="rounded-xl border border-outline bg-surface-container-low px-4 py-3 font-body text-base text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </label>
          ) : addMode === 'xtream' ? (
            <>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-sm font-semibold text-on-surface-variant">
                  Server URL
                </span>
                <input
                  type="url"
                  required
                  value={xtreamServer}
                  onChange={(e) => setXtreamServer(e.target.value)}
                  placeholder="https://provider.example.com:8080"
                  className="rounded-xl border border-outline bg-surface-container-low px-4 py-3 font-body text-base text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-sm font-semibold text-on-surface-variant">
                  Username
                </span>
                <input
                  type="text"
                  required
                  value={xtreamUser}
                  onChange={(e) => setXtreamUser(e.target.value)}
                  placeholder="Username"
                  className="rounded-xl border border-outline bg-surface-container-low px-4 py-3 font-body text-base text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-sm font-semibold text-on-surface-variant">
                  Password
                </span>
                <input
                  type="password"
                  required
                  value={xtreamPass}
                  onChange={(e) => setXtreamPass(e.target.value)}
                  placeholder="Password"
                  className="rounded-xl border border-outline bg-surface-container-low px-4 py-3 font-body text-base text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </label>
            </>
          ) : (
            <>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-sm font-semibold text-on-surface-variant">
                  Portal URL
                </span>
                <input
                  type="url"
                  required
                  value={stalkerPortalUrl}
                  onChange={(e) => setStalkerPortalUrl(e.target.value)}
                  placeholder="http://portal.example.com/c"
                  className="rounded-xl border border-outline bg-surface-container-low px-4 py-3 font-body text-base text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </label>
              <label className="flex flex-col gap-1.5 md:col-span-2">
                <span className="font-label text-sm font-semibold text-on-surface-variant">
                  STB / MAG MAC Address
                </span>
                <input
                  type="text"
                  required
                  value={stalkerMac}
                  onChange={(e) => setStalkerMac(e.target.value)}
                  placeholder="00:1A:79:12:34:56"
                  className="rounded-xl border border-outline bg-surface-container-low px-4 py-3 font-body text-base text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </label>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              {formError ? (
                <div role="alert" className="flex flex-wrap items-center gap-2">
                  {formBadge && formBadge !== 'verified' && (
                    <span className="rounded-full border border-live/50 bg-live/15 px-2.5 py-0.5 font-label text-xs font-semibold text-live">
                      {formBadge === 'invalid_playlist' ? 'Invalid Playlist' : 'Unreachable'}
                    </span>
                  )}
                  <span className="font-body text-sm font-medium text-live">{formError}</span>
                </div>
              ) : testResult?.ok ? (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 font-body text-sm font-medium text-emerald-300"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {testResult.reason} ({testResult.latencyMs}ms)
                  </span>
                </span>
              ) : (
                <span className="font-body text-xs text-on-surface-variant">
                  {addMode === 'hdhomerun'
                    ? 'HDHomeRun local feeds verify directly over your home Wi-Fi / LAN.'
                    : 'Pre-commit check verifies HTTP 200 and valid playlist/auth payload (6s timeout) before saving.'}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {editingSourceId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-outline bg-surface-container-low px-5 py-2.5 font-label text-sm font-semibold text-on-surface-variant hover:border-primary hover:text-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-base"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              )}
              <button
                type="button"
                disabled={isTestingConnection}
                onClick={handleTestConnectionOnly}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-outline bg-surface-container-low px-5 py-2.5 font-label text-sm font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60 sm:text-base"
              >
                {isTestingConnection ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                )}
                <span>{isTestingConnection ? 'Testing...' : 'Test Connection'}</span>
              </button>
              <button
                type="submit"
                disabled={isTestingConnection}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-primary px-6 py-2.5 font-label text-sm font-semibold text-on-primary shadow-lg transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 disabled:opacity-60 sm:text-base"
              >
                {isTestingConnection ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : editingSourceId ? (
                  <Check className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Plus className="h-5 w-5" aria-hidden="true" />
                )}
                <span>
                  {isTestingConnection
                    ? 'Verifying...'
                    : editingSourceId
                      ? 'Verify & Save'
                      : 'Verify & Add Server'}
                </span>
              </button>
            </div>
          </div>
        </form>

        {/* User Custom Sources List (Preserved Non-Destructively) */}
        {config.customSources.length > 0 && (
          <div className="flex flex-col gap-3 pt-2">
            {config.customSources.map((src) => {
              const st = sourceStatuses[src.id];
              const verified = verificationRecords[src.id];
              const isBroken = verified && !verified.ok;

              return (
                <div
                  key={src.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
                    isBroken
                      ? 'border-live/60 bg-live/5'
                      : 'border-outline bg-surface-container-low'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Tv className="h-4 w-4 text-primary" aria-hidden="true" />
                      <span className="truncate font-headline text-lg font-semibold text-on-surface">
                        {src.name}
                      </span>
                      <span className="rounded-md border border-outline bg-surface-container-high px-2 py-0.5 font-label text-xs font-semibold text-primary uppercase">
                        {src.kind}
                      </span>
                      <VerificationBadgePill record={verified} />
                    </div>
                    <div className="truncate font-body text-xs text-on-surface-variant">
                      {src.kind === 'xtream'
                        ? `${src.xtreamServer} (${src.xtreamUsername})`
                        : src.kind === 'stalker'
                          ? `${src.stalkerPortalUrl} · MAC ${src.stalkerMac}`
                          : src.url}
                    </div>
                    {isBroken ? (
                      <div className="font-label text-xs text-live">{verified.reason}</div>
                    ) : (
                      st && (
                        <div className="font-label text-xs text-primary">
                          {st.state === 'loading'
                            ? 'Syncing...'
                            : st.state === 'ready'
                              ? `${st.channelCount} channels loaded`
                              : st.error || 'Unable to load'}
                        </div>
                      )
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleCustomSource(src.id)}
                      className={`min-h-[40px] cursor-pointer rounded-full px-4 py-1.5 font-label text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        isBroken && src.enabled
                          ? 'bg-live text-on-live'
                          : src.enabled
                            ? 'bg-primary text-on-primary'
                            : 'border border-outline bg-surface-container-high text-on-surface-variant'
                      }`}
                    >
                      {isBroken && src.enabled ? 'Disable' : src.enabled ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartEdit(src)}
                      aria-label={`Edit ${src.name}`}
                      className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-outline bg-surface-container text-on-surface-variant hover:border-primary hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingSourceId === src.id) resetForm();
                        onRemoveCustomSource(src.id);
                      }}
                      aria-label={`Remove ${src.name}`}
                      className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-outline bg-surface-container text-on-surface-variant hover:border-live hover:text-live focus:outline-none focus-visible:ring-2 focus-visible:ring-live"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Compressed XMLTV EPG Feeds */}
      <section
        aria-labelledby="epg-feeds-heading"
        className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-6 lg:p-7"
      >
        <div className="flex flex-col gap-1">
          <h3
            id="epg-feeds-heading"
            className="font-headline text-[22px] font-semibold text-on-surface"
          >
            Compressed XMLTV EPG Feeds (.xml.gz)
          </h3>
          <p className="font-body text-sm text-on-surface-variant">
            Stream-decompressed off the main thread and filtered strictly to your active channels with per-program timezone offsets.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {DEFAULT_EPG_FEEDS.map((feed) => {
            const enabled = config.enabledEpgFeedIds.includes(feed.id);
            const feedStat = epgStatusById.get(feed.id);
            const verified = verificationRecords[feed.id];
            return (
              <button
                key={feed.id}
                type="button"
                role="switch"
                aria-checked={enabled}
                onClick={() => onToggleEpgFeed(feed.id)}
                className={`flex cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  verified && !verified.ok
                    ? 'border-live/60 bg-live/5'
                    : enabled
                      ? 'border-primary/50 bg-surface-container-low'
                      : 'border-outline bg-surface-container-low/50 opacity-80'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-headline text-lg font-semibold text-on-surface">
                      {feed.name}
                    </span>
                    <VerificationBadgePill record={verified} />
                  </div>
                  <div className="font-label text-xs text-on-surface-variant">
                    {feed.region}
                    {feed.backupUrl ? ' · Automatic backup mirror' : ''}
                    {feedStat && enabled
                      ? feedStat.error
                        ? ` · ${feedStat.error}`
                        : ` · ${feedStat.programCount} matched entries${feedStat.usedBackup ? ' (backup)' : ''}`
                      : ''}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-3.5 py-1 font-label text-sm font-semibold ${
                    enabled
                      ? 'bg-primary text-on-primary'
                      : 'border border-outline bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  {enabled ? 'On' : 'Off'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Stream Health & Dead Channel Management */}
      <section
        aria-label="Stream Health Controls"
        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-outline bg-surface-container-low p-6"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="flex flex-col gap-0.5">
            <span className="font-headline text-lg font-semibold text-on-surface">
              Stream Health Auto-Filter
            </span>
            <span className="font-body text-sm text-on-surface-variant tabular-nums">
              {deadCount} failed stream URL{deadCount === 1 ? '' : 's'} flagged ({hiddenDeadCount}{' '}
              channels hidden)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onToggleShowDead}
            className="cursor-pointer rounded-full border border-outline bg-surface-container px-5 py-2 font-label text-sm font-semibold text-on-surface hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {config.showFlaggedDead ? 'Hide Flagged Channels' : 'Show Flagged Channels'}
          </button>
          <button
            type="button"
            disabled={deadCount === 0}
            onClick={onResetDeadStreams}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-outline bg-surface-container px-5 py-2 font-label text-sm font-semibold text-on-surface hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset Health Flags</span>
          </button>
        </div>
      </section>
    </div>
  );
}
