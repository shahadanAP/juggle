// "See fixes" (FR-05): for each red week, start prep for items due that week or the next in an
// earlier week that stays green after the move.
import type { ISODate, PlannerInput } from '../types';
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
