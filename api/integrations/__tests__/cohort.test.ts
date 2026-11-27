// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanBlock, PlannerInput, UserState } from '../../../src/types/index.js';
import { normalizeJoinCode, newJoinCode } from '../_lib/cohorts.js';
import { __setDbForTests } from '../_lib/db.js';
import { memberSummary } from '../_lib/progress.js';
import stats from '../_routes/cohort/[id]/stats.js';
import create from '../_routes/cohort/create.js';
import join from '../_routes/cohort/join.js';
import leave from '../_routes/cohort/leave.js';
import { fakeReq, fakeRes, fakeSupabase } from './_fakes.js';

const playbooks = vi.hoisted(() => ({ cohortStats: vi.fn() }));
vi.mock('../../../src/playbooks/index.js', () => playbooks);
const logic = vi.hoisted(() => ({ computeWeeklyLoad: vi.fn() }));
vi.mock('../../../src/logic/index.js', () => logic);

let db: ReturnType<typeof fakeSupabase>;
const AUTH = { authorization: 'Bearer jwt' };
const COHORT = '6f0f4f5e-7d1a-4c55-9d2b-1f6a5b0c9e11';

beforeEach(() => {
  db = fakeSupabase();
  __setDbForTests(db.client);
  db.setUser('user-1');
  logic.computeWeeklyLoad.mockReturnValue([
    { weekStart: '2026-11-30', status: 'red' },
    { weekStart: '2026-12-07', status: 'green' },
  ]);
  // A simple stand-in for Prajnya's aggregate.
  playbooks.cohortStats.mockImplementation((cohortId: string, members: { onTrack: boolean; crunchWeeks: string[] }[]) => ({
    cohortId,
    members: members.length,
    onTrackPct: members.length < 10 ? null : (100 * members.filter((m) => m.onTrack).length) / members.length,
    crunchWeeks: members.length < 10 ? [] : [...new Set(members.flatMap((m) => m.crunchWeeks))],
  }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  __setDbForTests(null);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const post = (body: unknown) => fakeReq({ method: 'POST', headers: AUTH, body });

describe('join codes', () => {
  it('are 8 readable characters and normalize case, spaces and dashes', () => {
    for (let i = 0; i < 50; i++) {
      const code = newJoinCode();
      expect(code).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
      expect(normalizeJoinCode(`${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `)).toBe(code);
    }
    expect(normalizeJoinCode('ABCD-EFG0')).toBeNull(); // 0 is never used
    expect(normalizeJoinCode('short')).toBeNull();
  });
});

describe('POST /api/integrations/cohort/create', () => {
  it('makes the caller the owner and returns the join code', async () => {
    const out = fakeRes();
    await create(post({ name: '  Haskayne BComm 3  ' }), out.res);
    expect(out.statusCode).toBe(201);
    const body = out.body as { id: string; joinCode: string; name: string };
    expect(body.name).toBe('Haskayne BComm 3');
    const insert = db.calls[0];
    expect(insert.table).toBe('cohorts');
    expect(insert.ops[0].args[0]).toEqual({ id: body.id, name: 'Haskayne BComm 3', join_code: body.joinCode, owner_id: 'user-1' });
  });

  it('retries with a new code when the code is already taken', async () => {
    db.queue({ data: null, error: { code: '23505' } });
    const out = fakeRes();
    await create(post({ name: 'Group' }), out.res);
    expect(out.statusCode).toBe(201);
    expect(db.calls).toHaveLength(2);
  });

  it.each([[{}], [{ name: '' }], [{ name: 'x'.repeat(81) }], ['nope'], [[1]]])('bad body %j → 400', async (body) => {
    const out = fakeRes();
    await create(post(body), out.res);
    expect(out.statusCode).toBe(400);
    expect(db.calls).toHaveLength(0);
  });
});

describe('POST /api/integrations/cohort/join', () => {
  it('opts the caller in', async () => {
    db.queue({ data: { id: COHORT, name: 'Group', join_code: 'ABCDEFGH', owner_id: 'advisor' }, error: null });
    const out = fakeRes();
    await join(post({ joinCode: 'abcd-efgh' }), out.res);
    expect(out.statusCode).toBe(200);
    expect(out.body).toEqual({ cohortId: COHORT, name: 'Group' });
    expect(db.calls[0].ops).toContainEqual({ op: 'eq', args: ['join_code', 'ABCDEFGH'] });
    expect(db.calls[1].ops[0].args[0]).toEqual({ cohort_id: COHORT, user_id: 'user-1', opted_in: true });
  });

  it('unknown code → 404, and nothing is written', async () => {
    const out = fakeRes();
    await join(post({ joinCode: 'ABCDEFGH' }), out.res);
    expect(out.statusCode).toBe(404);
    expect(db.calls).toHaveLength(1);
  });

  it('a code that cannot exist → 400 without a lookup', async () => {
    const out = fakeRes();
    await join(post({ joinCode: '1234' }), out.res);
    expect(out.statusCode).toBe(400);
    expect(db.calls).toHaveLength(0);
  });
});

describe('POST /api/integrations/cohort/leave', () => {
  it('deletes only the caller’s membership', async () => {
    const out = fakeRes();
    await leave(post({ cohortId: COHORT }), out.res);
    expect(out.statusCode).toBe(200);
    expect(db.calls[0].ops).toEqual([
      { op: 'delete', args: [] },
      { op: 'eq', args: ['cohort_id', COHORT] },
      { op: 'eq', args: ['user_id', 'user-1'] },
    ]);
  });

  it('a malformed id → 400', async () => {
    const out = fakeRes();
    await leave(post({ cohortId: 'cohort-1' }), out.res);
    expect(out.statusCode).toBe(400);
  });
});

// ---------- on track (memberSummary) ----------

const NOW = Date.parse('2026-11-26T19:00:00Z'); // Thu Nov 26, Edmonton; last week = Nov 16–22

const block = (id: string, start: string, done = false): PlanBlock => ({
  id,
  taskId: id,
  title: id,
  kind: 'study',
  start,
  end: new Date(Date.parse(start) + 3600_000).toISOString(),
  pinned: false,
  done,
});

function state(blocks: PlanBlock[], extra: Partial<PlannerInput> = {}): UserState {
  return {
    tier: 'free',
    upgradeIntentAt: null,
    input: { profile: { timezone: 'America/Edmonton' }, courses: [], applications: [], checkins: [], weeklyReviews: [], ...extra } as unknown as PlannerInput,
    schedule: { blocks, unplaced: [], options: [] },
    lastRebalance: null,
  };
}

const lastWeek = (n: number, done: number) =>
  Array.from({ length: n }, (_, i) => block(`b${i}`, `2026-11-${17 + (i % 5)}T17:00:00Z`, i < done));

describe('memberSummary (on track this week)', () => {
  it('65% or more of last week done → on track; less → not', () => {
    expect(memberSummary(state(lastWeek(20, 13)), NOW).onTrack).toBe(true); // 65%
    expect(memberSummary(state(lastWeek(20, 12)), NOW).onTrack).toBe(false); // 60%
  });

  it('counts check-in answers ("done" = 1, "partly" = ½) and ignores blocks outside last week', () => {
    const blocks = [...lastWeek(4, 2), block('this-week', '2026-11-24T17:00:00Z'), block('older', '2026-11-10T17:00:00Z')];
    const s = state(blocks, { checkins: [{ date: '2026-11-21', results: { b2: 'partly', b3: 'partly' } }] });
    expect(memberSummary(s, NOW).onTrack).toBe(true); // (1 + 1 + .5 + .5) / 4 = 75%
  });

  it('a missed deadline since last Monday → not on track', () => {
    const s = state(lastWeek(4, 4), {
      courses: [
        {
          id: 'c',
          deliverables: [{ id: 'd', courseId: 'c', title: 'Quiz', type: 'quiz', due: '2026-11-20T06:59:00Z', weightPct: 5, status: 'scheduled' }],
        },
      ] as unknown as PlannerInput['courses'],
    });
    expect(memberSummary(s, NOW).onTrack).toBe(false);
  });

  it('a week with nothing planned counts as done; red weeks come from the workload model', () => {
    expect(memberSummary(state([]), NOW)).toEqual({ onTrack: true, crunchWeeks: ['2026-11-30'] });
  });
});

// ---------- stats ----------

describe('GET /api/integrations/cohort/:id/stats', () => {
  const get = (id = COHORT) => fakeReq({ method: 'GET', headers: AUTH, query: { id } });
  const cohort = (owner = 'user-1') => ({ data: { id: COHORT, name: 'G', join_code: 'ABCDEFGH', owner_id: owner }, error: null });
  const members = (n: number, done: number) => {
    const ids = Array.from({ length: n }, (_, i) => ({ user_id: `student-${i}` }));
    const states = ids.map(({ user_id }, i) => ({
      user_id,
      updated_at: 'x',
      state: { ...state(lastWeek(4, i < done ? 4 : 0)), input: { ...state([]).input, courses: [{ id: 'SECRET-COURSE', deliverables: [] }] } },
    }));
    return [{ data: ids, error: null }, { data: states, error: null }];
  };

  it('owner gets only group numbers: 12 members, 9 on track → 75%', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    db.queue(cohort(), ...members(12, 9));
    const out = fakeRes();
    await stats(get(), out.res);
    expect(out.statusCode).toBe(200);
    expect(out.body).toEqual({ cohortId: COHORT, members: 12, onTrackPct: 75, crunchWeeks: ['2026-11-30'] });
    const text = JSON.stringify(out.body);
    expect(text).not.toContain('student-');
    expect(text).not.toContain('SECRET');
  });

  it('under 10 members → count only, even if the aggregate returned numbers', async () => {
    playbooks.cohortStats.mockReturnValue({ cohortId: COHORT, members: 3, onTrackPct: 100, crunchWeeks: ['2026-11-30'], extra: 'leak' });
    db.queue(cohort(), ...members(3, 3));
    const out = fakeRes();
    await stats(get(), out.res);
    expect(out.body).toEqual({ cohortId: COHORT, members: 3, onTrackPct: null, crunchWeeks: [] });
  });

  it('someone else’s, unknown or malformed cohort → 404', async () => {
    db.queue(cohort('advisor-2'));
    let out = fakeRes();
    await stats(get(), out.res);
    expect(out.statusCode).toBe(404);

    out = fakeRes();
    await stats(get(), out.res); // queue empty → no row
    expect(out.statusCode).toBe(404);

    const calls = db.calls.length;
    out = fakeRes();
    await stats(get('cohort-1'), out.res);
    expect(out.statusCode).toBe(404);
    expect(db.calls).toHaveLength(calls);
  });

  it('aggregate not built yet → 501', async () => {
    playbooks.cohortStats.mockImplementation(() => {
      throw new Error('not implemented: cohortStats');
    });
    db.queue(cohort(), ...members(10, 10));
    const out = fakeRes();
    await stats(get(), out.res);
    expect(out.statusCode).toBe(501);
  });
});
