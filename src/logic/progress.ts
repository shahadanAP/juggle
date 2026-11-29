// How much of a planned block can be treated as handled. A plan is not proof: the student may have
// been busy, away, or simply skipped it, so a block that is over counts only if they said so.
import type { PlanBlock, PlannerInput } from '../types/index.js';
import { addDays, elapsedHours, instantMs, localDateOf, toIso, zoneOf } from './time.js';

/**
 * The student's answers about this block. Ids are reused when a plan is rebuilt, so an answer given
 * before the block's day was about an earlier block and is ignored. So is one dated after today.
 */
function answersFor(input: PlannerInput, block: PlanBlock, fromMs: number): string[] {
  const zone = zoneOf(input);
  const day = localDateOf(block.start, zone);
  const today = localDateOf(toIso(fromMs), zone);
  const checkins = input.checkins.filter((c) => day <= c.date && c.date <= today);
  const reviews = input.weeklyReviews.filter((r) => day <= addDays(r.weekStart, 6) && r.weekStart <= today);
  return [...checkins, ...reviews].flatMap((entry) => {
    const answer = entry.results[block.id];
    return answer ? [answer] : [];
  });
}

/**
 * The share of a block's hours that counts towards its task: 1, 0.5 or 0.
 * Marked done or answered "done" → 1; "partly" → 0.5; "not done" or "skipped" → 0. With no answer, a
 * block that is still ahead or in progress counts as planned, and one that is over counts for nothing.
 */
export function countedShare(input: PlannerInput, block: PlanBlock, fromMs: number): number {
  if (block.done) return 1;
  const answers = answersFor(input, block, fromMs);
  if (answers.includes('done')) return 1;
  if (answers.some((a) => a === 'partly' || a === 'partial')) return 0.5;
  if (answers.length > 0) return 0;
  return instantMs(block.end) > fromMs ? 1 : 0;
}

/**
 * Hours of a task already handled by locked blocks (see `countedShare`). A block whose unfinished part
 * was carried over to its own task counts in full here.
 */
export function handledHours(
  input: PlannerInput,
  locked: PlanBlock[],
  taskId: string,
  fromMs: number,
  carried: ReadonlySet<string> = new Set(),
): number {
  const share = (b: PlanBlock) => (carried.has(b.id) ? 1 : countedShare(input, b, fromMs));
  return locked
    .filter((b) => b.taskId === taskId)
    .reduce((sum, b) => sum + elapsedHours(instantMs(b.start), instantMs(b.end)) * share(b), 0);
}
