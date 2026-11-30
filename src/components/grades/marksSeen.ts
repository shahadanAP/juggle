import { readLocal, writeLocal, type LocalScope } from '../../lib/localData';

const SEEN = 'grades:d2lMarksSeen';

/** D2L marks the student looked at and left out, so they aren't offered as new again. */
export function readMarksSeen(scope: LocalScope): ReadonlySet<string> {
  const raw = readLocal<unknown>(scope, SEEN, []);
  return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
}

export function addMarksSeen(scope: LocalScope, keys: string[]): ReadonlySet<string> {
  const next = new Set([...readMarksSeen(scope), ...keys]);
  writeLocal(scope, SEEN, [...next]);
  return next;
}
