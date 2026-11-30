// Service-role Supabase client (server only; bypasses row-level security) and typed table helpers.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PlanBlock, PlannerInput, PlanTier, UserState, WeekLoad } from '../../../src/types/index.js';
import { HttpError, requireEnv } from './http.js';

// ---------- Row types (mirror supabase/schema.sql) ----------

export type TokenKind = 'ics' | 'buddy' | 'mcp';

export interface UserStateRow {
  user_id: string;
  state: UserState;
  updated_at: string;
}

export interface AccessTokenRow {
  token: string;
  user_id: string;
  kind: TokenKind;
  display_name: string | null;
  created_at: string;
  revoked: boolean;
}

export interface NotificationLogRow {
  user_id: string;
  key: string;
  sent_at: string;
}

export interface SubscriptionRow {
  user_id: string;
  tier: PlanTier;
  stripe_customer_id: string | null;
  status: string | null;
  updated_at: string;
}

export interface GoogleTokenRow {
  user_id: string;
  refresh_token: string;
  calendar_id: string | null;
  updated_at: string;
}

export interface CohortRow {
  id: string;
  name: string;
  join_code: string;
  owner_id: string;
  created_at: string;
}

export interface CohortMemberRow {
  cohort_id: string;
  user_id: string;
  opted_in: boolean;
  joined_at: string;
}

export interface EventRow {
  id: number;
  user_id: string | null;
  name: string;
  props: Record<string, unknown> | null;
  created_at: string;
}

// ---------- Client ----------

let client: SupabaseClient | null = null;

