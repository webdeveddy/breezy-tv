/// <reference lib="webworker" />

/**
 * Off-main-thread streaming XMLTV (.xml.gz) decompressor and parser for standalone Fire TV APK.
 * Uses browser DecompressionStream('gzip') so Firestick RAM stays flat and D-pad remains 60fps.
 */

interface WorkerFeedInput {
  id: string;
  url: string;
  backupUrl?: string;
  preloadedBuffer?: ArrayBuffer;
  usedBackup?: boolean;
}

interface WorkerRequest {
  feeds: WorkerFeedInput[];
  channelIds: string[];
  nowMs: number;
}

interface ParsedProgramme {
  channelId: string;
  startMs: number;
  stopMs: number;
  title: string;
  description: string;
  category?: string;
}

interface FeedResult {
  feedId: string;
  sourceUrl: string;
  usedBackup: boolean;
  programCount: number;
  error?: string;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function parseXmltvTimestamp(raw: string): number | null {
  const m = raw
    .trim()
    .match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4}|Z)?$/i);
  if (!m) return null;
  const [, yyyy, mm, dd, hh, min, ss = '00', tz = '+0000'] = m;
  const utcMs = Date.UTC(
    Number(yyyy),
    Number(mm) - 1,
    Number(dd),
    Number(hh),
    Number(min),
    Number(ss)
  );
  if (tz.toUpperCase() === 'Z') return utcMs;
  const sign = tz[0] === '-' ? -1 : 1;
  const tzHours = Number(tz.slice(1, 3));
  const tzMins = Number(tz.slice(3, 5));
  const offsetMs = sign * (tzHours * 60 + tzMins) * 60_000;
  return utcMs - offsetMs;
}

function extractAttr(tag: string, name: string): string {
  const match = tag.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'i'));
  return match ? decodeXmlEntities(match[1]) : '';
}

function extractTagContent(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? decodeXmlEntities(match[1].replace(/<[^>]+>/g, '')) : '';
}

async function streamParseGzipXmltv(
  url: string,
  allowedLower: Set<string>,
  nowMs: number,
  programmes: Record<string, ParsedProgramme[]>,
  preloadedBuffer?: ArrayBuffer
): Promise<number> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14_000);
  let matched = 0;

  try {
    let rawStream: ReadableStream<Uint8Array>;
    if (preloadedBuffer) {
      rawStream = new Blob([preloadedBuffer]).stream();
    } else {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}`);
      }
      rawStream = res.body;
    }

    const isGzip = url.toLowerCase().endsWith('.gz');
    const stream =
      isGzip && typeof DecompressionStream !== 'undefined'
        ? rawStream.pipeThrough(new DecompressionStream('gzip'))
        : rawStream;

    const reader = stream.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    const windowStart = nowMs - 2 * 3600_000;
    const windowEnd = nowMs + 18 * 3600_000;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let closeIdx = buffer.indexOf('</programme>');
      while (closeIdx !== -1) {
        const startIdx = buffer.lastIndexOf('<programme', closeIdx);
        if (startIdx !== -1) {
          const block = buffer.slice(startIdx, closeIdx + 12);
          const openEnd = block.indexOf('>');
          if (openEnd !== -1) {
            const openTag = block.slice(0, openEnd + 1);
            const chId = extractAttr(openTag, 'channel');
            if (chId && allowedLower.has(chId.toLowerCase())) {
              const startMs = parseXmltvTimestamp(extractAttr(openTag, 'start'));
              const stopMs = parseXmltvTimestamp(extractAttr(openTag, 'stop'));
              if (startMs && stopMs && stopMs >= windowStart && startMs <= windowEnd) {
                const title = extractTagContent(block, 'title');
                if (title) {
                  const key = chId.toLowerCase();
                  if (!programmes[key]) programmes[key] = [];
                  if (programmes[key].length < 8) {
                    programmes[key].push({
                      channelId: chId,
                      startMs,
                      stopMs,
                      title,
                      description: extractTagContent(block, 'desc'),
                      category: extractTagContent(block, 'category') || undefined,
                    });
                    matched += 1;
                  }
                }
              }
            }
          }
        }
        buffer = buffer.slice(closeIdx + 12);
        closeIdx = buffer.indexOf('</programme>');
      }

      // Prevent unbounded carry buffer if feed has huge non-programme headers
      if (buffer.length > 262_144) {
        const lastProg = buffer.lastIndexOf('<programme');
        buffer = lastProg > 0 ? buffer.slice(lastProg) : buffer.slice(-8192);
      }
    }

    return matched;
  } finally {
    clearTimeout(timeout);
  }
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { feeds, channelIds, nowMs } = event.data;
  const allowedLower = new Set(channelIds.map((id) => id.trim().toLowerCase()).filter(Boolean));
  const programmes: Record<string, ParsedProgramme[]> = {};
  const feedResults: FeedResult[] = [];

  await Promise.allSettled(
    feeds.map(async (feed) => {
      try {
        const count = await streamParseGzipXmltv(
          feed.url,
          allowedLower,
          nowMs,
          programmes,
          feed.preloadedBuffer
        );
        feedResults.push({
          feedId: feed.id,
          sourceUrl: feed.url,
          usedBackup: Boolean(feed.usedBackup),
          programCount: count,
        });
      } catch (primaryErr) {
        if (feed.backupUrl) {
          try {
            const count = await streamParseGzipXmltv(feed.backupUrl, allowedLower, nowMs, programmes);
            feedResults.push({
              feedId: feed.id,
              sourceUrl: feed.backupUrl,
              usedBackup: true,
              programCount: count,
            });
            return;
          } catch (backupErr) {
            feedResults.push({
              feedId: feed.id,
              sourceUrl: feed.backupUrl,
              usedBackup: true,
              programCount: 0,
              error: backupErr instanceof Error ? backupErr.message : 'EPG unavailable',
            });
            return;
          }
        }
        feedResults.push({
          feedId: feed.id,
          sourceUrl: feed.url,
          usedBackup: false,
          programCount: 0,
          error: primaryErr instanceof Error ? primaryErr.message : 'EPG unavailable',
        });
      }
    })
  );

  for (const list of Object.values(programmes)) {
    list.sort((a, b) => a.startMs - b.startMs);
  }

  self.postMessage({ programmes, feedResults });
};
