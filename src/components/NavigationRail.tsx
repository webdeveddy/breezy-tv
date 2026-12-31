import {
  Clapperboard,
  Heart,
  Home,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Search,
  Settings,
  Tv,
} from 'lucide-react';
import type { NavRoute } from '../data/catalog';

interface NavigationRailProps {
  activeRoute: NavRoute;
  pinned: boolean;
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

export function BreezyBrandMark() {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary shadow-lg">
      <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current" aria-hidden="true">
        <path d="M6.5 3.5L17 7.5L6.5 11.5Z" />
        <path d="M6.5 12.5L18.5 16.5L6.5 20.5Z" />
      </svg>
    </div>
  );
}

export function NavigationRail({
  activeRoute,
  pinned,
  onTogglePin,
  onNavigate,
}: NavigationRailProps) {
  const effectiveActive: NavRoute = activeRoute === 'detail' ? 'series' : activeRoute;

  return (
    <aside
      aria-label="Primary TV Navigation"
      data-tv-zone="rail"
      className={`group z-30 hidden shrink-0 flex-col justify-between self-stretch rounded-2xl border border-outline bg-surface-container-low/85 px-3.5 py-7 shadow-2xl backdrop-blur-xl transition-[width] duration-200 ease-[cubic-bezier(0.2,0,0,1)] lg:flex ${
        pinned ? 'w-64' : 'w-20 hover:w-64 focus-within:w-64'
      }`}
    >
      <div className="flex flex-col gap-7">
        {/* Brand Lockup */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex cursor-pointer items-center gap-3.5 overflow-hidden rounded-xl px-1.5 py-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <BreezyBrandMark />
          <span
            className={`font-headline text-[24px] font-semibold tracking-tight text-on-surface whitespace-nowrap transition-opacity duration-200 ${
              pinned
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
            }`}
          >
            Breezy TV
          </span>
        </button>

        {/* Primary Nav Items */}
        <nav aria-label="Main sections" className="flex flex-col gap-2">
          {PRIMARY_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = effectiveActive === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onNavigate(id)}
                className={`flex cursor-pointer items-center gap-4 overflow-hidden rounded-xl px-3.5 py-3 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActive
                    ? 'bg-primary text-on-primary shadow-lg'
                    : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus:bg-surface-container-high focus:text-on-surface'
                }`}
              >
                <Icon className="h-6 w-6 shrink-0" strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
                <span
                  className={`font-body text-[19px] font-semibold whitespace-nowrap transition-opacity duration-200 ${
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
      <div className="flex flex-col gap-2 pt-6">
        <button
          type="button"
          onClick={onTogglePin}
          aria-pressed={pinned}
          aria-label={pinned ? 'Collapse navigation rail' : 'Keep navigation rail open'}
          className="flex cursor-pointer items-center gap-4 overflow-hidden rounded-xl px-3.5 py-3 text-left text-on-surface-variant transition-colors duration-150 hover:bg-surface-container-high hover:text-on-surface focus:bg-surface-container-high focus:text-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {pinned ? (
            <PanelLeftClose className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
          ) : (
            <PanelLeftOpen className="h-6 w-6 shrink-0" aria-hidden="true" />
          )}
          <span
            className={`font-body text-[18px] font-medium whitespace-nowrap transition-opacity duration-200 ${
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
          className={`flex cursor-pointer items-center gap-4 overflow-hidden rounded-xl px-3.5 py-3 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            effectiveActive === 'settings'
              ? 'bg-primary text-on-primary shadow-lg'
              : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface focus:bg-surface-container-high focus:text-on-surface'
          }`}
        >
          <Settings className="h-6 w-6 shrink-0" aria-hidden="true" />
          <span
            className={`font-body text-[19px] font-semibold whitespace-nowrap transition-opacity duration-200 ${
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
  );
}

interface MobileChromeProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
}

export function MobileTopBar({ onNavigate }: { onNavigate: (route: NavRoute) => void }) {
  return (
    <header className="flex items-center justify-between gap-3 py-1 lg:hidden">
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className="flex cursor-pointer items-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <BreezyBrandMark />
        <span className="font-headline text-[24px] font-semibold text-on-surface whitespace-nowrap">
          Breezy TV
        </span>
      </button>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onNavigate('search')}
          aria-label="Search titles"
          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-outline bg-surface-container/85 text-on-surface backdrop-blur-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Search className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          aria-label="Settings"
          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-outline bg-surface-container/85 text-on-surface backdrop-blur-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Settings className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}

export function MobileBottomNav({ activeRoute, onNavigate }: MobileChromeProps) {
  const items: { id: NavRoute; label: string; icon: typeof Home }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'live', label: 'Live', icon: Radio },
    { id: 'movies', label: 'Movies', icon: Clapperboard },
    { id: 'series', label: 'Series', icon: Tv },
    { id: 'favorites', label: 'Favorites', icon: Heart },
  ];

  const effectiveActive: NavRoute = activeRoute === 'detail' ? 'series' : activeRoute;

  return (
    <nav
      aria-label="Mobile Navigation"
      className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-outline bg-surface-container-low/95 px-3 py-2 backdrop-blur-xl lg:hidden"
    >
      {items.map(({ id, label, icon: Icon }) => {
        const isActive = effectiveActive === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            aria-current={isActive ? 'page' : undefined}
            className={`flex min-h-[44px] min-w-[56px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg px-2 transition-colors ${
              isActive ? 'text-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 2} aria-hidden="true" />
            <span className="font-label text-xs font-semibold whitespace-nowrap">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
