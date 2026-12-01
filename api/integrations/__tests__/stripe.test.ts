// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetWorld, supabaseModule, world } from '../../../tests/helpers/fakeServices.js';
import type { UserState } from '../../../src/types/index.js';
import { __setDbForTests } from '../_lib/db.js';
import { readRawBody } from '../_lib/stripe.js';
import checkout from '../_routes/stripe/checkout.js';
import webhook from '../_routes/stripe/webhook.js';
import upgradeIntent from '../_routes/upgrade-intent.js';
import { fakeReq, fakeRes } from './_fakes.js';

// A controllable Stripe: records sessions.create, and constructEventAsync returns `stripe.event`
// only when the signature is 'good'.
const stripe = vi.hoisted(() => ({
  keys: [] as string[],
  sessions: [] as Record<string, unknown>[],
  event: null as unknown,
  verified: [] as { raw: string; sig: string; secret: string }[],
}));
vi.mock('stripe', () => ({
  default: class {
    constructor(key: string) {
      stripe.keys.push(key);
    }
    checkout = {
      sessions: {
        create: async (args: Record<string, unknown>) => {
          stripe.sessions.push(args);
          return { id: 'cs_test_1', url: 'https://checkout.stripe.test/cs_test_1' };
        },
      },
    };
    webhooks = {
      constructEventAsync: async (raw: Buffer, sig: string, secret: string) => {
        stripe.verified.push({ raw: raw.toString(), sig, secret });
        if (sig !== 'good') throw new Error('No signatures found');
        return stripe.event;
      },
    };
  },
}));

// Plan and credits live in usage_counters (api/ai/_lib/credits.ts, tested there).
const setPaidPlan = vi.hoisted(() => vi.fn());
vi.mock('../../ai/_lib/credits.js', () => ({ setPaidPlan }));

const USER = { authorization: 'Bearer jwt-1' };

const state = (tier: UserState['tier'] = 'free'): UserState =>
  ({ tier, upgradeIntentAt: null, input: {}, schedule: null, lastRebalance: null }) as unknown as UserState;

