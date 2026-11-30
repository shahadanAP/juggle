/**
 * Setup straight from what the extension read: which term the student is in, and every course they
 * take that term with its due dates. Pure, so setup can skip the Courses screen when D2L is connected.
 */
import { DateTime } from 'luxon';
import type { D2lSnapshot, ISODate } from '../../types';
import { blankCourse, newKey, suggestedTerm, KNOWN_TERMS, type CourseDraft, type KnownTerm, type TermDraft } from '../onboarding/model';
import { sectionsFromD2l, type D2lUnit } from '../onboarding/outlines';
import { coursesFromCalendar, parseCourseLocation } from './d2lCourses';
import { courseLocation, eventsFromSnapshot } from './d2lSnapshot';

/** A course shell often opens a couple of weeks before classes start. */
const EARLY_DAYS = 21;

/** The known term a D2L course belongs to: its start date, else its end date, else the term in its name ("(Fall 2026)"). */
function termOf(course: D2lSnapshot['courses'][number]): KnownTerm | null {
  const at = course.start ?? course.end;
  if (!at) {
    const named = `${course.name} ${course.code}`.toLowerCase();
    return KNOWN_TERMS.find((t) => named.includes(t.label.toLowerCase())) ?? null;
  }
  const day = DateTime.fromISO(at, { zone: 'utc' }).toISODate();
  if (!day) return null;
  return (
    KNOWN_TERMS.find((t) => {
      const from = DateTime.fromISO(t.start).minus({ days: EARLY_DAYS }).toISODate() ?? t.start;
      return day >= from && day <= t.end;
    }) ?? null
  );
}

/**
 * The term to plan, going by D2L: the term running now while there's at least a week of it left
 * (joining late still means this term), then the one Juggle would suggest today, otherwise the term (not yet over) with the most of their courses. Null when D2L's courses
 * carry no dates, so setup keeps its usual suggestion.
 */
export function termFromSnapshot(snapshot: D2lSnapshot, today: ISODate): KnownTerm | null {
  const counts = new Map<string, { term: KnownTerm; n: number }>();
  for (const c of snapshot.courses) {
    const t = termOf(c);
    if (!t) continue;
    const cur = counts.get(t.label) ?? { term: t, n: 0 };
    counts.set(t.label, { term: t, n: cur.n + 1 });
  }
  const lastStart = DateTime.fromISO(today).plus({ days: 7 }).toISODate() ?? today;
  const running = [...counts.values()].find((x) => x.term.start <= today && x.term.end >= lastStart);
  if (running) return running.term;
  const suggested = suggestedTerm(today);
  if (counts.has(suggested.label)) return suggested;
  const open = [...counts.values()].filter((x) => x.term.end >= today).sort((a, b) => b.n - a.n || a.term.start.localeCompare(b.term.start));
  return open[0]?.term ?? null;
}

export interface SemesterFromD2l {
  drafts: CourseDraft[];
  /** Due dates that came in with them. */
  due: number;
  /** Each course's D2L org unit and sections, by course code, so its outline can be found. */
  units: Record<string, D2lUnit>;
}

/**
 * Every course in the term: the ones with due dates (from the same matching a calendar feed uses),
 * plus courses D2L dates to this term that have nothing due yet, so the whole timetable is there.
 */
export function semesterFromSnapshot(snapshot: D2lSnapshot, term: TermDraft, tz: string): SemesterFromD2l {
  const { events } = eventsFromSnapshot(snapshot);
  const found = coursesFromCalendar(events, term, tz);
  const drafts = [...found.drafts];
  const have = new Set(drafts.map((d) => d.code.replace(/\s+/g, '').toUpperCase()));
  for (const c of snapshot.courses) {
    const t = termOf(c);
    if (!t || t.start !== term.start) continue;
    const parsed = parseCourseLocation(courseLocation(c));
    if (!parsed) continue;
    const key = parsed.code.replace(/\s+/g, '').toUpperCase();
    if (have.has(key)) continue;
    have.add(key);
    drafts.push({ ...blankCourse(), key: newKey('course'), code: parsed.code, name: parsed.name, rows: [], warnings: [] });
  }
  drafts.sort((a, b) => a.code.localeCompare(b.code));
  // This term's D2L shell for each course (an older shell with the same code comes second).
  const units: Record<string, D2lUnit> = {};
  const ranked = [...snapshot.courses].sort((a, b) => Number(termOf(b)?.start === term.start) - Number(termOf(a)?.start === term.start));
  for (const c of ranked) {
    const parsed = parseCourseLocation(courseLocation(c));
    if (!parsed || units[parsed.code] || !drafts.some((d) => d.code === parsed.code)) continue;
    units[parsed.code] = { orgUnitId: c.orgUnitId, sections: sectionsFromD2l(c) };
  }
  return { drafts, due: drafts.reduce((n, d) => n + d.rows.length, 0), units };
}