export function getDb(): SupabaseClient {
  if (!client) {
    client = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

/** Tests inject a fake client here; pass null to reset. */
export function __setDbForTests(fake: SupabaseClient | null): void {
  client = fake;
}

/** Throws a plain 500 if Supabase returned an error (the raw error is never sent or logged). */
function check<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw new HttpError(500, 'Database error.');
  return result.data;
}

// ---------- Helpers ----------

/** True when the database answers. */
export async function pingDb(): Promise<boolean> {
  try {
    const { error } = await getDb().from('user_state').select('user_id', { head: true }).limit(1);
    return !error;
  } catch {
    return false;
  }
}

export async function getUserState(userId: string): Promise<UserState | null> {
  const data = check(
    await getDb().from('user_state').select('state').eq('user_id', userId).maybeSingle(),
  ) as { state: UserState } | null;
  return data ? data.state : null;
}

export async function saveUserState(userId: string, state: UserState): Promise<void> {
  check(
    await getDb()
      .from('user_state')
      .upsert({ user_id: userId, state, updated_at: new Date().toISOString() }),
  );
}

/** When the saved plan last changed, or null when there's none. A few bytes, for "has it changed?" checks. */
export async function getStateUpdatedAt(userId: string): Promise<string | null> {
  const data = check(await getDb().from('user_state').select('updated_at').eq('user_id', userId).maybeSingle()) as {
    updated_at: string;
  } | null;
  return data?.updated_at ?? null;
}

/**
 * Only the plan's blocks and time zone (what the .ics feed and Google sync use), not the whole
 * saved state: the lessons, check-ins and the rebalance undo copy stay in the database.
 */
export async function getPlanBlocks(userId: string): Promise<{ updatedAt: string; blocks: PlanBlock[]; timezone: string | null } | null> {
  const data = check(
    await getDb()
      .from('user_state')
      .select('updated_at, blocks:state->schedule->blocks, timezone:state->input->profile->>timezone')
      .eq('user_id', userId)
      .maybeSingle(),
  ) as { updated_at: string; blocks: unknown; timezone: unknown } | null;
  if (!data) return null;
  return {
    updatedAt: data.updated_at,
    blocks: Array.isArray(data.blocks) ? (data.blocks as PlanBlock[]) : [],
    timezone: typeof data.timezone === 'string' && data.timezone ? data.timezone : null,
  };
}

// ---------- Nightly email job (supabase/schema.sql "Cost pass") ----------

/** PostgREST / Postgres codes for "that function or table isn't there" (the migration isn't applied yet). */
const MISSING = new Set(['PGRST202', 'PGRST205', '42883', '42P01']);
const isMissing = (error: unknown): boolean => MISSING.has(String((error as { code?: unknown } | null)?.code ?? ''));

/** One student with email on, as the nightly job reads them: only what planning needs. */
export interface NightlyUserRow {
  user_id: string;
  input: PlannerInput | null;
  prev_weeks: WeekLoad[] | null;
  updated_at: string;
}

/**
 * Up to `limit` students with email on and ids after `afterUserId`, in id order, from the
 * `nightly_email_users` SQL function. Resolves null when that function doesn't exist yet: the
 * caller then falls back to listUserStatePage (the old full read).
 */
export async function listNightlyUsers(afterUserId: string | null, limit: number): Promise<NightlyUserRow[] | null> {
  const { data, error } = await getDb().rpc('nightly_email_users', { after_id: afterUserId, page_size: limit });
  if (error) {
    if (isMissing(error)) return null;
    throw new HttpError(500, 'Database error.');
  }
  return Array.isArray(data) ? (data as NightlyUserRow[]) : null;
}

/** Stores the week loads the nightly job computed, for the whole page in one request. */
export async function saveNightlyWeeks(rows: { user_id: string; prev_weeks: WeekLoad[] }[]): Promise<void> {
  if (rows.length === 0) return;
  const updated_at = new Date().toISOString();
  check(await getDb().from('nightly_state').upsert(rows.map((r) => ({ ...r, updated_at })), { onConflict: 'user_id' }));
}

export interface NightlyRun {
  day: string;
  after_id: string | null;
  done: boolean;
  lease_until: string | null;
  started_at: string;
}

/** Today's run row, created on first use. Null when the `nightly_runs` table doesn't exist yet. */
export async function openNightlyRun(day: string): Promise<NightlyRun | null> {
  const read = async () => getDb().from('nightly_runs').select('day, after_id, done, lease_until, started_at').eq('day', day).maybeSingle();
  let result = await read();
  if (!result.error && !result.data) {
    const created = await getDb().from('nightly_runs').upsert({ day }, { onConflict: 'day', ignoreDuplicates: true });
    if (created.error && !isMissing(created.error)) throw new HttpError(500, 'Database error.');
    result = await read();
  }
  if (result.error) {
    if (isMissing(result.error)) return null;
    throw new HttpError(500, 'Database error.');
  }
  return (result.data as NightlyRun | null) ?? null;
}

/**
 * Takes the run for one tick, only if nobody took it since `seenLease` was read (atomic: one
 * conditional update). The new lease value is also this tick's proof of ownership.
 */
export async function claimNightlyRun(day: string, seenLease: string | null, lease: string): Promise<boolean> {
  let query = getDb().from('nightly_runs').update({ lease_until: lease }).eq('day', day).eq('done', false);
  query = seenLease === null ? query.is('lease_until', null) : query.eq('lease_until', seenLease);
  const data = check(await query.select('day')) as unknown[] | null;
  return Array.isArray(data) && data.length > 0;
}

/** Saves progress while this tick still holds the run. False when another tick has taken it over. */
export async function saveNightlyRun(
  day: string,
  lease: string,
  patch: Partial<Pick<NightlyRun, 'after_id' | 'done' | 'lease_until'>>,
): Promise<boolean> {
  const data = check(await getDb().from('nightly_runs').update(patch).eq('day', day).eq('lease_until', lease).select('day')) as unknown[] | null;
  return Array.isArray(data) && data.length > 0;
}

/**
 * Up to `limit` saved states with user ids after `afterUserId`, in id order (keyset paging). Paging
 * keeps the nightly job's memory flat and gets past Supabase's 1000-row cap on a single select.
 * The nightly job's fallback before the migration; it reads every student's whole state.
 */
export async function listUserStatePage(afterUserId: string | null, limit: number): Promise<UserStateRow[]> {
  let query = getDb().from('user_state').select('user_id, state, updated_at').order('user_id', { ascending: true });
  if (afterUserId !== null) query = query.gt('user_id', afterUserId);
  return ((check(await query.limit(limit)) ?? []) as UserStateRow[]);
}

export async function getUserStateRow(userId: string): Promise<UserStateRow | null> {
  return check(
    await getDb().from('user_state').select('user_id, state, updated_at').eq('user_id', userId).maybeSingle(),
  ) as UserStateRow | null;
}

/**
 * Saves the state only if nobody saved since `prevUpdatedAt` (optimistic concurrency), so a server
 * job never overwrites a change the student just made. Returns true when the row was updated.
 */
export async function updateUserStateIfUnchanged(userId: string, state: unknown, prevUpdatedAt: string): Promise<boolean> {
  const data = check(
    await getDb()
      .from('user_state')
      .update({ state, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('updated_at', prevUpdatedAt)
      .select('user_id'),
  ) as unknown[] | null;
  return Array.isArray(data) && data.length > 0;
}

/** The user's sign-in email, or null. Never log it. */
export async function getUserEmail(userId: string): Promise<string | null> {
  const { data, error } = await getDb().auth.admin.getUserById(userId);
  if (error) throw new HttpError(500, 'Database error.');
  return data?.user?.email ?? null;
}

/** Rows per request when reading many sent keys (Supabase answers at most 1000 rows per select). */
const SENT_KEYS_PAGE = 1000;

/**
 * Every logged notification key for these users in one query (paged past the row cap), instead of
 * one query per user. Users with nothing logged map to an empty list.
 */
export async function getSentKeysFor(userIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>(userIds.map((id) => [id, []]));
  if (userIds.length === 0) return out;
  for (let from = 0; ; from += SENT_KEYS_PAGE) {
    const data = check(
      await getDb()
        .from('notification_log')
        .select('user_id, key')
        .in('user_id', userIds)
        .order('user_id', { ascending: true })
        .order('key', { ascending: true })
        .range(from, from + SENT_KEYS_PAGE - 1),
    ) as Pick<NotificationLogRow, 'user_id' | 'key'>[] | null;
    const rows = data ?? [];
    for (const r of rows) out.get(r.user_id)?.push(r.key);
    if (rows.length < SENT_KEYS_PAGE) return out;
  }
}

export async function logNotification(userId: string, key: string): Promise<void> {
  await logNotifications([{ user_id: userId, key }]);
}

/** Logs several sent keys in one request (the nightly job logs a whole page at once). */
export async function logNotifications(rows: { user_id: string; key: string }[]): Promise<void> {
  if (rows.length === 0) return;
  check(await getDb().from('notification_log').upsert(rows, { onConflict: 'user_id,key', ignoreDuplicates: true }));
}

export async function getSubscription(userId: string): Promise<SubscriptionRow | null> {
  return check(
    await getDb().from('subscriptions').select('*').eq('user_id', userId).maybeSingle(),
  ) as SubscriptionRow | null;
}

export async function upsertSubscription(
  row: Pick<SubscriptionRow, 'user_id' | 'tier'> & Partial<Pick<SubscriptionRow, 'stripe_customer_id' | 'status'>>,
): Promise<void> {
  check(await getDb().from('subscriptions').upsert({ ...row, updated_at: new Date().toISOString() }));
}

export async function getGoogleToken(userId: string): Promise<GoogleTokenRow | null> {
  return check(
    await getDb().from('google_tokens').select('*').eq('user_id', userId).maybeSingle(),
  ) as GoogleTokenRow | null;
}

export async function upsertGoogleToken(
  row: Pick<GoogleTokenRow, 'user_id' | 'refresh_token'> & Partial<Pick<GoogleTokenRow, 'calendar_id'>>,
): Promise<void> {
  check(await getDb().from('google_tokens').upsert({ ...row, updated_at: new Date().toISOString() }));
}

export async function deleteGoogleToken(userId: string): Promise<void> {
  check(await getDb().from('google_tokens').delete().eq('user_id', userId));
}

export async function logEvent(userId: string, name: string, props?: Record<string, unknown>): Promise<void> {
  check(await getDb().from('events').insert({ user_id: userId, name, props: props ?? null }));
}

export async function getSubscriptionByCustomer(customerId: string): Promise<SubscriptionRow | null> {
  const data = check(
    await getDb().from('subscriptions').select('*').eq('stripe_customer_id', customerId).limit(1),
  ) as SubscriptionRow[] | null;
  return data?.[0] ?? null;
}

/** Postgres unique-violation code (e.g. a join code that already exists). */
const UNIQUE_VIOLATION = '23505';

/** Inserts a cohort. Returns false (instead of throwing) when the join code is already taken. */
export async function insertCohort(row: Pick<CohortRow, 'id' | 'name' | 'join_code' | 'owner_id'>): Promise<boolean> {
  const { error } = await getDb().from('cohorts').insert(row);
  if (!error) return true;
  if ((error as { code?: string }).code === UNIQUE_VIOLATION) return false;
  throw new HttpError(500, 'Database error.');
}

export async function getCohort(id: string): Promise<CohortRow | null> {
  return check(await getDb().from('cohorts').select('*').eq('id', id).maybeSingle()) as CohortRow | null;
}

export async function getCohortByCode(joinCode: string): Promise<CohortRow | null> {
  return check(await getDb().from('cohorts').select('*').eq('join_code', joinCode).maybeSingle()) as CohortRow | null;
}

/** Joins (or re-joins) with explicit opt-in. */
export async function upsertCohortMember(cohortId: string, userId: string): Promise<void> {
  check(
    await getDb()
      .from('cohort_members')
      .upsert({ cohort_id: cohortId, user_id: userId, opted_in: true }, { onConflict: 'cohort_id,user_id' }),
  );
}

/** Leaving deletes the membership row (minimum data). */
export async function deleteCohortMember(cohortId: string, userId: string): Promise<void> {
  check(await getDb().from('cohort_members').delete().eq('cohort_id', cohortId).eq('user_id', userId));
}

export async function listOptedInMembers(cohortId: string): Promise<string[]> {
  const data = check(
    await getDb().from('cohort_members').select('user_id').eq('cohort_id', cohortId).eq('opted_in', true),
  ) as Pick<CohortMemberRow, 'user_id'>[] | null;
  return (data ?? []).map((r) => r.user_id);
}

/** Saved states for these users (users with no saved state are simply missing). */
export async function getUserStates(userIds: string[]): Promise<UserStateRow[]> {
  if (userIds.length === 0) return [];
  const out: UserStateRow[] = [];
  for (let i = 0; i < userIds.length; i += 200) {
    const data = check(
      await getDb().from('user_state').select('user_id, state, updated_at').in('user_id', userIds.slice(i, i + 200)),
    ) as UserStateRow[] | null;
    out.push(...(data ?? []));
  }
  return out;
}

/**
 * Applies `change` to the saved UserState with optimistic concurrency, retrying if the student saved
 * at the same moment. `change` returns null when nothing needs saving. No saved state → no-op.
 */
export async function patchUserState(userId: string, change: (state: UserState) => UserState | null): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await getUserStateRow(userId);
    if (!row?.state) return;
    const next = change(row.state);
    if (!next) return;
    if (await updateUserStateIfUnchanged(userId, next, row.updated_at)) return;
  }
}
