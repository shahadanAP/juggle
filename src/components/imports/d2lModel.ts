/** D2L calendar import: calendar events → editable rows → deliverables merged into courses. Pure. */
import { DateTime } from 'luxon';
import type { ImportedIcsEvent } from '../../lib/api';
import { deliverablesFromCalendar, parseICS } from '../../lib/engine';
import { formatDate, localToUtcIso, toLocalDate } from '../../lib/format';
import type { Course, Deliverable, DeliverableType, ISODate, PlannerInput } from '../../types';
import { isValidDate, isValidTime, newKey } from '../onboarding/model';

/** An event from the calendar. `location` is where D2L names the course; the link endpoint sends it too. */
export type CalendarEvent = ImportedIcsEvent & { location?: string };

export interface D2lRow {
  key: string;
  /** Deliverable id from the calendar event, or '' for a row typed by hand. */
  id: string;
  courseId: string;
  title: string;
  type: DeliverableType;
  dueDate: string; // local
  dueTime: string; // local
  weightPct: string;
  include: boolean;
  /** Why the row starts unticked, e.g. "Already in your plan…". */
  note: string | null;
}

export interface D2lRead {
  rows: D2lRow[];
  /** Titles of events that didn't match any course, in date order. */
  unmatched: string[];
  total: number;
}

/** D2L exports for one term are small; anything bigger is the wrong file. */
export const MAX_ICS_BYTES = 2 * 1024 * 1024;

/** The events in a downloaded `.ics` file, read on this device. Throws when the text isn't a calendar. */
export function eventsFromIcsText(text: string): CalendarEvent[] {
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error('not a calendar');
  return parseICS(text);
}

export interface ReadCalendarOptions {
  /** How the note on an item the course already has starts. Default: 'Already in your plan as'. */
  existingLabel?: string;
}

/** The endpoint's events, whether it returns the list itself or wraps it. Null when it's neither. */
export function eventsFromResponse(body: unknown): CalendarEvent[] | null {
  const list = Array.isArray(body) ? body : (body as { events?: unknown } | null)?.events;
  if (!Array.isArray(list)) return null;
  return list.flatMap((e: Partial<CalendarEvent> | null): CalendarEvent[] => {
    if (!e || typeof e.title !== 'string' || typeof e.start !== 'string') return [];
    // D2L names the course in the event's location: matching needs it.
    const location = 'location' in e && typeof e.location === 'string' && e.location ? { location: e.location } : {};
    return [{ uid: e.uid ?? `${e.start}|${e.title}`, title: e.title, start: e.start, end: e.end ?? e.start, ...location }];
  });
}

/** 'FNCE 341 - Quiz 2' → 'Quiz 2' (keeps the title when nothing else is left). */
export function stripCode(title: string, code: string): string {
  const pattern = code
    .trim()
    .split(/[\s-]+/)
    .map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[\\s-]*');
  if (!pattern) return title.trim();
  const rest = title
    .replace(new RegExp(pattern, 'i'), '')
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/^[\s:,–-]+|[\s:,–-]+$/g, '')
    .trim();
  return rest || title.trim();
}

/** For comparing titles: no course code, case, punctuation or D2L suffixes ("- Due", "Availability Ends"). */
export function normTitle(title: string, code: string): string {
  return stripCode(title, code)
    .toLowerCase()
    .replace(/\b(is )?(due|available|availability (starts|ends)|ends)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** The graded item already in the course that this one looks like. */
export function findExisting(d: Deliverable, course: Course, tz: string): Deliverable | null {
  const title = normTitle(d.title, course.code);
  const day = d.due ? toLocalDate(d.due, tz) : null;
  return (
    course.deliverables.find((e) => {
      if (e.id === d.id) return true;
      const other = normTitle(e.title, course.code);
      if (title && title === other) return true;
      if (!day || !e.due || toLocalDate(e.due, tz) !== day) return false;
      return e.type === d.type || (!!title && !!other && (title.includes(other) || other.includes(title)));
    }) ?? null
  );
}

function noteFor(d: Deliverable, course: Course, tz: string, today: ISODate, label: string): string | null {
  const existing = findExisting(d, course, tz);
  if (existing) {
    const sameDay = !!existing.due && !!d.due && toLocalDate(existing.due, tz) === toLocalDate(d.due, tz);
    const when = existing.due ? formatDate(existing.due, tz) : 'no date yet';
    return sameDay ? `${label} "${existing.title}".` : `${label} "${existing.title}" (${when}).`;
  }
  if (d.due && toLocalDate(d.due, tz) < today) return 'This date has passed.';
  return null;
}

/**
 * Turns calendar events into rows. Items the course already has, past or listed twice start unticked.
 * Only `courses` is used, so onboarding can pass its draft courses.
 */
export function readCalendar(
  events: ImportedIcsEvent[],
  input: Pick<PlannerInput, 'courses'>,
  tz: string,
  today: ISODate,
  opts: ReadCalendarOptions = {},
): D2lRead {
  const { courses } = input;
  const label = opts.existingLabel ?? 'Already in your plan as';
  const deliverables = deliverablesFromCalendar(events, courses);
  const unmatched = [...events]
    .sort((a, b) => a.start.localeCompare(b.start))
    .filter((e) => deliverablesFromCalendar([e], courses).length === 0)
    .map((e) => e.title.trim() || 'Untitled event');
  const seen = new Set<string>();
  const rows = [...deliverables]
    .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''))
    .flatMap((d): D2lRow[] => {
      const course = courses.find((c) => c.id === d.courseId);
      if (!course) return [];
      const due = d.due ? DateTime.fromISO(d.due, { zone: 'utc' }).setZone(tz) : null;
      const valid = !!due && due.isValid;
      const dueDate = valid ? (due.toISODate() ?? '') : '';
      const twin = `${course.id}|${normTitle(d.title, course.code)}|${dueDate}`;
      const note = noteFor(d, course, tz, today, label) ?? (seen.has(twin) ? 'Listed twice in the calendar.' : null);
      seen.add(twin);
      return [
        {
          key: newKey('d2l'),
          id: d.id,
          courseId: course.id,
          title: stripCode(d.title, course.code),
          type: d.type,
          dueDate,
          dueTime: valid ? due.toFormat('HH:mm') : '23:59',
          weightPct: String(d.weightPct > 0 ? d.weightPct : 0),
          include: note === null,
          note,
        },
      ];
    });
  return { rows, unmatched, total: events.length };
}

