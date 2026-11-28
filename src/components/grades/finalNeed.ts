/**
 * "What do I need on the final?" (ROADMAP §5). For one course: what is still ungraded (usually the
 * final) and the average each band needs on it, against the student's own cut-offs. The maths is
 * `gradeOutlook` (src/logic); this only picks the open items and sorts the answer into a kind.
 */
import { DateTime } from 'luxon';
import { gradeOutlook, type Band, type Cutoffs } from '../../logic/gradePlan';
import type { Course, Deliverable, GradeEntry, ISODate } from '../../types';
import { pct, pctNeeded } from './gradeText';

export type NeedKind = 'needed' | 'secured' | 'out_of_reach';

export interface BandNeed {
  band: Band;
  cutoff: number;
  kind: NeedKind;
  /** Average needed on what's left; can pass 100 (out of reach) or fall below 0 (secured). */
  pct: number;
}

export type FinalNeed =
  /** No item carries weight, so there is nothing to work out. */
  | { kind: 'empty' }
  /** Everything weighted has a mark. */
  | { kind: 'complete'; finalPct: number }
  | {
      kind: NeedKind | 'no_marks';
      /** The student's target band. */
      band: Band;
      /** What the target needs on average across what's left. */
      pct: number;
      /** What's left, as a share of the course grade (0–100). */
      remainingWeight: number;
      /** The open weighted items, heaviest first. */
      items: Deliverable[];
      /** A, B and C, highest first. */
      bands: BandNeed[];
      /** When the target is out of reach: the best band still reachable, or null. */
      fallback: BandNeed | null;
      /** The course grade with 100 on everything left. */
      bestPct: number;
    };

const BANDS: Band[] = ['A', 'B', 'C'];
const kindOf = (need: number): NeedKind => (need > 100 + 1e-9 ? 'out_of_reach' : need <= 1e-9 ? 'secured' : 'needed');

export function finalNeed(course: Course, grades: GradeEntry[], cutoffs: Cutoffs): FinalNeed {
  const marked = new Set(grades.filter((g) => Number.isFinite(g.scorePct)).map((g) => g.deliverableId));
  const weighted = course.deliverables.filter((d) => Number.isFinite(d.weightPct) && d.weightPct > 0);
  if (weighted.length === 0) return { kind: 'empty' };
  const target = gradeOutlook(course, grades, cutoffs[course.targetBand]);
  if (target.neededPct === null) return { kind: 'complete', finalPct: target.securedPct };

  const items = weighted.filter((d) => !marked.has(d.id)).sort((a, b) => b.weightPct - a.weightPct);
  const bands: BandNeed[] = BANDS.map((band) => {
    const need = gradeOutlook(course, grades, cutoffs[band]).neededPct ?? 0;
    return { band, cutoff: cutoffs[band], kind: kindOf(need), pct: need };
  });
  const mine = bands.find((b) => b.band === course.targetBand) as BandNeed;
  const open = target.totalWeight - target.gradedWeight;
  return {
    kind: target.gradedWeight > 0 ? mine.kind : 'no_marks',
    band: course.targetBand,
    pct: mine.pct,
    remainingWeight: target.totalWeight > 0 ? Math.round((open / target.totalWeight) * 1000) / 10 : 0,
    items,
    bands,
    fallback: mine.kind === 'out_of_reach' ? (bands.find((b) => b.kind !== 'out_of_reach' && b.cutoff < mine.cutoff) ?? null) : null,
    bestPct: target.bestPct,
  };
}

/** "the final", "the midterm", "Project 2", or "what's left" for several items. */
export function leftLabel(items: Deliverable[]): string {
  if (items.length !== 1) return "what's left";
  const [d] = items;
  if (d.type === 'final' && /final/i.test(d.title) && d.title.split(/\s+/).length <= 2) return 'the final';
  if (d.type === 'midterm' && /midterm/i.test(d.title) && d.title.split(/\s+/).length <= 2) return 'the midterm';
  return d.title;
}

