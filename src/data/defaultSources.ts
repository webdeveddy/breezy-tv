export type PlaylistSourceKind = 'm3u' | 'xtream' | 'stalker' | 'hdhomerun';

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
  providerGroup:
    | 'Curated FTA'
    | 'Global Quick-Start'
    | 'FAST Channels'
    | 'Category Packs'
    | 'Regional & Language';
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
  /** Optional Stalker / MAG Portal details */
  stalkerPortalUrl?: string;
  stalkerMac?: string;
  addedAt: number;
}

/**
 * Built-in, zero-setup verified default playlist registry.
 * Non-destructively merged: all original 10 entries keep their exact IDs,
 * and only live-verified missing servers (HTTP 200 + #EXTM3U/#EXTINF) are appended.
 */
export const DEFAULT_SOURCES_REGISTRY: DefaultPlaylistSource[] = [
  // --- Already Installed (Preserved IDs & Behavior) ---
  {
    id: 'm3u-codes-world',
    name: 'Global Quick-Start (World Official)',
    providerGroup: 'Global Quick-Start',
    description: 'Fast-booting curated international official news and TV channels.',
    url: 'https://m3u.codes/playlists/world.m3u',
    enabledByDefault: true,
  },
  {
    id: 'free-tv-iptv',
    name: 'Free-TV Curated HD',
    providerGroup: 'Curated FTA',
    description: 'Public free-to-air HD broadcast streams maintained by the Free-TV community.',
    url: 'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8',
    enabledByDefault: true,
  },
  {
    id: 'plutotv-ca',
    name: 'Pluto TV Canada',
    providerGroup: 'FAST Channels',
    description: 'Daily auto-updated Canadian Pluto TV lineup across movies, news, and entertainment.',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plutotv_ca.m3u',
    enabledByDefault: true,
  },
  {
    id: 'plex-ca',
    name: 'Plex Live TV Canada',
    providerGroup: 'FAST Channels',
    description: 'Daily auto-updated Canadian Plex FAST channels covering cinema, sports, and lifestyle.',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plex_ca.m3u',
    enabledByDefault: true,
  },
  {
    id: 'samsung-tv-plus',
    name: 'Samsung TV Plus US',
    providerGroup: 'FAST Channels',
    description: 'Verified US Samsung TV Plus lineup in HD with full XMLTV guide matching.',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/samsungtvplus_us.m3u',
    enabledByDefault: true,
  },
  {
    id: 'iptv-org-news',
    name: 'iptv-org News',
    providerGroup: 'Category Packs',
    description: '24/7 international and regional live news desks.',
    url: 'https://iptv-org.github.io/iptv/categories/news.m3u',
    defaultCategory: 'News',
    enabledByDefault: true,
  },
  {
    id: 'iptv-org-sports',
    name: 'iptv-org Sports',
    providerGroup: 'Category Packs',
    description: 'Live sports networks, motorsports, and athletic broadcasts.',
    url: 'https://iptv-org.github.io/iptv/categories/sports.m3u',
    defaultCategory: 'Sports',
    enabledByDefault: true,
  },
  {
    id: 'iptv-org-kids',
    name: 'iptv-org Kids',
    providerGroup: 'Category Packs',
    description: 'Family-friendly animation and youth educational networks.',
    url: 'https://iptv-org.github.io/iptv/categories/kids.m3u',
    defaultCategory: 'Kids',
    enabledByDefault: true,
  },
  {
    id: 'iptv-org-movies',
    name: 'iptv-org Movies',
    providerGroup: 'Category Packs',
    description: 'Free-to-air cinema, classic films, and 24/7 movie channels.',
    url: 'https://iptv-org.github.io/iptv/categories/movies.m3u',
    defaultCategory: 'Movies',
    enabledByDefault: true,
  },
  {
    id: 'iptv-org-documentary',
    name: 'iptv-org Documentary',
    providerGroup: 'Category Packs',
    description: 'Science, nature, history, and global documentary channels.',
    url: 'https://iptv-org.github.io/iptv/categories/documentary.m3u',
    defaultCategory: 'Documentaries',
    enabledByDefault: true,
  },

  // --- Newly Verified Missing FAST Networks ---
  {
    id: 'plutotv-us',
    name: 'Pluto TV US',
    providerGroup: 'FAST Channels',
    description: 'Daily auto-updated US Pluto TV channels with embedded EPG IDs.',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plutotv_us.m3u',
    enabledByDefault: true,
  },
  {
    id: 'plex-us',
    name: 'Plex Live TV US',
    providerGroup: 'FAST Channels',
    description: 'Daily auto-updated US Plex FAST network covering movies, news, and 24/7 series.',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/plex_us.m3u',
    enabledByDefault: true,
  },
  {
    id: 'samsung-tv-plus-ca',
    name: 'Samsung TV Plus Canada',
    providerGroup: 'FAST Channels',
    description: 'Verified Canadian Samsung TV Plus HD lineup auto-updated daily.',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/samsungtvplus_ca.m3u',
    enabledByDefault: true,
  },
  {
    id: 'roku-all',
    name: 'The Roku Channel',
    providerGroup: 'FAST Channels',
    description: 'Free live FAST lineup from The Roku Channel with daily playlist sync.',
    url: 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/roku_all.m3u',
    enabledByDefault: true,
  },

  // --- Newly Verified Official Broadcaster & Regional Packs ---
  {
    id: 'm3u-codes-football',
    name: 'Official Football / Sports',
    providerGroup: 'Category Packs',
    description: 'Verified live football, soccer, and official international sports feeds.',
    url: 'https://m3u.codes/playlists/football.m3u',
    defaultCategory: 'Sports',
    enabledByDefault: true,
  },
  {
    id: 'm3u-codes-spanish',
    name: 'Spanish Official Channels',
    providerGroup: 'Regional & Language',
    description: 'Verified official Spanish-language news, cinema, and broadcast networks.',
    url: 'https://m3u.codes/playlists/spanish.m3u',
    enabledByDefault: false,
  },
  {
    id: 'm3u-codes-arabic',
    name: 'Arabic Official Channels',
    providerGroup: 'Regional & Language',
    description: 'Verified official Arabic-language news, sports, and cultural broadcasts.',
    url: 'https://m3u.codes/playlists/arabic.m3u',
    enabledByDefault: false,
  },
  {
    id: 'iptv-org-ca',
    name: 'iptv-org Canada',
    providerGroup: 'Regional & Language',
    description: 'Public Canadian broadcast television channels maintained by iptv-org.',
    url: 'https://iptv-org.github.io/iptv/countries/ca.m3u',
    enabledByDefault: false,
  },
  {
    id: 'iptv-org-us',
    name: 'iptv-org US',
    providerGroup: 'Regional & Language',
    description: 'Public United States broadcast television channels maintained by iptv-org.',
    url: 'https://iptv-org.github.io/iptv/countries/us.m3u',
    enabledByDefault: false,
  },
  {
    id: 'iptv-org-uk',
    name: 'iptv-org UK',
    providerGroup: 'Regional & Language',
    description: 'Public United Kingdom broadcast television channels maintained by iptv-org.',
    url: 'https://iptv-org.github.io/iptv/countries/uk.m3u',
    enabledByDefault: false,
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
