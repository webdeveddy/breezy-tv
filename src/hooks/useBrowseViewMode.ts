import { startTransition, useCallback, useEffect, useState } from 'react';

export type BrowseViewMode = 'grid' | 'list';

const VIEW_MODE_STORAGE_KEY = 'breezy_tv_view_mode_v1';
const VIEW_MODE_EVENT = 'breezy-view-mode-change';

function readStoredViewMode(): BrowseViewMode {
  try {
    const raw = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return raw === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

/**
 * Shared persisted Grid / List browse preference across all navigation views
 * (Home, Live TV, Movies, Series, Search, Favorites).
 */
export function useBrowseViewMode() {
  const [viewMode, setViewModeState] = useState<BrowseViewMode>(readStoredViewMode);

  useEffect(() => {
    const onSync = (evt: Event) => {
      const next = (evt as CustomEvent<BrowseViewMode>).detail;
      if (next === 'grid' || next === 'list') {
        setViewModeState(next);
      }
    };
    window.addEventListener(VIEW_MODE_EVENT, onSync);
    return () => window.removeEventListener(VIEW_MODE_EVENT, onSync);
  }, []);

  const setViewMode = useCallback((next: BrowseViewMode) => {
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota errors
    }
    startTransition(() => {
      setViewModeState(next);
    });
    window.dispatchEvent(new CustomEvent<BrowseViewMode>(VIEW_MODE_EVENT, { detail: next }));
  }, []);

  return { viewMode, setViewMode };
}
