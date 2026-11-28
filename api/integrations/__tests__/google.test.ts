// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanBlock, UserState } from '../../../src/types/index.js';
import { __setDbForTests } from '../_lib/db.js';
import { createState, eventFor, eventIdFor, STATE_COOKIE, verifyState } from '../_lib/google.js';
import callback from '../_routes/google/callback.js';
import disconnect from '../_routes/google/disconnect.js';
import start, { GOOGLE_OFF } from '../_routes/google/start.js';
import sync from '../_routes/google/sync.js';
import { fakeReq, fakeRes, fakeSupabase } from './_fakes.js';

let db: ReturnType<typeof fakeSupabase>;
const AUTH = { authorization: 'Bearer jwt' };

interface FetchCall {
  url: string;
  method: string;
  body: string;
}
let fetchCalls: FetchCall[];
/** Routes `METHOD url-prefix` → response. */
let routes: [string, () => Response][];

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  db = fakeSupabase();
  __setDbForTests(db.client);
  fetchCalls = [];
  routes = [];
  vi.stubEnv('GOOGLE_CLIENT_ID', 'client-id');
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'client-secret');
  vi.stubEnv('APP_URL', 'https://juggle.test/');
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const url = String(input);
    fetchCalls.push({ url, method, body: typeof init.body === 'string' ? init.body : '' });
    const hit = routes.find(([key]) => {
      const [m, prefix] = key.split(' ');
      return m === method && url.startsWith(prefix);
    });
    return hit ? hit[1]() : new Response('not routed', { status: 500 });
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  __setDbForTests(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const block = (id: string, start: string, end: string, extra: Partial<PlanBlock> = {}): PlanBlock => ({
  id,
  taskId: id.split('#')[0],
  title: `Block ${id}`,
  kind: 'study',
  start,
  end,
  pinned: false,
  done: false,
  ...extra,
});

const stateWith = (blocks: PlanBlock[]): UserState =>
  ({
    tier: 'free',
    upgradeIntentAt: null,
    input: { profile: { timezone: 'America/Edmonton' } },
    schedule: { blocks, unplaced: [], options: [] },
    lastRebalance: null,
  }) as unknown as UserState;

const tokenRow = { user_id: 'user-1', refresh_token: 'refresh-1', calendar_id: 'cal-1', updated_at: '2026-11-26T00:00:00Z' };
const TOKEN_OK = json({ access_token: 'access-1', expires_in: 3600 });

describe('event ids', () => {
  it('are stable, Google-legal (base32hex, 5–1024 chars) and differ per block', () => {
    const a = eventIdFor('prep:c0-mid#1');
    expect(a).toBe(eventIdFor('prep:c0-mid#1'));
    expect(a).toMatch(/^[0-9a-v]{5,1024}$/);
    expect(eventIdFor('prep:c0-mid#2')).not.toBe(a);
  });

  it('events carry no reminders and mark done blocks', () => {
    const e = eventFor(block('b1', '2026-11-30T16:00:00Z', '2026-11-30T17:00:00Z', { done: true }), 'America/Edmonton');
    expect(e.reminders).toEqual({ useDefault: false });
    expect(e.summary).toBe('✓ Block b1');
    expect(e.start).toEqual({ dateTime: '2026-11-30T16:00:00.000Z', timeZone: 'America/Edmonton' });
  });
});

describe('OAuth state', () => {
  it('round-trips only with the matching cookie nonce, untampered and unexpired', () => {
    const now = Date.parse('2026-11-26T12:00:00Z');
    const { state, nonce } = createState('user-1', now);
    expect(verifyState(state, nonce, now)).toBe('user-1');
    expect(verifyState(state, 'other-nonce', now)).toBeNull();
    expect(verifyState(state, null, now)).toBeNull();
    expect(verifyState(state.replace('user-1', 'user-2'), nonce, now)).toBeNull();
    expect(verifyState(state, nonce, now + 11 * 60 * 1000)).toBeNull();
    expect(verifyState(42, nonce, now)).toBeNull();
  });
});

describe('GET /api/integrations/google/start', () => {
  it('says plainly when Google sync isn\'t set up on this server', async () => {
    db.setUser('user-1');
    vi.stubEnv('GOOGLE_CLIENT_ID', '');
    const out = fakeRes();
    await start(fakeReq({ method: 'GET', headers: AUTH }), out.res);
    expect(out.statusCode).toBe(503);
    expect(out.body).toEqual({ error: GOOGLE_OFF });
  });

  it('needs a signed-in user', async () => {
    const out = fakeRes();
    await start(fakeReq({ method: 'GET' }), out.res);
    expect(out.statusCode).toBe(401);
  });

  it('returns the consent URL (offline, both calendar scopes) and sets the state cookie', async () => {
    db.setUser('user-1');
    const out = fakeRes();
    await start(fakeReq({ method: 'GET', headers: AUTH }), out.res);
    expect(out.statusCode).toBe(200);
    const url = new URL((out.body as { url: string }).url);
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('scope')).toBe(
      'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.app.created',
    );
    expect(url.searchParams.get('redirect_uri')).toBe('https://juggle.test/api/integrations/google/callback');
    const cookie = out.headers['set-cookie'];
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    const nonce = cookie.split(';')[0].split('=')[1];
    expect(verifyState(url.searchParams.get('state'), nonce)).toBe('user-1');
    expect(fetchCalls).toHaveLength(0);
  });
});

