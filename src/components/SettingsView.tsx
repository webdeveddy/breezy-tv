import { useEffect, useState } from 'react';
import { GitBranch, Info, Mic, Moon, Radio, RefreshCw, SlidersHorizontal, Smartphone, Tv, User } from 'lucide-react';
import type { CellularQualityCap, SettingsState, SleepTimerMinutes } from '../data/catalog';
import type { CustomPlaylistSource } from '../data/defaultSources';
import { FIRE_REMOTE_SHORTCUTS } from '../services/fireTvRemote';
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
import type { AdaptiveLayoutState } from '../services/windowClassEngine';
import { AboutSettingsPanel } from './AboutSettingsPanel';
import { SourcesSettingsPanel } from './SourcesSettingsPanel';
import { UpdatesSettingsPanel } from './UpdatesSettingsPanel';

export type SettingsTab = 'general' | 'sources' | 'updates' | 'about';

export type BooleanSettingKey = {
  [K in keyof SettingsState]: SettingsState[K] extends boolean ? K : never;
}[keyof SettingsState];

interface SettingsViewProps {
  layout: AdaptiveLayoutState;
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
  onToggleSetting: (key: BooleanSettingKey) => void;
  onSetCellularCap: (cap: CellularQualityCap) => void;
  onSetSleepTimer: (minutes: SleepTimerMinutes) => void;
  sleepTimerRemainingSec?: number | null;
  onToggleDefaultSource: (sourceId: string) => void;
  onToggleEpgFeed: (feedId: string) => void;
  onAddCustomSource: (source: CustomPlaylistSource) => void;
  onUpdateCustomSource: (source: CustomPlaylistSource) => void;
  onToggleCustomSource: (sourceId: string) => void;
  onRemoveCustomSource: (sourceId: string) => void;
  onDisableOfflineSources?: (offlineIds: string[]) => void;
  onToggleShowDead: () => void;
  onResetDeadStreams: () => void;
  onRefreshAllSources: () => void;
  onTestVoiceSearch: () => void;
  onUpdateCommitted: (message: string) => void;
  onClearCache: () => void;
  onSignOut: () => void;
}

interface SettingToggleRowProps {
  title: string;
  description: string;
  enabled: boolean;
  highlighted?: boolean;
  defaultFocus?: boolean;
  onToggle: () => void;
}

function SettingToggleRow({
  title,
  description,
  enabled,
  highlighted,
  defaultFocus,
  onToggle,
}: SettingToggleRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      data-default-focus={defaultFocus ? 'true' : undefined}
      onClick={onToggle}
      className={`flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-4 rounded-2xl border bg-surface-container-low p-4 text-left transition-colors duration-150 focus:outline-none ${
        highlighted
          ? 'border-primary/75'
          : 'border-outline hover:border-primary'
      }`}
    >
      <div className="flex flex-col gap-0.5">
        <span className="font-headline text-[18px] font-semibold text-on-surface sm:text-[20px]">
          {title}
        </span>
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
  { id: 'updates', label: 'System & Updates', icon: GitBranch },
  { id: 'about', label: 'About Breezy TV', icon: Info },
];

const CELLULAR_CAP_OPTIONS: { id: CellularQualityCap; label: string; hint: string }[] = [
  { id: 'auto', label: 'Auto', hint: 'Matches live signal' },
  { id: 'unlimited', label: 'Unlimited', hint: 'Full resolution' },
  { id: '720p', label: '720p Cap', hint: 'Balanced HD' },
  { id: '480p', label: '480p Saver', hint: 'Lowest data' },
];

const SLEEP_TIMER_OPTIONS: { minutes: SleepTimerMinutes; label: string; hint: string }[] = [
  { minutes: 0, label: 'Off', hint: 'Disabled' },
  { minutes: 30, label: '30m', hint: '30 min' },
  { minutes: 60, label: '60m', hint: '1 hour' },
  { minutes: 90, label: '90m', hint: '1.5 hrs' },
  { minutes: 120, label: '120m', hint: '2 hours' },
  { minutes: 180, label: '180m', hint: '3 hours' },
];

