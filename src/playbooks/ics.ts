// Task 4 (FR-06): the plan as an .ics calendar file (RFC 5545).
import { DateTime } from 'luxon';
import type { ISODateTime, PlannerInput, ScheduleResult } from '../types/index.js';
import { tzOf } from './time.js';

const CRLF = '\r\n';
const encoder = new TextEncoder();

/** Escapes TEXT values: backslash, comma, semicolon and newlines. */
export function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
}

/** Folds a content line so no line is longer than 75 bytes, never splitting a UTF-8 character. */
export function foldLine(line: string): string {
  if (encoder.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  let curBytes = 0;
  for (const ch of line) {
    const b = encoder.encode(ch).length;
    if (curBytes + b > 75) {
      out.push(cur);
      cur = ' ';
      curBytes = 1;
    }
    cur += ch;
    curBytes += b;
  }
  out.push(cur);
  return out.join(CRLF);
}

const icsUtc = (t: ISODateTime) => DateTime.fromISO(t, { zone: 'utc' }).toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");

/**
 * The plan as an .ics calendar: one VEVENT per block, times in UTC. DTSTAMP uses the block's
 * start so the same plan always gives the same file (no clock in playbooks).
 */
export function toICS(schedule: ScheduleResult, input: PlannerInput): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Juggle//Group 11//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Juggle plan',
    `X-WR-TIMEZONE:${tzOf(input)}`,
  ];
  const blocks = [...schedule.blocks].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  for (const b of blocks) {
    if (!DateTime.fromISO(b.start).isValid || !DateTime.fromISO(b.end).isValid) continue;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeText(b.id)}@juggle`,
      `DTSTAMP:${icsUtc(b.start)}`,
      `DTSTART:${icsUtc(b.start)}`,
      `DTEND:${icsUtc(b.end)}`,
      `SUMMARY:${escapeText(b.title)}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join(CRLF) + CRLF;
}
