/**
 * Google Calendar sync (FR-14), shared by the Settings card ("Sync now") and the app provider
 * (auto-sync after an accepted rebalance is saved). One sync runs at a time; a request made while
 * one is running queues exactly one more. Nothing here throws.
 *
 * The contract has no "am I connected" endpoint, so this device remembers it: set by the
 * `?google=connected` return link or a successful sync, cleared on disconnect or when the server
 * says the connection is no longer valid.
 */
import { googleSync, isApiError, type ApiErrorCode } from '../../lib/api';
import { nowIso } from '../../lib/format';
import { readLocal, removeLocal, writeLocal } from '../../lib/localData';
import type { ISODateTime } from '../../types';

const CONNECTED = 'google:connected';
const LAST = 'google:last';

export interface GoogleLast {
  at: ISODateTime;
  ok: boolean;
  upserted?: number;
  deleted?: number;
  message?: string;
}

export interface GoogleStatus {
  connected: boolean;
  syncing: boolean;
  last: GoogleLast | null;
}

export type GoogleOutcome =
  | { ok: true; upserted: number; deleted: number }
  | { ok: false; message: string; cancelled?: true };

interface Running {
  uid: string;
  controller: AbortController;
  again: boolean;
  promise: Promise<GoogleOutcome>;
}

let running: Running | null = null;

// ---------- status (for useSyncExternalStore) ----------

const listeners = new Set<() => void>();
let version = 0;

function changed() {
  version += 1;
  for (const fn of listeners) fn();
}

export function subscribeGoogle(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Bumps on every status change; use it as the snapshot, then read `googleStatus(uid)`. */
export function googleVersion(): number {
  return version;
}

export function isGoogleConnected(uid: string): boolean {
  return readLocal<unknown>(uid, CONNECTED, false) === true;
}

export function googleStatus(uid: string): GoogleStatus {
  return {
    connected: isGoogleConnected(uid),
    syncing: running?.uid === uid,
    last: readLocal<GoogleLast | null>(uid, LAST, null),
  };
}

export function setGoogleConnected(uid: string, connected: boolean): void {
  if (connected) {
    writeLocal(uid, CONNECTED, true);
  } else {
    removeLocal(uid, CONNECTED);
    removeLocal(uid, LAST);
  }
  changed();
}

// ---------- syncing ----------

const SIGN_IN = 'Sign in to Juggle again, then sync. Your Google connection is kept.';
const RECONNECT = 'Google Calendar needs connecting again.';
const FAILED = "Google Calendar wasn't updated. Your Juggle plan is safe. You can try again later.";
const NOT_READY = "Google Calendar sync isn't available yet. Your Juggle plan is safe.";

function failureMessage(code: ApiErrorCode | null): string {
  if (code === 'unauthorized') return SIGN_IN;
  if (code === 'forbidden') return RECONNECT;
  if (code === 'not_found' || code === 'bad_response') return NOT_READY;
  return FAILED;
}

const count = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n) : 0);

async function syncOnce(signal: AbortSignal): Promise<{ outcome: GoogleOutcome; lostAccess: boolean }> {
  try {
    const res = await googleSync({ signal });
    return { outcome: { ok: true, upserted: count(res?.upserted), deleted: count(res?.deleted) }, lostAccess: false };
  } catch (err) {
    const code = isApiError(err) ? err.code : null;
    return {
      outcome: { ok: false, message: failureMessage(code) },
      // 401 = the Juggle session; 403 = Google access was revoked (TODO confirm with Tristan).
      lostAccess: code === 'forbidden',
    };
  }
}

async function syncLoop(entry: Running): Promise<GoogleOutcome> {
  const { uid, controller } = entry;
  for (;;) {
    entry.again = false;
    const { outcome, lostAccess } = await syncOnce(controller.signal);
    if (controller.signal.aborted) return { ok: false, message: '', cancelled: true };
    if (outcome.ok) writeLocal(uid, CONNECTED, true);
    else if (lostAccess) removeLocal(uid, CONNECTED);
    const last: GoogleLast = { at: nowIso(), ...outcome };
    writeLocal(uid, LAST, last);
    if (outcome.ok && entry.again) continue;
    return outcome;
  }
}

/** Runs a sync now (or joins the running one, which then syncs once more). Never rejects. */
export function syncGoogle(uid: string): Promise<GoogleOutcome> {
  if (running?.uid === uid) {
    running.again = true;
    return running.promise;
  }
  cancelGoogleSync();
  const failed: GoogleOutcome = { ok: false, message: FAILED };
  const entry: Running = { uid, controller: new AbortController(), again: false, promise: Promise.resolve(failed) };
  running = entry;
  entry.promise = syncLoop(entry)
    .catch(() => failed)
    .finally(() => {
      if (running === entry) running = null;
      changed();
    });
  changed();
  return entry.promise;
}

/** After an accepted rebalance was saved: sync quietly if this account is connected on this device. */
export function autoSyncGoogle(uid: string): void {
  try {
    if (isGoogleConnected(uid)) void syncGoogle(uid);
  } catch {
    // Accepting a change must never fail because of the calendar.
  }
}

/** Stops the running sync (sign-out, disconnect, delete my data). Its result is ignored. */
export function cancelGoogleSync(): void {
  const entry = running;
  if (!entry) return;
  running = null;
  entry.controller.abort();
  changed();
}
