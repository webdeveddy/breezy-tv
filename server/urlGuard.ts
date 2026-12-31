import dns from 'node:dns/promises';
import net from 'node:net';
import { BUILTIN_ALLOWED_HOSTS } from '../src/data/defaultSources.ts';

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    // 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10 (CGNAT), 127.0.0.0/8 (loopback)
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    // 169.254.0.0/16 (link-local & cloud metadata 169.254.169.254)
    if (a === 169 && b === 254) return true;
    // 172.16.0.0/12
    if (a === 172 && b >= 16 && b <= 31) return true;
    // 192.168.0.0/16
    if (a === 192 && b === 168) return true;
    // Multicast & reserved 224.0.0.0/4+
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(lower.slice(7));
    }
    // Unique local fc00::/7 and link-local fe80::/10
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true;
    }
    if (lower.startsWith('ff')) return true;
    return false;
  }

  return true;
}

export interface ValidatedUrlResult {
  ok: true;
  url: URL;
  isBuiltinHost: boolean;
}

export interface InvalidUrlResult {
  ok: false;
  reason: string;
}

/**
 * Validates an outbound URL against scheme, hostname, and resolved IP rules
 * to prevent SSRF against loopback, private networks, or cloud metadata endpoints.
 */
export async function validateOutboundUrl(
  rawUrl: string,
  options: { requireBuiltinAllowlist?: boolean } = {}
): Promise<ValidatedUrlResult | InvalidUrlResult> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: 'Only http:// and https:// URLs are allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    return { ok: false, reason: 'URL hostname is missing.' };
  }

  const isBuiltinHost = BUILTIN_ALLOWED_HOSTS.has(host);
  if (options.requireBuiltinAllowlist && !isBuiltinHost) {
    return { ok: false, reason: `Host "${host}" is not in the verified feed allowlist.` };
  }

  // Block explicit local/metadata hostnames immediately
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return {
      ok: false,
      reason:
        'Local network addresses (such as localhost or hdhomerun.local) are fetched directly from your device instead of the server proxy.',
    };
  }

  // Check literal IP hostnames directly
  const bareHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (net.isIP(bareHost)) {
    if (isPrivateOrBlockedIp(bareHost)) {
      return { ok: false, reason: 'Private, loopback, and metadata IP addresses are blocked.' };
    }
    return { ok: true, url: parsed, isBuiltinHost };
  }

  // Resolve DNS and verify every resolved address is public
  try {
    const records = await dns.lookup(bareHost, { all: true, verbatim: true });
    if (!records.length) {
      return { ok: false, reason: 'Unable to resolve hostname.' };
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        return { ok: false, reason: 'Resolved destination points to a private or restricted network.' };
      }
    }
  } catch {
    return { ok: false, reason: `Could not resolve host "${bareHost}".` };
  }

  return { ok: true, url: parsed, isBuiltinHost };
}

/**
 * Fetches an external URL while validating every redirect hop against SSRF rules.
 */
export async function safeFetchExternal(
  rawUrl: string,
  options: {
    timeoutMs?: number;
    maxRedirects?: number;
    requireBuiltinAllowlist?: boolean;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  } = {}
): Promise<Response> {
  const maxRedirects = options.maxRedirects ?? 3;
  const timeoutMs = options.timeoutMs ?? 15000;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = await validateOutboundUrl(currentUrl, {
      requireBuiltinAllowlist: options.requireBuiltinAllowlist && hop === 0,
    });
    if ('reason' in check) {
      throw new Error(check.reason);
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await fetch(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'BreezyTV/4.2.0 (FireOS; AndroidTV)',
          Accept: '*/*',
          ...(options.headers ?? {}),
        },
      });

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.has('location')
      ) {
        const location = response.headers.get('location')!;
        currentUrl = new URL(location, check.url).toString();
        // Drain body so socket is released cleanly
        await response.body?.cancel().catch(() => {});
        continue;
      }

      return response;
    } finally {
      clearTimeout(timeoutId);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw new Error('Too many redirects while fetching external source.');
}
