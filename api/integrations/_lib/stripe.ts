// Stripe in TEST MODE ONLY (FR-23). A live key is refused before a client is ever created.
import Stripe from 'stripe';
import { HttpError, requireEnv } from './http.js';

export type Plan = 'yearly' | 'monthly';

/** True only for Stripe test keys (secret or restricted). */
export function isTestKey(key: string): boolean {
  return key.startsWith('sk_test_') || key.startsWith('rk_test_');
}

/** A Stripe client for the test-mode key. Anything else (sk_live_…, rk_live_…) is refused. */
export function getStripe(): Stripe {
  const key = requireEnv('STRIPE_SECRET_KEY');
  if (!isTestKey(key)) {
    console.error('[integrations] refused a non-test Stripe key');
    throw new HttpError(503, 'Payments are in test mode only.');
  }
  return new Stripe(key);
}

export function priceFor(plan: Plan): string {
  return requireEnv(plan === 'yearly' ? 'STRIPE_PRICE_YEARLY' : 'STRIPE_PRICE_MONTHLY');
}

// The raw-body reader lives in http.ts so the router can use it without loading the Stripe SDK.
export { readRawBody } from './http.js';
