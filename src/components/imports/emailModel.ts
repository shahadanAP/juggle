/**
 * Email import: what the reader found → editable rows → one addition to the plan. Pure.
 * Times typed here are local wall time in the student's zone; code turns them into UTC (DST-safe).
 */
import { DateTime } from 'luxon';
import { formatDate, formatDateTime, formatTime, formatTimeRange, localToUtcIso, toLocalDate, weekStartOf } from '../../lib/format';
import type {
  ChangeEvent,
  Course,
  Deliverable,
  DeliverableType,
  ExtractedEmail,
  ExtractedEmailItem,
  ISODate,
  ISODateTime,
  OneOffEvent,
  PlannerInput,
  Shift,
} from '../../types';
import { LOW_CONFIDENCE, isValidDate, isValidTime, newKey } from '../onboarding/model';
import { jobLabels, jobOffCampus, shiftsForWeek, weekHasConfirmedShifts, type ProjectedShift } from '../week/weekModel';
import { normTitle } from './d2lModel';

export type EmailKind = ExtractedEmailItem['kind'];

export const KIND_LABELS: Record<EmailKind, string> = { deadline: 'Deadline', event: 'Event', shift: 'Shift' };
export const KIND_OPTIONS = (['shift', 'deadline', 'event'] as const).map((k) => ({ value: k, label: KIND_LABELS[k] }));

/** The longest the email text can be (the reader's limit). */
export const MAX_EMAIL_CHARS = 20_000;
/** An event with no end in the email is planned for this long; the row says so. */
export const DEFAULT_EVENT_HOURS = 1;
export const DEFAULT_JOB = 'Work';
export const PRIVACY_LINE = 'Juggle reads only the email you paste. Nothing else from your inbox.';

/** A made-up example so the screen works in the demo (Priya's semester). Relative dates count from today. */
export const SAMPLE_EMAIL = `Subject: Can you cover next Tuesday?
From: Marco, Bean There Cafe

Hi Priya,

Jordan is away next week. Could you cover their shift next Tuesday from 5 pm to 9 pm? Your weekend shifts stay the same.

Thanks,
Marco

---------- Forwarded message ----------
From: Prof. Lee, FNCE 341
Subject: FNCE 341 quiz moved

Hello everyone, because of the fire drill the FNCE 341 quiz has moved to next Thursday. It opens on D2L at 9 am and closes at 11:59 pm.`;

export interface EmailRow {
  key: string;
  kind: EmailKind;
  title: string;
  /** Deadlines only; '' until a course is picked. */
  courseId: string;
  type: DeliverableType;
  date: string; // local 'YYYY-MM-DD'
  /** Local 'HH:mm': the start of a shift or event, the due time of a deadline. */
  start: string;
  /** Local 'HH:mm' end of a shift or event (an end before the start runs past midnight). */
  end: string;
  include: boolean;
  /** Reader confidence 0..1; null for a row typed by hand. */
  confidence: number | null;
  quote: string;
  /** True when the email gave no end and Juggle filled in one hour. */
  endGuessed: boolean;
  /** True when the reader listed the same item twice. */
  twin: boolean;
}

/** How a row relates to what is already in the plan. */
export type RowMatch =
  | { kind: 'new' }
  | { kind: 'duplicate'; text: string }
  | { kind: 'moves'; deliverable: Deliverable }
  /** A shift the email moves: it replaces this one (same day, overlapping, or the email says it moved). */
  | { kind: 'moves-shift'; shift: ProjectedShift };

export interface RowNote {
  tone: 'info' | 'check';
  text: string;
}

/** One thing added to the plan, with the change event that describes it (for the explanation). */
export interface AppliedItem {
  kind: EmailKind;
  title: string;
  /** e.g. 'FNCE 341' for a deadline. */
  courseCode: string | null;
  start: ISODateTime;
  end: ISODateTime | null;
  /** The old due date when a deadline was moved (null when it had none), or the old start of a moved shift; undefined when it is new. */
  movedFrom?: ISODateTime | null;
  change: ChangeEvent;
}

const codeKey = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const ms = (t: ISODateTime) => DateTime.fromISO(t).toMillis();

