// D2L calendar import (FR-20): read an iCalendar file and turn course events into deliverables.
// The student confirms every row before anything is saved; weights start at 0 for them to fill in.
import { DateTime } from 'luxon';
import type { Course, Deliverable, DeliverableType, ISODateTime } from '../types/index.js';
import { DEFAULT_TZ, utcIso } from './time.js';

export interface IcsEvent {
  uid: string;
  title: string;
  start: ISODateTime;
  end: ISODateTime;
  /** D2L puts the course here ("SENG 511 L01 - (Fall 2026) - …"), not in the title. */
  location?: string;
}

/** Undoes iCalendar text escaping: \n, \, \; and \\. */
function unescapeText(v: string): string {
  return v.replace(/\\([nN,;\\])/g, (_m, c: string) => (c === 'n' || c === 'N' ? ' ' : c)).trim();
}

interface Prop {
  params: Record<string, string>;
  value: string;
}

/** `DTSTART;TZID=America/Edmonton:20261015T235900` → name, params and value. */
function parseLine(line: string): { name: string; prop: Prop } | null {
  // The value starts at the first ':' outside a quoted parameter value.
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') quoted = !quoted;
    else if (ch === ':' && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon <= 0) return null;
  const [rawName, ...rawParams] = line.slice(0, colon).split(';');
  const params: Record<string, string> = {};
  for (const p of rawParams) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: (rawName ?? '').toUpperCase(), prop: { params, value: line.slice(colon + 1) } };
}

/** A zone luxon knows, or the default (D2L and Outlook sometimes send Windows names). */
function zoneFor(tzid: string | undefined): string {
  if (!tzid) return DEFAULT_TZ;
  return DateTime.local().setZone(tzid).isValid ? tzid : DEFAULT_TZ;
}

/** An all-day value or a date-time (UTC with Z, a TZID, or floating = Edmonton). */
function readTime(prop: Prop): { dt: DateTime; allDay: boolean } | null {
  const v = prop.value.trim();
  if (prop.params.VALUE === 'DATE' || /^\d{8}$/.test(v)) {
    const dt = DateTime.fromFormat(v.slice(0, 8), 'yyyyMMdd', { zone: zoneFor(prop.params.TZID) });
    return dt.isValid ? { dt, allDay: true } : null;
  }
  const m = /^(\d{8})T(\d{4})(\d{2})?(Z)?$/i.exec(v);
  if (!m) return null;
  const text = `${m[1]}T${m[2]}${m[3] ?? '00'}`;
  const zone = m[4] ? 'utc' : zoneFor(prop.params.TZID);
  const dt = DateTime.fromFormat(text, "yyyyMMdd'T'HHmmss", { zone });
  return dt.isValid ? { dt, allDay: false } : null;
}

/**
 * Every timed or all-day VEVENT, start-ordered. Handles folded lines, `VALUE=DATE`, `TZID` and UTC
 * times. An all-day event runs to 23:59 on its last day (DTEND is exclusive), so a due date stays on
 * the day D2L shows. Cancelled events and events with no start are skipped.
 */
export function parseICS(text: string): IcsEvent[] {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const out: IcsEvent[] = [];
  let cur: Record<string, Prop> | null = null;
  let nested = 0; // VALARM and other blocks inside a VEVENT

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line) continue;
    const upper = line.toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      cur = {};
      nested = 0;
      continue;
    }
    if (!cur) continue;
    if (upper.startsWith('BEGIN:')) {
      nested++;
      continue;
    }
    if (upper.startsWith('END:') && nested > 0) {
      nested--;
      continue;
    }
    if (upper === 'END:VEVENT') {
      const ev = cur;
      cur = null;
      if ((ev.STATUS?.value ?? '').toUpperCase() === 'CANCELLED' || !ev.DTSTART) continue;
      const start = readTime(ev.DTSTART);
      if (!start) continue;
      let end = ev.DTEND ? readTime(ev.DTEND) : null;
      if (end && end.dt < start.dt) end = null;
      const endDt = start.allDay
        ? (end && end.dt > start.dt ? end.dt.minus({ days: 1 }) : start.dt).set({ hour: 23, minute: 59, second: 0 })
        : (end?.dt ?? start.dt);
      const startIso = utcIso(start.dt);
      const location = unescapeText(ev.LOCATION?.value ?? '');
      out.push({
        uid: ev.UID?.value.trim() || `${startIso}|${ev.SUMMARY?.value ?? ''}`,
        title: unescapeText(ev.SUMMARY?.value ?? '') || 'Untitled event',
        start: startIso,
        end: utcIso(endDt),
        ...(location ? { location } : {}),
      });
      continue;
    }
    if (nested > 0) continue;
    const parsed = parseLine(line);
    if (parsed && !(parsed.name in cur)) cur[parsed.name] = parsed.prop;
  }

  return out.sort((a, b) => a.start.localeCompare(b.start) || a.uid.localeCompare(b.uid));
}

/** Deliverable type from words in the title; anything else is an assignment. */
export function guessType(title: string): DeliverableType {
  const t = title.toLowerCase();
  if (/\bquiz/.test(t)) return 'quiz';
  if (/\bmid-?\s?term/.test(t)) return 'midterm';
  if (/\bproject/.test(t)) return 'project';
  if (/\bcase\b/.test(t)) return 'case_report';
  if (/\bfinal\b/.test(t)) return 'final';
  if (/\bexam\b/.test(t)) return 'midterm';
  return 'assignment';
}

/** "ACCT 217" matches "ACCT 217", "acct217" and "ACCT-217", but not "ACCT 2170". "CPSC 399.07" too. */
function codePattern(code: string): RegExp | null {
  const m = /^\s*([A-Za-z]+)\s*[-_ ]?\s*(\d+(?:\.\d+)?[A-Za-z]?)\s*$/.exec(code);
  if (!m) return null;
  return new RegExp(`(^|[^A-Za-z])${m[1]}[\\s_-]*${m[2].replace('.', '\\.')}(?![0-9])`, 'i');
}

/** D2L's "… - Available" marks the day something opens, which isn't a due date. */
const OPENS = /\s-\s(Available|Availability Starts)$/i;

/**
 * One deliverable per event whose title, or else whose location (D2L), names a course code. D2L's
 * opening dates are left out and its " - Due" ending is dropped. The longest matching code wins
 * ("ACCT 217" over "ACCT 21"). Due = the event's end. Weight 0: the student fills it in on the
 * confirm table. Ids are `d2l:<uid>`, so importing the same calendar twice gives the same ids.
 */
export function deliverablesFromCalendar(events: IcsEvent[], courses: Course[]): Deliverable[] {
  const patterns = courses
    .map((c) => ({ course: c, re: codePattern(c.code) }))
    .filter((p): p is { course: Course; re: RegExp } => p.re !== null)
    .sort((a, b) => b.course.code.length - a.course.code.length);

  return events.flatMap((e): Deliverable[] => {
    const named = (text: string) => patterns.find((p) => p.re.test(text));
    const hit = named(e.title) ?? (OPENS.test(e.title) ? undefined : named(e.location ?? ''));
    if (!hit) return [];
    const title = e.title.replace(/\s-\sDue$/i, '');
    return [
      {
        id: `d2l:${e.uid}`,
        courseId: hit.course.id,
        title,
        type: guessType(title),
        due: e.end,
        weightPct: 0,
        status: 'scheduled',
      },
    ];
  });
}
