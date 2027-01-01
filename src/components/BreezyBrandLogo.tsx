import { useId, useState } from 'react';

interface BreezyBrandMarkProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  glow?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 'h-9 w-9 rounded-xl',
  md: 'h-11 w-11 rounded-xl',
  lg: 'h-16 w-16 rounded-2xl',
  xl: 'h-24 w-24 rounded-3xl',
};

/**
 * Breezy TV Brand Mark:
 * Renders the exact Electric Cyan (#00D4FF) -> Neon Teal (#00FFB2) stacked-play-button "B" logo
 * on Dark Obsidian (#0B0D12), with an inline vector fallback if the PNG ever fails to load.
 */
export function BreezyBrandMark({
  size = 'md',
  glow = true,
  className = '',
}: BreezyBrandMarkProps) {
  const [imgError, setImgError] = useState(false);
  const uid = useId().replace(/:/g, '');
  const gradRibbon = `breezy-ribbon-${uid}`;
  const gradPlay = `breezy-play-${uid}`;

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden border border-[#00D4FF]/35 bg-[#0B0D12] ${
        glow ? 'shadow-[0_0_24px_rgba(0,212,255,0.28)]' : 'shadow-lg'
      } ${SIZE_MAP[size]} ${className}`}
    >
      {!imgError ? (
        <img
          src="/breezy-mark-192.png"
          alt="Breezy TV"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <svg
          viewBox="0 0 64 64"
          className="h-full w-full p-1.5"
          role="img"
          aria-label="Breezy TV Logo"
        >
          <defs>
            <linearGradient id={gradRibbon} x1="12%" y1="8%" x2="92%" y2="88%">
              <stop offset="0%" stopColor="#00D4FF" />
              <stop offset="52%" stopColor="#00E8DF" />
              <stop offset="100%" stopColor="#00FFB2" />
            </linearGradient>
            <linearGradient id={gradPlay} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
              <stop offset="22%" stopColor="#00D4FF" />
              <stop offset="100%" stopColor="#00FFB2" />
            </linearGradient>
          </defs>
          <path
            d="M17 31.5V12.2C17 7.8 21.8 5.2 25.5 7.5L47.8 21.2C51.2 23.3 51.2 28.2 47.8 30.3L22.2 45.8C19.2 47.6 17 50.8 17 54.2"
            fill="none"
            stroke={`url(#${gradRibbon})`}
            strokeWidth="5.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M42.2 33.8L47.8 37.3C51.2 39.4 51.2 44.3 47.8 46.4L25.5 60.1C21.8 62.4 17 59.8 17 55.4V42.4C17 38.8 18.9 35.5 22 33.7L43.5 20.6"
            fill="none"
            stroke={`url(#${gradRibbon})`}
            strokeWidth="5.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M25.5 16.4C25.5 15.1 26.9 14.3 28 15L38.3 21.3C39.3 21.9 39.3 23.4 38.3 24L28 30.3C26.9 31 25.5 30.2 25.5 28.9V16.4Z"
            fill={`url(#${gradPlay})`}
          />
          <path
            d="M25.5 38.4C25.5 37.1 26.9 36.3 28 37L38.3 43.3C39.3 43.9 39.3 45.4 38.3 46L28 52.3C26.9 53 25.5 52.2 25.5 50.9V38.4Z"
            fill={`url(#${gradPlay})`}
          />
        </svg>
      )}
    </div>
  );
}

interface BreezyWordmarkProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function BreezyWordmark({ className = '', size = 'md' }: BreezyWordmarkProps) {
  const textSize =
    size === 'lg'
      ? 'text-[30px] tracking-[0.06em]'
      : size === 'sm'
        ? 'text-[18px] tracking-[0.05em]'
        : 'text-[22px] tracking-[0.05em]';

  return (
    <span
      className={`inline-flex items-baseline gap-1.5 font-display font-bold whitespace-nowrap select-none ${textSize} ${className}`}
    >
      <span className="text-white">BREEZY</span>
      <span className="text-[#00D4FF]">TV</span>
    </span>
  );
}

interface BreezyBrandLockupProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  wordmarkClassName?: string;
}

export function BreezyBrandLockup({
  size = 'md',
  showWordmark = true,
  wordmarkClassName = '',
}: BreezyBrandLockupProps) {
  return (
    <div className="inline-flex items-center gap-3">
      <BreezyBrandMark size={size} />
      {showWordmark && <BreezyWordmark size={size} className={wordmarkClassName} />}
    </div>
  );
}
