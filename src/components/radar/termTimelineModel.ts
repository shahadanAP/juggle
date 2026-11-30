import { DateTime } from 'luxon';
import { toLocalDate } from '../../lib/format';
import type { DeliverableType, ISODate, PlannerInput } from '../../types';

/** One dated thing on a term timeline: an exam sitting or a deadline. */
export interface TimelineMark {
  id: string;
  date: ISODate;
  code: string;
  courseName: string;
  title: string;
  kind: DeliverableType;
  /** "7:00 pm", or null when the syllabus gave no time (stored as 23:59). */
  time: string | null;
  done: boolean;
  /** Shown for context only (exams on the deadline chart): no label of its own. */
  context?: boolean;
}

/** The stretch between two neighbouring dates on the line. */
export interface TimelineGap {
  from: ISODate;
  to: ISODate;
  /** Whole calendar days from `from` to `to`. */
  days: number;
  /** Full days in between (days - 1), the number a student plans around. */
  between: number;
  /** 0–1 full days between: no real room to prepare. */
  tight: boolean;
  /** Starts at today: the countdown to the next item. */
  fromToday: boolean;
}

/** Neighbouring dates with at most one full day between them. */
export interface TimelineRun {
  from: ISODate;
  to: ISODate;
  marks: TimelineMark[];
  /** Calendar days the run covers, both ends included. */
  span: number;
}

const EXAMS: DeliverableType[] = ['midterm', 'final'];
const DEADLINES: DeliverableType[] = ['assignment', 'project', 'case_report', 'quiz'];

export function daysFrom(a: ISODate, b: ISODate): number {
  return Math.round(DateTime.fromISO(b, { zone: 'utc' }).diff(DateTime.fromISO(a, { zone: 'utc' }), 'days').days);
}

function marksOf(input: PlannerInput, tz: string, kinds: DeliverableType[], context = false): TimelineMark[] {
  const out = new Map<string, TimelineMark>();
  const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  for (const course of input.courses) {
    for (const item of course.deliverables) {
      if (!item.due || item.status === 'TBA' || !kinds.includes(item.type)) continue;
      const due = DateTime.fromISO(item.due, { setZone: true }).setZone(tz);
      const mark: TimelineMark = {
        id: item.id,
        date: toLocalDate(item.due, tz),
        code: course.code,
        courseName: course.name,
        title: item.title,
        kind: item.type,
        time: due.toFormat('HH:mm') === '23:59' ? null : due.toFormat('h:mm a').toLowerCase(),
        done: item.status === 'done',
        context: context || undefined,
      };
      // An outline and a calendar import can describe the same sitting with different ids.
      // Keep one visible mark when the course, type, title, local date and time all match.
      const key = [normalize(mark.code), mark.kind, normalize(mark.title), mark.date, mark.time ?? 'no time'].join('|');
      const existing = out.get(key);
      if (!existing || (!existing.done && mark.done)) out.set(key, mark);
    }
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));
}

export const examMarks = (input: PlannerInput, tz: string) => marksOf(input, tz, EXAMS);
export const deadlineMarks = (input: PlannerInput, tz: string) => marksOf(input, tz, DEADLINES);
/** Exams drawn faintly on the deadline chart, so a deadline next to an exam shows up. */
export const examContext = (input: PlannerInput, tz: string) => marksOf(input, tz, EXAMS, true);

/** Exams with no date yet (status TBA), so the page can say they're missing rather than hide them. */
export function undatedExams(input: PlannerInput): { id: string; courseId: string; code: string; title: string; kind: DeliverableType }[] {
  return input.courses.flatMap((c) => c.deliverables.filter((d) => EXAMS.includes(d.type) && (!d.due || d.status === 'TBA')).map((d) => ({ id: d.id, courseId: c.id, code: c.code, title: d.title, kind: d.type })));
}

/** Gaps between every pair of neighbouring distinct dates, with today slotted in as a stop. */
export function timelineGaps(dates: ISODate[], today: ISODate | null): TimelineGap[] {
  const stops = [...new Set([...dates, ...(today ? [today] : [])])].sort();
  const gaps: TimelineGap[] = [];
  for (let i = 1; i < stops.length; i++) {
    const days = daysFrom(stops[i - 1], stops[i]);
    const between = Math.max(0, days - 1);
    const fromToday = stops[i - 1] === today;
    // Touching today isn't a squeeze between two items, so it never counts as tight.
    const touchesToday = fromToday || stops[i] === today;
    gaps.push({ from: stops[i - 1], to: stops[i], days, between, tight: !touchesToday && between <= 1, fromToday });
  }
  return gaps;
}

