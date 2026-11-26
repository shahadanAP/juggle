/** Pure helpers for mock interviews: built-in questions, score checks, saved history and practice slots. */
import { DateTime } from 'luxon';
import { formatTimeRange, localToUtcIso, toLocalDate, weekStartOf } from '../../lib/format';
import { readLocal, writeLocal, type LocalScope } from '../../lib/localData';
import type { ISODate, ISODateTime, InterviewScore, OneOffEvent, PlannerInput, ScheduleResult } from '../../types';
import { itemsForWeek, tzOf } from '../week/weekModel';

/** Used when AI questions aren't available. Always labelled as general in the UI. */
export const GENERIC_QUESTIONS: string[] = [
  'Tell me about yourself and why this role interests you.',
  'Describe a time you worked through a difficult problem. What did you do, and what happened?',
  'Tell me about a time you worked in a team and people disagreed. How did you handle it?',
  'Describe a time you had several deadlines at once. How did you decide what to do first?',
  'Tell me about something you learned quickly. How did you go about it?',
];

export const COUNTS = [3, 4, 5];

/** Non-empty questions, at most `count`. */
export function cleanQuestions(value: unknown, count: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((q): q is string => typeof q === 'string')
    .map((q) => q.trim())
    .filter((q) => q !== '')
    .slice(0, count);
}

// ---------- scores ----------

export const RUBRIC = [
  { key: 'structure', label: 'Structure', hint: 'Situation, task, action, result' },
  { key: 'specificity', label: 'Specificity', hint: 'Concrete details and numbers' },
  { key: 'relevance', label: 'Relevance', hint: 'Answers the question for this role' },
  { key: 'clarity', label: 'Clarity', hint: 'Easy to follow' },
] as const;

export type RubricKey = (typeof RUBRIC)[number]['key'];

/** Each part of the rubric keeps one friendly colour: its bar, its dot in the key, its chip in setup. */
export const RUBRIC_LOOK: Record<RubricKey, { bar: string; chip: string }> = {
  structure: { bar: 'bg-course-sky-fg', chip: 'bg-course-sky text-course-sky-fg' },
  specificity: { bar: 'bg-course-coral-fg', chip: 'bg-course-coral text-course-coral-fg' },
  relevance: { bar: 'bg-course-lilac-fg', chip: 'bg-course-lilac text-course-lilac-fg' },
  clarity: { bar: 'bg-course-teal-fg', chip: 'bg-course-teal text-course-teal-fg' },
};

/** A score with four whole numbers from 1 to 5, or null when the response isn't usable. */
export function checkScore(value: unknown): InterviewScore | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  for (const { key } of RUBRIC) {
    const n = v[key];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 5) return null;
  }
  const { structure, specificity, relevance, clarity } = v as unknown as InterviewScore;
  return { structure, specificity, relevance, clarity, rewrite: typeof v.rewrite === 'string' ? v.rewrite.trim() : '' };
}

// ---------- history (date, role and numbers only; never answers) ----------

export interface HistoryEntry {
  id: string;
  date: ISODateTime;
  role: string;
  structure: number;
  specificity: number;
  relevance: number;
  clarity: number;
}

export const HISTORY_KEY = 'interview-history';
const MAX_HISTORY = 200;

// The demo is in memory only: kept while the tab is open, never stored.
let memory: HistoryEntry[] = [];

function isEntry(v: unknown): v is HistoryEntry {
  if (typeof v !== 'object' || v === null) return false;
  const e = v as Record<string, unknown>;
  return typeof e.id === 'string' && typeof e.date === 'string' && typeof e.role === 'string' && checkScore(v) !== null;
}

export function loadHistory(scope: LocalScope): HistoryEntry[] {
  const raw: unknown = scope ? readLocal<unknown>(scope, HISTORY_KEY, []) : memory;
  return Array.isArray(raw) ? raw.filter(isEntry) : [];
}

export function saveHistory(scope: LocalScope, entries: HistoryEntry[]): HistoryEntry[] {
  const kept = entries.slice(-MAX_HISTORY);
  if (scope) writeLocal(scope, HISTORY_KEY, kept);
  else memory = kept;
  return kept;
}

/** Adds a score, or replaces it when the same answer is scored again. */
export function upsertEntry(entries: HistoryEntry[], entry: HistoryEntry): HistoryEntry[] {
  return [...entries.filter((e) => e.id !== entry.id), entry];
}

export function average(e: Pick<HistoryEntry, RubricKey>): number {
  return (e.structure + e.specificity + e.relevance + e.clarity) / 4;
}

/** 3.25 → "3.3". */
export function score1(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1);
}

// ---------- practice block ----------

export const PRACTICE_MIN = 20;

