/**
 * Small per-device data that isn't part of UserState (e.g. mock-interview score history, link tokens
 * the student created). Namespaced per account, cleared by "Delete my data", included in exports.
 * The demo never touches storage: pass scope `null` and reads return the fallback, writes are dropped.
 */
const PREFIX = 'juggle:';

/** Use `useApp().user?.id ?? null` when mode is 'signedIn', otherwise null. */
export type LocalScope = string | null;

export function readLocal<T>(scope: LocalScope, key: string, fallback: T): T {
  if (!scope) return fallback;
  try {
    const raw = localStorage.getItem(`${PREFIX}${scope}:${key}`);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeLocal(scope: LocalScope, key: string, value: unknown): void {
  if (!scope) return;
  try {
    localStorage.setItem(`${PREFIX}${scope}:${key}`, JSON.stringify(value));
  } catch {
    // Storage full or blocked: this data is optional.
  }
}

export function removeLocal(scope: LocalScope, key: string): void {
  if (!scope) return;
  try {
    localStorage.removeItem(`${PREFIX}${scope}:${key}`);
  } catch {
    /* ignore */
  }
}

function keysOf(scope: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith(`${PREFIX}${scope}:`)) out.push(k);
  }
  return out;
}

export function clearLocal(scope: LocalScope): void {
  if (!scope) return;
  try {
    for (const k of keysOf(scope)) localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}

/**
 * Everything stored for this account on this device, for the export file.
 * Keys that hold a link secret must start with "secret:" and are left out.
 */
export function exportLocal(scope: LocalScope): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!scope) return out;
  try {
    for (const k of keysOf(scope)) {
      const name = k.slice(`${PREFIX}${scope}:`.length);
      if (!name.startsWith('secret:')) out[name] = JSON.parse(localStorage.getItem(k) ?? 'null') as unknown;
    }
  } catch {
    /* ignore */
  }
  return out;
}