/** FNV-1a, so the same item always gets the same id (`email:<hash>`). */
export function stableHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

function plusHour(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return `${String((h + DEFAULT_EVENT_HOURS) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** A local date + time as a DateTime in `tz`. */
const local = (date: string, time: string, tz: string) => DateTime.fromISO(`${date}T${time}`, { zone: tz });

export function isLowConfidence(row: EmailRow): boolean {
  return row.confidence !== null && row.confidence < LOW_CONFIDENCE;
}

const twinKey = (r: Pick<EmailRow, 'kind' | 'title' | 'date' | 'start' | 'end'>) => `${r.kind}|${r.title.trim().toLowerCase()}|${r.date}|${r.start}|${r.end}`;

/** Rows from the reader's items, in the student's time zone. Items that can't be shown are skipped. */
export function rowsFromEmail(x: ExtractedEmail, input: PlannerInput, tz: string, today: ISODate): EmailRow[] {
  const items = Array.isArray(x.items) ? x.items : [];
  const seen = new Set<string>();
  return items.flatMap((item): EmailRow[] => {
    if (!item || typeof item.start !== 'string' || !(item.kind in KIND_LABELS)) return [];
    const start = DateTime.fromISO(item.start, { zone: 'utc' }).setZone(tz);
    if (!start.isValid) return [];
    const deadline = item.kind === 'deadline';
    const startTime = item.allDay ? (deadline ? '23:59' : '') : start.toFormat('HH:mm');
    const endAt = item.end ? DateTime.fromISO(item.end, { zone: 'utc' }).setZone(tz) : null;
    const hasEnd = !deadline && !!endAt?.isValid;
    const guessEnd = item.kind === 'event' && !hasEnd && startTime !== '';
    const wanted = item.courseCode ? codeKey(item.courseCode) : '';
    const course = deadline && wanted ? input.courses.find((c) => codeKey(c.code) === wanted) : undefined;
    const confidence = typeof item.confidence === 'number' && Number.isFinite(item.confidence) ? item.confidence : 0;
    const row: EmailRow = {
      key: newKey('email'),
      kind: item.kind,
      title: typeof item.title === 'string' ? item.title.trim() : '',
      courseId: course?.id ?? '',
      type: item.deliverableType ?? 'assignment',
      date: start.toISODate() ?? '',
      start: startTime,
      end: hasEnd && endAt ? endAt.toFormat('HH:mm') : guessEnd ? plusHour(startTime) : '',
      include: true,
      confidence,
      quote: typeof item.quote === 'string' ? item.quote.trim() : '',
      endGuessed: guessEnd,
      twin: false,
    };
    const key = twinKey(row);
    row.twin = seen.has(key);
    seen.add(key);
    const match = matchRow(row, input, tz);
    row.include = !row.twin && !isLowConfidence(row) && match.kind !== 'duplicate' && !(row.date < today);
    return [row];
  });
}

/** For titles: equal, or one inside the other ("Quiz" and "Quiz 3"), once the course code is gone. */
function similar(a: string, b: string): boolean {
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

/** UTC start and end of a shift or event row; null while its date or times aren't valid. */
export function rowSpan(row: EmailRow, tz: string): { start: ISODateTime; end: ISODateTime } | null {
  if (!isValidDate(row.date) || !isValidTime(row.start) || !isValidTime(row.end) || row.start === row.end) return null;
  const start = local(row.date, row.start, tz);
  let end = local(row.date, row.end, tz);
  if (!start.isValid || !end.isValid) return null;
  if (end <= start) end = end.plus({ days: 1 });
  const iso = (dt: DateTime) => dt.toUTC().toISO({ suppressMilliseconds: true }) ?? '';
  return { start: iso(start), end: iso(end) };
}

/** UTC due time of a deadline row (11:59 pm when no time is given); null while its date isn't valid. */
export function rowDue(row: EmailRow, tz: string): ISODateTime | null {
  if (!isValidDate(row.date)) return null;
  const time = row.start.trim() === '' ? '23:59' : row.start;
  return isValidTime(time) ? localToUtcIso(row.date, time, tz) : null;
}

/**
 * Whether the row is already in the plan. Deadlines: same course, similar title and the same local
 * date is a duplicate; one unfinished item with a similar title on another date is "moves" (the email
 * moved it). Shifts and events: the same start and end as one already in the plan.
 */
export function matchRow(row: EmailRow, input: PlannerInput, tz: string): RowMatch {
  if (row.kind === 'deadline') {
    const course = input.courses.find((c) => c.id === row.courseId);
    if (!course || !isValidDate(row.date) || !row.title.trim()) return { kind: 'new' };
    const title = normTitle(row.title, course.code);
    const alike = course.deliverables.filter((d) => similar(title, normTitle(d.title, course.code)));
    const same = alike.find((d) => !!d.due && toLocalDate(d.due, tz) === row.date);
    if (same) return { kind: 'duplicate', text: `Already in your plan as "${same.title}".` };
    const open = alike.filter((d) => d.status !== 'done');
    const exact = open.filter((d) => normTitle(d.title, course.code) === title);
    const moved = open.length === 1 ? open[0] : exact.length === 1 ? exact[0] : null;
    return moved ? { kind: 'moves', deliverable: moved } : { kind: 'new' };
  }
  const span = rowSpan(row, tz);
  if (!span) return { kind: 'new' };
  const same = (a: { start: string; end: string }) => ms(a.start) === ms(span.start) && ms(a.end) === ms(span.end);
  if (row.kind === 'event') {
    const event = input.oneOffEvents.find(same);
    return event ? { kind: 'duplicate', text: `Already in your plan as "${event.title}".` } : { kind: 'new' };
  }
  const shifts = shiftsForWeek(input, weekStartOf(span.start, tz));
  const shift = shifts.find(same);
  if (shift) {
    return { kind: 'duplicate', text: shift.confirmed ? `Already in your plan: your ${shift.jobLabel} shift.` : `Already in your plan: your usual ${shift.jobLabel} shift.` };
  }
  // "Your Saturday shift is moved to 11-5 instead of 10-4": the new time replaces that day's shift,
  // instead of a second shift on top of it.
  const day = toLocalDate(span.start, tz);
  const sameDay = shifts.filter((s) => toLocalDate(s.start, tz) === day);
  const overlapping = sameDay.filter((s) => ms(s.start) < ms(span.end) && ms(span.start) < ms(s.end));
  if (overlapping.length === 1) return { kind: 'moves-shift', shift: overlapping[0] };
  if (sameDay.length === 1 && MOVED_WORDS.test(`${row.title} ${row.quote}`)) return { kind: 'moves-shift', shift: sameDay[0] };
  return { kind: 'new' };
}

/** Words that say a shift changed time rather than being an extra one. */
const MOVED_WORDS = /\b(mov(e|ed|ing)|instead|chang(e|ed)|switch(ed)?|swap(ped)?|reschedul\w*|push(ed)? (back|to))\b/i;

/** The notes under a row: why it starts unticked, what adding it does, and what to check. */
export function rowNotes(row: EmailRow, match: RowMatch, tz: string, today: ISODate): RowNote[] {
  const notes: RowNote[] = [];
  if (match.kind === 'duplicate') notes.push({ tone: 'info', text: match.text });
  if (match.kind === 'moves') {
    const from = match.deliverable.due ? formatDate(match.deliverable.due, tz) : 'no date yet';
    notes.push({ tone: 'info', text: `Moves "${match.deliverable.title}" from ${from} to ${isValidDate(row.date) ? formatDate(row.date, tz) : 'the new date'}.` });
  }
  if (match.kind === 'moves-shift') {
    const old = match.shift;
    const which = old.confirmed ? `${old.jobLabel} shift` : `usual ${old.jobLabel} shift`;
    notes.push({ tone: 'info', text: `Replaces your ${which} that day (${formatTimeRange(old.start, old.end, tz)}), so it isn't counted twice.` });
  }
  if (row.twin) notes.push({ tone: 'info', text: 'Listed twice in the email.' });
  if (isValidDate(row.date) && row.date < today) notes.push({ tone: 'info', text: 'This date has passed.' });
  if (row.endGuessed) notes.push({ tone: 'info', text: "The email doesn't say when it ends, so Juggle set one hour." });
  if (isLowConfidence(row)) notes.push({ tone: 'check', text: "Juggle wasn't sure it read this one right. Compare it with the email." });
  return notes;
}

