// Learned pace (FR-10): each weekly review nudges the time estimate for each kind of work towards
// what the student actually needed. P ← P × (0.7 + 0.3 × actual ÷ planned), kept between 0.6 and 1.8.
import type { PaceKey, PlanBlock, PlannerInput, ScheduleResult, WeeklyReview } from '../types/index.js';
import { elapsedHours, instantMs, localDateOf, mondayOf, roundH, zoneOf } from './time.js';

const MIN_PACE = 0.6;
const MAX_PACE = 1.8;

/** The kind of work a task is, for pace. Carried-over work counts as the work it came from. */
export function paceKeyOf(input: PlannerInput, taskId: string): PaceKey | null {
  const id = taskId.replace(/^(carry:)+/, '').replace(/(#\d+)+$/, '');
  if (id.startsWith('upkeep:')) return 'upkeep';
  if (id.startsWith('app:')) return 'application';
  const deliverable = input.courses.flatMap((c) => c.deliverables).find((d) => `prep:${d.id}` === id);
  return deliverable?.type ?? null;
}

/** Planned hours of the review week's blocks the student answered done or partial, by task. */
function plannedWorked(input: PlannerInput, review: WeeklyReview, blocks: PlanBlock[]): Map<string, number> {
  const zone = zoneOf(input);
  const planned = new Map<string, number>();
  for (const b of blocks) {
    const answer = review.results[b.id];
    if (mondayOf(localDateOf(b.start, zone)) !== review.weekStart || (answer !== 'done' && answer !== 'partial')) continue;
    planned.set(b.taskId, (planned.get(b.taskId) ?? 0) + elapsedHours(instantMs(b.start), instantMs(b.end)));
  }
  return planned;
}

export function updatePace(input: PlannerInput, review: WeeklyReview, schedule: ScheduleResult): PlannerInput {
  const totals = new Map<PaceKey, { planned: number; actual: number }>();
  for (const [taskId, planned] of plannedWorked(input, review, schedule.blocks)) {
    const key = paceKeyOf(input, taskId);
    const actual = review.actualHours[taskId];
    if (!key || actual === undefined || !Number.isFinite(actual) || actual < 0) continue;
    const sum = totals.get(key) ?? { planned: 0, actual: 0 };
    totals.set(key, { planned: sum.planned + planned, actual: sum.actual + actual });
  }
  const pace = { ...input.pace };
  for (const [key, { planned, actual }] of totals) {
    const next = (pace[key] ?? 1) * (0.7 + (0.3 * actual) / planned);
    pace[key] = roundH(Math.min(MAX_PACE, Math.max(MIN_PACE, next)));
  }
  const reviews = [...input.weeklyReviews.filter((r) => r.weekStart !== review.weekStart), review];
  return { ...input, pace, weeklyReviews: reviews };
}
