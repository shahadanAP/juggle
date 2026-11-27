// @vitest-environment node
import type { IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __setDbForTests } from '../_lib/db.js';
import { checkFeedUrl, downloadFeed, isPrivateAddress, MAX_BYTES, safeLookup, type Transport } from '../_lib/icsFetch.js';
import { fakeReq, fakeRes, fakeSupabase } from './_fakes.js';

const playbooks = vi.hoisted(() => ({ parseICS: vi.fn() }));
vi.mock('../../../src/playbooks/index.js', () => playbooks);
const fetcher = vi.hoisted(() => ({ download: vi.fn() }));
vi.mock('../_lib/icsFetch.js', async (original) => {
  const real = await original<typeof import('../_lib/icsFetch.js')>();
  return { ...real, downloadFeed: (url: string) => fetcher.download(url) };
});
const dns = vi.hoisted(() => ({ answer: [] as { address: string; family: number }[] }));
vi.mock('node:dns', () => ({
  lookup: (_h: string, _o: unknown, cb: (e: Error | null, a: unknown) => void) => cb(null, dns.answer),
}));

const { default: handler } = await import('../_routes/ics-import.js');

const ICS = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Quiz 3\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';

function reply(status: number, body = '', headers: Record<string, string> = {}): IncomingMessage {
  return Object.assign(Readable.from([Buffer.from(body)]), { statusCode: status, headers }) as unknown as IncomingMessage;
}

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.10', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1', '::ffff:7f00:1',
    '64:ff9b::a9fe:a9fe', '2002:c0a8:0101::1', 'not-an-ip',
  ])('%s → private', (ip) => expect(isPrivateAddress(ip)).toBe(true));

  it.each(['8.8.8.8', '136.159.96.1', '172.32.0.1', '2607:f8b0:4004:800::200e', '::ffff:8.8.8.8'])('%s → public', (ip) =>
    expect(isPrivateAddress(ip)).toBe(false),
  );
});

