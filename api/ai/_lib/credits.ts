// Who may use the AI, and what it costs them. Free accounts and the demo may not use it at all; paid plans
// spend credits (src/logic/credits.ts); a developer account spends nothing. Everything is decided here, from
// rows only the server can write: `subscriptions` (by Stripe's webhook) and `usage_counters`:
//   kind 'plan'    period 'now'          count = the plan's price (5, 10 or 15)
//   kind 'cycle'   period 'now'          count = the day the subscription began (days since 1970)
//   kind 'credits' period '<cycle day>'  count = credits used in that month
//   kind 'dev'     period 'now'          count = what a developer account looks at the app as (DEV_VIEWS)
// If the database can't be reached nothing is spent and the AI stays off: it costs money.
import type { VercelRequest } from '@vercel/node';
import { DateTime } from 'luxon';
import { AI_USES, hasVoice, OPEN, PAID_PLANS, PLANS, type Access, type AiUse, type Plan, type PlanStatus } from '../../../src/logic/credits.js';
import type { Caller } from './auth.js';
import { getDb, getTier } from './db.js';
import { logError } from './http.js';
import { MESSAGES } from './messages.js';
import { demoCallAllowed } from './rateLimit.js';
import { CALGARY_ZONE } from './time.js';

const NOW = 'now';
/** A developer account's views; the row's count is the place in this list, from 1. */
export const DEV_VIEWS: Access[] = ['dev', 'free', ...PAID_PLANS];

interface Row {
  kind: string;
  period: string;
  count: number;
}

export async function readRows(userId: string): Promise<Row[]> {
  const db = await getDb();
  const { data, error } = await db.from('usage_counters').select('kind, period, count').eq('user_id', userId).in('kind', ['plan', 'cycle', 'credits', 'dev']);
  if (error) throw new Error('usage_counters');
  return (data ?? []) as Row[];
}

/** The month that holds today for a subscription that began on `startDay` (the calendar month without one). */
export function cycleOf(startDay: number | undefined, now: DateTime): { start: string; next: string } {
  const today = now.setZone(CALGARY_ZONE).startOf('day');
  const begin = startDay === undefined ? today.startOf('month') : DateTime.fromISO(DateTime.fromSeconds(startDay * 86_400, { zone: 'utc' }).toISODate() ?? '', { zone: CALGARY_ZONE });
  let n = Math.max(0, Math.floor(today.diff(begin, 'months').months));
  // Months are added to the first day, so the 31st comes back after a short month.
  while (begin.plus({ months: n + 1 }) <= today) n++;
  while (n > 0 && begin.plus({ months: n }) > today) n--;
  return { start: begin.plus({ months: n }).toISODate() ?? '', next: begin.plus({ months: n + 1 }).toISODate() ?? '' };
}

export function planFrom(tier: string, rows: Row[]): { access: Access; dev: boolean } {
  const count = (kind: string) => rows.find((r) => r.kind === kind && r.period === NOW)?.count;
  const dev = count('dev');
  if (dev) return { access: DEV_VIEWS[dev - 1] ?? 'dev', dev: true };
  if (tier === 'licensed') return { access: 'max', dev: false };
  if (tier !== 'pro') return { access: 'free', dev: false };
  return { access: PAID_PLANS.find((p) => PLANS[p].price === count('plan')) ?? 'starter', dev: false };
}

/** The student's plan and what is left of it. */
export async function planStatus(userId: string, now: DateTime = DateTime.now()): Promise<PlanStatus & { period: string; spent: number }> {
  const [tier, rows] = await Promise.all([getTier(userId), readRows(userId)]);
  const { access, dev } = planFrom(tier, rows);
  const cycle = cycleOf(rows.find((r) => r.kind === 'cycle' && r.period === NOW)?.count, now);
  const used = rows.find((r) => r.kind === 'credits' && r.period === cycle.start)?.count ?? 0;
  const paid = access !== 'free' && access !== 'dev';
  return { plan: access, credits: access === 'dev' ? null : paid ? PLANS[access].credits : 0, used: paid ? used : 0, renewsOn: paid ? cycle.next : null, dev, period: cycle.start, spent: used };
}

