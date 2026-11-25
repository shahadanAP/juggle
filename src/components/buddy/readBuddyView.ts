import { formatWeekRange } from '../../lib/format';

export interface BuddyShown {
  name: string;
  week: string;
  pct: number;
}

/** Picks out only the three things a buddy may see. Null when the answer can't be used. */
export function readBuddyView(body: unknown): BuddyShown | null {
  if (typeof body !== 'object' || body === null) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.displayName !== 'string' || b.displayName.trim() === '') return null;
  if (typeof b.weekStart !== 'string' || typeof b.completionPct !== 'number' || !Number.isFinite(b.completionPct)) return null;
  const week = formatWeekRange(b.weekStart);
  if (week === '–') return null;
  return { name: b.displayName.trim(), week, pct: Math.round(Math.min(100, Math.max(0, b.completionPct))) };
}