describe('checkFeedUrl', () => {
  it('accepts https and webcal links to public hosts', () => {
    expect(checkFeedUrl('https://d2l.ucalgary.ca/d2l/le/calendar/feed/user/feed.ics?token=abc').hostname).toBe('d2l.ucalgary.ca');
    expect(checkFeedUrl('webcal://d2l.ucalgary.ca/feed.ics').protocol).toBe('https:');
  });

  it.each([
    'not a url', 'http://example.com/cal.ics', 'ftp://example.com/x', 'file:///etc/passwd', 'https://user:pw@example.com/x',
    'https://example.com:8443/x', 'https://127.0.0.1/cal.ics', 'https://192.168.1.10/cal.ics', 'https://[::1]/x',
    'https://localhost/x', 'https://printer.local/x', 'https://metadata.google.internal/x', 'https://intranet/x', 'https://2130706433/x',
  ])('%s → 400', (url) => {
    expect(() => checkFeedUrl(url)).toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe('safeLookup', () => {
  const run = (all: boolean) =>
    new Promise<{ err: Error | null; addr: unknown }>((resolve) =>
      safeLookup('feed.example.com', { all } as never, ((err: Error | null, addr: unknown) => resolve({ err, addr })) as never),
    );

  it('passes public answers through', async () => {
    dns.answer = [{ address: '93.184.216.34', family: 4 }];
    expect((await run(false)).addr).toBe('93.184.216.34');
    expect((await run(true)).addr).toEqual(dns.answer);
  });

  it('refuses if any answer is private (DNS rebinding)', async () => {
    dns.answer = [{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }];
    expect((await run(false)).err).toBeInstanceOf(Error);
  });
});

describe('downloadFeed', () => {
  // These call the real downloadFeed (not the handler's mock).
  let real: typeof downloadFeed;
  beforeEach(async () => {
    real = (await vi.importActual<typeof import('../_lib/icsFetch.js')>('../_lib/icsFetch.js')).downloadFeed;
  });

  it('returns the text and uses the safe lookup', async () => {
    const transport = vi.fn<Transport>(async () => reply(200, ICS));
    expect(await real('https://feed.example.com/a.ics', transport)).toBe(ICS);
    expect(transport.mock.calls[0][1]).toBe(safeLookup);
  });

  it('follows a redirect only to another safe https URL', async () => {
    const ok: Transport = vi.fn(async (url: URL) => (url.pathname === '/old' ? reply(302, '', { location: '/new.ics' }) : reply(200, ICS)));
    expect(await real('https://feed.example.com/old', ok)).toBe(ICS);

    const bad: Transport = async () => reply(302, '', { location: 'http://169.254.169.254/latest/meta-data' });
    await expect(real('https://feed.example.com/old', bad)).rejects.toMatchObject({ status: 400 });
    const priv: Transport = async () => reply(301, '', { location: 'https://10.0.0.5/cal.ics' });
    await expect(real('https://feed.example.com/old', priv)).rejects.toMatchObject({ status: 400 });
  });

  it('stops after 3 redirects', async () => {
    const loop: Transport = async () => reply(302, '', { location: '/again' });
    await expect(real('https://feed.example.com/x', loop)).rejects.toMatchObject({ status: 502 });
  });

  it('refuses more than 1 MB, by header or by actual size', async () => {
    const declared: Transport = async () => reply(200, 'x', { 'content-length': String(MAX_BYTES + 1) });
    await expect(real('https://feed.example.com/x', declared)).rejects.toMatchObject({ status: 413 });
    const actual: Transport = async () => reply(200, 'x'.repeat(MAX_BYTES + 1));
    await expect(real('https://feed.example.com/x', actual)).rejects.toMatchObject({ status: 413 });
  });

  it('a missing or expired feed → 422; a server error → 502', async () => {
    await expect(real('https://feed.example.com/x', async () => reply(404))).rejects.toMatchObject({ status: 422 });
    await expect(real('https://feed.example.com/x', async () => reply(500))).rejects.toMatchObject({ status: 502 });
  });

  it('times out after 5 seconds → 504', async () => {
    vi.useFakeTimers();
    const hang: Transport = (_u, _l, signal) => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    const p = real('https://feed.example.com/x', hang);
    const check = expect(p).rejects.toMatchObject({ status: 504 });
    await vi.advanceTimersByTimeAsync(5001);
    await check;
    vi.useRealTimers();
  });
});

describe('POST /api/integrations/ics-import', () => {
  let db: ReturnType<typeof fakeSupabase>;
  const AUTH = { authorization: 'Bearer jwt' };
  beforeEach(() => {
    db = fakeSupabase();
    __setDbForTests(db.client);
    fetcher.download.mockReset();
    playbooks.parseICS.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    __setDbForTests(null);
    vi.restoreAllMocks();
  });
  const post = (body: unknown) => fakeReq({ method: 'POST', headers: AUTH, body });

  it('needs a signed-in user', async () => {
    const out = fakeRes();
    await handler(fakeReq({ method: 'POST', body: { url: 'https://feed.example.com/a.ics' } }), out.res);
    expect(out.statusCode).toBe(401);
    expect(fetcher.download).not.toHaveBeenCalled();
  });

  it('returns parseICS() events and saves nothing', async () => {
    db.setUser('user-1');
    const events = [{ uid: '1', title: 'Quiz 3', start: '2026-12-01T17:00:00Z', end: '2026-12-01T18:00:00Z' }];
    fetcher.download.mockResolvedValue(ICS);
    playbooks.parseICS.mockReturnValue(events);
    const out = fakeRes();
    await handler(post({ url: 'https://feed.example.com/a.ics' }), out.res);
    expect(out.statusCode).toBe(200);
    expect(out.body).toEqual(events);
    expect(playbooks.parseICS).toHaveBeenCalledWith(ICS);
    expect(db.calls).toHaveLength(0);
  });

  it.each([['https://127.0.0.1/cal.ics'], ['http://example.com/cal.ics'], ['nope']])('%s → 400 and nothing fetched', async (url) => {
    db.setUser('user-1');
    const out = fakeRes();
    await handler(post({ url }), out.res);
    expect(out.statusCode).toBe(400);
    expect(fetcher.download).not.toHaveBeenCalled();
  });

  it('not a calendar → 422', async () => {
    db.setUser('user-1');
    fetcher.download.mockResolvedValue('<html>Sign in to D2L</html>');
    const out = fakeRes();
    await handler(post({ url: 'https://feed.example.com/a.ics' }), out.res);
    expect(out.statusCode).toBe(422);
    expect(playbooks.parseICS).not.toHaveBeenCalled();
  });

  it('parseICS not built yet → 501', async () => {
    db.setUser('user-1');
    fetcher.download.mockResolvedValue(ICS);
    playbooks.parseICS.mockImplementation(() => {
      throw new Error('not implemented: parseICS');
    });
    const out = fakeRes();
    await handler(post({ url: 'https://feed.example.com/a.ics' }), out.res);
    expect(out.statusCode).toBe(501);
  });
});
