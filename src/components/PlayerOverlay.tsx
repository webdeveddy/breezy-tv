import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FastForward,
  ListVideo,
  Lock,
  Mic,
  Minimize2,
  Moon,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Rewind,
  RotateCw,
  Settings2,
  SkipForward,
  Sun,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  EXTERNAL_PLAYERS,
  buildAndroidExternalPlayerIntent,
  type ExternalPlayerTarget,
} from '../services/githubUpdaterClient';
import {
  buildNetworkSpeedProfile,
  computeAdaptiveStreamDecision,
  detectDeviceDisplayProfile,
  findHlsAutoLevelCap,
  probeConnectionSpeed,
  readInitialNetworkProfile,
  subscribeDeviceAndNetworkChanges,
  type AspectMode,
  type DeviceDisplayProfile,
  type NetworkSpeedProfile,
} from '../services/adaptiveDisplayEngine';
import {
  SLEEP_TIMER_PRESETS,
  type LiveChannel,
  type SettingsState,
  type SleepTimerMinutes,
  type StreamSource,
} from '../data/catalog';
import {
  COMPLETION_THRESHOLD_PERCENT,
  formatTimecode,
} from '../services/playbackStore';
import {
  mapKeyboardEventToFireAction,
  type FireRemoteAction,
} from '../services/fireTvRemote';
import type { SourceLoadStatus, SourceRegistryConfig } from '../services/sourceRegistry';
import type { AdaptiveLayoutState } from '../services/windowClassEngine';
import { BreezyBrandMark } from './BreezyBrandLogo';
import { InPlayerTvGuide } from './InPlayerTvGuide';

export interface NextEpisodeTarget {
  mediaId: string;
  episodeId: string;
  label: string;
  title: string;
  image: string;
  duration: string;
  durationSec: number;
  sources: StreamSource[];
}

export interface PlayerSession {
  mediaId: string;
  episodeId?: string;
  title: string;
  subtitle: string;
  image?: string;
  quality: string;
  sources: StreamSource[];
  isLive?: boolean;
  resumeTimeSec?: number;
  fallbackDurationSec?: number;
  nextEpisode?: NextEpisodeTarget;
}

interface PlayerOverlayProps {
  layout: AdaptiveLayoutState;
  session: PlayerSession;
  settings: SettingsState;
  liveChannels?: LiveChannel[];
  favoriteIds?: string[];
  sourceConfig?: SourceRegistryConfig;
  sourceStatuses?: Record<string, SourceLoadStatus>;
  onToggleFavorite?: (id: string, label: string) => void;
  onLoadServerOnDemand?: (sourceId: string, options?: { bypassCache?: boolean }) => Promise<void>;
  onSelectChannel?: (channel: LiveChannel) => void;
  onSaveProgress: (
    mediaId: string,
    positionSec: number,
    durationSec: number,
    episodeId?: string
  ) => void;
  onPlayNextEpisode?: (next: NextEpisodeTarget) => void;
  onStreamDead?: (url: string, title: string) => void;
  onChannelStep?: (delta: 1 | -1) => void;
  onActivateVoiceSearch?: () => void;
  sleepTimerRemainingSec?: number | null;
  onSetSleepTimer?: (minutes: SleepTimerMinutes) => void;
  onExtendSleepTimer?: (extraMinutes: number) => void;
  onClose: () => void;
}

type ActiveDrawer = null | 'picture' | 'audio' | 'sleep' | 'tools';

interface QualityOption {
  levelIndex: number; // -1 = Auto
  label: string;
}

interface AudioOption {
  trackIndex: number;
  label: string;
}

interface SubtitleOption {
  trackIndex: number; // -1 = Off
  label: string;
}

interface NativePlayerBridge {
  enterPiP?: () => boolean;
  setPlaybackActive?: (active: boolean) => void;
  setOrientation?: (mode: 'landscape' | 'portrait' | 'sensor') => void;
  hasNativeProxy?: () => boolean;
}

const ASPECT_LABELS: Record<AspectMode, string> = {
  auto: 'Auto',
  fit: 'Fit Screen',
  fill: 'Fill Screen',
  zoom: 'Zoom',
  '16:9': '16:9',
  stretch: 'Stretch',
};

const ASPECT_DESCRIPTIONS: Record<AspectMode, string> = {
  auto: 'Automatically chooses the best fit for your screen',
  fit: 'Shows the full picture without cropping any edges',
  fill: 'Fills the entire screen edge to edge',
  zoom: 'Zooms in closer on wide cinema bars',
  '16:9': 'Locks picture to standard 16:9 widescreen',
  stretch: 'Stretches video to match screen dimensions',
};

const ASPECT_ORDER: AspectMode[] = ['auto', 'fit', 'fill', 'zoom', '16:9', 'stretch'];

function getNativeBridge(): NativePlayerBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.BreezyFireRemote as (typeof window.BreezyFireRemote & NativePlayerBridge) | undefined;
}

function formatSleepCountdown(seconds: number, compact = false): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (compact) {
    if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
    if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
    return `${secs}s`;
  }
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function isHlsVideoCodecSupported(videoCodec?: string): boolean {
  if (!videoCodec || !videoCodec.trim()) return true;
  const clean = videoCodec.trim();
  if (typeof window !== 'undefined' && typeof window.MediaSource?.isTypeSupported === 'function') {
    if (window.MediaSource.isTypeSupported(`video/mp4; codecs="${clean}"`)) {
      return true;
    }
    if (window.MediaSource.isTypeSupported(`video/mp2t; codecs="${clean}"`)) {
      return true;
    }
    return false;
  }
  return /^avc/i.test(clean);
}

