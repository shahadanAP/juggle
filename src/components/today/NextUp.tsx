import type { Course } from '../../types';
import { formatTime, formatTimeRange } from '../../lib/format';
import type { WeekItem } from '../week/weekModel';
import { mergeRuns } from './dayPlan';
import { whenText } from './nextUpText';
import { runText } from './runText';

/**
 * The one thing that matters first on Home: what's on now, or what's next today, set large so it
 * reads at a glance. The rest of the day sits below it.
 */
export function NextUp({ item, now, tz, courses }: { item: WeekItem | undefined; now: string; tz: string; courses: Course[] }) {
  if (!item) {
    return (
      <div className="mt-5">
        <p className="font-display text-[30px] leading-[1.05] font-black tracking-[-0.04em] sm:text-[40px]">You&apos;re done for today</p>
        <p className="mt-1.5 text-brand-100">Nothing else is planned.</p>
      </div>
    );
  }
  // The same words as the Today screen: a class by its name, study by its task; the kind and course underneath.
  const text = runText(mergeRuns([item])[0], courses, tz);
  const onNow = Date.parse(item.start) <= Date.parse(now);
  const code = text.code && text.code !== text.title ? text.code : null;
  const sub = [text.kind, onNow ? `until ${formatTime(item.end, tz)}` : null].filter(Boolean).join(' · ');
  return (
    <div className="mt-5" aria-live="polite">
      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span className="rounded-full bg-white/12 px-2.5 py-0.5 ring-1 ring-white/25">{whenText(item, now, tz)}</span>
        {onNow ? null : <span className="nums text-brand-100">{formatTimeRange(item.start, item.end, tz)}</span>}
      </p>
      {code ? <p className="mt-2.5 text-xs font-bold tracking-wide text-brand-100">{code}</p> : null}
      <p className="mt-1 font-display text-[30px] leading-[1.05] font-black tracking-[-0.04em] text-balance break-words sm:text-[40px]">{text.title}</p>
      <p className="nums mt-1.5 text-brand-100">{sub}</p>
    </div>
  );
}
