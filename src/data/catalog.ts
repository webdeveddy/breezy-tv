export type NavRoute =
  | 'home'
  | 'live'
  | 'movies'
  | 'series'
  | 'favorites'
  | 'search'
  | 'settings'
  | 'detail';

export type MediaKind = 'series' | 'movie' | 'live';

export interface StreamSource {
  label: string;
  url: string;
  type: 'hls' | 'mp4';
}

export interface Episode {
  id: string;
  season: number;
  number: number;
  title: string;
  duration: string;
  durationSec: number;
  remaining?: string;
  progress?: number;
  synopsis: string;
  image: string;
  streamSources: StreamSource[];
}

export interface MediaTitle {
  id: string;
  title: string;
  kicker: string;
  kind: MediaKind;
  year: string;
  rating: string;
  duration: string;
  durationSec: number;
  quality: '4K UHD' | '4K HDR' | '4K Dolby Vision' | 'HD';
  audio?: string;
  genre: 'Sci-Fi' | 'Drama' | 'Documentary' | 'Adventure' | 'Live';
  subGenreLabel: string;
  synopsis: string;
  cast?: string;
  seasonsCount?: number;
  episodesCount?: number;
  resumeLabel?: string;
  continueWatching?: {
    progress: number;
    timeLeft: string;
    episodeTag?: string;
  };
  backdrop: string;
  cardImage: string;
  posterImage: string;
  streamSources: StreamSource[];
  episodes?: Episode[];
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
  category:
    | 'News'
    | 'Sports'
    | 'Kids'
    | 'Movies'
    | 'Documentaries'
    | 'Entertainment'
    | 'Nature & 4K';
  logo?: string;
  sourceId?: string;
  sourceName?: string;
  flaggedDead?: boolean;
  currentShow: string;
  timeSlot: string;
  description: string;
  timeLeft: string;
  progress: number;
  previewImage: string;
  streamSources: StreamSource[];
  programs: EpgProgram[];
}

export type CellularQualityCap = 'auto' | 'unlimited' | '720p' | '480p';

export interface SettingsState {
  hdrStreaming: boolean;
  autoResolution: boolean;
  autoAspectRatio: boolean;
  autoStreamSpeed: boolean;
  cellularQualityCap: CellularQualityCap;
  warnOnMobileData: boolean;
  autoplayNext: boolean;
  matchFrameRate: boolean;
  dolbyAtmos: boolean;
  voiceMic: boolean;
  overscanSafe: boolean;
}

// Public open-source adaptive HLS test streams with multi-CDN failover
const HLS_PRIMARY_MUX: StreamSource = {
  label: 'Primary CDN (Adaptive HLS)',
  url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
  type: 'hls',
};

const HLS_ALT_APPLE: StreamSource = {
  label: 'Backup CDN (fMP4 HLS)',
  url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
  type: 'hls',
};

const HLS_ALT_BIPBOP: StreamSource = {
  label: 'Fallback Mirror (16:9 HLS)',
  url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8',
  type: 'hls',
};

const DEFAULT_VOD_SOURCES: StreamSource[] = [HLS_PRIMARY_MUX, HLS_ALT_APPLE, HLS_ALT_BIPBOP];
const DEFAULT_LIVE_SOURCES: StreamSource[] = [HLS_ALT_APPLE, HLS_PRIMARY_MUX, HLS_ALT_BIPBOP];

