import { capFirst } from './nextUpText';
import type { Course } from '../../types';
import type { UpcomingDue } from './todayModel';

/** Everything due on one day. */
export interface DueDay {
  daysLeft: number;
  items: UpcomingDue[];
}

/** Deadlines gathered by day, keeping their order (soonest first). */
export function groupByDay(items: UpcomingDue[]): DueDay[] {
  const days: DueDay[] = [];
  for (const item of items) {
    const last = days[days.length - 1];
    if (last?.daysLeft === item.daysLeft) last.items.push(item);
    else days.push({ daysLeft: item.daysLeft, items: [item] });
  }
  return days;
}

/** Today, tomorrow and the day after get a warning colour; anything further out stays calm. */
export const isClose = (daysLeft: number): boolean => daysLeft <= 2;

export function dayWord(daysLeft: number): string {
  if (daysLeft === 0) return 'Today';
  return daysLeft === 1 ? 'Tomorrow' : `In ${daysLeft} days`;
}

export const thingCount = (n: number): string => `${n} ${n === 1 ? 'thing' : 'things'}`;

/** A deadline's course (none for an application) and its title without the repeated course code. */
export function dueName(due: UpcomingDue, courses: Course[]): { course: Course | undefined; title: string } {
  const course = courses.find((c) => c.deliverables.some((x) => `d:${x.id}` === due.key));
  const title = course && due.title.startsWith(`${course.code} `) ? capFirst(due.title.slice(course.code.length + 1)) : due.title;
  return { course, title };
}
