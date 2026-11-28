// "Make room": ways to place the work that didn't fit. Every suggestion is worked out by planning
// again with the changes, so its numbers are what the student would actually get. Only what the
// student allows is tried: study limits within their flexibility, and protected time marked "Can move".
import type { ISODate, ISODateTime, PlanBlock, PlannerInput, ScheduleResult } from '../types/index.js';
import { REAL_DAY, type StudyRules } from './methods.js';
import { usefulUntil } from './catchUp.js';
import { keptBlocks, replan } from './rebalance.js';
import { newSlot } from './roomSlots.js';
import { rulesOf } from './rules.js';
import { usesSlotOf, weekUse, type WeekUse } from './roomUse.js';
import { flexibilityOf, roomOf, withRoom, type PlanChange } from './settings.js';
import { schedulerTasks } from './tasks.js';
import { addDays, clockHours, instantMs, localDateOf, mondayOf, roundH, toIso, zoneOf } from './time.js';
import { COST, isFlexible } from './weights.js';

const MAX_WEEKS = 4;
const round = roundH;

type Move = Extract<PlanChange, { type: 'move_protected' }>;

/** One compromise a suggestion makes. `hours` is what it actually uses. */
export type RoomCost =
  | { kind: 'extra_study' | 'outside_hours' | 'free_time'; hours: number }
  | { kind: 'move_protected'; hours: number; label: string; move: Extract<PlanChange, { type: 'move_protected' }> };


export interface RoomPlan {
  id: 'most' | 'light' | 'no_personal' | 'unlocked';
  placedH: number;
  leftH: number;
  costs: RoomCost[]; // empty: planning again was enough
  cost: number;
  /** The least free waking time left in any week it touches. */
  freeLeftH: number;
  input: PlannerInput;
  schedule: ScheduleResult;
}

export interface Room {
  leftH: number;
  plans: RoomPlan[];
}

const missing = (s: ScheduleResult) => s.unplaced.reduce((sum, u) => sum + u.hours, 0);

/** The weeks the missing work can still use, and when each week's pressing deadlines are over. */
function crunchWeeks(input: PlannerInput, schedule: ScheduleResult, fromMs: number) {
  const zone = zoneOf(input);
  const tasks = new Map(schedulerTasks(input).map((t) => [t.id, t]));
  const due = new Map([...tasks.values()].map((t) => [t.id, t.dueMs]));
  const ends = schedule.unplaced.map((u) => {
    const task = tasks.get(u.taskId);
    return task ? usefulUntil(input, task) : fromMs;
  });
  const first = mondayOf(localDateOf(toIso(fromMs), zone));
  const last = mondayOf(localDateOf(toIso(Math.max(fromMs, ...ends)), zone));
  const weeks: ISODate[] = [];
  for (let week = first; week <= last && weeks.length < MAX_WEEKS; week = addDays(week, 7)) weeks.push(week);
  const pressing = schedule.unplaced.filter((u) => !isFlexible(u.taskId)).map((u) => due.get(u.taskId) ?? fromMs);
  const afterMs = (week: ISODate) => Math.max(fromMs, ...pressing.filter((ms) => mondayOf(localDateOf(toIso(ms), zone)) === week));
  return { weeks, afterMs };
}

/**
 * The mixes of allowed levers worth trying, as the one-week changes each would apply. Every mix of
 * study limits and free time; moving protected time on its own, and together with all of those.
 * (Trying it with every mix too would double the wait for little difference.)
 */
function mixes(input: PlannerInput, weeks: ISODate[], afterMs: (w: ISODate) => number, fromMs: number, kept: PlanBlock[]): PlanChange[][] {
  const flex = flexibilityOf(input);
  const movable = input.protectedBlocks.filter((b) => roomOf(input).movable?.includes(b.id));
  const frees = flex.useFreeTime && input.profile.socialReserveH > 0 ? [false, true] : [false];
  const { freeFloor } = rulesOf(input);
  const levers = [...new Set([0, flex.extraDayHours])].flatMap((extraDayHours) =>
    [...new Set([0, flex.extraWindowH])].flatMap((extraWindowH) => frees.map((lessFree) => ({ extraDayHours, extraWindowH, lessFree, move: false }))),
  );
  const widest = levers[levers.length - 1];
  if (movable.length) levers.push({ extraDayHours: 0, extraWindowH: 0, lessFree: false, move: true }, { ...widest, move: true });
  return levers.map(({ extraDayHours, extraWindowH, lessFree, move }) =>
    weeks.flatMap((weekStart): PlanChange[] => [
      ...(extraDayHours || extraWindowH ? [{ type: 'more_study' as const, weekStart, extraDayHours, extraWindowH }] : []),
      ...(lessFree ? [{ type: 'less_free' as const, weekStart, share: freeFloor }] : []),
      ...(move ? movable.flatMap((b) => newSlot(input, b, weekStart, fromMs, afterMs(weekStart), kept) ?? []) : []),
    ]),
  );
}