describe('GET /api/integrations/google/callback', () => {
  const signed = () => {
    const { state, nonce } = createState('user-1');
    return { state, cookie: `${STATE_COOKIE}=${nonce}` };
  };

  it('a forged or cookie-less state goes back with ?google=error and calls nothing', async () => {
    const { state } = signed();
    const out = fakeRes();
    await callback(fakeReq({ method: 'GET', query: { code: 'c', state } }), out.res);
    expect(out.statusCode).toBe(302);
    expect(out.headers.location).toBe('https://juggle.test/settings?google=error');
    expect(fetchCalls).toHaveLength(0);
    expect(db.calls).toHaveLength(0);
  });

  it('the student said no → ?google=denied', async () => {
    const { state, cookie } = signed();
    const out = fakeRes();
    await callback(fakeReq({ method: 'GET', headers: { cookie }, query: { error: 'access_denied', state } }), out.res);
    expect(out.headers.location).toBe('https://juggle.test/settings?google=denied');
    expect(fetchCalls).toHaveLength(0);
  });

  it('stores the refresh token, creates the Juggle calendar and redirects to ?google=connected', async () => {
    const { state, cookie } = signed();
    routes.push(
      [
        'POST https://oauth2.googleapis.com/token',
        json({
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          scope: 'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.events',
        }),
      ],
      ['POST https://www.googleapis.com/calendar/v3/calendars', json({ id: 'cal-new' })],
    );
    db.queue({ data: null, error: null }, { data: { state: stateWith([]) }, error: null });
    const out = fakeRes();
    await callback(fakeReq({ method: 'GET', headers: { cookie }, query: { code: 'the-code', state } }), out.res);

    expect(out.headers.location).toBe('https://juggle.test/settings?google=connected');
    expect(fetchCalls[0].body).toContain('code=the-code');
    expect(fetchCalls[0].body).toContain('grant_type=authorization_code');
    expect(JSON.parse(fetchCalls[1].body)).toMatchObject({ summary: 'Juggle', timeZone: 'America/Edmonton' });
    const save = db.calls.find((c) => c.ops[0].op === 'upsert')!;
    expect(save.table).toBe('google_tokens');
    expect(save.ops[0].args[0]).toMatchObject({ user_id: 'user-1', refresh_token: 'refresh-1', calendar_id: 'cal-new' });
    expect(out.headers['set-cookie']).toMatch(/Max-Age=0/);
  });

  it('calendar access unticked on the consent screen → revoked and ?google=denied, nothing saved', async () => {
    const { state, cookie } = signed();
    routes.push(
      ['POST https://oauth2.googleapis.com/token', json({ access_token: 'a', refresh_token: 'r', scope: 'openid' })],
      ['POST https://oauth2.googleapis.com/revoke', json({})],
    );
    const out = fakeRes();
    await callback(fakeReq({ method: 'GET', headers: { cookie }, query: { code: 'c', state } }), out.res);
    expect(out.headers.location).toBe('https://juggle.test/settings?google=denied');
    expect(fetchCalls.map((c) => c.url)).toContain('https://oauth2.googleapis.com/revoke');
    expect(db.calls).toHaveLength(0);
  });

  it('Google failing → ?google=error', async () => {
    const { state, cookie } = signed();
    routes.push(['POST https://oauth2.googleapis.com/token', json({ error: 'server_error' }, 500)]);
    const out = fakeRes();
    await callback(fakeReq({ method: 'GET', headers: { cookie }, query: { code: 'c', state } }), out.res);
    expect(out.headers.location).toBe('https://juggle.test/settings?google=error');
  });
});

