// Words for one run on the Today screen: its course, a short title and what kind of time it is.
import { formatTimeRange } from '../../lib/format';
import type { Course } from '../../types';
import { blockCourse, classCourse } from '../week/itemStyle';
import { itemKindLabel } from '../week/weekText';
import { spanText, type Run } from './dayPlan';
import { shortTitle } from './nextUpText';

export interface RunText {
  code?: string;
  /** Without the course code, which has its own place. */
  title: string;
  kind: string;
  /** "12 – 5 pm". */
  time: string;
  /** "4 h 30 min": the time actually booked (gaps inside a run don't count). */
  length: string;
}

export function runText(run: Run, courses: Course[], tz: string): RunText {
  const first = run.items[0];
  const course = first.kind === 'block' ? blockCourse(first.block, courses) : classCourse(first, courses);
  const code = course?.course.code;
  // Application and buffer time are both time spent recruiting, with one word everywhere.
  const kind = run.category === 'apply' ? 'Recruiting' : itemKindLabel(first);
  const title = first.kind === 'class' ? (course?.course.name ?? first.title) : shortTitle(first, code);
  return { code, title, kind, time: formatTimeRange(run.start, run.end, tz), length: spanText(run.items.reduce((ms, i) => ms + Date.parse(i.end) - Date.parse(i.start), 0)) };
}

/** What a screen reader hears for a run: "ACCT 323 Midterm prep, Study, 12 to 5 pm". */
export function runName(t: RunText): string {
  return [t.code && !t.title.startsWith(t.code) ? `${t.code} ${t.title}` : t.title, t.kind, t.time.replace(' – ', ' to ')].join(', ');
}