/** The compromises a plan actually makes, measured against how things were. */
function costsOf(input: PlannerInput, before: WeekUse[], used: WeekUse[], moves: Move[]): RoomCost[] {
  const over = (measure: (u: WeekUse, was: WeekUse) => number) =>
    round(used.reduce((sum, u, i) => sum + Math.max(0, measure(u, before[i])), 0));
  const hours: [Exclude<RoomCost['kind'], 'move_protected'>, number][] = [
    ['extra_study', over((u, was) => u.extraH - was.extraH)],
    ['outside_hours', over((u, was) => u.outsideH - was.outsideH)],
    ['free_time', over((u, was) => u.takenFreeH - was.takenFreeH)],
  ];
  return [
    ...hours.flatMap(([kind, h]): RoomCost[] => (h > 0 ? [{ kind, hours: h }] : [])),
    ...moves.map((move): RoomCost => {
      const block = input.protectedBlocks.find((b) => b.id === move.blockId)!;
      return { kind: 'move_protected', hours: clockHours(move.start, move.end), label: block.label, move };
    }),
  ];
}

const PRICE: Record<RoomCost['kind'], number> = {
  extra_study: COST.extraStudy,
  outside_hours: COST.outsideHours,
  free_time: COST.freeTime,
  move_protected: COST.protectedMoved,
};

function tryMix(input: PlannerInput, schedule: ScheduleResult, from: ISODateTime, changes: PlanChange[], weeks: ISODate[], before: WeekUse[], method?: StudyRules) {
  const earlier = roomOf(input).changes ?? [];
  const next = withRoom(input, { changes: [...earlier, ...changes] });
  const planned = replan(next, schedule, from, method);
  const used = weeks.map((w) => weekUse(input, next, planned.blocks, w, instantMs(from)));
  // Keep only the changes the new plan really needs.
  const needed = changes.filter((c) => {
    if (c.type === 'move_protected') return usesSlotOf(input, c.blockId, c.weekStart, planned.blocks);
    const i = weeks.indexOf(c.weekStart);
    if (c.type === 'less_free') return used[i].takenFreeH > before[i].takenFreeH;
    return used[i].extraH > before[i].extraH || used[i].outsideH > before[i].outsideH;
  });
  const costs = costsOf(input, before, used, needed.filter((c): c is Move => c.type === 'move_protected'));
  return {
    placedH: round(missing(schedule) - missing(planned)),
    leftH: round(missing(planned)),
    costs,
    cost: round(costs.reduce((sum, c) => sum + c.hours * PRICE[c.kind], 0)),
    freeLeftH: round(Math.min(...used.map((u) => u.freeH))),
    input: needed.length ? withRoom(input, { changes: [...earlier, ...needed] }) : input,
    schedule: planned,
  };
}

type Tried = Omit<RoomPlan, 'id'>;

/** Up to three plans worth choosing between, best first. */
function pick(tried: Tried[]): RoomPlan[] {
  const moves = (p: Tried) => p.costs.some((c) => c.kind === 'move_protected');
  // A plan that places no more than another and costs more isn't worth offering.
  const beaten = (p: Tried) => tried.some((q) => q.leftH <= p.leftH && q.cost <= p.cost && (q.leftH < p.leftH || q.cost < p.cost));
  const best = tried.filter((p) => !beaten(p)).sort((a, b) => a.leftH - b.leftH || a.cost - b.cost || a.costs.length - b.costs.length);
  if (best.length === 0) return [];
  const half = best.filter((p) => p.placedH >= best[0].placedH / 2).sort((a, b) => a.cost - b.cost || a.leftH - b.leftH);
  const wanted: [RoomPlan['id'], Tried | undefined][] = [
    ['most', best[0]],
    ['no_personal', best.find((p) => !moves(p) && !p.costs.some((c) => c.kind === 'free_time'))],
    ['unlocked', best.find(moves)],
    ['light', half[0]],
  ];
  const chosen: RoomPlan[] = [];
  for (const [id, plan] of wanted) {
    if (plan && !chosen.some((c) => c.leftH === plan.leftH && c.cost === plan.cost)) chosen.push({ id, ...plan });
  }
  return chosen.slice(0, 3).sort((a, b) => a.leftH - b.leftH || a.cost - b.cost);
}

export function makeRoom(input: PlannerInput, schedule: ScheduleResult, from: ISODateTime, method: StudyRules = REAL_DAY): Room {
  const leftH = round(missing(schedule));
  if (leftH <= 0) return { leftH: 0, plans: [] };
  const fromMs = instantMs(from);
  const { weeks, afterMs } = crunchWeeks(input, schedule, fromMs);
  const before = weeks.map((w) => weekUse(input, input, schedule.blocks, w, fromMs));
  const tried = mixes(input, weeks, afterMs, fromMs, keptBlocks(input, schedule.blocks, fromMs))
    .map((changes) => tryMix(input, schedule, from, changes, weeks, before, method))
    .filter((p) => p.placedH > 0);
  return { leftH, plans: pick(tried) };
}