export const MEDIA_CATALOG: MediaTitle[] = [
  {
    id: 'solaris-drift',
    title: 'Solaris Drift',
    kicker: 'Breezy Original Series',
    kind: 'series',
    year: '2026',
    rating: 'TV-MA',
    duration: '1h 54m',
    durationSec: 3240,
    quality: '4K UHD',
    audio: 'Dolby Atmos',
    genre: 'Sci-Fi',
    subGenreLabel: 'Sci-Fi',
    synopsis:
      'When a deep-space relay goes silent, an orbital salvage crew uncovers a signal older than Earth—and a truth worth dying for.',
    cast: 'Starring Elena Vance, Marcus Thorne, and Kenji Sato.',
    seasonsCount: 2,
    episodesCount: 16,
    resumeLabel: 'Resume S1 E3',
    continueWatching: {
      progress: 56,
      timeLeft: '24m left',
      episodeTag: 'S1 • E3',
    },
    backdrop: '/assets/stitch/img_01.jpg',
    cardImage: '/assets/stitch/aida_03.jpg',
    posterImage: '/assets/stitch/aida_15.jpg',
    streamSources: DEFAULT_VOD_SOURCES,
    episodes: [
      {
        id: 'sd-s1e1',
        season: 1,
        number: 1,
        title: 'Silent Relay',
        duration: '48m',
        durationSec: 2880,
        synopsis:
          'Crew Seven intercepts an encrypted distress ping from an abandoned orbital station.',
        image: '/assets/stitch/aida_01.jpg',
        streamSources: DEFAULT_VOD_SOURCES,
      },
      {
        id: 'sd-s1e2',
        season: 1,
        number: 2,
        title: 'Ghost Telemetry',
        duration: '52m',
        durationSec: 3120,
        synopsis:
          'Star charts reveal the signal did not originate from any known human colony.',
        image: '/assets/stitch/aida_02.jpg',
        streamSources: [HLS_ALT_APPLE, HLS_PRIMARY_MUX, HLS_ALT_BIPBOP],
      },
      {
        id: 'sd-s1e3',
        season: 1,
        number: 3,
        title: 'Airlock Zero',
        duration: '54m',
        durationSec: 3240,
        remaining: '24m left',
        progress: 56,
        synopsis:
          "A solar flare severs the tether during Elena's solo EVA to the outer hull.",
        image: '/assets/stitch/aida_03.jpg',
        streamSources: DEFAULT_VOD_SOURCES,
      },
      {
        id: 'sd-s1e4',
        season: 1,
        number: 4,
        title: 'The Monolith',
        duration: '56m',
        durationSec: 3360,
        synopsis:
          "Beneath the moon's frozen crust, the team finds an ancient chamber still humming with power.",
        image: '/assets/stitch/aida_04.jpg',
        streamSources: [HLS_ALT_APPLE, HLS_PRIMARY_MUX, HLS_ALT_BIPBOP],
      },
      {
        id: 'sd-s2e1',
        season: 2,
        number: 1,
        title: 'Aphelion Wake',
        duration: '51m',
        durationSec: 3060,
        synopsis:
          'Six months after the Helios breach, a second beacon awakens beyond Jupiter.',
        image: '/assets/stitch/aida_09.jpg',
        streamSources: DEFAULT_VOD_SOURCES,
      },
      {
        id: 'sd-s2e2',
        season: 2,
        number: 2,
        title: 'Cold Orbit',
        duration: '49m',
        durationSec: 2940,
        synopsis:
          'Marcus decodes an archival transmission warning against opening the outer vault.',
        image: '/assets/stitch/aida_01.jpg',
        streamSources: [HLS_ALT_APPLE, HLS_PRIMARY_MUX, HLS_ALT_BIPBOP],
      },
      {
        id: 'sd-s2e3',
        season: 2,
        number: 3,
        title: 'Lagrange Shadow',
        duration: '55m',
        durationSec: 3300,
        synopsis:
          'An unlogged corporate frigate enters the salvage corridor under radio silence.',
        image: '/assets/stitch/aida_02.jpg',
        streamSources: DEFAULT_VOD_SOURCES,
      },
      {
        id: 'sd-s2e4',
        season: 2,
        number: 4,
        title: 'Horizon Anomaly',
        duration: '58m',
        durationSec: 3480,
        synopsis:
          'Elena faces an impossible choice as the relay prepares to broadcast across the galaxy.',
        image: '/assets/stitch/aida_04.jpg',
        streamSources: [HLS_ALT_APPLE, HLS_PRIMARY_MUX, HLS_ALT_BIPBOP],
      },
    ],
  },
  {
    id: 'neon-harbor',
    title: 'Neon Harbor',
    kicker: 'Breezy Original Series',
    kind: 'series',
    year: '2026',
    rating: 'TV-14',
    duration: '52m',
    durationSec: 3120,
    quality: '4K UHD',
    audio: 'Dolby Atmos',
    genre: 'Drama',
    subGenreLabel: 'Drama',
    synopsis:
      'In a rain-slicked port city powered by offshore reactors, an investigative harbor pilot traces a vanished cargo ledger to the highest office.',
    cast: 'Starring Maya Lin, David Okafor, and Clara Reyes.',
    seasonsCount: 2,
    episodesCount: 14,
    resumeLabel: 'Resume S2 E1',
    continueWatching: {
      progress: 68,
      timeLeft: '24m left',
      episodeTag: 'S2 • E1',
    },
    backdrop: '/assets/stitch/aida_05.jpg',
    cardImage: '/assets/stitch/aida_05.jpg',
    posterImage: '/assets/stitch/aida_05.jpg',
    streamSources: DEFAULT_VOD_SOURCES,
  },
  {
    id: 'alpine-echo',
    title: 'Alpine Echo',
    kicker: 'Featured Premiere',
    kind: 'movie',
    year: '2026',
    rating: 'PG-13',
    duration: '2h 14m',
    durationSec: 8040,
    quality: '4K Dolby Vision',
    audio: 'Dolby Atmos',
    genre: 'Drama',
    subGenreLabel: 'Drama',
    synopsis:
      'Two mountaineers uncover a forgotten signal station above the Arctic ridge, forcing them to outrun an approaching polar storm.',
    cast: 'Starring Henrik Solberg and Freya Lindqvist.',
    continueWatching: {
      progress: 42,
      timeLeft: '1h 18m left',
    },
    backdrop: '/assets/stitch/img_03.jpg',
    cardImage: '/assets/stitch/aida_06.jpg',
    posterImage: '/assets/stitch/aida_06.jpg',
    streamSources: DEFAULT_VOD_SOURCES,
  },
  {
    id: 'velvet-circuit',
    title: 'Velvet Circuit',
    kicker: 'Breezy Documentary',
    kind: 'movie',
    year: '2025',
    rating: 'TV-PG',
    duration: '1h 48m',
    durationSec: 6480,
    quality: 'HD',
    genre: 'Documentary',
    subGenreLabel: 'Docuseries',
    synopsis:
      'Inside the midnight studios and underground listening rooms shaping the next wave of analog electronic music across Tokyo and Berlin.',
    continueWatching: {
      progress: 85,
      timeLeft: '11m left',
      episodeTag: 'S1 • E6',
    },
    backdrop: '/assets/stitch/aida_07.jpg',
    cardImage: '/assets/stitch/aida_07.jpg',
    posterImage: '/assets/stitch/aida_07.jpg',
    streamSources: [HLS_ALT_APPLE, HLS_PRIMARY_MUX, HLS_ALT_BIPBOP],
  },
  {
    id: 'deep-trench',
    title: 'Deep Trench',
    kicker: 'Nature & 4K Original',
    kind: 'movie',
    year: '2026',
    rating: 'TV-G',
    duration: '1h 32m',
    durationSec: 5520,
    quality: '4K UHD',
    audio: 'Dolby Atmos',
    genre: 'Documentary',
    subGenreLabel: 'Nature',
    synopsis:
      'A serene 4K expedition into bioluminescent abyssal reefs and volcanic vents four miles beneath the Pacific surface.',
    continueWatching: {
      progress: 30,
      timeLeft: '29m left',
      episodeTag: 'S1 • E2',
    },
    backdrop: '/assets/stitch/aida_08.jpg',
    cardImage: '/assets/stitch/aida_08.jpg',
    posterImage: '/assets/stitch/aida_08.jpg',
    streamSources: DEFAULT_VOD_SOURCES,
  },
  {
    id: 'chronicle-zero',
    title: 'Chronicle Zero',
    kicker: 'Breezy Film',
    kind: 'movie',
    year: '2026',
    rating: 'PG-13',
    duration: '2h 08m',
    durationSec: 7680,
    quality: '4K UHD',
    genre: 'Sci-Fi',
    subGenreLabel: 'Sci-Fi',
    seasonsCount: 1,
    synopsis:
      'An archivist discovers a corrupted time-stamp log that predicts citywide blackouts forty-eight hours before they occur.',
    backdrop: '/assets/stitch/aida_09.jpg',
    cardImage: '/assets/stitch/aida_09.jpg',
    posterImage: '/assets/stitch/aida_09.jpg',
    streamSources: DEFAULT_VOD_SOURCES,
  },
  {
    id: 'glass-empire',
    title: 'Glass Empire',
    kicker: 'Breezy Original Series',
    kind: 'series',
    year: '2025',
    rating: 'TV-MA',
    duration: '2h 18m',
    durationSec: 3480,
    quality: 'HD',
    genre: 'Drama',
    subGenreLabel: 'Drama',
    seasonsCount: 3,
    episodesCount: 24,
    synopsis:
      'Three generations of architectural visionaries battle over the fate of an iconic waterfront skyscraper.',
    backdrop: '/assets/stitch/aida_10.jpg',
    cardImage: '/assets/stitch/aida_10.jpg',
    posterImage: '/assets/stitch/aida_10.jpg',
    streamSources: [HLS_ALT_APPLE, HLS_PRIMARY_MUX, HLS_ALT_BIPBOP],
  },
  {
    id: 'midnight-kitchen',
    title: 'Midnight Kitchen',
    kicker: 'Culinary Original',
    kind: 'movie',
    year: '2025',
    rating: 'TV-PG',
    duration: '1h 36m',
    durationSec: 5760,
    quality: 'HD',
    genre: 'Documentary',
    subGenreLabel: 'Culinary',
    seasonsCount: 1,
    synopsis:
      'Follow late-night chefs serving comfort bowls and handwritten menus from hidden alleyways after the last train departs.',
    backdrop: '/assets/stitch/aida_11.jpg',
    cardImage: '/assets/stitch/aida_11.jpg',
    posterImage: '/assets/stitch/aida_11.jpg',
    streamSources: DEFAULT_VOD_SOURCES,
  },
  {
    id: 'starfall-academy',
    title: 'Starfall Academy',
    kicker: 'Breezy Adventure',
    kind: 'series',
    year: '2026',
    rating: 'TV-PG',
    duration: '1h 58m',
    durationSec: 3180,
    quality: '4K UHD',
    genre: 'Adventure',
    subGenreLabel: 'Adventure',
    seasonsCount: 2,
    episodesCount: 16,
    synopsis:
      'Young navigators at a floating orbital academy race to chart an uncharted comet belt before winter solstice.',
    backdrop: '/assets/stitch/aida_12.jpg',
    cardImage: '/assets/stitch/aida_12.jpg',
    posterImage: '/assets/stitch/aida_12.jpg',
    streamSources: DEFAULT_VOD_SOURCES,
  },
  {
    id: 'the-last-lighthouse',
    title: 'The Last Lighthouse',
    kicker: 'Breezy Film',
    kind: 'movie',
    year: '2026',
    rating: 'PG-13',
    duration: '1h 54m',
    durationSec: 6840,
    quality: '4K UHD',
    genre: 'Drama',
    subGenreLabel: 'Drama',
    synopsis:
      'On a windswept North Atlantic island, a retired keeper and a marine cartographer guard the final manual Fresnel beacon.',
    backdrop: '/assets/stitch/aida_13.jpg',
    cardImage: '/assets/stitch/aida_13.jpg',
    posterImage: '/assets/stitch/aida_13.jpg',
    streamSources: [HLS_ALT_APPLE, HLS_PRIMARY_MUX, HLS_ALT_BIPBOP],
  },
  {
    id: 'wild-patagonia',
    title: 'Wild Patagonia',
    kicker: 'Nature & 4K Original',
    kind: 'movie',
    year: '2026',
    rating: 'G',
    duration: '1h 42m',
    durationSec: 6120,
    quality: '4K UHD',
    genre: 'Documentary',
    subGenreLabel: 'Doc',
    synopsis:
      'Captured over four seasons across granite spires, glacial fjords, and windswept steppe at the edge of South America.',
    backdrop: '/assets/stitch/aida_14.jpg',
    cardImage: '/assets/stitch/aida_14.jpg',
    posterImage: '/assets/stitch/aida_14.jpg',
    streamSources: DEFAULT_VOD_SOURCES,
  },
];

