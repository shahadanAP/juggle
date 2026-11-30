/**
 * Course outlines from D2L: find each course's outline PDF, work out which lecture (and tutorial
 * or lab) the student is in, and fill in class times and grade weights. Pure: the AI only reads the
 * outline; code picks sections, matches items and decides what to ask.
 */
import { DateTime } from 'luxon';
import type { Course, D2lSnapshot, Deliverable, ExtractedSyllabus, WeeklySlot } from '../../types';
import { withBlockWeekCourse } from '../../lib/blockWeek';
import { slugify } from '../../lib/fromExtraction';
import type { Draft } from './model';

export type MeetingKind = 'lecture' | 'tutorial' | 'lab' | 'other';
export const KINDS: MeetingKind[] = ['lecture', 'tutorial', 'lab', 'other'];
/** A pick meaning "I'm not in any of these". */
export const NO_SECTION = 'none';

export interface OutlineState {
  status: 'read' | 'none' | 'failed';
  /** The outline's title in D2L, or the uploaded file's name. */
  file?: string;
  /** Why it failed, in plain words. */
  reason?: string;
  extracted?: ExtractedSyllabus;
  /** The student's answer per kind: a section code, or NO_SECTION. */
  picks?: Partial<Record<MeetingKind, string>>;
  /** Weights and outline-only items were added to the course (done once). */
  applied?: boolean;
  /** Dates the outline and D2L disagree on, as sentences. */
  differences?: string[];
  /** Weights filled in / items added from the outline. */
  weighted?: number;
  added?: number;
  /** The student chose to go on without this course's class times. */
  dismissed?: boolean;
}

export interface D2lUnit {
  orgUnitId: number;
  /** Sections D2L names for this course, e.g. ['L01'] from "SENG 511 L01 - (Fall 2026)". */
  sections: string[];
}

export interface SectionQuestion {
  kind: MeetingKind;
  options: { section: string; slots: WeeklySlot[] }[];
}

type PdfFile = NonNullable<D2lSnapshot['files']>[number];

const OUTLINE = /\b(course\s*)?outline\b|\bsyllab(us|i)\b/i;
const INFO = /\bcourse\s*(info(rmation)?|overview|details)\b|\bstart\s*here\b|\bgetting\s*started\b/i;
const NOT_OUTLINE = /\b(lecture|lec|week|wk|slides?|chapter|ch\.?\s*\d|notes|exam|midterm|solutions?|quiz|assignment|lab\s*\d|tutorial\s*\d|reading)\b/i;

/** The course's outline PDF in D2L Content, if one looks like it. */
export function findOutline(files: PdfFile[] | undefined, orgUnitId: number): PdfFile | null {
  let best: PdfFile | null = null;
  let bestScore = 0;
  for (const f of files ?? []) {
    if (f.orgUnitId !== orgUnitId) continue;
    let score = 0;
    if (OUTLINE.test(f.title)) score += 6;
    if (OUTLINE.test(f.module)) score += 3;
    if (INFO.test(f.title) || INFO.test(f.module)) score += 2;
    if (NOT_OUTLINE.test(f.title)) score -= 4;
    if (score > bestScore) {
      best = f;
      bestScore = score;
    }
  }
  return bestScore >= 5 ? best : null;
}

/** Sections D2L puts in a course's name or code: "SENG 511 L01 - …" or "SENG511L01_F2026" → ['L01']. */
export function sectionsFromD2l(course: { code: string; name: string }): string[] {
  const out = new Set<string>();
  for (const m of course.name.matchAll(/\b([LTB]\d{2,3})\b/gi)) out.add(m[1].toUpperCase());
  for (const m of course.code.matchAll(/(?:\d{3}[A-Z]?[\s_-]*|[\s_-])([LTB]\d{2,3})(?=[\s_-]|$)/gi)) out.add(m[1].toUpperCase());
  return [...out];
}

const sameSlot = (a: WeeklySlot, b: WeeklySlot) => a.day === b.day && a.start === b.start && a.end === b.end;