/** Runs of 2+ marks whose neighbouring dates have at most `maxBetween` full days between them. */
export function timelineRuns(marks: TimelineMark[], maxBetween = 1): TimelineRun[] {
  const sorted = [...marks].sort((a, b) => a.date.localeCompare(b.date));
  const runs: TimelineRun[] = [];
  let cur: TimelineMark[] = [];
  const flush = () => {
    if (cur.length > 1) runs.push({ from: cur[0].date, to: cur.at(-1)!.date, marks: cur, span: daysFrom(cur[0].date, cur.at(-1)!.date) + 1 });
    cur = [];
  };
  for (const m of sorted) {
    if (cur.length > 0 && daysFrom(cur.at(-1)!.date, m.date) - 1 > maxBetween) flush();
    cur.push(m);
  }
  flush();
  return runs;
}

/** The first mark on or after today that isn't done. */
export function nextMark(marks: TimelineMark[], today: ISODate): TimelineMark | null {
  return marks.filter((m) => !m.context && !m.done && m.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}

/**
 * Stacks labels into rows so none overlap: each label takes the lowest row where it clears the
 * previous label in that row by `pad` px. Labels are given in x order; returns each one's row.
 */
export function stackLabels(
  boxes: { x: number; w: number }[],
  pad = 6,
  /** Space already taken from row 0 up (e.g. the student standing at today). */
  reserved: { x: number; w: number; rows: number }[] = [],
): number[] {
  const rows: [number, number][][] = [];
  const free = (r: number, l: number, rr: number) => !(rows[r] ?? []).some(([a, b]) => l < b + pad && rr + pad > a);
  const take = (r: number, l: number, rr: number) => (rows[r] ??= []).push([l, rr]);
  for (const b of reserved) for (let r = 0; r < b.rows; r++) take(r, b.x - b.w / 2, b.x + b.w / 2);
  return boxes.map(({ x, w }) => {
    const l = x - w / 2;
    const rr = x + w / 2;
    let r = 0;
    while (!free(r, l, rr)) r++;
    take(r, l, rr);
    return r;
  });
}

/** One stop on the line: a single item, or neighbours too close to label separately. */
export interface TimelineGroup {
  marks: TimelineMark[];
  from: ISODate;
  to: ISODate;
  /** Some neighbours in it have 0–1 full days between them. */
  tight: boolean;
}

/**
 * Merges marks into stops so labels never overlap: neighbours with 0–1 full days between always
 * share a stop, and so do stops whose labels (centred under them, `widthOf` px wide) would touch.
 */
export function groupMarks(
  marks: TimelineMark[],
  xOf: (date: ISODate) => number,
  widthOf: (marks: TimelineMark[], tight: boolean) => number,
  pad = 12,
): TimelineGroup[] {
  const make = (ms: TimelineMark[]): TimelineGroup => {
    const sorted = [...ms].sort((a, b) => a.date.localeCompare(b.date));
    const tight = sorted.some((m, i) => i > 0 && daysFrom(sorted[i - 1].date, m.date) - 1 <= 1);
    return { marks: sorted, from: sorted[0].date, to: sorted.at(-1)!.date, tight };
  };
  let groups: TimelineGroup[] = [];
  for (const m of [...marks].sort((a, b) => a.date.localeCompare(b.date))) {
    const last = groups.at(-1);
    if (last && daysFrom(last.to, m.date) - 1 <= 1) groups[groups.length - 1] = make([...last.marks, m]);
    else groups.push(make([m]));
  }
  const centre = (g: TimelineGroup) => (xOf(g.from) + xOf(g.to)) / 2;
  for (let changed = true; changed; ) {
    changed = false;
    const next: TimelineGroup[] = [];
    for (const g of groups) {
      const prev = next.at(-1);
      if (prev && centre(g) - centre(prev) < (widthOf(prev.marks, prev.tight) + widthOf(g.marks, g.tight)) / 2 + pad) {
        next[next.length - 1] = make([...prev.marks, ...g.marks]);
        changed = true;
      } else next.push(g);
    }
    groups = next;
  }
  return groups;
}
