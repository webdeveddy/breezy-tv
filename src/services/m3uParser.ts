import type { ChannelCategory } from '../data/defaultSources';
import type { LiveChannel, StreamSource } from '../data/catalog';
import {
  normalizeChannelCategory,
  type MainCategory,
} from './categoryNormalizer';

export interface ParsedM3uEntry {
  tvgId: string;
  name: string;
  logo?: string;
  groupTitle: string;
  channelNumber?: string;
  streamUrl: string;
  sourceId: string;
  sourceName: string;
  defaultCategory?: ChannelCategory;
}

const failedLogoUrls = new Set<string>();

// Pre-compiled attribute extractors (avoids compiling thousands of dynamic RegExps per playlist)
const RE_TVG_ID = /tvg-id\s*=\s*"([^"]*)"/i;
const RE_CHANNEL_ID = /channel-id\s*=\s*"([^"]*)"/i;
const RE_TVG_NAME = /tvg-name\s*=\s*"([^"]*)"/i;
const RE_TVG_LOGO = /tvg-logo\s*=\s*"([^"]*)"/i;
const RE_GROUP_TITLE = /group-title\s*=\s*"([^"]*)"/i;
const RE_TVG_CHNO = /tvg-chno\s*=\s*"([^"]*)"/i;
const RE_CHNO = /\bchno\s*=\s*"([^"]*)"/i;

// Filter out non-stream web pages sometimes included in community M3U lists (e.g. Twitch/YouTube HTML pages)
const NON_STREAM_HOST_RE =
  /(^|\.)(twitch\.tv|youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|facebook\.com|instagram\.com|tiktok\.com)$/i;

const NEWS_RE =
  /\b(news|cnn|bbc|al jazeera|cbc|bloomberg|cnbc|msnbc|fox news|euronews|sky news|france 24|dw |nhk|weather|business|politics|abc news|cbs news|nbc news)\b/;
const SPORTS_RE =
  /\b(sport|sports|espn|nfl|nba|mlb|nhl|soccer|football|tennis|golf|racing|f1|motor|fight|ufc|boxing|cricket|tsn|sportsnet|dazn|pga|wrestling|billiards|surf|poker)\b/;
const KIDS_RE =
  /\b(kid|kids|children|cartoon|anime|junior|nick|disney|pbs kids|family|toon|baby|animation|pokemon|teletubbies|sesame)\b/;
const DOC_RE =
  /\b(doc|documentary|documentaries|nature|science|history|discovery|nat geo|national geographic|wildlife|earth|nasa|space|travel|crime|forensic|true crime|biography|smithsonian)\b/;
const MOVIES_RE =
  /\b(movie|movies|cinema|film|films|action|thriller|horror|comedy|western|classic|sci-fi|scifi|hbo|showtime|cine|flicks|box office|hallmark|blockbuster|indie)\b/;

