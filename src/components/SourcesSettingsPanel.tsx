import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Trash2,
  Tv,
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
  onToggleShowDead: () => void;
  onResetDeadStreams: () => void;
  onRefreshAll: () => void;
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
  const [formError, setFormError] = useState<string | null>(null);

  const deadCount = Object.keys(config.deadStreamUrls).length;

  const resetForm = () => {
    setEditingSourceId(null);
    setCustomName('');
    setCustomUrl('');
    setXtreamServer('');
    setXtreamUser('');
    setXtreamPass('');
    setFormError(null);
  };

  const handleStartEdit = (src: CustomPlaylistSource) => {
    setEditingSourceId(src.id);
    setAddMode(src.kind);
    setCustomName(src.name);
    setCustomUrl(src.kind === 'xtream' ? '' : src.url);
    setXtreamServer(src.xtreamServer ?? '');
    setXtreamUser(src.xtreamUsername ?? '');
    setXtreamPass(src.xtreamPassword ?? '');
    setFormError(null);
  };

  const handleSubmitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      const payload = {
        name: customName,
        kind: addMode,
        url:
          addMode === 'hdhomerun' && !customUrl.trim()
            ? 'http://hdhomerun.local/lineup.m3u'
            : customUrl,
        xtreamServer,
        xtreamUsername: xtreamUser,
        xtreamPassword: xtreamPass,
      };
      if (editingSourceId) {
        const existing = config.customSources.find((s) => s.id === editingSourceId);
        if (existing) {
          onUpdateCustomSource(updateCustomSource(existing, payload));
          resetForm();
          return;
        }
      }
      const created = createCustomSource(payload);
      onAddCustomSource(created);
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Please check your source details.');
    }
  };

  const epgStatusById = new Map(epgFeedStatuses.map((s) => [s.feedId, s]));

  return (
    <div className="flex flex-col gap-7">
      {/* Live Channel & EPG Summary Bar */}
      <section
        aria-label="Streaming Sources Summary"
        className="flex flex-col justify-between gap-4 rounded-2xl border border-outline bg-surface-container p-6 sm:flex-row sm:items-center"
      >
        <div className="flex flex-col gap-1">
          <h2 className="font-headline text-[24px] font-bold text-on-surface">
            Live TV Sources &amp; XMLTV Guide
          </h2>
          <p className="font-body text-base text-on-surface-variant tabular-nums">
            {totalLiveChannels} ready channels · {epgMatchedCount} with live EPG ·{' '}
            {duplicateMergedCount} duplicates merged
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshAll}
          disabled={isSyncingPlaylists || isSyncingEpg}
          className="inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-full bg-primary px-6 py-3 font-label text-base font-semibold text-on-primary shadow-xl transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 disabled:opacity-60 whitespace-nowrap"
        >
          <RefreshCw
            className={`h-5 w-5 ${isSyncingPlaylists || isSyncingEpg ? 'animate-spin' : ''}`}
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
      </section>

      {/* Pre-Loaded Default Sources Registry */}
      <section
        aria-labelledby="default-sources-heading"
        className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-6 lg:p-7"
      >
        <div className="flex flex-col gap-1">
          <h3
            id="default-sources-heading"
            className="font-headline text-[22px] font-semibold text-on-surface"
          >
            Default Verified Playlists
          </h3>
          <p className="font-body text-sm text-on-surface-variant">
            Pre-loaded on first install so Live TV, News, Sports, Kids, Movies, and Documentaries work immediately. Toggle any pack ON or OFF.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {DEFAULT_SOURCES_REGISTRY.map((src) => {
            const enabled = config.enabledDefaultSourceIds.includes(src.id);
            const status = sourceStatuses[src.id];
            return (
              <button
                key={src.id}
                type="button"
                role="switch"
                aria-checked={enabled}
                onClick={() => onToggleDefaultSource(src.id)}
                className={`flex cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4 text-left transition-colors focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary ${
                  enabled
                    ? 'border-primary/60 bg-surface-container-low'
                    : 'border-outline bg-surface-container-low/50 opacity-80 hover:opacity-100'
                }`}
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate font-headline text-[19px] font-semibold text-on-surface">
                      {src.name}
                    </span>
                  </div>
                  <span className="line-clamp-1 font-body text-sm text-on-surface-variant">
                    {src.description}
                  </span>
                  <span className="font-label text-xs font-semibold text-primary tabular-nums">
                    {!enabled
                      ? 'Disabled'
                      : status?.state === 'loading'
                        ? 'Loading playlist...'
                        : status?.state === 'error'
                          ? `Fallback active (${status.error ?? 'unreachable'})`
                          : status?.state === 'ready'
                            ? `${status.channelCount} channels loaded`
                            : src.providerGroup}
                  </span>
                </div>

                <span
                  className={`shrink-0 rounded-full px-3.5 py-1 font-label text-sm font-semibold whitespace-nowrap ${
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

      {/* Custom Sources (M3U URL, Xtream Codes, Local HDHomeRun) */}
      <section
        aria-labelledby="custom-sources-heading"
        className="flex flex-col gap-5 rounded-2xl border border-outline bg-surface-container p-6 lg:p-7"
      >
        <div className="flex flex-col gap-1">
          <h3
            id="custom-sources-heading"
            className="font-headline text-[22px] font-semibold text-on-surface"
          >
            {editingSourceId ? 'Edit Custom Source' : 'Add Custom Source'}
          </h3>
          <p className="font-body text-sm text-on-surface-variant">
            Connect your own M3U/M3U8 URL, Xtream Codes server, or local HDHomeRun network tuner.
          </p>
        </div>

        {/* Source Kind Selector */}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Custom Source Type">
          {(
            [
              { id: 'm3u', label: 'M3U / M3U8 URL' },
              { id: 'xtream', label: 'Xtream Codes API' },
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
                  if (tab.id === 'hdhomerun' && !customUrl) {
                    setCustomUrl('http://hdhomerun.local/lineup.m3u');
                  }
                }}
                className={`cursor-pointer rounded-full px-5 py-2 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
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
                    : 'My Custom Playlist'
              }
              className="rounded-xl border border-outline bg-surface-container-low px-4 py-3 font-body text-base text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </label>

          {addMode !== 'xtream' ? (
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
          ) : (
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
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2">
            {formError ? (
              <span role="alert" className="font-body text-sm font-medium text-live">
                {formError}
              </span>
            ) : (
              <span className="font-body text-xs text-on-surface-variant">
                {addMode === 'hdhomerun'
                  ? 'HDHomeRun local feeds connect directly over your home Wi-Fi / LAN.'
                  : 'Streams are deduplicated automatically and cached locally for fast restarts.'}
              </span>
            )}

            <div className="flex items-center gap-2.5">
              {editingSourceId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-outline bg-surface-container-low px-5 py-2.5 font-label text-base font-semibold text-on-surface-variant hover:border-primary hover:text-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              )}
              <button
                type="submit"
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-primary px-6 py-2.5 font-label text-base font-semibold text-on-primary shadow-lg transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
              >
                {editingSourceId ? (
                  <>
                    <Check className="h-5 w-5" aria-hidden="true" />
                    <span>Save Changes</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-5 w-5" aria-hidden="true" />
                    <span>Add Source</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* User Custom Sources List */}
        {config.customSources.length > 0 && (
          <div className="flex flex-col gap-3 pt-2">
            {config.customSources.map((src) => {
              const st = sourceStatuses[src.id];
              return (
                <div
                  key={src.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-outline bg-surface-container-low p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <Tv className="h-4 w-4 text-primary" aria-hidden="true" />
                      <span className="truncate font-headline text-lg font-semibold text-on-surface">
                        {src.name}
                      </span>
                      <span className="rounded-md border border-outline bg-surface-container-high px-2 py-0.5 font-label text-xs font-semibold text-primary uppercase">
                        {src.kind}
                      </span>
                    </div>
                    <div className="truncate font-body text-xs text-on-surface-variant">
                      {src.kind === 'xtream' ? src.xtreamServer : src.url}
                    </div>
                    {st && (
                      <div className="font-label text-xs text-primary">
                        {st.state === 'loading'
                          ? 'Syncing...'
                          : st.state === 'ready'
                            ? `${st.channelCount} channels loaded`
                            : st.error || 'Unable to load'}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleCustomSource(src.id)}
                      className={`cursor-pointer rounded-full px-4 py-1.5 font-label text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        src.enabled
                          ? 'bg-primary text-on-primary'
                          : 'border border-outline bg-surface-container-high text-on-surface-variant'
                      }`}
                    >
                      {src.enabled ? 'On' : 'Off'}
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
            return (
              <button
                key={feed.id}
                type="button"
                role="switch"
                aria-checked={enabled}
                onClick={() => onToggleEpgFeed(feed.id)}
                className={`flex cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  enabled
                    ? 'border-primary/50 bg-surface-container-low'
                    : 'border-outline bg-surface-container-low/50 opacity-80'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-headline text-lg font-semibold text-on-surface">
                    {feed.name}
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