/** Problems that stop Confirm, keyed `<row key>.<field>`. Unticked rows aren't checked. */
export function emailErrors(rows: EmailRow[], courses: Course[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const r of rows) {
    if (!r.include) continue;
    if (!r.title.trim()) errors[`${r.key}.title`] = r.kind === 'shift' ? 'Name this shift, e.g. Cover shift.' : 'Name this item.';
    if (!isValidDate(r.date)) errors[`${r.key}.date`] = 'Pick the date.';
    if (r.kind === 'deadline') {
      if (!courses.some((c) => c.id === r.courseId)) errors[`${r.key}.courseId`] = courses.length > 0 ? 'Pick the course this is for.' : 'Add this course to your plan first, or untick it.';
      if (r.start.trim() !== '' && !isValidTime(r.start)) errors[`${r.key}.start`] = 'Enter a time, or leave it blank for 11:59 pm.';
      continue;
    }
    if (!isValidTime(r.start)) errors[`${r.key}.start`] = 'Enter a start time.';
    if (!isValidTime(r.end)) errors[`${r.key}.end`] = 'Enter an end time.';
    else if (r.start === r.end) errors[`${r.key}.end`] = 'End at a different time than it starts.';
  }
  return errors;
}

function uniqueId(base: string, used: Set<string>): string {
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  used.add(id);
  return id;
}

