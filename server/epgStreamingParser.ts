import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import { safeFetchExternal } from './urlGuard.ts';

export interface ParsedXmltvProgramme {
  channelId: string;
  startMs: number;
  stopMs: number;
  title: string;
  description: string;
  category?: string;
}

export interface EpgFeedFetchResult {
  feedId: string;
  sourceUrl: string;
  usedBackup: boolean;
  programCount: number;
  error?: string;
}

const MAX_DECOMPRESSED_BYTES = 160 * 1024 * 1024; // Safety cap while streaming

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses XMLTV timestamp strings with explicit per-program timezone offsets:
 * e.g. "20261231200000 -0500", "20261231200000 +0000", "20261231200000"
 */
export function parseXmltvTimestamp(raw: string): number | null {
  const match = raw
    .trim()
    .match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{2}:?\d{2}|Z)?$/i);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  const tz = match[7];

  const baseUtcMs = Date.UTC(year, month, day, hour, minute, second);
  if (!tz || tz.toUpperCase() === 'Z') {
    return baseUtcMs;
  }

  const cleanTz = tz.replace(':', '');
  const sign = cleanTz[0] === '-' ? -1 : 1;
  const tzHours = Number(cleanTz.slice(1, 3));
  const tzMins = Number(cleanTz.slice(3, 5));
  if (Number.isNaN(tzHours) || Number.isNaN(tzMins)) return baseUtcMs;

  const offsetMs = sign * (tzHours * 60 + tzMins) * 60 * 1000;
  // Local wall time minus timezone offset equals UTC epoch
  return baseUtcMs - offsetMs;
}

function extractAttr(tagHeader: string, attrName: string): string {
  const regex = new RegExp(`${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = tagHeader.match(regex);
  return m ? decodeXmlEntities(m[1] ?? m[2] ?? '') : '';
}

function extractTagText(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(regex);
  return m ? decodeXmlEntities(m[1]) : '';
}

/**
 * Streams a compressed (.xml.gz) or plain XMLTV EPG feed off the main browser thread,
 * decompressing chunk-by-chunk and retaining ONLY programmes matching active channelIds
 * within the current viewing window (-1h to +18h).
 */
export async function streamParseXmltvFeed(
  feedUrl: string,
  activeChannelIds: Set<string>,
  options: {
    nowMs?: number;
    maxProgramsPerChannel?: number;
    requireBuiltinAllowlist?: boolean;
    timeoutMs?: number;
  } = {}
): Promise<Map<string, ParsedXmltvProgramme[]>> {
  const nowMs = options.nowMs ?? Date.now();
  const windowStartMs = nowMs - 60 * 60 * 1000;
  const windowEndMs = nowMs + 18 * 60 * 60 * 1000;
  const maxPerChannel = options.maxProgramsPerChannel ?? 8;

  const normalizedLookup = new Map<string, string>();
  for (const id of activeChannelIds) {
    const clean = id.trim().toLowerCase();
    if (clean) normalizedLookup.set(clean, id);
  }

  const results = new Map<string, ParsedXmltvProgramme[]>();
  if (normalizedLookup.size === 0) return results;

  const response = await safeFetchExternal(feedUrl, {
    timeoutMs: options.timeoutMs ?? 20000,
    requireBuiltinAllowlist: options.requireBuiltinAllowlist ?? false,
    headers: { 'Accept-Encoding': 'identity' },
  });

  if (!response.ok || !response.body) {
    throw new Error(`HTTP ${response.status} fetching EPG feed`);
  }

  const isGzipped =
    feedUrl.toLowerCase().endsWith('.gz') ||
    (response.headers.get('content-type') ?? '').toLowerCase().includes('gzip');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nodeStream = Readable.fromWeb(response.body as any);
  const inputStream = isGzipped ? nodeStream.pipe(zlib.createGunzip()) : nodeStream;

  let buffer = '';
  let totalBytes = 0;

  await new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      try {
        nodeStream.destroy();
        inputStream.destroy();
      } catch {
        // Ignore teardown issues
      }
    };

    inputStream.on('data', (chunk: Buffer | string) => {
      const str = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      totalBytes += Buffer.byteLength(str, 'utf8');
      if (totalBytes > MAX_DECOMPRESSED_BYTES) {
        cleanup();
        resolve();
        return;
      }

      buffer += str;

      // Process all complete </programme> blocks currently in the rolling buffer
      let closeIdx = buffer.indexOf('</programme>');
      while (closeIdx !== -1) {
        const blockEnd = closeIdx + '</programme>'.length;
        const openIdx = buffer.lastIndexOf('<programme', closeIdx);

        if (openIdx !== -1) {
          const block = buffer.slice(openIdx, blockEnd);
          const headerEnd = block.indexOf('>');
          if (headerEnd !== -1) {
            const header = block.slice(0, headerEnd + 1);
            const rawChannel = extractAttr(header, 'channel').toLowerCase();
            const matchedKey = normalizedLookup.get(rawChannel);

            if (matchedKey) {
              const startMs = parseXmltvTimestamp(extractAttr(header, 'start'));
              const stopMs = parseXmltvTimestamp(extractAttr(header, 'stop'));

              if (
                startMs !== null &&
                stopMs !== null &&
                stopMs >= windowStartMs &&
                startMs <= windowEndMs
              ) {
                const list = results.get(matchedKey) ?? [];
                if (list.length < maxPerChannel) {
                  const title = extractTagText(block, 'title') || 'Live Broadcast';
                  const description =
                    extractTagText(block, 'desc') || 'Scheduled live program guide entry.';
                  const category = extractTagText(block, 'category') || undefined;
                  list.push({
                    channelId: matchedKey,
                    startMs,
                    stopMs,
                    title,
                    description,
                    category,
                  });
                  results.set(matchedKey, list);
                }
              }
            }
          }
        }

        buffer = buffer.slice(blockEnd);
        closeIdx = buffer.indexOf('</programme>');
      }

      // Discard non-programme preamble/channel chunks so rolling buffer stays bounded
      if (buffer.length > 131072) {
        const lastProgStart = buffer.lastIndexOf('<programme');
        buffer = lastProgStart !== -1 ? buffer.slice(lastProgStart) : buffer.slice(-2048);
      }
    });

    inputStream.on('end', () => resolve());
    inputStream.on('error', (err) => {
      cleanup();
      reject(err);
    });
    nodeStream.on('error', (err) => {
      cleanup();
      reject(err);
    });
  });

  // Sort each channel's schedule chronologically
  for (const [, progs] of results) {
    progs.sort((a, b) => a.startMs - b.startMs);
  }

  return results;
}