export function isSafeHttpUrl(raw?: string | null): raw is string {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isPlayableStreamUrl(raw?: string | null): raw is string {
  if (!isSafeHttpUrl(raw)) return false;
  try {
    const u = new URL(raw.trim());
    if (NON_STREAM_HOST_RE.test(u.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function markLogoFailed(url: string): void {
  failedLogoUrls.add(url);
}

export function isLogoFailed(url?: string): boolean {
  return Boolean(url && failedLogoUrls.has(url));
}

export function mapGroupToCategory(
  groupTitle: string,
  channelName: string,
  fallback?: ChannelCategory
): ChannelCategory {
  if (fallback) return fallback;
  const hay = `${groupTitle} ${channelName}`.toLowerCase();

  if (NEWS_RE.test(hay)) return 'News';
  if (SPORTS_RE.test(hay)) return 'Sports';
  if (KIDS_RE.test(hay)) return 'Kids';
  if (DOC_RE.test(hay)) return 'Documentaries';
  if (MOVIES_RE.test(hay)) return 'Movies';
  return 'Entertainment';
}

function makeChannelCode(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return (words[0]?.slice(0, 2) || 'TV').toUpperCase();
}

function normalizeDedupeKey(tvgId: string, name: string): string {
  if (tvgId && tvgId.trim().length > 2) {
    return `id:${tvgId.trim().toLowerCase()}`;
  }
  return `name:${name
    .toLowerCase()
    .replace(/\b(hd|uhd|4k|fhd|sd|us|ca|uk|tv|live)\b/g, '')
    .replace(/[^a-z0-9]/g, '')}`;
}

function matchAttr(line: string, re: RegExp): string {
  const m = re.exec(line);
  return m ? m[1].trim() : '';
}

function inferStreamType(url: string): 'hls' | 'mp4' {
  const lower = url.toLowerCase();
  if (lower.includes('.mp4') || lower.includes('.webm')) return 'mp4';
  return 'hls';
}

/**
 * High-speed non-blocking M3U/M3U8 parser using pre-compiled attribute extractors.
 * Automatically filters out non-stream HTML pages (Twitch/YouTube links) and yields
 * every 800 lines to maintain smooth 60fps navigation on Firestick & mobile.
 */
export async function parseM3uAsync(
  rawText: string,
  meta: {
    sourceId: string;
    sourceName: string;
    defaultCategory?: ChannelCategory;
    maxEntries?: number;
  }
): Promise<ParsedM3uEntry[]> {
  const lines = rawText.split(/\r?\n/);
  const maxEntries = meta.maxEntries ?? 900;
  const entries: ParsedM3uEntry[] = [];

  let pendingMeta: {
    tvgId: string;
    name: string;
    logo?: string;
    groupTitle: string;
    channelNumber?: string;
  } | null = null;

  for (let i = 0; i < lines.length; i++) {
    if (i > 0 && (i & 1023) === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    const line = lines[i].trim();
    if (!line) continue;

    if (line.charCodeAt(0) === 35 /* # */) {
      if (line.startsWith('#EXTINF')) {
        const commaIdx = line.lastIndexOf(',');
        const displayName = (commaIdx !== -1 ? line.slice(commaIdx + 1) : '').trim();
        const tvgId = matchAttr(line, RE_TVG_ID) || matchAttr(line, RE_CHANNEL_ID);
        const tvgName = matchAttr(line, RE_TVG_NAME);
        const rawLogo = matchAttr(line, RE_TVG_LOGO);
        const groupTitle = matchAttr(line, RE_GROUP_TITLE);
        const channelNumber = matchAttr(line, RE_TVG_CHNO) || matchAttr(line, RE_CHNO) || undefined;

        pendingMeta = {
          tvgId,
          name: displayName || tvgName || 'Live Channel',
          logo: isSafeHttpUrl(rawLogo) ? rawLogo : undefined,
          groupTitle,
          channelNumber,
        };
      }
      continue;
    }

    if (isPlayableStreamUrl(line)) {
      const info = pendingMeta ?? {
        tvgId: '',
        name: `Channel ${entries.length + 1}`,
        groupTitle: '',
      };

      entries.push({
        tvgId: info.tvgId,
        name: info.name,
        logo: info.logo,
        groupTitle: info.groupTitle,
        channelNumber: info.channelNumber,
        streamUrl: line,
        sourceId: meta.sourceId,
        sourceName: meta.sourceName,
        defaultCategory: meta.defaultCategory,
      });

      pendingMeta = null;
      if (entries.length >= maxEntries) break;
    }
  }

  return entries;
}

/**
 * Deduplicates channels across multiple M3U sources, stacking alternate stream URLs
 * as automatic failover mirrors on the same LiveChannel card.
 */
export function buildDeduplicatedChannels(
  entries: ParsedM3uEntry[],
  deadUrls: ReadonlySet<string>,
  options: { includeDead?: boolean; startingNumber?: number } = {}
): { channels: LiveChannel[]; hiddenDeadCount: number; duplicateMergedCount: number } {
  const byKey = new Map<
    string,
    {
      entry: ParsedM3uEntry;
      sources: StreamSource[];
      seenUrls: Set<string>;
      sourceIds: Set<string>;
      sourceNames: Set<string>;
      category: ChannelCategory;
      mainCategory: MainCategory;
      subCategory: string;
    }
  >();

  let duplicateMergedCount = 0;

  for (const entry of entries) {
    const key = normalizeDedupeKey(entry.tvgId, entry.name);
    const existing = byKey.get(key);
    const sourceItem: StreamSource = {
      label: entry.sourceName,
      url: entry.streamUrl,
      type: inferStreamType(entry.streamUrl),
    };

    if (existing) {
      duplicateMergedCount += 1;
      existing.sourceIds.add(entry.sourceId);
      existing.sourceNames.add(entry.sourceName);
      if (!existing.seenUrls.has(entry.streamUrl)) {
        existing.seenUrls.add(entry.streamUrl);
        existing.sources.push(sourceItem);
      }
      if (!existing.entry.logo && entry.logo) {
        existing.entry.logo = entry.logo;
      }
      if (!existing.entry.tvgId && entry.tvgId) {
        existing.entry.tvgId = entry.tvgId;
      }
      if (!existing.entry.groupTitle && entry.groupTitle) {
        existing.entry.groupTitle = entry.groupTitle;
      }
    } else {
      const normalized = normalizeChannelCategory({
        groupTitle: entry.groupTitle,
        channelName: entry.name,
        sourceName: entry.sourceName,
        sourceId: entry.sourceId,
        defaultCategory: entry.defaultCategory,
      });
      byKey.set(key, {
        entry,
        sources: [sourceItem],
        seenUrls: new Set([entry.streamUrl]),
        sourceIds: new Set([entry.sourceId]),
        sourceNames: new Set([entry.sourceName]),
        category: normalized.legacyCategory,
        mainCategory: normalized.mainCategory,
        subCategory: normalized.subCategory,
      });
    }
  }

  const channels: LiveChannel[] = [];
  let hiddenDeadCount = 0;
  let num = options.startingNumber ?? 101;

  for (const [key, item] of byKey.entries()) {
    const healthySources = item.sources.filter((s) => !deadUrls.has(s.url));
    const flaggedDead = healthySources.length === 0;

    if (flaggedDead && !options.includeDead) {
      hiddenDeadCount += 1;
      continue;
    }

    const orderedSources = flaggedDead
      ? item.sources
      : [...healthySources, ...item.sources.filter((s) => deadUrls.has(s.url))];

    const chNumber = item.entry.channelNumber || String(num);
    num += 1;

    const stableId = `live-${key.replace(/[^a-z0-9_-]/gi, '_')}`;
    const validLogo =
      item.entry.logo && !isLogoFailed(item.entry.logo) ? item.entry.logo : undefined;

    channels.push({
      id: stableId,
      tvgId: item.entry.tvgId || undefined,
      code: makeChannelCode(item.entry.name),
      number: chNumber,
      name: item.entry.name,
      groupTitle: item.entry.groupTitle || undefined,
      category: item.category,
      mainCategory: item.mainCategory,
      subCategory: item.subCategory,
      logo: validLogo,
      sourceId: item.entry.sourceId,
      sourceName: item.entry.sourceName,
      sourceIds: Array.from(item.sourceIds),
      sourceNames: Array.from(item.sourceNames),
      flaggedDead,
      hasEpg: false,
      currentShow: item.entry.groupTitle ? `${item.entry.name} · ${item.entry.groupTitle}` : item.entry.name,
      timeSlot: 'Live Broadcast',
      description: `${item.entry.sourceName}${
        item.entry.groupTitle ? ` · ${item.entry.groupTitle}` : ''
      } · ${orderedSources.length} verified ${orderedSources.length === 1 ? 'stream' : 'mirrors'}.`,
      timeLeft: 'LIVE',
      progress: 0,
      previewImage: validLogo,
      streamSources: orderedSources,
      programs: [
        {
          time: 'Live Now',
          title: item.entry.name,
          description: `Live broadcast via ${item.entry.sourceName}.`,
          isLive: true,
          timeLeft: 'LIVE',
          colSpan: 2,
        },
      ],
    });
  }

  return { channels, hiddenDeadCount, duplicateMergedCount };
}
