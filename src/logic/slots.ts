// Free one-hour study slots: on the hour, inside preferred study hours, outside all busy time.
import type { ISODate, PlannerInput } from '../types';
import { busyTimes, overlaps, type Interval } from './busy.js';
import { addDays, instantAt, localDateOf, localHourOf, toIso, zoneOf } from './time.js';

export const SLOT_MS = 3_600_000;

export interface StudySlot extends Interval {
  date: ISODate; // local date
}

/** Preferred study hours on one date. An end at or before the start (e.g. '00:00') means midnight. */
function preferredHours(input: PlannerInput, date: ISODate, zone: string): Interval {
  const { preferredStudyStart: start, preferredStudyEnd: end } = input.profile;
  const endMs = end > start ? instantAt(date, end, zone) : instantAt(addDays(date, 1), '00:00', zone);
  return { startMs: instantAt(date, start, zone), endMs };
}

/** Free slots that start at or after `fromMs` and end by `untilMs`, in time order. */
export function studySlots(input: PlannerInput, fromMs: number, untilMs: number): StudySlot[] {
  const zone = zoneOf(input);
  const first = localDateOf(toIso(fromMs), zone);
  const last = localDateOf(toIso(untilMs), zone);
  const busy = busyTimes(input, first, last);
  const slots: StudySlot[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) {
    const preferred = preferredHours(input, date, zone);
    for (let hour = 0; hour < 24; hour++) {
      const startMs = instantAt(date, `${String(hour).padStart(2, '0')}:00`, zone);
      const slot = { date, startMs, endMs: startMs + SLOT_MS };
      if (localHourOf(startMs, zone) !== hour) continue; // this hour is skipped by a clock change
      if (slot.startMs < Math.max(fromMs, preferred.startMs)) continue;
      if (slot.endMs > Math.min(untilMs, preferred.endMs)) continue;
      if (!busy.some((b) => overlaps(slot, b))) slots.push(slot);
    }
  }
  return slots;
}
