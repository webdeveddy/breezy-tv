import { memo, useState } from 'react';
import type { LiveChannel } from '../data/catalog';
import { isLogoFailed, markLogoFailed } from '../services/m3uParser';

interface ChannelArtworkProps {
  channel: LiveChannel;
  variant?: 'card' | 'hero' | 'compact';
  showLiveBadge?: boolean;
  showSourceBadge?: boolean;
  className?: string;
}

const CATEGORY_GLOW: Record<LiveChannel['category'], string> = {
  Movies:
    'radial-gradient(circle at 28% 25%, rgba(0, 212, 255, 0.22) 0%, rgba(16, 24, 42, 0.92) 56%, #0B0D12 100%)',
  News:
    'radial-gradient(circle at 25% 22%, rgba(0, 212, 255, 0.18) 0%, rgba(18, 22, 34, 0.95) 58%, #0B0D12 100%)',
  Sports:
    'radial-gradient(circle at 74% 26%, rgba(0, 255, 178, 0.22) 0%, rgba(14, 26, 32, 0.94) 58%, #0B0D12 100%)',
  Kids:
    'radial-gradient(circle at 50% 24%, rgba(0, 255, 178, 0.2) 0%, rgba(15, 25, 38, 0.94) 58%, #0B0D12 100%)',
  Documentaries:
    'radial-gradient(circle at 70% 22%, rgba(0, 212, 255, 0.16) 0%, rgba(13, 27, 29, 0.95) 60%, #0B0D12 100%)',
  Entertainment:
    'radial-gradient(circle at 32% 24%, rgba(0, 212, 255, 0.17) 0%, rgba(19, 22, 32, 0.95) 58%, #0B0D12 100%)',
};

/**
 * Renders real channel logo artwork from verified M3U feeds, or a crisp
 * Dark Obsidian + Electric Cyan broadcast monogram tile when no logo URL exists.
 * Memoized for locked 60fps D-pad scrolling on Firestick.
 */
export const ChannelArtwork = memo(function ChannelArtwork({
  channel,
  variant = 'card',
  showLiveBadge = false,
  showSourceBadge = false,
  className = '',
}: ChannelArtworkProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const logoUrl =
    channel.logo && !isLogoFailed(channel.logo) && failedUrl !== channel.logo
      ? channel.logo
      : undefined;

  const paddingClass =
    variant === 'hero'
      ? 'p-8 sm:p-12'
      : variant === 'compact'
        ? 'p-3'
        : 'p-5 sm:p-6';

  const logoMaxClass =
    variant === 'hero'
      ? 'max-h-[58%] max-w-[68%]'
      : variant === 'compact'
        ? 'max-h-[70%] max-w-[78%]'
        : 'max-h-[60%] max-w-[72%]';

  return (
    <div
      className={`relative flex h-full w-full items-center justify-center overflow-hidden ${paddingClass} ${className}`}
      style={{ background: CATEGORY_GLOW[channel.category] }}
    >
      {/* Subtle broadcast grid sheen (automatically skipped in Fire TV fast-path) */}
      <div
        aria-hidden="true"
        className="tv-grid-sheen pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.4) 1px, transparent 1px)',
          backgroundSize: variant === 'hero' ? '36px 36px' : '24px 24px',
        }}
      />

      {logoUrl ? (
        <img
          src={logoUrl}
          alt={channel.name}
          loading={variant === 'hero' ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            markLogoFailed(logoUrl);
            setFailedUrl(logoUrl);
          }}
          className={`tv-logo-img relative z-10 ${logoMaxClass} object-contain drop-shadow-[0_10px_24px_rgba(0,0,0,0.65)]`}
        />
      ) : (
        <div className="relative z-10 flex flex-col items-center gap-1.5 text-center">
          <span
            className={`font-display font-bold tracking-tight text-primary ${
              variant === 'hero'
                ? 'text-5xl sm:text-6xl'
                : variant === 'compact'
                  ? 'text-2xl'
                  : 'text-3xl sm:text-4xl'
            }`}
          >
            {channel.code}
          </span>
          <span className="max-w-[180px] truncate font-label text-xs font-semibold tracking-wider text-on-surface-variant uppercase">
            {channel.category}
          </span>
        </div>
      )}

      {showLiveBadge && (
        <div className="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-outline/80 bg-surface/95 px-2.5 py-1 backdrop-blur-md">
          <span className="h-2 w-2 rounded-full bg-live" aria-hidden="true" />
          <span className="font-label text-[11px] font-bold tracking-wide text-on-surface">
            LIVE
          </span>
        </div>
      )}

      {showSourceBadge && channel.sourceName && (
        <span className="absolute right-3 bottom-3 z-20 max-w-[65%] truncate rounded-md border border-outline/80 bg-surface/95 px-2.5 py-1 font-label text-[11px] font-semibold text-primary backdrop-blur-md">
          {channel.sourceName}
        </span>
      )}
    </div>
  );
});
