import { useEffect, useState } from 'react';
import { GitBranch, Radio, RefreshCw, SlidersHorizontal, User } from 'lucide-react';
import type { SettingsState } from '../data/catalog';
import type { CustomPlaylistSource } from '../data/defaultSources';
import {
  computeAdaptiveStreamDecision,
  detectDeviceDisplayProfile,
  probeConnectionSpeed,
  readInitialNetworkProfile,
  subscribeDeviceAndNetworkChanges,
  type DeviceDisplayProfile,
  type NetworkSpeedProfile,
} from '../services/adaptiveDisplayEngine';
import type {
  EpgFeedStatus,
  SourceLoadStatus,
  SourceRegistryConfig,
} from '../services/sourceRegistry';
import { SourcesSettingsPanel } from './SourcesSettingsPanel';
import { UpdatesSettingsPanel } from './UpdatesSettingsPanel';

export type SettingsTab = 'general' | 'sources' | 'updates';

interface SettingsViewProps {
  initialTab?: SettingsTab;
  settings: SettingsState;
  sourceConfig: SourceRegistryConfig;
  sourceStatuses: Record<string, SourceLoadStatus>;
  epgFeedStatuses: EpgFeedStatus[];
  isSyncingPlaylists: boolean;
  isSyncingEpg: boolean;
  totalLiveChannels: number;
  epgMatchedCount: number;
  hiddenDeadCount: number;
  duplicateMergedCount: number;
  onToggleSetting: (key: keyof SettingsState) => void;
  onToggleDefaultSource: (sourceId: string) => void;
  onToggleEpgFeed: (feedId: string) => void;
  onAddCustomSource: (source: CustomPlaylistSource) => void;
  onToggleCustomSource: (sourceId: string) => void;
  onRemoveCustomSource: (sourceId: string) => void;
  onToggleShowDead: () => void;
  onResetDeadStreams: () => void;
  onRefreshAllSources: () => void;
  onUpdateCommitted: (message: string) => void;
  onClearCache: () => void;
  onSignOut: () => void;
}

interface SettingToggleRowProps {
  title: string;
  description: string;
  enabled: boolean;
  highlighted?: boolean;
  onToggle: () => void;
}

function SettingToggleRow({
  title,
  description,
  enabled,
  highlighted,
  onToggle,
}: SettingToggleRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={onToggle}
      className={`flex w-full cursor-pointer items-center justify-between gap-4 rounded-2xl bg-surface-container-low p-4 text-left transition-transform duration-150 focus:outline-none focus-visible:ring-[3px] focus-visible:ring-primary ${
        highlighted
          ? 'ring-[3px] ring-primary tv-focus-card'
          : 'border border-outline hover:border-primary'
      }`}
    >
      <div className="flex flex-col gap-0.5">
        <span className="font-headline text-[20px] font-semibold text-on-surface">{title}</span>
        <span className="font-body text-sm text-on-surface-variant">{description}</span>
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
}

const SETTINGS_TABS: { id: SettingsTab; label: string; icon: typeof SlidersHorizontal }[] = [
  { id: 'general', label: 'General', icon: SlidersHorizontal },
  { id: 'sources', label: 'Sources & EPG', icon: Radio },
  { id: 'updates', label: 'Updates', icon: GitBranch },
];

