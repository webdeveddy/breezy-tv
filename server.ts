import express from 'express';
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

// Simple in-memory cache for upstream M3U text (5-minute TTL) so Firestick refreshes are fast
const m3uCache = new Map<string, { text: string; fetchedAt: number }>();
const M3U_CACHE_TTL_MS = 5 * 60 * 1000;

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
   * returning ONLY programmes matching the user's active playlist channel IDs.
   */
  app.post('/api/epg/fetch', async (req, res) => {
    try {
      const { feedIds, channelIds } = (req.body ?? {}) as {
        feedIds?: string[];
        channelIds?: string[];
      };

      const activeChannelIds = new Set<string>(
        Array.isArray(channelIds)
          ? channelIds
              .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
              .slice(0, 2500)
          : []
      );

      if (activeChannelIds.size === 0) {
        res.json({ programmes: {}, feedResults: [] });
        return;
      }

      const selectedFeeds =
        Array.isArray(feedIds) && feedIds.length > 0
          ? DEFAULT_EPG_FEEDS.filter((f) => feedIds.includes(f.id))
          : DEFAULT_EPG_FEEDS.filter((f) => f.enabledByDefault);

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

      res.json({ programmes: merged, feedResults, updatedAt: Date.now() });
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
      // Rollback event already emitted by installGitHubUpdate; ensure client gets a terminal line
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
