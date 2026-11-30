// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PlannerInput, PlanBlock, UserState } from '../../../src/types/index.js';
import { __setDbForTests } from '../_lib/db.js';
import { newToken } from '../_lib/tokens.js';
import { toICS } from '../../../src/playbooks/index.js';
import feed, { etagMatches, feedEtag } from '../_routes/calendar/[token].js';
import createToken from '../_routes/calendar/token.js';
import { fakeReq, fakeRes, fakeSupabase } from './_fakes.js';

let db: ReturnType<typeof fakeSupabase>;

beforeEach(() => {
  db = fakeSupabase();
  __setDbForTests(db.client);
});
afterEach(() => {
  __setDbForTests(null);
});

const block = (id: string, start: string, end: string): PlanBlock => ({
  id,
  taskId: id.split('#')[0],
  title: `Block ${id}`,
  kind: 'study',
  start,
  end,
  pinned: false,
  done: false,
});

const input = { profile: { timezone: 'America/Edmonton' } } as unknown as PlannerInput;

const state = (schedule: UserState['schedule']): UserState => ({
  tier: 'free',
  upgradeIntentAt: null,
  input,
  schedule,
  lastRebalance: null,
});

const twoBlocks = state({
  blocks: [
    block('prep:d1#1', '2026-11-30T16:00:00Z', '2026-11-30T17:00:00Z'),
    block('prep:d1#2', '2026-12-01T16:00:00Z', '2026-12-01T18:00:00Z'),
  ],
  unplaced: [],
  options: [],
});

const STAMP = '2026-11-26T08:00:00.123456+00:00';
/** The row the feed reads: only updated_at, the blocks and the time zone. */
const slim = (s: UserState) => ({ updated_at: STAMP, blocks: s.schedule?.blocks ?? null, timezone: s.input.profile.timezone });

describe('POST /api/integrations/calendar/token', () => {
  it('needs a signed-in user', async () => {
    const out = fakeRes();
    await createToken(fakeReq({ method: 'POST' }), out.res);
    expect(out.statusCode).toBe(401);
  });

  it('revokes old ics tokens and returns a fresh one', async () => {
    db.setUser('user-1');
    const out = fakeRes();
    await createToken(fakeReq({ method: 'POST', headers: { authorization: 'Bearer jwt' } }), out.res);
    expect(out.statusCode).toBe(200);
    expect(out.headers['cache-control']).toBe('no-store');
    const body = out.body as { token: string; path: string };
    expect(body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body.path).toBe(`/api/integrations/calendar/${body.token}`);

    const [revoke, insert] = db.calls;
    expect(revoke.table).toBe('access_tokens');
    expect(revoke.ops[0]).toEqual({ op: 'update', args: [{ revoked: true }] });
    expect(revoke.ops).toContainEqual({ op: 'eq', args: ['user_id', 'user-1'] });
    expect(revoke.ops).toContainEqual({ op: 'eq', args: ['kind', 'ics'] });
    expect(insert.ops[0].op).toBe('insert');
    expect(insert.ops[0].args[0]).toMatchObject({ token: body.token, user_id: 'user-1', kind: 'ics' });
  });

  it('returns a plain 500 when the database fails', async () => {
    db.setUser('user-1');
    db.queue({ data: null, error: { message: 'secret detail' } });
    const out = fakeRes();
    await createToken(fakeReq({ method: 'POST', headers: { authorization: 'Bearer jwt' } }), out.res);
    expect(out.statusCode).toBe(500);
    expect(JSON.stringify(out.body)).not.toContain('secret');
  });

  it('rejects GET', async () => {
    const out = fakeRes();
    await createToken(fakeReq({ method: 'GET' }), out.res);
    expect(out.statusCode).toBe(405);
  });
});

