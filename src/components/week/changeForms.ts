/**
 * "Something came up" forms: their values, validation, and how each one becomes a typed ChangeEvent.
 * Kept pure so the screen and the tests share one definition. Times entered are local wall time in
 * the student's zone; ChangeEvents carry UTC ISO strings (via format.ts `localToUtcIso`).
 */
import { localToUtcIso, toLocalDate } from '../../lib/format';
import type { ChangeEvent, ISODate, ISODateTime, PlannerInput, Shift } from '../../types';
import { daysOfWeek, jobLabels, jobOffCampus, localTime, shiftsForWeek, tzOf, weekHasConfirmedShifts } from './weekModel';

export type ChangeKind = 'add_event' | 'remove_event' | 'add_shift' | 'confirm_week_shifts';

export const CHANGE_KINDS: { kind: ChangeKind; title: string; text: string }[] = [
  { kind: 'add_event', title: 'Add an event', text: 'An interview, appointment or anything that takes time.' },
  { kind: 'remove_event', title: 'Remove an event', text: 'Something you added is cancelled.' },
  { kind: 'add_shift', title: 'Add a shift', text: 'Your manager added or swapped you a shift.' },
  { kind: 'confirm_week_shifts', title: "Confirm this week's roster", text: 'Replace the estimates with your real shifts.' },
];

export interface EventValues {
  id?: string; // kept when editing a change
  title: string;
  date: ISODate;
  start: string;
  end: string;
}

export interface RemoveValues {
  eventId: string;
}

export interface ShiftValues {
  id?: string;
  jobLabel: string; // '' with newJob set means "new job"
  newJob: string;
  date: ISODate;
  start: string;
  end: string;
  offCampus: boolean;
}

export interface RosterRow {
  key: string; // stable React key
  date: ISODate;
  start: string;
  end: string;
  jobLabel: string;
  offCampus: boolean;
}

export interface RosterValues {
  weekStart: ISODate;
  rows: RosterRow[];
}

export type FormValues =
  | { kind: 'add_event'; values: EventValues }
  | { kind: 'remove_event'; values: RemoveValues }
  | { kind: 'add_shift'; values: ShiftValues }
  | { kind: 'confirm_week_shifts'; values: RosterValues };

export type Errors = Record<string, string>;

export const NEW_JOB = '__new__';

let counter = 0;
/** A short unique suffix: time + a per-session counter + a little randomness. */
function uniqueSuffix(): string {
  counter += 1;
  return `${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296)
    .toString(36)
    .padStart(2, '0')}`;
}

function rowKey(): string {
  return `row-${uniqueSuffix()}`;
}

// ---------- defaults ----------

/** A sensible default date: today when it's in the viewed week, else the Monday. */
export function defaultDate(weekStart: ISODate, today: ISODate): ISODate {
  return daysOfWeek(weekStart).includes(today) ? today : weekStart;
}

export function emptyValues(kind: ChangeKind, input: PlannerInput, weekStart: ISODate, today: ISODate): FormValues {
  const date = defaultDate(weekStart, today);
  switch (kind) {
    case 'add_event':
      return { kind, values: { title: '', date, start: '09:00', end: '10:00' } };
    case 'remove_event':
      return { kind, values: { eventId: '' } };
    case 'add_shift': {
      const job = jobLabels(input)[0] ?? '';
      return {
        kind,
        values: {
          jobLabel: job || NEW_JOB,
          newJob: '',
          date,
          start: '17:00',
          end: '21:00',
          offCampus: job ? jobOffCampus(input, job) : true,
        },
      };
    }
    case 'confirm_week_shifts':
      return { kind, values: rosterPrefill(input, weekStart) };
  }
}

/** The roster form for a week: the confirmed shifts if there are any, else the estimates. */
export function rosterPrefill(input: PlannerInput, weekStart: ISODate): RosterValues {
  const tz = tzOf(input);
  const shifts = weekHasConfirmedShifts(input, weekStart)
    ? shiftsForWeek(input, weekStart).filter((s) => s.confirmed)
    : shiftsForWeek(input, weekStart);
  return {
    weekStart,
    rows: shifts.map((s) => ({
      key: rowKey(),
      date: toLocalDate(s.start, tz),
      start: localTime(s.start, tz),
      end: localTime(s.end, tz),
      jobLabel: s.jobLabel,
      offCampus: s.offCampus,
    })),
  };
}

export function newRosterRow(input: PlannerInput, weekStart: ISODate): RosterRow {
  const job = jobLabels(input)[0] ?? '';
  return { key: rowKey(), date: weekStart, start: '17:00', end: '21:00', jobLabel: job, offCampus: job ? jobOffCampus(input, job) : true };
}

/** Turn a submitted change back into form values (for Edit). */
export function valuesFromChange(change: ChangeEvent, input: PlannerInput): FormValues | null {
  const tz = tzOf(input);
  switch (change.type) {
    case 'add_event': {
      const e = change.event;
      return {
        kind: 'add_event',
        values: { id: e.id, title: e.title, date: toLocalDate(e.start, tz), start: localTime(e.start, tz), end: localTime(e.end, tz) },
      };
    }
    case 'remove_event':
      return { kind: 'remove_event', values: { eventId: change.eventId } };
    case 'add_shift': {
      const s = change.shift;
      const known = jobLabels(input).includes(s.jobLabel);
      return {
        kind: 'add_shift',
        values: {
          id: s.id,
          jobLabel: known ? s.jobLabel : NEW_JOB,
          newJob: known ? '' : s.jobLabel,
          date: toLocalDate(s.start, tz),
          start: localTime(s.start, tz),
          end: localTime(s.end, tz),
          offCampus: s.offCampus,
        },
      };
    }
    case 'confirm_week_shifts':
      return {
        kind: 'confirm_week_shifts',
        values: {
          weekStart: change.weekStart,
          rows: change.shifts.map((s) => ({
            key: rowKey(),
            date: toLocalDate(s.start, tz),
            start: localTime(s.start, tz),
            end: localTime(s.end, tz),
            jobLabel: s.jobLabel,
            offCampus: s.offCampus,
          })),
        },
      };
    default:
      return null;
  }
}