export function PlayerOverlay({
  layout,
  session,
  settings,
  liveChannels = [],
  favoriteIds = [],
  sourceConfig,
  sourceStatuses,
  onToggleFavorite,
  onLoadServerOnDemand,
  onSelectChannel,
  onSaveProgress,
  onPlayNextEpisode,
  onStreamDead,
  onChannelStep,
  onActivateVoiceSearch,
  sleepTimerRemainingSec = null,
  onSetSleepTimer,
  onExtendSleepTimer,
  onClose,
}: PlayerOverlayProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const osdTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const connectWatchdogRef = useRef<number | null>(null);
  const blankVideoWatchdogRef = useRef<number | null>(null);
  const blankVideoRecoveryCountRef = useRef<number>(0);
  const seekBadgeTimerRef = useRef<number | null>(null);
  const unlockHintTimerRef = useRef<number | null>(null);
  const doubleTapTimerRef = useRef<number | null>(null);
  const rippleTimerRef = useRef<number | null>(null);
  const retryAttemptRef = useRef<number>(0);
  const mediaRecoveryCountRef = useRef<number>(0);
  const openedAtRef = useRef<number>(performance.now());
  const userPausedRef = useRef<boolean>(false);
  const autoResumeCountRef = useRef<number>(0);
  const playFocusTimerRef = useRef<number | null>(null);
  const drawerTriggerRef = useRef<HTMLElement | null>(null);
  const playBtnRef = useRef<HTMLButtonElement | null>(null);
  const retryBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastSavedSecRef = useRef<number>(0);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' | 'center' }>({
    time: 0,
    side: 'center',
  });
  const gestureRef = useRef<{
    mode: 'none' | 'brightness' | 'volume' | 'pinch';
    startY: number;
    startValue: number;
    startPinchDist: number;
    startZoom: number;
    moved: boolean;
  }>({
    mode: 'none',
    startY: 0,
    startValue: 1,
    startPinchDist: 0,
    startZoom: 1,
    moved: false,
  });

  const [sourceIndex, setSourceIndex] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isBuffering, setIsBuffering] = useState(true);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const [currentTime, setCurrentTime] = useState(session.resumeTimeSec ?? 0);
  const [duration, setDuration] = useState(session.fallbackDurationSec ?? 600);
  const [bufferedPercent, setBufferedPercent] = useState(0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [brightness, setBrightness] = useState(1);

  const [osdVisible, setOsdVisible] = useState(true);
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [seekBadge, setSeekBadge] = useState<string | null>(null);
  const [gestureHud, setGestureHud] = useState<{ kind: 'brightness' | 'volume'; percent: number } | null>(null);
  const [seekRipple, setSeekRipple] = useState<{ side: 'left' | 'right'; label: string } | null>(null);

  // Mobile player features: Screen Lock, Pinch Zoom, Fullscreen / Rotation
  const [screenLocked, setScreenLocked] = useState(false);
  const [showUnlockHint, setShowUnlockHint] = useState(false);
  const [pinchZoomScale, setPinchZoomScale] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [forcedLandscape, setForcedLandscape] = useState(false);

  const [qualityOptions, setQualityOptions] = useState<QualityOption[]>([
    { levelIndex: -1, label: 'Auto' },
    { levelIndex: 2, label: '1080p' },
    { levelIndex: 1, label: '720p' },
  ]);
  const [selectedQuality, setSelectedQuality] = useState<number>(-1);
  const [activeRenditionLabel, setActiveRenditionLabel] = useState<string>(session.quality);

  const [audioOptions, setAudioOptions] = useState<AudioOption[]>([
    {
      trackIndex: 0,
      label: settings.dolbyAtmos ? 'English (Dolby Atmos)' : 'English (Stereo)',
    },
    { trackIndex: 1, label: 'Original Audio' },
  ]);
  const [selectedAudio, setSelectedAudio] = useState<number>(0);

  const [subtitleOptions, setSubtitleOptions] = useState<SubtitleOption[]>([
    { trackIndex: -1, label: 'Off' },
  ]);
  const [selectedSubtitle, setSelectedSubtitle] = useState<number>(-1);
  const [useCorsProxy, setUseCorsProxy] = useState<boolean>(false);
  const [aspectMode, setAspectMode] = useState<AspectMode>(
    settings.autoAspectRatio ? 'auto' : 'fit'
  );

  // Auto-detected device screen & live internet speed telemetry
  const [displayProfile, setDisplayProfile] = useState<DeviceDisplayProfile>(() =>
    detectDeviceDisplayProfile()
  );
  const [networkProfile, setNetworkProfile] = useState<NetworkSpeedProfile>(() =>
    readInitialNetworkProfile()
  );
  const [videoDims, setVideoDims] = useState<{ width: number; height: number }>({
    width: 1920,
    height: 1080,
  });
  const lastBandwidthUpdateRef = useRef<number>(0);

  const adaptiveDecision = computeAdaptiveStreamDecision({
    display: displayProfile,
    network: networkProfile,
    videoWidth: videoDims.width,
    videoHeight: videoDims.height,
    autoResolution: settings.autoResolution,
    autoStreamSpeed: settings.autoStreamSpeed,
    hdrStreaming: settings.hdrStreaming,
    cellularQualityCap: settings.cellularQualityCap,
  });

  const [upNextCountdown, setUpNextCountdown] = useState<number | null>(null);
  const [upNextDismissed, setUpNextDismissed] = useState(false);

  const currentSource = session.sources[sourceIndex] ?? session.sources[0];
  const isTabletop = !layout.isTvMode && layout.posture === 'tabletop';
  const hingeTopPx = isTabletop
    ? Math.max(180, Math.min(layout.height - 200, layout.hingeTopPx ?? Math.round(layout.height * 0.48)))
    : null;
  const hingeBottomPx = isTabletop
    ? Math.max(hingeTopPx ?? 180, layout.hingeBottomPx ?? hingeTopPx ?? Math.round(layout.height * 0.5))
    : null;

  const canEnterPiP =
    !layout.isTvMode &&
    (Boolean(getNativeBridge()?.enterPiP) ||
      (typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled));

  // Notify native Android activity whether playback is active (enables seamless auto-PiP on Home press)
  useEffect(() => {
    const bridge = getNativeBridge();
    bridge?.setPlaybackActive?.(isPlaying && !streamError);
    return () => {
      bridge?.setPlaybackActive?.(false);
    };
  }, [isPlaying, streamError]);

  // Restore orientation sensor lock when leaving player
  useEffect(() => {
    return () => {
      getNativeBridge()?.setOrientation?.('sensor');
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  // Track fullscreen state
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Subscribe to device viewport/orientation & network changes + initial speed probe
  useEffect(() => {
    let mounted = true;
    probeConnectionSpeed().then((probed) => {
      if (mounted) {
        setNetworkProfile((prev) => (prev.source === 'hls-live' ? prev : probed));
      }
    });
    const unsubscribe = subscribeDeviceAndNetworkChanges(
      (nextDisplay) => setDisplayProfile(nextDisplay),
      (nextNet) => setNetworkProfile(nextNet)
    );
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Dynamically apply resolution cap & adaptive buffer ceiling to live hls.js engine whenever speed/screen/cellular cap changes
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls) return;

    hls.config.maxBufferLength = adaptiveDecision.recommendedBufferSec;
    hls.config.abrBandWidthFactor = adaptiveDecision.abrBandwidthFactor;

    if (
      selectedQuality === -1 &&
      (settings.autoResolution ||
        settings.autoStreamSpeed ||
        !settings.hdrStreaming ||
        (networkProfile.isMetered && settings.cellularQualityCap !== 'unlimited'))
    ) {
      hls.autoLevelCapping = findHlsAutoLevelCap(hls.levels, adaptiveDecision.targetMaxHeight);
    } else if (selectedQuality === -1) {
      hls.autoLevelCapping = -1;
    }
  }, [
    adaptiveDecision.abrBandwidthFactor,
    adaptiveDecision.recommendedBufferSec,
    adaptiveDecision.targetMaxHeight,
    networkProfile.isMetered,
    selectedQuality,
    settings.autoResolution,
    settings.autoStreamSpeed,
    settings.cellularQualityCap,
    settings.hdrStreaming,
  ]);

  const wakeOsd = useCallback(() => {
    if (screenLocked) {
      setShowUnlockHint(true);
      if (unlockHintTimerRef.current) window.clearTimeout(unlockHintTimerRef.current);
      unlockHintTimerRef.current = window.setTimeout(() => setShowUnlockHint(false), 3000);
      return;
    }
    setOsdVisible(true);
    if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => {
      setGuideOpen((isGuideOpen) => {
        if (isGuideOpen) return true;
        setActiveDrawer((drawer) => {
          if (drawer !== null) return drawer;
          setOsdVisible(false);
          return null;
        });
        return false;
      });
    }, 6500);
  }, [screenLocked]);

  const flashSeekBadge = useCallback((label: string) => {
    setSeekBadge(label);
    if (seekBadgeTimerRef.current) window.clearTimeout(seekBadgeTimerRef.current);
    seekBadgeTimerRef.current = window.setTimeout(() => setSeekBadge(null), 950);
  }, []);

  const flashSeekRipple = useCallback((side: 'left' | 'right', label: string) => {
    setSeekRipple({ side, label });
    if (rippleTimerRef.current) window.clearTimeout(rippleTimerRef.current);
    rippleTimerRef.current = window.setTimeout(() => setSeekRipple(null), 650);
  }, []);

  const persistProgressNow = useCallback(() => {
    if (session.isLive) return;
    const video = videoRef.current;
    const pos = video && Number.isFinite(video.currentTime) ? video.currentTime : currentTime;
    const dur =
      video && Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration;
    if (dur > 0 && pos >= 1) {
      lastSavedSecRef.current = pos;
      onSaveProgress(session.mediaId, pos, dur, session.episodeId);
    }
  }, [currentTime, duration, onSaveProgress, session.episodeId, session.isLive, session.mediaId]);

  const cleanupMediaEngine = useCallback(() => {
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (connectWatchdogRef.current) {
      window.clearTimeout(connectWatchdogRef.current);
      connectWatchdogRef.current = null;
    }
    if (blankVideoWatchdogRef.current) {
      window.clearTimeout(blankVideoWatchdogRef.current);
      blankVideoWatchdogRef.current = null;
    }
    blankVideoRecoveryCountRef.current = 0;
    if (hlsRef.current) {
      try {
        hlsRef.current.stopLoad();
        hlsRef.current.detachMedia();
        hlsRef.current.destroy();
      } catch {
        // Ignore teardown errors
      }
      hlsRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore video reset errors
      }
    }
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = 'none';
      } catch {
        // Ignore unsupported mediaSession state
      }
    }
  }, []);

  const handleExit = useCallback(() => {
    persistProgressNow();
    cleanupMediaEngine();
    onClose();
  }, [cleanupMediaEngine, onClose, persistProgressNow]);

  const handleSwitchSource = useCallback(() => {
    if (session.sources.length <= 1) {
      retryAttemptRef.current = 0;
      mediaRecoveryCountRef.current = 0;
      setStreamError(null);
      setReloadNonce((n) => n + 1);
      return;
    }
    retryAttemptRef.current = 0;
    mediaRecoveryCountRef.current = 0;
    setUseCorsProxy(false);
    setStreamError(null);
    setStatusNote('Switching to backup stream source...');
    setSourceIndex((prev) => (prev + 1) % session.sources.length);
  }, [session.sources.length]);

  const handleRetry = useCallback(() => {
    retryAttemptRef.current = 0;
    mediaRecoveryCountRef.current = 0;
    setStreamError(null);
    setStatusNote('Reconnecting to stream...');
    setReloadNonce((n) => n + 1);
  }, []);

  // Reset state when switching session (e.g. Next Episode or Live Channel Switch)
  useEffect(() => {
    setSourceIndex(0);
    setUseCorsProxy(false);
    setReloadNonce(0);
    setStreamError(null);
    setStatusNote(null);
    setSubtitleOptions([{ trackIndex: -1, label: 'Off' }]);
    setSelectedSubtitle(-1);
    setUpNextCountdown(null);
    setUpNextDismissed(false);
    setCurrentTime(session.resumeTimeSec ?? 0);
    setDuration(session.fallbackDurationSec ?? 600);
    retryAttemptRef.current = 0;
    mediaRecoveryCountRef.current = 0;
    openedAtRef.current = performance.now();
    userPausedRef.current = false;
    autoResumeCountRef.current = 0;
  }, [session.mediaId, session.episodeId, session.resumeTimeSec, session.fallbackDurationSec]);

  // Attach HLS.js / Native HLS streaming engine with automatic backoff, software codec fallback & failover
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !currentSource) return;

    cleanupMediaEngine();
    setIsBuffering(true);
    setStreamError(null);
    let cancelled = false;

    const seekToResumeIfNeeded = () => {
      if (
        !session.isLive &&
        session.resumeTimeSec &&
        session.resumeTimeSec > 5 &&
        Number.isFinite(video.duration) &&
        video.duration > 30
      ) {
        const target = Math.min(session.resumeTimeSec, Math.max(0, video.duration - 15));
        video.currentTime = target;
      }
    };

    const attemptPlay = () => {
      video
        .play()
        .then(() => {
          if (!cancelled) {
            setIsPlaying(true);
            setStatusNote(null);
          }
        })
        .catch(() => {
          video.muted = true;
          setMuted(true);
          video.play().catch(() => {
            if (!cancelled) setIsPlaying(false);
          });
        });
    };

    const clearWatchdog = () => {
      if (connectWatchdogRef.current) {
        window.clearTimeout(connectWatchdogRef.current);
        connectWatchdogRef.current = null;
      }
    };

    const triggerFailoverOrError = (reason: string) => {
      if (cancelled) return;
      clearWatchdog();
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (session.isLive && currentSource?.url) {
        onStreamDead?.(currentSource.url, session.title);
      }
      if (sourceIndex + 1 < session.sources.length) {
        retryAttemptRef.current = 0;
        mediaRecoveryCountRef.current = 0;
        setUseCorsProxy(false);
        setStatusNote(`Primary stream interrupted. Switching to ${session.sources[sourceIndex + 1].label}...`);
        setSourceIndex((idx) => idx + 1);
      } else {
        setIsBuffering(false);
        setStreamError(reason);
        requestAnimationFrame(() => retryBtnRef.current?.focus());
      }
    };

    const hasNativeProxy = Boolean(getNativeBridge()?.hasNativeProxy?.());
    const isHttpStream =
      currentSource.url.startsWith('https://') || currentSource.url.startsWith('http://');
    const isNativeApp =
      Boolean(getNativeBridge()) ||
      (typeof window !== 'undefined' &&
        (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:'));

    if (currentSource.type === 'hls' && Hls.isSupported()) {
      const canProxyInWeb =
        !isNativeApp &&
        !hasNativeProxy &&
        !useCorsProxy &&
        isHttpStream &&
        !/^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|[^/]*\.local)/i.test(
          currentSource.url
        );

      // On Firestick / Android APK, route directly through the built-in same-origin native proxy
      // to eliminate WebView CORS, 302 redirect, and mixed-content blocks on the very first attempt.
      const resolvedStreamUrl =
        hasNativeProxy && isHttpStream
          ? `/__native_proxy?mode=hls&url=${encodeURIComponent(currentSource.url)}`
          : useCorsProxy
            ? `/api/stream/proxy?url=${encodeURIComponent(currentSource.url)}`
            : currentSource.url;

      const scheduleNetworkRetry = (
        hlsInstance: Hls,
        reason: string,
        opts: { reloadManifest?: boolean; httpStatus?: number } = {}
      ) => {
        clearWatchdog();
        if (retryTimerRef.current) {
          window.clearTimeout(retryTimerRef.current);
          retryTimerRef.current = null;
        }

        // Permanent 404/410 responses won't recover on retries — fail over fast after 1 quick check
        const maxRetries =
          opts.httpStatus === 404 || opts.httpStatus === 410 ? 1 : 3;
        const attempt = retryAttemptRef.current;

        if (attempt < maxRetries) {
          const delayMs = 1000 * Math.pow(2, attempt); // 1s, 2s, 4s exponential backoff
          retryAttemptRef.current = attempt + 1;
          setStatusNote(
            `Connection hiccup. Retrying in ${delayMs / 1000}s (${attempt + 1}/${maxRetries})...`
          );
          retryTimerRef.current = window.setTimeout(() => {
            if (cancelled) return;
            setStatusNote(`Reconnecting to stream (${attempt + 1}/${maxRetries})...`);
            // CRITICAL: hls.startLoad() is a no-op if the manifest never parsed; must call loadSource()!
            if (opts.reloadManifest || hlsInstance.levels.length === 0) {
              hlsInstance.loadSource(resolvedStreamUrl);
            } else {
              hlsInstance.startLoad(-1);
            }
            armConnectWatchdog(hlsInstance);
          }, delayMs);
        } else {
          triggerFailoverOrError(reason);
        }
      };

      const armConnectWatchdog = (hlsInstance: Hls) => {
        clearWatchdog();
        connectWatchdogRef.current = window.setTimeout(() => {
          if (cancelled) return;
          if (canProxyInWeb) {
            retryAttemptRef.current = 0;
            setStatusNote('Direct connection timed out. Routing via built-in relay...');
            setUseCorsProxy(true);
            return;
          }
          scheduleNetworkRetry(
            hlsInstance,
            'This stream took too long to respond. Try Retry, another source, or Open in VLC.',
            { reloadManifest: hlsInstance.levels.length === 0 }
          );
        }, 14_000);
      };

      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startFragPrefetch: true,
        testBandwidth: false,
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 7,
        startLevel: -1,
        capLevelToPlayerSize: settings.autoResolution,
        maxBufferLength: layout.isLowRam
          ? Math.min(adaptiveDecision.recommendedBufferSec, 12)
          : layout.isTvMode
            ? Math.min(adaptiveDecision.recommendedBufferSec, 18)
            : adaptiveDecision.recommendedBufferSec,
        maxMaxBufferLength: layout.isLowRam ? 20 : layout.isTvMode ? 30 : 45,
        backBufferLength: layout.isLowRam || layout.isTvMode ? 6 : 15,
        maxBufferHole: 0.5,
        maxStarvationDelay: 2,
        maxLoadingDelay: 2,
        nudgeOffset: 0.1,
        nudgeMaxRetry: 5,
        manifestLoadingTimeOut: hasNativeProxy ? 14000 : 9000,
        manifestLoadingMaxRetry: canProxyInWeb ? 0 : 2,
        levelLoadingTimeOut: hasNativeProxy ? 14000 : 9000,
        levelLoadingMaxRetry: canProxyInWeb ? 0 : 2,
        fragLoadingTimeOut: hasNativeProxy ? 15000 : 10000,
        fragLoadingMaxRetry: 3,
        abrBandWidthFactor: adaptiveDecision.abrBandwidthFactor,
        abrEwmaFastLive: 3.0,
        abrEwmaSlowLive: 9.0,
      });

      hlsRef.current = hls;
      armConnectWatchdog(hls);
      hls.loadSource(resolvedStreamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        if (cancelled) return;
        mediaRecoveryCountRef.current = 0;
        setStatusNote('Buffering live stream...');

        if (data.levels && data.levels.length > 0) {
          const uniqueHeights = new Map<number, number>();
          data.levels.forEach((lvl, idx) => {
            const h = lvl.height || Math.round(lvl.bitrate / 4000);
            if (h > 0 && !uniqueHeights.has(h)) {
              uniqueHeights.set(h, idx);
            }
          });
          const sorted = Array.from(uniqueHeights.entries())
            .sort((a, b) => b[0] - a[0])
            .map(([h, idx]) => ({ levelIndex: idx, label: `${h}p` }));
          setQualityOptions([{ levelIndex: -1, label: 'Auto' }, ...sorted]);
          setSelectedQuality(-1);

          // Avoid HEVC/unsupported video codecs when the manifest also provides playable H.264 levels
          // (prevents audio-only playback with a blank/white video surface on Firestick/WebView).
          const supportedLevelIndices = data.levels
            .map((lvl, idx) => ({ lvl, idx }))
            .filter(({ lvl }) => isHlsVideoCodecSupported(lvl.videoCodec));
          const hasUnsupportedLevel = supportedLevelIndices.length > 0 && supportedLevelIndices.length < data.levels.length;
          if (hasUnsupportedLevel) {
            const preferredH264 =
              supportedLevelIndices.filter(({ lvl }) => /^avc/i.test(lvl.videoCodec ?? '')) ||
              supportedLevelIndices;
            const pool = preferredH264.length > 0 ? preferredH264 : supportedLevelIndices;
            const bestPlayable = pool
              .filter(({ lvl }) => (lvl.height || 0) <= adaptiveDecision.targetMaxHeight)
              .sort((a, b) => (b.lvl.height || 0) - (a.lvl.height || 0))[0] ?? pool[0];
            if (bestPlayable) {
              hls.autoLevelCapping = bestPlayable.idx;
              hls.startLevel = bestPlayable.idx;
            }
          } else if (settings.autoResolution || settings.autoStreamSpeed || !settings.hdrStreaming) {
            hls.autoLevelCapping = findHlsAutoLevelCap(
              data.levels,
              adaptiveDecision.targetMaxHeight
            );
          }
        }

        if (hls.audioTracks && hls.audioTracks.length > 0) {
          setAudioOptions(
            hls.audioTracks.map((t, idx) => ({
              trackIndex: idx,
              label: t.name || t.lang || `Audio Track ${idx + 1}`,
            }))
          );
          setSelectedAudio(Math.max(0, hls.audioTrack));
        }

        if (hls.subtitleTracks && hls.subtitleTracks.length > 0) {
          setSubtitleOptions([
            { trackIndex: -1, label: 'Off' },
            ...hls.subtitleTracks.map((t, idx) => ({
              trackIndex: idx,
              label: t.name || t.lang || `Captions ${idx + 1}`,
            })),
          ]);
          setSelectedSubtitle(hls.subtitleTrack);
        } else {
          setSubtitleOptions([{ trackIndex: -1, label: 'Off' }]);
          setSelectedSubtitle(-1);
        }

        seekToResumeIfNeeded();
        attemptPlay();
      });

      // Only reset retry counters & clear connect watchdog once real media segments arrive
      hls.on(Hls.Events.FRAG_LOADED, (_event, data) => {
        if (cancelled) return;
        clearWatchdog();
        retryAttemptRef.current = 0;
        mediaRecoveryCountRef.current = 0;
        setStatusNote(null);

        const now = performance.now();
        if (now - lastBandwidthUpdateRef.current < 3000) return;

        let measuredBps = hls.bandwidthEstimate;
        if (!Number.isFinite(measuredBps) || measuredBps <= 0) {
          const loadedBytes = data.frag?.stats?.loaded ?? 0;
          const loadMs = Math.max(
            1,
            (data.frag?.stats?.loading?.end ?? 0) - (data.frag?.stats?.loading?.start ?? 0)
          );
          if (loadedBytes > 0) {
            measuredBps = (loadedBytes * 8 * 1000) / loadMs;
          }
        }

        if (Number.isFinite(measuredBps) && measuredBps > 0) {
          lastBandwidthUpdateRef.current = now;
          const mbps = measuredBps / 1_000_000;
          setNetworkProfile(buildNetworkSpeedProfile(mbps, 'hls-live'));
        }
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        if (cancelled) return;
        const level = hls.levels[data.level];
        if (level?.height) {
          setActiveRenditionLabel(`${level.height}p`);
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (canProxyInWeb) {
            clearWatchdog();
            retryAttemptRef.current = 0;
            setStatusNote('Routing stream via built-in relay...');
            setUseCorsProxy(true);
            return;
          }
          const isManifestErr =
            data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR ||
            data.details === Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT ||
            data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR ||
            data.details === Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR;
          const httpStatus = data.response?.code;
          scheduleNetworkRetry(
            hls,
            'We could not reach this video stream. Check your connection or switch to another source.',
            { reloadManifest: isManifestErr, httpStatus }
          );
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          // Hardware decoder recovery -> software audio/codec fallback -> mirror failover
          const attempt = mediaRecoveryCountRef.current;
          mediaRecoveryCountRef.current = attempt + 1;
          if (attempt === 0) {
            setStatusNote('Recovering hardware video decoder...');
            hls.recoverMediaError();
          } else if (attempt === 1) {
            setStatusNote('Switching to software codec fallback...');
            hls.swapAudioCodec();
            hls.recoverMediaError();
          } else {
            triggerFailoverOrError(
              'Hardware and software decoders could not decode this stream. Try another source or VLC.'
            );
          }
        } else {
          triggerFailoverOrError(
            'Playback stopped unexpectedly. Try reconnecting or switching the stream source.'
          );
        }
      });
    } else if (
      currentSource.type === 'mp4' ||
      video.canPlayType('application/vnd.apple.mpegurl')
    ) {
      const directUrl =
        hasNativeProxy && isHttpStream
          ? `/__native_proxy?mode=${currentSource.type === 'hls' ? 'hls' : 'raw'}&url=${encodeURIComponent(currentSource.url)}`
          : currentSource.url;
      video.src = directUrl;
      video.addEventListener(
        'loadedmetadata',
        () => {
          if (cancelled) return;
          seekToResumeIfNeeded();
          attemptPlay();
        },
        { once: true }
      );
      video.addEventListener(
        'error',
        () => triggerFailoverOrError('This stream could not be played right now.'),
        { once: true }
      );
    } else {
      triggerFailoverOrError('Adaptive HLS streaming is not supported in this browser.');
    }

    return () => {
      cancelled = true;
      cleanupMediaEngine();
    };
  }, [
    cleanupMediaEngine,
    currentSource,
    layout.isLowRam,
    onStreamDead,
    reloadNonce,
    session.isLive,
    session.resumeTimeSec,
    session.sources,
    session.title,
    sourceIndex,
    useCorsProxy,
  ]);

  // Video element lifecycle listeners & periodic Continue Watching persistence
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const clearBlankVideoWatchdog = () => {
      if (blankVideoWatchdogRef.current) {
        window.clearTimeout(blankVideoWatchdogRef.current);
        blankVideoWatchdogRef.current = null;
      }
    };

    const armBlankVideoWatchdog = () => {
      clearBlankVideoWatchdog();
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        blankVideoRecoveryCountRef.current = 0;
        return;
      }
      blankVideoWatchdogRef.current = window.setTimeout(() => {
        const el = videoRef.current;
        if (!el || el.paused || el.ended || streamError) return;
        if (el.videoWidth > 0 && el.videoHeight > 0) {
          blankVideoRecoveryCountRef.current = 0;
          return;
        }
        // Audio is advancing, but no video frames decoded/composited yet — attempt automatic video recovery
        const attempt = blankVideoRecoveryCountRef.current;
        blankVideoRecoveryCountRef.current = attempt + 1;
        const hls = hlsRef.current;

        if (attempt === 0 && hls) {
          const avcIdx = hls.levels.findIndex(
            (lvl, idx) =>
              idx !== hls.currentLevel &&
              (!lvl.videoCodec || /^avc/i.test(lvl.videoCodec)) &&
              isHlsVideoCodecSupported(lvl.videoCodec)
          );
          if (avcIdx >= 0) {
            setStatusNote('Switching to compatible H.264 video track...');
            hls.currentLevel = avcIdx;
            hls.autoLevelCapping = avcIdx;
          } else {
            setStatusNote('Reinitializing hardware video surface...');
            hls.recoverMediaError();
          }
          armBlankVideoWatchdog();
        } else if (attempt === 1 && hls) {
          setStatusNote('Recovering video decoder...');
          hls.recoverMediaError();
          armBlankVideoWatchdog();
        } else if (attempt === 2) {
          setStatusNote('Video codec unsupported in WebView — open in VLC or switch source.');
        }
      }, 3800);
    };

    const onWaiting = () => setIsBuffering(true);
    const onPlaying = () => {
      setIsBuffering(false);
      setIsPlaying(true);
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        clearBlankVideoWatchdog();
        blankVideoRecoveryCountRef.current = 0;
        setVideoDims({ width: video.videoWidth, height: video.videoHeight });
      } else {
        armBlankVideoWatchdog();
      }
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'playing';
        } catch {
          // Ignore
        }
      }
    };
    const onPause = () => {
      // Guard against Fire OS / WebView transient pause glitches during stream startup
      // when the user did not manually pause playback.
      if (
        !userPausedRef.current &&
        !document.hidden &&
        !video.ended &&
        !streamError &&
        video.readyState >= 2 &&
        performance.now() - openedAtRef.current < 5000 &&
        autoResumeCountRef.current < 3
      ) {
        autoResumeCountRef.current += 1;
        window.setTimeout(() => {
          if (!userPausedRef.current && videoRef.current && videoRef.current.paused && !document.hidden) {
            videoRef.current.play().catch(() => {});
          }
        }, 120);
        return;
      }

      clearBlankVideoWatchdog();
      setIsPlaying(false);
      persistProgressNow();
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'paused';
        } catch {
          // Ignore
        }
      }
    };
    const onLoadedMetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        setDuration(video.duration);
      }
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        clearBlankVideoWatchdog();
        blankVideoRecoveryCountRef.current = 0;
        setVideoDims({ width: video.videoWidth, height: video.videoHeight });
      }
    };
    const onVideoResize = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        clearBlankVideoWatchdog();
        blankVideoRecoveryCountRef.current = 0;
        setVideoDims({ width: video.videoWidth, height: video.videoHeight });
      }
    };
    const onTimeUpdate = () => {
      const t = video.currentTime;
      const d = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration;
      setCurrentTime(t);
      if (d > 0) {
        setDuration(d);
        if (video.buffered.length > 0) {
          const end = video.buffered.end(video.buffered.length - 1);
          setBufferedPercent(Math.min(100, Math.round((end / d) * 100)));
        }

        // Save progress every 3 seconds
        if (!session.isLive && Math.abs(t - lastSavedSecRef.current) >= 3) {
          lastSavedSecRef.current = t;
          onSaveProgress(session.mediaId, t, d, session.episodeId);
        }

        // Trigger Next Episode auto-play countdown at >= 92% watched
        const pct = (t / d) * 100;
        if (
          !session.isLive &&
          session.nextEpisode &&
          !upNextDismissed &&
          upNextCountdown === null &&
          pct >= COMPLETION_THRESHOLD_PERCENT
        ) {
          setUpNextCountdown(settings.autoplayNext ? 5 : 0);
        }
      }
    };
    const onEnded = () => {
      persistProgressNow();
      if (session.nextEpisode && onPlayNextEpisode && settings.autoplayNext) {
        onPlayNextEpisode(session.nextEpisode);
      }
    };

    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('canplay', onPlaying);
    video.addEventListener('pause', onPause);
    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('resize', onVideoResize);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('ended', onEnded);

    return () => {
      clearBlankVideoWatchdog();
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('canplay', onPlaying);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('resize', onVideoResize);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('ended', onEnded);
    };
  }, [
    duration,
    onPlayNextEpisode,
    onSaveProgress,
    persistProgressNow,
    session.episodeId,
    session.isLive,
    session.mediaId,
    session.nextEpisode,
    settings.autoplayNext,
    streamError,
    upNextCountdown,
    upNextDismissed,
  ]);

  // Listen for native Android Audio Focus loss, Headphone/Bluetooth disconnect, and PiP RemoteActions
  useEffect(() => {
    const onAudioInterrupt = (evt: Event) => {
      const reason = (evt as CustomEvent<{ reason?: string }>).detail?.reason;
      // On Fire TV / Android TV, Chromium manages audio focus natively; ignore stale native focus_loss events
      if (reason === 'focus_loss' && layout.isTvMode) return;
      const video = videoRef.current;
      userPausedRef.current = true;
      if (video && !video.paused) {
        video.pause();
      }
      persistProgressNow();
      if (reason === 'becoming_noisy') {
        flashSeekBadge('Paused · Audio disconnected');
      } else if (reason === 'focus_loss') {
        flashSeekBadge('Paused · Audio focus lost');
      }
    };

    const onPipAction = (evt: Event) => {
      const action = (evt as CustomEvent<{ action?: string }>).detail?.action;
      const video = videoRef.current;
      if (action === 'toggle' && video) {
        if (video.paused) {
          userPausedRef.current = false;
          video.play().catch(() => {});
        } else {
          userPausedRef.current = true;
          video.pause();
        }
      } else if (action === 'close') {
        handleExit();
      }
    };

    const onSleepShutdown = () => {
      userPausedRef.current = true;
      persistProgressNow();
      cleanupMediaEngine();
    };

    window.addEventListener('breezy-audio-interrupt', onAudioInterrupt);
    window.addEventListener('breezy-pip-action', onPipAction);
    window.addEventListener('breezy-sleep-shutdown', onSleepShutdown);
    return () => {
      window.removeEventListener('breezy-audio-interrupt', onAudioInterrupt);
      window.removeEventListener('breezy-pip-action', onPipAction);
      window.removeEventListener('breezy-sleep-shutdown', onSleepShutdown);
    };
  }, [cleanupMediaEngine, flashSeekBadge, handleExit, layout.isTvMode, persistProgressNow]);

  // Background pause (respects active Web/Native PiP so PiP keeps playing)
  useEffect(() => {
    const onVisibility = () => {
      const inWebPiP = Boolean(document.pictureInPictureElement);
      const inNativeAndroid = Boolean(getNativeBridge()?.enterPiP);
      if (document.hidden && videoRef.current && !inWebPiP && !inNativeAndroid) {
        userPausedRef.current = true;
        videoRef.current.pause();
        persistProgressNow();
      } else if (document.hidden) {
        persistProgressNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [persistProgressNow]);

  // Next Episode 5-second countdown timer
  useEffect(() => {
    if (upNextCountdown === null || upNextCountdown <= 0 || !session.nextEpisode) return;
    const timer = window.setTimeout(() => {
      if (upNextCountdown === 1) {
        onPlayNextEpisode?.(session.nextEpisode!);
      } else {
        setUpNextCountdown((c) => (c !== null ? c - 1 : null));
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [onPlayNextEpisode, session.nextEpisode, upNextCountdown]);

  // Initial focus (short delay avoids Firestick Select key-up hitting Pause on launch) + OSD timer cleanup
  useEffect(() => {
    wakeOsd();
    playFocusTimerRef.current = window.setTimeout(() => {
      playBtnRef.current?.focus({ preventScroll: true });
    }, 180);
    return () => {
      if (playFocusTimerRef.current) window.clearTimeout(playFocusTimerRef.current);
      if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
      if (seekBadgeTimerRef.current) window.clearTimeout(seekBadgeTimerRef.current);
      if (unlockHintTimerRef.current) window.clearTimeout(unlockHintTimerRef.current);
      if (doubleTapTimerRef.current) window.clearTimeout(doubleTapTimerRef.current);
      if (rippleTimerRef.current) window.clearTimeout(rippleTimerRef.current);
    };
  }, [wakeOsd]);

  // Focus active/first option when a contextual player drawer (Sleep Timer, Quality, Audio, CC, External) opens;
  // restore focus to the triggering control when the drawer closes.
  const prevDrawerRef = useRef<ActiveDrawer>(null);
  useEffect(() => {
    if (activeDrawer) {
      if (!prevDrawerRef.current) {
        const active = document.activeElement as HTMLElement | null;
        if (active && active.closest('[data-player-controls="true"]')) {
          drawerTriggerRef.current = active;
        }
      }
      requestAnimationFrame(() => {
        const drawer = document.querySelector<HTMLElement>('[data-player-drawer="true"]');
        const btn =
          drawer?.querySelector<HTMLElement>('button[aria-pressed="true"]') ??
          drawer?.querySelector<HTMLElement>('button:not([disabled])');
        btn?.focus({ preventScroll: true });
      });
    } else if (prevDrawerRef.current) {
      requestAnimationFrame(() => {
        const target = drawerTriggerRef.current ?? playBtnRef.current;
        target?.focus({ preventScroll: true });
        drawerTriggerRef.current = null;
      });
    }
    prevDrawerRef.current = activeDrawer;
  }, [activeDrawer]);

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    wakeOsd();
    if (video.paused) {
      userPausedRef.current = false;
      video.play().catch(() => {});
    } else {
      // Ignore stray double-fired Select/Play key events right as the stream launches
      if (performance.now() - openedAtRef.current < 450) return;
      userPausedRef.current = true;
      video.pause();
    }
  }, [wakeOsd]);

  const seekBy = useCallback(
    (deltaSec: number) => {
      const video = videoRef.current;
      if (!video || session.isLive) return;
      wakeOsd();
      const maxDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration;
      const nextTime = Math.max(0, Math.min(maxDur, video.currentTime + deltaSec));
      video.currentTime = nextTime;
      setCurrentTime(nextTime);
      flashSeekBadge(
        `${deltaSec > 0 ? `+${deltaSec}s` : `${deltaSec}s`} · ${formatTimecode(nextTime)}`
      );
    },
    [duration, flashSeekBadge, session.isLive, wakeOsd]
  );

  const handleSelectQuality = (levelIndex: number) => {
    setSelectedQuality(levelIndex);
    if (hlsRef.current) {
      if (levelIndex === -1) {
        hlsRef.current.autoLevelCapping =
          settings.autoResolution || settings.autoStreamSpeed || !settings.hdrStreaming
            ? findHlsAutoLevelCap(hlsRef.current.levels, adaptiveDecision.targetMaxHeight)
            : -1;
      } else {
        hlsRef.current.autoLevelCapping = -1;
      }
      hlsRef.current.currentLevel = levelIndex;
    }
    const found = qualityOptions.find((q) => q.levelIndex === levelIndex);
    if (found) setActiveRenditionLabel(found.label);
    setActiveDrawer(null);
    wakeOsd();
  };

  const handleSelectAudio = (trackIndex: number) => {
    setSelectedAudio(trackIndex);
    if (hlsRef.current && hlsRef.current.audioTracks.length > trackIndex) {
      hlsRef.current.audioTrack = trackIndex;
    }
    setActiveDrawer(null);
    wakeOsd();
  };

  const handleSelectSubtitle = (trackIndex: number) => {
    setSelectedSubtitle(trackIndex);
    if (hlsRef.current) {
      hlsRef.current.subtitleTrack = trackIndex;
      hlsRef.current.subtitleDisplay = trackIndex >= 0;
    }
    const video = videoRef.current;
    if (video?.textTracks) {
      for (let i = 0; i < video.textTracks.length; i++) {
        video.textTracks[i].mode = i === trackIndex ? 'showing' : 'disabled';
      }
    }
    setActiveDrawer(null);
    wakeOsd();
  };

  const handleSelectSleepTimer = (minutes: SleepTimerMinutes) => {
    onSetSleepTimer?.(minutes);
    flashSeekBadge(minutes === 0 ? 'Sleep Timer · Off' : `Sleep Timer · ${minutes} min`);
    setActiveDrawer(null);
    wakeOsd();
  };

  const handleSelectAspect = (next: AspectMode) => {
    setAspectMode(next);
    setPinchZoomScale(next === 'zoom' ? 1.18 : 1);
    flashSeekBadge(
      next === 'auto'
        ? `Screen Fit · Auto (${ASPECT_LABELS[adaptiveDecision.resolvedAspectMode]})`
        : `Screen Fit · ${ASPECT_LABELS[next]}`
    );
    wakeOsd();
  };

  const handleToggleFullscreenRotate = async () => {
    const bridge = getNativeBridge();
    const nextLandscape = !forcedLandscape;
    setForcedLandscape(nextLandscape);

    if (bridge?.setOrientation) {
      bridge.setOrientation(nextLandscape ? 'landscape' : 'sensor');
      flashSeekBadge(nextLandscape ? 'Landscape Fullscreen' : 'Auto-Rotate');
      wakeOsd();
      return;
    }

    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        const orient = screen.orientation as ScreenOrientation & {
          lock?: (orientation: string) => Promise<void>;
        };
        await orient.lock?.('landscape').catch(() => {});
      } else {
        await document.exitFullscreen();
      }
    } catch {
      flashSeekBadge(nextLandscape ? 'Rotate device for widescreen' : 'Standard View');
    }
    wakeOsd();
  };

  const handleEnterPiP = async () => {
    const bridge = getNativeBridge();
    if (bridge?.enterPiP) {
      const ok = bridge.enterPiP();
      if (!ok) {
        flashSeekBadge('PiP requires Android 8.0+');
      }
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if ('requestPictureInPicture' in video) {
        await video.requestPictureInPicture();
      }
    } catch {
      flashSeekBadge('Picture-in-Picture unavailable');
    }
  };

  const handleLaunchExternalPlayer = (target: ExternalPlayerTarget) => {
    if (!currentSource?.url) return;
    const intentUri = buildAndroidExternalPlayerIntent(currentSource.url, target, session.title);
    if (!intentUri) {
      flashSeekBadge('Invalid stream URL');
      return;
    }
    userPausedRef.current = true;
    videoRef.current?.pause();
    persistProgressNow();
    const playerName = EXTERNAL_PLAYERS.find((p) => p.id === target)?.name ?? 'External Player';
    flashSeekBadge(`Launching ${playerName}...`);
    const link = document.createElement('a');
    link.href = intentUri;
    link.rel = 'noopener noreferrer';
    link.click();
    setActiveDrawer(null);
  };

  const handleCopyStreamUrl = () => {
    if (!currentSource?.url) return;
    navigator.clipboard?.writeText(currentSource.url).catch(() => {});
    flashSeekBadge('Stream URL copied');
    setActiveDrawer(null);
  };

  // Touch Gesture Handlers (single tap OSD toggle, double-tap ±10s seek, vertical swipe brightness/volume, 2-finger pinch zoom)
  const handleSurfaceTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (screenLocked) {
      setShowUnlockHint(true);
      if (unlockHintTimerRef.current) window.clearTimeout(unlockHintTimerRef.current);
      unlockHintTimerRef.current = window.setTimeout(() => setShowUnlockHint(false), 3000);
      return;
    }

    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      gestureRef.current = {
        mode: 'pinch',
        startY: 0,
        startValue: 1,
        startPinchDist: Math.hypot(dx, dy) || 1,
        startZoom: pinchZoomScale,
        moved: true,
      };
      return;
    }

    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const rect = e.currentTarget.getBoundingClientRect();
      const isLeftHalf = touch.clientX - rect.left < rect.width / 2;
      gestureRef.current = {
        mode: isLeftHalf ? 'brightness' : 'volume',
        startY: touch.clientY,
        startValue: isLeftHalf ? brightness : muted ? 0 : volume,
        startPinchDist: 0,
        startZoom: pinchZoomScale,
        moved: false,
      };
    }
  };

  const handleSurfaceTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (screenLocked) return;
    const g = gestureRef.current;

    if (g.mode === 'pinch' && e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / g.startPinchDist;
      const nextZoom = Math.max(1, Math.min(1.4, g.startZoom * ratio));
      setPinchZoomScale(nextZoom);
      if (nextZoom > 1.12) {
        setAspectMode('zoom');
      } else if (nextZoom > 1.03) {
        setAspectMode('fill');
      } else {
        setAspectMode('fit');
      }
      flashSeekBadge(`Zoom ${Math.round(nextZoom * 100)}%`);
      return;
    }

    if ((g.mode === 'brightness' || g.mode === 'volume') && e.touches.length === 1) {
      const dy = g.startY - e.touches[0].clientY;
      if (!g.moved && Math.abs(dy) < 16) return;
      g.moved = true;
      const delta = dy / 220;

      if (g.mode === 'brightness') {
        const nextB = Math.max(0.25, Math.min(1, g.startValue + delta));
        setBrightness(nextB);
        setGestureHud({ kind: 'brightness', percent: Math.round(nextB * 100) });
      } else {
        const nextV = Math.max(0, Math.min(1, g.startValue + delta));
        setVolume(nextV);
        if (videoRef.current) {
          videoRef.current.volume = nextV;
          videoRef.current.muted = nextV === 0;
        }
        setMuted(nextV === 0);
        setGestureHud({ kind: 'volume', percent: Math.round(nextV * 100) });
      }
    }
  };

  const handleSurfaceTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (screenLocked) return;
    const g = gestureRef.current;
    if (g.moved) {
      setGestureHud(null);
      g.mode = 'none';
      g.moved = false;
      return;
    }
    g.mode = 'none';

    const changed = e.changedTouches[0];
    if (!changed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (changed.clientX - rect.left) / Math.max(1, rect.width);
    const side: 'left' | 'right' | 'center' = relX < 0.35 ? 'left' : relX > 0.65 ? 'right' : 'center';
    const now = Date.now();

    if (
      !session.isLive &&
      side !== 'center' &&
      lastTapRef.current.side === side &&
      now - lastTapRef.current.time < 280
    ) {
      if (doubleTapTimerRef.current) window.clearTimeout(doubleTapTimerRef.current);
      lastTapRef.current = { time: 0, side: 'center' };
      const delta = side === 'left' ? -10 : 10;
      seekBy(delta);
      flashSeekRipple(side, delta < 0 ? '-10s' : '+10s');
      return;
    }

    lastTapRef.current = { time: now, side };
    if (doubleTapTimerRef.current) window.clearTimeout(doubleTapTimerRef.current);
    doubleTapTimerRef.current = window.setTimeout(() => {
      setOsdVisible((prev) => {
        const next = !prev;
        if (next) {
          if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
          osdTimerRef.current = window.setTimeout(() => {
            setActiveDrawer((drawer) => {
              if (drawer !== null) return drawer;
              setOsdVisible(false);
              return null;
            });
          }, 4000);
        } else {
          setActiveDrawer(null);
        }
        return next;
      });
    }, 240);
  };

  // Full Fire TV Remote (Hardware + Native Bridge), Keyboard, Mouse & Voice Playback Controls
  useEffect(() => {
    const handleRemoteAction = (action: FireRemoteAction) => {
      if (guideOpen) return;
      if (screenLocked && action !== 'BACK') return;
      const wasOsdVisible = osdVisible;
      wakeOsd();

      if (action === 'GUIDE') {
        if (liveChannels.length > 0 && onSelectChannel) {
          setActiveDrawer(null);
          setGuideOpen(true);
        }
        return;
      }

      if (action === 'BACK') {
        if (screenLocked) {
          setScreenLocked(false);
          flashSeekBadge('Screen Unlocked');
          return;
        }
        if (activeDrawer !== null) {
          setActiveDrawer(null);
          requestAnimationFrame(() => playBtnRef.current?.focus({ preventScroll: true }));
        } else {
          handleExit();
        }
        return;
      }

      if (action === 'VOICE_SEARCH') {
        onActivateVoiceSearch?.();
        return;
      }

      if (action === 'MENU') {
        setActiveDrawer((prev) => {
          const next = prev === null ? 'picture' : null;
          requestAnimationFrame(() => {
            if (next !== null) {
              const firstDrawerBtn = document.querySelector<HTMLElement>(
                '[data-player-drawer-tabs="true"] button:not([disabled]), [data-player-drawer="true"] button:not([disabled])'
              );
              firstDrawerBtn?.focus({ preventScroll: true });
            } else {
              playBtnRef.current?.focus({ preventScroll: true });
            }
          });
          return next;
        });
        return;
      }

      if (action === 'CHANNEL_UP' && session.isLive && onChannelStep) {
        onChannelStep(1);
        return;
      }

      if (action === 'CHANNEL_DOWN' && session.isLive && onChannelStep) {
        onChannelStep(-1);
        return;
      }

      const getVisibleButtons = (selector: string): HTMLElement[] => {
        const scope = document.querySelector<HTMLElement>(selector);
        if (!scope) return [];
        return Array.from(scope.querySelectorAll<HTMLElement>('button:not([disabled])')).filter(
          (el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          }
        );
      };

      const isPlayerButton = (el: HTMLElement | null): el is HTMLElement =>
        Boolean(
          el &&
            el.tagName === 'BUTTON' &&
            (el.closest('[data-player-error="true"]') ||
              el.closest('[data-player-topbar="true"]') ||
              el.closest('[data-player-drawer="true"]') ||
              el.closest('[data-player-controls="true"]'))
        );

      const movePlayerHorizontalFocus = (delta: -1 | 1) => {
        const active = document.activeElement as HTMLElement | null;
        let buttons: HTMLElement[] = [];

        if (streamError) {
          buttons = getVisibleButtons('[data-player-error="true"]');
        } else if (active?.closest('[data-player-topbar="true"]')) {
          buttons = getVisibleButtons('[data-player-topbar="true"]');
        } else if (active?.closest('[data-player-drawer-tabs="true"]')) {
          buttons = getVisibleButtons('[data-player-drawer-tabs="true"]');
        } else if (active?.closest('[data-player-drawer-body="true"]')) {
          buttons = getVisibleButtons('[data-player-drawer-body="true"]');
        } else if (active?.closest('[data-player-controls="true"]')) {
          buttons = getVisibleButtons('[data-player-controls="true"]');
        } else if (activeDrawer !== null) {
          buttons = getVisibleButtons('[data-player-drawer-tabs="true"]');
        } else {
          buttons = getVisibleButtons('[data-player-controls="true"]');
        }

        if (buttons.length === 0) return;
        const idx = active ? buttons.indexOf(active) : -1;
        const nextIdx =
          idx === -1 ? 0 : Math.max(0, Math.min(buttons.length - 1, idx + delta));
        buttons[nextIdx].focus({ preventScroll: true });
      };

      const movePlayerVerticalFocus = (dir: 'UP' | 'DOWN') => {
        if (streamError) {
          const errButtons = getVisibleButtons('[data-player-error="true"]');
          errButtons[0]?.focus({ preventScroll: true });
          return;
        }
        const active = document.activeElement as HTMLElement | null;
        const inTop = Boolean(active?.closest('[data-player-topbar="true"]'));
        const inDrawerTabs = Boolean(active?.closest('[data-player-drawer-tabs="true"]'));
        const inDrawerBody = Boolean(active?.closest('[data-player-drawer-body="true"]'));
        const inControls = Boolean(active?.closest('[data-player-controls="true"]'));

        const topButtons = getVisibleButtons('[data-player-topbar="true"]');
        const drawerTabButtons =
          activeDrawer !== null ? getVisibleButtons('[data-player-drawer-tabs="true"]') : [];
        const drawerBodyButtons =
          activeDrawer !== null ? getVisibleButtons('[data-player-drawer-body="true"]') : [];
        const controlButtons = getVisibleButtons('[data-player-controls="true"]');

        // First vertical press while OSD is hidden wakes controls and highlights Play/Pause
        if (!wasOsdVisible && activeDrawer === null) {
          (playBtnRef.current ?? controlButtons[0])?.focus({ preventScroll: true });
          return;
        }

        if (!inTop && !inDrawerTabs && !inDrawerBody && !inControls) {
          (playBtnRef.current ?? controlButtons[0] ?? topButtons[0])?.focus({ preventScroll: true });
          return;
        }

        if (dir === 'UP') {
          if (inDrawerTabs) {
            topButtons[0]?.focus({ preventScroll: true });
          } else if (inDrawerBody) {
            (drawerTabButtons[0] ?? topButtons[0])?.focus({ preventScroll: true });
          } else if (inControls) {
            if (drawerBodyButtons.length > 0) {
              drawerBodyButtons[0].focus({ preventScroll: true });
            } else if (drawerTabButtons.length > 0) {
              drawerTabButtons[0].focus({ preventScroll: true });
            } else {
              topButtons[0]?.focus({ preventScroll: true });
            }
          }
        } else {
          if (inTop) {
            if (drawerTabButtons.length > 0) {
              drawerTabButtons[0].focus({ preventScroll: true });
            } else if (drawerBodyButtons.length > 0) {
              drawerBodyButtons[0].focus({ preventScroll: true });
            } else {
              (playBtnRef.current ?? controlButtons[0])?.focus({ preventScroll: true });
            }
          } else if (inDrawerTabs) {
            if (drawerBodyButtons.length > 0) {
              drawerBodyButtons[0].focus({ preventScroll: true });
            } else {
              (playBtnRef.current ?? controlButtons[0])?.focus({ preventScroll: true });
            }
          } else if (inDrawerBody) {
            (playBtnRef.current ?? controlButtons[0])?.focus({ preventScroll: true });
          }
        }
      };

      if (action === 'SELECT') {
        if (streamError) {
          const active = document.activeElement as HTMLElement | null;
          if (active && active.closest('[data-player-error="true"]') && active.tagName === 'BUTTON') {
            active.click();
          } else {
            const errBtn = getVisibleButtons('[data-player-error="true"]')[0];
            errBtn?.focus({ preventScroll: true });
            errBtn?.click();
          }
          return;
        }
        if (!wasOsdVisible && activeDrawer === null) {
          requestAnimationFrame(() => {
            (playBtnRef.current ?? getVisibleButtons('[data-player-controls="true"]')[0])?.focus({
              preventScroll: true,
            });
          });
          return;
        }
        const active = document.activeElement as HTMLElement | null;
        if (isPlayerButton(active)) {
          active.click();
        } else {
          (playBtnRef.current ?? getVisibleButtons('[data-player-controls="true"]')[0])?.focus({
            preventScroll: true,
          });
          togglePlayPause();
        }
        return;
      }

      if (action === 'PLAY_PAUSE') {
        togglePlayPause();
      } else if (action === 'PLAY') {
        userPausedRef.current = false;
        videoRef.current?.play().catch(() => {});
      } else if (action === 'PAUSE') {
        userPausedRef.current = true;
        videoRef.current?.pause();
      } else if (action === 'REWIND') {
        if (session.isLive && onChannelStep) {
          onChannelStep(-1);
        } else {
          seekBy(-10);
        }
      } else if (action === 'FAST_FORWARD') {
        if (session.isLive && onChannelStep) {
          onChannelStep(1);
        } else {
          seekBy(10);
        }
      } else if (action === 'UP') {
        movePlayerVerticalFocus('UP');
      } else if (action === 'DOWN') {
        movePlayerVerticalFocus('DOWN');
      } else if (action === 'LEFT') {
        if (streamError || activeDrawer !== null || session.isLive || wasOsdVisible) {
          movePlayerHorizontalFocus(-1);
        } else {
          seekBy(-10);
        }
      } else if (action === 'RIGHT') {
        if (streamError || activeDrawer !== null || session.isLive || wasOsdVisible) {
          movePlayerHorizontalFocus(1);
        } else {
          seekBy(10);
        }
      } else if (action === 'MUTE') {
        setMuted((m) => {
          if (videoRef.current) videoRef.current.muted = !m;
          return !m;
        });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (guideOpen) return;
      wakeOsd();
      const mapped = mapKeyboardEventToFireAction(e, false);
      if (mapped) {
        e.preventDefault();
        handleRemoteAction(mapped);
        return;
      }

      if (screenLocked) return;

      if (e.key === 'g' || e.key === 'G') {
        if (liveChannels.length > 0 && onSelectChannel) {
          e.preventDefault();
          setActiveDrawer(null);
          setGuideOpen(true);
        }
      } else if (e.key === 'k' || (e.key === ' ' && activeDrawer === null)) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (e.key === ' ' && tag === 'BUTTON') return;
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'j') {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === 'l') {
        e.preventDefault();
        seekBy(10);
      } else if (e.key === 'm') {
        e.preventDefault();
        handleRemoteAction('MUTE');
      } else if (e.key === 'c') {
        e.preventDefault();
        if (subtitleOptions.length > 1) {
          handleSelectSubtitle(selectedSubtitle === -1 ? subtitleOptions[1].trackIndex : -1);
        } else {
          flashSeekBadge('No captions embedded in this stream');
        }
      } else if (e.key === 'f') {
        e.preventDefault();
        void handleToggleFullscreenRotate();
      } else if (e.key === 't') {
        e.preventDefault();
        setActiveDrawer((d) => (d === 'sleep' ? null : 'sleep'));
      }
    };

    const onNativeRemoteKey = (evt: Event) => {
      if (guideOpen) return;
      const action = (evt as CustomEvent<{ action?: FireRemoteAction }>).detail?.action;
      if (action) handleRemoteAction(action);
    };

    const onVoicePlayerCommand = (evt: Event) => {
      const cmd = (evt as CustomEvent<{ command?: string }>).detail?.command;
      if (!cmd) return;
      wakeOsd();
      if (cmd === 'pause') {
        userPausedRef.current = true;
        videoRef.current?.pause();
      } else if (cmd === 'play') {
        userPausedRef.current = false;
        videoRef.current?.play().catch(() => {});
      } else if (cmd === 'rewind') seekBy(-15);
      else if (cmd === 'fast_forward') seekBy(15);
      else if (cmd === 'mute') {
        setMuted(true);
        if (videoRef.current) videoRef.current.muted = true;
      } else if (cmd === 'unmute') {
        setMuted(false);
        if (videoRef.current) videoRef.current.muted = false;
      } else if (cmd === 'captions_on') {
        if (subtitleOptions.length > 1) {
          handleSelectSubtitle(subtitleOptions[1].trackIndex);
        } else {
          flashSeekBadge('No captions embedded in this stream');
        }
      } else if (cmd === 'captions_off') {
        handleSelectSubtitle(-1);
      } else if (cmd === 'close') {
        handleExit();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('breezy-remote-key', onNativeRemoteKey);
    window.addEventListener('breezy-player-voice-command', onVoicePlayerCommand);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('breezy-remote-key', onNativeRemoteKey);
      window.removeEventListener('breezy-player-voice-command', onVoicePlayerCommand);
    };
  }, [
    activeDrawer,
    flashSeekBadge,
    guideOpen,
    handleExit,
    liveChannels.length,
    onActivateVoiceSearch,
    onChannelStep,
    onSelectChannel,
    osdVisible,
    screenLocked,
    seekBy,
    session.isLive,
    streamError,
    togglePlayPause,
    wakeOsd,
  ]);

  const progressPercent =
    session.isLive
      ? 100
      : duration > 0
        ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
        : 0;

  const effectiveAspect = aspectMode === 'auto' ? adaptiveDecision.resolvedAspectMode : aspectMode;

  const videoAspectClass =
    effectiveAspect === 'fill' || effectiveAspect === 'zoom'
      ? 'h-full w-full max-h-full max-w-full object-cover object-center'
      : effectiveAspect === 'stretch'
        ? 'h-full w-full max-h-full max-w-full object-fill'
        : effectiveAspect === '16:9'
          ? 'mx-auto my-auto aspect-video max-h-full max-w-full w-full object-contain object-center'
          : 'h-full w-full max-h-full max-w-full object-contain object-center';

  const effectiveZoom = effectiveAspect === 'zoom' ? Math.max(1.16, pinchZoomScale) : pinchZoomScale;

  const playerMenuBtnBase =
    'inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3.5 py-2 font-label text-sm font-semibold whitespace-nowrap transition-colors sm:min-h-[46px] sm:px-4';
  const playerMenuBtnIdle =
    'border-white/20 bg-[#161C29] text-white hover:border-[#00D4FF] hover:bg-[#1E2738]';
  const playerMenuBtnActive =
    'border-[#00D4FF] bg-[#00D4FF] font-bold text-[#001F27]';
  const drawerOptionBase =
    'inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 font-label text-sm font-semibold whitespace-nowrap transition-colors sm:min-h-[44px] sm:px-4';

  const currentAspectSummary =
    aspectMode === 'auto'
      ? `Auto (${ASPECT_LABELS[adaptiveDecision.resolvedAspectMode]})`
      : ASPECT_LABELS[aspectMode];

  const hasActiveSleepTimer = sleepTimerRemainingSec !== null && sleepTimerRemainingSec > 0;
  const activeSettingsBadges: string[] = [];
  if (selectedSubtitle !== -1) activeSettingsBadges.push('CC');
  if (hasActiveSleepTimer) {
    activeSettingsBadges.push(formatSleepCountdown(sleepTimerRemainingSec!, true));
  }

  const drawerTabs: { id: Exclude<ActiveDrawer, null>; label: string }[] = [
    { id: 'picture', label: 'Picture' },
    { id: 'audio', label: 'Audio & Captions' },
    { id: 'sleep', label: 'Sleep Timer' },
    { id: 'tools', label: 'More Tools' },
  ];

  const controlsPanelContent = (
    <>
      {/* Unified, High-Contrast Tabbed Settings Panel (bounded height & width so nothing ever clips) */}
      {activeDrawer && !screenLocked && (
        <div
          data-player-drawer="true"
          role="region"
          aria-label="Player Settings"
          className="flex max-h-[46dvh] w-full max-w-3xl flex-col self-end overflow-hidden rounded-2xl border border-white/20 bg-[#0D121C] shadow-[0_20px_60px_rgba(0,0,0,0.96)]"
        >
          {/* Settings Tab Header */}
          <div
            data-player-drawer-tabs="true"
            role="tablist"
            aria-label="Player settings sections"
            className="flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-white/15 bg-[#121826] px-3.5 py-2.5 sm:px-4"
          >
            <div className="flex items-center gap-1.5">
              {drawerTabs.map((tab) => {
                const isSelected = activeDrawer === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveDrawer(tab.id)}
                    className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center rounded-lg px-3.5 py-1.5 font-label text-sm font-semibold whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'bg-[#00D4FF] font-bold text-[#001F27]'
                        : 'text-white/80 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveDrawer(null);
                requestAnimationFrame(() => playBtnRef.current?.focus({ preventScroll: true }));
              }}
              aria-label="Close settings"
              className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-[#1A2233] px-3 py-1.5 font-label text-sm font-semibold text-white whitespace-nowrap transition-colors hover:border-[#00D4FF]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>

          {/* Settings Tab Body */}
          <div
            data-player-drawer-body="true"
            className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5"
          >
            {activeDrawer === 'picture' && (
              <>
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-headline text-sm font-bold text-white sm:text-base">
                      Video Quality
                    </span>
                    <span className="font-body text-xs text-white/70">
                      Currently playing {activeRenditionLabel}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {qualityOptions.map((opt) => {
                      const active = selectedQuality === opt.levelIndex;
                      return (
                        <button
                          key={opt.levelIndex}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectQuality(opt.levelIndex)}
                          className={`${drawerOptionBase} ${
                            active
                              ? playerMenuBtnActive
                              : 'border-white/20 bg-[#182030] text-white hover:border-[#00D4FF]'
                          }`}
                        >
                          {active && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                          <span>
                            {opt.levelIndex === -1
                              ? `Auto (${adaptiveDecision.targetLabel})`
                              : opt.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="h-px w-full bg-white/10" aria-hidden="true" />

                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-headline text-sm font-bold text-white sm:text-base">
                      Screen Fit
                    </span>
                    <span className="font-body text-xs text-white/70">
                      {ASPECT_DESCRIPTIONS[aspectMode]}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ASPECT_ORDER.map((mode) => {
                      const active = aspectMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectAspect(mode)}
                          className={`${drawerOptionBase} ${
                            active
                              ? playerMenuBtnActive
                              : 'border-white/20 bg-[#182030] text-white hover:border-[#00D4FF]'
                          }`}
                        >
                          {active && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                          <span>
                            {mode === 'auto'
                              ? `Auto (${ASPECT_LABELS[adaptiveDecision.resolvedAspectMode]})`
                              : ASPECT_LABELS[mode]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {activeDrawer === 'audio' && (
              <>
                <div className="flex flex-col gap-2.5">
                  <span className="font-headline text-sm font-bold text-white sm:text-base">
                    Audio Track
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {audioOptions.map((opt) => {
                      const active = selectedAudio === opt.trackIndex;
                      return (
                        <button
                          key={opt.trackIndex}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleSelectAudio(opt.trackIndex)}
                          className={`${drawerOptionBase} ${
                            active
                              ? playerMenuBtnActive
                              : 'border-white/20 bg-[#182030] text-white hover:border-[#00D4FF]'
                          }`}
                        >
                          {active && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="h-px w-full bg-white/10" aria-hidden="true" />

                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-headline text-sm font-bold text-white sm:text-base">
                      Closed Captions
                    </span>
                    <span className="font-body text-xs text-white/70">
                      {selectedSubtitle === -1 ? 'Captions off' : 'Captions enabled'}
                    </span>
                  </div>
                  {subtitleOptions.length > 1 ? (
                    <div className="flex flex-wrap gap-2">
                      {subtitleOptions.map((opt) => {
                        const active = selectedSubtitle === opt.trackIndex;
                        return (
                          <button
                            key={opt.trackIndex}
                            type="button"
                            aria-pressed={active}
                            onClick={() => handleSelectSubtitle(opt.trackIndex)}
                            className={`${drawerOptionBase} ${
                              active
                                ? playerMenuBtnActive
                                : 'border-white/20 bg-[#182030] text-white hover:border-[#00D4FF]'
                            }`}
                          >
                            {active && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="font-body text-sm text-white/70">
                      No embedded captions are provided by this stream.
                    </p>
                  )}
                </div>
              </>
            )}

            {activeDrawer === 'sleep' && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-headline text-sm font-bold text-white sm:text-base">
                    Auto-Stop Sleep Timer
                  </span>
                  <span className="font-body text-xs text-[#6AE8FF] tabular-nums sm:text-sm">
                    {hasActiveSleepTimer
                      ? `Stops automatically in ${formatSleepCountdown(sleepTimerRemainingSec!)}`
                      : 'Choose when playback should automatically stop'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {SLEEP_TIMER_PRESETS.map((minutes) => {
                    const isSelected =
                      minutes === 0
                        ? sleepTimerRemainingSec === null && settings.sleepTimerMinutes === 0
                        : settings.sleepTimerMinutes === minutes && sleepTimerRemainingSec !== null;
                    return (
                      <button
                        key={minutes}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleSelectSleepTimer(minutes)}
                        className={`${drawerOptionBase} ${
                          isSelected
                            ? playerMenuBtnActive
                            : 'border-white/20 bg-[#182030] text-white hover:border-[#00D4FF]'
                        }`}
                      >
                        {isSelected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                        <span>{minutes === 0 ? 'Off' : `${minutes} min`}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeDrawer === 'tools' && (
              <>
                {(!layout.isTvMode || canEnterPiP) && (
                  <>
                    <div className="flex flex-col gap-2.5">
                      <span className="font-headline text-sm font-bold text-white sm:text-base">
                        Playback & Screen Controls
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {canEnterPiP && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveDrawer(null);
                              void handleEnterPiP();
                            }}
                            className={`${drawerOptionBase} border-white/20 bg-[#182030] text-white hover:border-[#00D4FF]`}
                          >
                            <PictureInPicture2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Picture-in-Picture</span>
                          </button>
                        )}
                        {!layout.isTvMode && (
                          <button
                            type="button"
                            onClick={() => void handleToggleFullscreenRotate()}
                            className={`${drawerOptionBase} border-white/20 bg-[#182030] text-white hover:border-[#00D4FF]`}
                          >
                            {isFullscreen ? (
                              <Minimize2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            ) : (
                              <RotateCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                            )}
                            <span>
                              {isFullscreen || forcedLandscape ? 'Exit Fullscreen' : 'Rotate Fullscreen'}
                            </span>
                          </button>
                        )}
                        {!layout.isTvMode && (
                          <button
                            type="button"
                            onClick={() => {
                              setScreenLocked(true);
                              setOsdVisible(false);
                              setActiveDrawer(null);
                              setShowUnlockHint(true);
                              if (unlockHintTimerRef.current) {
                                window.clearTimeout(unlockHintTimerRef.current);
                              }
                              unlockHintTimerRef.current = window.setTimeout(
                                () => setShowUnlockHint(false),
                                2600
                              );
                            }}
                            className={`${drawerOptionBase} border-white/20 bg-[#182030] text-white hover:border-[#00D4FF]`}
                          >
                            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Lock Touch Controls</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="h-px w-full bg-white/10" aria-hidden="true" />
                  </>
                )}

                <div className="flex flex-col gap-2.5">
                  <span className="font-headline text-sm font-bold text-white sm:text-base">
                    Open in External Player
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {EXTERNAL_PLAYERS.map((player) => (
                      <button
                        key={player.id}
                        type="button"
                        onClick={() => handleLaunchExternalPlayer(player.id)}
                        className={`${drawerOptionBase} border-white/20 bg-[#182030] text-white hover:border-[#00D4FF]`}
                      >
                        <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{player.name}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handleCopyStreamUrl}
                      className={`${drawerOptionBase} border-white/20 bg-[#182030] text-white hover:border-[#00D4FF]`}
                    >
                      <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Copy Stream Link</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Solid High-Contrast Obsidian Control Dock (always readable over any bright video frame) */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/15 bg-[#0B0D12]/95 p-3.5 shadow-[0_20px_56px_rgba(0,0,0,0.92)] sm:gap-3.5 sm:p-5">
        {/* Dock Title & Clean Unboxed Status Metadata */}
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="truncate font-display text-lg font-bold text-white sm:text-2xl">
              {session.title}
            </h2>
            <p className="truncate font-body text-xs text-white/80 sm:text-sm">
              {session.subtitle}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2 font-label text-xs font-semibold text-white/80 tabular-nums sm:text-sm">
            {session.isLive ? (
              <span className="inline-flex items-center gap-1.5 font-bold text-white">
                <span className="h-2 w-2 rounded-full bg-live" aria-hidden="true" />
                Live
              </span>
            ) : (
              <span className="text-white">
                {formatTimecode(currentTime)} / {formatTimecode(duration)}
              </span>
            )}
            <span className="text-white/35" aria-hidden="true">
              ·
            </span>
            <span className="text-[#6AE8FF]">{activeRenditionLabel}</span>
            <span className="hidden text-white/35 sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden text-white/80 sm:inline">{currentAspectSummary}</span>
          </div>
        </div>

        {/* VOD Scrubber OR Clean Live Stream Progress Bar */}
        {session.isLive ? (
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/15" aria-hidden="true">
            <div className="h-full w-full rounded-full bg-gradient-to-r from-[#00D4FF] to-[#00FFB2]" />
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <div
              role="slider"
              tabIndex={0}
              aria-label="Playback position"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
              onClick={(e) => {
                if (!videoRef.current || duration <= 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                const nextTime = ratio * duration;
                videoRef.current.currentTime = nextTime;
                setCurrentTime(nextTime);
                flashSeekBadge(formatTimecode(nextTime));
              }}
              className="relative flex h-5 flex-1 cursor-pointer items-center"
            >
              <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/25">
                <div
                  className="absolute inset-y-0 left-0 bg-white/40"
                  style={{ width: `${bufferedPercent}%` }}
                />
                <div
                  className="relative h-full rounded-full bg-[#00D4FF] transition-[width] duration-150"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Focused, Unmistakable Plain-English Action Row (5–6 clear controls max) */}
        <div
          data-player-controls="true"
          className="flex flex-wrap items-center justify-between gap-2.5"
        >
          {/* Left Group: Playback & Channel Switching */}
          <div className="flex flex-wrap items-center gap-2">
            {session.isLive && onChannelStep && (
              <button
                type="button"
                onClick={() => onChannelStep(-1)}
                aria-label="Previous channel"
                className={`${playerMenuBtnBase} ${playerMenuBtnIdle}`}
              >
                <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Prev Ch</span>
              </button>
            )}

            {!session.isLive && (
              <button
                type="button"
                onClick={() => seekBy(-10)}
                aria-label="Rewind 10 seconds"
                className={`${playerMenuBtnBase} ${playerMenuBtnIdle}`}
              >
                <Rewind className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>-10s</span>
              </button>
            )}

            <button
              ref={playBtnRef}
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause playback' : 'Resume playback'}
              className="inline-flex min-h-[44px] min-w-[116px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#7CEBFF] bg-[#00D4FF] px-5 py-2 font-body text-sm font-bold text-[#001F27] whitespace-nowrap transition-transform hover:scale-[1.02] sm:min-h-[46px] sm:min-w-[128px] sm:px-6"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Resume</span>
                </>
              )}
            </button>

            {session.isLive && onChannelStep && (
              <button
                type="button"
                onClick={() => onChannelStep(1)}
                aria-label="Next channel"
                className={`${playerMenuBtnBase} ${playerMenuBtnIdle}`}
              >
                <span>Next Ch</span>
                <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            )}

            {!session.isLive && (
              <button
                type="button"
                onClick={() => seekBy(10)}
                aria-label="Fast forward 10 seconds"
                className={`${playerMenuBtnBase} ${playerMenuBtnIdle}`}
              >
                <span>+10s</span>
                <FastForward className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            )}

            {session.nextEpisode && onPlayNextEpisode && (
              <button
                type="button"
                onClick={() => onPlayNextEpisode(session.nextEpisode!)}
                className={`${playerMenuBtnBase} ${playerMenuBtnIdle}`}
              >
                <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Next Episode</span>
              </button>
            )}
          </div>

          {/* Right Group: Guide, Audio Mute & Unified Settings */}
          <div className="flex flex-wrap items-center gap-2">
            {liveChannels.length > 0 && onSelectChannel && (
              <button
                type="button"
                onClick={() => {
                  setActiveDrawer(null);
                  setGuideOpen((open) => !open);
                }}
                aria-expanded={guideOpen}
                className={`${playerMenuBtnBase} ${
                  guideOpen
                    ? playerMenuBtnActive
                    : 'border-[#00D4FF]/60 bg-[#132030] text-white hover:border-[#00D4FF] hover:bg-[#1A2D42]'
                }`}
              >
                <ListVideo
                  className={`h-4 w-4 shrink-0 ${guideOpen ? 'text-[#001F27]' : 'text-[#00D4FF]'}`}
                  aria-hidden="true"
                />
                <span>TV Guide</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setMuted((m) => {
                  if (videoRef.current) videoRef.current.muted = !m;
                  return !m;
                });
              }}
              aria-pressed={muted}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className={`${playerMenuBtnBase} ${
                muted
                  ? 'border-[#FFB800]/80 bg-[#2A220D] text-[#FFD54F] hover:border-[#FFB800]'
                  : playerMenuBtnIdle
              }`}
            >
              {muted ? (
                <>
                  <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Muted</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Mute</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveDrawer((d) => (d ? null : 'picture'))}
              aria-expanded={activeDrawer !== null}
              className={`${playerMenuBtnBase} ${
                activeDrawer !== null ? playerMenuBtnActive : playerMenuBtnIdle
              }`}
            >
              <Settings2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {activeSettingsBadges.length > 0
                  ? `Settings · ${activeSettingsBadges.join(' · ')}`
                  : 'Settings'}
              </span>
            </button>
          </div>
        </div>

        {/* Quiet Remote & Keyboard Navigation Guide (shown on TV & Desktop for instant clarity) */}
        <div
          aria-hidden="true"
          className="hidden flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 font-label text-xs text-white/60 sm:flex"
        >
          <span>
            {layout.isTvMode
              ? 'D-Pad Move · OK Select · Up Top Bar · Menu Settings · Back Exit'
              : 'Arrows Move · Enter Select · G TV Guide · M Mute · Esc Exit'}
          </span>
          <span className="text-white/50">
            {session.isLive ? 'CH+ / CH- Switch Channels' : 'J / L Skip 10s · C Captions'}
          </span>
        </div>
      </div>
    </>
  );

  // Foldable Tabletop Posture: Video cleanly docked in upper half above hinge, controls & live channel switcher in lower half
  if (isTabletop && hingeTopPx !== null && hingeBottomPx !== null) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Playing ${session.title} in tabletop posture`}
        className="fixed inset-0 z-50 flex flex-col bg-[#0B0D12] text-on-surface"
      >
        {/* Upper Half: Unobstructed Video Pane Above Hinge */}
        <div
          style={{ height: `${hingeTopPx}px`, paddingTop: 'var(--safe-top)' }}
          className="relative w-full shrink-0 overflow-hidden bg-black"
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={muted}
            preload="auto"
            className={`${videoAspectClass} bg-black`}
            style={effectiveZoom > 1 ? { transform: `scale(${effectiveZoom})` } : undefined}
          />
          {brightness < 0.99 && (
            <div
              className="pointer-events-none absolute inset-0 bg-black"
              style={{ opacity: Math.max(0, Math.min(0.85, 1 - brightness)) }}
              aria-hidden="true"
            />
          )}

          {isBuffering && !streamError && (
            <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3">
              <div className="relative flex h-16 w-16 items-center justify-center">
                <div className="absolute inset-0 animate-spin rounded-full border-4 border-surface-container-high border-t-[#00D4FF] border-r-[#00FFB2]" />
                <BreezyBrandMark size="sm" glow={false} className="border-none bg-transparent shadow-none" />
              </div>
              {statusNote && (
                <span className="rounded-full border border-outline bg-surface-container/90 px-4 py-1.5 font-label text-xs font-semibold text-on-surface">
                  {statusNote}
                </span>
              )}
            </div>
          )}

        </div>

        {/* Physical Hinge Gap */}
        <div
          style={{ height: `${Math.max(0, hingeBottomPx - hingeTopPx)}px` }}
          className="w-full shrink-0 bg-black"
          aria-hidden="true"
        />

        {/* Lower Half: Docked Controls, EPG & Quick Channel Switcher Below Hinge */}
        <div
          style={{
            paddingBottom: 'calc(var(--safe-bottom) + 16px)',
            paddingLeft: 'calc(var(--safe-left) + 20px)',
            paddingRight: 'calc(var(--safe-right) + 20px)',
          }}
          className="flex min-h-0 flex-1 flex-col justify-between gap-4 overflow-y-auto border-t border-outline bg-surface-container/95 pt-4"
        >
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleExit}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-outline bg-surface-container-low px-4 py-2 font-label text-sm font-semibold text-on-surface"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>

            <div className="flex items-center gap-3 font-label text-xs font-semibold text-white/80 tabular-nums">
              {hasActiveSleepTimer && (
                <span className="inline-flex items-center gap-1.5 text-primary">
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{formatSleepCountdown(sleepTimerRemainingSec!, true)}</span>
                </span>
              )}
              <span>Tabletop Mode</span>
              <span aria-hidden="true">·</span>
              <span className="text-primary">{activeRenditionLabel}</span>
            </div>
          </div>

          {sleepTimerRemainingSec !== null &&
            sleepTimerRemainingSec > 0 &&
            sleepTimerRemainingSec <= 60 && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary bg-primary/15 px-4 py-2.5"
              >
                <div className="flex items-center gap-2 font-label text-xs font-bold text-primary tabular-nums sm:text-sm">
                  <Moon className="h-4 w-4" aria-hidden="true" />
                  <span>Sleep timer stopping stream in {sleepTimerRemainingSec}s</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onExtendSleepTimer?.(30)}
                    className="min-h-[40px] cursor-pointer rounded-full bg-primary px-4 py-1.5 font-label text-xs font-semibold text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    +30 min
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectSleepTimer(0)}
                    className="min-h-[40px] cursor-pointer rounded-full border border-outline bg-surface-container px-4 py-1.5 font-label text-xs font-semibold text-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    Turn Off
                  </button>
                </div>
              </div>
            )}

          <div className="flex flex-col gap-3">{controlsPanelContent}</div>

          {session.isLive && liveChannels.length > 0 && onSelectChannel && (
            <div className="flex flex-col gap-2 pt-1">
              <span className="font-label text-xs font-semibold tracking-wide text-on-surface-variant uppercase">
                Quick Channel Switcher
              </span>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {liveChannels.slice(0, 12).map((ch) => {
                  const isCurrent = ch.id === session.mediaId;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => onSelectChannel(ch)}
                      className={`min-h-[48px] shrink-0 cursor-pointer rounded-xl border px-3.5 py-2 text-left transition-colors ${
                        isCurrent
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-outline bg-surface-container-low text-on-surface hover:border-primary'
                      }`}
                    >
                      <div className="font-label text-xs font-bold tabular-nums">
                        CH {ch.number}
                      </div>
                      <div className="max-w-[140px] truncate font-body text-xs font-semibold">
                        {ch.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {guideOpen && liveChannels.length > 0 && onSelectChannel && (
          <InPlayerTvGuide
            channels={liveChannels}
            favoriteIds={favoriteIds}
            sourceConfig={sourceConfig}
            sourceStatuses={sourceStatuses}
            currentMediaId={session.mediaId}
            isTvMode={layout.isTvMode}
            onToggleFavorite={onToggleFavorite}
            onLoadServerOnDemand={onLoadServerOnDemand}
            onSelectChannel={onSelectChannel}
            onClose={() => {
              setGuideOpen(false);
              requestAnimationFrame(() => playBtnRef.current?.focus());
            }}
          />
        )}
      </div>
    );
  }

  // Standard Full-Bleed Player (Fire TV, Compact Phones, Foldables Flat/Book, Tablets)
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${session.title}`}
      onMouseMove={!layout.isTouchDevice ? wakeOsd : undefined}
      className="fixed inset-0 z-50 flex h-[100dvh] w-[100vw] max-h-[100dvh] max-w-[100vw] flex-col justify-between overflow-hidden bg-black text-on-surface select-none"
    >
      {/* Hardware-Accelerated Video Surface + Touch Gesture Capture Layer */}
      <div
        onTouchStart={handleSurfaceTouchStart}
        onTouchMove={handleSurfaceTouchMove}
        onTouchEnd={handleSurfaceTouchEnd}
        onClick={() => {
          if (guideOpen) {
            setGuideOpen(false);
            return;
          }
          if (!layout.isTouchDevice) {
            if (screenLocked) {
              wakeOsd();
            } else {
              setOsdVisible((v) => !v);
            }
          }
        }}
        className={`absolute inset-0 flex h-full w-full items-center justify-center overflow-hidden bg-black touch-none transition-[padding] duration-200 ${
          guideOpen ? 'pb-[74dvh] sm:pb-0 sm:pr-[460px] lg:pr-[540px]' : ''
        }`}
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={muted}
          preload="auto"
          className={`${videoAspectClass} bg-black`}
          style={effectiveZoom > 1 ? { transform: `scale(${effectiveZoom})` } : undefined}
        />
        {brightness < 0.99 && (
          <div
            className="pointer-events-none absolute inset-0 bg-black"
            style={{ opacity: Math.max(0, Math.min(0.85, 1 - brightness)) }}
            aria-hidden="true"
          />
        )}
        <div
          className={`pointer-events-none absolute inset-0 bg-gradient-to-b from-black/85 via-black/15 to-black/95 transition-opacity duration-200 ${
            (osdVisible && !screenLocked) || Boolean(streamError) ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </div>

      {/* Double-Tap Seek Visual Ripple Indicator */}
      {seekRipple && (
        <div
          className={`pointer-events-none absolute top-1/2 z-30 flex h-28 w-28 -translate-y-1/2 items-center justify-center rounded-full bg-primary/25 font-headline text-xl font-bold text-white ring-2 ring-primary/60 backdrop-blur-md ${
            seekRipple.side === 'left' ? 'left-10 sm:left-20' : 'right-10 sm:right-20'
          }`}
        >
          {seekRipple.label}
        </div>
      )}

      {/* Vertical Swipe Brightness / Volume HUD */}
      {gestureHud && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 z-30 flex -translate-x-1/2 -translate-y-1/2 items-center gap-3 rounded-full border border-primary/60 bg-surface-container/95 px-6 py-3 shadow-2xl backdrop-blur-xl">
          {gestureHud.kind === 'brightness' ? (
            <Sun className="h-5 w-5 text-primary" aria-hidden="true" />
          ) : (
            <Volume2 className="h-5 w-5 text-primary" aria-hidden="true" />
          )}
          <span className="font-label text-base font-bold text-on-surface tabular-nums">
            {gestureHud.kind === 'brightness' ? 'Brightness' : 'Volume'} {gestureHud.percent}%
          </span>
        </div>
      )}

      {/* Screen Lock Floating Unlock Pill */}
      {screenLocked && showUnlockHint && (
        <div className="absolute top-1/2 left-1/2 z-40 -translate-x-1/2 -translate-y-1/2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setScreenLocked(false);
              setShowUnlockHint(false);
              setOsdVisible(true);
              flashSeekBadge('Screen Unlocked');
            }}
            className="inline-flex min-h-[52px] cursor-pointer items-center gap-2.5 rounded-full border-2 border-primary bg-surface-container/95 px-7 py-3 font-label text-base font-bold text-on-surface shadow-2xl backdrop-blur-xl"
          >
            <Unlock className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>Tap to Unlock</span>
          </button>
        </div>
      )}

      {/* Live Buffering Spinner */}
      {isBuffering && !streamError && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-4"
        >
          <div className="relative flex h-20 w-20 items-center justify-center">
            <div className="absolute inset-0 animate-spin rounded-full border-4 border-surface-container-high border-t-[#00D4FF] border-r-[#00FFB2]" />
            <BreezyBrandMark size="sm" glow={false} className="border-none bg-transparent shadow-none" />
          </div>
          {statusNote && (
            <span className="rounded-full border border-outline bg-surface-container/90 px-5 py-2 font-label text-sm font-semibold text-on-surface backdrop-blur-md sm:text-base">
              {statusNote}
            </span>
          )}
        </div>
      )}

      {/* Transient Seek / Aspect / Audio Feedback Badge */}
      {seekBadge && !streamError && !gestureHud && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 z-30 -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/60 bg-surface-container/95 px-6 py-2.5 font-headline text-lg font-bold text-on-surface shadow-2xl tabular-nums backdrop-blur-xl sm:text-2xl">
          {seekBadge}
        </div>
      )}

      {/* Friendly Plain-English Stream Error Overlay */}
      {streamError && (
        <div
          role="alert"
          className="absolute inset-0 z-30 flex items-center justify-center bg-surface/90 p-6 backdrop-blur-md"
        >
          <div className="flex max-w-xl flex-col items-center gap-5 rounded-2xl border border-outline bg-surface-container p-8 text-center shadow-2xl">
            <h2 className="font-headline text-[26px] font-bold text-on-surface sm:text-[28px]">
              Stream Unavailable
            </h2>
            <p className="font-body text-base text-on-surface-variant sm:text-lg">{streamError}</p>
            <div
              data-player-error="true"
              className="flex flex-wrap items-center justify-center gap-3 pt-2"
            >
              <button
                ref={retryBtnRef}
                type="button"
                onClick={handleRetry}
                className="inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-primary px-7 py-3 font-body text-base font-semibold text-on-primary shadow-xl transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
              >
                <RefreshCw className="h-5 w-5" aria-hidden="true" />
                <span>Retry</span>
              </button>
              {session.sources.length > 1 && (
                <button
                  type="button"
                  onClick={handleSwitchSource}
                  className="inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full border border-outline bg-secondary px-7 py-3 font-body text-base font-semibold text-on-secondary transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span>Switch Source</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleLaunchExternalPlayer('vlc')}
                className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full border border-primary/60 bg-primary/15 px-6 py-3 font-body text-base font-semibold text-primary hover:bg-primary hover:text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ExternalLink className="h-5 w-5" aria-hidden="true" />
                <span>Open in VLC</span>
              </button>
              <button
                type="button"
                onClick={handleExit}
                className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full border border-outline bg-surface-container-low px-6 py-3 font-body text-base font-semibold text-on-surface-variant hover:text-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span>Back</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Up Next Auto-Play Countdown Card */}
      {upNextCountdown !== null && session.nextEpisode && !streamError && !screenLocked && (
        <aside
          aria-label="Up Next Episode"
          className="fixed right-5 bottom-32 z-30 flex w-[300px] max-w-[calc(100vw-2.5rem)] flex-col gap-3 rounded-2xl border-2 border-primary bg-[#0D121B]/98 p-3.5 shadow-2xl sm:right-8 sm:bottom-36 sm:w-[340px] sm:p-4 lg:right-14 lg:bottom-40"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-xs font-bold tracking-wider text-primary uppercase">
              {upNextCountdown > 0 ? `Up Next in ${upNextCountdown}s` : 'Up Next'}
            </span>
            <span className="font-label text-xs font-semibold text-on-surface-variant">
              {session.nextEpisode.label}
            </span>
          </div>
          <div className="flex items-center gap-3.5">
            <img
              src={session.nextEpisode.image}
              alt={session.nextEpisode.title}
              referrerPolicy="no-referrer"
              className="h-16 w-28 shrink-0 rounded-lg object-cover"
            />
            <div className="min-w-0">
              <div className="truncate font-headline text-base font-semibold text-on-surface sm:text-lg">
                {session.nextEpisode.title}
              </div>
              <div className="font-body text-sm text-on-surface-variant">
                {session.nextEpisode.duration}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onPlayNextEpisode?.(session.nextEpisode!)}
              className="inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-primary py-2 font-label text-sm font-semibold text-on-primary"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
              <span>Play Next Now</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUpNextCountdown(null);
                setUpNextDismissed(true);
              }}
              className="min-h-[40px] cursor-pointer rounded-full border border-white/30 bg-[#171E2C] px-4 py-2 font-label text-sm font-semibold text-white hover:border-primary"
            >
              Cancel
            </button>
          </div>
        </aside>
      )}

      {/* Sleep Timer Final 60-Second Shutdown Warning */}
      {sleepTimerRemainingSec !== null &&
        sleepTimerRemainingSec > 0 &&
        sleepTimerRemainingSec <= 60 &&
        !streamError &&
        !screenLocked && (
          <aside
            role="alert"
            aria-label="Sleep Timer Countdown"
            className="fixed right-5 bottom-32 z-30 flex w-[300px] max-w-[calc(100vw-2.5rem)] flex-col gap-3 rounded-2xl border-2 border-primary bg-[#0D121B]/98 p-3.5 shadow-2xl sm:right-8 sm:bottom-36 sm:w-[340px] sm:p-4 lg:right-14 lg:bottom-40"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-label text-xs font-bold tracking-wider text-primary uppercase">
                <Moon className="h-4 w-4" aria-hidden="true" />
                <span>Sleep Timer</span>
              </span>
              <span className="font-label text-sm font-bold text-on-surface tabular-nums">
                {sleepTimerRemainingSec}s
              </span>
            </div>
            <p className="font-body text-sm text-on-surface-variant">
              Streaming will shut down automatically in{' '}
              <strong className="text-on-surface tabular-nums">{sleepTimerRemainingSec}s</strong>.
            </p>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onExtendSleepTimer?.(30)}
                className="min-h-[44px] flex-1 cursor-pointer rounded-full bg-primary px-4 py-2 font-label text-sm font-semibold text-on-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                +30 min
              </button>
              <button
                type="button"
                onClick={() => handleSelectSleepTimer(0)}
                className="min-h-[44px] cursor-pointer rounded-full border border-outline bg-surface-container-high px-4 py-2 font-label text-sm font-semibold text-on-surface-variant hover:text-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Turn Off
              </button>
            </div>
          </aside>
        )}

      {/* Clean Top OSD Bar with TV Overscan & Mobile Safe Edge Insets */}
      <div
        data-player-topbar="true"
        onFocusCapture={wakeOsd}
        style={
          layout.isTvMode
            ? {
                paddingTop: 'max(calc(var(--safe-top) + 22px), 4.5vh)',
                paddingLeft: 'max(calc(var(--safe-left) + 32px), 4.5vw)',
                paddingRight: 'max(calc(var(--safe-right) + 32px), 4.5vw)',
              }
            : {
                paddingTop: 'calc(var(--safe-top) + 12px)',
                paddingLeft: 'calc(var(--safe-left) + 14px)',
                paddingRight: 'calc(var(--safe-right) + 14px)',
              }
        }
        className={`relative z-20 flex flex-wrap items-center justify-between gap-2 pb-4 bg-gradient-to-b from-black/85 via-black/45 to-transparent transition-opacity duration-200 ${
          osdVisible && !screenLocked && !guideOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExit}
            className={`${playerMenuBtnBase} border-white/25 bg-[#0B0D12]/92 text-white hover:border-[#00D4FF] hover:bg-[#161D2B]`}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Back</span>
          </button>

          {onActivateVoiceSearch && (
            <button
              type="button"
              onClick={onActivateVoiceSearch}
              className={`${playerMenuBtnBase} border-white/25 bg-[#0B0D12]/92 text-white hover:border-[#00D4FF] hover:bg-[#161D2B]`}
            >
              <Mic className="h-4 w-4 shrink-0 text-[#00D4FF]" aria-hidden="true" />
              <span>Voice Search</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {hasActiveSleepTimer && (
            <button
              type="button"
              onClick={() => setActiveDrawer((d) => (d === 'sleep' ? null : 'sleep'))}
              className={`${playerMenuBtnBase} ${playerMenuBtnActive} tabular-nums`}
            >
              <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Sleep {formatSleepCountdown(sleepTimerRemainingSec!, true)}</span>
            </button>
          )}

          {session.sources.length > 1 && (
            <button
              type="button"
              onClick={handleSwitchSource}
              className={`${playerMenuBtnBase} border-white/25 bg-[#0B0D12]/92 text-white hover:border-[#00D4FF] hover:bg-[#161D2B]`}
            >
              <span>
                Switch Stream ({sourceIndex + 1}/{session.sources.length})
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Bottom OSD Controls + Track Drawers with TV Overscan & Mobile Safe Edge Insets */}
      <div
        onFocusCapture={wakeOsd}
        style={
          layout.isTvMode
            ? {
                paddingBottom: 'max(calc(var(--safe-bottom) + 24px), 4.8vh)',
                paddingLeft: 'max(calc(var(--safe-left) + 32px), 4.5vw)',
                paddingRight: 'max(calc(var(--safe-right) + 32px), 4.5vw)',
              }
            : {
                paddingBottom: 'calc(var(--safe-bottom) + 14px)',
                paddingLeft: 'calc(var(--safe-left) + 14px)',
                paddingRight: 'calc(var(--safe-right) + 14px)',
              }
        }
        className={`relative z-20 flex flex-col gap-2 pt-6 bg-gradient-to-t from-black/95 via-black/78 to-transparent transition-opacity duration-200 ${
          osdVisible && !screenLocked && !guideOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        {controlsPanelContent}
      </div>

      {/* Picture-Behind-Guide Live TV Guide Overlay (browse while current stream keeps playing) */}
      {guideOpen && liveChannels.length > 0 && onSelectChannel && (
        <InPlayerTvGuide
          channels={liveChannels}
          favoriteIds={favoriteIds}
          sourceConfig={sourceConfig}
          sourceStatuses={sourceStatuses}
          currentMediaId={session.mediaId}
          isTvMode={layout.isTvMode}
          onToggleFavorite={onToggleFavorite}
          onLoadServerOnDemand={onLoadServerOnDemand}
          onSelectChannel={onSelectChannel}
          onClose={() => {
            setGuideOpen(false);
            wakeOsd();
            requestAnimationFrame(() => playBtnRef.current?.focus());
          }}
        />
      )}
    </div>
  );
}
