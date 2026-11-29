import type { Course } from '../../types';
import { formatTime } from '../../lib/format';
import type { WeekItem } from '../week/weekModel';
import { mergeRuns } from './dayPlan';
import { whenText } from './nextUpText';
import { runText } from './runText';

/**
 * What's on now, or next today, as the end of Home's one-line date row ("· Next: ACCT 323 class in
 * 30 min"): enough to glance at, without competing with what's due.
 */
export function NextUp({ item, now, tz, courses, bare = false }: { item: WeekItem | undefined; now: string; tz: string; courses: Course[]; bare?: boolean }) {
  if (!item) return <span>{bare ? '' : ' · '}You&apos;re done for today</span>;
  // The same words as the Today screen: a class by its name, study by its task.
  const text = runText(mergeRuns([item])[0], courses, tz);
  const onNow = Date.parse(item.start) <= Date.parse(now);
  const code = text.code && !text.title.startsWith(text.code) ? `${text.code} ` : '';
  const kind = text.kind.toLowerCase() === 'class' ? ' class' : '';
  const name = `${code}${text.title}${kind}`;
  return (
    <span aria-live="polite">
      {bare ? '' : ' · '}
      {onNow ? `Now: ${name} until ${formatTime(item.end, tz)}` : `Next: ${name} ${whenText(item, now, tz).toLowerCase()}`}
    </span>
  );
}
