import { DateTime } from 'luxon';
import { weekStartOf } from '../../lib/format';
import { addDays, mondayOf, weekNumberOf } from '../../logic/time';
import type { DeliverableType, ISODate, PlannerInput } from '../../types';
import { deadlineMarks, daysFrom, examMarks } from '../radar/termTimelineModel';
import { TYPE } from '../today/dueDetails';

/** One course deadline or exam, with everything the Deadlines page shows about it. */
export interface Deadline {
  id: string;
  courseId: string;
  code: string;
  courseName: string;
  title: string;
  type: DeliverableType;
  typeLabel: string;
  date: ISODate;
  /** "7:00 pm", or null when the syllabus gave no time. */
  time: string | null;
  weightPct: number;
  done: boolean;
  /** Calendar days from today; negative once it has passed. */
  daysLeft: number;
  exam: boolean;
}

export interface DeadlineWeek {
  start: ISODate;
  /** Term week number; null for weeks outside the term. */
  number: number | null;
  days: { date: ISODate; items: Deadline[] }[];
  items: Deadline[];
  exams: number;
  current: boolean;
}

/** Either one week with something due, or a stretch of quiet weeks folded into one line. */
export type BoardRow = { kind: 'week'; week: DeadlineWeek } | { kind: 'quiet'; weeks: DeadlineWeek[] };