/**
 * Adds the ticked rows to the plan in one go. Deadlines go to their course (a moved one keeps its id,
 * weight and type), events to oneOffEvents and shifts to shifts. A shift is confirmed only when its
 * week's roster already is, like `add_shift` in src/logic, so it comes on top of the usual week
 * instead of replacing it. Call only without errors.
 */
export function applyEmailRows(input: PlannerInput, rows: EmailRow[], tz: string): { input: PlannerInput; items: AppliedItem[] } {
  let next: PlannerInput = input;
  const items: AppliedItem[] = [];
  const deliverableIds = new Set(input.courses.flatMap((c) => c.deliverables.map((d) => d.id)));
  const eventIds = new Set(input.oneOffEvents.map((e) => e.id));
  const shiftIds = new Set(input.shifts.map((s) => s.id));
  const job = jobLabels(input)[0] ?? DEFAULT_JOB;
  const offCampus = jobOffCampus(input, job);

  for (const r of rows.filter((x) => x.include)) {
    const title = r.title.trim();
    if (r.kind === 'deadline') {
      const course = next.courses.find((c) => c.id === r.courseId);
      const due = rowDue(r, tz);
      if (!course || !due) continue;
      // A duplicate the student ticked anyway is added as a new item; they saw the note.
      const match = matchRow(r, next, tz);
      const moved = match.kind === 'moves' ? match.deliverable : null;
      const deliverable: Deliverable = moved
        ? { ...moved, due, status: moved.status === 'TBA' ? 'scheduled' : moved.status }
        : {
            id: uniqueId(`email:${stableHash(`${course.id}|${normTitle(title, course.code)}|${r.date}`)}`, deliverableIds),
            courseId: course.id,
            title,
            type: r.type,
            due,
            weightPct: 0,
            status: 'scheduled',
          };
      const deliverables = moved ? course.deliverables.map((d) => (d.id === moved.id ? deliverable : d)) : [...course.deliverables, deliverable];
      next = { ...next, courses: next.courses.map((c) => (c.id === course.id ? { ...c, deliverables } : c)) };
      items.push({ kind: 'deadline', title, courseCode: course.code, start: due, end: null, ...(moved ? { movedFrom: moved.due } : {}), change: { type: 'edit_deliverable', deliverable } });
      continue;
    }
    const span = rowSpan(r, tz);
    if (!span) continue;
    if (r.kind === 'event') {
      const event: OneOffEvent = { id: uniqueId(`email:${stableHash(`event|${title}|${span.start}|${span.end}`)}`, eventIds), title, ...span };
      next = { ...next, oneOffEvents: [...next.oneOffEvents, event] };
      items.push({ kind: 'event', title, courseCode: null, ...span, change: { type: 'add_event', event } });
      continue;
    }
    const match = matchRow(r, next, tz);
    if (match.kind === 'moves-shift') {
      // Confirm the week with the old shift swapped for the new one (like a roster for that week).
      const weekStart = weekStartOf(span.start, tz);
      const old = match.shift;
      const listed = (s: { start: string; end: string }) => next.shifts.find((x) => x.start === s.start && x.end === s.end);
      const kept: Shift[] = shiftsForWeek(next, weekStart)
        .filter((s) => !(s.start === old.start && s.end === old.end))
        .map((s) => ({
          id: listed(s)?.id ?? uniqueId(`email:${stableHash(`shift|${s.jobLabel}|${s.start}|${s.end}`)}`, shiftIds),
          jobLabel: s.jobLabel,
          offCampus: s.offCampus,
          start: s.start,
          end: s.end,
          confirmed: true,
        }));
      const moved: Shift = {
        id: uniqueId(`email:${stableHash(`shift|${old.jobLabel}|${span.start}|${span.end}`)}`, shiftIds),
        jobLabel: old.jobLabel,
        offCampus: old.offCampus,
        ...span,
        confirmed: true,
      };
      const week = [...kept, moved].sort((a, b) => a.start.localeCompare(b.start));
      next = { ...next, shifts: [...next.shifts.filter((s) => weekStartOf(s.start, tz) !== weekStart), ...week] };
      items.push({ kind: 'shift', title, courseCode: null, ...span, movedFrom: old.start, change: { type: 'confirm_week_shifts', weekStart, shifts: week } });
      continue;
    }
    const shift: Shift = {
      id: uniqueId(`email:${stableHash(`shift|${job}|${span.start}|${span.end}`)}`, shiftIds),
      jobLabel: job,
      offCampus,
      ...span,
      confirmed: weekHasConfirmedShifts(next, weekStartOf(span.start, tz)),
    };
    next = { ...next, shifts: [...next.shifts, shift] };
    items.push({ kind: 'shift', title, courseCode: null, ...span, change: { type: 'add_shift', shift } });
  }
  return { input: next, items };
}

