// POST /api/integrations/stripe/checkout { plan: 'starter' | 'plus' | 'max' } → { url } (FR-23).
// Creates a Stripe Checkout session in TEST MODE ONLY. The webhook sets the plan.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { PLANS } from '../../../../src/logic/credits.js';
import { requireUser } from '../../_lib/auth.js';
import { getSubscription, getUserEmail } from '../../_lib/db.js';
import { allowMethods, handleError, HttpError, parseBody, requireEnv, sendJson } from '../../_lib/http.js';
import { getStripe } from '../../_lib/stripe.js';

const Body = z.object({ plan: z.enum(['starter', 'plus', 'max']) });

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    const { plan } = parseBody(req.body, Body, 'Choose a plan: "starter", "plus" or "max".');
    if (!process.env.STRIPE_SECRET_KEY) throw new HttpError(503, "Payments aren't switched on yet. Nothing was charged.");
    const stripe = getStripe(); // refuses a live key before any Stripe call
    const appUrl = requireEnv('APP_URL').replace(/\/+$/, '');

    const existing = await getSubscription(userId);
    // A second subscription would charge twice: plans are changed on Stripe's own page (stripe/portal).
    if (existing?.tier === 'pro') throw new HttpError(409, 'You already have a plan. Use Manage plan to change it.');
    if (existing?.tier === 'licensed') throw new HttpError(409, 'Your career centre already covers your plan.');
    const customer = existing?.stripe_customer_id ?? undefined;
    const email = customer ? null : await getUserEmail(userId);
    const { name, price, credits } = PLANS[plan];

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'cad',
            unit_amount: price * 100,
            recurring: { interval: 'month' },
            product_data: { name: `Juggle ${name}`, description: `${credits} AI credits a month` },
          },
        },
      ],
      client_reference_id: userId,
      metadata: { user_id: userId, plan },
      subscription_data: { metadata: { user_id: userId, plan } },
      ...(customer ? { customer } : email ? { customer_email: email } : {}),
      success_url: `${appUrl}/pricing?checkout=success`,
      cancel_url: `${appUrl}/pricing?checkout=cancelled`,
    });
    if (!session.url) throw new HttpError(502, 'Checkout is not available right now.');
    sendJson(res, 200, { url: session.url });
  } catch (err) {
    handleError(res, err);
  }
}