export function deadlinesOf(input: PlannerInput, tz: string, today: ISODate): Deadline[] {
  const byId = new Map(input.courses.flatMap((c) => c.deliverables.map((d) => [d.id, { c, d }] as const)));
  return [...examMarks(input, tz), ...deadlineMarks(input, tz)]
    .map((m) => {
      const { c, d } = byId.get(m.id)!;
      return {
        id: m.id,
        courseId: c.id,
        code: c.code,
        courseName: c.name,
        title: m.title,
        type: m.kind,
        typeLabel: TYPE[m.kind].label,
        date: m.date,
        time: m.time,
        weightPct: d.weightPct,
        done: m.done,
        daysLeft: daysFrom(today, m.date),
        exam: m.kind === 'midterm' || m.kind === 'final',
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || b.weightPct - a.weightPct || a.code.localeCompare(b.code));
}

/** Deliverables the syllabus gave no date for, so the page can list them instead of hiding them. */
/** Marked all term: there is no date to announce. */
const ONGOING = /participation|attendance|engagement|ongoing/i;

export function undated(input: PlannerInput): { id: string; code: string; title: string; exam: boolean }[] {
  return input.courses.flatMap((c) => c.deliverables.filter((d) => d.status !== 'done' && (!d.due || d.status === 'TBA') && !ONGOING.test(d.title)).map((d) => ({ id: d.id, code: c.code, title: d.title, exam: d.type === 'midterm' || d.type === 'final' })));
}

/** "2 exams", "1 exam". */
export const examCount = (n: number) => `${n} exam${n === 1 ? '' : 's'}`;

/** Still to come: due today or later and not marked done. */
export const isAhead = (d: Deadline) => d.daysLeft >= 0 && !d.done;

export function inDays(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

/**
 * Week rows from the first week that matters to the last deadline. Without `showPast` it starts at
 * this week. Weeks with nothing due are folded together; this week always stands on its own.
 */
export function boardRows(input: PlannerInput, items: Deadline[], today: ISODate, tz: string, showPast: boolean): BoardRow[] {
  if (items.length === 0) return [];
  const thisWeek = weekStartOf(today, tz);
  const first = showPast ? [mondayOf(input.semesterStart), weekStartOf(items[0].date, tz)].sort()[0] : thisWeek;
  const last = weekStartOf(items.at(-1)!.date, tz);
  const termStart = mondayOf(input.semesterStart);
  const termEnd = mondayOf(input.semesterEnd);
  const rows: BoardRow[] = [];
  for (let start = first; start <= last; start = addDays(start, 7)) {
    const days = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(start, i);
      return { date, items: items.filter((d) => d.date === date) };
    });
    const inWeek = days.flatMap((d) => d.items);
    const week: DeadlineWeek = {
      start,
      number: start >= termStart && start <= termEnd ? weekNumberOf(input, start) : null,
      days,
      items: inWeek,
      exams: inWeek.filter((d) => d.exam).length,
      current: start === thisWeek,
    };
    const prev = rows.at(-1);
    if (inWeek.length > 0 || week.current) rows.push({ kind: 'week', week });
    else if (prev?.kind === 'quiet') prev.weeks.push(week);
    else rows.push({ kind: 'quiet', weeks: [week] });
  }
  return rows;
}

export const shortDate = (date: ISODate, format = 'LLL d') => DateTime.fromISO(date, { zone: 'utc' }).toFormat(format, { locale: 'en-US' });

export interface Branch {
  courseId: string;
  code: string;
  name: string;
  items: Deadline[];
}

/** One branch per course, in the student's own course order. */
export function branchesOf(input: PlannerInput, items: Deadline[]): Branch[] {
  return input.courses.map((c) => ({ courseId: c.id, code: c.code, name: c.name, items: items.filter((d) => d.courseId === c.id) }));
}

export interface MapGroup {
  id: string;
  /** "This week", "November", or a course code. */
  title: string;
  subtitle: string;
  /** A plain warning when several things land within three days of each other. */
  headsUp: string | null;
  items: Deadline[];
}

/** The biggest pile-up: two or more still-open items within three days. */
export function headsUp(items: Deadline[]): string | null {
  const open = items.filter(isAhead);
  let best: Deadline[] = [];
  for (let i = 0; i < open.length; i++) {
    const run = open.slice(i).filter((d) => daysFrom(open[i].date, d.date) <= 2);
    if (run.length > best.length) best = run;
  }
  if (best.length < 2) return null;
  const days = daysFrom(best[0].date, best.at(-1)!.date) + 1;
  return days === 1 ? `${best.length} due on ${shortDate(best[0].date)}` : `${best.length} due within ${days} days`;
}

const things = (items: Deadline[]) => {
  if (items.length === 0) return 'Nothing due';
  const exams = items.filter((d) => d.exam).length;
  return `${items.length} due${exams ? `, ${examCount(exams)}` : ''}`;
};

/** The map's branches by time, soonest first: past, this week, next week, then month by month. */
export function groupsByWhen(items: Deadline[], today: ISODate, tz: string): MapGroup[] {
  const thisWeek = weekStartOf(today, tz);
  const nextWeek = addDays(thisWeek, 7);
  const groups = new Map<string, { title: string; items: Deadline[] }>();
  const put = (id: string, title: string, item?: Deadline) => {
    const group = groups.get(id) ?? { title, items: [] };
    if (item) group.items.push(item);
    groups.set(id, group);
  };
  const past = items.filter((d) => !isAhead(d));
  for (const item of past) put('past', 'Past and done', item);
  put('week', 'This week');
  for (const item of items.filter(isAhead)) {
    const week = weekStartOf(item.date, tz);
    if (week === thisWeek) put('week', 'This week', item);
    else if (week === nextWeek) put('next', 'Next week', item);
    else {
      const month = item.date.slice(0, 7);
      put(month, `${month === today.slice(0, 7) ? 'Later in ' : ''}${shortDate(item.date, 'LLLL')}`, item);
    }
  }
  return [...groups].map(([id, g]) => ({ id, title: g.title, subtitle: id === 'past' ? `${g.items.length} behind you` : things(g.items), headsUp: headsUp(g.items), items: g.items }));
}

/** The map's branches by course, in the student's own course order. */
export function groupsByCourse(input: PlannerInput, items: Deadline[]): MapGroup[] {
  return input.courses.map((c) => {
    const mine = items.filter((d) => d.courseId === c.id);
    const left = Math.round(mine.filter(isAhead).reduce((sum, d) => sum + d.weightPct, 0));
    return { id: c.id, title: c.code, subtitle: left ? `${c.name} · ${left}% of the grade still to come` : c.name, headsUp: headsUp(mine), items: mine };
  });
}