describe('GET /api/integrations/calendar/:token', () => {
  const token = newToken();
  const get = async (t: unknown = token, method = 'GET') => {
    const out = fakeRes();
    await feed(fakeReq({ method, query: { token: t as string } }), out.res);
    return out;
  };

  it('serves the plan as text/calendar, cached for at most 60 s', async () => {
    db.queue({ data: { user_id: 'user-1', kind: 'ics', revoked: false }, error: null }, { data: slim(twoBlocks), error: null });
    const out = await get();
    expect(out.statusCode).toBe(200);
    expect(out.headers['content-type']).toBe('text/calendar; charset=utf-8');
    const maxAge = Number(/max-age=(\d+)/.exec(out.headers['cache-control'])?.[1]);
    expect(maxAge).toBeLessThanOrEqual(60);
    const ics = out.body as string;
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('UID:prep:d1#1@juggle');
    expect(db.calls[1]).toMatchObject({ table: 'user_state' });
    expect(db.calls[1].ops).toContainEqual({ op: 'eq', args: ['user_id', 'user-1'] });
  });

  it('serves an empty calendar when there is no plan yet', async () => {
    db.queue({ data: { user_id: 'user-1', kind: 'ics', revoked: false }, error: null }, { data: slim(state(null)), error: null });
    const out = await get();
    expect(out.statusCode).toBe(200);
    expect(out.body).toContain('END:VCALENDAR');
    expect(out.body).not.toContain('BEGIN:VEVENT');
  });

  it('answers HEAD too', async () => {
    db.queue({ data: { user_id: 'user-1', kind: 'ics', revoked: false }, error: null }, { data: slim(twoBlocks), error: null });
    expect((await get(token, 'HEAD')).statusCode).toBe(200);
  });

  it.each([
    ['revoked', { data: { user_id: 'user-1', kind: 'ics', revoked: true }, error: null }],
    ['unknown', { data: null, error: null }],
    ['wrong kind', { data: { user_id: 'user-1', kind: 'buddy', revoked: false }, error: null }],
  ])('returns 404 for a %s token', async (_label, row) => {
    db.queue(row);
    const out = await get();
    expect(out.statusCode).toBe(404);
    expect(out.body).toEqual({ error: 'Calendar not found.' });
    expect(out.headers['cache-control']).toBe('no-store');
  });

  it('returns 404 for a malformed token without touching the database', async () => {
    for (const t of ['nope', '', null, [token, token]]) {
      const out = await get(t);
      expect(out.statusCode).toBe(404);
    }
    expect(db.calls).toHaveLength(0);
  });

  it('returns 404 when the user has no saved state', async () => {
    db.queue({ data: { user_id: 'user-1', kind: 'ics', revoked: false }, error: null }, { data: null, error: null });
    expect((await get()).statusCode).toBe(404);
  });

  it('returns a plain 500 when the database fails', async () => {
    db.queue({ data: null, error: { message: 'secret detail' } });
    const out = await get();
    expect(out.statusCode).toBe(500);
    expect(JSON.stringify(out.body)).not.toContain('secret');
  });

  it('rejects POST', async () => {
    expect((await get(token, 'POST')).statusCode).toBe(405);
  });

  const tokenRow = { data: { user_id: 'user-1', kind: 'ics', revoked: false }, error: null };
  const conditional = async (ifNoneMatch: string) => {
    const out = fakeRes();
    await feed(fakeReq({ method: 'GET', query: { token }, headers: { 'if-none-match': ifNoneMatch } }), out.res);
    return out;
  };

  it('reads only updated_at, the blocks and the time zone, never the whole saved state', async () => {
    db.queue(tokenRow, { data: slim(twoBlocks), error: null });
    const out = await get();
    expect(out.headers.etag).toBe(feedEtag(STAMP));
    const select = db.calls[1].ops.find((o) => o.op === 'select')!.args[0] as string;
    expect(select).toBe('updated_at, blocks:state->schedule->blocks, timezone:state->input->profile->>timezone');
  });

  it('gives exactly the file the whole saved state would give', async () => {
    const full: UserState = {
      ...twoBlocks,
      input: { ...input, profile: { timezone: 'America/Toronto' }, courses: [{ code: 'FNCE 341' }] } as unknown as PlannerInput,
    };
    db.queue(tokenRow, { data: slim(full), error: null });
    const out = await get();
    expect(out.body).toBe(toICS(full.schedule!, full.input));
  });

  it('answers 304 with no body when the app already has this version, reading only a timestamp', async () => {
    db.queue(tokenRow, { data: { updated_at: STAMP }, error: null });
    const out = await conditional(feedEtag(STAMP));
    expect(out.statusCode).toBe(304);
    expect(out.body).toBeUndefined();
    expect(out.headers.etag).toBe(feedEtag(STAMP));
    expect(out.headers['cache-control']).toBe('public, max-age=60, s-maxage=60');
    expect(db.calls[1].ops.find((o) => o.op === 'select')!.args[0]).toBe('updated_at');
    expect(db.calls).toHaveLength(2);
  });

  it('sends the new file when the plan changed since the app’s version', async () => {
    db.queue(tokenRow, { data: { updated_at: STAMP }, error: null }, { data: slim(twoBlocks), error: null });
    const out = await conditional(feedEtag('2026-11-20T00:00:00+00:00'));
    expect(out.statusCode).toBe(200);
    expect((out.body as string).match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(out.headers.etag).toBe(feedEtag(STAMP));
  });

  it('a new deployment changes the ETag, so apps fetch the file again', () => {
    const before = feedEtag(STAMP);
    process.env.VERCEL_DEPLOYMENT_ID = 'dpl_next';
    try {
      expect(feedEtag(STAMP)).not.toBe(before);
    } finally {
      delete process.env.VERCEL_DEPLOYMENT_ID;
    }
  });

  it('matches If-None-Match lists, weak tags and *', () => {
    const tag = feedEtag(STAMP);
    expect(etagMatches(tag, tag)).toBe(true);
    expect(etagMatches(`"other", ${tag.replace(/^W\//, '')}`, tag)).toBe(true);
    expect(etagMatches('*', tag)).toBe(true);
    expect(etagMatches('"other"', tag)).toBe(false);
    expect(etagMatches(undefined, tag)).toBe(false);
  });
});
