// Best-effort fetch of a job-posting page for POST /api/ai/posting { url }.
// Guards against server-side request forgery: http(s) on default ports only, and every address
// is checked when the socket connects (so DNS rebinding can't slip a private IP through).
// 5 s total, 1 MB max, HTML or plain text only, at most 3 redirects (each re-checked).
import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from 'node:dns';
import { request as httpRequest, type IncomingMessage, type RequestOptions } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';

export const FETCH_TIMEOUT_MS = 5_000;
export const MAX_PAGE_BYTES = 1_000_000;
export const MAX_REDIRECTS = 3;
/** Text handed to the model from a page (the posting reader also caps pasted text). */
const MAX_PAGE_TEXT = 40_000;
const MAX_STRUCTURED_TEXT = 10_000;

/** Any reason the page couldn't be used. Its message is for logs only and never contains the URL. */
export class PageError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'PageError';
  }
}

// ---------- address checks ----------

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4');
}
// IPv4-mapped IPv6 (::ffff:a.b.c.d) is matched by the IPv4 rules above, so it needs no rule here.
// (Adding ::ffff:0:0/96 would make the list match every IPv4 address.)
for (const [net, prefix] of [
  ['::', 127], // unspecified + loopback
  ['64:ff9b::', 96], // NAT64
  ['100::', 64], // discard
  ['2001:db8::', 32], // documentation
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6');
}

/** True for private, loopback, link-local, CGNAT, multicast, reserved and non-IP values. */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return blocked.check(address, 'ipv4');
  if (family === 6) return blocked.check(address, 'ipv6');
  return true;
}

/** Parses and checks a URL: http(s), default port, no credentials, not a local or private host. */
export function checkUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new PageError('invalid url');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new PageError('scheme');
  if (url.username || url.password) throw new PageError('credentials');
  if (url.port !== '') throw new PageError('port'); // WHATWG URL clears default ports
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost')) throw new PageError('local host');
  if (isIP(host) && isBlockedAddress(host)) throw new PageError('blocked address');
  return url;
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/** DNS lookup for the socket that refuses to connect anywhere private. */
export function safeLookup(hostname: string, options: LookupOptions, callback: LookupCallback): void {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    const list = addresses as LookupAddress[];
    if (list.length === 0 || list.some((a) => isBlockedAddress(a.address))) {
      return callback(new PageError('blocked address'), '', 0);
    }
    if (options.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}

// ---------- fetching ----------

type Hop = { kind: 'redirect'; location: string } | { kind: 'page'; body: string };

const HEADERS = {
  'User-Agent': 'JugglePostingReader/1.0',
  Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
};

function isTextPage(contentType: string | undefined): boolean {
  return /^(text\/html|application\/xhtml\+xml|text\/plain)\b/i.test(contentType ?? '');
}

function getOnce(url: URL, signal: AbortSignal): Promise<Hop> {
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
  const options: RequestOptions = { method: 'GET', headers: HEADERS, lookup: safeLookup as RequestOptions['lookup'], signal };
  return new Promise<Hop>((resolve, reject) => {
    const req = send(url, options, (res: IncomingMessage) => {
      const status = res.statusCode ?? 0;
      const location = res.headers.location;
      if (status >= 300 && status < 400 && location) {
        res.resume();
        resolve({ kind: 'redirect', location });
        return;
      }
      if (status !== 200) {
        res.resume();
        reject(new PageError(`status ${status}`));
        return;
      }
      if (!isTextPage(res.headers['content-type'])) {
        res.resume();
        reject(new PageError('not a web page'));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_PAGE_BYTES) {
          req.destroy();
          reject(new PageError('too large'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ kind: 'page', body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', () => reject(new PageError('read failed')));
    });
    req.on('error', (err) => reject(err instanceof PageError ? err : new PageError(signal.aborted ? 'timeout' : 'request failed')));
    req.end();
  });
}

/** Fetches the page and returns its readable text. Throws PageError for anything unusable. */
export async function fetchPage(rawUrl: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    let url = checkUrl(rawUrl);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const result = await getOnce(url, controller.signal);
      if (result.kind === 'page') return htmlToText(result.body);
      url = checkUrl(new URL(result.location, url).toString());
    }
    throw new PageError('too many redirects');
  } finally {
    clearTimeout(timer);
  }
}

// ---------- HTML → text ----------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/**
 * Strips a page to readable text: drops scripts, styles and tags, keeps the title and any
 * JSON-LD structured data (job sites often put the deadline there as `validThrough`).
 */
export function htmlToText(html: string): string {
  const title = decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').trim();
  const structured = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
    .map((m) => m[1].trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, MAX_STRUCTURED_TEXT);
  const body = decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article|ul|ol|table)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
  return [title && `Page title: ${title}`, body, structured && `Structured data:\n${structured}`]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, MAX_PAGE_TEXT);
}