export const LIVE_CHANNELS: LiveChannel[] = [
  {
    id: 'breezy-news',
    code: 'BN',
    number: '101',
    name: 'Breezy News',
    category: 'News',
    currentShow: 'Global Evening Desk',
    timeSlot: '8:00 – 9:00 PM',
    description:
      'Live international coverage, market updates, and weather briefings from London, Tokyo, and New York.',
    timeLeft: '18m left',
    progress: 72,
    previewImage: '/assets/stitch/img_02.jpg',
    streamSources: DEFAULT_LIVE_SOURCES,
    programs: [
      {
        time: '8:00 PM',
        title: 'Global Evening Desk',
        description:
          'Live international coverage, market updates, and weather briefings from London, Tokyo, and New York.',
        isLive: true,
        timeLeft: '18m left',
        progress: 72,
      },
      {
        time: '9:00 PM',
        title: 'Tech Horizon Tonight',
        description:
          'Deep dives into aerospace, clean energy, and consumer hardware breakthroughs.',
      },
      {
        time: '9:30 PM',
        title: 'Late Night Briefing',
        description: 'Rapid-fire overnight headlines and global market open.',
      },
    ],
  },
  {
    id: 'apex-sports',
    code: 'AS',
    number: '102',
    name: 'Apex Sports',
    category: 'Sports',
    currentShow: 'Premier Finals: Overtime',
    timeSlot: '8:00 – 9:00 PM',
    description:
      'Championship overtime coverage with courtside commentary, live tactical replays, and post-match interviews.',
    timeLeft: '8m left',
    progress: 86,
    previewImage: '/assets/stitch/aida_16.jpg',
    streamSources: [HLS_PRIMARY_MUX, HLS_ALT_APPLE, HLS_ALT_BIPBOP],
    programs: [
      {
        time: '8:00 PM',
        title: 'Premier Finals: Overtime',
        description:
          'Championship overtime coverage with courtside commentary and live tactical replays.',
        isLive: true,
        timeLeft: '8m left',
        progress: 86,
      },
      {
        time: '9:00 PM – 10:00 PM',
        title: 'Post-Game Paddock Live',
        description:
          'Press conference highlights and analyst breakdowns straight from the arena.',
        colSpan: 2,
      },
    ],
  },
  {
    id: 'cinema-one',
    code: 'C1',
    number: '103',
    name: 'Cinema One',
    category: 'Movies',
    currentShow: 'The Obsidian Vault (4K)',
    timeSlot: '8:00 – 9:30 PM',
    description:
      'A master horologist unlocks a centuries-old vault beneath Geneva in this critically acclaimed 4K thriller.',
    timeLeft: '54m left',
    progress: 40,
    previewImage: '/assets/stitch/aida_06.jpg',
    streamSources: DEFAULT_LIVE_SOURCES,
    programs: [
      {
        time: '8:00 PM',
        title: 'The Obsidian Vault (4K)',
        description:
          'A master horologist unlocks a centuries-old vault beneath Geneva in this 4K thriller.',
        isLive: true,
        timeLeft: '54m left',
        progress: 40,
        colSpan: 2,
      },
      {
        time: '9:30 PM',
        title: 'Alpine Echo',
        description:
          'Two mountaineers uncover a forgotten signal station above the Arctic ridge.',
      },
    ],
  },
  {
    id: 'earth-4k',
    code: 'DE',
    number: '104',
    name: 'Earth 4K',
    category: 'Nature & 4K',
    currentShow: 'Arctic Aurora Live Cam',
    timeSlot: '8:00 – 9:00 PM',
    description:
      'Real-time ultra-low-light 4K HDR sky feeds capturing the northern lights above Tromsø and Svalbard.',
    timeLeft: '24m left',
    progress: 60,
    previewImage: '/assets/stitch/aida_14.jpg',
    streamSources: [HLS_PRIMARY_MUX, HLS_ALT_APPLE, HLS_ALT_BIPBOP],
    programs: [
      {
        time: '8:00 PM',
        title: 'Arctic Aurora Live Cam',
        description:
          'Real-time 4K HDR sky feeds capturing the northern lights above Tromsø and Svalbard.',
        isLive: true,
        timeLeft: '24m left',
        progress: 60,
      },
      {
        time: '9:00 PM – 10:00 PM',
        title: 'Deep Trench Bioluminescence',
        description:
          'Silent 4K cameras drifting over deep-sea coral gardens and glowing drifters.',
        colSpan: 2,
      },
    ],
  },
];