/** One calm sentence for the top of a course on Grades. Never predicts a grade. */
export function finalNeedLine(course: Course, need: FinalNeed): string {
  if (need.kind === 'empty') return `Add weights to ${course.code}'s items to see what your target needs.`;
  if (need.kind === 'complete') return `Everything in ${course.code} is graded: your marks total ${pct(need.finalPct)}.`;
  const what = leftLabel(need.items);
  const share = `${pct(need.remainingWeight)} of your grade`;
  const a = need.band === 'A' ? 'an' : 'a';
  switch (need.kind) {
    case 'no_marks':
      return `Enter your marks so far to see what ${course.code} needs on ${what}. With none in yet, ${a} ${need.band} needs ${pctNeeded(need.pct)} on average.`;
    case 'secured':
      return `Your ${need.band} in ${course.code} is already secured, whatever happens on ${what}.`;
    case 'out_of_reach':
      return need.fallback
        ? `${a[0].toUpperCase()}${a.slice(1)} ${need.band} in ${course.code} isn't reachable now, even with 100% on ${what}. A ${need.fallback.band} is: it needs ${pctNeeded(Math.max(0, need.fallback.pct))}.`
        : `${a[0].toUpperCase()}${a.slice(1)} ${need.band} in ${course.code} isn't reachable now; 100% on ${what} would bring you to ${pct(need.bestPct)}. Your instructor or an advisor can talk through options.`;
    case 'needed':
      return `To get ${a} ${need.band} in ${course.code} you need ${pctNeeded(need.pct)} on ${what} (${share}).`;
  }
}

/** A short version for a Home tile: "FNCE 341 final: you need 78% for an A". */
export function finalNeedTile(course: Course, item: Deliverable, need: FinalNeed): string | null {
  if (need.kind !== 'needed' && need.kind !== 'secured' && need.kind !== 'out_of_reach') return null;
  const name = `${course.code} ${item.type === 'final' ? 'final' : item.type === 'midterm' ? 'midterm' : item.title}`;
  const a = need.band === 'A' ? 'an' : 'a';
  const several = need.items.length > 1 ? ' on average across what’s left' : '';
  if (need.kind === 'secured') return `${name}: your ${need.band} is already secured`;
  if (need.kind === 'out_of_reach') {
    return need.fallback
      ? `${name}: ${a} ${need.band} is out of reach, a ${need.fallback.band} needs ${pctNeeded(Math.max(0, need.fallback.pct))}${several}`
      : `${name}: 100% would bring you to ${pct(need.bestPct)}`;
  }
  return `${name}: you need ${pctNeeded(need.pct)}${several} for ${a} ${need.band}`;
}

/**
 * The soonest final or midterm, dated within `days` of today and still without a mark, whose course
 * has some marks in (so the figure says something the cut-off alone doesn't).
 */
export function upcomingExamNeed(
  courses: Course[],
  grades: GradeEntry[],
  cutoffsOf: (courseId: string) => Cutoffs,
  today: ISODate,
  tz: string,
  days = 21,
): { course: Course; item: Deliverable; need: FinalNeed; line: string } | null {
  const marked = new Set(grades.map((g) => g.deliverableId));
  const start = DateTime.fromISO(today, { zone: tz }).startOf('day');
  const end = start.plus({ days: days + 1 });
  const exams = courses
    .flatMap((course) => course.deliverables.map((item) => ({ course, item })))
    .filter(({ item }) => (item.type === 'final' || item.type === 'midterm') && item.due && item.weightPct > 0 && !marked.has(item.id))
    .filter(({ item }) => {
      const due = DateTime.fromISO(item.due as string);
      return due >= start && due < end;
    })
    .sort((a, b) => (a.item.due as string).localeCompare(b.item.due as string));
  for (const { course, item } of exams) {
    const need = finalNeed(course, grades, cutoffsOf(course.id));
    const line = finalNeedTile(course, item, need);
    if (line) return { course, item, need, line };
  }
  return null;
}
