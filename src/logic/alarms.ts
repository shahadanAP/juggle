// What is worth a reminder, and a calendar file whose events carry alarms. A phone's own calendar app
// then does the alerting, even with Juggle closed. Pure: the caller gives the date to start from.
import type { ISODate, PlannerInput, ScheduleResult } from '../types/index.js';
import { addDays, dayInWeek, instantAt, instantMs, isBreakWeek, mondayOf, occursInWeek, weekNumberOf, zoneOf } from './time.js';

export type RemindKind = 'class' | 'study' | 'due';

export interface Remindable {
  key: string;
  kind: RemindKind;
  title: string;
  startMs: number;
  endMs: number;
}

/** How early each kind of thing is announced, in minutes. A deadline can have several. */
export interface ReminderLeads {
  classMin: number;
  studyMin: number;
  dueMin: number[];
}

export const DEFAULT_LEADS: ReminderLeads = { classMin: 30, studyMin: 10, dueMin: [1440, 60] };


/** Classes, planned study and deadlines from `from` for `days` days, soonest first. */
export function remindables(input: PlannerInput, schedule: ScheduleResult | null, from: ISODate, days = 28): Remindable[] {
  const zone = zoneOf(input);
  const until = addDays(from, days);
  const fromMs = instantAt(from, '00:00', zone);
  const untilMs = instantAt(until, '00:00', zone);
  const out: Remindable[] = [];

  for (let week = mondayOf(from); week <= until; week = addDays(week, 7)) {
    if (week < mondayOf(input.semesterStart) || week > mondayOf(input.semesterEnd) || isBreakWeek(input, week)) continue;
    const n = weekNumberOf(input, week);
    for (const c of input.courses) {
      c.classMeetings.filter((s) => occursInWeek(s, n, week)).forEach((s, i) => {
        const date = dayInWeek(week, s.day);
        const startMs = instantAt(date, s.start, zone);
        if (startMs >= fromMs && startMs < untilMs) out.push({ key: `class:${c.id}:${date}:${s.start}:${i}`, kind: 'class', title: `${c.code} class`, startMs, endMs: instantAt(date, s.end, zone) });
      });
    }
  }
  for (const b of schedule?.blocks ?? []) {
    const startMs = instantMs(b.start);
    if (!b.done && b.kind !== 'buffer' && startMs >= fromMs && startMs < untilMs) out.push({ key: `study:${b.id}`, kind: 'study', title: b.title, startMs, endMs: instantMs(b.end) });
  }
  for (const c of input.courses) {
    for (const d of c.deliverables) {
      if (!d.due || d.status !== 'scheduled') continue;
      const startMs = instantMs(d.due);
      if (startMs >= fromMs && startMs < untilMs) out.push({ key: `due:${d.id}`, kind: 'due', title: `${c.code} ${d.title} due`, startMs, endMs: startMs + 30 * 60_000 });
    }
  }
  for (const a of input.applications ?? []) {
    if (a.stage !== 'researching') continue;
    const startMs = instantMs(a.deadline);
    if (startMs >= fromMs && startMs < untilMs) out.push({ key: `due:${a.id}`, kind: 'due', title: `${a.company} application due`, startMs, endMs: startMs + 30 * 60_000 });
  }
  return out.sort((a, b) => a.startMs - b.startMs || a.key.localeCompare(b.key));
}

/** Every alert due between two instants, each at its lead time before the thing starts. */
export function alertsBetween(items: Remindable[], leads: ReminderLeads, fromMs: number, toMs: number): { atMs: number; item: Remindable; leadMin: number }[] {
  const out: { atMs: number; item: Remindable; leadMin: number }[] = [];
  for (const item of items) {
    const list = item.kind === 'class' ? [leads.classMin] : item.kind === 'study' ? [leads.studyMin] : leads.dueMin;
    for (const leadMin of list) {
      const atMs = item.startMs - leadMin * 60_000;
      if (atMs >= fromMs && atMs < toMs) out.push({ atMs, item, leadMin });
    }
  }
  return out.sort((a, b) => a.atMs - b.atMs || a.item.key.localeCompare(b.item.key));
}

/** "30 minutes", "1 hour", "1 day". */
export function leadWords(min: number): string {
  if (min % 1440 === 0) return `${min / 1440} day${min === 1440 ? '' : 's'}`;
  if (min % 60 === 0) return `${min / 60} hour${min === 60 ? '' : 's'}`;
  return `${min} minutes`;
}

const CRLF = '\r\n';
const encoder = new TextEncoder();
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function fold(line: string): string {
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = encoder.encode(ch).length;
    if (bytes + b > 75) {
      parts.push(cur);
      cur = ' ';
      bytes = 1;
    }
    cur += ch;
    bytes += b;
  }
  parts.push(cur);
  return parts.join(CRLF);
}

/** An .ics file of the next `days` days, each event with alarms at the chosen lead times. */
export function alarmCalendar(input: PlannerInput, schedule: ScheduleResult | null, from: ISODate, leads: ReminderLeads = DEFAULT_LEADS, days = 28): string {
  const stamp = instantAt(from, '00:00', zoneOf(input));
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Juggle//Alarms//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Juggle reminders'];
  for (const item of remindables(input, schedule, from, days)) {
    const alarms = item.kind === 'class' ? [leads.classMin] : item.kind === 'study' ? [leads.studyMin] : leads.dueMin;
    lines.push('BEGIN:VEVENT', `UID:${esc(item.key)}@juggle-alarms`, `DTSTAMP:${utc(stamp)}`, `DTSTART:${utc(item.startMs)}`, `DTEND:${utc(item.endMs)}`, `SUMMARY:${esc(item.title)}`);
    for (const min of alarms) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`${item.title} in ${leadWords(min)}`)}`, `TRIGGER:-PT${min}M`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join(CRLF) + CRLF;
}

