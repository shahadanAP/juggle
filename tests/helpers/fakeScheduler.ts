// A tiny, slow, obviously-correct greedy scheduler used ONLY to test the test helpers:
// if this passes every invariant on random inputs, the generators and checks have no false alarms.
// It is not Juggle's scheduler (that's Abdul's src/logic) and is never imported by the app.
import { DateTime } from 'luxon';
import type { PlanBlock, PlannerInput, ScheduleResult, UnplacedItem } from '../../src/types';
import { busyIntervals, expectedTasks, type Interval } from './scheduleInvariants';

const HALF_HOUR = 30 * 60_000;
const HOUR = 60 * 60_000;
const BREAK = 15 * 60_000;

export function fakeSchedule(input: PlannerInput, opts: { from: string }): ScheduleResult {
  const zone = input.profile.timezone;
  const from = DateTime.fromISO(opts.from, { zone: 'utc' }).toMillis();
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const lo = toMin(input.profile.preferredStudyStart);
  const hi = toMin(input.profile.preferredStudyEnd);
  const dayKey = (t: number) => DateTime.fromMillis(t, { zone }).toISODate() as string;

  // Busy intervals indexed by every local day they touch, so each slot test is cheap.
  const busyByDay = new Map<string, Interval[]>();
  for (const b of busyIntervals(input)) {
    for (let d = DateTime.fromMillis(b.start, { zone }).startOf('day'); d.toMillis() < b.end; d = d.plus({ days: 1 })) {
      const k = d.toISODate() as string;
      busyByDay.set(k, [...(busyByDay.get(k) ?? []), b]);
    }
  }
  const placedByDay = new Map<string, { s: number; e: number }[]>();
  const blocks: PlanBlock[] = [];
  const unplaced: UnplacedItem[] = [];

  const fits = (start: number, end: number) => {
    const s = DateTime.fromMillis(start, { zone });
    const e = DateTime.fromMillis(end, { zone });
    const day = s.toISODate() as string;
    if (day !== e.toISODate()) return false;
    if (s.hour * 60 + s.minute < lo || e.hour * 60 + e.minute > hi) return false;
    const mine = placedByDay.get(day) ?? [];
    if (mine.length + 1 > input.profile.maxFlexHoursPerDay) return false;
    if ((busyByDay.get(day) ?? []).some((b) => start < b.end && b.start < end)) return false;
    if (mine.some((b) => start < b.e && b.s < end)) return false;
    // keep a 15-minute break after 2 back-to-back chunks (looking at both sides of the new chunk)
    const sorted = [...mine, { s: start, e: end }].sort((a, b) => a.s - b.s);
    let run = 1;
    for (let i = 1; i < sorted.length; i++) {
      run = sorted[i].s - sorted[i - 1].e < BREAK ? run + 1 : 1;
      if (run >= 3) return false;
    }
    return true;
  };

  const tasks = expectedTasks(input).filter((t) => t.required).sort((a, b) => a.due - b.due || a.taskId.localeCompare(b.taskId));
  for (const t of tasks) {
    const chunks = Math.ceil(t.hours - 1e-9);
    let placed = 0;
    let cursor = from + ((HALF_HOUR - (from % HALF_HOUR)) % HALF_HOUR); // first half hour on/after `from`
    while (placed < chunks && cursor + HOUR <= t.due) {
      if (fits(cursor, cursor + HOUR)) {
        blocks.push({
          id: `${t.taskId}#${placed + 1}`,
          taskId: t.taskId,
          title: t.taskId,
          kind: t.taskId.startsWith('app:') ? 'application' : t.taskId.startsWith('buffer:') ? 'buffer' : 'study',
          start: new Date(cursor).toISOString().replace('.000Z', 'Z'),
          end: new Date(cursor + HOUR).toISOString().replace('.000Z', 'Z'),
          pinned: false,
          done: false,
        });
        const k = dayKey(cursor);
        placedByDay.set(k, [...(placedByDay.get(k) ?? []), { s: cursor, e: cursor + HOUR }]);
        placed++;
        cursor += HOUR;
      } else {
        cursor += HALF_HOUR;
      }
    }
    if (placed < chunks) unplaced.push({ taskId: t.taskId, title: t.taskId, hours: chunks - placed, reason: 'No free time before it is due' });
  }
  blocks.sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || a.id.localeCompare(b.id));
  return { blocks, unplaced, options: [] };
}
