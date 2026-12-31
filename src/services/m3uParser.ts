import type { ChannelCategory } from '../data/defaultSources';
import type { LiveChannel, StreamSource } from '../data/catalog';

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

export function isSafeHttpUrl(raw?: string | null): raw is string {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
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

  if (
    /\b(news|cnn|bbc|al jazeera|cbc|bloomberg|cnbc|msnbc|fox news|euronews|sky news|france 24|dw |nhk|weather|business|politics)\b/.test(
      hay
    )
  ) {
    return 'News';
  }
  if (
    /\b(sport|espn|nfl|nba|mlb|nhl|soccer|football|tennis|golf|racing|f1|motor|fight|ufc|boxing|cricket|tsn|sportsnet|dazn)\b/.test(
      hay
    )
  ) {
    return 'Sports';
  }
  if (
    /\b(kid|kids|children|cartoon|anime|junior|nick|disney|pbs kids|family|toon|baby|animation)\b/.test(
      hay
    )
  ) {
    return 'Kids';
  }
  if (
    /\b(doc|documentary|documentaries|nature|science|history|discovery|nat geo|national geographic|wildlife|earth|nasa|space|travel|crime)\b/.test(
      hay
    )
  ) {
    return 'Documentaries';
  }
  if (
    /\b(movie|movies|cinema|film|films|action|thriller|horror|comedy|drama|western|classic|sci-fi|scifi|hbo|showtime)\b/.test(
      hay
    )
  ) {
    return 'Movies';
  }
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

function extractM3uAttr(extinfLine: string, key: string): string {
  const match = extinfLine.match(new RegExp(`${key}\\s*=\\s*"([^"]*)"`, 'i'));
  return match ? match[1].trim() : '';
}

function inferStreamType(url: string): 'hls' | 'mp4' {
  const lower = url.toLowerCase();
  if (lower.includes('.mp4') || lower.includes('.webm')) return 'mp4';
  return 'hls';
}

/**
 * Fast, non-blocking asynchronous M3U/M3U8 parser.
 * Yields to the browser event loop every 250 lines to keep 60fps D-pad navigation smooth.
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
  const maxEntries = meta.maxEntries ?? 1200;
  const entries: ParsedM3uEntry[] = [];

  let pendingMeta: {
    tvgId: string;
    name: string;
    logo?: string;
    groupTitle: string;
    channelNumber?: string;
  } | null = null;

  for (let i = 0; i < lines.length; i++) {
    if (i > 0 && i % 250 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF')) {
      const commaIdx = line.lastIndexOf(',');
      const displayName = (commaIdx !== -1 ? line.slice(commaIdx + 1) : '').trim();
      const tvgId =
        extractM3uAttr(line, 'tvg-id') || extractM3uAttr(line, 'channel-id') || '';
      const tvgName = extractM3uAttr(line, 'tvg-name');
      const rawLogo = extractM3uAttr(line, 'tvg-logo');
      const groupTitle = extractM3uAttr(line, 'group-title') || '';
      const channelNumber =
        extractM3uAttr(line, 'tvg-chno') || extractM3uAttr(line, 'chno') || undefined;

      pendingMeta = {
        tvgId,
        name: displayName || tvgName || 'Live Channel',
        logo: isSafeHttpUrl(rawLogo) ? rawLogo : undefined,
        groupTitle,
        channelNumber,
      };
      continue;
    }

    if (line.startsWith('#')) {
      // Ignore #EXTM3U, #EXTVLCOPT, #EXTGRP, etc.
      continue;
    }

    if (isSafeHttpUrl(line)) {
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

const CATEGORY_PREVIEW_FALLBACKS: Record<ChannelCategory, string> = {
  News: '/assets/stitch/img_02.jpg',
  Sports: '/assets/stitch/aida_16.jpg',
  Kids: '/assets/stitch/aida_12.jpg',
  Movies: '/assets/stitch/aida_06.jpg',
  Documentaries: '/assets/stitch/aida_14.jpg',
  Entertainment: '/assets/stitch/aida_05.jpg',
};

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
      category: ChannelCategory;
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
    } else {
      const category = mapGroupToCategory(
        entry.groupTitle,
        entry.name,
        entry.defaultCategory
      );
      byKey.set(key, {
        entry,
        sources: [sourceItem],
        seenUrls: new Set([entry.streamUrl]),
        category,
      });
    }
  }

  const channels: LiveChannel[] = [];
  let hiddenDeadCount = 0;
  let num = options.startingNumber ?? 200;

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
    const preview =
      item.entry.logo && !isLogoFailed(item.entry.logo)
        ? item.entry.logo
        : CATEGORY_PREVIEW_FALLBACKS[item.category];

    channels.push({
      id: stableId,
      tvgId: item.entry.tvgId || undefined,
      code: makeChannelCode(item.entry.name),
      number: chNumber,
      name: item.entry.name,
      category: item.category,
      logo: item.entry.logo,
      sourceId: item.entry.sourceId,
      sourceName: item.entry.sourceName,
      flaggedDead,
      currentShow: `${item.entry.name} Live Broadcast`,
      timeSlot: 'Live Now',
      description: `${item.entry.sourceName}${
        item.entry.groupTitle ? ` · ${item.entry.groupTitle}` : ''
      } · ${orderedSources.length} stream ${orderedSources.length === 1 ? 'source' : 'sources'} ready.`,
      timeLeft: 'Live',
      progress: 50,
      previewImage: preview,
      streamSources: orderedSources,
      programs: [
        {
          time: 'Live Now',
          title: `${item.entry.name} Live Broadcast`,
          description: `Streaming live via ${item.entry.sourceName}.`,
          isLive: true,
          timeLeft: 'Live',
          progress: 50,
          colSpan: 2,
        },
        {
          time: 'Up Next',
          title: 'Continuous Live Programming',
          description: 'Program guide updates automatically when matching XMLTV EPG data is loaded.',
        },
      ],
    });
  }

  return { channels, hiddenDeadCount, duplicateMergedCount };
}
