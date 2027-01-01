import { useEffect, useState } from 'react';
import { BreezyBrandMark, BreezyWordmark } from './BreezyBrandLogo';

interface SplashScreenProps {
  onDismiss: () => void;
}

/**
 * 10-foot Fire TV cold-start splash screen showcasing the Breezy TV stacked-play-button B mark.
 * Auto-dismisses cleanly after a brief beat and is immediately skippable with any remote key or click.
 */
export function SplashScreen({ onDismiss }: SplashScreenProps) {
  const [fading, setFading] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const fadeDelay = prefersReduced ? 220 : 950;
    const closeDelay = prefersReduced ? 320 : 1280;

    const fadeTimer = window.setTimeout(() => setFading(true), fadeDelay);
    const doneTimer = window.setTimeout(() => onDismiss(), closeDelay);

    const handleSkip = () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
      onDismiss();
    };

    window.addEventListener('keydown', handleSkip, { once: true });
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
      window.removeEventListener('keydown', handleSkip);
    };
  }, [onDismiss]);

  return (
    <div
      role="status"
      aria-label="Launching Breezy TV"
      onClick={onDismiss}
      className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-[#0B0D12] px-6 transition-opacity duration-300 ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, rgba(0, 212, 255, 0.16) 0%, rgba(0, 255, 178, 0.06) 28%, rgba(11, 13, 18, 0) 62%)',
        }}
      />

      <div className="relative flex flex-col items-center gap-6">
        {!imgFailed ? (
          <img
            src="/assets/aistudio/image_d6c1d1d7.png"
            alt="Breezy TV"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-56 w-56 rounded-3xl object-contain shadow-[0_24px_80px_rgba(0,212,255,0.22)] sm:h-64 sm:w-64"
          />
        ) : (
          <div className="flex flex-col items-center gap-5">
            <BreezyBrandMark size="xl" />
            <BreezyWordmark size="lg" />
          </div>
        )}

        <div className="flex flex-col items-center gap-2.5">
          <div className="h-1.5 w-48 overflow-hidden rounded-full bg-[#181C26]">
            <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-[#00D4FF] to-[#00FFB2]" />
          </div>
          <span className="font-body text-sm font-medium text-[#A0AAB8]">
            Loading verified live channels &amp; guide
          </span>
        </div>
      </div>
    </div>
  );
}
