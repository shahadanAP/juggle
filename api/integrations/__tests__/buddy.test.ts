// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanBlock, PlannerInput, UserState } from '../../../src/types/index.js';
import { __setDbForTests } from '../_lib/db.js';
import { buddyWeek } from '../_lib/progress.js';
import view from '../_routes/buddy/[token].js';
import share from '../_routes/buddy/share.js';
import { fakeReq, fakeRes, fakeSupabase } from './_fakes.js';

let db: ReturnType<typeof fakeSupabase>;
const AUTH = { authorization: 'Bearer jwt' };
const TOKEN = 'b'.repeat(43);
const NOW = Date.parse('2026-11-26T19:00:00Z'); // Thu, Edmonton. This week = Mon Nov 23.

beforeEach(() => {
  db = fakeSupabase();
  __setDbForTests(db.client);
  vi.stubEnv('APP_URL', 'https://juggle.test/');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  __setDbForTests(null);
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const block = (id: string, start: string, done = false): PlanBlock => ({
  id,
  taskId: id,
  title: `FNCE 341 ${id}`,
  kind: 'study',
  start,
  end: new Date(Date.parse(start) + 3600_000).toISOString(),
  pinned: false,
  done,
});

const state = (blocks: PlanBlock[], checkins: PlannerInput['checkins'] = []): UserState =>
  ({
    tier: 'free',
    upgradeIntentAt: null,
    input: { profile: { timezone: 'America/Edmonton' }, checkins, weeklyReviews: [], courses: [{ code: 'FNCE 341' }] },
    schedule: { blocks, unplaced: [], options: [] },
    lastRebalance: null,
  }) as unknown as UserState;

describe('buddyWeek', () => {
  it('counts only this week’s blocks that have started', () => {
    const s = state([
      block('mon', '2026-11-23T17:00:00Z', true),
      block('tue', '2026-11-24T17:00:00Z'),
      block('wed', '2026-11-25T17:00:00Z', true),
      block('fri', '2026-11-27T17:00:00Z'), // still ahead: not counted
    ]);
    expect(buddyWeek(s, NOW)).toEqual({ weekStart: '2026-11-23', completionPct: 67 });
  });

  it('uses check-in answers', () => {
    const s = state([block('mon', '2026-11-23T17:00:00Z'), block('tue', '2026-11-24T17:00:00Z')], [
      { date: '2026-11-24', results: { mon: 'done', tue: 'partly' } },
    ]);
    expect(buddyWeek(s, NOW).completionPct).toBe(75);
  });

  it('Monday morning before anything started → last week', () => {
    const monday = Date.parse('2026-11-23T14:00:00Z'); // 7 am Edmonton
    const s = state([block('last', '2026-11-18T17:00:00Z', true), block('later', '2026-11-23T20:00:00Z')]);
    expect(buddyWeek(s, monday)).toEqual({ weekStart: '2026-11-16', completionPct: 100 });
  });

  it('nothing planned → this week, 0%', () => {
    expect(buddyWeek(state([]), NOW)).toEqual({ weekStart: '2026-11-23', completionPct: 0 });
  });
});

describe('POST /api/integrations/buddy/share', () => {
  it('needs a signed-in user', async () => {
    const out = fakeRes();
    await share(fakeReq({ method: 'POST', body: { displayName: 'Priya' } }), out.res);
    expect(out.statusCode).toBe(401);
  });

  it('turns off the old link and returns a new one with the display name', async () => {
    db.setUser('user-1');
    const out = fakeRes();
    await share(fakeReq({ method: 'POST', headers: AUTH, body: { displayName: '  Priya   S. ' } }), out.res);
    expect(out.statusCode).toBe(200);
    const body = out.body as { token: string; url: string };
    expect(body.url).toBe(`https://juggle.test/buddy/${body.token}`);
    const [revoke, insert] = db.calls;
    expect(revoke.ops[0]).toEqual({ op: 'update', args: [{ revoked: true }] });
    expect(revoke.ops).toContainEqual({ op: 'eq', args: ['kind', 'buddy'] });
    expect(insert.ops[0].args[0]).toMatchObject({ token: body.token, user_id: 'user-1', kind: 'buddy', display_name: 'Priya S.' });
  });

  it.each([[{}], [{ displayName: '   ' }], [{ displayName: 'x'.repeat(41) }], [{ displayName: '<script>' }], [{ displayName: 'a\u0000b' }]])(
    'bad body %j → 400',
    async (body) => {
      db.setUser('user-1');
      const out = fakeRes();
      await share(fakeReq({ method: 'POST', headers: AUTH, body }), out.res);
      expect(out.statusCode).toBe(400);
      expect(db.calls).toHaveLength(0);
    },
  );
});

describe('GET /api/integrations/buddy/:token', () => {
  const tokenRow = { data: { user_id: 'user-1', kind: 'buddy', revoked: false, display_name: 'Priya' }, error: null };

  it('shows only name, week and completion %', async () => {
    db.queue(tokenRow, { data: { state: state([block('mon', '2026-11-23T17:00:00Z', true), block('tue', '2026-11-24T17:00:00Z')]) }, error: null });
    const out = fakeRes();
    await view(fakeReq({ method: 'GET', query: { token: TOKEN } }), out.res);
    expect(out.statusCode).toBe(200);
    expect(out.body).toEqual({ displayName: 'Priya', weekStart: '2026-11-23', completionPct: 50 });
    expect(JSON.stringify(out.body)).not.toMatch(/FNCE|user-1|mon/);
    expect(out.headers['cache-control']).toBe('no-store');
  });

  it.each([
    ['revoked', { data: { ...tokenRow.data, revoked: true }, error: null }],
    ['another kind', { data: { ...tokenRow.data, kind: 'ics' }, error: null }],
    ['unknown', { data: null, error: null }],
  ])('%s token → 404', async (_label, row) => {
    db.queue(row);
    const out = fakeRes();
    await view(fakeReq({ method: 'GET', query: { token: TOKEN } }), out.res);
    expect(out.statusCode).toBe(404);
  });

  it('a malformed token → 404 without a lookup', async () => {
    const out = fakeRes();
    await view(fakeReq({ method: 'GET', query: { token: 'nope' } }), out.res);
    expect(out.statusCode).toBe(404);
    expect(db.calls).toHaveLength(0);
  });
});

describe('DELETE /api/integrations/buddy/:token', () => {
  it('needs the signed-in owner', async () => {
    const out = fakeRes();
    await view(fakeReq({ method: 'DELETE', query: { token: TOKEN } }), out.res);
    expect(out.statusCode).toBe(401);
    expect(db.calls).toHaveLength(0);
  });

  it('revokes only the caller’s own active link → 204', async () => {
    db.setUser('user-1');
    db.queue({ data: [{ token: TOKEN }], error: null });
    const out = fakeRes();
    await view(fakeReq({ method: 'DELETE', headers: AUTH, query: { token: TOKEN } }), out.res);
    expect(out.statusCode).toBe(204);
    expect(db.calls[0].ops).toContainEqual({ op: 'eq', args: ['user_id', 'user-1'] });
    expect(db.calls[0].ops).toContainEqual({ op: 'eq', args: ['token', TOKEN] });
  });

  it('someone else’s or an already revoked link → 404', async () => {
    db.setUser('user-2');
    db.queue({ data: [], error: null });
    const out = fakeRes();
    await view(fakeReq({ method: 'DELETE', headers: AUTH, query: { token: TOKEN } }), out.res);
    expect(out.statusCode).toBe(404);
  });
});
