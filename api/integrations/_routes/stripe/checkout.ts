// POST /api/integrations/stripe/checkout { plan: 'yearly' | 'monthly' } → { url } (FR-23).
// Creates a Stripe Checkout session in TEST MODE ONLY (CA$39/yr or CA$5.99/mo). The webhook sets the tier.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { requireUser } from '../../_lib/auth.js';
import { getSubscription, getUserEmail } from '../../_lib/db.js';
import { allowMethods, handleError, HttpError, requireEnv, sendJson } from '../../_lib/http.js';
import { getStripe, priceFor } from '../../_lib/stripe.js';

const Body = z.object({ plan: z.enum(['yearly', 'monthly']) });

function parseBody(body: unknown): z.infer<typeof Body> {
  let value = body;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      throw new HttpError(400, 'Send JSON like { "plan": "yearly" }.');
    }
  }
  const parsed = Body.safeParse(value);
  if (!parsed.success) throw new HttpError(400, 'Choose a plan: "yearly" or "monthly".');
  return parsed.data;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    const { plan } = parseBody(req.body);
    const stripe = getStripe(); // refuses a live key before any Stripe call
    const price = priceFor(plan);
    const appUrl = requireEnv('APP_URL').replace(/\/+$/, '');

    const existing = await getSubscription(userId);
    const customer = existing?.stripe_customer_id ?? undefined;
    const email = customer ? null : await getUserEmail(userId);

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price, quantity: 1 }],
      client_reference_id: userId,
      metadata: { user_id: userId, plan },
      subscription_data: { metadata: { user_id: userId } },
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
