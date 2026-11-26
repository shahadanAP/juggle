/** Tiny event bus: api.ts raises it when a response has `wellbeing: true`; WellbeingHost shows the modal. */
const listeners = new Set<() => void>();

export function raiseWellbeing(): void {
  for (const fn of listeners) fn();
}

export function onWellbeing(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** True when a parsed JSON body carries the flag. */
export function hasWellbeingFlag(body: unknown): boolean {
  return typeof body === 'object' && body !== null && (body as Record<string, unknown>).wellbeing === true;
}
