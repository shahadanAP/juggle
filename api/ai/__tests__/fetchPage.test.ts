// @vitest-environment node
import { EventEmitter } from 'node:events';
import type { IncomingMessage, RequestOptions } from 'node:http';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkUrl, fetchPage, htmlToText, isBlockedAddress, safeLookup } from '../_lib/fetchPage.js';

const { dnsLookup, httpRequest, httpsRequest } = vi.hoisted(() => ({
  dnsLookup: vi.fn(),
  httpRequest: vi.fn(),
  httpsRequest: vi.fn(),
}));
vi.mock('node:dns', () => ({ lookup: dnsLookup }));
vi.mock('node:http', () => ({ request: httpRequest }));
vi.mock('node:https', () => ({ request: httpsRequest }));

// ---------- a fake network: URL → response ----------

interface Route {
  status?: number;
  headers?: Record<string, string>;
  chunks?: string[];
  hang?: boolean;
}
let routes: Record<string, Route>;
let requested: { url: string; options: RequestOptions }[];

function fakeRequest(url: URL, options: RequestOptions, onResponse: (res: IncomingMessage) => void) {
  const req = Object.assign(new EventEmitter(), { destroy: vi.fn(), end: () => {} });
  requested.push({ url: url.toString(), options });
  req.end = () => {
    const route = routes[url.toString()];
    if (!route) return void queueMicrotask(() => req.emit('error', new Error('ENOTFOUND')));
    if (route.hang) {
      options.signal?.addEventListener('abort', () => req.emit('error', new Error('aborted')));
      return;
    }
    const res = Object.assign(Readable.from((route.chunks ?? []).map((c) => Buffer.from(c))), {
      statusCode: route.status ?? 200,
      headers: route.headers ?? { 'content-type': 'text/html; charset=utf-8' },
    });
    queueMicrotask(() => onResponse(res as unknown as IncomingMessage));
  };
  return req;
}

