// Service-role Supabase access for api/ai (server only; bypasses row-level security).
// Only the few reads and writes the AI endpoints need: who is calling, their tier, usage counts,
// and the shared answers for course outlines and lecture excerpts (cache.ts).
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PlanTier } from '../../../src/types/index.js';
import { HttpError } from './http.js';
import { MESSAGES } from './messages.js';

let client: Promise<SupabaseClient> | null = null;

/**
 * The client, created on first use. The SDK is imported lazily so demo calls (no token, so no
 * database) never pay for loading it on a cold start.
 */
export function getDb(): Promise<SupabaseClient> {
  if (!client) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new HttpError(500, MESSAGES.missingConfig);
    client = import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }),
    );
    client.catch(() => {
      client = null; // a failed load is retried on the next call
    });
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

/** Supabase couldn't be reached (network failure or a 5xx), as opposed to rejecting the token. */
function isUnreachable(error: unknown): boolean {
  const e = error as { name?: unknown; status?: unknown };
  return e.name === 'AuthRetryableFetchError' || (typeof e.status === 'number' && (e.status === 0 || e.status >= 500));
}

/**
 * The user id for a Supabase access token, or null when the token isn't valid.
 * Throws DbError only when Supabase clearly can't be reached, so callers can tell an outage from a
 * bad token; any other auth error counts as a bad token (401).
 */
export async function verifyAccessToken(jwt: string): Promise<string | null> {
  const db = await getDb();
  let result: Awaited<ReturnType<SupabaseClient['auth']['getUser']>>;
  try {
    result = await db.auth.getUser(jwt);
  } catch {
    throw new DbError();
  }
  if (result.error) {
    if (isUnreachable(result.error)) throw new DbError();
    return null;
  }
  return result.data?.user?.id ?? null;
}

/** The user's plan from `subscriptions` (written only by the server). No row = free. */
export async function getTier(userId: string): Promise<PlanTier> {
  const db = await getDb();
  const row = check(
    await db.from('subscriptions').select('tier').eq('user_id', userId).maybeSingle(),
  ) as { tier: PlanTier } | null;
  return row?.tier ?? 'free';
}

export async function getUsageCount(userId: string, period: string, kind: string): Promise<number> {
  const db = await getDb();
  const row = check(
    await db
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
  const db = await getDb();
  check(await db.from('usage_counters').upsert({ user_id: userId, period, kind, count }));
}

/** One shared AI answer (see cache.ts). No user id: it is the same for everyone who sends the same input. */
export interface SharedAnswer {
  key: string;
  scope: string;
  model: string;
  result: unknown;
}

/** Shared answers saved after `since` (ISO), by key. Missing keys are simply absent. */
export async function getSharedAnswers(keys: string[], since: string, signal: AbortSignal): Promise<Map<string, unknown>> {
  const db = await getDb();
  const rows = check(
    await db.from('ai_cache').select('key, result').in('key', keys).gt('created_at', since).abortSignal(signal),
  ) as { key: string; result: unknown }[] | null;
  return new Map((rows ?? []).map((r) => [r.key, r.result]));
}

/** Saves (or replaces) shared answers, dated now. */
export async function putSharedAnswers(answers: SharedAnswer[], signal: AbortSignal): Promise<void> {
  const db = await getDb();
  const created_at = new Date().toISOString();
  check(await db.from('ai_cache').upsert(answers.map((a) => ({ ...a, created_at }))).abortSignal(signal));
}
