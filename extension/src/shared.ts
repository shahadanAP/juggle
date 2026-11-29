/** Settings shared by the extension's parts. Keep in step with manifest.json. */
import type { D2lSnapshot } from '../../src/types';

export const D2L_HOST = 'd2l.ucalgary.ca';
export const D2L_HOME = `https://${D2L_HOST}/d2l/home`;
export const JUGGLE_URL = 'https://juggle-delta.vercel.app';

/** Juggle pages allowed to ask for the snapshot (also listed in manifest `externally_connectable`). */
export const JUGGLE_ORIGINS = ['https://juggle-delta.vercel.app', 'http://localhost:5173', 'http://localhost:4173'];

/** Read on its own at most this often; "Read now" skips the wait. */
export const READ_EVERY_MS = 6 * 60 * 60 * 1000;
/** A read that started longer ago than this has died (tab closed). */
export const READ_STUCK_MS = 2 * 60 * 1000;
/** A "read now" ask is kept this long for a D2L tab that's still loading. */
export const ASK_KEEPS_MS = 5 * 60 * 1000;

export type ReadError = 'signed-out' | 'no-api' | 'failed';

/** What's kept in chrome.storage.local. Never cookies or tokens: only what was read. */
export interface Stored {
  snapshot?: D2lSnapshot | null;
  error?: ReadError | null;
  /** When the running read started, or null. */
  readingSince?: number | null;
  /** When Juggle or the popup asked for a read that hasn't started yet. */
  askedAt?: number | null;
}
export const STORED_KEYS = ['snapshot', 'error', 'readingSince', 'askedAt'] as const;

export function isReading(s: Stored, now: number): boolean {
  return !!s.readingSince && now - s.readingSince < READ_STUCK_MS;
}
