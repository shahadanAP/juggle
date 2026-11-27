import { capFirst } from './nextUpText';
import type { Course } from '../../types';
import type { UpcomingDue } from './todayModel';

/** The one countdown wording for deadline days, on Home and Today: "Today", "Tomorrow", "In 3 days". */
export function dayWord(daysLeft: number): string {
  if (daysLeft === 0) return 'Today';
  return daysLeft === 1 ? 'Tomorrow' : `In ${daysLeft} days`;
}

/** A deadline's course (none for an application) and its title without the repeated course code. */
export function dueName(due: UpcomingDue, courses: Course[]): { course: Course | undefined; title: string } {
  const course = courses.find((c) => c.deliverables.some((x) => `d:${x.id}` === due.key));
  const title = course && due.title.startsWith(`${course.code} `) ? capFirst(due.title.slice(course.code.length + 1)) : due.title;
  return { course, title };
}
