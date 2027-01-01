export type WindowWidthSizeClass = 'compact' | 'medium' | 'expanded';
export type WindowHeightSizeClass = 'compact' | 'medium' | 'expanded';
export type FoldablePosture = 'flat' | 'tabletop' | 'book';

export interface SafeWindowInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface NativeDeviceInfo {
  isTvMode: boolean;
  isLowRam: boolean;
  isMetered: boolean;
  sdkInt: number;
  supportsPiP: boolean;
  density?: number;
  physicalWidth?: number;
  physicalHeight?: number;
}

export interface AdaptiveLayoutState {
  width: number;
  height: number;
  widthClass: WindowWidthSizeClass;
  heightClass: WindowHeightSizeClass;
  isTvMode: boolean;
  isTouchDevice: boolean;
  isLowRam: boolean;
  isLandscape: boolean;
  posture: FoldablePosture;
  hingeTopPx: number | null;
  hingeBottomPx: number | null;
  insets: SafeWindowInsets;
  posterColumns: number;
  cardColumns: number;
  useBottomNav: boolean;
  useSplitLiveGuide: boolean;
}

declare global {
  interface Window {
    __breezyNativeInsets?: SafeWindowInsets;
    __breezyFoldPosture?: {
      posture: FoldablePosture;
      hingeTopPx: number | null;
      hingeBottomPx: number | null;
    };
  }
}

/**
 * Material 3 Window Width Size Class (<600dp Compact, 600-839dp Medium, >=840dp Expanded).
 * Never hardcodes any phone model dimensions.
 */
export function computeWidthSizeClass(widthPx: number): WindowWidthSizeClass {
  if (widthPx < 600) return 'compact';
  if (widthPx < 840) return 'medium';
  return 'expanded';
}

export function computeHeightSizeClass(heightPx: number): WindowHeightSizeClass {
  if (heightPx < 480) return 'compact';
  if (heightPx < 900) return 'medium';
  return 'expanded';
}

/**
 * Reads native Android TV / Low-RAM / Metered capabilities exposed by MainActivity.java.
 */
export function readNativeDeviceInfo(): NativeDeviceInfo | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.BreezyFireRemote as
    | (typeof window.BreezyFireRemote & { getDeviceInfo?: () => string })
    | undefined;
  if (!bridge?.getDeviceInfo) return null;
  try {
    const raw = bridge.getDeviceInfo();
    const parsed = JSON.parse(raw) as Partial<NativeDeviceInfo>;
    return {
      isTvMode: Boolean(parsed.isTvMode),
      isLowRam: Boolean(parsed.isLowRam),
      isMetered: Boolean(parsed.isMetered),
      sdkInt: Number(parsed.sdkInt) || 34,
      supportsPiP: Boolean(parsed.supportsPiP),
      density: typeof parsed.density === 'number' ? parsed.density : undefined,
      physicalWidth: typeof parsed.physicalWidth === 'number' ? parsed.physicalWidth : undefined,
      physicalHeight: typeof parsed.physicalHeight === 'number' ? parsed.physicalHeight : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Detects Android TV / Amazon Fire TV mode via native UiModeManager/Leanback first,
 * falling back to Fire OS user-agent / non-touch TV pointer heuristics on Web.
 */
export function detectTvMode(): boolean {
  const native = readNativeDeviceInfo();
  if (native !== null) return native.isTvMode;

  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/\b(AFT[A-Z0-9]+|Amazon Fire|FireTV|Android TV|GoogleTV|BRAVIA|SMART-TV|Leanback)\b/i.test(ua)) {
    return true;
  }

  // Non-touch wide 16:9 viewport with no fine pointer is likely a TV browser
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const noHover =
    typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches;
  const hasTouch = 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;

  if (!hasTouch && coarsePointer && noHover && window.innerWidth >= 960) {
    return true;
  }

  return false;
}

export function detectLowRamDevice(): boolean {
  const native = readNativeDeviceInfo();
  if (native !== null) return native.isLowRam;
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) return true;
  if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 2) {
    return true;
  }
  return false;
}

export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    (navigator.maxTouchPoints ?? 0) > 0 ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
  );
}

/**
 * Detects foldable tabletop or book posture via native Jetpack WindowManager bridge
 * or Web CSS Viewport Segments API.
 */
export function detectFoldablePosture(width: number, height: number): {
  posture: FoldablePosture;
  hingeTopPx: number | null;
  hingeBottomPx: number | null;
} {
  if (typeof window !== 'undefined' && window.__breezyFoldPosture) {
    return window.__breezyFoldPosture;
  }

  if (typeof window !== 'undefined') {
    const winWithViewport = window as Window & {
      viewport?: { segments?: ReadonlyArray<DOMRect> };
    };
    const segments = winWithViewport.viewport?.segments;
    if (segments && segments.length >= 2) {
      const first = segments[0];
      const second = segments[1];
      // Horizontal hinge -> Tabletop posture (upper segment + lower segment)
      if (second.top >= first.bottom - 2 && Math.abs(first.left - second.left) < 20) {
        return {
          posture: 'tabletop',
          hingeTopPx: Math.round(first.bottom),
          hingeBottomPx: Math.round(second.top),
        };
      }
      // Vertical hinge -> Book posture (left segment + right segment)
      if (second.left >= first.right - 2) {
        return {
          posture: 'book',
          hingeTopPx: null,
          hingeBottomPx: null,
        };
      }
    }

    if (typeof window.matchMedia === 'function') {
      if (window.matchMedia('(vertical-viewport-segments: 2)').matches) {
        return {
          posture: 'tabletop',
          hingeTopPx: Math.round(height / 2),
          hingeBottomPx: Math.round(height / 2),
        };
      }
      if (window.matchMedia('(horizontal-viewport-segments: 2)').matches) {
        return {
          posture: 'book',
          hingeTopPx: null,
          hingeBottomPx: null,
        };
      }
    }
  }

  void width;
  return { posture: 'flat', hingeTopPx: null, hingeBottomPx: null };
}