export const CONTINUE_WATCHING_IDS = [
  'neon-harbor',
  'alpine-echo',
  'velvet-circuit',
  'deep-trench',
];

export const TRENDING_IDS = [
  'chronicle-zero',
  'glass-empire',
  'midnight-kitchen',
  'starfall-academy',
  'the-last-lighthouse',
  'wild-patagonia',
];

export const MOVIES_GRID_IDS = [
  'chronicle-zero',
  'the-last-lighthouse',
  'wild-patagonia',
  'glass-empire',
  'starfall-academy',
  'midnight-kitchen',
];

export const ACTIVE_SERIES_IDS = [
  'solaris-drift',
  'neon-harbor',
  'velvet-circuit',
  'deep-trench',
];

export const TOP_ORIGINAL_SERIES_IDS = [
  'glass-empire',
  'starfall-academy',
  'midnight-kitchen',
  'chronicle-zero',
];

export const DEFAULT_FAVORITE_IDS = [
  'solaris-drift',
  'neon-harbor',
  'breezy-news',
  'alpine-echo',
  'velvet-circuit',
  'deep-trench',
];

export const DEFAULT_SETTINGS: SettingsState = {
  hdrStreaming: true,
  autoResolution: true,
  autoAspectRatio: true,
  autoStreamSpeed: true,
  cellularQualityCap: '720p',
  warnOnMobileData: true,
  autoplayNext: true,
  matchFrameRate: false,
  dolbyAtmos: true,
  voiceMic: true,
  overscanSafe: true,
};

export function getMediaById(id: string): MediaTitle | undefined {
  return MEDIA_CATALOG.find((item) => item.id === id);
}

export function getNextEpisode(media: MediaTitle, currentEpisodeId?: string): Episode | undefined {
  if (!media.episodes || !currentEpisodeId) return undefined;
  const idx = media.episodes.findIndex((e) => e.id === currentEpisodeId);
  if (idx < 0 || idx + 1 >= media.episodes.length) return undefined;
  return media.episodes[idx + 1];
}
