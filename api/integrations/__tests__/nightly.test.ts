// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlannerInput, UserState, WeekLoad } from '../../../src/types/index.js';
import { __setDbForTests } from '../_lib/db.js';
import nightly, { NIGHTLY_PAGE } from '../_routes/nightly.js';
import { fakeReq, fakeRes, fakeSupabase } from './_fakes.js';

const { send, loads } = vi.hoisted(() => ({
  send: vi.fn(),
  loads: vi.fn(),
}));
vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(function () {
    return { emails: { send } };
  }),
}));
// Real planNotifications; only the week-load maths is stubbed so each test controls the weeks.
vi.mock('../../../src/logic/index.js', () => ({ computeWeeklyLoad: loads }));

const SECRET = 'cron-secret-value';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const STAMP = '2026-11-26T08:00:00.000Z';

const week = (weekStart: string, status: WeekLoad['status']): WeekLoad => ({
  weekStart,
  weekNumber: 15,
  capacityH: 20,
  demandH: 30,
  load: 1.5,
  status,
  confidence: 'estimated',
  sameDayFlags: [],
  offCampusH: 12,
  overWorkCap: false,
  topItems: ['FNCE 341 Final'],
});

function stateFor(email: boolean, prevWeeks?: WeekLoad[]): UserState & { prevWeeks?: WeekLoad[] } {
  const input = {
    semesterStart: '2026-09-07',
    semesterEnd: '2026-12-18',
    courses: [],
    checkins: [{ date: '2026-11-25', results: {} }],
    profile: {
      timezone: 'America/Edmonton',
      notifications: { email, crunch: true, deadlines: true, weeklyReview: true },
    },
  } as unknown as PlannerInput;
  return { tier: 'free', upgradeIntentAt: null, input, schedule: null, lastRebalance: null, ...(prevWeeks ? { prevWeeks } : {}) };
}

const cronReq = (secret = SECRET) => fakeReq({ headers: { authorization: `Bearer ${secret}` } });

