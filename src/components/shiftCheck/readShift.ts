/**
 * Turns the shifts the AI read from a pasted message into form values the student checks before
 * anything is worked out. The AI only reads; every value stays editable.
 */
import { DateTime } from 'luxon';
import type { ExtractedEmail, ISODateTime, PlannerInput } from '../../types';
import { valuesFromChange, type ShiftValues } from '../week/changeForms';
import { jobLabels, jobOffCampus } from '../week/weekModel';

export interface ReadShift {
  values: ShiftValues;
  /** The words of the message it came from. */
  quote: string;
  /** True when the message gave no end time and one was assumed. */
  guessedEnd: boolean;
}

/** When a message gives a start but no end, assume a 4-hour shift and say so. */
const DEFAULT_LENGTH_H = 4;

/** The job a shift is for: a known job named in the text, else the student's first job. */
function jobFor(input: PlannerInput, text: string): string {
  const jobs = jobLabels(input);
  const t = text.toLowerCase();
  return jobs.find((j) => t.includes(j.toLowerCase())) ?? jobs[0] ?? '';
}

export function shiftsFromRead(read: ExtractedEmail, input: PlannerInput, message: string, now: ISODateTime): ReadShift[] {
  const nowMs = DateTime.fromISO(now).toMillis();
  const out: ReadShift[] = [];
  for (const i of read.items) {
    if (i.kind !== 'shift' || i.allDay || !Number.isFinite(DateTime.fromISO(i.start).toMillis())) continue;
    const guessedEnd = !i.end || DateTime.fromISO(i.end) <= DateTime.fromISO(i.start);
    const end = guessedEnd ? (DateTime.fromISO(i.start).plus({ hours: DEFAULT_LENGTH_H }).toUTC().toISO() as string) : (i.end as string);
    if (DateTime.fromISO(end).toMillis() <= nowMs) continue;
    const job = jobFor(input, `${i.title} ${message}`);
    const shift = { id: '', jobLabel: job, offCampus: job ? jobOffCampus(input, job) : true, start: i.start, end, confirmed: false };
    const form = valuesFromChange({ type: 'add_shift', shift }, input);
    if (form?.kind !== 'add_shift') continue;
    const values: ShiftValues = { ...form.values, id: undefined };
    if (out.some((x) => x.values.date === values.date && x.values.start === values.start)) continue;
    out.push({ values, quote: i.quote, guessedEnd });
  }
  return out.sort((a, b) => `${a.values.date}${a.values.start}`.localeCompare(`${b.values.date}${b.values.start}`)).slice(0, 6);
}
