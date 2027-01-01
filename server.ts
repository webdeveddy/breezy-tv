import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import {
  DEFAULT_EPG_FEEDS,
  DEFAULT_SOURCES_REGISTRY,
} from './src/data/defaultSources.ts';
import { safeFetchExternal } from './server/urlGuard.ts';
import {
  streamParseXmltvFeed,
  type EpgFeedFetchResult,
  type ParsedXmltvProgramme,
} from './server/epgStreamingParser.ts';
import {
  checkGitHubForUpdates,
  getStagedApkFilePath,
  installGitHubUpdate,
  readLocalManifest,
  type UpdateCheckSummary,
} from './server/githubAtomicUpdater.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_M3U_BYTES = 15 * 1024 * 1024;
const MAX_PROXY_MANIFEST_BYTES = 2 * 1024 * 1024;
const MAX_PROXY_SEGMENT_BYTES = 16 * 1024 * 1024;

// Server-side in-memory caches for blazing-fast M3U & XMLTV EPG loading
const m3uCache = new Map<string, { text: string; fetchedAt: number }>();
const M3U_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

interface CachedEpgPayload {
  programmes: Record<string, ParsedXmltvProgramme[]>;
  feedResults: EpgFeedFetchResult[];
  updatedAt: number;
}
const epgCache = new Map<string, CachedEpgPayload>();
const EPG_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_EPG_CACHE_ENTRIES = 24;

async function readResponseTextBounded(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let total = 0;
  let output = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        break;
      }
      output += decoder.decode(value, { stream: true });
    }
  }
  output += decoder.decode();
  return output;
}

async function readResponseBufferBounded(res: Response, maxBytes: number): Promise<Buffer> {
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('Proxied stream segment exceeded maximum allowed size.');
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks);
}

/**
 * Rewrites an HLS manifest (.m3u8) so nested variant playlists, encryption keys,
 * and media segments route cleanly through /api/stream/proxy with CORS headers.
 */
