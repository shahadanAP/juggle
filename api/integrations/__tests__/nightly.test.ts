// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlannerInput, UserState, WeekLoad } from '../../../src/types/index.js';
import { __setDbForTests } from '../_lib/db.js';
import nightly, { NIGHTLY_PAGE } from '../_routes/nightly.js';
import { fakeReq, fakeRes, fakeSupabase, type Call } from './_fakes.js';

const { batchSend, loads } = vi.hoisted(() => ({
  batchSend: vi.fn(),
  loads: vi.fn(),
}));
vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(function () {
    return { emails: { send: vi.fn() }, batch: { send: batchSend } };
  }),
}));
// Real planNotifications; only the week-load maths is stubbed so each test controls the weeks.
vi.mock('../../../src/logic/index.js', () => ({ computeWeeklyLoad: loads }));

const SECRET = 'cron-secret-value';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const STAMP = '2026-11-26T08:00:00.000Z';
const MISSING_TABLE = { data: null, error: { code: 'PGRST205', message: 'not found' } };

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
const WEEKS = [week('2026-12-07', 'amber'), week('2026-12-14', 'red')];

function inputFor(email: boolean): PlannerInput {
  return {
    semesterStart: '2026-09-07',
    semesterEnd: '2026-12-18',
    courses: [],
    checkins: [{ date: '2026-11-25', results: {} }],
    profile: {
      timezone: 'America/Edmonton',
      notifications: { email, crunch: true, deadlines: true, weeklyReview: true },
    },
  } as unknown as PlannerInput;
}

function stateFor(email: boolean, prevWeeks?: WeekLoad[]): UserState & { prevWeeks?: WeekLoad[] } {
  return { tier: 'free', upgradeIntentAt: null, input: inputFor(email), schedule: null, lastRebalance: null, ...(prevWeeks ? { prevWeeks } : {}) };
}

const cronReq = (secret = SECRET) => fakeReq({ headers: { authorization: `Bearer ${secret}` } });
const userRow = (id: string, state: unknown) => ({ user_id: id, state, updated_at: STAMP });

