// Free study slots on a fixed grid (1 hour or 30 minutes), inside preferred study hours, outside all busy time.
import type { ISODate, PlannerInput } from '../types/index.js';
import { busyTimes, mergeBusy, type Interval } from './busy.js';
import { lifeBusy } from './day.js';
import { extraWindowMs } from './limits.js';
import { addDays, instantAt, localDateOf, localMinuteOf, toIso, zoneOf } from './time.js';

export interface StudySlot extends Interval {
  date: ISODate; // local date
}

/**
 * Preferred study hours on one date, widened if the student asked for it that week. An end at or
 * before the start (e.g. '00:00') means midnight. Sleep stays busy whatever the window.
 */
function preferredHours(input: PlannerInput, date: ISODate, zone: string): Interval {
  const { preferredStudyStart: start, preferredStudyEnd: end } = input.profile;
  const endMs = end > start ? instantAt(date, end, zone) : instantAt(addDays(date, 1), '00:00', zone);
  const wider = extraWindowMs(input, date);
  return { startMs: instantAt(date, start, zone) - wider, endMs: Math.min(endMs + wider, instantAt(addDays(date, 1), '00:00', zone)) };
}

const pad = (n: number) => String(n).padStart(2, '0');
const DAY_MS = 86_400_000;

/**
 * Free slots of `stepMin` minutes that start at or after `fromMs` and end by `untilMs`, in time order.
 * `realistic` also keeps out of travel, rest, meals, free time and the rest of daily life (day.ts).
 */
export function studySlots(input: PlannerInput, fromMs: number, untilMs: number, stepMin = 60, realistic = false): StudySlot[] {
  const zone = zoneOf(input);
  const first = localDateOf(toIso(fromMs), zone);
  const last = localDateOf(toIso(untilMs), zone);
  const busy = mergeBusy([...busyTimes(input, first, last), ...(realistic ? lifeBusy(input, first, last) : [])]);
  let next = 0; // first busy interval that hasn't ended before the current slot
  const slots: StudySlot[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) {
    const preferred = preferredHours(input, date, zone);
    const midnight = instantAt(date, '00:00', zone);
    // A normal 24-hour day needs no time-zone lookups; a clock-change day checks each slot.
    const plainDay = instantAt(addDays(date, 1), '00:00', zone) - midnight === DAY_MS;
    for (let minute = 0; minute < 1440; minute += stepMin) {
      const startMs = plainDay ? midnight + minute * 60_000 : instantAt(date, `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`, zone);
      const slot = { date, startMs, endMs: startMs + stepMin * 60_000 };
      if (!plainDay && localMinuteOf(startMs, zone) !== minute) continue; // skipped by a clock change
      if (slot.startMs < Math.max(fromMs, preferred.startMs)) continue;
      if (slot.endMs > Math.min(untilMs, preferred.endMs)) continue;
      while (next < busy.length && busy[next].endMs <= slot.startMs) next += 1;
      if (next === busy.length || busy[next].startMs >= slot.endMs) slots.push(slot);
    }
  }
  return slots;
}