beforeEach(() => {
  resetWorld();
  stripe.keys = [];
  stripe.sessions = [];
  stripe.event = null;
  stripe.verified = [];
  world.sessions.set('jwt-1', 'user-1');
  world.emails.set('user-1', 'student@example.test');
  world.tables.user_state = [{ user_id: 'user-1', state: state(), updated_at: '2026-11-26T00:00:00Z' }];
  __setDbForTests(supabaseModule.createClient() as unknown as SupabaseClient);
  const env = {
    STRIPE_SECRET_KEY: 'sk_test_123',
    STRIPE_WEBHOOK_SECRET: 'whsec_123',
    STRIPE_PRICE_YEARLY: 'price_year',
    STRIPE_PRICE_MONTHLY: 'price_month',
    APP_URL: 'https://juggle.test/',
  };
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  __setDbForTests(null);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function post(handler: (req: never, res: never) => unknown, init: Parameters<typeof fakeReq>[0]) {
  const out = fakeRes();
  await handler(fakeReq({ method: 'POST', ...init }) as never, out.res as never);
  return out;
}

const savedTier = () => (world.tables.user_state[0].state as UserState).tier;
const subs = () => world.tables.subscriptions ?? [];

describe('POST /api/integrations/upgrade-intent', () => {
  it('needs a signed-in user', async () => {
    const out = await post(upgradeIntent, {});
    expect(out.statusCode).toBe(401);
    expect(world.tables.events ?? []).toEqual([]);
  });

  it('logs upgrade_started, saves upgradeIntentAt and says the pilot is unlocked', async () => {
    const out = await post(upgradeIntent, { headers: USER });
    expect(out.statusCode).toBe(200);
    const body = out.body as { upgradeIntentAt: string; pilotUnlock: boolean; checkout: boolean };
    expect(body.pilotUnlock).toBe(true);
    expect(body.checkout).toBe(false);
    expect(Number.isNaN(Date.parse(body.upgradeIntentAt))).toBe(false);
    expect(world.tables.events).toEqual([expect.objectContaining({ user_id: 'user-1', name: 'upgrade_started' })]);
    expect((world.tables.user_state[0].state as UserState).upgradeIntentAt).toBe(body.upgradeIntentAt);
  });

  it('PILOT_UNLOCK=false → checkout: true', async () => {
    vi.stubEnv('PILOT_UNLOCK', 'false');
    const out = await post(upgradeIntent, { headers: USER });
    expect(out.body).toMatchObject({ pilotUnlock: false, checkout: true });
  });

  it('works for a user with no saved state yet', async () => {
    world.tables.user_state = [];
    const out = await post(upgradeIntent, { headers: USER });
    expect(out.statusCode).toBe(200);
    expect(world.tables.events).toHaveLength(1);
  });
});

describe('POST /api/integrations/stripe/checkout', () => {
  it.each(['sk_live_123', 'rk_live_123', 'pk_test_123'])('refuses %s and never creates a Stripe client', async (key) => {
    vi.stubEnv('STRIPE_SECRET_KEY', key);
    const out = await post(checkout, { headers: USER, body: { plan: 'starter' } });
    expect(out.statusCode).toBe(503);
    expect(stripe.keys).toEqual([]);
  });

  it.each([{}, { plan: 'weekly' }, 'not json', null])('bad body %j → 400', async (body) => {
    const out = await post(checkout, { headers: USER, body });
    expect(out.statusCode).toBe(400);
    expect(stripe.sessions).toEqual([]);
  });

  it.each([
    ['starter', 500],
    ['plus', 1000],
    ['max', 1500],
  ])('%s → a monthly subscription of %i cents tied to the user', async (plan, cents) => {
    const out = await post(checkout, { headers: USER, body: JSON.stringify({ plan }) });
    expect(out.statusCode).toBe(200);
    expect(out.body).toEqual({ url: 'https://checkout.stripe.test/cs_test_1' });
    expect(stripe.sessions[0]).toMatchObject({
      mode: 'subscription',
      line_items: [{ quantity: 1, price_data: { currency: 'cad', unit_amount: cents, recurring: { interval: 'month' } } }],
      client_reference_id: 'user-1',
      metadata: { user_id: 'user-1', plan },
      subscription_data: { metadata: { user_id: 'user-1', plan } },
      customer_email: 'student@example.test',
      success_url: 'https://juggle.test/pricing?checkout=success',
      cancel_url: 'https://juggle.test/pricing?checkout=cancelled',
    });
  });

  it('reuses an existing Stripe customer', async () => {
    world.tables.subscriptions = [{ user_id: 'user-1', tier: 'free', stripe_customer_id: 'cus_1', status: 'canceled' }];
    await post(checkout, { headers: USER, body: { plan: 'plus' } });
    expect(stripe.sessions[0]).toMatchObject({ customer: 'cus_1' });
    expect(stripe.sessions[0]).not.toHaveProperty('customer_email');
  });
});

describe('a second subscription', () => {
  it('is refused, so nobody pays twice, and missing keys say payments are off', async () => {
    world.tables.subscriptions = [{ user_id: 'user-1', tier: 'pro', stripe_customer_id: 'cus_1', status: 'active' }];
    expect((await post(checkout, { headers: USER, body: { plan: 'max' } })).statusCode).toBe(409);
    expect(stripe.sessions).toEqual([]);
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    expect((await post(checkout, { headers: USER, body: { plan: 'max' } })).statusCode).toBe(503);
  });
});

describe('POST /api/integrations/stripe/webhook', () => {
  const completed = (over: Record<string, unknown> = {}) => ({
    type: 'checkout.session.completed',
    data: { object: { client_reference_id: 'user-1', customer: 'cus_1', payment_status: 'paid', metadata: { plan: 'plus' }, created: 1_790_000_000, ...over } },
  });
  const subEvent = (type: string, status: string, metadata: Record<string, string> = { user_id: 'user-1' }) => ({
    type,
    data: { object: { customer: 'cus_1', status, metadata } },
  });
  const send = (sig = 'good', body = '{"raw":true}') => post(webhook, { headers: { 'stripe-signature': sig }, body });

  it('refuses a live key before reading anything', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_123');
    stripe.event = completed();
    const out = await send();
    expect(out.statusCode).toBe(503);
    expect(stripe.verified).toEqual([]);
    expect(subs()).toEqual([]);
  });

  it('missing signature → 400', async () => {
    const out = await post(webhook, { body: '{}' });
    expect(out.statusCode).toBe(400);
    expect(subs()).toEqual([]);
  });

  it('bad signature → 400 and nobody is upgraded', async () => {
    stripe.event = completed();
    const out = await send('bad');
    expect(out.statusCode).toBe(400);
    expect(subs()).toEqual([]);
    expect(savedTier()).toBe('free');
  });

  it('verifies the exact raw body with the webhook secret', async () => {
    stripe.event = { type: 'invoice.paid', data: { object: {} } };
    await send('good', '{"id":"evt_1",  "spacing":"kept"}');
    expect(stripe.verified).toEqual([{ raw: '{"id":"evt_1",  "spacing":"kept"}', sig: 'good', secret: 'whsec_123' }]);
  });

  it('paid checkout → pro in subscriptions and UserState, plus an upgrade_completed event; a retry changes nothing', async () => {
    stripe.event = completed();
    const out = await send();
    expect(out.statusCode).toBe(200);
    expect(subs()).toEqual([expect.objectContaining({ user_id: 'user-1', tier: 'pro', stripe_customer_id: 'cus_1', status: 'active' })]);
    expect(savedTier()).toBe('pro');
    expect(setPaidPlan).toHaveBeenCalledWith('user-1', 10, 1_790_000_000);
    expect(world.tables.events).toEqual([expect.objectContaining({ name: 'upgrade_completed', props: { plan: 'plus' } })]);

    await send();
    expect(subs()).toHaveLength(1);
    expect(savedTier()).toBe('pro');
  });

  it('an unpaid checkout upgrades nobody', async () => {
    stripe.event = completed({ payment_status: 'unpaid' });
    expect((await send()).statusCode).toBe(200);
    expect(subs()).toEqual([]);
  });

  it('subscription deleted → back to free', async () => {
    world.tables.subscriptions = [{ user_id: 'user-1', tier: 'pro', stripe_customer_id: 'cus_1', status: 'active' }];
    world.tables.user_state[0].state = state('pro');
    stripe.event = subEvent('customer.subscription.deleted', 'canceled');
    expect((await send()).statusCode).toBe(200);
    expect(subs()[0]).toMatchObject({ tier: 'free', status: 'canceled' });
    expect(savedTier()).toBe('free');
  });

  it('finds the user by customer id when metadata is missing', async () => {
    world.tables.subscriptions = [{ user_id: 'user-1', tier: 'pro', stripe_customer_id: 'cus_1', status: 'active' }];
    stripe.event = subEvent('customer.subscription.updated', 'unpaid', {});
    await send();
    expect(subs()[0]).toMatchObject({ tier: 'free', status: 'unpaid' });
  });

  it('past_due stops the paid features until the payment goes through', async () => {
    world.tables.subscriptions = [{ user_id: 'user-1', tier: 'pro', stripe_customer_id: 'cus_1', status: 'active' }];
    stripe.event = subEvent('customer.subscription.updated', 'past_due');
    await send();
    expect(subs()[0]).toMatchObject({ tier: 'free', status: 'past_due' });
  });

  it('follows a change of plan made on Stripe’s page, and ignores a price that isn’t a plan', async () => {
    const active = (unit_amount: number) => ({ type: 'customer.subscription.updated', data: { object: { customer: 'cus_1', status: 'active', metadata: { user_id: 'user-1', plan: 'starter' }, billing_cycle_anchor: 1_790_000_000, items: { data: [{ price: { unit_amount } }] } } } });
    setPaidPlan.mockClear();
    stripe.event = active(1500);
    await send();
    expect(setPaidPlan).toHaveBeenCalledWith('user-1', 15, 1_790_000_000);
    expect(subs()[0]).toMatchObject({ tier: 'pro' });
    stripe.event = active(1);
    await send();
    expect(setPaidPlan).toHaveBeenCalledTimes(1);
  });

  it('a career-centre licence is never downgraded', async () => {
    world.tables.subscriptions = [{ user_id: 'user-1', tier: 'licensed', stripe_customer_id: 'cus_1', status: null }];
    world.tables.user_state[0].state = state('licensed');
    stripe.event = subEvent('customer.subscription.deleted', 'canceled');
    await send();
    expect(subs()[0]).toMatchObject({ tier: 'licensed' });
    expect(savedTier()).toBe('licensed');
  });

  it('unknown users and other events are acknowledged with 200', async () => {
    stripe.event = subEvent('customer.subscription.deleted', 'canceled', {});
    expect((await send()).statusCode).toBe(200);
    stripe.event = { type: 'invoice.paid', data: { object: {} } };
    expect((await send()).statusCode).toBe(200);
    expect(subs()).toEqual([]);
  });
});

describe('readRawBody', () => {
  it('rejects bodies over 1 MB', async () => {
    const req = fakeReq({ method: 'POST', body: 'x'.repeat(1024 * 1024 + 1) });
    await expect(readRawBody(req)).rejects.toMatchObject({ status: 413 });
  });

  it('falls back to a string body when there is no stream', async () => {
    const req = { body: 'hello' } as never;
    expect((await readRawBody(req)).toString()).toBe('hello');
  });
});
