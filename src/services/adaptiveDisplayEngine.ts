import { readNativeDeviceInfo } from './windowClassEngine';

export type AutoAspectResolution = 'fit' | 'fill';
export type AspectMode = 'auto' | 'fit' | 'fill' | 'zoom' | '16:9' | 'stretch';

export type StreamSpeedTier = 'ultra-4k' | 'full-hd' | 'hd' | 'sd-saver';

export interface DeviceDisplayProfile {
  viewportWidth: number;
  viewportHeight: number;
  physicalWidth: number;
  physicalHeight: number;
  pixelRatio: number;
  aspectRatio: number;
  aspectLabel: string;
  maxResolutionHeight: 2160 | 1440 | 1080 | 720 | 480;
  resolutionLabel: string;
  deviceClass: '4K TV' | 'HD TV' | 'Ultrawide' | 'Tablet' | 'Mobile';
  supportsHdr: boolean;
}

export interface NetworkSpeedProfile {
  mbps: number;
  tier: StreamSpeedTier;
  tierLabel: string;
  maxHeightForSpeed: 2160 | 1080 | 720 | 480;
  recommendedBufferSec: number;
  abrBandwidthFactor: number;
  effectiveType: string;
  isMetered: boolean;
  source: 'hls-live' | 'network-api' | 'probe' | 'default';
}

export interface AdaptiveStreamDecision {
  targetMaxHeight: number;
  targetLabel: string;
  recommendedBufferSec: number;
  abrBandwidthFactor: number;
  resolvedAspectMode: AutoAspectResolution;
  aspectReason: string;
}

interface NetworkInformationLike extends EventTarget {
  type?: string;
  downlink?: number;
  effectiveType?: string;
  rtt?: number;
  saveData?: boolean;
}

function getNavigatorConnection(): NetworkInformationLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  return nav.connection ?? nav.mozConnection ?? nav.webkitConnection ?? null;
}

export function detectMeteredConnection(): boolean {
  const native = readNativeDeviceInfo();
  if (native !== null) return native.isMetered;
  const conn = getNavigatorConnection();
  if (!conn) return false;
  if (conn.saveData) return true;
  if (conn.type === 'cellular') return true;
  if (conn.effectiveType === '2g' || conn.effectiveType === '3g' || conn.effectiveType === 'slow-2g') {
    return true;
  }
  return false;
}

export function formatAspectRatioLabel(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return '16:9';
  if (ratio >= 2.2) return '21:9';
  if (ratio >= 2.08) return '20:9';
  if (ratio >= 1.92) return '19.5:9';
  if (ratio >= 1.7) return '16:9';
  if (ratio >= 1.52) return '16:10';
  if (ratio >= 1.25) return '4:3';
  if (ratio >= 0.92 && ratio <= 1.08) return '1:1';
  return 'Portrait';
}

/**
 * Auto-detects the watching device's screen resolution, pixel density, aspect ratio,
 * HDR capability, and display tier (Fire TV 4K, 1080p TV, Ultrawide, Tablet, Mobile).
 */
