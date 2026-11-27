import type { Course } from '../../types';
import { formatTimeRange } from '../../lib/format';
import { blockCourse, classCourse } from '../week/itemStyle';
import type { WeekItem } from '../week/weekModel';
import { itemKindLabel } from '../week/weekText';
import { shortTitle, whenText } from './nextUpText';

/**
 * The one thing that matters first on Home: what's on now, or what's next today, set large so it
 * reads at a glance. The rest of the day sits below it.
 */
export function NextUp({ item, now, tz, courses }: { item: WeekItem | undefined; now: string; tz: string; courses: Course[] }) {
  if (!item) {
    return (
      <div className="mt-5">
        <p className="font-display text-[30px] leading-[1.05] font-extrabold tracking-[-0.03em] sm:text-[40px]">You&apos;re done for today</p>
        <p className="mt-1.5 text-hero-ink/85">Nothing else is planned.</p>
      </div>
    );
  }
  const course = item.kind === 'block' ? blockCourse(item.block, courses) : classCourse(item, courses);
  const code = course?.course.code;
  return (
    <div className="mt-5" aria-live="polite">
      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span className="rounded-full bg-highlight px-2.5 py-0.5 text-ink">{whenText(item, now, tz)}</span>
        <span className="nums text-hero-ink/85">{formatTimeRange(item.start, item.end, tz)}</span>
      </p>
      <p className="mt-2.5 font-display text-[30px] leading-[1.05] font-extrabold tracking-[-0.03em] text-balance break-words sm:text-[40px]">
        {shortTitle(item, code)}
      </p>
      <p className="mt-1.5 text-hero-ink/85">
        {code ? <span className="font-semibold text-hero-ink">{code}</span> : null}
        {code ? ' · ' : null}
        {itemKindLabel(item)}
      </p>
    </div>
  );
}