function rewriteHlsManifestForProxy(manifestText: string, baseUrl: string): string {
  const wrapProxy = (rawRef: string): string => {
    try {
      const resolved = new URL(rawRef.trim(), baseUrl).toString();
      if (!resolved.startsWith('http://') && !resolved.startsWith('https://')) {
        return rawRef;
      }
      return `/api/stream/proxy?url=${encodeURIComponent(resolved)}`;
    } catch {
      return rawRef;
    }
  };

  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        // Rewrite URI="..." inside #EXT-X-KEY, #EXT-X-MEDIA, #EXT-X-MAP, #EXT-X-I-FRAME-STREAM-INF
        return line.replace(/URI="([^"]+)"/gi, (_m, uri: string) => `URI="${wrapProxy(uri)}"`);
      }
      return wrapProxy(trimmed);
    })
    .join('\n');
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // Security headers (no X-Frame-Options so preview iframe stays functional)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'geolocation=(), camera=()');
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'breezy-tv' });
  });

  /**
   * SSRF-protected HLS stream & segment CORS proxy for web browsers.
   * Allows browser HLS.js to play verified FAST / FTA feeds (Pluto, Samsung, iptv-org)
   * whose upstream CDNs omit Access-Control-Allow-Origin headers.
   */
  app.get('/api/stream/proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 12288) {
      res.status(400).json({ error: 'Missing or invalid stream url parameter.' });
      return;
    }

    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) abortController.abort();
    });

    try {
      const forwardHeaders: Record<string, string> = {};
      if (typeof req.headers.range === 'string' && /^bytes=\d*-\d*$/.test(req.headers.range)) {
        forwardHeaders.Range = req.headers.range;
      }

      const upstream = await safeFetchExternal(rawUrl, {
        timeoutMs: 12000,
        maxRedirects: 6,
        requireBuiltinAllowlist: false,
        headers: forwardHeaders,
        signal: abortController.signal,
      });

      if (!upstream.ok) {
        res.status(upstream.status === 404 ? 404 : 502).json({
          error: `Upstream stream returned HTTP ${upstream.status}.`,
        });
        return;
      }

      const finalUrl = upstream.url || rawUrl;
      const ct = (upstream.headers.get('content-type') || '').toLowerCase();
      const isPlaylist =
        ct.includes('mpegurl') ||
        ct.includes('m3u') ||
        finalUrl.toLowerCase().includes('.m3u8');

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', isPlaylist ? 'no-store' : 'public, max-age=30');

      if (isPlaylist) {
        const text = await readResponseTextBounded(upstream, MAX_PROXY_MANIFEST_BYTES);
        if (text.trimStart().startsWith('#EXTM3U')) {
          const rewritten = rewriteHlsManifestForProxy(text, finalUrl);
          res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
          res.send(rewritten);
          return;
        }
        res.setHeader('Content-Type', ct || 'text/plain; charset=utf-8');
        res.send(text);
        return;
      }

      const buf = await readResponseBufferBounded(upstream, MAX_PROXY_SEGMENT_BYTES);
      const contentRange = upstream.headers.get('content-range');
      if (upstream.status === 206 && contentRange) {
        res.status(206);
        res.setHeader('Content-Range', contentRange);
      }
      res.setHeader('Content-Type', ct || 'video/mp2t');
      res.send(buf);
    } catch (err) {
      if (abortController.signal.aborted || res.writableEnded) return;
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to proxy live stream.',
      });
    }
  });

  /**
   * Fetch M3U/M3U8 playlist safely (supports built-in registry IDs or validated custom URLs).
   */
  app.post('/api/sources/fetch-m3u', async (req, res) => {
    try {
      const { sourceId, url, bypassCache } = (req.body ?? {}) as {
        sourceId?: string;
        url?: string;
        bypassCache?: boolean;
      };

      let targetUrl = '';
      let isBuiltin = false;

      if (typeof sourceId === 'string' && sourceId.trim()) {
        const builtin = DEFAULT_SOURCES_REGISTRY.find((s) => s.id === sourceId.trim());
        if (!builtin) {
          res.status(404).json({ error: `Unknown default source "${sourceId}".` });
          return;
        }
        targetUrl = builtin.url;
        isBuiltin = true;
      } else if (typeof url === 'string' && url.trim()) {
        targetUrl = url.trim();
      } else {
        res.status(400).json({ error: 'Provide either a sourceId or a valid M3U url.' });
        return;
      }

      if (!bypassCache) {
        const cached = m3uCache.get(targetUrl);
        if (cached && Date.now() - cached.fetchedAt < M3U_CACHE_TTL_MS) {
          res.json({ url: targetUrl, content: cached.text, cached: true });
          return;
        }
      }

      const upstream = await safeFetchExternal(targetUrl, {
        timeoutMs: 14000,
        requireBuiltinAllowlist: isBuiltin,
      });

      if (!upstream.ok) {
        res.status(502).json({
          error: `Upstream playlist returned HTTP ${upstream.status}.`,
        });
        return;
      }

      const content = await readResponseTextBounded(upstream, MAX_M3U_BYTES);
      if (!content.trim()) {
        res.status(502).json({ error: 'Playlist response was empty.' });
        return;
      }

      m3uCache.set(targetUrl, { text: content, fetchedAt: Date.now() });
      res.json({ url: targetUrl, content, cached: false });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to fetch playlist.',
      });
    }
  });

  /**
   * Stream-decompress compressed (.xml.gz) XMLTV EPG feeds off the client thread,
   * cached for 30 minutes in memory and returning ONLY programmes matching active playlist channel IDs.
   */
  app.post('/api/epg/fetch', async (req, res) => {
    try {
      const { feedIds, channelIds, bypassCache } = (req.body ?? {}) as {
        feedIds?: string[];
        channelIds?: string[];
        bypassCache?: boolean;
      };

      const cleanedIds = Array.isArray(channelIds)
        ? Array.from(
            new Set(
              channelIds
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                .map((id) => id.trim())
            )
          ).slice(0, 2500)
        : [];

      const activeChannelIds = new Set<string>(cleanedIds);

      if (activeChannelIds.size === 0) {
        res.json({ programmes: {}, feedResults: [] });
        return;
      }

      const selectedFeeds =
        Array.isArray(feedIds) && feedIds.length > 0
          ? DEFAULT_EPG_FEEDS.filter((f) => feedIds.includes(f.id))
          : DEFAULT_EPG_FEEDS.filter((f) => f.enabledByDefault);

      const cacheKey = crypto
        .createHash('sha1')
        .update(
          `${selectedFeeds.map((f) => f.id).sort().join(',')}::${cleanedIds.slice().sort().join(',')}`
        )
        .digest('hex');

      if (!bypassCache) {
        const cached = epgCache.get(cacheKey);
        if (cached && Date.now() - cached.updatedAt < EPG_CACHE_TTL_MS) {
          res.json({ ...cached, cached: true });
          return;
        }
      }

      const merged: Record<string, ParsedXmltvProgramme[]> = {};
      const feedResults: EpgFeedFetchResult[] = [];

      await Promise.all(
        selectedFeeds.map(async (feed) => {
          let usedBackup = false;
          let map: Map<string, ParsedXmltvProgramme[]> | null = null;
          let lastErr: string | undefined;

          try {
            map = await streamParseXmltvFeed(feed.url, activeChannelIds, {
              requireBuiltinAllowlist: true,
              timeoutMs: 22000,
            });
          } catch (err) {
            lastErr = err instanceof Error ? err.message : 'Primary EPG feed unavailable';
            if (feed.backupUrl) {
              try {
                usedBackup = true;
                map = await streamParseXmltvFeed(feed.backupUrl, activeChannelIds, {
                  requireBuiltinAllowlist: true,
                  timeoutMs: 22000,
                });
                lastErr = undefined;
              } catch (backupErr) {
                lastErr =
                  backupErr instanceof Error ? backupErr.message : 'Backup EPG feed unavailable';
              }
            }
          }

          let programCount = 0;
          if (map) {
            for (const [chId, progs] of map.entries()) {
              const existing = merged[chId] ?? [];
              const seenStarts = new Set(existing.map((p) => p.startMs));
              for (const p of progs) {
                if (!seenStarts.has(p.startMs)) {
                  existing.push(p);
                  seenStarts.add(p.startMs);
                  programCount += 1;
                }
              }
              existing.sort((a, b) => a.startMs - b.startMs);
              merged[chId] = existing.slice(0, 8);
            }
          }

          feedResults.push({
            feedId: feed.id,
            sourceUrl: usedBackup && feed.backupUrl ? feed.backupUrl : feed.url,
            usedBackup,
            programCount,
            error: lastErr,
          });
        })
      );

      const payload: CachedEpgPayload = {
        programmes: merged,
        feedResults,
        updatedAt: Date.now(),
      };
      if (epgCache.size >= MAX_EPG_CACHE_ENTRIES) {
        const oldestKey = epgCache.keys().next().value;
        if (oldestKey) epgCache.delete(oldestKey);
      }
      epgCache.set(cacheKey, payload);

      res.json({ ...payload, cached: false });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to process EPG feeds.',
      });
    }
  });

  /**
   * Read local update manifest ONLY (never contacts GitHub automatically).
   */
  app.get('/api/updater/status', async (_req, res) => {
    try {
      const manifest = await readLocalManifest();
      res.json({ manifest });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Could not read local manifest.',
      });
    }
  });

  /**
   * MANUAL-ONLY GitHub update scan triggered exclusively when user clicks "Check for Updates".
   */
  app.post('/api/updater/check', async (_req, res) => {
    try {
      const summary = await checkGitHubForUpdates();
      res.json(summary);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'GitHub update check failed.',
      });
    }
  });

  /**
   * Atomic staging, verification, backup, and swap with NDJSON real-time progress & cancel support.
   */
  app.post('/api/updater/install', async (req, res) => {
    const { summary, installApk, installFiles } = (req.body ?? {}) as {
      summary?: UpdateCheckSummary;
      installApk?: boolean;
      installFiles?: boolean;
    };

    if (!summary || typeof summary !== 'object') {
      res.status(400).json({ error: 'Missing update check summary payload.' });
      return;
    }

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const sendEvent = (payload: unknown) => {
      if (!res.writableEnded) {
        res.write(`${JSON.stringify(payload)}\n`);
      }
    };

    try {
      await installGitHubUpdate(
        summary,
        { installApk, installFiles },
        (evt) => sendEvent(evt),
        abortController.signal
      );
    } catch (err) {
      if (!abortController.signal.aborted) {
        sendEvent({
          type: 'error',
          phase: 'rollback',
          percent: 0,
          message: err instanceof Error ? err.message : 'Atomic update failed and was rolled back.',
        });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  /**
   * Serves the verified staged APK from active/releases/ for Fire TV sideloading / Android FileProvider handoff.
   */
  app.get('/api/updater/staged-apk', async (_req, res) => {
    const staged = await getStagedApkFilePath();
    if (!staged) {
      res.status(404).json({ error: 'No verified APK is currently staged.' });
      return;
    }
    res.download(staged.filePath, staged.fileName);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Breezy TV server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Breezy TV server:', err);
  process.exit(1);
});