export function detectDeviceDisplayProfile(): DeviceDisplayProfile {
  if (typeof window === 'undefined') {
    return {
      viewportWidth: 1920,
      viewportHeight: 1080,
      physicalWidth: 1920,
      physicalHeight: 1080,
      pixelRatio: 1,
      aspectRatio: 16 / 9,
      aspectLabel: '16:9',
      maxResolutionHeight: 1080,
      resolutionLabel: '1080p',
      deviceClass: 'HD TV',
      supportsHdr: false,
    };
  }

  const dpr = Math.max(1, Math.min(4, window.devicePixelRatio || 1));
  const viewportWidth = Math.max(1, window.innerWidth || window.screen.width || 1920);
  const viewportHeight = Math.max(1, window.innerHeight || window.screen.height || 1080);

  // Use the larger of screen*dpr and viewport*dpr to accurately catch 4K Fire TVs scaled to 1080p CSS pixels
  const screenW = Math.round((window.screen?.width || viewportWidth) * dpr);
  const screenH = Math.round((window.screen?.height || viewportHeight) * dpr);
  const physicalWidth = Math.max(screenW, Math.round(viewportWidth * dpr));
  const physicalHeight = Math.max(screenH, Math.round(viewportHeight * dpr));

  const longSide = Math.max(physicalWidth, physicalHeight);
  const shortSide = Math.min(physicalWidth, physicalHeight);

  let maxResolutionHeight: DeviceDisplayProfile['maxResolutionHeight'] = 1080;
  let resolutionLabel = '1080p';
  if (longSide >= 3200 || shortSide >= 1800) {
    maxResolutionHeight = 2160;
    resolutionLabel = '4K (2160p)';
  } else if (longSide >= 2400 || shortSide >= 1300) {
    maxResolutionHeight = 1440;
    resolutionLabel = '1440p';
  } else if (longSide >= 1650 || shortSide >= 920) {
    maxResolutionHeight = 1080;
    resolutionLabel = '1080p';
  } else if (longSide >= 1150 || shortSide >= 640) {
    maxResolutionHeight = 720;
    resolutionLabel = '720p';
  } else {
    maxResolutionHeight = 480;
    resolutionLabel = '480p';
  }

  const aspectRatio = viewportWidth / viewportHeight;
  const aspectLabel = formatAspectRatioLabel(aspectRatio);

  let deviceClass: DeviceDisplayProfile['deviceClass'] = 'HD TV';
  if (viewportWidth < 640 || aspectRatio < 0.9) {
    deviceClass = 'Mobile';
  } else if (viewportWidth < 1024) {
    deviceClass = 'Tablet';
  } else if (aspectRatio >= 2.15) {
    deviceClass = 'Ultrawide';
  } else if (maxResolutionHeight >= 2160) {
    deviceClass = '4K TV';
  }

  const supportsHdr =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(dynamic-range: high)').matches;

  return {
    viewportWidth,
    viewportHeight,
    physicalWidth,
    physicalHeight,
    pixelRatio: dpr,
    aspectRatio,
    aspectLabel,
    maxResolutionHeight,
    resolutionLabel,
    deviceClass,
    supportsHdr,
  };
}

/**
 * Classifies measured internet speed (Mbps) into an adaptive streaming speed profile.
 */
export function buildNetworkSpeedProfile(
  mbps: number,
  source: NetworkSpeedProfile['source'],
  effectiveType = '4g',
  saveData = false
): NetworkSpeedProfile {
  const safeMbps = Number.isFinite(mbps) && mbps > 0 ? Math.round(mbps * 10) / 10 : 12;
  const isMetered = saveData || detectMeteredConnection();

  if (saveData || safeMbps < 3.5) {
    return {
      mbps: safeMbps,
      tier: 'sd-saver',
      tierLabel: 'Data Saver (480p)',
      maxHeightForSpeed: 480,
      recommendedBufferSec: 30,
      abrBandwidthFactor: 0.75,
      effectiveType,
      isMetered,
      source,
    };
  }

  if (safeMbps < 8) {
    return {
      mbps: safeMbps,
      tier: 'hd',
      tierLabel: 'HD Stream (720p)',
      maxHeightForSpeed: 720,
      recommendedBufferSec: 26,
      abrBandwidthFactor: 0.85,
      effectiveType,
      isMetered,
      source,
    };
  }

  if (safeMbps < 18) {
    return {
      mbps: safeMbps,
      tier: 'full-hd',
      tierLabel: 'Full HD (1080p)',
      maxHeightForSpeed: 1080,
      recommendedBufferSec: 20,
      abrBandwidthFactor: 0.9,
      effectiveType,
      isMetered,
      source,
    };
  }

  return {
    mbps: safeMbps,
    tier: 'ultra-4k',
    tierLabel: 'Ultra 4K Ready',
    maxHeightForSpeed: 2160,
    recommendedBufferSec: 22,
    abrBandwidthFactor: 0.95,
    effectiveType,
    isMetered,
    source,
  };
}

/**
 * Reads instant baseline network speed from the browser's Network Information API
 * (supplemented at runtime by real HLS segment throughput measurements).
 */
