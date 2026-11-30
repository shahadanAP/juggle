/**
 * Is the student on track, by D2L's own record? Compares the extension's hand-ins with the plan:
 * assignments handed in that the plan still has open, and ones past due with no hand-in. Pure.
 */
import { findExisting } from '../imports/d2lModel';
import { matchCourse } from '../imports/lessonsModel';
import type { Course, D2lSnapshot, Deliverable, PlannerInput } from '../../types';

export interface TrackItem {
  /** Stable key for "seen": the D2L item and its due date, so a new due date asks again. */
  key: string;
  deliverable: Deliverable;
  course: Course;
  /** When it was handed in on D2L; null for one past due with no hand-in. */
  submittedAt: string | null;
}

export interface D2lTrack {
  /** Handed in on D2L, still open in the plan: offer to mark them done. */
  handedIn: TrackItem[];
  /** Past due, open in the plan, and D2L shows no hand-in. */
  missing: TrackItem[];
}

/** The plan's graded item for a D2L assignment: the one imported from it, else one that looks the same. */
export function planItem(item: D2lSnapshot['items'][number], course: Course, tz: string): Deliverable | null {
  const imported = course.deliverables.find((d) => d.id === `d2l:${item.id}`);
  if (imported) return imported;
  const probe: Deliverable = { id: `probe:${item.id}`, courseId: course.id, title: item.title, type: 'assignment', due: item.due, weightPct: 0, status: 'scheduled' };
  return findExisting(probe, course, tz);
}

export function d2lTrack(snapshot: D2lSnapshot, input: PlannerInput, tz: string, now: number, seen: ReadonlySet<string> = new Set()): D2lTrack {
  const courses = new Map(snapshot.courses.map((c) => [c.orgUnitId, matchCourse(c, input.courses)]));
  const handedIn: TrackItem[] = [];
  const missing: TrackItem[] = [];
  const used = new Set<string>();
  for (const item of snapshot.items) {
    if (item.source !== 'dropbox' || item.submittedAt === undefined) continue;
    const course = courses.get(item.orgUnitId);
    if (!course) continue;
    const deliverable = planItem(item, course, tz);
    if (!deliverable || deliverable.status === 'done' || used.has(deliverable.id)) continue;
    const key = `${item.id}|${item.due ?? ''}|${item.submittedAt ? 'in' : 'out'}`;
    if (seen.has(key)) continue;
    if (item.submittedAt) {
      used.add(deliverable.id);
      handedIn.push({ key, deliverable, course, submittedAt: item.submittedAt });
    } else if (item.due && Date.parse(item.due) < now) {
      used.add(deliverable.id);
      missing.push({ key, deliverable, course, submittedAt: null });
    }
  }
  const byDue = (a: TrackItem, b: TrackItem) => (a.deliverable.due ?? '').localeCompare(b.deliverable.due ?? '');
  return { handedIn: handedIn.sort(byDue), missing: missing.sort(byDue) };
}

/** Marks graded items done; the plan then drops their remaining prep. */
export function markDone(input: PlannerInput, ids: ReadonlySet<string>): PlannerInput {
  return {
    ...input,
    courses: input.courses.map((c) =>
      c.deliverables.some((d) => ids.has(d.id)) ? { ...c, deliverables: c.deliverables.map((d) => (ids.has(d.id) ? { ...d, status: 'done' as const } : d)) } : c,
    ),
  };
}
