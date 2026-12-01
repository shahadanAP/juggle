// POST /api/integrations/stripe/webhook: Stripe tells us a payment or subscription changed (FR-23).
// The signature is checked against the raw body. Paid → subscriptions.tier = 'pro'; cancelled → 'free'.
// TEST MODE ONLY: a live key is refused before anything is read or written. Safe to retry (upserts).
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type Stripe from 'stripe';
import { PAID_PLANS, PLANS, type PaidPlan } from '../../../../src/logic/credits.js';
import { setPaidPlan } from '../../../ai/_lib/credits.js';
import type { PlanTier } from '../../../../src/types/index.js';
import { getSubscription, getSubscriptionByCustomer, logEvent, patchUserState, upsertSubscription } from '../../_lib/db.js';
import { allowMethods, handleError, requireEnv, sendError, sendJson } from '../../_lib/http.js';
import { getStripe, readRawBody } from '../../_lib/stripe.js';

// Vercel: keep the body unparsed so the signature can be verified.
export const config = { api: { bodyParser: false } };

const PRO_STATUSES = new Set(['active', 'trialing']);
// Not paid for right now is not paid: the AI costs money each time.
const FREE_STATUSES = new Set(['canceled', 'unpaid', 'past_due', 'paused', 'incomplete_expired']);

const idOf = (v: string | { id: string } | null | undefined): string | null => (typeof v === 'string' ? v : (v?.id ?? null));

async function setTier(userId: string, tier: PlanTier, customerId: string | null, status: string | null): Promise<void> {
  const current = await getSubscription(userId);
  // A career-centre licence is managed by the centre, never by a student's Stripe events.
  if (current?.tier === 'licensed') return;
  await upsertSubscription({
    user_id: userId,
    tier,
    stripe_customer_id: customerId ?? current?.stripe_customer_id ?? null,
    status,
  });
  await patchUserState(userId, (state) => (state.tier === tier || state.tier === 'licensed' ? null : { ...state, tier }));
}

/** The Juggle user behind a subscription: our metadata first, then the saved customer id. */
async function userForSubscription(sub: Stripe.Subscription): Promise<string | null> {
  const fromMeta = sub.metadata?.user_id;
  if (fromMeta) return fromMeta;
  const customerId = idOf(sub.customer);
  return customerId ? ((await getSubscriptionByCustomer(customerId))?.user_id ?? null) : null;
}

async function handleEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object;
      const paid = session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
      const userId = session.client_reference_id ?? session.metadata?.user_id ?? null;
      if (!paid || !userId) return;
      const bought = PLANS[session.metadata?.plan as PaidPlan];
      if (!bought) return;
      await setPaidPlan(userId, bought.price, session.created);
      await setTier(userId, 'pro', idOf(session.customer), 'active');
      await logEvent(userId, 'upgrade_completed', { plan: session.metadata?.plan ?? null });
      return;
    }
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object;
      const userId = await userForSubscription(sub);
      if (!userId) return;
      const status = event.type === 'customer.subscription.deleted' ? 'canceled' : sub.status;
      if (PRO_STATUSES.has(status)) {
        // The price on the subscription says which plan it is now, also after a change on Stripe's page.
        const price = (sub.items?.data?.[0]?.price?.unit_amount ?? 0) / 100;
        if (!PAID_PLANS.some((p) => PLANS[p].price === price)) return;
        await setPaidPlan(userId, price, sub.billing_cycle_anchor);
        await setTier(userId, 'pro', idOf(sub.customer), status);
      }
      else if (FREE_STATUSES.has(status)) await setTier(userId, 'free', idOf(sub.customer), status);
      return;
    }
    default:
      return; // other events are acknowledged and ignored
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  try {
    const stripe = getStripe(); // refuses a live key before anything else happens
    const secret = requireEnv('STRIPE_WEBHOOK_SECRET');
    const signature = req.headers['stripe-signature'];
    if (typeof signature !== 'string' || !signature) return sendError(res, 400, 'Missing Stripe signature.');

    const raw = await readRawBody(req);
    let event: Stripe.Event;
    try {
      event = await stripe.webhooks.constructEventAsync(raw, signature, secret);
    } catch {
      return sendError(res, 400, 'Invalid signature.');
    }

    await handleEvent(event);
    sendJson(res, 200, { received: true });
  } catch (err) {
    handleError(res, err);
  }
}
