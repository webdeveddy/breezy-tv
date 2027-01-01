import type { NavRoute, SleepTimerMinutes } from '../data/catalog';

export type FireRemoteAction =
  | 'UP'
  | 'DOWN'
  | 'LEFT'
  | 'RIGHT'
  | 'SELECT'
  | 'BACK'
  | 'HOME'
  | 'MENU'
  | 'PLAY_PAUSE'
  | 'PLAY'
  | 'PAUSE'
  | 'REWIND'
  | 'FAST_FORWARD'
  | 'CHANNEL_UP'
  | 'CHANNEL_DOWN'
  | 'GUIDE'
  | 'VOICE_SEARCH'
  | 'MUTE';

export interface NativeFireRemoteBridge {
  startVoiceSearch: () => void;
  isFireTv?: () => boolean;
}

declare global {
  interface Window {
    BreezyFireRemote?: NativeFireRemoteBridge;
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

export interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

/**
 * Maps browser KeyboardEvent (including Android TV / Fire TV WebView key codes)
 * into canonical Fire TV Stick remote actions.
 */
export function mapKeyboardEventToFireAction(
  event: KeyboardEvent,
  isTyping: boolean
): FireRemoteAction | null {
  const key = event.key;
  const code = event.keyCode || event.which;

  // Hardware Voice / Alexa / Search button works even while browsing
  if (
    key === 'BrowserSearch' ||
    key === 'Search' ||
    key === 'VoiceAssist' ||
    key === 'LaunchAssistant' ||
    key === 'MicrophoneToggle' ||
    key === 'F3' ||
    code === 84 || // Android KEYCODE_SEARCH
    code === 219 || // Android KEYCODE_ASSIST
    code === 231 // Android KEYCODE_VOICE_ASSIST
  ) {
    return 'VOICE_SEARCH';
  }

  // Dedicated Fire TV Guide button
  if (key === 'Guide' || key === 'TVGuide' || key === 'F1' || code === 172) {
    return 'GUIDE';
  }

  // Dedicated Fire TV Menu (3-line) button
  if (key === 'ContextMenu' || key === 'Menu' || key === 'F2' || code === 82) {
    return 'MENU';
  }

  // Dedicated Fire TV Media transport keys
  if (key === 'MediaPlayPause' || code === 85 || code === 179) return 'PLAY_PAUSE';
  if (key === 'MediaPlay' || code === 126) return 'PLAY';
  if (key === 'MediaPause' || code === 127) return 'PAUSE';
  if (key === 'MediaRewind' || code === 89) return 'REWIND';
  if (key === 'MediaFastForward' || code === 90) return 'FAST_FORWARD';
  if (key === 'AudioVolumeMute' || code === 164) return 'MUTE';

  // Channel Up / Down (Fire TV Remote Pro & Fire TV Edition)
  if (key === 'ChannelUp' || key === 'MediaTrackNext' || code === 166 || code === 87) {
    return 'CHANNEL_UP';
  }
  if (key === 'ChannelDown' || key === 'MediaTrackPrevious' || code === 167 || code === 88) {
    return 'CHANNEL_DOWN';
  }

  // Back button
  if (
    key === 'Escape' ||
    key === 'BrowserBack' ||
    key === 'GoBack' ||
    code === 4 ||
    (key === 'Backspace' && !isTyping)
  ) {
    return 'BACK';
  }

  if (isTyping) return null;

  // D-pad directional keys
  if (key === 'ArrowUp' || code === 19) return 'UP';
  if (key === 'ArrowDown' || code === 20) return 'DOWN';
  if (key === 'ArrowLeft' || code === 21) return 'LEFT';
  if (key === 'ArrowRight' || code === 22) return 'RIGHT';
  if (key === 'Select' || code === 23) return 'SELECT';

  // Web keyboard convenience shortcuts for testing Fire TV remote on desktop
  if (key === '/' || key === 'v') return 'VOICE_SEARCH';
  if (key === 'PageUp') return 'CHANNEL_UP';
  if (key === 'PageDown') return 'CHANNEL_DOWN';

  return null;
}

export type ParsedVoiceIntent =
  | { type: 'navigate'; route: Exclude<NavRoute, 'detail'>; settingsTab?: 'general' | 'sources' | 'updates' }
  | { type: 'player_control'; command: 'play' | 'pause' | 'rewind' | 'fast_forward' | 'mute' | 'unmute' | 'captions_on' | 'captions_off' | 'close' }
  | { type: 'sleep_timer'; minutes: SleepTimerMinutes }
  | { type: 'play_query'; query: string }
  | { type: 'search_query'; query: string };

/**
 * Parses natural Alexa / Voice Remote spoken phrases into direct Breezy TV actions.
 */
export function parseVoiceCommand(rawTranscript: string): ParsedVoiceIntent {
  const cleaned = rawTranscript
    .trim()
    .replace(/^(alexa|hey alexa|ok google|breezy|breezy tv)[,\s]+/i, '')
    .replace(/[.!?]+$/, '')
    .trim();

  const lower = cleaned.toLowerCase();

  // Direct playback controls
  if (/^(pause|stop|freeze)(\s+(video|stream|playback|tv))?$/.test(lower)) {
    return { type: 'player_control', command: 'pause' };
  }
  if (/^(play|resume|unpause|continue)(\s+(video|stream|playback))?$/.test(lower)) {
    return { type: 'player_control', command: 'play' };
  }
  if (/^(rewind|go back|skip back)/.test(lower)) {
    return { type: 'player_control', command: 'rewind' };
  }
  if (/^(fast forward|skip forward|skip ahead)/.test(lower)) {
    return { type: 'player_control', command: 'fast_forward' };
  }
  if (/^mute(\s+(audio|sound|tv))?$/.test(lower)) {
    return { type: 'player_control', command: 'mute' };
  }
  if (/^unmute(\s+(audio|sound|tv))?$/.test(lower)) {
    return { type: 'player_control', command: 'unmute' };
  }
  if (/^(turn on |enable )?(subtitles|captions)(\s+on)?$/.test(lower)) {
    return { type: 'player_control', command: 'captions_on' };
  }
  if (/^(turn off |disable )?(subtitles|captions)(\s+off)?$/.test(lower)) {
    return { type: 'player_control', command: 'captions_off' };
  }
  if (/^(exit|close)\s+(player|video|stream)$/.test(lower)) {
    return { type: 'player_control', command: 'close' };
  }

  // Sleep timer voice commands ("set sleep timer to 60 minutes", "sleep timer 2 hours", "turn off sleep timer")
  if (/(cancel|stop|disable|turn off|clear)\s+(the\s+)?sleep\s*timer|sleep\s*timer\s+(off|cancel)/.test(lower)) {
    return { type: 'sleep_timer', minutes: 0 };
  }
  if (/sleep\s*timer/.test(lower)) {
    if (/(180|3\s*hours?|three\s*hours?)/.test(lower)) {
      return { type: 'sleep_timer', minutes: 180 };
    }
    if (/(120|2\s*hours?|two\s*hours?)/.test(lower)) {
      return { type: 'sleep_timer', minutes: 120 };
    }
    if (/(90|1\.5\s*hours?|one\s+and\s+a\s+half\s*hours?)/.test(lower)) {
      return { type: 'sleep_timer', minutes: 90 };
    }
    if (/(60|1\s*hour|an\s*hour|one\s*hour)/.test(lower)) {
      return { type: 'sleep_timer', minutes: 60 };
    }
    if (/(30|half\s+(?:an\s+)?hour)/.test(lower)) {
      return { type: 'sleep_timer', minutes: 30 };
    }
  }

  // Direct navigation commands
  if (/^(check for updates|update app|system updates|github updates|open updates)$/.test(lower)) {
    return { type: 'navigate', route: 'settings', settingsTab: 'updates' };
  }
  if (/^(open |go to |show )?(sources|playlists|epg|channels settings)$/.test(lower)) {
    return { type: 'navigate', route: 'settings', settingsTab: 'sources' };
  }
  if (/^(open |go to |show )?settings$/.test(lower)) {
    return { type: 'navigate', route: 'settings', settingsTab: 'general' };
  }
  if (/^(open |go to |show )?(live tv|live|tv guide|guide|channels)$/.test(lower)) {
    return { type: 'navigate', route: 'live' };
  }
  if (/^(open |go to |show )?movies$/.test(lower)) {
    return { type: 'navigate', route: 'movies' };
  }
  if (/^(open |go to |show )?(series|shows|tv shows)$/.test(lower)) {
    return { type: 'navigate', route: 'series' };
  }
  if (/^(open |go to |show )?(favorites|my list|watchlist)$/.test(lower)) {
    return { type: 'navigate', route: 'favorites' };
  }
  if (/^(open |go to |show )?home$/.test(lower)) {
    return { type: 'navigate', route: 'home' };
  }

  // "Play <title>" / "Watch <channel>" / "Tune to <channel>"
  const playMatch = cleaned.match(/^(?:play|watch|tune to|put on|open)\s+(.+)$/i);
  if (playMatch && playMatch[1].trim().length > 0) {
    return { type: 'play_query', query: playMatch[1].trim() };
  }

  // "Search for <term>" / "Find <term>"
  const searchMatch = cleaned.match(/^(?:search(?: for)?|find|look for|show me)\s+(.+)$/i);
  if (searchMatch && searchMatch[1].trim().length > 0) {
    return { type: 'search_query', query: searchMatch[1].trim() };
  }

  return { type: 'search_query', query: cleaned };
}

export function isWebSpeechAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
  );
}

