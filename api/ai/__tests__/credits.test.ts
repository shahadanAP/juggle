// @vitest-environment node
import { DateTime } from 'luxon';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OPEN, AI_USES, PLANS } from '../../../src/logic/credits.js';

type Row = { user_id: string; period: string; kind: string; count: number };
const h = vi.hoisted(() => ({ rows: [] as Row[], tier: 'free', down: false }));

/** A small usage_counters table: one row per (user, period, kind), like the real key. */
const table = () => {
  const run = (op: string, value: Partial<Row> | null) => {
    const eqs: [string, unknown][] = [];
    const kinds: string[][] = [];
    const exec = () => {
      if (h.down) return { data: null, error: { code: 'XX000' } };
      const hit = h.rows.filter((r) => eqs.every(([k, v]) => r[k as keyof Row] === v) && kinds.every((k) => k.includes(r.kind)));
      if (op === 'select') return { data: hit.map((r) => ({ ...r })), error: null };
      if (op === 'update') {
        hit.forEach((r) => Object.assign(r, value));
        return { data: hit.map((r) => ({ count: r.count })), error: null };
      }
      if (op === 'delete') h.rows = h.rows.filter((r) => !hit.includes(r));
      else {
        const row = value as Row;
        const old = h.rows.find((r) => r.user_id === row.user_id && r.period === row.period && r.kind === row.kind);
        if (old && op === 'insert') return { data: null, error: { code: '23505' } };
        if (old) old.count = row.count;
        else h.rows.push({ ...row });
      }
      return { data: null, error: null };
    };
    const q = {
      eq: (k: string, v: unknown) => (eqs.push([k, v]), q),
      in: (_: string, v: string[]) => (kinds.push(v), q),
      select: () => q,
      then: (ok: (v: unknown) => unknown) => Promise.resolve().then(exec).then(ok),
    };
    return q;
  };
  return { select: () => run('select', null), insert: (v: Row) => run('insert', v), update: (v: Partial<Row>) => run('update', v), upsert: (v: Row) => run('upsert', v), delete: () => run('delete', null) };
};
vi.mock('../_lib/db.js', async (o) => ({ ...(await o<typeof import('../_lib/db.js')>()), getDb: async () => ({ from: table }), getTier: async () => h.tier }));

import { charge, cycleOf, planStatus, setDevView, setPaidPlan } from '../_lib/credits.js';

const me = { userId: 'u1' };
const now = DateTime.fromISO('2026-10-20T12:00:00', { zone: 'America/Edmonton' });
const subscribe = async (price: number, on = '2026-10-05T12:00:00-06:00') => {
  h.tier = 'pro';
  await setPaidPlan('u1', price, DateTime.fromISO(on).toSeconds());
};
beforeEach(() => {
  h.rows = [];
  h.tier = 'free';
  h.down = false;
});

describe('AI credits', () => {
  it('refuses the demo and free accounts every AI use, voice included', async () => {
    for (const use of Object.keys(AI_USES) as (keyof typeof AI_USES)[]) {
      expect(await charge(null, use, now)).toMatchObject({ ok: false, reason: 'plan', status: 402 });
      expect(await charge(me, use, now)).toMatchObject({ ok: false, reason: 'plan', status: 402 });
    }
    expect(h.rows).toEqual([]);
  });

  it('takes credits for a use and gives them back on a refund', async () => {
    await subscribe(5);
    const paid = await charge(me, 'chat', now);
    expect((await planStatus('u1', now)).used).toBe(AI_USES.chat.credits);
    if (paid.ok) await paid.refund();
    expect((await planStatus('u1', now)).used).toBe(0);
    expect((await charge(me, 'chat', now)).ok).toBe(true);
  });

  it('never spends more than the plan has, also with many requests at once', async () => {
    await subscribe(5);
    const all = await Promise.all(Array.from({ length: 80 }, () => charge(me, 'chat', now)));
    const ok = all.filter((c) => c.ok).length;
    expect((await planStatus('u1', now)).used).toBe(ok * AI_USES.chat.credits);
    for (let i = 0; i < 80; i++) await charge(me, 'chat', now);
    expect((await planStatus('u1', now)).used).toBe(PLANS.starter.credits);
    expect(await charge(me, 'chat', now)).toMatchObject({ ok: false, reason: 'credits' });
  });

  it('starts again each month from the day the plan began', async () => {
    await subscribe(10);
    await charge(me, 'voice', now);
    expect(await planStatus('u1', now)).toMatchObject({ plan: 'plus', credits: PLANS.plus.credits, used: AI_USES.voice.credits, renewsOn: '2026-11-05' });
    expect((await planStatus('u1', now.plus({ days: 16 }))).used).toBe(0);
    const jan31 = DateTime.fromISO('2027-01-31', { zone: 'utc' }).toSeconds() / 86_400;
    expect(cycleOf(jan31, DateTime.fromISO('2027-03-01T10:00', { zone: 'America/Edmonton' }))).toEqual({ start: '2027-02-28', next: '2027-03-31' });
    expect(cycleOf(jan31, DateTime.fromISO('2027-03-31T10:00', { zone: 'America/Edmonton' })).start).toBe('2027-03-31');
  });

  it('keeps voice calls to Plus and Max, and takes nothing for a refused one', async () => {
    await subscribe(5);
    expect(await charge(me, 'voice', now)).toMatchObject({ ok: false, reason: 'voice', status: 402 });
    expect((await planStatus('u1', now)).used).toBe(0);
    expect((await charge(me, 'chat', now)).ok).toBe(true);
    await subscribe(10);
    expect((await charge(me, 'voice', now)).ok).toBe(true);
  });

  it('while open, lets free accounts use everything up to Max’s credits, and the demo a little', async () => {
    OPEN.everyone = true;
    try {
      const most = Math.floor(PLANS.max.credits / AI_USES.voice.credits);
      for (let i = 0; i < most; i++) expect((await charge(me, 'voice', now)).ok).toBe(true);
      expect(await charge(me, 'voice', now)).toMatchObject({ ok: false, reason: 'credits' });
      const req = { headers: { 'x-forwarded-for': '203.0.113.9' } } as never;
      for (let i = 0; i < 20; i++) expect((await charge(null, 'chat', now, req)).ok).toBe(true);
      expect((await charge(null, 'chat', now, req)).ok).toBe(false);
      expect((await charge(null, 'chat', now)).ok).toBe(false);
    } finally {
      OPEN.everyone = false;
    }
  });

  it('stays off when the plan can’t be checked', async () => {
    await subscribe(15);
    h.down = true;
    expect(await charge(me, 'chat', now)).toMatchObject({ ok: false, reason: 'down', status: 503 });
  });

  it('charges a developer account nothing, unless it looks at the app as a plan', async () => {
    await setDevView('u1', 'dev');
    expect((await charge(me, 'voice', now)).ok).toBe(true);
    expect(h.rows.some((r) => r.kind === 'credits')).toBe(false);
    await setDevView('u1', 'free');
    expect(await charge(me, 'chat', now)).toMatchObject({ ok: false, reason: 'plan' });
    expect((await planStatus('u1', now)).dev).toBe(true);
    await setDevView('u1', 'max');
    expect(await planStatus('u1', now)).toMatchObject({ plan: 'max', credits: PLANS.max.credits });
    await setDevView('u1', null);
    expect(await planStatus('u1', now)).toMatchObject({ plan: 'free', dev: false });
  });
});
