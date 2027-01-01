import { memo } from 'react';
import {
  Clapperboard,
  Heart,
  Home,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Search,
  Settings,
  Tv,
} from 'lucide-react';
import type { NavRoute } from '../data/catalog';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';
import { BreezyBrandMark, BreezyWordmark } from './BreezyBrandLogo';

export { BreezyBrandMark };

interface NavigationRailProps {
  activeRoute: NavRoute;
  pinned: boolean;
  layout: AdaptiveLayoutState;
  onTogglePin: () => void;
  onNavigate: (route: NavRoute) => void;
}

const PRIMARY_ITEMS: { id: NavRoute; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'live', label: 'Live TV', icon: Radio },
  { id: 'movies', label: 'Movies', icon: Clapperboard },
  { id: 'series', label: 'Series', icon: Tv },
  { id: 'favorites', label: 'Favorites', icon: Heart },
  { id: 'search', label: 'Search', icon: Search },
];

/**
 * Adaptive Left Navigation Rail for Medium (foldables/tablets 600-839dp),
 * Expanded (>=840dp), and Fire TV 10-foot modes.
 * Automatically hidden on Compact (<600dp) phones where MobileBottomNav takes over.
 */
export const NavigationRail = memo(function NavigationRail({
  activeRoute,
  pinned,
  layout,
  onTogglePin,
  onNavigate,
}: NavigationRailProps) {
  if (layout.useBottomNav) return null;

  const effectiveActive: NavRoute = activeRoute === 'detail' ? 'series' : activeRoute;
  const isCompactRail = layout.widthClass === 'medium' && !pinned;
  const isTv = layout.isTvMode;

  return (
    <div
      className={`relative z-40 shrink-0 ${
        isTv
          ? pinned
            ? 'w-52'
            : 'w-16'
          : pinned
            ? 'w-64'
            : 'w-20'
      }`}
    >
      <aside
        aria-label="Primary Adaptive Navigation"
        data-tv-zone="rail"
        className={`group flex flex-col justify-between rounded-2xl border border-outline bg-surface-container-low/95 shadow-2xl backdrop-blur-xl transition-[width] duration-150 ease-[cubic-bezier(0.2,0,0,1)] ${
          isTv
            ? `tv-rail fixed top-[2.5vh] max-h-[95vh] overflow-y-auto px-2.5 py-3 ${
                pinned ? 'w-52' : 'w-16 focus-within:w-52 hover:w-52'
              }`
            : `sticky top-5 min-h-[calc(100vh-3rem)] px-3 py-6 ${
                pinned
                  ? 'w-64'
                  : isCompactRail
                    ? 'w-20 focus-within:w-60'
                    : 'w-20 hover:w-64 focus-within:w-64'
              }`
        }`}
      >
        <div className={isTv ? 'flex flex-col gap-3' : 'flex flex-col gap-6'}>
          {/* Brand Lockup */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className={`flex cursor-pointer items-center overflow-hidden rounded-xl px-1 py-1 text-left focus:outline-none ${
              isTv ? 'min-h-[2.5rem] gap-2.5' : 'min-h-[48px] gap-3.5'
            }`}
          >
            <BreezyBrandMark size={isTv ? 'sm' : 'md'} />
            <BreezyWordmark
              size={isTv ? 'sm' : 'md'}
              className={`transition-opacity duration-150 ${
                pinned
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
              }`}
            />
          </button>

          {/* Primary Nav Items */}
          <nav aria-label="Main sections" className={isTv ? 'flex flex-col gap-1' : 'flex flex-col gap-2'}>
            {PRIMARY_ITEMS.map(({ id, label, icon: Icon }) => {
              const isActive = effectiveActive === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onNavigate(id)}
                  className={`flex cursor-pointer items-center overflow-hidden rounded-xl text-left transition-colors duration-150 focus:outline-none ${
                    isTv ? 'min-h-[2.5rem] gap-3 px-2.5 py-2' : 'min-h-[48px] gap-4 px-3.5 py-3'
                  } ${
                    isActive
                      ? 'bg-primary text-on-primary shadow-lg'
                      : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                  }`}
                >
                  <Icon
                    className={isTv ? 'h-5 w-5 shrink-0' : 'h-6 w-6 shrink-0'}
                    strokeWidth={isActive ? 2.4 : 2}
                    aria-hidden="true"
                  />
                  <span
                    className={`font-body font-semibold whitespace-nowrap transition-opacity duration-150 ${
                      isTv ? 'text-[0.95rem]' : 'text-[18px]'
                    } ${
                      pinned
                        ? 'opacity-100'
                        : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Controls */}
        <div className={isTv ? 'mt-2 flex flex-col gap-1 border-t border-outline/60 pt-2.5' : 'flex flex-col gap-2 pt-6'}>
          <button
            type="button"
            onClick={onTogglePin}
            aria-pressed={pinned}
            aria-label={pinned ? 'Collapse navigation rail' : 'Keep navigation rail open'}
            className={`flex cursor-pointer items-center overflow-hidden rounded-xl text-left text-on-surface-variant transition-colors duration-150 hover:bg-surface-container-high hover:text-on-surface focus:outline-none ${
              isTv ? 'min-h-[2.4rem] gap-3 px-2.5 py-1.5' : 'min-h-[48px] gap-4 px-3.5 py-3'
            }`}
          >
            {pinned ? (
              <PanelLeftClose className={isTv ? 'h-5 w-5 shrink-0 text-primary' : 'h-6 w-6 shrink-0 text-primary'} aria-hidden="true" />
            ) : (
              <PanelLeftOpen className={isTv ? 'h-5 w-5 shrink-0' : 'h-6 w-6 shrink-0'} aria-hidden="true" />
            )}
            <span
              className={`font-body font-medium whitespace-nowrap transition-opacity duration-150 ${
                isTv ? 'text-[0.9rem]' : 'text-[17px]'
              } ${
                pinned
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
              }`}
            >
              {pinned ? 'Collapse' : 'Keep Open'}
            </span>
          </button>

          <button
            type="button"
            aria-current={effectiveActive === 'settings' ? 'page' : undefined}
            onClick={() => onNavigate('settings')}
            className={`flex cursor-pointer items-center overflow-hidden rounded-xl text-left transition-colors duration-150 focus:outline-none ${
              isTv ? 'min-h-[2.4rem] gap-3 px-2.5 py-1.5' : 'min-h-[48px] gap-4 px-3.5 py-3'
            } ${
              effectiveActive === 'settings'
                ? 'bg-primary text-on-primary shadow-lg'
                : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
            }`}
          >
            <Settings className={isTv ? 'h-5 w-5 shrink-0' : 'h-6 w-6 shrink-0'} aria-hidden="true" />
            <span
              className={`font-body font-semibold whitespace-nowrap transition-opacity duration-150 ${
                isTv ? 'text-[0.95rem]' : 'text-[18px]'
              } ${
                pinned
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
              }`}
            >
              Settings
            </span>
          </button>
        </div>
      </aside>
    </div>
  );
});

interface MobileTopBarProps {
  layout: AdaptiveLayoutState;
  onNavigate: (route: NavRoute) => void;
  onActivateVoiceSearch?: () => void;
}

export function MobileTopBar({ layout, onNavigate, onActivateVoiceSearch }: MobileTopBarProps) {
  if (!layout.useBottomNav) return null;

  return (
    <header className="flex items-center justify-between gap-3 py-1">
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className="flex min-h-[48px] cursor-pointer items-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <BreezyBrandMark size="sm" />
        <BreezyWordmark size="md" />
      </button>
      <div className="flex items-center gap-2">
        {onActivateVoiceSearch && (
          <button
            type="button"
            onClick={onActivateVoiceSearch}
            aria-label="Voice search"
            className="inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-xl border border-outline bg-surface-container/90 text-primary backdrop-blur-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Mic className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onNavigate('movies')}
          aria-label="Browse Movies"
          className="inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-xl border border-outline bg-surface-container/90 text-on-surface backdrop-blur-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Clapperboard className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}

interface MobileBottomNavProps {
  activeRoute: NavRoute;
  layout: AdaptiveLayoutState;
  onNavigate: (route: NavRoute) => void;
}

/**
 * Compact (<600dp) Phone Frosted-Glass Bottom Navigation Bar:
 * Home, Live TV, Search, Favorites, Settings — minimum 48dp touch targets & safe inset padding.
 */
export function MobileBottomNav({ activeRoute, layout, onNavigate }: MobileBottomNavProps) {
  if (!layout.useBottomNav) return null;

  const items: { id: NavRoute; label: string; icon: typeof Home }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'live', label: 'Live TV', icon: Radio },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'favorites', label: 'Favorites', icon: Heart },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const effectiveActive: NavRoute =
    activeRoute === 'detail' || activeRoute === 'movies' || activeRoute === 'series'
      ? 'home'
      : activeRoute;

  return (
    <nav
      aria-label="Mobile Navigation"
      className="safe-bottom-bar fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-outline bg-[#0B0D12]/90 px-2 pt-2 backdrop-blur-xl"
    >
      {items.map(({ id, label, icon: Icon }) => {
        const isActive = effectiveActive === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            aria-current={isActive ? 'page' : undefined}
            className={`flex min-h-[48px] min-w-[56px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-2 py-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isActive
                ? 'bg-primary/15 text-primary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Icon className="h-5 w-5 shrink-0" strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
            <span className="font-label text-[11px] font-semibold whitespace-nowrap">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