export function hasNativeFireVoiceBridge(): boolean {
  return typeof window !== 'undefined' && Boolean(window.BreezyFireRemote?.startVoiceSearch);
}

/**
 * Triggers the native Fire OS / Android Speech Recognizer when running inside the Fire TV APK.
 * Returns true if native bridge handled the request.
 */
export function triggerNativeFireVoiceSearch(): boolean {
  if (typeof window !== 'undefined' && window.BreezyFireRemote?.startVoiceSearch) {
    try {
      window.BreezyFireRemote.startVoiceSearch();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export const FIRE_REMOTE_SHORTCUTS: { button: string; action: string }[] = [
  { button: 'Alexa / Voice Button (🎙️)', action: 'Launch Alexa & Voice Search from any screen' },
  { button: 'D-Pad & Select', action: 'Navigate menus, rows, channels, and confirm actions' },
  { button: 'Back (↩)', action: 'Close player drawer, exit playback, or step back to nav rail' },
  { button: 'Menu (☰)', action: 'Open Player OSD menu or jump straight to Settings' },
  { button: 'Play / Pause (⏯)', action: 'Toggle playback or start the highlighted title/channel' },
  { button: 'Rewind / Fast Forward (⏪ ⏩)', action: 'Seek ±10s in video or switch Live TV channels' },
  { button: 'Guide / CH+ / CH-', action: 'Open Live TV Guide or flip live channels up and down' },
];