export function SettingsView({
  initialTab = 'general',
  settings,
  sourceConfig,
  sourceStatuses,
  epgFeedStatuses,
  isSyncingPlaylists,
  isSyncingEpg,
  totalLiveChannels,
  epgMatchedCount,
  hiddenDeadCount,
  duplicateMergedCount,
  onToggleSetting,
  onToggleDefaultSource,
  onToggleEpgFeed,
  onAddCustomSource,
  onToggleCustomSource,
  onRemoveCustomSource,
  onToggleShowDead,
  onResetDeadStreams,
  onRefreshAllSources,
  onUpdateCommitted,
  onClearCache,
  onSignOut,
}: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [manualCheckNonce, setManualCheckNonce] = useState(0);
  const [cacheCleared, setCacheCleared] = useState(false);
  const [displayProfile, setDisplayProfile] = useState<DeviceDisplayProfile>(() =>
    detectDeviceDisplayProfile()
  );
  const [networkProfile, setNetworkProfile] = useState<NetworkSpeedProfile>(() =>
    readInitialNetworkProfile()
  );
  const [probingSpeed, setProbingSpeed] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let mounted = true;
    probeConnectionSpeed().then((probed) => {
      if (mounted) setNetworkProfile(probed);
    });
    const unsub = subscribeDeviceAndNetworkChanges(
      (nextDisplay) => setDisplayProfile(nextDisplay),
      (nextNet) => setNetworkProfile(nextNet)
    );
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const handleRedetectDevice = async () => {
    setProbingSpeed(true);
    setDisplayProfile(detectDeviceDisplayProfile());
    try {
      const probed = await probeConnectionSpeed();
      setNetworkProfile(probed);
    } finally {
      setProbingSpeed(false);
    }
  };

  const adaptivePreview = computeAdaptiveStreamDecision({
    display: displayProfile,
    network: networkProfile,
    videoWidth: 1920,
    videoHeight: 1080,
    autoResolution: settings.autoResolution,
    autoStreamSpeed: settings.autoStreamSpeed,
    hdrStreaming: settings.hdrStreaming,
  });

  return (
    <div className="flex max-w-5xl flex-1 min-w-0 flex-col gap-8">
      {/* Identity & Device Block */}
      <section
        aria-label="Account Profile"
        className="flex flex-col justify-between gap-5 rounded-2xl border border-outline bg-surface-container-low/90 p-6 sm:flex-row sm:items-center lg:p-8"
      >
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-primary/20 text-primary">
            <User className="h-8 w-8" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-0.5">
            <h1 className="font-headline text-[28px] font-bold text-on-surface lg:text-[32px]">
              Living Room TV
            </h1>
            <span className="font-body text-base text-on-surface-variant tabular-nums">
              {displayProfile.deviceClass} · {displayProfile.resolutionLabel} ·{' '}
              {displayProfile.aspectLabel} · {networkProfile.mbps.toFixed(1)} Mbps
            </span>
          </div>
        </div>

        <span className="self-start rounded-full border border-primary bg-primary/15 px-5 py-2 font-label text-sm font-semibold text-primary tabular-nums sm:self-center whitespace-nowrap">
          {totalLiveChannels} Live Channels Ready
        </span>
      </section>

      {/* 10-Foot Settings Section Tabs */}
      <div
        role="tablist"
        aria-label="Settings Sections"
        className="flex flex-wrap items-center gap-2.5"
      >
        {SETTINGS_TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={`inline-flex cursor-pointer items-center gap-2.5 rounded-full px-6 py-2.5 font-label text-base font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap ${
                active
                  ? 'bg-primary text-on-primary shadow-lg'
                  : 'border border-outline bg-surface-container text-on-surface-variant hover:border-primary hover:text-on-surface'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'general' && (
        <>
          {/* Grouped Settings Grid */}
          <div className="grid grid-cols-1 gap-7 lg:grid-cols-2">
            {/* Playback & Video */}
            <section
              aria-labelledby="playback-heading"
              className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-6 lg:p-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="playback-heading"
                  className="font-headline text-[24px] font-semibold text-on-surface"
                >
                  Playback &amp; Video
                </h2>
                <button
                  type="button"
                  onClick={handleRedetectDevice}
                  disabled={probingSpeed}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-outline bg-surface-container-low px-3.5 py-1.5 font-label text-xs font-semibold text-primary hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${probingSpeed ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{probingSpeed ? 'Testing...' : 'Re-detect'}</span>
                </button>
              </div>

              <div className="rounded-xl border border-primary/35 bg-primary/10 px-4 py-3 font-body text-sm text-on-surface tabular-nums">
                Detected{' '}
                <strong className="text-primary">
                  {displayProfile.resolutionLabel} ({displayProfile.aspectLabel})
                </strong>{' '}
                at <strong className="text-primary">{networkProfile.mbps.toFixed(1)} Mbps</strong> →
                Target stream <strong className="text-primary">{adaptivePreview.targetLabel}</strong>
              </div>

              <SettingToggleRow
                title="Auto-Adjust Resolution"
                description={`Match stream cap to your ${displayProfile.resolutionLabel} screen`}
                enabled={settings.autoResolution}
                highlighted
                onToggle={() => onToggleSetting('autoResolution')}
              />
              <SettingToggleRow
                title="Auto-Adjust Aspect Ratio"
                description={`Fit or fill streams cleanly for ${displayProfile.aspectLabel} without distortion`}
                enabled={settings.autoAspectRatio}
                onToggle={() => onToggleSetting('autoAspectRatio')}
              />
              <SettingToggleRow
                title="Auto Stream Speed"
                description={`Adapt bitrate & ${adaptivePreview.recommendedBufferSec}s buffer to live Wi-Fi speed`}
                enabled={settings.autoStreamSpeed}
                onToggle={() => onToggleSetting('autoStreamSpeed')}
              />
              <SettingToggleRow
                title="4K HDR10+ Streaming"
                description="Allow 4K HDR streams when screen & speed support it"
                enabled={settings.hdrStreaming}
                onToggle={() => onToggleSetting('hdrStreaming')}
              />
              <SettingToggleRow
                title="Autoplay Next Episode"
                description="Start next episode after 5 seconds"
                enabled={settings.autoplayNext}
                onToggle={() => onToggleSetting('autoplayNext')}
              />
              <SettingToggleRow
                title="Match Frame Rate"
                description="Sync TV refresh rate to 24p cinema"
                enabled={settings.matchFrameRate}
                onToggle={() => onToggleSetting('matchFrameRate')}
              />
            </section>

            {/* Audio & Accessibility */}
            <section
              aria-labelledby="audio-heading"
              className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-6 lg:p-7"
            >
              <h2
                id="audio-heading"
                className="font-headline text-[24px] font-semibold text-on-surface"
              >
                Audio &amp; Accessibility
              </h2>

              <SettingToggleRow
                title="Dolby Atmos Passthrough"
                description="Send spatial audio to soundbar"
                enabled={settings.dolbyAtmos}
                onToggle={() => onToggleSetting('dolbyAtmos')}
              />
              <SettingToggleRow
                title="Voice Search Microphone"
                description="Allow remote mic button queries"
                enabled={settings.voiceMic}
                onToggle={() => onToggleSetting('voiceMic')}
              />

              <button
                type="button"
                role="switch"
                aria-checked={settings.overscanSafe}
                onClick={() => onToggleSetting('overscanSafe')}
                className="flex w-full cursor-pointer flex-col justify-between gap-3 rounded-2xl border border-outline bg-surface-container-low p-4 text-left transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-headline text-[20px] font-semibold text-on-surface">
                    Display Overscan Margin
                  </span>
                  <span className="font-body text-sm text-on-surface-variant">
                    {settings.overscanSafe
                      ? '5% safe area calibrated'
                      : 'Standard edge-to-edge fit'}
                  </span>
                </div>
                <span className="self-start rounded-full border border-outline bg-surface-container-high px-3.5 py-1 font-label text-sm font-semibold text-primary sm:self-center whitespace-nowrap">
                  {settings.overscanSafe ? '5% Safe' : 'Standard'}
                </span>
              </button>
            </section>
          </div>

          {/* Device Actions */}
          <section
            aria-label="Device Actions"
            className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-outline bg-surface-container-low p-6 lg:p-7"
          >
            <div className="flex flex-col gap-0.5">
              <span className="font-headline text-[20px] font-semibold text-on-surface">
                Breezy TV v4.2.0
              </span>
              <span className="font-body text-sm text-on-surface-variant">
                Manual GitHub updates available under Settings → Updates
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('updates');
                  setManualCheckNonce((n) => n + 1);
                }}
                className="cursor-pointer rounded-full bg-primary px-6 py-2.5 font-label text-base font-semibold text-on-primary shadow-lg transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 whitespace-nowrap"
              >
                Check for Updates
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearCache();
                  setCacheCleared(true);
                }}
                className="cursor-pointer rounded-full border border-outline bg-surface-container px-6 py-2.5 font-label text-base font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
              >
                {cacheCleared ? 'Cache Cleared' : 'Clear Cache'}
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="cursor-pointer rounded-full border border-live bg-surface-container px-6 py-2.5 font-label text-base font-semibold text-on-surface transition-colors hover:bg-live hover:text-on-live focus:outline-none focus-visible:ring-2 focus-visible:ring-live whitespace-nowrap"
              >
                Sign Out
              </button>
            </div>
          </section>
        </>
      )}

      {activeTab === 'sources' && (
        <SourcesSettingsPanel
          config={sourceConfig}
          sourceStatuses={sourceStatuses}
          epgFeedStatuses={epgFeedStatuses}
          isSyncingPlaylists={isSyncingPlaylists}
          isSyncingEpg={isSyncingEpg}
          totalLiveChannels={totalLiveChannels}
          epgMatchedCount={epgMatchedCount}
          hiddenDeadCount={hiddenDeadCount}
          duplicateMergedCount={duplicateMergedCount}
          onToggleDefaultSource={onToggleDefaultSource}
          onToggleEpgFeed={onToggleEpgFeed}
          onAddCustomSource={onAddCustomSource}
          onToggleCustomSource={onToggleCustomSource}
          onRemoveCustomSource={onRemoveCustomSource}
          onToggleShowDead={onToggleShowDead}
          onResetDeadStreams={onResetDeadStreams}
          onRefreshAll={onRefreshAllSources}
        />
      )}

      {activeTab === 'updates' && (
        <UpdatesSettingsPanel
          triggerManualCheckNonce={manualCheckNonce}
          onUpdateCommitted={onUpdateCommitted}
        />
      )}
    </div>
  );
}
