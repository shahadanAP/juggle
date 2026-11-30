/**
 * Turn AI extraction results (after the student confirms them) into planner data.
 * Pure and deterministic: the same extraction always gives the same ids.
 */
import { DateTime } from 'luxon';
import type { Course, Deliverable, ExtractedRoster, ExtractedSyllabus, ISODate, Shift } from '../types';

/** 'FNCE 341' → 'fnce-341'; 'Midterm #1 (in class)' → 'midterm-1-in-class'. */
export function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'item';
}

function normaliseUtc(value: string | null): string | null {
  if (value === null) return null;
  const dt = DateTime.fromISO(value, { setZone: true });
  if (!dt.isValid) return null;
  return dt.toUTC().toISO({ suppressMilliseconds: true });
}

export interface CourseOptions {
  /** Defaults to `course:<slug of course code>`. Pass a fixed id when re-importing an existing course. */
  id?: string;
  difficulty?: Course['difficulty']; // default 'normal'
  targetBand?: Course['targetBand']; // default 'B'
}

/**
 * Builds a Course from a confirmed syllabus extraction.
 * - Deliverable ids: `<courseId>:<n>-<slug(title)>` (n = 1-based row number), stable for the same input.
 * - `status: 'TBA'` rows keep `due: null`. Rows with no date and no TBA (e.g. participation) keep
 *   `due: null` with status 'scheduled'; the workload model skips them.
 * - Invalid dates become `null`, so the confirm table should block saving rows like that.
 */
export function courseFromExtraction(x: ExtractedSyllabus, opts: CourseOptions = {}): Course {
  const code = x.course_code.trim();
  const id = opts.id ?? `course:${slugify(code)}`;
  const deliverables: Deliverable[] = x.deliverables.map((d, i) => {
    const tba = d.status === 'TBA';
    return {
      id: `${id}:${i + 1}-${slugify(d.title)}`,
      courseId: id,
      title: d.title.trim(),
      type: d.type,
      due: tba ? null : normaliseUtc(d.due),
      weightPct: d.weight_pct,
      status: tba ? 'TBA' : 'scheduled',
    };
  });
  return {
    id,
    code,
    name: x.course_name.trim(),
    credits: x.credits > 0 ? x.credits : 3,
    difficulty: opts.difficulty ?? 'normal',
    targetBand: opts.targetBand ?? 'B',
    classMeetings: x.class_meetings.map((m) => ({
      day: m.day,
      start: m.start,
      end: m.end,
      recurrence: m.recurrence,
      ...(m.from ? { from: m.from } : {}),
      ...(m.until ? { until: m.until } : {}),
    })),
    deliverables,
  };
}

/**
 * Converts a confirmed roster week into confirmed `Shift`s.
 * Local wall times in `timezone` become UTC ISO strings (DST-safe). An end time at or before the
 * start (e.g. 22:00–02:00) is treated as an overnight shift ending the next day.
 * Ids: `roster:<weekStart>:<slug(jobLabel)>:<date>T<start>` (stable for the same input).
 * Rows with an unreadable date or time are skipped (the confirm table should catch them first).
 */
export function shiftsFromRoster(
  x: ExtractedRoster,
  weekStart: ISODate,
  timezone: string,
  jobLabel: string,
  offCampus: boolean,
): Shift[] {
  const job = slugify(jobLabel);
  const out: Shift[] = [];
  for (const row of x.shifts) {
    const start = DateTime.fromISO(`${row.date}T${row.start}`, { zone: timezone });
    let end = DateTime.fromISO(`${row.date}T${row.end}`, { zone: timezone });
    if (!start.isValid || !end.isValid) continue;
    if (end <= start) end = DateTime.fromISO(`${start.plus({ days: 1 }).toISODate()}T${row.end}`, { zone: timezone });
    const startIso = start.toUTC().toISO({ suppressMilliseconds: true });
    const endIso = end.toUTC().toISO({ suppressMilliseconds: true });
    if (!startIso || !endIso) continue;
    out.push({
      id: `roster:${weekStart}:${job}:${row.date}T${row.start}`,
      jobLabel,
      offCampus,
      start: startIso,
      end: endIso,
      confirmed: true,
    });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