function slotsOf(meetings: ExtractedSyllabus['class_meetings']): WeeklySlot[] {
  const out: WeeklySlot[] = [];
  for (const m of meetings) {
    const slot: WeeklySlot = {
      day: m.day,
      start: m.start,
      end: m.end,
      ...(m.recurrence === 'biweekly' ? { recurrence: 'biweekly' as const } : {}),
      // Block Week and other short courses: only the dates the outline gives.
      ...(m.from ? { from: m.from } : {}),
      ...(m.until ? { until: m.until } : {}),
    };
    if (!out.some((s) => sameSlot(s, slot))) out.push(slot);
  }
  return out;
}

/**
 * The student's class times from an outline, and what Juggle has to ask. Per kind (lecture, tutorial,
 * lab): one section (or none named) is simply taken; several are matched against the section D2L
 * names; otherwise the student's answer decides, and with no answer yet it's a question.
 */
export function resolveSections(x: ExtractedSyllabus, d2lSections: string[], picks: OutlineState['picks'] = {}): { slots: WeeklySlot[]; questions: SectionQuestion[] } {
  const slots: WeeklySlot[] = [];
  const questions: SectionQuestion[] = [];
  for (const kind of KINDS) {
    const here = x.class_meetings.filter((m) => (m.kind ?? 'lecture') === kind);
    if (here.length === 0) continue;
    const bySection = new Map<string, ExtractedSyllabus['class_meetings']>();
    for (const m of here) bySection.set(m.section ?? '', [...(bySection.get(m.section ?? '') ?? []), m]);
    // Times with no section belong to everyone (e.g. one shared lecture).
    const shared = bySection.get('') ?? [];
    bySection.delete('');
    const sections = [...bySection.keys()].sort();
    let chosen: string | null = null;
    if (sections.length === 1) chosen = sections[0];
    else if (sections.length > 1) {
      const fromD2l = sections.find((s) => d2lSections.includes(s));
      const pick = picks[kind];
      if (fromD2l) chosen = fromD2l;
      else if (pick !== undefined) chosen = pick;
      else questions.push({ kind, options: sections.map((section) => ({ section, slots: slotsOf(bySection.get(section) ?? []) })) });
    }
    const mine = [...shared, ...(chosen && chosen !== NO_SECTION ? (bySection.get(chosen) ?? []) : [])];
    for (const s of slotsOf(mine)) if (!slots.some((t) => sameSlot(t, s))) slots.push(s);
  }
  return { slots, questions };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/#/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function titlesMatch(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  // "Assignment 1" ~ "Assignment 1: Budget", but "Quiz 1" isn't "Quiz 10".
  return short.length >= 4 && new RegExp(`(^| )${short.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( |$)`).test(long);
}

function localDate(iso: string | null, tz: string): string | null {
  if (!iso) return null;
  const d = DateTime.fromISO(iso, { zone: 'utc' }).setZone(tz);
  return d.isValid ? d.toISODate() : null;
}

function nice(date: string, tz: string): string {
  return DateTime.fromISO(date, { zone: tz }).toFormat('MMM d');
}

/**
 * Weights from the outline onto D2L's items (matched by title, or same type and date), plus graded
 * items only the outline has (often the final exam). D2L's dates win; differences are listed.
 */
export function weightsFromOutline(course: Course, x: ExtractedSyllabus, tz: string): { course: Course; differences: string[]; weighted: number; added: number } {
  const used = new Set<number>();
  const differences: string[] = [];
  let weighted = 0;
  const deliverables = course.deliverables.map((d): Deliverable => {
    const dDate = localDate(d.due, tz);
    let at = x.deliverables.findIndex((o, i) => !used.has(i) && titlesMatch(o.title, d.title));
    if (at < 0) at = x.deliverables.findIndex((o, i) => !used.has(i) && o.type === d.type && !!dDate && localDate(o.due, tz) === dDate);
    if (at < 0) return d;
    used.add(at);
    const o = x.deliverables[at];
    const oDate = localDate(o.due, tz);
    if (oDate && dDate && oDate !== dDate) differences.push(`${d.title}: the outline says ${nice(oDate, tz)}, D2L says ${nice(dDate, tz)}. Juggle uses D2L's date.`);
    if (o.weight_pct > 0 && d.weightPct === 0) weighted++;
    return d.weightPct === 0 ? { ...d, weightPct: o.weight_pct } : d;
  });
  let added = 0;
  x.deliverables.forEach((o, i) => {
    if (used.has(i) || o.weight_pct <= 0) return;
    const tba = o.status === 'TBA' || !o.due;
    deliverables.push({ id: `${course.id}:outline-${i + 1}-${slugify(o.title)}`, courseId: course.id, title: o.title, type: o.type, due: tba ? null : o.due, weightPct: o.weight_pct, status: tba ? 'TBA' : 'scheduled' });
    added++;
  });
  return { course: { ...course, deliverables }, differences, weighted, added };
}

