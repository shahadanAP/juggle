// Server-side download of a calendar feed the student pasted (FR-20, D2L import), hardened against
// SSRF: https on port 443 only, no credentials in the URL, every resolved address must be public
// (checked inside the socket's own DNS lookup, so a rebinding DNS answer can't slip past), every
// redirect hop is checked again, 5-second total timeout, at most 1 MB.
import { lookup as dnsLookup } from 'node:dns';
import type { IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { HttpError } from './http.js';

export const MAX_BYTES = 1024 * 1024;
export const TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 3;

const BAD_URL = 'Paste the https link of your calendar feed (from D2L: Calendar → Subscribe).';
const PRIVATE = 'That link points to a private network address, so Juggle can’t open it.';

// ---------- Address checks ----------

function v4ToInt(ip: string): number {
  return ip.split('.').reduce((n, part) => (n << 8) + Number(part), 0) >>> 0;
}

const V4_BLOCKS: [string, number][] = [
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved + broadcast
];

function privateV4(ip: string): boolean {
  const n = v4ToInt(ip);
  return V4_BLOCKS.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (n & mask) === (v4ToInt(base) & mask);
  });
}

/** Expands an IPv6 address to 8 groups of 16 bits (handles "::" and a trailing dotted IPv4). */
function v6Groups(ip: string): number[] | null {
  let s = ip.toLowerCase().split('%')[0];
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (dotted) {
    const n = v4ToInt(dotted[1]);
    s = s.slice(0, -dotted[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head, tail] = s.split('::');
  const h = head ? head.split(':') : [];
  const t = tail !== undefined ? (tail ? tail.split(':') : []) : [];
  const fill = s.includes('::') ? 8 - h.length - t.length : 0;
  const groups = [...h, ...Array(fill).fill('0'), ...t].map((g) => parseInt(g, 16));
  return groups.length === 8 && groups.every((g) => g >= 0 && g <= 0xffff) ? groups : null;
}

function privateV6(ip: string): boolean {
  const g = v6Groups(ip);
  if (!g) return true; // unparseable: refuse
  const embeddedV4 = () => `${g[6] >> 8}.${g[6] & 0xff}.${g[7] >> 8}.${g[7] & 0xff}`;
  if (g.every((x) => x === 0)) return true; // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return privateV4(embeddedV4()); // ::ffff:a.b.c.d
  if (g.slice(0, 6).every((x) => x === 0)) return true; // ::a.b.c.d (deprecated)
  if (g[0] === 0x64 && g[1] === 0xff9b) return privateV4(embeddedV4()); // NAT64
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
  if (g[0] === 0x2002) return privateV4(`${g[1] >> 8}.${g[1] & 0xff}.${g[2] >> 8}.${g[2] & 0xff}`); // 6to4
  return false;
}

/** True for loopback, private, link-local, CGNAT, multicast, reserved and documentation addresses. */
export function isPrivateAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return privateV4(ip);
  if (kind === 6) return privateV6(ip);
  return true;
}

// ---------- URL checks ----------

/** The URL to fetch, or a 400. Accepts webcal:// (what "Subscribe" buttons often give) as https. */
export function checkFeedUrl(raw: string, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(raw.trim().replace(/^webcals?:\/\//i, 'https://'), base);
  } catch {
    throw new HttpError(400, BAD_URL);
  }
  if (url.protocol !== 'https:') throw new HttpError(400, BAD_URL);
  if (url.username || url.password) throw new HttpError(400, BAD_URL);
  if (url.port && url.port !== '443') throw new HttpError(400, BAD_URL);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!host) throw new HttpError(400, BAD_URL);
  if (isIP(host)) {
    if (isPrivateAddress(host)) throw new HttpError(400, PRIVATE);
  } else if (host === 'localhost' || /\.(localhost|local|internal|home\.arpa)\.?$/i.test(host) || !host.includes('.')) {
    throw new HttpError(400, PRIVATE);
  }
  url.hash = '';
  return url;
}

class PrivateAddressError extends Error {
  constructor() {
    super('private address');
    this.name = 'PrivateAddressError';
  }
}

/** dns.lookup that refuses to hand the socket any private address. */
export const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    const list = addresses as unknown as { address: string; family: number }[];
    if (list.length === 0 || list.some((a) => isPrivateAddress(a.address))) return callback(new PrivateAddressError(), '', 0);
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: typeof list) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

// ---------- Download ----------

/** One HTTP GET; tests replace it. Must use `lookup` for DNS and honour `signal`. */
export type Transport = (url: URL, lookup: LookupFunction, signal: AbortSignal) => Promise<IncomingMessage>;

export const httpsTransport: Transport = (url, lookup, signal) =>
  new Promise((resolve, reject) => {
    const req = httpsRequest(
      url,
      {
        method: 'GET',
        lookup,
        signal,
        headers: { accept: 'text/calendar, text/plain;q=0.5', 'user-agent': 'Juggle-calendar-import/1.0' },
      },
      resolve,
    );
    req.on('error', reject);
    req.end();
  });

async function readLimited(res: IncomingMessage): Promise<string> {
  const declared = Number(res.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_BYTES) {
    res.destroy();
    throw new HttpError(413, 'That calendar is bigger than 1 MB, so Juggle can’t import it.');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of res) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += buf.length;
    if (size > MAX_BYTES) {
      res.destroy();
      throw new HttpError(413, 'That calendar is bigger than 1 MB, so Juggle can’t import it.');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Downloads the feed text. Throws HttpError with a plain message on every failure. */
export async function downloadFeed(raw: string, transport: Transport = httpsTransport): Promise<string> {
  let url = checkFeedUrl(raw);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const signal = controller.signal;
  try {
    for (let hop = 0; ; hop++) {
      const res = await transport(url, safeLookup, signal);
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        if (hop >= MAX_REDIRECTS) throw new HttpError(502, 'That link redirects too many times.');
        url = checkFeedUrl(String(res.headers.location), url);
        continue;
      }
      if (status === 401 || status === 403 || status === 404) {
        res.resume();
        throw new HttpError(422, 'That calendar link didn’t open. Copy a fresh link from D2L and try again.');
      }
      if (status < 200 || status >= 300) {
        res.resume();
        throw new HttpError(502, 'The calendar site didn’t answer properly. Try again in a minute.');
      }
      return await readLimited(res);
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err instanceof PrivateAddressError) throw new HttpError(400, PRIVATE);
    if (signal.aborted) throw new HttpError(504, 'The calendar site took more than 5 seconds to answer.');
    throw new HttpError(502, 'Juggle couldn’t reach that calendar link.');
  } finally {
    clearTimeout(timer);
  }
}
