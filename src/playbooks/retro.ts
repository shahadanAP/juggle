// Semester retrospective (FR-18): a calm record of the term, not a report card.
// Pure: "so far" is measured up to the latest thing the student reported (a check-in, a weekly
// review or a block marked done), never against the clock.
import { DateTime } from 'luxon';
import type { Goal, PaceKey, PlanBlock, PlannerInput, Retrospective, ScheduleResult } from '../types/index.js';
import { gradeStatus } from './grades.js';
import { fmtHours, round1, slotHours, targetNumber, tzOf } from './time.js';

const hoursOf = (b: PlanBlock): number => {
  const h = (Date.parse(b.end) - Date.parse(b.start)) / 3_600_000;
  return Number.isFinite(h) && h > 0 ? h : 0;
};

/** The kind of work behind a block's task, for estimate accuracy (carry-overs count as their source). */
function paceKeyOf(input: PlannerInput, taskId: string): PaceKey | null {
  const id = taskId.replace(/^(carry:)+/, '').replace(/(#\d+)+$/, '');
  if (id.startsWith('upkeep:')) return 'upkeep';
  if (id.startsWith('app:')) return 'application';
  const d = input.courses.flatMap((c) => c.deliverables).find((x) => `prep:${x.id}` === id);
  return d?.type ?? null;
}

/** 1 for done, 0.5 for partly done, 0 for not done, null when the student never said. */
function answerFor(input: PlannerInput, block: PlanBlock): number | null {
  if (block.done) return 1;
  let answer: number | null = null;
  for (const r of input.weeklyReviews) {
    const a = r.results[block.id];
    if (a) answer = a === 'done' ? 1 : a === 'partial' ? 0.5 : 0;
  }
  for (const c of input.checkins) {
    const a = c.results[block.id];
    if (a) answer = a === 'done' ? 1 : a === 'partly' ? 0.5 : 0;
  }
  return answer;
}

/** The end of the latest day the student reported on (ms), or null if they never did. */
function reportedUntil(input: PlannerInput, blocks: PlanBlock[]): number | null {
  const zone = tzOf(input);
  const ends: number[] = [];
  for (const c of input.checkins) ends.push(DateTime.fromISO(c.date, { zone }).endOf('day').toMillis());
  for (const r of input.weeklyReviews) ends.push(DateTime.fromISO(r.weekStart, { zone }).plus({ days: 6 }).endOf('day').toMillis());
  for (const b of blocks) if (b.done) ends.push(Date.parse(b.end));
  const valid = ends.filter(Number.isFinite);
  return valid.length ? Math.max(...valid) : null;
}

const SENT_STAGES = new Set(['applied', 'interview', 'offer', 'rejected']);

function goalLine(input: PlannerInput, goal: Goal): { hit: boolean; note: string } {
  const n = targetNumber(goal.target);
  switch (goal.type) {
    case 'career': {
      const sent = input.applications.filter((a) => SENT_STAGES.has(a.stage) || !!a.submittedAt).length;
      if (n === null) return { hit: sent > 0, note: `${sent} application${sent === 1 ? '' : 's'} sent.` };
      return { hit: sent >= n, note: `${sent} of ${n} applications sent.` };
    }
    case 'academic': {
      const graded = input.courses
        .map((c) => gradeStatus(c, input.grades))
        .filter((s) => s.currentPct !== null);
      if (!graded.length) return { hit: false, note: 'No marks entered yet, so this one is still open.' };
      const ok = graded.filter((s) => s.onTrack).length;
      return {
        hit: ok === graded.length,
        note: `${ok} of ${graded.length} graded course${graded.length === 1 ? '' : 's'} at or above the target band.`,
      };
    }
    case 'work': {
      const usual = round1(input.shiftPatterns.reduce((s, p) => s + slotHours(p) * (p.recurrence === 'biweekly' ? 0.5 : 1), 0));
      if (n === null) return { hit: true, note: `Usual shifts came to ${fmtHours(usual)} a week.` };
      return usual <= n + 1e-9
        ? { hit: true, note: `Usual shifts came to ${fmtHours(usual)} a week, within ${fmtHours(n)}.` }
        : { hit: false, note: `Usual shifts came to ${fmtHours(usual)} a week, over the ${fmtHours(n)} you set.` };
    }
    case 'personal':
    default: {
      const kept = input.protectedBlocks.length;
      return kept
        ? { hit: true, note: 'Your protected time stayed free in every plan.' }
        : { hit: false, note: 'No protected time was set this term.' };
    }
  }
}

/**
 * - `plannedH` / `doneH`: hours of the blocks up to the latest report; partly done counts as half.
 * - `completionPct`: done ÷ planned, whole percent (0 when nothing was planned yet).
 * - `goals`: each goal hit or missed, with a one-line note.
 * - `estimateAccuracy`: per kind of work, planned vs actual hours from the weekly reviews.
 */
export function retrospective(input: PlannerInput, schedule: ScheduleResult): Retrospective {
  const blocks = schedule.blocks.filter((b) => b.kind !== 'buffer');
  const until = reportedUntil(input, blocks);
  const past = until === null ? [] : blocks.filter((b) => Date.parse(b.end) <= until || answerFor(input, b) !== null);

  let planned = 0;
  let done = 0;
  for (const b of past) {
    const h = hoursOf(b);
    planned += h;
    done += h * (answerFor(input, b) ?? 0);
  }

  const totals = new Map<PaceKey, { plannedH: number; actualH: number }>();
  const byId = new Map(schedule.blocks.map((b) => [b.id, b]));
  for (const review of input.weeklyReviews) {
    const plannedByTask = new Map<string, number>();
    for (const [blockId, answer] of Object.entries(review.results)) {
      const b = byId.get(blockId);
      if (!b || answer === 'skipped') continue;
      plannedByTask.set(b.taskId, (plannedByTask.get(b.taskId) ?? 0) + hoursOf(b));
    }
    for (const [taskId, plannedH] of plannedByTask) {
      const actual = review.actualHours[taskId];
      const key = paceKeyOf(input, taskId);
      if (!key || actual === undefined || !Number.isFinite(actual) || actual < 0) continue;
      const sum = totals.get(key) ?? { plannedH: 0, actualH: 0 };
      totals.set(key, { plannedH: sum.plannedH + plannedH, actualH: sum.actualH + actual });
    }
  }

  const plannedH = round1(planned);
  const doneH = round1(done);
  return {
    plannedH,
    doneH,
    completionPct: planned > 0 ? Math.round((done / planned) * 100) : 0,
    goals: input.goals.map((g) => ({ goalId: g.id, title: g.title, ...goalLine(input, g) })),
    estimateAccuracy: [...totals]
      .map(([key, t]) => ({ key, plannedH: round1(t.plannedH), actualH: round1(t.actualH) }))
      .sort((a, b) => a.key.localeCompare(b.key)),
  };
}