/** Whether "Something came up" has a form for this change (check-ins and moved due dates don't). */
export function hasForm(change: ChangeEvent): boolean {
  return CHANGE_KINDS.some((k) => k.kind === change.type);
}

// ---------- validation ----------

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Ends after midnight (10 pm to 2 am): shorter than 12 hours, so a mixed-up start and end is still caught. */
export function overnight(start: string, end: string): boolean {
  return end < start && minutes(end) + 1440 - minutes(start) < 720;
}

function checkTimes(errors: Errors, prefix: string, date: string, start: string, end: string) {
  if (!DATE.test(date)) errors[`${prefix}date`] = 'Choose a date.';
  if (!TIME.test(start)) errors[`${prefix}start`] = 'Enter a start time.';
  if (!TIME.test(end)) errors[`${prefix}end`] = 'Enter an end time.';
  else if (TIME.test(start) && end <= start && !overnight(start, end)) errors[`${prefix}end`] = 'End time must be after the start time.';
}

export function validate(form: FormValues, input: PlannerInput): Errors {
  const errors: Errors = {};
  switch (form.kind) {
    case 'add_event': {
      const v = form.values;
      if (!v.title.trim()) errors.title = 'Give the event a name, e.g. "RBC interview".';
      checkTimes(errors, '', v.date, v.start, v.end);
      break;
    }
    case 'remove_event':
      if (!form.values.eventId) errors.eventId = 'Choose the event to remove.';
      else if (!input.oneOffEvents.some((e) => e.id === form.values.eventId)) errors.eventId = 'That event is no longer in your plan.';
      break;
    case 'add_shift': {
      const v = form.values;
      const label = v.jobLabel === NEW_JOB ? v.newJob.trim() : v.jobLabel;
      if (!label) errors.jobLabel = v.jobLabel === NEW_JOB ? 'Name the job, e.g. "Cafe".' : 'Choose a job.';
      if (v.jobLabel === NEW_JOB && !v.newJob.trim()) errors.newJob = 'Name the job, e.g. "Cafe".';
      checkTimes(errors, '', v.date, v.start, v.end);
      break;
    }
    case 'confirm_week_shifts': {
      const v = form.values;
      if (v.rows.length === 0) errors.rows = 'Add at least one shift, or close this if your roster matches.';
      const days = daysOfWeek(v.weekStart);
      v.rows.forEach((r, i) => {
        const p = `rows.${i}.`;
        if (!r.jobLabel.trim()) errors[`${p}jobLabel`] = 'Name the job.';
        checkTimes(errors, p, r.date, r.start, r.end);
        if (DATE.test(r.date) && !days.includes(r.date)) errors[`${p}date`] = 'Pick a day in this week.';
      });
      break;
    }
  }
  return errors;
}

// ---------- building the ChangeEvent ----------

export const nextDay = (date: ISODate): ISODate => new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Build the typed ChangeEvent. Call only when `validate` returned no errors. */
export function buildChange(form: FormValues, input: PlannerInput): ChangeEvent {
  const tz = tzOf(input);
  const at = (date: ISODate, time: string): ISODateTime => localToUtcIso(date, time, tz);
  // Past midnight, the end belongs to the next day.
  const until = (date: ISODate, start: string, end: string): ISODateTime => at(overnight(start, end) ? nextDay(date) : date, end);
  switch (form.kind) {
    case 'add_event': {
      const v = form.values;
      return {
        type: 'add_event',
        event: { id: v.id ?? `event-${uniqueSuffix()}`, title: v.title.trim(), start: at(v.date, v.start), end: until(v.date, v.start, v.end) },
      };
    }
    case 'remove_event':
      return { type: 'remove_event', eventId: form.values.eventId };
    case 'add_shift': {
      const v = form.values;
      const shift: Shift = {
        id: v.id ?? `shift-${uniqueSuffix()}`,
        jobLabel: v.jobLabel === NEW_JOB ? v.newJob.trim() : v.jobLabel,
        offCampus: v.offCampus,
        start: at(v.date, v.start),
        end: until(v.date, v.start, v.end),
        confirmed: true,
      };
      return { type: 'add_shift', shift };
    }
    case 'confirm_week_shifts': {
      const v = form.values;
      const used = new Set<string>();
      const shifts: Shift[] = v.rows.map((r) => {
        let id = `roster-${r.date}-${r.start.replace(':', '')}`;
        for (let n = 2; used.has(id); n++) id = `roster-${r.date}-${r.start.replace(':', '')}-${n}`;
        used.add(id);
        return { id, jobLabel: r.jobLabel.trim(), offCampus: r.offCampus, start: at(r.date, r.start), end: until(r.date, r.start, r.end), confirmed: true };
      });
      return { type: 'confirm_week_shifts', weekStart: v.weekStart, shifts };
    }
  }
}