function updateCourse(draft: Draft, code: string, fn: (c: Course) => Course): Draft {
  return { ...draft, courses: draft.courses.map((c) => (c.code === code ? fn(c) : c)) };
}

/** Class times go in once nothing is left to ask. */
function withTimes(draft: Draft, code: string): Draft {
  const state = draft.outlines?.[code];
  if (state?.status !== 'read' || !state.extracted) return draft;
  const { slots, questions } = resolveSections(state.extracted, draft.fromD2l?.units?.[code]?.sections ?? [], state.picks);
  if (questions.length > 0 || slots.length === 0) return draft;
  return updateCourse(draft, code, (c) => withBlockWeekCourse({ ...c, classMeetings: slots }, draft.term));
}

/** The draft with a course's outline read (or not found): weights and items once, then times. */
export function withOutline(draft: Draft, code: string, state: OutlineState, tz: string): Draft {
  let next: Draft = { ...draft, outlines: { ...draft.outlines, [code]: state } };
  const course = next.courses.find((c) => c.code === code);
  if (state.status === 'read' && state.extracted && course && !state.applied) {
    const r = weightsFromOutline(course, state.extracted, tz);
    next = updateCourse(next, code, () => r.course);
    next = { ...next, outlines: { ...next.outlines, [code]: { ...state, applied: true, differences: r.differences, weighted: r.weighted, added: r.added } } };
  }
  return withTimes(next, code);
}

/** The student answered "which lecture/tutorial/lab are you in?". */
export function withSectionPick(draft: Draft, code: string, kind: MeetingKind, section: string): Draft {
  const state = draft.outlines?.[code];
  if (!state) return draft;
  const next = { ...draft, outlines: { ...draft.outlines, [code]: { ...state, picks: { ...state.picks, [kind]: section } } } };
  return withTimes(next, code);
}

export function withOutlineDismissed(draft: Draft, code: string): Draft {
  const state = draft.outlines?.[code] ?? { status: 'none' as const };
  return { ...draft, outlines: { ...draft.outlines, [code]: { ...state, dismissed: true } } };
}

/** What's left to ask for a course from D2L. */
export function questionsFor(draft: Draft, code: string): SectionQuestion[] {
  const state = draft.outlines?.[code];
  if (state?.status !== 'read' || !state.extracted) return [];
  return resolveSections(state.extracted, draft.fromD2l?.units?.[code]?.sections ?? [], state.picks).questions;
}

export type OutlineNeed = 'reading' | 'ask' | 'missing' | null;

/** Whether a course from D2L still needs its outline read or the student's help with class times. */
export function outlineNeed(draft: Draft, course: Course): OutlineNeed {
  if (!draft.fromD2l?.units?.[course.code]) return null;
  const state = draft.outlines?.[course.code];
  if (!state) return 'reading';
  if (state.dismissed || course.classMeetings.length > 0) return null;
  if (state.status === 'read' && questionsFor(draft, course.code).length > 0) return 'ask';
  if (state.status !== 'read') return 'missing';
  // Read, but the outline listed no class times.
  return 'missing';
}

/** Courses still being read, and courses that need the student. */
export function outlineCounts(draft: Draft): { reading: number; attention: number } {
  let reading = 0;
  let attention = 0;
  for (const c of draft.courses) {
    const need = outlineNeed(draft, c);
    if (need === 'reading') reading++;
    else if (need) attention++;
  }
  return { reading, attention };
}
