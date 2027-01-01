import type { MainCategory } from '../services/categoryNormalizer';

export type NavRoute =
  | 'home'
  | 'live'
  | 'movies'
  | 'series'
  | 'favorites'
  | 'search'
  | 'settings'
  | 'detail';

export interface StreamSource {
  label: string;
  url: string;
  type: 'hls' | 'mp4';
}

export interface EpgProgram {
  time: string;
  title: string;
  description: string;
  isLive?: boolean;
  timeLeft?: string;
  progress?: number;
  colSpan?: 1 | 2;
}

export interface LiveChannel {
  id: string;
  tvgId?: string;
  code: string;
  number: string;
  name: string;
  groupTitle?: string;
  category:
    | 'News'
    | 'Sports'
    | 'Kids'
    | 'Movies'
    | 'Documentaries'
    | 'Entertainment';
  mainCategory: MainCategory;
  subCategory: string;
  logo?: string;
  sourceId?: string;
  sourceName?: string;
  /** All server IDs that provide a stream mirror for this channel */
  sourceIds?: string[];
  /** All server display names that provide a stream mirror for this channel */
  sourceNames?: string[];
  flaggedDead?: boolean;
  hasEpg?: boolean;
  currentShow: string;
  timeSlot: string;
  description: string;
  timeLeft: string;
  progress: number;
  previewImage?: string;
  streamSources: StreamSource[];
  programs: EpgProgram[];
}

export type CellularQualityCap = 'auto' | 'unlimited' | '720p' | '480p';

export type SleepTimerMinutes = 0 | 30 | 60 | 90 | 120 | 180;

export const SLEEP_TIMER_PRESETS: readonly SleepTimerMinutes[] = [0, 30, 60, 90, 120, 180];

export interface SettingsState {
  hdrStreaming: boolean;
  autoResolution: boolean;
  autoAspectRatio: boolean;
  autoStreamSpeed: boolean;
  cellularQualityCap: CellularQualityCap;
  warnOnMobileData: boolean;
  sleepTimerMinutes: SleepTimerMinutes;
  autoplayNext: boolean;
  matchFrameRate: boolean;
  dolbyAtmos: boolean;
  voiceMic: boolean;
  overscanSafe: boolean;
}

export const DEFAULT_SETTINGS: SettingsState = {
  hdrStreaming: true,
  autoResolution: true,
  autoAspectRatio: true,
  autoStreamSpeed: true,
  cellularQualityCap: '720p',
  warnOnMobileData: true,
  sleepTimerMinutes: 0,
  autoplayNext: true,
  matchFrameRate: false,
  dolbyAtmos: true,
  voiceMic: true,
  overscanSafe: true,
};
