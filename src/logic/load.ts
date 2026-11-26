// Crunch Radar: how full each week of the term is.
import type { ISODate, LoadStatus, PlannerInput, WeekLoad } from '../types';
import { shiftsInWeek, weeklyCapacity } from './capacity.js';
import { buildWorkItems, type WorkItem } from './demand.js';
import { isBreakWeek, mondayOf, roundH, termWeeks, weekNumberOf } from './time.js';

const AMBER_ABOVE = 0.85;
const RED_ABOVE = 1.0;
const NO_CAPACITY_LOAD = 9.99;
const WORK_CAP_H = 24;

/** One item's hours inside one week. */
interface Share {
  item: WorkItem;
  hours: number;
}

function sharesByWeek(items: WorkItem[]): Map<ISODate, Share[]> {
  const weeks = new Map<ISODate, Map<WorkItem, number>>();
  for (const item of items) {
    for (const day of item.days) {
      const week = mondayOf(day.date);
      const hoursByItem = weeks.get(week) ?? new Map<WorkItem, number>();
      hoursByItem.set(item, (hoursByItem.get(item) ?? 0) + day.hours);
      weeks.set(week, hoursByItem);
    }
  }
  return new Map(
    [...weeks].map(([week, hoursByItem]) => [week, [...hoursByItem].map(([item, hours]) => ({ item, hours }))]),
  );
}

function statusFor(load: number): LoadStatus {
  if (load > RED_ABOVE) return 'red';
  return load > AMBER_ABOVE ? 'amber' : 'green';
}

/** One entry per week, from week 1 through the week containing `semesterEnd`. */
export function computeWeeklyLoad(input: PlannerInput): WeekLoad[] {
  const shares = sharesByWeek(buildWorkItems(input));
  return termWeeks(input).map((weekStart) => {
    const week = shares.get(weekStart) ?? [];
    const { confirmed, shifts } = shiftsInWeek(input, weekStart);
    const capacityH = weeklyCapacity(input, weekStart);
    const demandH = roundH(week.reduce((sum, s) => sum + s.hours, 0));
    const load = capacityH > 0 ? roundH(demandH / capacityH) : demandH > 0 ? NO_CAPACITY_LOAD : 0;
    const offCampusH = roundH(shifts.filter((s) => s.offCampus).reduce((sum, s) => sum + s.hours, 0));
    return {
      weekStart,
      weekNumber: weekNumberOf(input, weekStart),
      capacityH,
      demandH,
      load,
      status: statusFor(load),
      confidence: confirmed || input.shiftPatterns.length === 0 ? 'confirmed' : 'estimated',
      sameDayFlags: [],
      offCampusH,
      overWorkCap: input.profile.intlWorkCap && offCampusH > WORK_CAP_H && !isBreakWeek(input, weekStart),
      topItems: [],
    };
  });
}