describe('POST /api/integrations/google/sync', () => {
  it('needs a signed-in user', async () => {
    const out = fakeRes();
    await sync(fakeReq({ method: 'POST' }), out.res);
    expect(out.statusCode).toBe(401);
  });

  it('not connected → 403 and Google is never called', async () => {
    db.setUser('user-1');
    db.queue({ data: null, error: null });
    const out = fakeRes();
    await sync(fakeReq({ method: 'POST', headers: AUTH }), out.res);
    expect(out.statusCode).toBe(403);
    expect(fetchCalls).toHaveLength(0);
  });

  it('access revoked in Google → 403 and the stored token is deleted', async () => {
    db.setUser('user-1');
    db.queue({ data: tokenRow, error: null });
    routes.push(['POST https://oauth2.googleapis.com/token', json({ error: 'invalid_grant' }, 400)]);
    const out = fakeRes();
    await sync(fakeReq({ method: 'POST', headers: AUTH }), out.res);
    expect(out.statusCode).toBe(403);
    expect(db.calls.some((c) => c.table === 'google_tokens' && c.ops[0].op === 'delete')).toBe(true);
  });

  it('inserts new blocks, skips unchanged ones, updates moved ones and deletes removed ones', async () => {
    const keep = block('keep', '2026-11-30T16:00:00Z', '2026-11-30T17:00:00Z');
    const moved = block('moved', '2026-12-01T16:00:00Z', '2026-12-01T18:00:00Z');
    const fresh = block('new', '2026-12-02T16:00:00Z', '2026-12-02T17:00:00Z');
    const tz = 'America/Edmonton';
    const keepEvent = eventFor(keep, tz);
    const movedEventBefore = { ...eventFor(moved, tz), start: { dateTime: '2026-12-01T15:00:00Z' } };
    const gone = { id: eventIdFor('gone'), summary: 'Old block', start: { dateTime: '2026-11-29T16:00:00Z' }, end: { dateTime: '2026-11-29T17:00:00Z' } };

    db.setUser('user-1');
    db.queue({ data: tokenRow, error: null }, { data: { state: stateWith([keep, moved, fresh]) }, error: null });
    const events = 'https://www.googleapis.com/calendar/v3/calendars/cal-1/events';
    routes.push(
      ['POST https://oauth2.googleapis.com/token', TOKEN_OK],
      [`GET ${events}?`, json({ items: [keepEvent, movedEventBefore, gone] })],
      [`POST ${events}`, json({ id: 'x' })],
      [`PUT ${events}/`, json({ id: 'x' })],
      [`DELETE ${events}/`, () => new Response(null, { status: 204 })],
    );
    const out = fakeRes();
    await sync(fakeReq({ method: 'POST', headers: AUTH }), out.res);

    expect(out.statusCode).toBe(200);
    expect(out.body).toEqual({ upserted: 2, deleted: 1, unchanged: 1 });
    const writes = fetchCalls.filter((c) => c.method !== 'GET' && c.url.startsWith(events));
    expect(writes.find((c) => c.method === 'POST')!.body).toContain(eventIdFor('new'));
    expect(writes.find((c) => c.method === 'PUT')!.url).toBe(`${events}/${eventIdFor('moved')}`);
    expect(writes.find((c) => c.method === 'DELETE')!.url).toBe(`${events}/${eventIdFor('gone')}`);
    expect(writes.some((c) => c.url.includes(eventIdFor('keep')))).toBe(false);
    // The access token is sent to Google only, never back to the browser.
    expect(JSON.stringify(out.body)).not.toContain('access-1');
  });

  it('an id Google already used (deleted earlier) is revived with an update', async () => {
    const b = block('back', '2026-12-03T16:00:00Z', '2026-12-03T17:00:00Z');
    db.setUser('user-1');
    db.queue({ data: tokenRow, error: null }, { data: { state: stateWith([b]) }, error: null });
    const events = 'https://www.googleapis.com/calendar/v3/calendars/cal-1/events';
    routes.push(
      ['POST https://oauth2.googleapis.com/token', TOKEN_OK],
      [`GET ${events}?`, json({ items: [] })],
      [`POST ${events}`, json({ error: { code: 409 } }, 409)],
      [`PUT ${events}/`, json({ id: 'x' })],
    );
    const out = fakeRes();
    await sync(fakeReq({ method: 'POST', headers: AUTH }), out.res);
    expect(out.statusCode).toBe(200);
    expect(out.body).toEqual({ upserted: 1, deleted: 0, unchanged: 0 });
    expect(fetchCalls.some((c) => c.method === 'PUT' && c.url.endsWith(eventIdFor('back')))).toBe(true);
  });

  it('Google failing mid-sync → a plain 5xx', async () => {
    db.setUser('user-1');
    db.queue({ data: tokenRow, error: null }, { data: { state: stateWith([]) }, error: null });
    routes.push(
      ['POST https://oauth2.googleapis.com/token', TOKEN_OK],
      ['GET https://www.googleapis.com/calendar/v3/calendars/cal-1/events', json({ error: 'boom' }, 500)],
    );
    const out = fakeRes();
    await sync(fakeReq({ method: 'POST', headers: AUTH }), out.res);
    expect(out.statusCode).toBe(502);
    expect(JSON.stringify(out.body)).not.toContain('refresh-1');
  });
});

describe('POST /api/integrations/google/disconnect', () => {
  it('revokes at Google and deletes the stored token', async () => {
    db.setUser('user-1');
    db.queue({ data: tokenRow, error: null });
    routes.push(['POST https://oauth2.googleapis.com/revoke', json({})]);
    const out = fakeRes();
    await disconnect(fakeReq({ method: 'POST', headers: AUTH }), out.res);
    expect(out.statusCode).toBe(200);
    expect(out.body).toEqual({ ok: true });
    expect(fetchCalls[0].body).toBe('token=refresh-1');
    expect(db.calls.some((c) => c.table === 'google_tokens' && c.ops[0].op === 'delete')).toBe(true);
  });

  it('not connected is still ok and calls nothing at Google', async () => {
    db.setUser('user-1');
    db.queue({ data: null, error: null });
    const out = fakeRes();
    await disconnect(fakeReq({ method: 'POST', headers: AUTH }), out.res);
    expect(out.statusCode).toBe(200);
    expect(fetchCalls).toHaveLength(0);
  });
});
