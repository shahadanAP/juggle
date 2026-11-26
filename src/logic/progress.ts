// How much of a planned block can be treated as handled. A plan is not proof: the student may have
// been busy, away, or simply skipped it, so a block that is over counts only if they said so.
import type { PlanBlock, PlannerInput } from '../types';
import { instantMs } from './time.js';

/** Every answer the student has given about one block, from check-ins and weekly reviews. */
function answersFor(input: PlannerInput, blockId: string): string[] {
  return [...input.checkins, ...input.weeklyReviews].flatMap((entry) => {
    const answer = entry.results[blockId];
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
  const answers = answersFor(input, block.id);
  if (answers.includes('done')) return 1;
  if (answers.some((a) => a === 'partly' || a === 'partial')) return 0.5;
  if (answers.length > 0) return 0;
  return instantMs(block.end) > fromMs ? 1 : 0;
}
