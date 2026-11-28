/**
 * Set up from a D2L calendar: the courses in it (named in each event's location) with their due
 * dates, ready for the student to tick. Pure. Weights aren't in a calendar, so they start at 0.
 */
import { DateTime } from 'luxon';
import { deliverablesFromCalendar } from '../../lib/engine';
import type { Course } from '../../types';
import type { CalendarEvent } from './d2lModel';
import { blankCourse, isValidDate, newKey, type CourseDraft, type DeliverableRow } from '../onboarding/model';

export interface CalendarCourse {
  code: string;
  name: string;
  /** Due dates in the term. */
  due: number;
}

export interface FoundCourses {
  courses: CalendarCourse[];
  drafts: CourseDraft[];
}

const LOCATION = /^\s*([A-Za-z]{2,5})\s*-?\s*(\d{3}(?:\.\d+)?[A-Za-z]?)(?!\d)(.*)$/;
const DUE = /\s-\sDue$/i;
/** D2L lists an extension a second time as "Dropbox Special Access: …". */
const SPECIAL_ACCESS = /^Dropbox Special Access:/i;
const TERM_MARGIN_DAYS = 21;

/** "SENG 511 L01 - (Fall 2026) - Project Management" → SENG 511, Project Management. Null when it names no course. */
export function parseCourseLocation(location: string | undefined): { code: string; name: string } | null {
  const m = LOCATION.exec(location ?? '');
  if (!m) return null;
  // A room or office ("HNSC 128 (Faculty of Science - Program Portal)") isn't a course: a course's
  // code is followed by its section or term, not by a bracketed place.
  if (/^\s*\(/.test(m[3]) && !/^\s*\((Fall|Winter|Spring|Summer)\s+\d{4}\)/i.test(m[3])) return null;
  const parts = m[3].split(/\s[-–—]\s/).map((p) => p.trim());
  const last = parts.length > 1 ? (parts[parts.length - 1] ?? '') : '';
  const name = /^\(.*\)$/.test(last) ? '' : last;
  return { code: `${m[1].toUpperCase()} ${m[2].toUpperCase()}`, name };
}

/** Events with a due date inside the term (and a few weeks around it), without D2L's repeats. */
function dueInTerm(events: CalendarEvent[], term: { start: string; end: string }, tz: string): CalendarEvent[] {
  const from = DateTime.fromISO(term.start, { zone: tz }).minus({ days: TERM_MARGIN_DAYS });
  const to = DateTime.fromISO(term.end, { zone: tz }).plus({ days: TERM_MARGIN_DAYS }).endOf('day');
  const seen = new Set<string>();
  return events.filter((e) => {
    if (!DUE.test(e.title) || SPECIAL_ACCESS.test(e.title)) return false;
    const end = DateTime.fromISO(e.end, { zone: 'utc' }).setZone(tz);
    if (!end.isValid || end < from || end > to) return false;
    const key = `${e.title}|${e.end}|${e.location ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The courses that have something due this term, each as a table the student can still edit. */
export function coursesFromCalendar(events: CalendarEvent[], term: { start: string; end: string }, tz: string, have: Course[] = []): FoundCourses {
  const inTerm = dueInTerm(events, term, tz);
  const names = new Map<string, Map<string, number>>();
  for (const e of inTerm) {
    const c = parseCourseLocation(e.location);
    if (!c) continue;
    const counts = names.get(c.code) ?? new Map<string, number>();
    counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
    names.set(c.code, counts);
  }
  const taken = new Set(have.map((c) => c.code.replace(/\s+/g, '').toUpperCase()));
  const found = [...names.entries()]
    .filter(([code]) => !taken.has(code.replace(/\s+/g, '')))
    .map(([code, counts]) => ({ code, name: [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0]?.[0] ?? '' }))
    .sort((a, b) => a.code.localeCompare(b.code));

  const stand: Course[] = found.map((f) => ({ id: f.code, code: f.code, name: f.name, credits: 3, difficulty: 'normal', targetBand: 'B', classMeetings: [], deliverables: [] }));
  const items = deliverablesFromCalendar(inTerm, stand);
  const drafts = found.map((f): CourseDraft => {
    const rows = items
      .filter((d) => d.courseId === f.code)
      .map((d): DeliverableRow => {
        const due = d.due ? DateTime.fromISO(d.due, { zone: 'utc' }).setZone(tz) : null;
        const valid = !!due && due.isValid;
        return {
          key: newKey('row'),
          title: d.title,
          type: d.type,
          dueDate: valid ? (due.toISODate() ?? '') : '',
          dueTime: valid ? due.toFormat('HH:mm') : '23:59',
          tba: false,
          weightPct: '0',
          sharePct: '',
          confidence: null,
        };
      })
      .filter((r) => isValidDate(r.dueDate));
    return { ...blankCourse(), key: newKey('course'), code: f.code, name: f.name, rows, warnings: [] };
  });
  return {
    courses: found.map((f, i) => ({ ...f, due: drafts[i].rows.length })),
    drafts,
  };
}
