import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  GitBranch,
  HardDrive,
  Info,
  ShieldCheck,
  Smartphone,
  Trash2,
  Tv,
} from 'lucide-react';
import { APP_METADATA } from '../data/appMetadata';
import {
  clearImageAndEpgCaches,
  measureAppCacheUsage,
  type AppCacheFootprint,
} from '../services/storageCacheManager';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';

interface AboutSettingsPanelProps {
  layout: AdaptiveLayoutState;
  totalLiveChannels: number;
  onCheckForUpdates: () => void;
  onCacheCleared?: () => void;
}

export function AboutSettingsPanel({
  layout,
  totalLiveChannels,
  onCheckForUpdates,
  onCacheCleared,
}: AboutSettingsPanelProps) {
  const [bannerSrc, setBannerSrc] = useState('/tv-banner.webp');
  const [cacheFootprint, setCacheFootprint] = useState<AppCacheFootprint | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [justCleared, setJustCleared] = useState(false);

  useEffect(() => {
    let active = true;
    measureAppCacheUsage()
      .then((footprint) => {
        if (active) setCacheFootprint(footprint);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleClearCache = async () => {
    setClearingCache(true);
    setJustCleared(false);
    try {
      const next = await clearImageAndEpgCaches();
      setCacheFootprint(next);
      setJustCleared(true);
      onCacheCleared?.();
    } finally {
      setClearingCache(false);
    }
  };

  const deviceModeLabel = layout.isTvMode
    ? 'Fire TV / Android TV (10-Foot Leanback)'
    : layout.widthClass === 'compact'
      ? 'Mobile (Compact Edge-to-Edge)'
      : layout.widthClass === 'medium'
        ? 'Tablet / Foldable (Medium Adaptive)'
        : 'Desktop / Large Display';

  return (
    <div className="flex flex-col gap-7">
      {/* Hero 16:9 Fire TV Banner + App Identity */}
      <section
        aria-label="About Breezy TV"
        className="overflow-hidden rounded-2xl border border-outline bg-surface-container shadow-xl"
      >
        <div className="grid grid-cols-1 items-center gap-6 p-6 lg:grid-cols-[320px_1fr] lg:p-8">
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-primary/40 bg-[#0B0D12] shadow-[0_14px_40px_rgba(0,212,255,0.18)]">
            <img
              src={bannerSrc}
              alt="Breezy TV Fire TV 16:9 Banner"
              onError={() => {
                if (bannerSrc !== '/banner.svg') setBannerSrc('/banner.svg');
              }}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-headline text-[28px] font-bold text-on-surface sm:text-[32px]">
                {APP_METADATA.appName}
              </h2>
              <span className="rounded-full border border-primary/50 bg-primary/15 px-3.5 py-1 font-label text-xs font-bold text-primary tabular-nums">
                v{APP_METADATA.version}
              </span>
              <span className="font-label text-xs font-semibold text-accent-teal">
                · {APP_METADATA.license}
              </span>
            </div>

            <p className="font-headline text-base font-semibold text-primary sm:text-lg">
              {APP_METADATA.tagline}
            </p>

            <p className="font-body text-sm leading-relaxed text-on-surface-variant sm:text-base">
              {APP_METADATA.shortDescription}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                data-default-focus="true"
                onClick={onCheckForUpdates}
                className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-primary px-6 py-2.5 font-label text-sm font-semibold text-on-primary shadow-lg transition-transform hover:scale-105 focus:outline-none sm:text-base whitespace-nowrap"
              >
                <GitBranch className="h-4 w-4" aria-hidden="true" />
                <span>Check GitHub for Updates</span>
              </button>

              <button
                type="button"
                disabled={clearingCache}
                onClick={handleClearCache}
                className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full border border-outline bg-surface-container-low px-5 py-2.5 font-label text-sm font-semibold text-on-surface transition-colors hover:border-primary focus:outline-none disabled:opacity-60 sm:text-base whitespace-nowrap"
              >
                {justCleared ? (
                  <CheckCircle2 className="h-4 w-4 text-accent-teal" aria-hidden="true" />
                ) : (
                  <Trash2 className="h-4 w-4 text-primary" aria-hidden="true" />
                )}
                <span>
                  {clearingCache
                    ? 'Clearing Cache...'
                    : justCleared
                      ? `Cache Cleared (${cacheFootprint?.formattedTotal ?? '0.0 MB'})`
                      : `Clear Image & EPG Cache (${cacheFootprint ? `Cache: ${cacheFootprint.formattedTotal}` : 'Measuring...'})`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Runtime Diagnostics & Storage Footprint */}
      <section
        aria-label="Build and Storage Diagnostics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="flex flex-col gap-1 rounded-2xl border border-outline bg-surface-container-low p-5">
          <div className="flex items-center gap-2 text-primary">
            <Info className="h-4 w-4" aria-hidden="true" />
            <span className="font-label text-xs font-semibold uppercase tracking-wide">
              Installed Version
            </span>
          </div>
          <span className="font-headline text-xl font-bold text-on-surface tabular-nums">
            v{APP_METADATA.version}
          </span>
          <span className="font-body text-xs text-on-surface-variant tabular-nums">
            Build {APP_METADATA.buildDate} · {APP_METADATA.packageId}
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-2xl border border-outline bg-surface-container-low p-5">
          <div className="flex items-center gap-2 text-primary">
            {layout.isTvMode ? (
              <Tv className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Smartphone className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="font-label text-xs font-semibold uppercase tracking-wide">
              Device Mode
            </span>
          </div>
          <span className="font-headline text-lg font-bold text-on-surface">
            {layout.isTvMode ? 'Fire TV' : 'Mobile / Adaptive'}
          </span>
          <span className="font-body text-xs text-on-surface-variant">{deviceModeLabel}</span>
        </div>

        <div className="flex flex-col gap-1 rounded-2xl border border-outline bg-surface-container-low p-5">
          <div className="flex items-center gap-2 text-primary">
            <HardDrive className="h-4 w-4" aria-hidden="true" />
            <span className="font-label text-xs font-semibold uppercase tracking-wide">
              Active Storage
            </span>
          </div>
          <span className="font-headline text-xl font-bold text-on-surface tabular-nums">
            Cache: {cacheFootprint ? cacheFootprint.formattedTotal : '0.0 MB'}
          </span>
          <span className="font-body text-xs text-on-surface-variant tabular-nums">
            25 MB Logo LRU Cap · EPG Auto-Purge (&gt;2h)
          </span>
        </div>

        <div className="flex flex-col gap-1 rounded-2xl border border-outline bg-surface-container-low p-5">
          <div className="flex items-center gap-2 text-accent-teal">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span className="font-label text-xs font-semibold uppercase tracking-wide">
              Live Guide &amp; Source
            </span>
          </div>
          <span className="font-headline text-xl font-bold text-on-surface tabular-nums">
            {totalLiveChannels} Channels
          </span>
          <span className="font-body text-xs text-on-surface-variant">
            GitHub: {APP_METADATA.repository}
          </span>
        </div>
      </section>

      {/* Full Description & Core Features */}
      <section
        aria-labelledby="about-features-heading"
        className="flex flex-col gap-5 rounded-2xl border border-outline bg-surface-container p-6 lg:p-7"
      >
        <div className="flex flex-col gap-2">
          <h3
            id="about-features-heading"
            className="font-headline text-[22px] font-bold text-on-surface"
          >
            Designed for Effortless Fire TV &amp; Android Streaming
          </h3>
          <p className="font-body text-sm leading-relaxed text-on-surface-variant sm:text-base">
            {APP_METADATA.fullDescription}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {APP_METADATA.features.map((feat) => (
            <div
              key={feat.title}
              className="flex flex-col gap-1.5 rounded-xl border border-outline/80 bg-surface-container-low p-4"
            >
              <span className="font-headline text-base font-bold text-on-surface">
                {feat.title}
              </span>
              <p className="font-body text-xs leading-relaxed text-on-surface-variant sm:text-sm">
                {feat.detail}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