export function blankD2lRow(courseId: string): D2lRow {
  return { key: newKey('d2l'), id: '', courseId, title: '', type: 'assignment', dueDate: '', dueTime: '23:59', weightPct: '', include: true, note: null };
}

/** Included rows with no weight yet: the calendar doesn't have weights, so the student fills them in. */
export function needsWeight(row: D2lRow): boolean {
  return row.include && (row.weightPct.trim() === '' || Number(row.weightPct) === 0);
}

/** Problems that stop Confirm, keyed `<row key>.<field>`. Unticked rows aren't checked. */
export function d2lErrors(rows: D2lRow[], courses: Course[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const r of rows) {
    if (!r.include) continue;
    if (!courses.some((c) => c.id === r.courseId)) errors[`${r.key}.courseId`] = 'Pick the course.';
    if (!r.title.trim()) errors[`${r.key}.title`] = 'Name this item, e.g. Quiz 2.';
    if (!isValidDate(r.dueDate)) errors[`${r.key}.dueDate`] = 'Pick a due date.';
    if (r.dueTime && !isValidTime(r.dueTime)) errors[`${r.key}.dueTime`] = 'Enter a time, or leave it blank for 11:59 pm.';
    const w = Number(r.weightPct);
    if (!Number.isFinite(w) || w < 0 || w > 100) errors[`${r.key}.weightPct`] = 'Enter a weight from 0 to 100.';
  }
  return errors;
}

/** Weights per course after adding the ticked rows (only courses that gain an item). */
export function weightTotals(rows: D2lRow[], courses: Course[]): { course: Course; total: number; adding: number }[] {
  return courses.flatMap((course) => {
    const mine = rows.filter((r) => r.include && r.courseId === course.id);
    if (mine.length === 0) return [];
    const sum = course.deliverables.reduce((s, d) => s + d.weightPct, 0) + mine.reduce((s, r) => s + (Number(r.weightPct) || 0), 0);
    return [{ course, total: Math.round(sum * 10) / 10, adding: mine.length }];
  });
}

/**
 * Adds the ticked rows to their courses. Existing items are never changed, and rows for a course
 * that isn't in the list are skipped. Call only without errors.
 */
export function mergeIntoCourses(courses: Course[], rows: D2lRow[], tz: string): { courses: Course[]; added: Deliverable[] } {
  const used = new Set(courses.flatMap((c) => c.deliverables.map((d) => d.id)));
  const added: Deliverable[] = rows
    .filter((r) => r.include && courses.some((c) => c.id === r.courseId))
    .map((r) => {
      const base = r.id || `${r.courseId}:d2l-${r.key}`;
      let id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
      return {
        id,
        courseId: r.courseId,
        title: r.title.trim(),
        type: r.type,
        due: localToUtcIso(r.dueDate, r.dueTime || '23:59', tz),
        weightPct: Number(r.weightPct) || 0,
        status: 'scheduled',
      };
    });
  const next = courses.map((c) => {
    const mine = added.filter((d) => d.courseId === c.id);
    return mine.length > 0 ? { ...c, deliverables: [...c.deliverables, ...mine] } : c;
  });
  return { courses: next, added };
}

/** `mergeIntoCourses` for a whole plan. */
export function mergeRows(input: PlannerInput, rows: D2lRow[], tz: string): { input: PlannerInput; added: Deliverable[] } {
  const merged = mergeIntoCourses(input.courses, rows, tz);
  return { input: { ...input, courses: merged.courses }, added: merged.added };
}

/** Takes the items `mergeIntoCourses` added back out again (Undo). Everything else is kept. */
export function removeAdded(courses: Course[], added: Pick<Deliverable, 'id' | 'courseId'>[]): Course[] {
  return courses.map((c) => {
    const ids = new Set(added.filter((d) => d.courseId === c.id).map((d) => d.id));
    return ids.size > 0 ? { ...c, deliverables: c.deliverables.filter((d) => !ids.has(d.id)) } : c;
  });
}
