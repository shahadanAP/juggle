/**
 * Saving and loading the student's data in Supabase (`user_state`), export, delete, and analytics.
 * Every function copes with `supabase === null` (demo builds or local dev without a .env).
 * Screens normally don't call these directly: `useApp()` handles loading and debounced saving.
 */
import type { UserState } from '../types';
import { supabase } from './supabase';

/** Thrown by loadState / saveState / deleteMyData. `message` is plain and safe to show. */
export class StoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StoreError';
  }
}

async function currentUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session?.user.id ?? null;
}

function looksLikeUserState(v: unknown): v is UserState {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  const input = s.input as Record<string, unknown> | undefined;
  return typeof input === 'object' && input !== null && typeof input.semesterStart === 'string';
}

// ---------- What the server holds (so unchanged data isn't sent or downloaded again) ----------

/**
 * The state the server holds for this user, exactly as last saved or loaded, with the `updated_at`
 * the server stored with it. The server stays the source of truth: the copy is only used when the
 * server's `updated_at` still equals this one, so any change from another device, tab or server
 * job means a fresh download.
 */
interface ServerCopy {
  userId: string;
  updatedAt: string;
  json: string;
}

/** This device's copy between visits. Cleared on sign-out, account deletion and "Delete my data". */
const COPY_KEY = 'juggle:server-copy';
let lastSaved: ServerCopy | null = null;

function readCopy(userId: string): ServerCopy | null {
  try {
    const raw = localStorage.getItem(COPY_KEY);
    const copy = raw ? (JSON.parse(raw) as Partial<ServerCopy>) : null;
    if (copy?.userId === userId && typeof copy.updatedAt === 'string' && typeof copy.json === 'string') return copy as ServerCopy;
  } catch {
    // Storage blocked or damaged: just download.
  }
  return null;
}

function remember(copy: ServerCopy): void {
  lastSaved = copy;
  try {
    localStorage.setItem(COPY_KEY, JSON.stringify(copy));
  } catch {
    // Full or blocked: drop any older copy, so it can never be mistaken for this version.
    try {
      localStorage.removeItem(COPY_KEY);
    } catch {
      /* ignore */
    }
  }
}

