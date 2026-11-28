// Stripe in TEST MODE ONLY (FR-23). A live key is refused before a client is ever created.
import type { VercelRequest } from '@vercel/node';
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

const MAX_BODY = 1024 * 1024;

/**
 * The exact bytes Stripe sent (signature checks need the raw body, not parsed JSON). Falls back to
 * `req.body` only when it is still a string or Buffer.
 */
export async function readRawBody(req: VercelRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  const stream = req as unknown as Partial<AsyncIterable<unknown>>;
  if (typeof stream[Symbol.asyncIterator] === 'function') {
    for await (const chunk of stream as AsyncIterable<unknown>) {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk as Uint8Array);
      size += buf.length;
      if (size > MAX_BODY) throw new HttpError(413, 'Request too large.');
      chunks.push(buf);
    }
  }
  if (chunks.length) return Buffer.concat(chunks);
  const body = (req as { body?: unknown }).body;
  if (typeof body === 'string') return Buffer.from(body);
  if (Buffer.isBuffer(body)) return body;
  return Buffer.alloc(0);
}