export interface PracticeSlot {
  date: ISODate;
  time: string; // local HH:mm
}

export function practiceEvent(slot: PracticeSlot, role: string, id: string, tz: string): OneOffEvent {
  const start = localToUtcIso(slot.date, slot.time, tz);
  const end = DateTime.fromISO(start).plus({ minutes: PRACTICE_MIN }).toUTC().toISO({ suppressMilliseconds: true }) ?? start;
  const r = role.trim();
  return { id, title: r ? `Interview practice: ${r}` : 'Interview practice', start, end };
}

interface Busy {
  start: number;
  end: number;
  label: string;
  /** Plan blocks the planner can move; a chosen time may use them, a suggested one avoids them. */
  movable: boolean;
}

/** Everything that fills the local day `date` (and the night around it). */
function busyOn(input: PlannerInput, schedule: ScheduleResult | null, date: ISODate): Busy[] {
  const tz = tzOf(input);
  const day = DateTime.fromISO(date, { zone: tz });
  const out: Busy[] = [];
  for (let offset = -1; offset <= 1; offset++) {
    const d = day.plus({ days: offset });
    const iso = d.toISODate() ?? date;
    const s = DateTime.fromISO(`${iso}T${input.profile.sleepStart}`, { zone: tz });
    let e = DateTime.fromISO(`${iso}T${input.profile.sleepEnd}`, { zone: tz });
    if (e <= s) e = DateTime.fromISO(`${d.plus({ days: 1 }).toISODate()}T${input.profile.sleepEnd}`, { zone: tz });
    out.push({ start: s.toMillis(), end: e.toMillis(), label: 'your sleep time', movable: false });
  }
  const weeks = new Set([-1, 0, 1].map((o) => weekStartOf(day.plus({ days: o }).toISODate() ?? date, tz)));
  for (const w of weeks) {
    for (const item of itemsForWeek(input, schedule, w)) {
      if (item.kind === 'block' && item.block.done) continue;
      out.push({
        start: Date.parse(item.start),
        end: Date.parse(item.end),
        label: `${item.title} (${formatTimeRange(item.start, item.end, tz)})`,
        movable: item.kind === 'block' && !item.block.pinned,
      });
    }
  }
  return out;
}

/** Why this time can't be used, or null when it can. Study blocks may be in the way: they get replanned. */
export function slotProblem(
  input: PlannerInput,
  schedule: ScheduleResult | null,
  slot: PracticeSlot,
  now: ISODateTime,
): { field: 'date' | 'time'; message: string } | null {
  const tz = tzOf(input);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(slot.date) || !DateTime.fromISO(slot.date).isValid) return { field: 'date', message: 'Choose a date.' };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time)) return { field: 'time', message: 'Choose a start time.' };
  const ev = practiceEvent(slot, '', 'x', tz);
  const s = Date.parse(ev.start);
  const e = Date.parse(ev.end);
  if (s <= Date.parse(now)) {
    return slot.date < toLocalDate(now, tz)
      ? { field: 'date', message: 'Choose today or a later day.' }
      : { field: 'time', message: 'Choose a time later than now.' };
  }
  const hit = busyOn(input, schedule, slot.date).find((b) => !b.movable && s < b.end && b.start < e);
  return hit ? { field: 'time', message: `That overlaps ${hit.label}. Pick another time.` } : null;
}

/** The first free 20 minutes in the next two weeks, inside preferred study hours, or null. */
export function suggestSlot(input: PlannerInput, schedule: ScheduleResult | null, now: ISODateTime): PracticeSlot | null {
  const tz = tzOf(input);
  const earliest = DateTime.fromISO(now, { zone: tz }).plus({ hours: 1 });
  const { preferredStudyStart, preferredStudyEnd } = input.profile;
  for (let offset = 0; offset < 14; offset++) {
    const date = earliest.plus({ days: offset }).toISODate();
    if (!date) continue;
    const from = DateTime.fromISO(`${date}T${preferredStudyStart}`, { zone: tz });
    let to = DateTime.fromISO(`${date}T${preferredStudyEnd}`, { zone: tz });
    if (to <= from) to = to.plus({ days: 1 });
    const busy = busyOn(input, schedule, date);
    for (let t = from; t.plus({ minutes: PRACTICE_MIN }) <= to && t.toISODate() === date; t = t.plus({ minutes: 30 })) {
      if (t < earliest) continue;
      const s = t.toMillis();
      const e = t.plus({ minutes: PRACTICE_MIN }).toMillis();
      if (!busy.some((b) => s < b.end && b.start < e)) return { date, time: t.toFormat('HH:mm') };
    }
  }
  return null;
}

let seq = 0;
export function newId(prefix: string): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq}-${Math.random().toString(36).slice(2, 6)}`;
}