/** Moves a counter from `from` to `to` only if nobody else moved it meanwhile. */
async function swap(userId: string, period: string, from: number, to: number): Promise<boolean> {
  const db = await getDb();
  if (from === 0) {
    const { error } = await db.from('usage_counters').insert({ user_id: userId, period, kind: 'credits', count: to });
    if (!error) return true;
    if (error.code !== '23505') throw new Error('usage_counters');
  }
  const { data, error } = await db.from('usage_counters').update({ count: to }).eq('user_id', userId).eq('period', period).eq('kind', 'credits').eq('count', from).select('count');
  if (error) throw new Error('usage_counters');
  return (data ?? []).length === 1;
}

const TRIES = 6;

export type Charge = { ok: true; refund: () => Promise<void> } | { ok: false; reason: 'plan' | 'voice' | 'credits' | 'down'; status: 402 | 503; message: string };
const FREE: Charge = { ok: true, refund: async () => {} };
const no = (reason: 'plan' | 'voice' | 'credits' | 'down'): Charge => ({ ok: false, reason, status: reason === 'down' ? 503 : 402, message: reason === 'plan' ? MESSAGES.aiNeedsPlan : reason === 'voice' ? MESSAGES.aiNeedsVoicePlan : reason === 'credits' ? MESSAGES.aiNoCredits : MESSAGES.aiDown });

/**
 * Takes the credits for one use before it runs. `refund` gives them back when the AI didn't deliver.
 * `req` is for the demo, which has no account: while OPEN, it is limited by IP instead.
 */
export async function charge(caller: Caller | null, use: AiUse, now: DateTime = DateTime.now(), req?: VercelRequest): Promise<Charge> {
  if (!caller) return !OPEN.everyone ? no('plan') : req && demoCallAllowed(req) ? FREE : no('down');
  const cost = AI_USES[use].credits;
  try {
    for (let i = 0; i < TRIES; i++) {
      const s = await planStatus(caller.userId, now);
      if (s.plan === 'dev') return FREE;
      const open = OPEN.everyone && s.plan !== 'max';
      if (s.plan === 'free' && !open) return no('plan');
      if (use === 'voice' && !open && !hasVoice(s.plan)) return no('voice');
      if (s.spent + cost > (open ? PLANS.max.credits : (s.credits ?? 0))) return no('credits');
      if (await swap(caller.userId, s.period, s.spent, s.spent + cost)) return { ok: true, refund: () => refund(caller.userId, s.period, cost) };
    }
  } catch (err) {
    logError('credits', err);
  }
  return no('down');
}

async function refund(userId: string, period: string, cost: number): Promise<void> {
  try {
    for (let i = 0; i < TRIES; i++) {
      const used = (await readRows(userId)).find((r) => r.kind === 'credits' && r.period === period)?.count ?? 0;
      if (used === 0 || (await swap(userId, period, used, Math.max(0, used - cost)))) return;
    }
  } catch (err) {
    logError('credits', err);
  }
}

async function put(userId: string, kind: string, period: string, count: number): Promise<void> {
  const db = await getDb();
  const { error } = await db.from('usage_counters').upsert({ user_id: userId, kind, period, count });
  if (error) throw new Error('usage_counters');
}

/** Stripe says which plan was bought, and when it began (its monthly credits follow that day). */
export async function setPaidPlan(userId: string, price: number, beganAtSeconds: number): Promise<void> {
  await put(userId, 'plan', NOW, price);
  const day = DateTime.fromSeconds(beganAtSeconds).setZone(CALGARY_ZONE).toISODate() ?? '';
  await put(userId, 'cycle', NOW, Math.round(DateTime.fromISO(day, { zone: 'utc' }).toSeconds() / 86_400));
}

/** Developer accounts: the view, or null to stop being one. */
export async function setDevView(userId: string, view: Access | null): Promise<void> {
  if (view) return put(userId, 'dev', NOW, DEV_VIEWS.indexOf(view) + 1);
  const db = await getDb();
  const { error } = await db.from('usage_counters').delete().eq('user_id', userId).eq('kind', 'dev');
  if (error) throw new Error('usage_counters');
}

export async function resetCredits(userId: string): Promise<void> {
  const db = await getDb();
  const { error } = await db.from('usage_counters').delete().eq('user_id', userId).eq('kind', 'credits');
  if (error) throw new Error('usage_counters');
}

export type { Plan };
