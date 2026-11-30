import { DateTime } from 'luxon';
import { nextDay, overnight } from './changeForms';
import type { Deliverable, DeliverableType, ISODate, OneOffEvent, PlannerInput } from '../../types';

/** What the student can add from a calendar. "Custom" is an event with a start and end time. */
export type TaskCategory = 'exam' | 'assignment' | 'project' | 'quiz' | 'custom';

export const TASK_CATEGORIES: { id: TaskCategory; label: string; hint: string }[] = [
  { id: 'exam', label: 'Exam', hint: 'A midterm or final' },
  { id: 'assignment', label: 'Assignment', hint: 'Assignments and case reports' },
  { id: 'project', label: 'Project', hint: 'Group or solo project' },
  { id: 'quiz', label: 'Quiz', hint: 'A short test' },
  { id: 'custom', label: 'Custom', hint: 'Anything with a start and end time' },
];

export interface TaskValues {
  category: TaskCategory;
  /** Only for exams. */
  examKind: 'midterm' | 'final';
  title: string;
  courseId: string;
  date: ISODate;
  /** "HH:mm"; empty means end of day for a deadline. */
  time: string;
  /** Custom only. */
  start: string;
  end: string;
  /** 0–100, optional, deadlines only. */
  weight: string;
}

export type NewTask =
  | { kind: 'deliverable'; courseId: string; deliverable: Deliverable }
  | { kind: 'event'; event: OneOffEvent };

export type TaskErrors = Partial<Record<'title' | 'courseId' | 'date' | 'time' | 'end' | 'weight', string>>;

export function emptyTask(input: PlannerInput, date: ISODate, category: TaskCategory = 'assignment'): TaskValues {
  return { category, examKind: 'midterm', title: '', courseId: input.courses[0]?.id ?? '', date, time: '', start: '09:00', end: '10:00', weight: '' };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The deliverable type a category saves as. */
export function typeOf(v: TaskValues): DeliverableType {
  return v.category === 'exam' ? v.examKind : (v.category as Exclude<TaskCategory, 'exam' | 'custom'>);
}

/** Title used when the student leaves it blank, e.g. "Final exam" or "Project". */
export function defaultTitle(v: TaskValues): string {
  if (v.category === 'exam') return v.examKind === 'final' ? 'Final exam' : 'Midterm';
  return TASK_CATEGORIES.find((c) => c.id === v.category)!.label;
}

export function validateTask(v: TaskValues, input: PlannerInput): TaskErrors {
  const e: TaskErrors = {};
  if (!DateTime.fromISO(v.date).isValid) e.date = 'Pick a date.';
  if (v.category === 'custom') {
    if (!v.title.trim()) e.title = 'Give it a name.';
    if (!TIME.test(v.start)) e.time = 'Pick a start time.';
    if (!TIME.test(v.end)) e.end = 'Pick an end time.';
    else if (TIME.test(v.start) && v.end <= v.start && !overnight(v.start, v.end)) e.end = 'End after it starts.';
  } else {
    if (!input.courses.some((c) => c.id === v.courseId)) e.courseId = 'Pick a course.';
    if (v.time && !TIME.test(v.time)) e.time = 'Use a time like 14:30.';
    if (v.weight) {
      const w = Number(v.weight);
      if (!Number.isFinite(w) || w < 0 || w > 100) e.weight = 'Between 0 and 100.';
    }
  }
  return e;
}

/** Turns valid form values into what gets saved. `id` keeps it testable. */
export function buildTask(v: TaskValues, tz: string, id: string): NewTask {
  if (v.category === 'custom') {
    const at = (t: string, date = v.date) => DateTime.fromISO(`${date}T${t}`, { zone: tz }).toUTC().toISO()!;
    return { kind: 'event', event: { id, title: v.title.trim(), start: at(v.start), end: at(v.end, overnight(v.start, v.end) ? nextDay(v.date) : v.date) } };
  }
  // No time given: due at the end of that day, the same way syllabus dates without a time are stored.
  const due = DateTime.fromISO(`${v.date}T${v.time || '23:59'}`, { zone: tz }).toUTC().toISO()!;
  return {
    kind: 'deliverable',
    courseId: v.courseId,
    deliverable: { id, courseId: v.courseId, title: v.title.trim() || defaultTitle(v), type: typeOf(v), due, weightPct: v.weight ? Number(v.weight) : 0, status: 'scheduled' },
  };
}

/** The plan with the deadline in its course: added, or put in place of the one with the same id (events are added by the rebalance itself). */
export function withDeliverable(input: PlannerInput, courseId: string, deliverable: Deliverable): PlannerInput {
  return { ...input, courses: input.courses.map((c) => (c.id !== courseId ? c : { ...c, deliverables: c.deliverables.some((d) => d.id === deliverable.id) ? c.deliverables.map((d) => (d.id === deliverable.id ? deliverable : d)) : [...c.deliverables, deliverable] })) };
}
