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

  const MAC_RE = /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/;

  async function readPrefixBufferBounded(res: Response, maxBytes: number): Promise<Buffer> {
    if (!res.body) return Buffer.alloc(0);
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    try {
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          const take = Math.min(value.byteLength, maxBytes - total);
          chunks.push(take === value.byteLength ? value : value.subarray(0, take));
          total += take;
        }
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    return Buffer.concat(chunks);
  }

  /**
   * Pre-commit live link verifier (6-second timeout, SSRF-protected):
   * - Confirms HTTP 200 OK (following valid redirects)
   * - M3U/M3U8: inspects first 512 bytes for #EXTM3U and prefix for #EXTINF
   * - XMLTV .xml.gz: validates gzip magic bytes (0x1F 0x8B) or <tv XML root
   * - Xtream / Stalker: validates auth/handshake JSON before saving
   */
  app.post('/api/sources/verify', async (req, res) => {
    const started = Date.now();
    const body = (req.body ?? {}) as {
      kind?: 'm3u' | 'epg' | 'xtream' | 'stalker' | 'hdhomerun';
      sourceId?: string;
      url?: string;
      xtreamServer?: string;
      xtreamUsername?: string;
      xtreamPassword?: string;
      stalkerPortalUrl?: string;
      stalkerMac?: string;
    };

    const kind = body.kind ?? 'm3u';

    try {
      if (kind === 'xtream') {
        const server = typeof body.xtreamServer === 'string' ? body.xtreamServer.trim().replace(/\/+$/, '') : '';
        const username = typeof body.xtreamUsername === 'string' ? body.xtreamUsername.trim() : '';
        const password = typeof body.xtreamPassword === 'string' ? body.xtreamPassword.trim() : '';

        if (!server || !username || !password) {
          res.json({
            ok: false,
            badge: 'invalid_playlist',
            reason: 'Xtream Codes requires Server URL, Username, and Password.',
            latencyMs: Date.now() - started,
          });
          return;
        }

        const authUrl = new URL(`${server}/player_api.php`);
        authUrl.searchParams.set('username', username);
        authUrl.searchParams.set('password', password);

        const upstream = await safeFetchExternal(authUrl.toString(), {
          timeoutMs: 6000,
          maxRedirects: 4,
        });
        const latencyMs = Date.now() - started;

        if (!upstream.ok) {
          await upstream.body?.cancel().catch(() => {});
          res.json({
            ok: false,
            badge: 'unreachable',
            httpStatus: upstream.status,
            reason: `Unreachable: Xtream portal returned HTTP ${upstream.status}`,
            latencyMs,
          });
          return;
        }

        const text = await readResponseTextBounded(upstream, 65_536);
        let parsed: { user_info?: { auth?: number | string; status?: string } } | null = null;
        try {
          parsed = JSON.parse(text) as { user_info?: { auth?: number | string; status?: string } };
        } catch {
          parsed = null;
        }

        const authOk =
          parsed &&
          (parsed.user_info?.auth === 1 ||
            parsed.user_info?.auth === '1' ||
            parsed.user_info?.status?.toLowerCase() === 'active');

        res.json({
          ok: Boolean(authOk),
          badge: authOk ? 'verified' : 'invalid_playlist',
          httpStatus: upstream.status,
          reason: authOk
            ? 'Verified Xtream Codes portal credentials'
            : 'Invalid Playlist: Xtream authentication rejected or invalid JSON',
          latencyMs,
        });
        return;
      }

      if (kind === 'stalker') {
        const portal =
          typeof body.stalkerPortalUrl === 'string'
            ? body.stalkerPortalUrl.trim().replace(/\/+$/, '')
            : '';
        const mac =
          typeof body.stalkerMac === 'string'
            ? body.stalkerMac.trim().toUpperCase().replace(/-/g, ':')
            : '';

        if (!portal || !MAC_RE.test(mac)) {
          res.json({
            ok: false,
            badge: 'invalid_playlist',
            reason: 'Stalker / MAG requires a valid Portal URL and MAC address (XX:XX:XX:XX:XX:XX).',
            latencyMs: Date.now() - started,
          });
          return;
        }

        const candidates = portal.endsWith('.php')
          ? [`${portal}?type=stb&action=handshake&token=&JsHttpRequest=1-xml`]
          : [
              `${portal}/portal.php?type=stb&action=handshake&token=&JsHttpRequest=1-xml`,
              `${portal}/server/load.php?type=stb&action=handshake&token=&JsHttpRequest=1-xml`,
            ];

        let lastStatus = 0;
        let lastErr = 'Stalker portal handshake failed';

        for (const hsUrl of candidates) {
          try {
            const upstream = await safeFetchExternal(hsUrl, {
              timeoutMs: 6000,
              maxRedirects: 4,
              headers: {
                Cookie: `mac=${encodeURIComponent(mac)}; stb_lang=en; timezone=UTC`,
                'X-User-Agent': 'Model: MAG250; Link: WiFi',
              },
            });
            lastStatus = upstream.status;
            if (!upstream.ok) {
              await upstream.body?.cancel().catch(() => {});
              lastErr = `Unreachable: Stalker portal returned HTTP ${upstream.status}`;
              continue;
            }
            const text = await readResponseTextBounded(upstream, 65_536);
            const parsed = JSON.parse(text) as { js?: { token?: string } };
            if (parsed?.js?.token) {
              res.json({
                ok: true,
                badge: 'verified',
                httpStatus: upstream.status,
                reason: 'Verified Stalker / MAG portal handshake',
                latencyMs: Date.now() - started,
              });
              return;
            }
            lastErr = 'Invalid Playlist: Stalker handshake returned no session token';
          } catch (e) {
            lastErr = e instanceof Error ? e.message : 'Stalker handshake error';
          }
        }

        res.json({
          ok: false,
          badge: lastStatus >= 400 || lastStatus === 0 ? 'unreachable' : 'invalid_playlist',
          httpStatus: lastStatus || undefined,
          reason: lastErr,
          latencyMs: Date.now() - started,
        });
        return;
      }

      // M3U / M3U8 or EPG (.xml.gz) verification
      let targetUrl = typeof body.url === 'string' ? body.url.trim() : '';
      let isBuiltin = false;

      if (!targetUrl && typeof body.sourceId === 'string' && body.sourceId.trim()) {
        const defSrc = DEFAULT_SOURCES_REGISTRY.find((s) => s.id === body.sourceId!.trim());
        const defEpg = DEFAULT_EPG_FEEDS.find((f) => f.id === body.sourceId!.trim());
        if (defSrc) {
          targetUrl = defSrc.url;
          isBuiltin = true;
        } else if (defEpg) {
          targetUrl = defEpg.url;
          isBuiltin = true;
        }
      }

      if (!targetUrl) {
        res.status(400).json({
          ok: false,
          badge: 'invalid_playlist',
          reason: 'Missing URL to verify.',
          latencyMs: Date.now() - started,
        });
        return;
      }

      const upstream = await safeFetchExternal(targetUrl, {
        timeoutMs: 6000,
        maxRedirects: 5,
        requireBuiltinAllowlist: isBuiltin,
      });
      const latencyMs = Date.now() - started;

      if (!upstream.ok) {
        await upstream.body?.cancel().catch(() => {});
        res.json({
          ok: false,
          badge: 'unreachable',
          httpStatus: upstream.status,
          reason: `Unreachable: Server returned HTTP ${upstream.status}`,
          latencyMs,
        });
        return;
      }

      const prefixBuf = await readPrefixBufferBounded(upstream, 6144);

      if (kind === 'epg') {
        const isGzip = prefixBuf.length >= 2 && prefixBuf[0] === 0x1f && prefixBuf[1] === 0x8b;
        const head512 = prefixBuf.subarray(0, 512).toString('utf8').replace(/^\uFEFF/, '');
        const isXml = head512.includes('<tv') || head512.trimStart().startsWith('<?xml');

        res.json({
          ok: isGzip || isXml,
          badge: isGzip || isXml ? 'verified' : 'invalid_playlist',
          httpStatus: upstream.status,
          reason: isGzip
            ? 'Verified compressed XMLTV (.xml.gz)'
            : isXml
              ? 'Verified XMLTV guide feed'
              : 'Invalid Playlist: Missing gzip magic bytes (0x1F 0x8B) or <tv XML root',
          latencyMs,
        });
        return;
      }

      const head512 = prefixBuf.subarray(0, 512).toString('utf8').replace(/^\uFEFF/, '');
      const fullPrefix = prefixBuf.toString('utf8').replace(/^\uFEFF/, '');
      const hasExtM3u = head512.trimStart().startsWith('#EXTM3U');
      const hasExtInf = /#EXTINF\s*:/i.test(fullPrefix);

      res.json({
        ok: hasExtM3u && hasExtInf,
        badge: hasExtM3u && hasExtInf ? 'verified' : 'invalid_playlist',
        httpStatus: upstream.status,
        reason:
          hasExtM3u && hasExtInf
            ? 'Verified M3U playlist (#EXTM3U + #EXTINF)'
            : hasExtM3u
              ? 'Invalid Playlist: Missing #EXTINF entries'
              : 'Invalid Playlist: Missing #EXTM3U header',
        latencyMs,
      });
    } catch (err) {
      const latencyMs = Date.now() - started;
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      res.json({
        ok: false,
        badge: 'unreachable',
        reason: isTimeout
          ? 'Unreachable: Timed out after 6 seconds'
          : err instanceof Error
            ? `Unreachable: ${err.message}`
            : 'Unreachable: Verification failed',
        latencyMs,
      });
    }
  });

  /**
   * SSRF-protected Stalker / MAG Portal channel loader.
   * Performs MAC handshake -> fetches ITV channels & genres -> returns clean M3U text.
   */
  app.post('/api/sources/stalker-m3u', async (req, res) => {
    try {
      const { portalUrl, mac } = (req.body ?? {}) as { portalUrl?: string; mac?: string };
      const cleanPortal = typeof portalUrl === 'string' ? portalUrl.trim().replace(/\/+$/, '') : '';
      const cleanMac =
        typeof mac === 'string' ? mac.trim().toUpperCase().replace(/-/g, ':') : '';

      if (!cleanPortal || !MAC_RE.test(cleanMac)) {
        res.status(400).json({ error: 'Valid Stalker Portal URL and MAC address are required.' });
        return;
      }

      const baseEndpoint = cleanPortal.endsWith('.php')
        ? cleanPortal
        : `${cleanPortal}/portal.php`;
      const baseHeaders = {
        Cookie: `mac=${encodeURIComponent(cleanMac)}; stb_lang=en; timezone=UTC`,
        'X-User-Agent': 'Model: MAG250; Link: WiFi',
      };

      const hsRes = await safeFetchExternal(
        `${baseEndpoint}?type=stb&action=handshake&token=&JsHttpRequest=1-xml`,
        { timeoutMs: 8000, maxRedirects: 4, headers: baseHeaders }
      );
      if (!hsRes.ok) {
        res.status(502).json({ error: `Stalker handshake returned HTTP ${hsRes.status}.` });
        return;
      }
      const hsJson = JSON.parse(await readResponseTextBounded(hsRes, 65_536)) as {
        js?: { token?: string };
      };
      const token = hsJson?.js?.token;
      if (!token) {
        res.status(502).json({ error: 'Stalker portal rejected MAC handshake.' });
        return;
      }

      const authHeaders = {
        ...baseHeaders,
        Authorization: `Bearer ${token}`,
      };

      const [genresRes, chRes] = await Promise.all([
        safeFetchExternal(
          `${baseEndpoint}?type=itv&action=get_genres&JsHttpRequest=1-xml`,
          { timeoutMs: 8000, maxRedirects: 4, headers: authHeaders }
        ).catch(() => null),
        safeFetchExternal(
          `${baseEndpoint}?type=itv&action=get_all_channels&JsHttpRequest=1-xml`,
          { timeoutMs: 12000, maxRedirects: 4, headers: authHeaders }
        ),
      ]);

      if (!chRes.ok) {
        res.status(502).json({ error: `Stalker channel list returned HTTP ${chRes.status}.` });
        return;
      }

      const genreMap = new Map<string, string>();
      if (genresRes && genresRes.ok) {
        try {
          const gJson = JSON.parse(await readResponseTextBounded(genresRes, 256_000)) as {
            js?: Array<{ id?: string | number; title?: string }>;
          };
          for (const g of gJson.js ?? []) {
            if (g.id !== undefined && g.title) {
              genreMap.set(String(g.id), String(g.title).replace(/[\r\n"]/g, ' '));
            }
          }
        } catch {
          // Genres are optional metadata
        }
      }

      const chJson = JSON.parse(await readResponseTextBounded(chRes, MAX_M3U_BYTES)) as {
        js?: {
          data?: Array<{
            id?: string | number;
            name?: string;
            number?: string | number;
            cmd?: string;
            logo?: string;
            tv_genre_id?: string | number;
            xmltv_id?: string;
          }>;
        };
      };

      const rows = (chJson.js?.data ?? []).slice(0, 1500);
      const lines: string[] = ['#EXTM3U'];

      for (const ch of rows) {
        const rawCmd = typeof ch.cmd === 'string' ? ch.cmd.trim() : '';
        const streamUrl = rawCmd.replace(/^(ffmpeg|ffrt\d*|auto)\s+/i, '').trim();
        if (!streamUrl.startsWith('http://') && !streamUrl.startsWith('https://')) continue;

        const safeName = String(ch.name ?? 'Live Channel').replace(/[\r\n]/g, ' ').trim();
        const safeGroup = (genreMap.get(String(ch.tv_genre_id ?? '')) ?? 'Stalker Live').replace(
          /[\r\n"]/g,
          ' '
        );
        const safeTvgId = String(ch.xmltv_id ?? '').replace(/[\r\n"]/g, '');
        const safeLogo =
          typeof ch.logo === 'string' && ch.logo.startsWith('http')
            ? ch.logo.replace(/[\r\n"]/g, '')
            : '';
        const safeNum = ch.number ? String(ch.number).replace(/[^\d]/g, '') : '';

        lines.push(
          `#EXTINF:-1 tvg-id="${safeTvgId}" tvg-chno="${safeNum}" tvg-logo="${safeLogo}" group-title="${safeGroup}",${safeName}`
        );
        lines.push(streamUrl);
      }

      if (lines.length <= 1) {
        res.status(502).json({ error: 'Stalker portal returned no playable channel URLs.' });
        return;
      }

      res.json({ content: lines.join('\n'), cached: false });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to load Stalker portal channels.',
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
