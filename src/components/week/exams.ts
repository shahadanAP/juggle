// Exam sittings to draw: the time a student is in the room writing a midterm or final. The scheduler
// already treats this time as busy (src/logic/exams.ts); these helpers make it visible.
import { EXAM_SITTING_MIN } from '../../logic/exams';
import { toLocalDate } from '../../lib/format';
import type { ISODate, ISODateTime, PlannerInput } from '../../types';
import { tzOf } from './weekModel';

export interface ExamSitting {
  id: string; // "exam:<deliverableId>"
  /** The matching DueItem key ("d:<deliverableId>"), to open its deadline sheet. */
  dueKey: string;
  courseId: string;
  code: string; // "FNCE 341"
  title: string; // "Midterm"
  start: ISODateTime; // the due time: when the exam starts
  end: ISODateTime; // start + EXAM_SITTING_MIN
}

const SITTING_TYPES = new Set(['midterm', 'final']);

/** Every scheduled midterm and final with a due time, as sittings, soonest first. */
export function examSittings(input: PlannerInput): ExamSitting[] {
  const out: ExamSitting[] = [];
  for (const c of input.courses) {
    for (const d of c.deliverables) {
      if (d.status !== 'scheduled' || !d.due || !SITTING_TYPES.has(d.type)) continue;
      const startMs = Date.parse(d.due);
      if (!Number.isFinite(startMs)) continue;
      out.push({
        id: `exam:${d.id}`,
        dueKey: `d:${d.id}`,
        courseId: c.id,
        code: c.code,
        title: d.title,
        start: d.due,
        end: new Date(startMs + EXAM_SITTING_MIN * 60_000).toISOString().replace('.000Z', 'Z'),
      });
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

/** The sittings that start on one local day. */
export function examSittingsOn(input: PlannerInput, date: ISODate): ExamSitting[] {
  const tz = tzOf(input);
  return examSittings(input).filter((s) => toLocalDate(s.start, tz) === date);
}
