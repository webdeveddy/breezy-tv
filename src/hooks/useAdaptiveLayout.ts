import { useEffect, useState } from 'react';
import {
  applyRootEnvironmentFlags,
  computeAdaptiveLayoutState,
  type AdaptiveLayoutState,
  type FoldablePosture,
  type SafeWindowInsets,
} from '../services/windowClassEngine';

/**
 * Reactive hook tracking real-time Material 3 Window Size Classes, TV mode,
 * foldable hinge postures (flat / tabletop / book), Low-RAM tier, and edge-to-edge WindowInsets.
 */
export function useAdaptiveLayout(): AdaptiveLayoutState {
  const [layout, setLayout] = useState<AdaptiveLayoutState>(() => {
    const initial = computeAdaptiveLayoutState();
    applyRootEnvironmentFlags(initial);
    return initial;
  });

  useEffect(() => {
    let rafId: number | null = null;
    const update = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const next = computeAdaptiveLayoutState();
        applyRootEnvironmentFlags(next);
        setLayout(next);
      });
    };

    const onNativeInsets = (evt: Event) => {
      const detail = (evt as CustomEvent<Partial<SafeWindowInsets>>).detail;
      if (detail) {
        window.__breezyNativeInsets = {
          top: Number(detail.top) || 0,
          right: Number(detail.right) || 0,
          bottom: Number(detail.bottom) || 0,
          left: Number(detail.left) || 0,
        };
        update();
      }
    };

    const onNativePosture = (evt: Event) => {
      const detail = (
        evt as CustomEvent<{
          posture?: FoldablePosture;
          hingeTopPx?: number | null;
          hingeBottomPx?: number | null;
        }>
      ).detail;
      if (detail?.posture) {
        window.__breezyFoldPosture = {
          posture: detail.posture,
          hingeTopPx: detail.hingeTopPx ?? null,
          hingeBottomPx: detail.hingeBottomPx ?? null,
        };
        update();
      }
    };

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.addEventListener('breezy-window-insets', onNativeInsets);
    window.addEventListener('breezy-posture-change', onNativePosture);

    const vv = window.visualViewport;
    vv?.addEventListener('resize', update);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.removeEventListener('breezy-window-insets', onNativeInsets);
      window.removeEventListener('breezy-posture-change', onNativePosture);
      vv?.removeEventListener('resize', update);
    };
  }, []);

  return layout;
}
