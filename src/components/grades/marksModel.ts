/**
 * The student's D2L marks (read by the Chrome extension) matched to the graded items in their plan.
 * Code matches and does the maths; the student checks every mark before it's saved. Pure.
 */
import type { Course, D2lSnapshot, Deliverable, PlannerInput } from '../../types';
import { normTitle } from '../imports/d2lModel';
import { matchCourse } from '../imports/lessonsModel';
import { planItem } from '../today/d2lTrack';
import { withMark } from './gradeText';

type D2lGrade = NonNullable<D2lSnapshot['grades']>[number];

export interface D2lMark {
  key: string;
  course: Course;
  /** D2L's name for it. */
  name: string;
  /** "8 / 10". */
  points: string;
  /** 0 to 100, two decimals. */
  pct: number;
  /** % of the whole course, when D2L says. */
  weight: number | null;
  /** The plan's item it looks like, or null for the student to pick. */
  deliverableId: string | null;
  /** The plan already has exactly this mark. */
  saved: boolean;
  /** For "seen": a changed mark asks again. */
  seenKey: string;
  note: string | null;
}

/** A mark someone ticked, and the item it goes to. */
export interface MarkChoice {
  mark: D2lMark;
  deliverableId: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The mark as a percent: null when there's none yet. Bonus marks over 100 count as 100. */
export function markPct(g: Pick<D2lGrade, 'pointsNumerator' | 'pointsDenominator'>): number | null {
  const { pointsNumerator: n, pointsDenominator: d } = g;
  if (n === null || d === null || d <= 0 || n < 0) return null;
  return round2(Math.min(100, (n / d) * 100));
}

const ALIAS: Record<string, string> = { hw: 'homework', asg: 'assignment', asgn: 'assignment', assn: 'assignment', assgn: 'assignment', pset: 'problem set' };
/** Words that don't tell two items apart. */
const FILLER = new Set(['exam', 'examination', 'grade', 'mark', 'score', 'the', 'of', 'a', 'and', 'for', 'in', 'no', 'number', 'total']);

function singular(w: string): string {
  if (w.endsWith('zzes')) return w.slice(0, -3);
  return w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('sis') ? w.slice(0, -1) : w;
}

interface Title {
  words: Set<string>;
  /** The first number in it ("Quiz 3" → 3), or null. */
  number: number | null;
  plural: boolean;
}

function readTitle(title: string, code: string): Title {
  const words = new Set<string>();
  let number: number | null = null;
  let plural = false;
  const text = normTitle(title, code)
    .replace(/\bmid term\b/g, 'midterm')
    .replace(/([a-z])(\d)/g, '$1 $2');
  for (const raw of text.split(' ')) {
    if (!raw) continue;
    if (/^\d+$/.test(raw)) {
      number ??= Number(raw);
      continue;
    }
    for (const w of (ALIAS[raw] ?? raw).split(' ')) {
      const one = singular(w);
      if (one !== w) plural = true;
      if (!FILLER.has(one)) words.add(one);
    }
  }
  return { words, number, plural };
}

/** How alike two titles are, 0 to 1. Different numbers ("Quiz 1", "Quiz 2") are never alike. */
export function titleLikeness(a: string, b: string, code: string): number {
  const compare = (x: Title, y: Title): number => {
    if (x.number !== y.number || x.words.size === 0 || y.words.size === 0) return 0;
    const shared = [...x.words].filter((w) => y.words.has(w)).length;
    return shared / (x.words.size + y.words.size - shared);
  };
  const full = compare(readTitle(a, code), readTitle(b, code));
  // "Quiz 1: Chapters 1-3" is "Quiz 1". Only when the part before is numbered: "Project - Report" and
  // "Project - Presentation" are not the same thing.
  const head = (t: string) => {
    const h = t.split(/:|\s[-–—]\s|\(/)[0];
    return readTitle(h, code).number !== null ? h : t;
  };
  return Math.max(full, compare(readTitle(head(a), code), readTitle(head(b), code)) * 0.95);
}

const ALIKE = 0.6;

interface Entry {
  grade: D2lGrade;
  /** The plan item made from the assignment or quiz D2L marks under this grade item. */
  linked: Deliverable | null;
}

/** Which plan item each mark of one course belongs to (by its index). */
function matchMarks(course: Course, list: Entry[]): (string | null)[] {
  const out: (string | null)[] = list.map(() => null);
  const used = new Set<string>();
  // 1. D2L itself says which assignment or quiz the mark is for.
  list.forEach(({ linked }, i) => {
    if (!linked || used.has(linked.id)) return;
    out[i] = linked.id;
    used.add(linked.id);
  });
  // 2. The most alike names first; a single mark before a total of the same name.
  const pairs = list.flatMap(({ grade }, i) =>
    out[i]
      ? []
      : course.deliverables
          .map((d) => ({ i, id: d.id, score: titleLikeness(grade.name, d.title, course.code), rollup: !!grade.rollup }))
          .filter((p) => p.score >= ALIKE),
  );
  pairs.sort((a, b) => b.score - a.score || Number(a.rollup) - Number(b.rollup) || a.i - b.i);
  for (const p of pairs) {
    if (out[p.i] || used.has(p.id)) continue;
    // Two items equally alike: the student picks.
    if (pairs.some((q) => q.i === p.i && q.id !== p.id && q.score === p.score && !used.has(q.id))) continue;
    out[p.i] = p.id;
    used.add(p.id);
  }
  // 3. An outline's one "Quizzes" item takes every numbered quiz, as their average.
  const groups = course.deliverables.filter((d) => !used.has(d.id)).map((d) => ({ id: d.id, title: readTitle(d.title, course.code) }));
  list.forEach(({ grade }, i) => {
    if (out[i] || grade.rollup) return;
    const t = readTitle(grade.name, course.code);
    if (t.number === null) return;
    const hits = groups.filter(({ title: g }) => g.plural && g.number === null && g.words.size === t.words.size && [...t.words].every((w) => g.words.has(w)));
    if (hits.length === 1) out[i] = hits[0].id;
  });
  return out;
}

const mean = (list: number[]) => round2(list.reduce((s, n) => s + n, 0) / list.length);

function noteFor(g: D2lGrade, pct: number): string | null {
  if ((g.pointsNumerator ?? 0) > (g.pointsDenominator ?? 0)) return 'Bonus marks count as 100%.';
  return pct === 0 ? 'D2L shows 0. Tick it if that is your mark, not a placeholder.' : null;
}

/** Every mark D2L has for the plan's courses. Totals (categories) only when they match an item. */
export function d2lMarks(snapshot: D2lSnapshot, input: PlannerInput, tz: string): D2lMark[] {
  const current = new Map(input.grades.map((g) => [g.deliverableId, g.scorePct]));
  const ous = new Map(snapshot.courses.map((c) => [c.orgUnitId, matchCourse(c, input.courses)]));
  const byCourse = new Map<string, Entry[]>();
  for (const grade of snapshot.grades ?? []) {
    const course = ous.get(grade.orgUnitId);
    if (!course || markPct(grade) === null) continue;
    const item = snapshot.items.find((i) => i.orgUnitId === grade.orgUnitId && i.gradeObjectId === grade.gradeObjectId);
    const list = byCourse.get(course.id) ?? [];
    list.push({ grade, linked: item ? planItem(item, course, tz) : null });
    byCourse.set(course.id, list);
  }
  return input.courses.flatMap((course) => {
    const list = byCourse.get(course.id) ?? [];
    const ids = matchMarks(course, list);
    const rows = list.flatMap(({ grade }, i): D2lMark[] => {
      if (grade.rollup && !ids[i]) return [];
      const pct = markPct(grade) ?? 0;
      const key = `${grade.orgUnitId}:${grade.gradeObjectId}`;
      return [
        {
          key,
          course,
          name: grade.name,
          points: `${round2(grade.pointsNumerator ?? 0)} / ${round2(grade.pointsDenominator ?? 0)}`,
          pct,
          weight: grade.weight,
          deliverableId: ids[i],
          saved: false,
          seenKey: `${key}:${pct}`,
          note: noteFor(grade, pct),
        },
      ];
    });
    return rows.map((row) => {
      const have = row.deliverableId ? current.get(row.deliverableId) : undefined;
      if (have === undefined) return row;
      const all = mean(rows.filter((r) => r.deliverableId === row.deliverableId).map((r) => r.pct));
      return { ...row, saved: Math.abs(have - all) < 0.05 };
    });
  });
}

/** Marks worth telling the student about: not in the plan yet (or changed) and not put aside before. */
export function newMarks(marks: D2lMark[], seen: ReadonlySet<string>): D2lMark[] {
  return marks.filter((m) => !m.saved && !seen.has(m.seenKey));
}

/** Ticked to start with: matched, new, and not a 0 that may be a placeholder. */
export function startsTicked(m: D2lMark, seen: ReadonlySet<string>): boolean {
  return !!m.deliverableId && !m.saved && m.pct > 0 && !seen.has(m.seenKey);
}

/**
 * The plan with the chosen marks. Several marks for one item are averaged. An item with no weight
 * takes D2L's, when the course stays within 100%. Only items still in the plan are touched.
 */
export function applyMarks(input: PlannerInput, choices: MarkChoice[]): PlannerInput {
  const groups = new Map<string, MarkChoice[]>();
  for (const c of choices) groups.set(c.deliverableId, [...(groups.get(c.deliverableId) ?? []), c]);
  let grades = input.grades;
  const courses = input.courses.map((course) => {
    let changed = false;
    let total = course.deliverables.reduce((s, d) => s + Math.max(0, d.weightPct), 0);
    const deliverables = course.deliverables.map((d) => {
      const group = groups.get(d.id);
      if (!group) return d;
      grades = withMark(grades, d.id, mean(group.map((c) => c.mark.pct)));
      const weight = group.length === 1 ? group[0].mark.weight : null;
      if (d.weightPct > 0 || weight === null || weight <= 0 || total + weight > 100.05) return d;
      total += weight;
      changed = true;
      return { ...d, weightPct: round2(weight) };
    });
    return changed ? { ...course, deliverables } : course;
  });
  return { ...input, courses, grades };
}

/** Puts back the marks and weights `applyMarks` changed, leaving anything edited since alone. */
export function undoMarks(input: PlannerInput, before: PlannerInput, after: PlannerInput): PlannerInput {
  const markIn = (i: PlannerInput, id: string) => i.grades.find((g) => g.deliverableId === id)?.scorePct ?? null;
  let grades = input.grades;
  for (const g of after.grades) {
    const was = markIn(before, g.deliverableId);
    if (was !== g.scorePct && markIn(input, g.deliverableId) === g.scorePct) grades = withMark(grades, g.deliverableId, was);
  }
  const weights = (i: PlannerInput) => new Map(i.courses.flatMap((c) => c.deliverables.map((d) => [d.id, d.weightPct] as const)));
  const was = weights(before);
  const set = weights(after);
  const courses = input.courses.map((c) => ({
    ...c,
    deliverables: c.deliverables.map((d) => {
      const old = was.get(d.id);
      return old !== undefined && old !== set.get(d.id) && d.weightPct === set.get(d.id) ? { ...d, weightPct: old } : d;
    }),
  }));
  return { ...input, courses, grades };
}
