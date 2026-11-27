// Crunch Radar: how full each week of the term is.
import type { ISODate, LoadStatus, PlannerInput, WeekLoad } from '../types/index.js';
import { shiftsInWeek, weeklyCapacity, type WorkedShift } from './capacity.js';
import { buildWorkItems, type WorkItem } from './demand.js';
import { isBreakWeek, localDateOf, mondayOf, roundH, termWeeks, weekNumberOf, zoneOf } from './time.js';

const AMBER_ABOVE = 0.85;
const RED_ABOVE = 1.0;
const NO_CAPACITY_LOAD = 9.99;
const WORK_CAP_H = 24;
const LONG_SHIFT_H = 6;
const TOP_ITEMS = 3;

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

/** Labels of the biggest contributors; applications are counted together ('3 applications'). */
function topItems(shares: Share[]): string[] {
  const hoursByLabel = new Map<string, number>();
  const add = (label: string, hours: number) => hoursByLabel.set(label, (hoursByLabel.get(label) ?? 0) + hours);
  const worked = shares.filter((s) => s.hours > 0);
  const applications = worked.filter((s) => s.item.kind === 'application');
  for (const s of worked) if (s.item.kind !== 'application') add(s.item.label, s.hours);
  if (applications.length > 0) {
    const label = applications.length === 1 ? '1 application' : `${applications.length} applications`;
    for (const s of applications) add(label, s.hours);
  }
  return [...hoursByLabel]
    .map(([label, hours]) => ({ label, hours: roundH(hours) }))
    .sort((a, b) => b.hours - a.hours || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))
    .slice(0, TOP_ITEMS)
    .map((x) => x.label);
}

/** Local dates of graded items that have a real date and aren't finished. */
function gradedDueDates(input: PlannerInput): ISODate[] {
  const zone = zoneOf(input);
  return input.courses.flatMap((c) =>
    c.deliverables.flatMap((d) =>
      d.status === 'scheduled' && d.due && d.weightPct > 0 ? [localDateOf(d.due, zone)] : [],
    ),
  );
}

/** Days with 2+ graded items due, or one due on the day of a 6 h+ shift. */
function sameDayFlags(dueDates: ISODate[], weekStart: ISODate, shifts: WorkedShift[]): ISODate[] {
  const counts = new Map<ISODate, number>();
  for (const date of dueDates) {
    if (mondayOf(date) === weekStart) counts.set(date, (counts.get(date) ?? 0) + 1);
  }
  const longShiftDays = new Set(shifts.filter((s) => roundH(s.hours) >= LONG_SHIFT_H).map((s) => s.date));
  return [...counts]
    .filter(([date, count]) => count >= 2 || longShiftDays.has(date))
    .map(([date]) => date)
    .sort();
}

function statusFor(load: number): LoadStatus {
  if (load > RED_ABOVE) return 'red';
  return load > AMBER_ABOVE ? 'amber' : 'green';
}

/** One entry per week, from week 1 through the week containing `semesterEnd`. */
export function computeWeeklyLoad(input: PlannerInput): WeekLoad[] {
  const shares = sharesByWeek(buildWorkItems(input));
  const dueDates = gradedDueDates(input);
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
      sameDayFlags: sameDayFlags(dueDates, weekStart, shifts),
      offCampusH,
      overWorkCap: input.profile.intlWorkCap && offCampusH > WORK_CAP_H && !isBreakWeek(input, weekStart),
      topItems: topItems(week),
    };
  });
}
