import type { Course } from '../../types';
import { formatTime, formatTimeRange } from '../../lib/format';
import type { WeekItem } from '../week/weekModel';
import { mergeRuns } from './dayPlan';
import { whenText } from './nextUpText';
import { runText } from './runText';

/**
 * What's on now, or next today, as one quiet line at the top of Home: enough to glance at, without
 * competing with the weeks ahead.
 */
export function NextUp({ item, now, tz, courses }: { item: WeekItem | undefined; now: string; tz: string; courses: Course[] }) {
  if (!item) {
    return (
      <p className="mt-1 font-display text-xl font-extrabold tracking-[-0.02em] text-ink">
        You&apos;re done for today
      </p>
    );
  }
  // The same words as the Today screen: a class by its name, study by its task; the kind and course underneath.
  const text = runText(mergeRuns([item])[0], courses, tz);
  const onNow = Date.parse(item.start) <= Date.parse(now);
  const code = text.code && text.code !== text.title ? text.code : null;
  const sub = [code, text.kind, onNow ? `until ${formatTime(item.end, tz)}` : formatTimeRange(item.start, item.end, tz)].filter(Boolean).join(' · ');
  return (
    <div className="mt-1" aria-live="polite">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-800">{whenText(item, now, tz)}</span>
        <p className="min-w-0 font-display text-xl font-extrabold tracking-[-0.02em] break-words text-ink">{text.title}</p>
      </div>
      <p className="nums mt-0.5 text-sm text-ink-muted">{sub}</p>
    </div>
  );
}
