// Service-role Supabase access for api/ai (server only; bypasses row-level security).
// Only the few reads and writes the AI endpoints need: who is calling, their tier, usage counts.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PlanTier } from '../../../src/types/index.js';
import { HttpError } from './http.js';
import { MESSAGES } from './messages.js';

let client: SupabaseClient | null = null;

function getDb(): SupabaseClient {
  if (!client) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new HttpError(500, MESSAGES.missingConfig);
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}

/** Thrown when Supabase answers with an error. The raw error is never sent or logged. */
export class DbError extends Error {
  constructor() {
    super('Database error');
    this.name = 'DbError';
  }
}

function check<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw new DbError();
  return result.data;
}

/**
 * The user id for a Supabase access token, or null when the token isn't valid (a 4xx from auth).
 * Throws DbError when Supabase can't be reached, so callers can tell an outage from a bad token.
 */
export async function verifyAccessToken(jwt: string): Promise<string | null> {
  const { data, error } = await getDb().auth.getUser(jwt);
  if (error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number' && status >= 400 && status < 500) return null;
    throw new DbError();
  }
  return data?.user?.id ?? null;
}

/** The user's plan from `subscriptions` (written only by the server). No row = free. */
export async function getTier(userId: string): Promise<PlanTier> {
  const row = check(
    await getDb().from('subscriptions').select('tier').eq('user_id', userId).maybeSingle(),
  ) as { tier: PlanTier } | null;
  return row?.tier ?? 'free';
}

export async function getUsageCount(userId: string, period: string, kind: string): Promise<number> {
  const row = check(
    await getDb()
      .from('usage_counters')
      .select('count')
      .eq('user_id', userId)
      .eq('period', period)
      .eq('kind', kind)
      .maybeSingle(),
  ) as { count: number } | null;
  return row?.count ?? 0;
}

export async function setUsageCount(userId: string, period: string, kind: string, count: number): Promise<void> {
  check(await getDb().from('usage_counters').upsert({ user_id: userId, period, kind, count }));
}