/** Every email Resend was asked to send, across batch calls. */
const sentEmails = () => batchSend.mock.calls.flatMap((c) => c[0] as { to: string; subject: string; text: string; headers: Record<string, string> }[]);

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
  batchSend.mockReset().mockImplementation(async (emails: unknown[]) => ({ data: { data: emails.map((_, i) => ({ id: `em_${i}` })) }, error: null }));
  loads.mockReset().mockReturnValue(WEEKS);
});
afterEach(() => {
  __setDbForTests(null);
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('GET /api/integrations/nightly', () => {
  it('rejects calls without the cron secret', async () => {
    for (const req of [fakeReq(), cronReq('wrong-secret-valu')]) {
      const out = fakeRes();
      await nightly(req, out.res);
      expect(out.statusCode).toBe(401);
    }
    expect(batchSend).not.toHaveBeenCalled();
  });

  it('allows GET only (Vercel cron)', async () => {
    const out = fakeRes();
    await nightly(fakeReq({ method: 'POST', headers: { authorization: `Bearer ${SECRET}` } }), out.res);
    expect(out.statusCode).toBe(405);
    expect(out.headers.allow).toBe('GET');
    expect(batchSend).not.toHaveBeenCalled();
  });
});

// Before the "Cost pass" SQL is applied: no SQL function, no nightly tables. The old full read.
describe('nightly without the migration (fallback)', () => {
  beforeEach(() => db.respond('nightly_runs', () => MISSING_TABLE));
  const tables = () => db.calls.map((c) => c.table).filter((t) => t !== 'nightly_runs' && !t.startsWith('rpc:'));

  it('skips users with email off and touches nothing for them', async () => {
    db.queue({ data: [userRow(A, stateFor(false))], error: null });
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: 1, emailed: 0, skipped: 1, failed: 0, done: true });
    expect(batchSend).not.toHaveBeenCalled();
    expect(tables()).toEqual(['user_state']);
  });

  it('sends a newly red week once, logs its key and stores prevWeeks', async () => {
    db.queue(
      { data: [userRow(A, stateFor(true))], error: null }, // listUserStatePage
      { data: [], error: null }, // getSentKeysFor (one query for the page)
      { data: null, error: null }, // logNotifications
      { data: [{ user_id: A }], error: null }, // updateUserStateIfUnchanged
    );
    const out = fakeRes();
    await nightly(cronReq(), out.res);

    expect(out.statusCode).toBe(200);
    expect(out.body).toEqual({ users: 1, emailed: 1, skipped: 0, failed: 0, done: true });
    expect(batchSend).toHaveBeenCalledTimes(1);
    const [payload] = sentEmails();
    expect(payload.to).toBe('priya@example.com');
    expect(payload.subject).toMatch(/week 15 looks overloaded/);
    expect(payload.text).toContain('Unsubscribe: https://juggle.example/api/integrations/unsubscribe?token=');
    expect(payload.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(batchSend.mock.calls[0][1]).toMatchObject({ idempotencyKey: expect.stringMatching(/^[0-9a-f]{64}$/), batchValidation: 'permissive' });

    const log = db.calls.find((c) => c.table === 'notification_log' && c.ops[0].op === 'upsert')!;
    expect(log.ops[0]).toEqual({
      op: 'upsert',
      args: [[{ user_id: A, key: 'crunch:2026-12-14' }], { onConflict: 'user_id,key', ignoreDuplicates: true }],
    });

    const save = db.calls.find((c) => c.table === 'user_state' && c.ops[0].op === 'update')!;
    const update = save.ops[0].args[0] as { state: { prevWeeks: WeekLoad[] } };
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
    expect(out.body).toEqual({ users: 1, emailed: 0, skipped: 0, failed: 0, done: true });
    expect(batchSend).not.toHaveBeenCalled();
    expect(db.calls.some((c) => c.table === 'notification_log' && c.ops[0].op === 'upsert')).toBe(false);
  });

  it('does not rewrite a plan whose week loads did not change', async () => {
    // Same weeks as yesterday (jsonb hands keys back in its own order).
    const stored = WEEKS.map((w) => Object.fromEntries(Object.entries(w).reverse()) as unknown as WeekLoad);
    db.queue({ data: [userRow(A, stateFor(true, stored))], error: null }, { data: [{ user_id: A, key: 'crunch:2026-12-14' }], error: null });
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toMatchObject({ emailed: 0, failed: 0 });
    expect(db.calls.some((c) => c.table === 'user_state' && c.ops[0].op === 'update')).toBe(false);
  });

  it('does not email a week that was already red yesterday', async () => {
    db.queue(
      { data: [userRow(A, stateFor(true, [week('2026-12-14', 'red')]))], error: null },
      { data: [], error: null },
      { data: [{ user_id: A }], error: null },
    );
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(batchSend).not.toHaveBeenCalled();
    expect(out.body).toMatchObject({ emailed: 0, failed: 0 });
  });

  it('does not log a rejected email (so it is retried) and keeps going for other users', async () => {
    batchSend.mockImplementationOnce(async (emails: unknown[]) => ({
      data: { data: emails.slice(1).map((_, i) => ({ id: `em_${i}` })), errors: [{ index: 0, message: 'bad address' }] },
      error: null,
    }));
    db.queue(
      { data: [userRow(A, stateFor(true)), userRow(B, stateFor(true))], error: null },
      { data: [], error: null }, // sent keys for A and B in one query
      { data: null, error: null }, // log (B only)
      { data: [{ user_id: B }], error: null }, // B: save
    );
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: 2, emailed: 1, skipped: 0, failed: 1, done: true });
    expect(batchSend).toHaveBeenCalledTimes(1); // both emails in one call
    const log = db.calls.find((c) => c.table === 'notification_log' && c.ops[0].op === 'upsert')!;
    expect(log.ops[0].args[0]).toEqual([{ user_id: B, key: 'crunch:2026-12-14' }]);
    const saves = db.calls.filter((c) => c.table === 'user_state' && c.ops[0].op === 'update');
    expect(saves).toHaveLength(1); // A's loads are not stored, so tomorrow still sees the week as new
  });

  it('a whole batch failing fails only those users', async () => {
    batchSend.mockResolvedValueOnce({ data: null, error: { name: 'rate_limit_exceeded', message: 'slow down' } });
    db.queue({ data: [userRow(A, stateFor(true))], error: null }, { data: [], error: null });
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: 1, emailed: 0, skipped: 0, failed: 1, done: true });
    expect(db.calls.some((c) => c.table === 'notification_log' && c.ops[0].op === 'upsert')).toBe(false);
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
    expect(out.body).toEqual({ users: 2, emailed: 1, skipped: 0, failed: 1, done: true });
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
    expect(out.body).toEqual({ users: 2, emailed: 0, skipped: 0, failed: 0, done: true });
    const keyReads = db.calls.filter((c) => c.table === 'notification_log');
    expect(keyReads).toHaveLength(1);
    expect(keyReads[0].ops.find((o) => o.op === 'in')?.args).toEqual(['user_id', [A, B]]);
  });

  it('pages through users in id order past the first page', async () => {
    const page = Array.from({ length: NIGHTLY_PAGE }, (_, i) => userRow(`u${String(i).padStart(4, '0')}`, stateFor(false)));
    db.queue({ data: page, error: null }, { data: [userRow(A, stateFor(false))], error: null });
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: NIGHTLY_PAGE + 1, emailed: 0, skipped: NIGHTLY_PAGE + 1, failed: 0, done: true });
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
    expect(out.body).toEqual({ users: 2, emailed: 0, skipped: 1, failed: 1, done: true });
    expect(batchSend).not.toHaveBeenCalled();
  });

  it('stops starting pages at its time budget and says the run is not done', async () => {
    vi.stubEnv('NIGHTLY_BUDGET_SECONDS', '0.000001');
    const page = Array.from({ length: NIGHTLY_PAGE }, (_, i) => userRow(`u${String(i).padStart(4, '0')}`, stateFor(false)));
    db.queue({ data: page, error: null });
    vi.setSystemTime(new Date('2026-11-26T18:00:00Z'));
    const out = fakeRes();
    const run = nightly(cronReq(), out.res);
    vi.setSystemTime(new Date('2026-11-26T18:00:01Z')); // time passes during the first page
    await run;
    expect(out.body).toMatchObject({ users: NIGHTLY_PAGE, done: false });
    expect(db.calls.filter((c) => c.table === 'user_state')).toHaveLength(1);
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

// With the "Cost pass" SQL: the slim SQL function, nightly_state and a resumable run.
describe('nightly with the migration', () => {
  /** An in-memory nightly_runs table, so a run can be followed across ticks. */
  function runsTable() {
    const rows = new Map<string, Record<string, unknown>>();
    db.respond('nightly_runs', (call: Call) => {
      const [first] = call.ops;
      const eq = Object.fromEntries(call.ops.filter((o) => o.op === 'eq').map((o) => o.args as [string, unknown]));
      const isNull = call.ops.filter((o) => o.op === 'is').map((o) => o.args[0] as string);
      const day = eq.day as string;
      const row = rows.get(day);
      if (first.op === 'upsert') {
        const v = first.args[0] as { day: string };
        if (!rows.has(v.day)) rows.set(v.day, { day: v.day, after_id: null, done: false, lease_until: null, started_at: '2026-11-26T09:00:00.000Z' });
        return { data: null, error: null };
      }
      if (first.op === 'select') return { data: row ? { ...row } : null, error: null };
      // update: only when every filter matches (the lease check)
      const matches =
        row && Object.entries(eq).every(([k, v]) => row[k] === v) && isNull.every((k) => row[k] === null || row[k] === undefined);
      if (!matches) return { data: [], error: null };
      Object.assign(row, first.args[0] as object);
      return { data: [{ day }], error: null };
    });
    return rows;
  }

  const slimRow = (id: string, prev: WeekLoad[] | null = null) => ({ user_id: id, input: inputFor(true), prev_weeks: prev, updated_at: STAMP });

  it('reads only students with email on, stores week loads in nightly_state and never rewrites the plan', async () => {
    runsTable();
    const pages: unknown[][] = [[slimRow(A), slimRow(B, WEEKS)]];
    db.respond('rpc:nightly_email_users', () => ({ data: pages.shift() ?? [], error: null }));
    db.queue(
      { data: [], error: null }, // sent keys
      { data: null, error: null }, // log A's email
      { data: null, error: null }, // nightly_state upsert
    );
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: 2, emailed: 1, skipped: 0, failed: 0, done: true });
    expect(sentEmails().map((e) => e.to)).toEqual(['priya@example.com']); // B saw the red week yesterday
    const rpc = db.calls.find((c) => c.table === 'rpc:nightly_email_users')!;
    expect(rpc.ops[0].args[0]).toEqual({ after_id: null, page_size: NIGHTLY_PAGE });
    expect(db.calls.some((c) => c.table === 'user_state')).toBe(false); // no full read, no rewrite
    const saved = db.calls.find((c) => c.table === 'nightly_state')!;
    expect(saved.ops[0].op).toBe('upsert');
    expect((saved.ops[0].args[0] as { user_id: string }[]).map((r) => r.user_id)).toEqual([A]); // B's loads didn't change
  });

  it('a tick out of time leaves a cursor; the next tick carries on from it; later ticks do nothing', async () => {
    const rows = runsTable();
    const first = Array.from({ length: NIGHTLY_PAGE }, (_, i) => ({ ...slimRow(`u${String(i).padStart(4, '0')}`), input: inputFor(false) }));
    const calls: unknown[] = [];
    db.respond('rpc:nightly_email_users', (call) => {
      calls.push(call.ops[0].args[0]);
      return { data: calls.length === 1 ? first : [], error: null };
    });

    vi.stubEnv('NIGHTLY_BUDGET_SECONDS', '0.000001');
    const out1 = fakeRes();
    const tick1 = nightly(cronReq(), out1.res);
    vi.setSystemTime(new Date('2026-11-26T18:00:01Z'));
    await tick1;
    expect(out1.body).toMatchObject({ done: false });
    expect(rows.get('2026-11-26')).toMatchObject({ after_id: 'u0099', done: false, lease_until: null });

    vi.unstubAllEnvs();
    vi.stubEnv('CRON_SECRET', SECRET);
    vi.stubEnv('APP_URL', 'https://juggle.example');
    const out2 = fakeRes();
    await nightly(cronReq(), out2.res);
    expect(out2.body).toMatchObject({ done: true });
    expect(calls[1]).toEqual({ after_id: 'u0099', page_size: NIGHTLY_PAGE });
    expect(rows.get('2026-11-26')).toMatchObject({ done: true, lease_until: null });

    const out3 = fakeRes();
    await nightly(cronReq(), out3.res);
    expect(out3.body).toEqual({ users: 0, emailed: 0, skipped: 0, failed: 0, done: true });
    expect(calls).toHaveLength(2);
  });

  it('a tick does nothing while another one holds the run', async () => {
    const rows = runsTable();
    rows.set('2026-11-26', { day: '2026-11-26', after_id: null, done: false, lease_until: '2026-11-26T18:04:00.000Z', started_at: '2026-11-26T09:00:00.000Z' });
    db.respond('rpc:nightly_email_users', () => ({ data: [slimRow(A)], error: null }));
    const out = fakeRes();
    await nightly(cronReq(), out.res);
    expect(out.body).toEqual({ users: 0, emailed: 0, skipped: 0, failed: 0, done: false });
    expect(db.calls.some((c) => c.table.startsWith('rpc:'))).toBe(false);
  });
});
