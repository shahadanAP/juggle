// The term at a glance: what the whole semester adds up to, and how closely the plan is being
// followed so far. Every number here comes from the same maths the rest of the app already uses
// (buildWorkItems, weeklyCapacity, countedShare) — nothing is a guess or a round "nice" figure.
import { weeklyCapacity } from './capacity.js';
import { buildWorkItems, type WorkKind } from './demand.js';
import { countedShare } from './progress.js';
import { addDays, clockHours, elapsedHours, instantMs, localDateOf, roundH, termWeeks, toIso, zoneOf } from './time.js';
import type { PlanBlock, PlannerInput, ScheduleResult } from '../types/index.js';

const NIGHTS_PER_WEEK = 7;

/** Hours of "life", by what they are for, over the whole term (not flexible work). */
export interface PersonalHours {
  sleep: number;
  living: number;   // meals, chores, getting ready
  social: number;    // kept clear as free time
  commute: number;
}

/** Projected hours over the whole semester, split by what kind of work it is. */
export interface SemesterProjection {
  prep: number;        // assignments, case reports, projects, midterms, finals
  upkeep: number;       // weekly reading and review
  application: number;  // internship/job applications
  buffer: number;       // unassigned catch-up time the scheduler reserves
  personal: PersonalHours;
  /** prep + upkeep + application + buffer: all flexible work the plan asks for. */
  totalWorkH: number;
  /** How many applications the plan currently has room for (count, not a promise). */
  applicationCount: number;
}

const ZERO_KIND: Record<WorkKind, number> = { prep: 0, upkeep: 0, application: 0, buffer: 0 };

/** The term's workload, added up once per kind. Pure projection: no pace or check-in data used, so
 * it reads the same on day one of the semester as it would from a fresh plan at any later point. */
export function projectSemester(input: PlannerInput): SemesterProjection {
  const items = buildWorkItems(input);
  const byKind = { ...ZERO_KIND };
  for (const item of items) byKind[item.kind] += item.hours;

  const weeks = termWeeks(input);
  const { profile } = input;
  const sleepPerWeek = NIGHTS_PER_WEEK * clockHours(profile.sleepStart, profile.sleepEnd);
  const personal = weeks.reduce(
    (sum) => ({
      sleep: sum.sleep + sleepPerWeek,
      living: sum.living + profile.livingTimeH,
      social: sum.social + profile.socialReserveH,
      commute: sum.commute + profile.commuteH,
    }),
    { sleep: 0, living: 0, social: 0, commute: 0 },
  );

  const applicationCount = new Set(items.filter((i) => i.kind === 'application').map((i) => i.taskId)).size;
  return {
    prep: roundH(byKind.prep),
    upkeep: roundH(byKind.upkeep),
    application: roundH(byKind.application),
    buffer: roundH(byKind.buffer),
    personal: { sleep: roundH(personal.sleep), living: roundH(personal.living), social: roundH(personal.social), commute: roundH(personal.commute) },
    totalWorkH: roundH(byKind.prep + byKind.upkeep + byKind.application + byKind.buffer),
    applicationCount,
  };
}

/** The term's total free (flexible) capacity, added over every week — what the projection above is
 * being asked to fit into. */
export function projectCapacity(input: PlannerInput): number {
  return roundH(termWeeks(input).reduce((sum, w) => sum + weeklyCapacity(input, w), 0));
}

export interface DayAdherence {
  date: string; // ISODate
  plannedH: number;   // hours of blocks that started that local day
  countedH: number;    // the share of those hours actually counted as handled (see countedShare)
  /** countedH / plannedH, or null when nothing was planned that day (not a 0%, just nothing to judge). */
  pct: number | null;
}

/**
 * One entry per local day that had a plan, from the first planned day through `today` (inclusive),
 * each day's planned hours against the share actually counted done. A day with no blocks is left out
 * entirely — it is not a missed day, there was nothing asked of it.
 */
export function dayAdherence(input: PlannerInput, schedule: ScheduleResult | null, nowIso: string): DayAdherence[] {
  if (!schedule) return [];
  const zone = zoneOf(input);
  const fromMs = instantMs(nowIso);
  const today = localDateOf(toIso(fromMs), zone);
  const byDay = new Map<string, PlanBlock[]>();
  for (const b of schedule.blocks) {
    const day = localDateOf(b.start, zone);
    if (day > today) continue;
    byDay.set(day, [...(byDay.get(day) ?? []), b]);
  }
  return [...byDay]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, blocks]) => {
      const plannedH = blocks.reduce((s, b) => s + elapsedHours(instantMs(b.start), instantMs(b.end)), 0);
      const countedH = blocks.reduce((s, b) => s + elapsedHours(instantMs(b.start), instantMs(b.end)) * countedShare(input, b, fromMs), 0);
      return { date, plannedH: roundH(plannedH), countedH: roundH(countedH), pct: plannedH > 0 ? countedH / plannedH : null };
    });
}

export interface TermAdherence {
  /** Days with at least one planned block, counted so far. */
  daysTracked: number;
  plannedH: number;
  countedH: number;
  /** countedH / plannedH, or null before any day with planned work has passed. */
  pct: number | null;
}

/** The single "how has the term gone so far" number: every tracked day added together, not an
 * average of daily percentages (so one light day doesn't outweigh one heavy day). */
export function termAdherence(input: PlannerInput, schedule: ScheduleResult | null, nowIso: string): TermAdherence {
  const days = dayAdherence(input, schedule, nowIso);
  const plannedH = days.reduce((s, d) => s + d.plannedH, 0);
  const countedH = days.reduce((s, d) => s + d.countedH, 0);
  return { daysTracked: days.length, plannedH: roundH(plannedH), countedH: roundH(countedH), pct: plannedH > 0 ? countedH / plannedH : null };
}

/** True once the term is over (the day after semesterEnd's week), for an end-of-semester summary. */
export function termIsOver(input: PlannerInput, nowIso: string): boolean {
  const zone = zoneOf(input);
  const today = localDateOf(nowIso, zone);
  return today > addDays(input.semesterEnd, 1);
}
