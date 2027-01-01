export type PlaylistSourceKind = 'm3u' | 'xtream' | 'hdhomerun';

export type ChannelCategory =
  | 'News'
  | 'Sports'
  | 'Kids'
  | 'Movies'
  | 'Documentaries'
  | 'Entertainment';

export interface DefaultPlaylistSource {
  id: string;
  name: string;
  providerGroup: 'Curated FTA' | 'Global Quick-Start' | 'FAST Channels' | 'Category Packs';
  description: string;
  url: string;
  defaultCategory?: ChannelCategory;
  enabledByDefault: boolean;
}

export interface DefaultEpgFeed {
  id: string;
  name: string;
  region: string;
  url: string;
  backupUrl?: string;
  enabledByDefault: boolean;
}

export interface CustomPlaylistSource {
  id: string;
  name: string;
  kind: PlaylistSourceKind;
  url: string;
  enabled: boolean;
  /** Optional Xtream Codes server details */
  xtreamServer?: string;
  xtreamUsername?: string;
  xtreamPassword?: string;
  addedAt: number;
}

/**
 * Built-in, zero-setup verified default playlist registry.
 * Enabled automatically on first launch and individually toggleable in Settings -> Sources.
 */
export const DEFAULT_SOURCES_REGISTRY: DefaultPlaylistSource[] = [
  {
    id: 'm3u-codes-world',
    name: 'Global Quick-Start (31 Verified)',
    providerGroup: 'Global Quick-Start',
    description: 'Fast-booting curated international channels verified for instant playback.',
    url: 'https://m3u.codes/playlists/world.m3u',
    enabledByDefault: true,
  },
  {
    id: 'free-tv-iptv',
    name: 'Curated Free-to-Air',
    providerGroup: 'Curated FTA',
    description: 'Public free-to-air broadcast streams maintained by the Free-TV community.',
    url: 'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8',
    enabledByDefault: true,
  },
  {
    id: 'plutotv-ca',
    name: 'Pluto TV (CA)',
    providerGroup: 'FAST Channels',
    description: 'Free ad-supported streaming channels across movies, news, and entertainment.',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plutotv_ca.m3u',
    enabledByDefault: true,
  },
  {
    id: 'plex-ca',
    name: 'Plex Live TV (CA)',
    providerGroup: 'FAST Channels',
    description: 'Live FAST channels from Plex covering cinema, sports, and lifestyle.',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plex_ca.m3u',
    enabledByDefault: true,
  },
  {
    id: 'samsung-tv-plus',
    name: 'Samsung TV Plus (US)',
    providerGroup: 'FAST Channels',
    description: 'Verified US Samsung TV Plus lineup in HD with full XMLTV guide matching.',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/samsungtvplus_us.m3u',
    enabledByDefault: true,
  },
  {
    id: 'iptv-org-news',
    name: 'News Pack (iptv-org)',
    providerGroup: 'Category Packs',
    description: '24/7 international and regional live news desks.',
    url: 'https://iptv-org.github.io/iptv/categories/news.m3u',
    defaultCategory: 'News',
    enabledByDefault: true,
  },
  {
    id: 'iptv-org-sports',
    name: 'Sports Pack (iptv-org)',
    providerGroup: 'Category Packs',
    description: 'Live sports networks, motorsports, and athletic broadcasts.',
    url: 'https://iptv-org.github.io/iptv/categories/sports.m3u',
    defaultCategory: 'Sports',
    enabledByDefault: true,
  },
  {
    id: 'iptv-org-kids',
    name: 'Kids Pack (iptv-org)',
    providerGroup: 'Category Packs',
    description: 'Family-friendly animation and youth educational networks.',
    url: 'https://iptv-org.github.io/iptv/categories/kids.m3u',
    defaultCategory: 'Kids',
    enabledByDefault: true,
  },
  {
    id: 'iptv-org-movies',
    name: 'Movies Pack (iptv-org)',
    providerGroup: 'Category Packs',
    description: 'Free-to-air cinema, classic films, and 24/7 movie channels.',
    url: 'https://iptv-org.github.io/iptv/categories/movies.m3u',
    defaultCategory: 'Movies',
    enabledByDefault: true,
  },
  {
    id: 'iptv-org-documentary',
    name: 'Documentaries Pack (iptv-org)',
    providerGroup: 'Category Packs',
    description: 'Science, nature, history, and global documentary channels.',
    url: 'https://iptv-org.github.io/iptv/categories/documentary.m3u',
    defaultCategory: 'Documentaries',
    enabledByDefault: true,
  },
];

/**
 * Lightweight compressed (.xml.gz) XMLTV EPG feeds.
 * Stream-decompressed off the main thread and filtered strictly to active playlist channel IDs.
 */
export const DEFAULT_EPG_FEEDS: DefaultEpgFeed[] = [
  {
    id: 'epg-pluto-ca',
    name: 'Pluto TV CA Guide',
    region: 'FAST · CA',
    url: 'https://i.mjh.nz/PlutoTV/ca.xml.gz',
    enabledByDefault: true,
  },
  {
    id: 'epg-plex-ca',
    name: 'Plex Live CA Guide',
    region: 'FAST · CA',
    url: 'https://i.mjh.nz/Plex/ca.xml.gz',
    backupUrl: 'https://i.mjh.nz/Plex/us.xml.gz',
    enabledByDefault: true,
  },
  {
    id: 'epg-samsung-us',
    name: 'Samsung TV Plus US Guide',
    region: 'FAST · US',
    url: 'https://i.mjh.nz/SamsungTVPlus/us.xml.gz',
    enabledByDefault: true,
  },
  {
    id: 'epg-ca',
    name: 'Canada XMLTV Guide',
    region: 'CA',
    url: 'https://epgshare01.online/epgshare01/epg_ripper_CA2.xml.gz',
    backupUrl: 'https://www.open-epg.com/files/canada.xml.gz',
    enabledByDefault: true,
  },
  {
    id: 'epg-us',
    name: 'United States XMLTV Guide',
    region: 'US',
    url: 'https://epgshare01.online/epgshare01/epg_ripper_US2.xml.gz',
    enabledByDefault: true,
  },
];

export const BUILTIN_ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  'raw.githubusercontent.com',
  'm3u.codes',
  'iptv-org.github.io',
  'epgshare01.online',
  'www.open-epg.com',
  'open-epg.com',
  'i.mjh.nz',
]);

export const GITHUB_REPO_OWNER = 'webdeveddy';
export const GITHUB_REPO_NAME = 'breezy-tv';
export const APP_VERSION = '4.2.0';