beforeEach(() => {
  routes = {};
  requested = [];
  httpRequest.mockReset().mockImplementation(fakeRequest);
  httpsRequest.mockReset().mockImplementation(fakeRequest);
  dnsLookup.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('checkUrl', () => {
  it.each([
    'file:///etc/passwd',
    'ftp://jobs.example.com/',
    'javascript:alert(1)',
    'http://localhost/',
    'http://api.localhost/',
    'http://127.0.0.1/',
    'http://2130706433/', // 127.0.0.1 written as a number
    'http://10.0.0.5/',
    'http://169.254.169.254/latest/meta-data',
    'http://[::1]/',
    'http://[::ffff:10.0.0.1]/',
    'https://jobs.example.com:8443/',
    'https://user:pass@jobs.example.com/',
    'not a url',
  ])('blocks %s', (url) => {
    expect(() => checkUrl(url)).toThrow();
  });

  it('allows a normal public link', () => {
    expect(checkUrl('https://jobs.example.com/posting/42?ref=x').hostname).toBe('jobs.example.com');
  });
});

describe('isBlockedAddress', () => {
  it.each(['10.1.2.3', '172.16.0.1', '192.168.1.1', '127.0.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fd12::1', 'fe80::1', '::ffff:192.168.0.1'])(
    'blocks %s',
    (ip) => expect(isBlockedAddress(ip)).toBe(true),
  );
  it.each(['8.8.8.8', '93.184.216.34', '2606:4700::1111', '::ffff:8.8.8.8'])('allows %s', (ip) =>
    expect(isBlockedAddress(ip)).toBe(false),
  );
});

describe('safeLookup (runs when the socket connects, so DNS rebinding is caught)', () => {
  const lookupResult = (addresses: { address: string; family: number }[]) =>
    dnsLookup.mockImplementation((_h: string, _o: unknown, cb: (e: null, a: typeof addresses) => void) => cb(null, addresses));

  it('refuses a hostname that resolves to a private address', async () => {
    lookupResult([{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }]);
    const err = await new Promise((resolve) => safeLookup('evil.example.com', {}, (e) => resolve(e)));
    expect(err).toBeInstanceOf(Error);
  });

  it('returns a public address (or the list when asked for all)', async () => {
    lookupResult([{ address: '93.184.216.34', family: 4 }]);
    const one = await new Promise((resolve) => safeLookup('jobs.example.com', {}, (e, a, f) => resolve([e, a, f])));
    expect(one).toEqual([null, '93.184.216.34', 4]);
    const all = await new Promise((resolve) => safeLookup('jobs.example.com', { all: true }, (e, a) => resolve([e, a])));
    expect(all).toEqual([null, [{ address: '93.184.216.34', family: 4 }]]);
  });
});

describe('fetchPage', () => {
  it('fetches a page with the private-address lookup and returns its text', async () => {
    routes['https://jobs.example.com/a'] = { chunks: ['<html><head><title>Analyst</title></head><body><p>Apply by Mar 1</p></body></html>'] };
    await expect(fetchPage('https://jobs.example.com/a')).resolves.toBe('Page title: Analyst\n\nApply by Mar 1');
    expect(requested[0].options.lookup).toBe(safeLookup);
    expect(requested[0].options.headers).not.toHaveProperty('Cookie');
  });

  it('follows a redirect on the same site', async () => {
    routes['https://jobs.example.com/a'] = { status: 302, headers: { location: '/b' } };
    routes['https://jobs.example.com/b'] = { chunks: ['<p>Role: Analyst</p>'] };
    await expect(fetchPage('https://jobs.example.com/a')).resolves.toBe('Role: Analyst');
  });

  it('refuses a redirect to a private address without requesting it', async () => {
    routes['https://jobs.example.com/a'] = { status: 301, headers: { location: 'http://169.254.169.254/latest' } };
    await expect(fetchPage('https://jobs.example.com/a')).rejects.toThrow('blocked address');
    expect(requested.map((r) => r.url)).toEqual(['https://jobs.example.com/a']);
  });

  it('stops after 3 redirects', async () => {
    routes['https://jobs.example.com/loop'] = { status: 302, headers: { location: '/loop' } };
    await expect(fetchPage('https://jobs.example.com/loop')).rejects.toThrow('too many redirects');
    expect(requested).toHaveLength(4);
  });

  it.each([
    ['a non-200 status', { status: 404 }, 'status 404'],
    ['a PDF or other non-page', { headers: { 'content-type': 'application/pdf' }, chunks: ['%PDF'] }, 'not a web page'],
    ['a page over 1 MB', { chunks: ['a'.repeat(600_000), 'b'.repeat(600_000)] }, 'too large'],
  ])('rejects %s', async (_label, route: Route, reason) => {
    routes['https://jobs.example.com/x'] = route;
    await expect(fetchPage('https://jobs.example.com/x')).rejects.toThrow(reason);
  });

  it('gives up after 5 s', async () => {
    vi.useFakeTimers();
    routes['https://jobs.example.com/slow'] = { hang: true };
    const pending = fetchPage('https://jobs.example.com/slow');
    const settled = expect(pending).rejects.toThrow('timeout');
    await vi.advanceTimersByTimeAsync(5_000);
    await settled;
  });
});

describe('htmlToText', () => {
  it('drops scripts, styles and tags, decodes entities, and keeps JSON-LD job data', () => {
    const html = `<html><head><title>Analyst &amp; Intern</title><style>p{}</style>
      <script type="application/ld+json">{"@type":"JobPosting","validThrough":"2099-03-01"}</script>
      <script>track()</script></head>
      <body><h1>Summer&nbsp;Analyst</h1><p>Pay: &#36;25/h<br>Calgary</p></body></html>`;
    expect(htmlToText(html)).toBe(
      'Page title: Analyst & Intern\n\nSummer Analyst\nPay: $25/h\nCalgary\n\nStructured data:\n{"@type":"JobPosting","validThrough":"2099-03-01"}',
    );
  });
});
