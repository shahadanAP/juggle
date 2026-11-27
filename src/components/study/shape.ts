// The shape a plan gives the next seven days, for comparing study methods.
import { hoursBetween, toLocalDate } from '../../lib/format';
import type { ISODate, ISODateTime, ScheduleResult } from '../../types';
import { addDays } from '../today/todayModel';

export interface WeekShape {
  days: { date: ISODate; sessions: number[] }[]; // session lengths in hours, in time order
  count: number;
  studyDays: number;
  hours: number;
  unplacedHours: number;
}

export function weekShape(schedule: ScheduleResult, now: ISODateTime, tz: string): WeekShape {
  const today = toLocalDate(now, tz);
  const days = Array.from({ length: 7 }, (_, i) => ({ date: addDays(today, i), sessions: [] as number[] }));
  const index = new Map(days.map((d, i) => [d.date, i]));
  for (const b of [...schedule.blocks].sort((a, c) => a.start.localeCompare(c.start))) {
    const i = index.get(toLocalDate(b.start, tz));
    if (i !== undefined && Date.parse(b.end) > Date.parse(now) && !b.done) days[i].sessions.push(hoursBetween(b.start, b.end));
  }
  const all = days.flatMap((d) => d.sessions);
  return {
    days,
    count: all.length,
    studyDays: days.filter((d) => d.sessions.length).length,
    hours: all.reduce((s, h) => s + h, 0),
    unplacedHours: schedule.unplaced.reduce((s, u) => s + u.hours, 0),
  };
}
