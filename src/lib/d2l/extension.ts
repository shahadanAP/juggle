/**
 * The Juggle page talking to the Juggle Chrome extension (extension/). The page can only reach it
 * when the extension is installed and lists this site in `externally_connectable`; anywhere else
 * (Safari, Firefox, phones, not installed) every call answers "not there" within 1.5 s.
 */
import type { D2lSnapshot } from '../../types';

/** Pinned by the `key` in extension/manifest.json, so it's the same on every computer. */
export const EXT_ID = 'alknekgkhccamkahfkiljemcfhoagkei';
/** Where testers find the load-unpacked steps. */
export const EXT_INSTALL_URL = 'https://github.com/shahadanAP/juggle/tree/main/extension#install';
const TIMEOUT_MS = 1500;

export type ExtensionMessage = { type: 'juggle:hello' } | { type: 'juggle:snapshot' } | { type: 'juggle:refresh' };

/** Why the last read in D2L didn't work, as the extension reports it. */
export type ExtensionReadError = 'signed-out' | 'no-api' | 'failed';

export interface ExtensionStatus {
  version: string;
  snapshot: D2lSnapshot | null;
  /** The last read failed (the snapshot, if any, is from before). */
  error: ExtensionReadError | null;
  /** A read is running in a D2L tab right now. */
  reading: boolean;
}

interface ChromeRuntime {
  sendMessage: (id: string, message: unknown, callback: (response: unknown) => void) => void;
  lastError?: { message?: string };
}

function runtime(): ChromeRuntime | null {
  const rt = (globalThis as { chrome?: { runtime?: Partial<ChromeRuntime> } }).chrome?.runtime;
  return rt && typeof rt.sendMessage === 'function' ? (rt as ChromeRuntime) : null;
}

/** Sends one message; null when there's no extension, it errors, or it doesn't answer in time. */
export function sendToExtension(message: ExtensionMessage, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  const rt = runtime();
  if (!rt) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    try {
      rt.sendMessage(EXT_ID, message, (response) => {
        clearTimeout(timer);
        // Reading lastError tells Chrome the failure was handled ("receiving end does not exist").
        resolve(rt.lastError ? null : response);
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNumOrNull = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v));

/** Checks a snapshot from the extension before the page uses it. */
export function isSnapshot(v: unknown): v is D2lSnapshot {
  if (!isObj(v) || v.version !== 1 || !isStr(v.readAt) || !isStr(v.host) || !Array.isArray(v.courses) || !Array.isArray(v.items) || !Array.isArray(v.skipped)) return false;
  const courses = v.courses.every((c) => isObj(c) && typeof c.orgUnitId === 'number' && isStr(c.code) && isStr(c.name));
  const items = v.items.every(
    (i) => isObj(i) && typeof i.orgUnitId === 'number' && isStr(i.id) && isStr(i.title) && (i.due === null || isStr(i.due)) && ['dropbox', 'quiz', 'calendar'].includes(i.source as string),
  );
  const grades =
    v.grades === undefined ||
    (Array.isArray(v.grades) &&
      v.grades.every((g) => isObj(g) && typeof g.orgUnitId === 'number' && typeof g.gradeObjectId === 'number' && isStr(g.name) && isNumOrNull(g.pointsNumerator) && isNumOrNull(g.pointsDenominator) && isNumOrNull(g.weight)));
  return courses && items && grades;
}

/** Is the extension installed (and does it know this site)? Returns its version, or null. */
export async function extensionVersion(): Promise<string | null> {
  const r = await sendToExtension({ type: 'juggle:hello' });
  return isObj(r) && r.ok === true && isStr(r.version) ? r.version : null;
}

/** What the extension last read from D2L. Null when there's no extension. */
export async function getExtensionStatus(): Promise<ExtensionStatus | null> {
  const r = await sendToExtension({ type: 'juggle:snapshot' });
  if (!isObj(r) || r.ok !== true) return null;
  const error = r.error === 'signed-out' || r.error === 'no-api' || r.error === 'failed' ? r.error : null;
  return { version: isStr(r.version) ? r.version : '', snapshot: isSnapshot(r.snapshot) ? r.snapshot : null, error, reading: r.reading === true };
}

/** Asks the extension to read D2L now: it uses an open D2L tab, or opens one. */
export async function askExtensionToRead(): Promise<boolean> {
  const r = await sendToExtension({ type: 'juggle:refresh' }, 3000);
  return isObj(r) && r.ok === true;
}
