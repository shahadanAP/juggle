/**
 * Lessons from D2L: which course each PDF belongs to, which week to study it, and turning a read PDF
 * into a Lesson. Reading itself (download + pdf.js) lives in the screen; everything here is pure.
 */
import { DateTime } from 'luxon';
import { deliverablesFromCalendar } from '../../lib/engine';
import { excerptOf, lessonHours, lessonSessions, levelOf, measure } from '../../lib/lessons/estimate';
import type { Course, D2lSnapshot, ISODate, Lesson, PlannerInput } from '../../types';
import { courseLocation } from './d2lSnapshot';

export type D2lFile = NonNullable<D2lSnapshot['files']>[number];

export const lessonId = (f: Pick<D2lFile, 'orgUnitId' | 'topicId'>) => `d2l:${f.orgUnitId}:${f.topicId}`;

/** The Juggle course a D2L course is, matched by code the same way due dates are. */
export function matchCourse(c: D2lSnapshot['courses'][number], courses: Course[]): Course | null {
  const where = courseLocation(c);
  const probe = { uid: 'probe', title: `${where} - Due`, start: '2026-01-01T00:00:00Z', end: '2026-01-01T00:00:00Z', location: where };
  const hit = deliverablesFromCalendar([probe], courses)[0];
  return courses.find((x) => x.id === hit?.courseId) ?? null;
}

/** Monday of the week a date falls in, in the student's zone. */
export function mondayOf(iso: string, tz: string): ISODate {
  const d = DateTime.fromISO(iso, { zone: 'utc' }).setZone(tz);
  return (d.isValid ? d : DateTime.now().setZone(tz)).startOf('week').toISODate() ?? '';
}

/** A Monday inside the term (the first or last teaching week when it falls outside). */
export function clampWeek(week: ISODate, input: Pick<PlannerInput, 'semesterStart' | 'semesterEnd'>, tz: string): ISODate {
  const first = mondayOf(`${input.semesterStart}T12:00:00`, tz);
  const last = mondayOf(`${input.semesterEnd}T12:00:00`, tz);
  return week < first ? first : week > last ? last : week;
}

/**
 * The week to study a file: the week D2L opens it, else the week it was last changed (lecture notes
 * usually go up the week they're taught), else this week. Kept inside the term.
 */
export function defaultWeek(f: D2lFile, input: Pick<PlannerInput, 'semesterStart' | 'semesterEnd'>, tz: string, today: ISODate): ISODate {
  const when = f.available ?? f.modified ?? `${today}T12:00:00Z`;
  return clampWeek(mondayOf(when, tz), input, tz);
}

export interface FileChoice {
  file: D2lFile;
  key: string;
  courseId: string;
  week: ISODate;
  /** Already a lesson in the plan. */
  already: boolean;
  /** Its week is over. */
  past: boolean;
}

export interface FileChoices {
  /** Per Juggle course, its PDFs in D2L's order. */
  groups: { course: Course; files: FileChoice[] }[];
  /** D2L courses with PDFs that didn't match a Juggle course. */
  unmatched: { name: string; count: number }[];
}

/** Every PDF in the snapshot, grouped by Juggle course. */
export function fileChoices(snapshot: D2lSnapshot, input: PlannerInput, tz: string, today: ISODate): FileChoices {
  const files = snapshot.files ?? [];
  const have = new Set((input.lessons ?? []).map((l) => l.id));
  const thisWeek = mondayOf(`${today}T12:00:00`, tz);
  const groups = new Map<string, { course: Course; files: FileChoice[] }>();
  const unmatched: FileChoices['unmatched'] = [];
  for (const c of snapshot.courses) {
    const mine = files.filter((f) => f.orgUnitId === c.orgUnitId);
    if (mine.length === 0) continue;
    const course = matchCourse(c, input.courses);
    if (!course) {
      unmatched.push({ name: c.name || c.code, count: mine.length });
      continue;
    }
    const group = groups.get(course.id) ?? { course, files: [] };
    for (const f of mine) {
      const week = defaultWeek(f, input, tz, today);
      group.files.push({ file: f, key: lessonId(f), courseId: course.id, week, already: have.has(lessonId(f)), past: week < thisWeek });
    }
    groups.set(course.id, group);
  }
  const order = new Map(input.courses.map((c, i) => [c.id, i]));
  return { groups: [...groups.values()].sort((a, b) => (order.get(a.course.id) ?? 0) - (order.get(b.course.id) ?? 0)), unmatched };
}

/** Ticked to start with: new files for this week or later, at most `max` (reading takes a while). */
export function defaultPicks(choices: FileChoices, max = 12): Set<string> {
  const all = choices.groups.flatMap((g) => g.files).filter((f) => !f.already && !f.past);
  all.sort((a, b) => a.week.localeCompare(b.week));
  return new Set(all.slice(0, max).map((f) => f.key));
}

/** A lesson from a read PDF. The AI's topics and approach are added later, when they come. */
export function lessonFromText(
  base: { id: string; courseId: string; title: string; module: string; week: ISODate },
  pages: string[],
  totalPages: number,
): { lesson: Lesson; excerpt: string } {
  const m = measure(pages, totalPages);
  const { level, reasons } = levelOf(m);
  const hours = lessonHours(m, level);
  return {
    lesson: { ...base, kind: m.kind, pages: m.pages, words: m.words, level, hours, reasons, topics: [], approach: null, sessions: lessonSessions(m, hours), status: 'planned' },
    excerpt: excerptOf(pages),
  };
}

/** New hours for a lesson: its study steps are rescaled to match. */
export function withHours(lesson: Lesson, hours: number): Lesson {
  const h = Math.min(10, Math.max(0.25, Math.round(hours * 4) / 4));
  const before = lesson.sessions.reduce((s, x) => s + x.minutes, 0) || 1;
  const total = Math.round(h * 60);
  let left = total;
  const sessions = lesson.sessions.map((s, i, all) => {
    const minutes = i === all.length - 1 ? left : Math.max(5, Math.round((s.minutes * total) / before / 5) * 5);
    left -= minutes;
    return { ...s, minutes: Math.max(0, minutes) };
  });
  return { ...lesson, hours: h, sessions: sessions.filter((s) => s.minutes > 0) };
}

/** Adds lessons to the plan; one with the same id (read again) replaces the old one. */
export function addLessons(input: PlannerInput, lessons: Lesson[]): PlannerInput {
  const ids = new Set(lessons.map((l) => l.id));
  return { ...input, lessons: [...(input.lessons ?? []).filter((l) => !ids.has(l.id)), ...lessons] };
}
