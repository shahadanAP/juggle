// Shared answers for documents that are the same for every student who sends them: course outlines
// (syllabus) and lecture excerpts (lessons). When 150 students in one class read the same outline,
// Gemini reads it once and everyone after that gets the answer from the database in a fraction of
// the time.
//
// Only for inputs that aren't personal. Rosters, emails, postings, drafts and explanations never
// come here. The key is a hash of everything that decides the answer (endpoint, model, system
// prompt, JSON schema and the input itself), so a prompt or model change starts afresh and a hit
// only ever goes to someone who sent exactly the same input. Only the model's raw JSON is kept,
// never the file or who sent it, and each endpoint's own code still turns it into the result.
// Fail open: with no table, or Supabase slow or down, every call goes to Gemini as before.
import { createHash } from 'node:crypto';
import { getSharedAnswers, putSharedAnswers, type SharedAnswer } from './db.js';
import { generateStructured, primaryModel, withTimeout, type StructuredRequest } from './gemini.js';
import { logError } from './http.js';

/** Bump when the stored format changes, so old rows are never read as new ones. */
const CACHE_FORMAT = 'v1';
/** Older answers are read again: about one term, and a quiet model update can't linger. */
export const CACHE_TTL_DAYS = 120;
/** The most a lookup or save may add to a call; Supabase normally answers in well under 0.2 s. */
export const CACHE_WAIT_MS = 1_500;
/** After a database error (e.g. the table isn't created yet), this instance skips the cache this long. */
export const CACHE_REST_MS = 5 * 60_000;
/** A second request for the same answer by the same person within this time gets a fresh read. */
export const ASKED_AGAIN_MS = 60 * 60_000;
const MAX_TRACKED = 5_000;
const DAY_MS = 24 * 60 * 60_000;

let restingUntil = 0;
/** requester + key → when they last asked. Map order = least recently asked first. */
const lastAsked = new Map<string, number>();

/** Test-only: a working cache and no memory of earlier requests. */
export function __resetCacheForTests(): void {
  restingUntil = 0;
  lastAsked.clear();
}

function cacheOn(now: number): boolean {
  return !!process.env.SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY && now >= restingUntil;
}

function rest(err: unknown, now: number): void {
  restingUntil = now + CACHE_REST_MS;
  logError('cache', err);
}

/** A hash of everything that decides the model's answer. */
export function cacheKey(scope: string, model: string, system: string, jsonSchema: unknown, input: unknown): string {
  const hash = createHash('sha256');
  for (const piece of [CACHE_FORMAT, scope, model, system, JSON.stringify(jsonSchema), JSON.stringify(input)]) hash.update(piece).update('\0');
  return hash.digest('hex');
}

/** Saved answers for `keys` (fresh ones only). Empty when the cache is off or fails. */
export async function readShared(keys: string[], now: number = Date.now()): Promise<Map<string, unknown>> {
  if (keys.length === 0 || !cacheOn(now)) return new Map();
  try {
    const since = new Date(now - CACHE_TTL_DAYS * DAY_MS).toISOString();
    return await withTimeout((signal) => getSharedAnswers(keys, since, signal), CACHE_WAIT_MS);
  } catch (err) {
    rest(err, now);
    return new Map();
  }
}

/** Saves answers for the next student. Never throws. */
export async function writeShared(answers: SharedAnswer[], now: number = Date.now()): Promise<void> {
  if (answers.length === 0 || !cacheOn(now)) return;
  try {
    await withTimeout((signal) => putSharedAnswers(answers, signal), CACHE_WAIT_MS);
  } catch (err) {
    rest(err, now);
  }
}

/**
 * True when `requester` (a user id or IP) asked for this answer within the hour. Reading the same
 * file again usually means the first answer didn't help, so that read skips the cache: the student
 * gets a fresh read, exactly as before the cache existed, and it replaces the saved answer.
 */
export function askedAgain(requester: string | null, key: string, now: number = Date.now()): boolean {
  if (!requester) return false;
  const id = `${requester}\0${key}`;
  const last = lastAsked.get(id);
  lastAsked.delete(id);
  lastAsked.set(id, now);
  for (const oldest of lastAsked.keys()) {
    if (lastAsked.size <= MAX_TRACKED) break;
    lastAsked.delete(oldest);
  }
  return last !== undefined && now - last < ASKED_AGAIN_MS;
}

/** One log line per hit (no content), so the hit rate shows in the server logs. */
export function logSharedHits(scope: string, count: number): void {
  console.info(`[ai/${scope}] shared answers used: ${count}`);
}

export interface SharedRequest<T> extends StructuredRequest<T> {
  /** Who is asking (user id or IP), only to notice a second request for the same answer. */
  requester: string | null;
  /** Whether an answer is good enough to give other students (doubtful reads are not shared). */
  keep: (value: T) => boolean;
  /** Runs before Gemini is called (not on a hit), e.g. a size check that may throw. */
  beforeModel?: () => Promise<void>;
}

/**
 * generateStructured with a shared answer for the whole request: a saved answer when there is one,
 * else Gemini, saving a good answer from the primary model for the next student. A lighter fallback
 * model's answer is used but never shared, so nobody gets a weaker answer than a fresh read would give.
 */
export async function sharedStructured<T>(req: SharedRequest<T>): Promise<T | null> {
  const { requester, keep, beforeModel, ...request } = req;
  const model = primaryModel();
  const key = cacheKey(request.scope, model, request.system, request.jsonSchema, request.parts);
  if (!askedAgain(requester, key)) {
    const saved = (await readShared([key])).get(key);
    const parsed = saved === undefined ? null : request.schema.safeParse(saved);
    if (parsed?.success) {
      logSharedHits(request.scope, 1);
      return parsed.data;
    }
  }
  await beforeModel?.();
  let answeredBy = '';
  const value = await generateStructured({ ...request, onModel: (m) => (answeredBy = m) });
  if (value !== null && answeredBy === model && keep(value)) {
    await writeShared([{ key, scope: request.scope, model, result: value }]);
  }
  return value;
}
