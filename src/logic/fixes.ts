// "See fixes" (FR-05): for each red week, start prep for items due that week or the next in an
// earlier week that stays green after the move.
import type { FixSuggestion, ISODate, PlannerInput, WeekLoad } from '../types/index.js';
import { buildWorkItems, type WorkItem } from './demand.js';
import { addDays, mondayOf } from './time.js';

/** Prep that could start earlier: its hours inside the red week, largest first. */
export interface Movable {
  item: WorkItem;
  hours: number;
}

export function movablePrep(input: PlannerInput, redWeek: ISODate): Movable[] {
  const nextWeek = addDays(redWeek, 7);
  return buildWorkItems(input)
    .filter((i) => i.kind === 'prep' && [redWeek, nextWeek].includes(mondayOf(i.dueDate)))
    .map((item) => ({
      item,
      hours: item.days.filter((d) => mondayOf(d.date) === redWeek).reduce((a, d) => a + d.hours, 0),
    }))
    .filter((m) => m.hours > 0)
    .sort((a, b) => b.hours - a.hours || (a.item.taskId < b.item.taskId ? -1 : 1));
}

/** The earliest week prep may move to: twice its lead window before the due date (as the scheduler). */
export function earliestWeekFor(item: WorkItem, redWeek: ISODate): ISODate {
  const limit = mondayOf(addDays(item.dueDate, -2 * item.leadDays));
  const weekBefore = addDays(redWeek, -7);
  return limit < weekBefore ? limit : weekBefore;
}

const GREEN_UP_TO = 0.85;
const halfDown = (h: number) => Math.floor(h * 2 + 1e-6) / 2;
const halfUp = (h: number) => Math.ceil(h * 2 - 1e-6) / 2;

/** One suggestion per move; a red week nothing can help gets one pointing to the unplaced options. */
export function suggestFixes(input: PlannerInput, weeks: WeekLoad[]): FixSuggestion[] {
  const demand = new Map(weeks.map((w) => [w.weekStart, w.demandH]));
  const fixes: FixSuggestion[] = [];
  for (const red of weeks.filter((w) => w.status === 'red')) {
    let excess = (demand.get(red.weekStart) ?? 0) - red.capacityH;
    const before = fixes.length;
    for (const { item, hours } of movablePrep(input, red.weekStart)) {
      let left = hours;
      const earliest = earliestWeekFor(item, red.weekStart);
      const targets = weeks.filter((w) => w.weekStart < red.weekStart && w.weekStart >= earliest).reverse();
      for (const target of targets) {
        const room = GREEN_UP_TO * target.capacityH - (demand.get(target.weekStart) ?? 0);
        // Enough to leave red, in half hours, as long as the earlier week stays green.
        const moved = halfDown(Math.min(left, halfUp(excess), room));
        if (excess <= 0 || left < 0.5) break;
        if (moved < 0.5) continue;
        demand.set(target.weekStart, (demand.get(target.weekStart) ?? 0) + moved);
        demand.set(red.weekStart, (demand.get(red.weekStart) ?? 0) - moved);
        [left, excess] = [left - moved, excess - moved];
        const text = `Start ${item.label} prep in week ${target.weekNumber} (moves ${moved} h)`;
        fixes.push({ weekStart: red.weekStart, taskId: item.taskId, text, hoursMoved: moved, toWeekStart: target.weekStart });
      }
    }
    if (fixes.length === before) {
      const text = `Starting earlier won't fix week ${red.weekNumber}. See the options for unplaced hours on This week.`;
      fixes.push({ weekStart: red.weekStart, taskId: '', text, hoursMoved: 0, toWeekStart: red.weekStart });
    }
  }
  return fixes;
}
