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

/** Every answer the student gave, by block id: 1 done, 0.5 partly, 0 not done. Check-ins win over reviews. */
function answers(input: PlannerInput): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of input.weeklyReviews) {
    for (const [id, a] of Object.entries(r.results)) out.set(id, a === 'done' ? 1 : a === 'partial' ? 0.5 : 0);
  }
  for (const c of input.checkins) {
    for (const [id, a] of Object.entries(c.results)) out.set(id, a === 'done' ? 1 : a === 'partly' ? 0.5 : 0);
  }
  return out;
}

/** A block id is its task id plus `#n`. */
const taskOf = (blockId: string): string => blockId.replace(/(#\d+)+$/, '');
const familyOf = (taskId: string): string => taskId.replace(/^(carry:)+/, '').split(':')[0] ?? '';

/**
 * Hours for a reported block that is no longer in the plan (the plan only keeps what is still
 * ahead, e.g. right after a rebuild): the plan's usual block length for that kind of work.
 */
function usualHours(blocks: PlanBlock[]): (taskId: string) => number {
  const sums = new Map<string, { h: number; n: number }>();
  let all = 0;
  for (const b of blocks) {
    const f = familyOf(b.taskId);
    const cur = sums.get(f) ?? { h: 0, n: 0 };
    sums.set(f, { h: cur.h + hoursOf(b), n: cur.n + 1 });
    all += hoursOf(b);
  }
  const fallback = blocks.length ? all / blocks.length : 1;
  return (taskId) => {
    const s = sums.get(familyOf(taskId));
    return s && s.n ? s.h / s.n : fallback;
  };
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
  const byId = new Map(schedule.blocks.map((b) => [b.id, b]));
  const said = answers(input);
  const usual = usualHours(blocks);
  const until = reportedUntil(input, blocks);

  // Blocks in the plan up to the latest report (or answered, or marked done)…
  let planned = 0;
  let done = 0;
  for (const b of blocks) {
    const answer = b.done ? 1 : said.get(b.id);
    if (answer === undefined && (until === null || Date.parse(b.end) > until)) continue;
    const h = hoursOf(b);
    planned += h;
    done += h * (answer ?? 0);
  }
  // …plus answered blocks the plan no longer holds. Buffers are never counted.
  for (const [id, answer] of said) {
    if (byId.has(id) || familyOf(taskOf(id)) === 'buffer') continue;
    const h = usual(taskOf(id));
    planned += h;
    done += h * answer;
  }

  const totals = new Map<PaceKey, { plannedH: number; actualH: number }>();
  for (const review of input.weeklyReviews) {
    const plannedByTask = new Map<string, number>();
    for (const [blockId, answer] of Object.entries(review.results)) {
      if (answer === 'skipped') continue;
      const b = byId.get(blockId);
      const taskId = b?.taskId ?? taskOf(blockId);
      plannedByTask.set(taskId, (plannedByTask.get(taskId) ?? 0) + (b ? hoursOf(b) : usual(taskId)));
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
