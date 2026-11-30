import { DateTime } from 'luxon';
import { moveBlock, placementProblem, rebalance, replan } from '../../logic';
import { weekStartOf } from '../../lib/format';
import type { ISODate, ISODateTime, PlannerInput, ScheduleResult, Shift, Weekday } from '../../types';
import { nextDay, overnight } from './changeForms';
import { shiftsForWeek, type WeekItem } from './weekModel';

/**
 * Editing anything on the calendar. Study blocks, events, shifts and protected time change straight
 * away (with Undo); classes come from the course schedule, so they have to be unlocked and the
 * change confirmed first.
 */
export type EditKind = WeekItem['kind'];
export const LOCKED: ReadonlySet<EditKind> = new Set(['class']);

export interface EditValues {
  title: string;
  date: ISODate;
  start: string; // HH:mm
  end: string;
}

/** What a change to this item reaches: shown before the student unlocks it. */
export function scopeOf(item: WeekItem, tz: string): string {
  const day = DateTime.fromISO(item.start, { zone: tz }).toFormat('cccc', { locale: 'en-US' });
  switch (item.kind) {
    case 'class':
      return `${item.title} every ${day} for the rest of the term`;
    case 'protected':
      return `${item.title} every ${day}`;
    case 'shift':
      return `this ${item.title} shift only (the week of ${DateTime.fromISO(weekStartOf(item.start, tz), { zone: tz }).toFormat('LLL d', { locale: 'en-US' })})`;
    default:
      return `this ${item.kind === 'event' ? 'event' : 'study block'} only`;
  }
}

export function valuesOf(item: WeekItem, tz: string): EditValues {
  const s = DateTime.fromISO(item.start, { zone: tz });
  return { title: item.title, date: s.toISODate() as ISODate, start: s.toFormat('HH:mm'), end: DateTime.fromISO(item.end, { zone: tz }).toFormat('HH:mm') };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export function validateEdit(item: WeekItem, v: EditValues): Partial<Record<keyof EditValues, string>> {
  const e: Partial<Record<keyof EditValues, string>> = {};
  if ((item.kind === 'event' || item.kind === 'protected') && !v.title.trim()) e.title = 'Give it a name.';
  if (!DateTime.fromISO(v.date).isValid) e.date = 'Pick a date.';
  if (!TIME.test(v.start)) e.start = 'Pick a start time.';
  if (!TIME.test(v.end)) e.end = 'Pick an end time.';
  else if (TIME.test(v.start) && v.end <= v.start && !overnight(v.start, v.end)) e.end = 'End after it starts.';
  return e;
}

const at = (date: ISODate, hhmm: string, tz: string): ISODateTime => DateTime.fromISO(`${date}T${hhmm}`, { zone: tz }).toUTC().toISO()!;

/**
 * Why a time can't be used for this item, or null. Study follows every calendar rule; your own events
 * and shifts only may not be moved into the past; classes and protected time are weekly patterns.
 */
export function timeProblem(input: PlannerInput, schedule: ScheduleResult, item: WeekItem, to: { start: ISODateTime; end: ISODateTime }, now: ISODateTime): string | null {
  const same = Date.parse(to.start) === Date.parse(item.start);
  if (same && Date.parse(to.end) === Date.parse(item.end)) return null;
  if (item.kind === 'block') return placementProblem(input, schedule, { blockId: item.block.id, taskId: item.block.taskId, ...to, was: item }, now);
  if (item.kind !== 'event' && item.kind !== 'shift') return null;
  return Date.parse(same ? to.end : to.start) < Date.parse(now) ? 'That time has already passed.' : null;
}

export function editProblem(input: PlannerInput, schedule: ScheduleResult, item: WeekItem, v: EditValues, tz: string, now: ISODateTime): string | null {
  return timeProblem(input, schedule, item, { start: at(v.date, v.start, tz), end: at(v.date, v.end, tz) }, now);
}

const WEEKDAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const weekdayOf = (date: ISODate, tz: string): Weekday => WEEKDAYS[DateTime.fromISO(date, { zone: tz }).weekday - 1];

/** The plan with the edit applied and study time replanned around it. Pure: nothing is saved. */
export function applyEdit(input: PlannerInput, schedule: ScheduleResult, item: WeekItem, v: EditValues, tz: string, now: ISODateTime): { input: PlannerInput; schedule: ScheduleResult } {
  const start = at(v.date, v.start, tz);
  const end = at(overnight(v.start, v.end) ? nextDay(v.date) : v.date, v.end, tz);
  switch (item.kind) {
    case 'block':
      // Same as dragging it there: moved and pinned, nothing else replanned.
      return { input, schedule: moveBlock(schedule, item.block.id, start, end) };
    case 'event': {
      const id = item.id.slice('event:'.length);
      const next = { ...input, oneOffEvents: input.oneOffEvents.map((e) => (e.id === id ? { ...e, title: v.title.trim(), start, end } : e)) };
      return { input: next, schedule: replan(next, schedule, now) };
    }
    case 'class': {
      const [, courseId, index] = item.id.split(':');
      const next = {
        ...input,
        courses: input.courses.map((c) =>
          c.id === courseId ? { ...c, classMeetings: c.classMeetings.map((m, i) => (i === Number(index) ? { ...m, day: weekdayOf(v.date, tz), start: v.start, end: v.end } : m)) } : c,
        ),
      };
      return { input: next, schedule: replan(next, schedule, now) };
    }
    case 'protected': {
      const id = item.id.slice('protected:'.length);
      const next = { ...input, protectedBlocks: input.protectedBlocks.map((p) => (p.id === id ? { ...p, label: v.title.trim(), day: weekdayOf(v.date, tz), start: v.start, end: v.end } : p)) };
      return { input: next, schedule: replan(next, schedule, now) };
    }
    case 'shift': {
      // A shift changes for its own week: that week's roster is confirmed with this one moved.
      const weekStart = weekStartOf(item.start, tz);
      const shifts: Shift[] = shiftsForWeek(input, weekStart).map((s, i) => {
        const listed = input.shifts.find((x) => x.start === s.start && x.end === s.end && x.jobLabel === s.jobLabel);
        const moved = s.start === item.start && s.end === item.end;
        return {
          id: listed?.id ?? `edit:${weekStart}:${i}`,
          jobLabel: s.jobLabel,
          offCampus: s.offCampus,
          start: moved ? start : s.start,
          end: moved ? end : s.end,
          confirmed: true,
        };
      });
      const { input: next, result } = rebalance(input, schedule, { type: 'confirm_week_shifts', weekStart, shifts }, now);
      return { input: next, schedule: result.schedule };
    }
  }
}

/** Removing one of the student's own events. */
export function removeEvent(input: PlannerInput, schedule: ScheduleResult, item: WeekItem, now: ISODateTime) {
  const { input: next, result } = rebalance(input, schedule, { type: 'remove_event', eventId: item.id.slice('event:'.length) }, now);
  return { input: next, schedule: result.schedule };
}