export function SettingsView({
  layout,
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
  onSetCellularCap,
  onSetSleepTimer,
  sleepTimerRemainingSec,
  onToggleDefaultSource,
  onToggleEpgFeed,
  onAddCustomSource,
  onUpdateCustomSource,
  onToggleCustomSource,
  onRemoveCustomSource,
  onDisableOfflineSources,
  onToggleShowDead,
  onResetDeadStreams,
  onRefreshAllSources,
  onTestVoiceSearch,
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
    cellularQualityCap: settings.cellularQualityCap,
  });

  const formFactorLabel = layout.isTvMode
    ? 'TV Mode (10-Foot Leanback)'
    : layout.widthClass === 'compact'
      ? 'Compact Mobile'
      : layout.widthClass === 'medium'
        ? 'Medium (Foldable / Tablet)'
        : 'Expanded (Large Screen)';

  const postureLabel =
    layout.posture === 'tabletop'
      ? ' · Tabletop Posture'
      : layout.posture === 'book'
        ? ' · Book Posture'
        : '';

  return (
    <div className="flex max-w-5xl flex-1 min-w-0 flex-col gap-7">
      {/* Identity & Universal Device Profile Block */}
      <section
        aria-label="Account Profile"
        className="flex flex-col justify-between gap-5 rounded-2xl border border-outline bg-surface-container-low/90 p-5 sm:flex-row sm:items-center lg:p-8"
      >
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-primary/20 text-primary sm:h-16 sm:w-16">
            {layout.isTvMode ? (
              <Tv className="h-7 w-7 sm:h-8 sm:w-8" aria-hidden="true" />
            ) : layout.isTouchDevice ? (
              <Smartphone className="h-7 w-7 sm:h-8 sm:w-8" aria-hidden="true" />
            ) : (
              <User className="h-7 w-7 sm:h-8 sm:w-8" aria-hidden="true" />
            )}
          </div>
          <div className="flex flex-col gap-0.5">
            <h1 className="font-headline text-[24px] font-bold text-on-surface sm:text-[28px] lg:text-[32px]">
              {layout.isTvMode ? 'Living Room TV' : 'Breezy Universal Device'}
            </h1>
            <span className="font-body text-sm text-on-surface-variant tabular-nums sm:text-base">
              {formFactorLabel}
              {postureLabel} · {displayProfile.resolutionLabel} · {displayProfile.aspectLabel} ·{' '}
              {networkProfile.mbps.toFixed(1)} Mbps
              {networkProfile.isMetered ? ' (Cellular)' : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          {layout.isLowRam && (
            <span className="rounded-full border border-outline bg-surface-container-high px-3.5 py-1.5 font-label text-xs font-semibold text-accent-teal whitespace-nowrap">
              Low-RAM Mode
            </span>
          )}
          <span className="rounded-full border border-primary bg-primary/15 px-4 py-2 font-label text-xs font-semibold text-primary tabular-nums sm:px-5 sm:text-sm whitespace-nowrap">
            {totalLiveChannels} Live Channels Ready
          </span>
        </div>
      </section>

      {/* Settings Section Tabs */}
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
              className={`inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full px-5 py-2.5 font-label text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:px-6 sm:text-base whitespace-nowrap ${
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
            {/* Playback, Adaptive Video & Cellular Data Saver */}
            <section
              aria-labelledby="playback-heading"
              className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-5 lg:p-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="playback-heading"
                  className="font-headline text-[22px] font-semibold text-on-surface sm:text-[24px]"
                >
                  Playback &amp; Video
                </h2>
                <button
                  type="button"
                  onClick={handleRedetectDevice}
                  disabled={probingSpeed}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border border-outline bg-surface-container-low px-3.5 py-1.5 font-label text-xs font-semibold text-primary hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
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
                defaultFocus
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
                description={`Adapt bitrate & ${adaptivePreview.recommendedBufferSec}s buffer to live connection`}
                enabled={settings.autoStreamSpeed}
                onToggle={() => onToggleSetting('autoStreamSpeed')}
              />

              {/* Cellular Data Saver / Stream Quality Cap */}
              <div className="flex flex-col gap-3 rounded-2xl border border-outline bg-surface-container-low p-4">
                <div className="flex flex-col gap-0.5">
                  <span className="font-headline text-[18px] font-semibold text-on-surface sm:text-[20px]">
                    Cellular Data Saver Cap
                  </span>
                  <span className="font-body text-sm text-on-surface-variant">
                    Limit stream resolution automatically when watching over 4G / 5G mobile data
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label="Cellular stream quality cap"
                  className="grid grid-cols-2 gap-2 sm:grid-cols-4"
                >
                  {CELLULAR_CAP_OPTIONS.map((opt) => {
                    const selected = settings.cellularQualityCap === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onSetCellularCap(opt.id)}
                        className={`flex min-h-[48px] cursor-pointer flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          selected
                            ? 'border-primary bg-primary text-on-primary'
                            : 'border-outline bg-surface-container text-on-surface hover:border-primary'
                        }`}
                      >
                        <span className="font-label text-xs font-bold sm:text-sm">{opt.label}</span>
                        <span
                          className={`font-body text-[11px] ${
                            selected ? 'text-on-primary/80' : 'text-on-surface-variant'
                          }`}
                        >
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <SettingToggleRow
                title="Warn on Mobile Data"
                description="Ask before streaming video when connected to a metered cellular network"
                enabled={settings.warnOnMobileData}
                onToggle={() => onToggleSetting('warnOnMobileData')}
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
              {/* Sleep Timer Auto-Shutdown */}
              <div className="flex flex-col gap-3 rounded-2xl border border-outline bg-surface-container-low p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Moon className="h-5 w-5 text-primary" aria-hidden="true" />
                    <span className="font-headline text-[18px] font-semibold text-on-surface sm:text-[20px]">
                      Sleep Timer
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 font-label text-xs font-semibold tabular-nums whitespace-nowrap ${
                      settings.sleepTimerMinutes > 0
                        ? 'bg-primary text-on-primary'
                        : 'border border-outline bg-surface-container-high text-on-surface-variant'
                    }`}
                  >
                    {settings.sleepTimerMinutes === 0
                      ? 'Off'
                      : sleepTimerRemainingSec && sleepTimerRemainingSec > 0
                        ? `${Math.ceil(sleepTimerRemainingSec / 60)}m left`
                        : `${settings.sleepTimerMinutes} min`}
                  </span>
                </div>
                <span className="font-body text-sm text-on-surface-variant">
                  {settings.sleepTimerMinutes === 0
                    ? 'Automatically stop streaming after a set duration'
                    : `Automatically shuts down streaming after ${settings.sleepTimerMinutes} minutes of playback`}
                </span>
                <div
                  role="radiogroup"
                  aria-label="Sleep timer duration"
                  className="grid grid-cols-3 gap-2 sm:grid-cols-6"
                >
                  {SLEEP_TIMER_OPTIONS.map((opt) => {
                    const selected = settings.sleepTimerMinutes === opt.minutes;
                    return (
                      <button
                        key={opt.minutes}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onSetSleepTimer(opt.minutes)}
                        className={`flex min-h-[48px] cursor-pointer flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          selected
                            ? 'border-primary bg-primary text-on-primary'
                            : 'border-outline bg-surface-container text-on-surface hover:border-primary'
                        }`}
                      >
                        <span className="font-label text-xs font-bold sm:text-sm">{opt.label}</span>
                        <span
                          className={`font-body text-[11px] ${
                            selected ? 'text-on-primary/80' : 'text-on-surface-variant'
                          }`}
                        >
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <SettingToggleRow
                title="Match Frame Rate"
                description="Sync display refresh rate to 24p cinema"
                enabled={settings.matchFrameRate}
                onToggle={() => onToggleSetting('matchFrameRate')}
              />
            </section>

            {/* Audio, Accessibility & Remote Input */}
            <section
              aria-labelledby="audio-heading"
              className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-5 lg:p-7"
            >
              <h2
                id="audio-heading"
                className="font-headline text-[22px] font-semibold text-on-surface sm:text-[24px]"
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
                description="Allow remote mic button & voice queries"
                enabled={settings.voiceMic}
                onToggle={() => onToggleSetting('voiceMic')}
              />

              <button
                type="button"
                role="switch"
                aria-checked={settings.overscanSafe}
                onClick={() => onToggleSetting('overscanSafe')}
                className="flex min-h-[56px] w-full cursor-pointer flex-col justify-between gap-3 rounded-2xl border border-outline bg-surface-container-low p-4 text-left transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-headline text-[18px] font-semibold text-on-surface sm:text-[20px]">
                    TV Display Overscan Margin
                  </span>
                  <span className="font-body text-sm text-on-surface-variant">
                    {settings.overscanSafe
                      ? '5% safe area calibrated on TVs (edge-to-edge on mobile)'
                      : 'Standard edge-to-edge fit everywhere'}
                  </span>
                </div>
                <span className="self-start rounded-full border border-outline bg-surface-container-high px-3.5 py-1 font-label text-sm font-semibold text-primary sm:self-center whitespace-nowrap">
                  {settings.overscanSafe ? '5% TV Safe' : 'Edge-to-Edge'}
                </span>
              </button>

              {/* Fire TV Remote & Multi-Input Mapping */}
              <div className="mt-2 flex flex-col gap-3 rounded-2xl border border-outline bg-surface-container-low p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-headline text-lg font-semibold text-on-surface">
                    Fire TV Remote &amp; Alexa Mapping
                  </span>
                  <button
                    type="button"
                    onClick={onTestVoiceSearch}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 font-label text-xs font-semibold text-on-primary shadow-md transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
                  >
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Test Alexa Voice</span>
                  </button>
                </div>
                <div className="flex flex-col divide-y divide-outline/60">
                  {FIRE_REMOTE_SHORTCUTS.map((item) => (
                    <div
                      key={item.button}
                      className="flex flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center sm:gap-3"
                    >
                      <span className="font-label text-xs font-semibold text-primary whitespace-nowrap">
                        {item.button}
                      </span>
                      <span className="font-body text-xs text-on-surface-variant sm:text-right">
                        {item.action}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* Device Actions */}
          <section
            aria-label="Device Actions"
            className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-outline bg-surface-container-low p-5 lg:p-7"
          >
            <div className="flex flex-col gap-0.5">
              <span className="font-headline text-[20px] font-semibold text-on-surface">
                Breezy TV v4.2.0 (Universal)
              </span>
              <span className="font-body text-sm text-on-surface-variant">
                Manual GitHub updates available under Settings → System &amp; Updates
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('updates');
                  setManualCheckNonce((n) => n + 1);
                }}
                className="min-h-[48px] cursor-pointer rounded-full bg-primary px-6 py-2.5 font-label text-base font-semibold text-on-primary shadow-lg transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50 whitespace-nowrap"
              >
                Check GitHub for Updates
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearCache();
                  setCacheCleared(true);
                }}
                className="min-h-[48px] cursor-pointer rounded-full border border-outline bg-surface-container px-6 py-2.5 font-label text-base font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
              >
                {cacheCleared ? 'Cache Cleared' : 'Clear Cache'}
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[48px] cursor-pointer rounded-full border border-live bg-surface-container px-6 py-2.5 font-label text-base font-semibold text-on-surface transition-colors hover:bg-live hover:text-on-live focus:outline-none focus-visible:ring-2 focus-visible:ring-live whitespace-nowrap"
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
          onUpdateCustomSource={onUpdateCustomSource}
          onToggleCustomSource={onToggleCustomSource}
          onRemoveCustomSource={onRemoveCustomSource}
          onDisableOfflineSources={onDisableOfflineSources}
          onToggleShowDead={onToggleShowDead}
          onResetDeadStreams={onResetDeadStreams}
          onRefreshAll={onRefreshAllSources}
        />
      )}

      {activeTab === 'updates' && (
        <UpdatesSettingsPanel
          triggerManualCheckNonce={manualCheckNonce}
          onUpdateCommitted={onUpdateCommitted}
          onCacheCleared={onClearCache}
        />
      )}

      {activeTab === 'about' && (
        <AboutSettingsPanel
          layout={layout}
          totalLiveChannels={totalLiveChannels}
          onCheckForUpdates={() => {
            setActiveTab('updates');
            setManualCheckNonce((n) => n + 1);
          }}
          onCacheCleared={onClearCache}
        />
      )}
    </div>
  );
}