/**
 * Dynamically calculates poster grid columns from available content width
 * (2–3 on phones, 3–4 on foldables/small tablets, 4–6 on large tablets/TV).
 */
export function computePosterColumns(contentWidth: number, isTvMode: boolean): number {
  if (isTvMode) return 6;
  if (contentWidth < 420) return 2;
  if (contentWidth < 600) return 3;
  if (contentWidth < 840) return 4;
  if (contentWidth < 1120) return 5;
  return 6;
}

/**
 * Dynamically calculates 16:9 card grid columns from available content width.
 */
export function computeCardColumns(contentWidth: number, isTvMode: boolean): number {
  if (isTvMode) return 4;
  if (contentWidth < 520) return 1;
  if (contentWidth < 840) return 2;
  if (contentWidth < 1120) return 3;
  return 4;
}

export function computeAdaptiveLayoutState(): AdaptiveLayoutState {
  const width = typeof window !== 'undefined' ? Math.max(320, window.innerWidth) : 1280;
  const height = typeof window !== 'undefined' ? Math.max(320, window.innerHeight) : 720;
  const isTvMode = detectTvMode();
  const isTouchDevice = detectTouchDevice();
  const isLowRam = detectLowRamDevice();
  const widthClass = isTvMode ? 'expanded' : computeWidthSizeClass(width);
  const heightClass = computeHeightSizeClass(height);
  const isLandscape = width >= height;
  const useBottomNav = !isTvMode && widthClass === 'compact';
  const useSplitLiveGuide = isTvMode || widthClass !== 'compact';
  const railReserve = useBottomNav ? 0 : widthClass === 'medium' ? 96 : 120;
  const contentWidth = Math.max(280, width - railReserve - 32);
  const fold = detectFoldablePosture(width, height);
  const insets: SafeWindowInsets =
    (typeof window !== 'undefined' && window.__breezyNativeInsets) || {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    };

  return {
    width,
    height,
    widthClass,
    heightClass,
    isTvMode,
    isTouchDevice,
    isLowRam,
    isLandscape,
    posture: fold.posture,
    hingeTopPx: fold.hingeTopPx,
    hingeBottomPx: fold.hingeBottomPx,
    insets,
    posterColumns: computePosterColumns(contentWidth, isTvMode),
    cardColumns: computeCardColumns(contentWidth, isTvMode),
    useBottomNav,
    useSplitLiveGuide,
  };
}

const DEFAULT_VIEWPORT_CONTENT = 'width=device-width, initial-scale=1.0, viewport-fit=cover';
const TV_OVERVIEW_VIEWPORT_CONTENT = 'width=1440, viewport-fit=cover';
const TV_TARGET_WIDTH = 1440;
const TV_TARGET_HEIGHT = 810;

/**
 * Applies native WindowInsets (dp), Low-RAM class, and Fire TV / Firestick-only
 * 100% full-menu zoom-out scaling onto the document root cleanly.
 * Mobile, foldable, tablet, and desktop layouts remain 100% unmodified.
 */
export function applyRootEnvironmentFlags(state: AdaptiveLayoutState): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('low-ram-mode', state.isLowRam);
  root.classList.toggle('tv-mode', state.isTvMode);
  root.dataset.windowClass = state.widthClass;
  root.dataset.posture = state.posture;

  const viewportMeta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (state.isTvMode) {
    if (viewportMeta && viewportMeta.getAttribute('content') !== TV_OVERVIEW_VIEWPORT_CONTENT) {
      viewportMeta.setAttribute('content', TV_OVERVIEW_VIEWPORT_CONTENT);
    }
    // Firestick / Android TV only: calibrate root rem scale against 1440x810 overview so
    // even 960x540 Fire OS WebViews display 100% of the menu & home rows without clipping.
    const ratio = Math.min(state.width / TV_TARGET_WIDTH, state.height / TV_TARGET_HEIGHT);
    const tvFontSizePx = Math.max(9.5, Math.min(13.5, ratio * 13.5));
    root.style.fontSize = `${tvFontSizePx.toFixed(2)}px`;
    root.style.setProperty('--tv-ui-scale', (tvFontSizePx / 16).toFixed(3));
  } else {
    if (viewportMeta && viewportMeta.getAttribute('content') === TV_OVERVIEW_VIEWPORT_CONTENT) {
      viewportMeta.setAttribute('content', DEFAULT_VIEWPORT_CONTENT);
    }
    root.style.fontSize = '';
    root.style.removeProperty('--tv-ui-scale');
  }

  if (state.insets.top > 0 || state.insets.bottom > 0 || state.insets.left > 0 || state.insets.right > 0) {
    root.style.setProperty('--native-inset-top', `${state.insets.top}px`);
    root.style.setProperty('--native-inset-right', `${state.insets.right}px`);
    root.style.setProperty('--native-inset-bottom', `${state.insets.bottom}px`);
    root.style.setProperty('--native-inset-left', `${state.insets.left}px`);
  }
}
