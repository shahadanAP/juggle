import { formatHours, formatTime, hoursBetween } from '../../lib/format';
import type { Course } from '../../types';
import { blockCourse, classCourse } from '../week/itemStyle';
import type { WeekItem } from '../week/weekModel';
import { itemKindLabel } from '../week/weekText';
import { loadKind } from './dayLoadModel';
import { KIND_BG } from './dayLoadStyle';
import { shortTitle } from './nextUpText';

/** One thing on today's plan: its time, what it is, and a short status. The one on now stands out. */
export function WorkRow({ item, tz, courses, status, onNow = false }: { item: WeekItem; tz: string; courses: Course[]; status?: string; onNow?: boolean }) {
  const course = item.kind === 'block' ? blockCourse(item.block, courses) : classCourse(item, courses);
  const code = course?.course.code;
  const detail = [code, itemKindLabel(item), formatHours(hoursBetween(item.start, item.end))];
  return (
    <li
      className={`flex items-stretch gap-3 rounded-card border p-3.5 ${onNow ? 'border-highlight bg-highlight-soft shadow-card' : 'border-line bg-paper-raised'}`}
    >
      <span aria-hidden="true" className={`w-1.5 shrink-0 rounded-full ${KIND_BG[loadKind(item)]}`} />
      <span className="nums w-[68px] shrink-0 text-sm">
        <span className="block font-bold text-ink">{formatTime(item.start, tz)}</span>
        <span className="block text-ink-muted">{formatTime(item.end, tz)}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block leading-snug font-semibold break-words text-ink">{shortTitle(item, code)}</span>
        <span className="block text-[13px] text-ink-muted">{detail.filter((part, i) => part && part !== detail[i - 1]).join(' · ')}</span>
      </span>
      {onNow || status ? (
        <span className={`self-center rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${onNow ? 'bg-brand-700 text-white' : 'bg-paper-sunk text-ink-soft'}`}>
          {onNow ? 'On now' : status}
        </span>
      ) : null}
    </li>
  );
}