let db: ReturnType<typeof fakeSupabase>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-26T18:00:00Z')); // Thu Nov 26 in Edmonton
  vi.stubEnv('CRON_SECRET', SECRET);
  vi.stubEnv('APP_URL', 'https://juggle.example');
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('EMAIL_FROM', 'Juggle <hello@juggle.example>');
  db = fakeSupabase();
  db.setEmail(A, 'priya@example.com');
  db.setEmail(B, 'sam@example.com');
  __setDbForTests(db.client);
  send.mockReset().mockResolvedValue({ data: { id: 'em_1' }, error: null });
  loads.mockReset().mockReturnValue([week('2026-12-07', 'amber'), week('2026-12-14', 'red')]);
});
afterEach(() => {
  __setDbForTests(null);
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const userRow = (id: string, state: unknown) => ({ user_id: id, state, updated_at: STAMP });

describe('GET /api/integrations/nightly', () => {
  it('rejects calls without the cron secret', async () => {
    for (const req of [fakeReq(), cronReq('wrong-secret-valu')]) {
      const out = fakeRes();
      await nightly(req, out.res);
      expect(out.statusCode).toBe(401);
    }
    expect(send).not.toHaveBeenCalled();
  });

  it('allows GET only (Vercel cron)', async () => {
    const out = fakeRes();
    await nightly(fakeReq({ method: 'POST', headers: { authorization: `Bearer ${SECRET}` } }), out.res);
    expect(out.statusCode).toBe(405);
    expect(out.headers.allow).toBe('GET');
    expect(send).not.toHaveBeenCalled();
  });

  it('skips users with email off and touches nothing for them', async () => {
    db.queue({ data: [userRow(A, stateFor(false))], error: null });
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: 1, emailed: 0, skipped: 1, failed: 0 });
    expect(send).not.toHaveBeenCalled();
    expect(db.calls.map((c) => c.table)).toEqual(['user_state']);
  });

  it('sends a newly red week once, logs its key and stores prevWeeks', async () => {
    db.queue(
      { data: [userRow(A, stateFor(true))], error: null }, // listUserStatePage
      { data: [], error: null }, // getSentKeysFor (one query for the page)
      { data: null, error: null }, // logNotification
      { data: [{ user_id: A }], error: null }, // updateUserStateIfUnchanged
    );
    const out = fakeRes();
    await nightly(cronReq(), out.res);

    expect(out.statusCode).toBe(200);
    expect(out.body).toEqual({ users: 1, emailed: 1, skipped: 0, failed: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    const [payload, opts] = send.mock.calls[0];
    expect(payload.to).toBe('priya@example.com');
    expect(payload.subject).toMatch(/week 15 looks overloaded/);
    expect(payload.text).toContain('Unsubscribe: https://juggle.example/api/integrations/unsubscribe?token=');
    expect(payload.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(opts.idempotencyKey).toMatch(/^[0-9a-f]{64}$/);

    const log = db.calls[2];
    expect(log.table).toBe('notification_log');
    expect(log.ops[0]).toEqual({
      op: 'upsert',
      args: [{ user_id: A, key: 'crunch:2026-12-14' }, { onConflict: 'user_id,key', ignoreDuplicates: true }],
    });

    const save = db.calls[3];
    expect(save.table).toBe('user_state');
    const update = save.ops.find((o) => o.op === 'update')!.args[0] as { state: { prevWeeks: WeekLoad[] } };
    expect(update.state.prevWeeks.map((w) => w.weekStart)).toEqual(['2026-12-07', '2026-12-14']);
    expect(save.ops.filter((o) => o.op === 'eq').map((o) => o.args)).toEqual([
      ['user_id', A],
      ['updated_at', STAMP],
    ]);
  });

  it('is idempotent: a second run with the key logged sends nothing', async () => {
    db.queue(
      { data: [userRow(A, stateFor(true))], error: null },
      { data: [{ user_id: A, key: 'crunch:2026-12-14' }], error: null },
      { data: [{ user_id: A }], error: null },
    );
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: 1, emailed: 0, skipped: 0, failed: 0 });
    expect(send).not.toHaveBeenCalled();
    expect(db.calls.some((c) => c.ops.some((o) => o.op === 'upsert'))).toBe(false);
  });

  it('does not email a week that was already red yesterday', async () => {
    db.queue(
      { data: [userRow(A, stateFor(true, [week('2026-12-14', 'red')]))], error: null },
      { data: [], error: null },
      { data: [{ user_id: A }], error: null },
    );
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(send).not.toHaveBeenCalled();
    expect(out.body).toMatchObject({ emailed: 0, failed: 0 });
  });

  it('does not log a failed send (so it is retried) and keeps going for other users', async () => {
    send.mockResolvedValueOnce({ data: null, error: { name: 'validation_error', message: 'nope' } });
    db.queue(
      { data: [userRow(A, stateFor(true)), userRow(B, stateFor(true))], error: null },
      { data: [], error: null }, // sent keys for A and B in one query → A's send fails, nothing else for A
      { data: null, error: null }, // B: log
      { data: [{ user_id: B }], error: null }, // B: save
    );
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: 2, emailed: 1, skipped: 0, failed: 1 });
    const logs = db.calls.filter((c) => c.table === 'notification_log' && c.ops[0].op === 'upsert');
    expect(logs).toHaveLength(1);
    expect((logs[0].ops[0].args[0] as { user_id: string }).user_id).toBe(B);
  });

  it('counts a broken plan as failed without stopping the run', async () => {
    loads.mockImplementationOnce(() => {
      throw new Error('bad input for priya@example.com');
    });
    db.queue(
      { data: [userRow(A, stateFor(true)), userRow(B, stateFor(true))], error: null },
      { data: [], error: null },
      { data: null, error: null },
      { data: [{ user_id: B }], error: null },
    );
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: 2, emailed: 1, skipped: 0, failed: 1 });
  });

  it('reads sent keys once per page, not once per user', async () => {
    db.queue(
      { data: [userRow(A, stateFor(true)), userRow(B, stateFor(true))], error: null },
      { data: [{ user_id: A, key: 'crunch:2026-12-14' }, { user_id: B, key: 'crunch:2026-12-14' }], error: null },
      { data: [{ user_id: A }], error: null },
      { data: [{ user_id: B }], error: null },
    );
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: 2, emailed: 0, skipped: 0, failed: 0 });
    const keyReads = db.calls.filter((c) => c.table === 'notification_log');
    expect(keyReads).toHaveLength(1);
    expect(keyReads[0].ops.find((o) => o.op === 'in')?.args).toEqual(['user_id', [A, B]]);
  });

  it('pages through users in id order past the first page', async () => {
    const page = Array.from({ length: NIGHTLY_PAGE }, (_, i) => userRow(`u${String(i).padStart(4, '0')}`, stateFor(false)));
    db.queue({ data: page, error: null }, { data: [userRow(A, stateFor(false))], error: null });
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: NIGHTLY_PAGE + 1, emailed: 0, skipped: NIGHTLY_PAGE + 1, failed: 0 });
    const lists = db.calls.filter((c) => c.table === 'user_state');
    expect(lists).toHaveLength(2);
    expect(lists[0].ops.some((o) => o.op === 'gt')).toBe(false);
    expect(lists[1].ops.find((o) => o.op === 'gt')?.args).toEqual(['user_id', page[page.length - 1].user_id]);
  });

  it('counts a page as failed (not emailed) when its sent keys cannot be read', async () => {
    db.queue(
      { data: [userRow(A, stateFor(true)), userRow(B, stateFor(false))], error: null },
      { data: null, error: { message: 'down' } },
    );
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: 2, emailed: 0, skipped: 1, failed: 1 });
    expect(send).not.toHaveBeenCalled();
  });

  it('never logs emails, tokens or plan text', async () => {
    const logged: string[] = [];
    const spy = (...a: unknown[]) => logged.push(a.map(String).join(' '));
    const log = vi.spyOn(console, 'log').mockImplementation(spy);
    const err = vi.spyOn(console, 'error').mockImplementation(spy);
    loads.mockImplementationOnce(() => {
      throw new Error('bad input for priya@example.com');
    });
    db.queue(
      { data: [userRow(A, stateFor(true)), userRow(B, stateFor(true))], error: null },
      { data: [], error: null },
      { data: null, error: null },
      { data: [{ user_id: B }], error: null },
    );
    await nightly(cronReq(), fakeRes().res);
    log.mockRestore();
    err.mockRestore();
    const all = logged.join('\n');
    expect(all).not.toMatch(/@example\.com|token=|FNCE|overloaded|re_test/);
    expect(all).toContain('nightly: users=2');
  });
});
