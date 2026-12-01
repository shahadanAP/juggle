// POST /api/integrations/stripe/portal → { url }: Stripe's own page to change or cancel a plan (test mode).
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../../_lib/auth.js';
import { getSubscription } from '../../_lib/db.js';
import { allowMethods, handleError, HttpError, requireEnv, sendJson } from '../../_lib/http.js';
import { getStripe } from '../../_lib/stripe.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!allowMethods(req, res, ['POST'])) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const userId = await requireUser(req);
    const customer = (await getSubscription(userId))?.stripe_customer_id;
    if (!customer) throw new HttpError(404, "You don't have a plan to manage yet.");
    const session = await getStripe().billingPortal.sessions.create({ customer, return_url: `${requireEnv('APP_URL').replace(/\/+$/, '')}/pricing` });
    sendJson(res, 200, { url: session.url });
  } catch (err) {
    handleError(res, err);
  }
}
