// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlannerInput, UserState } from '../../../src/types/index.js';
import { __setDbForTests } from '../_lib/db.js';
import { unsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken } from '../_lib/unsubscribe.js';
import unsubscribe from '../_routes/unsubscribe.js';
import { fakeReq, fakeRes, fakeSupabase } from './_fakes.js';

const A = '11111111-1111-4111-8111-111111111111';
const STAMP = '2026-11-26T08:00:00.000Z';

const state = (email: boolean): UserState => ({
  tier: 'free',
  upgradeIntentAt: null,
  input: {
    profile: { timezone: 'America/Edmonton', notifications: { email, crunch: true, deadlines: true, weeklyReview: false } },
  } as unknown as PlannerInput,
  schedule: null,
  lastRebalance: null,
});

let db: ReturnType<typeof fakeSupabase>;

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'cron-secret-value');
  vi.stubEnv('APP_URL', 'https://juggle.example/');
  db = fakeSupabase();
  __setDbForTests(db.client);
});
afterEach(() => {
  __setDbForTests(null);
  vi.unstubAllEnvs();
});

describe('unsubscribe tokens', () => {
  it('round-trips and rejects tampering', () => {
    const t = unsubscribeToken(A);
    expect(verifyUnsubscribeToken(t)).toBe(A);
    expect(verifyUnsubscribeToken(t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A'))).toBeNull();
    expect(verifyUnsubscribeToken(`22222222-2222-4222-8222-222222222222.${t.split('.')[1]}`)).toBeNull();
    for (const bad of [undefined, '', 'abc', `${A}.`, 'not-a-uuid.sig', 42]) expect(verifyUnsubscribeToken(bad)).toBeNull();
  });

  it('changes when CRON_SECRET changes', () => {
    const t = unsubscribeToken(A);
    vi.stubEnv('CRON_SECRET', 'another-secret');
    expect(verifyUnsubscribeToken(t)).toBeNull();
  });

  it('builds the link from APP_URL', () => {
    expect(unsubscribeUrl(A)).toBe(
      `https://juggle.example/api/integrations/unsubscribe?token=${encodeURIComponent(unsubscribeToken(A))}`,
    );
  });
});

describe('GET|POST /api/integrations/unsubscribe', () => {
  it('turns email off and shows a calm confirmation', async () => {
    db.queue(
      { data: { user_id: A, state: state(true), updated_at: STAMP }, error: null },
      { data: [{ user_id: A }], error: null },
    );
    const out = fakeRes();
    await unsubscribe(fakeReq({ query: { token: unsubscribeToken(A) } }), out.res);
    expect(out.statusCode).toBe(200);
    expect(out.headers['content-type']).toMatch(/text\/html/);
    expect(out.headers['cache-control']).toBe('no-store');
    expect(String(out.body)).toContain("You're unsubscribed");

    const update = db.calls[1].ops.find((o) => o.op === 'update')!.args[0] as { state: UserState };
    expect(update.state.input.profile.notifications).toEqual({ email: false, crunch: true, deadlines: true, weeklyReview: false });
  });

  it('retries once if the student saved at the same moment', async () => {
    db.queue(
      { data: { user_id: A, state: state(true), updated_at: STAMP }, error: null },
      { data: [], error: null }, // stale → no row updated
      { data: { user_id: A, state: state(true), updated_at: '2026-11-26T08:00:01.000Z' }, error: null },
      { data: [{ user_id: A }], error: null },
    );
    const out = fakeRes();
    await unsubscribe(fakeReq({ query: { token: unsubscribeToken(A) } }), out.res);
    expect(out.statusCode).toBe(200);
    expect(db.calls).toHaveLength(4);
  });

  it('is safe to repeat (already off → no write)', async () => {
    db.queue({ data: { user_id: A, state: state(false), updated_at: STAMP }, error: null });
    const out = fakeRes();
    await unsubscribe(fakeReq({ query: { token: unsubscribeToken(A) } }), out.res);
    expect(out.statusCode).toBe(200);
    expect(db.calls).toHaveLength(1);
  });

  it('supports one-click POST from mail apps', async () => {
    db.queue(
      { data: { user_id: A, state: state(true), updated_at: STAMP }, error: null },
      { data: [{ user_id: A }], error: null },
    );
    const out = fakeRes();
    await unsubscribe(fakeReq({ method: 'POST', query: { token: unsubscribeToken(A) } }), out.res);
    expect(out.statusCode).toBe(200);
    expect(db.calls).toHaveLength(2);
  });

  it('404s a bad token without touching the database', async () => {
    const out = fakeRes();
    await unsubscribe(fakeReq({ query: { token: `${A}.forged` } }), out.res);
    expect(out.statusCode).toBe(404);
    expect(db.calls).toHaveLength(0);
  });

  it('405s other methods', async () => {
    const out = fakeRes();
    await unsubscribe(fakeReq({ method: 'DELETE' }), out.res);
    expect(out.statusCode).toBe(405);
  });
});
