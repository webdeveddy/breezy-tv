import { useState } from 'react';
import { User } from 'lucide-react';
import type { SettingsState } from '../data/catalog';

interface SettingsViewProps {
  settings: SettingsState;
  onToggleSetting: (key: keyof SettingsState) => void;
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

export function SettingsView({
  settings,
  onToggleSetting,
  onClearCache,
  onSignOut,
}: SettingsViewProps) {
  const [cacheCleared, setCacheCleared] = useState(false);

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
            <span className="font-body text-base text-on-surface-variant">
              Breezy Ultra 4K · Fire TV Stick 4K Max
            </span>
          </div>
        </div>

        <span className="self-start rounded-full border border-primary bg-primary/15 px-5 py-2 font-label text-sm font-semibold text-primary tabular-nums sm:self-center whitespace-nowrap">
          Connected · 240 Mbps
        </span>
      </section>

      {/* Grouped Settings Grid */}
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-2">
        {/* Playback & Video */}
        <section
          aria-labelledby="playback-heading"
          className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-6 lg:p-7"
        >
          <h2 id="playback-heading" className="font-headline text-[24px] font-semibold text-on-surface">
            Playback &amp; Video
          </h2>

          <SettingToggleRow
            title="4K HDR10+ Streaming"
            description="Prioritize highest available bitrate"
            enabled={settings.hdrStreaming}
            highlighted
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
          <h2 id="audio-heading" className="font-headline text-[24px] font-semibold text-on-surface">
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
                {settings.overscanSafe ? '5% safe area calibrated' : 'Standard edge-to-edge fit'}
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
          <span className="font-body text-sm text-on-surface-variant">System is up to date</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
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
    </div>
  );
}