export function readInitialNetworkProfile(): NetworkSpeedProfile {
  const conn = getNavigatorConnection();
  if (conn && typeof conn.downlink === 'number' && conn.downlink > 0) {
    // Browser NetworkInformation caps downlink at 10 Mbps on some engines; treat >=10 Mbps on fast RTT as Full HD/4K capable until live HLS measures higher
    const reportedMbps =
      conn.downlink >= 10 && (conn.rtt === undefined || conn.rtt <= 60)
        ? 22
        : conn.downlink;
    return buildNetworkSpeedProfile(
      reportedMbps,
      'network-api',
      conn.effectiveType || '4g',
      Boolean(conn.saveData)
    );
  }
  return buildNetworkSpeedProfile(16, 'default', 'wifi', false);
}

/**
 * Subscribes to live device display resize/orientation changes and network speed changes.
 */
export function subscribeDeviceAndNetworkChanges(
  onDisplayChange: (profile: DeviceDisplayProfile) => void,
  onNetworkChange: (profile: NetworkSpeedProfile) => void
): () => void {
  let resizeTimer: number | null = null;
  const handleResize = () => {
    if (resizeTimer) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      onDisplayChange(detectDeviceDisplayProfile());
    }, 150);
  };

  const conn = getNavigatorConnection();
  const handleConnChange = () => {
    onNetworkChange(readInitialNetworkProfile());
  };

  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);
  conn?.addEventListener?.('change', handleConnChange);

  return () => {
    if (resizeTimer) window.clearTimeout(resizeTimer);
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('orientationchange', handleResize);
    conn?.removeEventListener?.('change', handleConnChange);
  };
}

/**
 * Lightweight active throughput/latency probe against the local/app endpoint
 * when navigator.connection is unavailable or when the user checks connection speed.
 */
export async function probeConnectionSpeed(): Promise<NetworkSpeedProfile> {
  const conn = getNavigatorConnection();
  const t0 = performance.now();
  try {
    const res = await fetch(`/api/health?t=${Date.now()}`, { cache: 'no-store' });
    await res.text();
    const rttMs = Math.max(1, performance.now() - t0);

    // If NetworkInformation API reports a concrete slower speed (e.g. cellular 2.4 Mbps), honor it
    if (conn && typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 10) {
      return buildNetworkSpeedProfile(
        conn.downlink,
        'network-api',
        conn.effectiveType || '4g',
        Boolean(conn.saveData)
      );
    }

    // Estimate conservative link tier from round-trip responsiveness until HLS segment metrics arrive
    const estMbps = rttMs <= 45 ? 35 : rttMs <= 110 ? 18 : rttMs <= 220 ? 9 : 4.5;
    return buildNetworkSpeedProfile(
      estMbps,
      'probe',
      conn?.effectiveType || (rttMs <= 80 ? 'wifi' : '4g'),
      Boolean(conn?.saveData)
    );
  } catch {
    return readInitialNetworkProfile();
  }
}

/**
 * Automatically selects the ideal aspect ratio fit ('fit' vs 'fill') by comparing
 * the incoming video stream's natural aspect ratio against the watching device's viewport.
 */
export function computeAutoAspectMode(
  videoWidth: number,
  videoHeight: number,
  display: DeviceDisplayProfile
): { mode: AutoAspectResolution; reason: string } {
  if (!videoWidth || !videoHeight || videoWidth <= 0 || videoHeight <= 0) {
    return { mode: 'fit', reason: `${display.aspectLabel} native fit` };
  }

  const videoRatio = videoWidth / videoHeight;
  const screenRatio = display.aspectRatio;
  const videoLabel = formatAspectRatioLabel(videoRatio);

  // Portrait mobile / vertical tablet: always keep full widescreen frame uncropped
  if (screenRatio < 1) {
    return { mode: 'fit', reason: `Fit ${videoLabel} on portrait screen` };
  }

  const relativeDiff = Math.abs(screenRatio - videoRatio) / Math.max(screenRatio, videoRatio);

  // Exact or near-exact match (<= 5% diff, e.g., 16:9 stream on 16:9 Fire TV)
  if (relativeDiff <= 0.05) {
    return { mode: 'fit', reason: `Exact ${videoLabel} match` };
  }

  // Subtle mismatch (5% to 15%, e.g., 16:9 video on 16:10 or 18.5:9 screen): gently fill to eliminate thin bars without clipping faces/UI
  if (relativeDiff <= 0.15) {
    return { mode: 'fill', reason: `Fill ${display.aspectLabel} screen` };
  }

  // Large mismatch (> 15%, e.g., 4:3 classic TV or 21:9 cinema on 16:9 TV): preserve original framing
  return { mode: 'fit', reason: `Preserve ${videoLabel} framing` };
}