/** One line per added item, e.g. 'Shift: Cover shift, Sat, Nov 28, 10 am – 2 pm'. */
export function appliedLine(item: AppliedItem, tz: string): string {
  const name = item.courseCode ? `${item.courseCode} ${item.title}` : item.title;
  if (item.kind === 'deadline') {
    const moved = item.movedFrom === undefined ? '' : ` (moved from ${item.movedFrom ? formatDate(item.movedFrom, tz) : 'no date'})`;
    return `${KIND_LABELS.deadline}: ${name}, due ${formatDateTime(item.start, tz)}${moved}`;
  }
  const when = item.end ? `${formatDate(item.start, tz)}, ${formatTimeRange(item.start, item.end, tz)}` : formatDateTime(item.start, tz);
  const moved = item.kind === 'shift' && item.movedFrom ? ` (moved from ${formatTime(item.movedFrom, tz)})` : '';
  return `${KIND_LABELS[item.kind]}: ${name}, ${when}${moved}`;
}

const MAX_SUMMARY = 200;

/**
 * The change to explain. The explanation endpoint takes one change event, so a single item sends its
 * own; several items send one "added" event whose title lists them (it is only explained, never applied).
 */
export function explainChange(items: AppliedItem[]): ChangeEvent | null {
  if (items.length === 0) return null;
  if (items.length === 1) return items[0].change;
  const names = items.map((i) => (i.courseCode ? `${i.courseCode} ${i.title}` : i.title));
  const list = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const title = `${items.length} items from an email: ${list}`;
  const ends = items.map((i) => i.end ?? i.start).sort();
  return {
    type: 'add_event',
    event: {
      id: 'email:summary',
      title: title.length <= MAX_SUMMARY ? title : `${title.slice(0, MAX_SUMMARY - 1).trimEnd()}…`,
      start: items.map((i) => i.start).sort()[0],
      end: ends[ends.length - 1],
    },
  };
}