/** Forgets what the server held: call on sign-out (the copy holds the student's plan). */
export function forgetSavedState(): void {
  lastSaved = null;
  try {
    localStorage.removeItem(COPY_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * A save's `updated_at`: now, with random microseconds, so two devices saving in the same
 * millisecond still get different versions (the copy above is matched on this value).
 */
function saveStamp(): string {
  const micros = String(Math.floor(Math.random() * 1000)).padStart(3, '0');
  return new Date().toISOString().replace('Z', `${micros}Z`);
}

/** A copy that is no longer valid JSON or a plan is ignored (downloaded again). */
function parseCopy(json: string): UserState | null {
  try {
    const state: unknown = JSON.parse(json);
    return looksLikeUserState(state) ? state : null;
  } catch {
    return null;
  }
}

const LOAD_FAILED = "Couldn't load your plan. Check your connection and try again.";

/**
 * Loads the signed-in user's saved state. Resolves `null` when there is no Supabase, no session,
 * or no saved row yet (a new account). Throws StoreError when the request fails.
 * When this device already holds the server's current version, only its `updated_at` is fetched.
 */
export async function loadState(): Promise<UserState | null> {
  if (!supabase) return null;
  const userId = await currentUserId();
  if (!userId) return null;

  const copy = readCopy(userId);
  if (copy) {
    const { data, error } = await supabase.from('user_state').select('updated_at').eq('user_id', userId).maybeSingle();
    if (error) throw new StoreError(LOAD_FAILED);
    if (!data) {
      forgetSavedState(); // no saved plan (deleted elsewhere): same as a new account
      return null;
    }
    const state = data.updated_at === copy.updatedAt ? parseCopy(copy.json) : null;
    if (state) {
      lastSaved = copy;
      return state;
    }
  }

  const { data, error } = await supabase.from('user_state').select('state, updated_at').eq('user_id', userId).maybeSingle();
  if (error) throw new StoreError(LOAD_FAILED);
  const state: unknown = data?.state ?? null;
  if (state === null) {
    forgetSavedState();
    return null;
  }
  if (!looksLikeUserState(state)) {
    throw new StoreError('Your saved plan looks damaged. Export it from Settings and contact the team.');
  }
  if (typeof data?.updated_at === 'string') remember({ userId, updatedAt: data.updated_at, json: JSON.stringify(state) });
  return state;
}

/**
 * Upserts the user's state. Throws StoreError (plain message) if it can't save.
 * A state identical to the one last saved or loaded isn't sent again: nothing changed since, and
 * re-sending it could only overwrite a newer save from another device.
 */
export async function saveState(state: UserState): Promise<void> {
  if (!supabase) throw new StoreError('Saving is not available in this build.');
  const userId = await currentUserId();
  if (!userId) throw new StoreError('You are signed out, so this change was not saved. Sign in again to save.');
  const json = JSON.stringify(state);
  if (lastSaved?.userId === userId && lastSaved.json === json) return;
  // Until the server answers, what it holds is unknown: a save that seems to fail may have arrived, so
  // going back to the old version must be sent too.
  lastSaved = null;
  const { data, error } = await supabase
    .from('user_state')
    .upsert({ user_id: userId, state, updated_at: saveStamp() }, { onConflict: 'user_id' })
    .select('updated_at')
    .maybeSingle();
  if (error) throw new StoreError("Couldn't save your latest change. Your data is still here; try again.");
  // Keep the server's own copy of the stamp; without it, don't trust a local copy for this version.
  if (typeof data?.updated_at === 'string') remember({ userId, updatedAt: data.updated_at, json });
  else forgetSavedState();
}

/**
 * Deletes the user's saved plan (their `user_state` row).
 * Note: `events` and `usage_counters` rows can't be deleted from the browser (RLS allows insert/read
 * only), so a full wipe needs a server endpoint. See the report / README.
 */
export async function deleteMyData(): Promise<void> {
  if (!supabase) return;
  const userId = await currentUserId();
  if (!userId) return;
  const { error } = await supabase.from('user_state').delete().eq('user_id', userId);
  if (error) throw new StoreError("Couldn't delete your data. Nothing was removed; try again.");
  forgetSavedState(); // the next save must create the row again, even if it matches the old one
}

/** The JSON document a student downloads from Settings. */
export function buildExport(
  state: UserState,
  exportedAt: string = new Date().toISOString(),
  thisDevice: Record<string, unknown> = {},
) {
  const doc = { app: 'Juggle', version: 1, exportedAt, state };
  return Object.keys(thisDevice).length > 0 ? { ...doc, thisDevice } : doc;
}

/** Downloads the state as `juggle-export-YYYY-MM-DD.json`. Works without Supabase. */
export function exportMyData(state: UserState, thisDevice: Record<string, unknown> = {}): void {
  const doc = buildExport(state, undefined, thisDevice);
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `juggle-export-${doc.exportedAt.slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// ---------- Analytics ----------

let trackingEnabled = false;

/** Called by the app provider: tracking is on only for signed-in (non-demo) users. */
export function setTrackingEnabled(enabled: boolean): void {
  trackingEnabled = enabled;
}

/** Events wait up to this long so a burst goes out as one insert (one request instead of many). */
const FLUSH_MS = 10_000;
/** A queue this long is sent right away. */
const FLUSH_AT = 20;

type EventRow = { user_id: string; name: string; props: Record<string, unknown> | null };
let queue: EventRow[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Records an analytics event (PRD Appendix L) for the signed-in user. Events are queued and sent
 * together (every 10 s, at 20 events, when the tab is hidden and before sign-out; see flushEvents).
 * NEVER throws or rejects. No-op in demo mode, when signed out, or without Supabase.
 * Don't put personal text (names, notes, documents) in `props`.
 */
export async function track(name: string, props?: Record<string, unknown>): Promise<void> {
  try {
    if (!trackingEnabled || !supabase) return;
    const userId = await currentUserId();
    if (!userId) return;
    queue.push({ user_id: userId, name, props: props ?? null });
    if (queue.length >= FLUSH_AT) void flushEvents();
    else flushTimer ??= setTimeout(() => void flushEvents(), FLUSH_MS);
  } catch {
    // Analytics must never break the app.
  }
}

/**
 * Sends every queued event in one insert. Events of an account that is no longer signed in here
 * are dropped (the database only accepts a user's own events). NEVER throws or rejects.
 */
export async function flushEvents(): Promise<void> {
  try {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    if (!supabase || queue.length === 0) return;
    const rows = queue;
    queue = [];
    const userId = await currentUserId();
    const mine = rows.filter((r) => r.user_id === userId);
    if (mine.length) await supabase.from('events').insert(mine);
  } catch {
    // Analytics must never break the app.
  }
}