/**
 * Combines device display resolution, available internet speed, and user settings
 * into a single deterministic adaptive streaming decision.
 */
export function computeAdaptiveStreamDecision(params: {
  display: DeviceDisplayProfile;
  network: NetworkSpeedProfile;
  videoWidth: number;
  videoHeight: number;
  autoResolution: boolean;
  autoStreamSpeed: boolean;
  hdrStreaming: boolean;
  cellularQualityCap?: 'auto' | 'unlimited' | '720p' | '480p';
}): AdaptiveStreamDecision {
  let targetMaxHeight = 2160;

  if (!params.hdrStreaming) {
    targetMaxHeight = Math.min(targetMaxHeight, 1080);
  }
  if (params.autoResolution) {
    targetMaxHeight = Math.min(targetMaxHeight, params.display.maxResolutionHeight);
  }
  if (params.autoStreamSpeed) {
    targetMaxHeight = Math.min(targetMaxHeight, params.network.maxHeightForSpeed);
  }

  // Enforce Cellular / Metered Data Saver cap when on mobile data
  if (params.network.isMetered && params.cellularQualityCap && params.cellularQualityCap !== 'unlimited') {
    if (params.cellularQualityCap === '480p') {
      targetMaxHeight = Math.min(targetMaxHeight, 480);
    } else if (params.cellularQualityCap === '720p') {
      targetMaxHeight = Math.min(targetMaxHeight, 720);
    } else if (params.cellularQualityCap === 'auto') {
      targetMaxHeight = Math.min(targetMaxHeight, 720);
    }
  }

  const targetLabel =
    targetMaxHeight >= 2160
      ? '4K (2160p)'
      : targetMaxHeight >= 1440
        ? '1440p'
        : targetMaxHeight >= 1080
          ? '1080p'
          : targetMaxHeight >= 720
            ? '720p'
            : '480p';

  const aspect = computeAutoAspectMode(params.videoWidth, params.videoHeight, params.display);

  return {
    targetMaxHeight,
    targetLabel,
    recommendedBufferSec: params.autoStreamSpeed ? params.network.recommendedBufferSec : 20,
    abrBandwidthFactor: params.autoStreamSpeed ? params.network.abrBandwidthFactor : 0.9,
    resolvedAspectMode: aspect.mode,
    aspectReason: aspect.reason,
  };
}

/**
 * Finds the highest HLS level index whose height does not exceed targetMaxHeight.
 * Returns -1 (no cap) if levels are unavailable or all levels exceed the cap (picks lowest).
 */
export function findHlsAutoLevelCap(
  levels: ReadonlyArray<{ height?: number; bitrate?: number }>,
  targetMaxHeight: number
): number {
  if (!levels || levels.length === 0) return -1;

  let bestIdx = -1;
  let bestHeight = -1;
  let lowestIdx = 0;
  let lowestHeight = Number.POSITIVE_INFINITY;

  for (let i = 0; i < levels.length; i++) {
    const h = levels[i].height || Math.round((levels[i].bitrate || 0) / 4000);
    if (h > 0 && h < lowestHeight) {
      lowestHeight = h;
      lowestIdx = i;
    }
    if (h > 0 && h <= targetMaxHeight && h >= bestHeight) {
      bestHeight = h;
      bestIdx = i;
    }
  }

  if (bestIdx !== -1) return bestIdx;
  return lowestHeight < Number.POSITIVE_INFINITY ? lowestIdx : -1;
}
