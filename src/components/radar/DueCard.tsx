import { Icon } from '../ui';
import { shortDay } from './chartText';
import { KIND } from './kinds';
import type { DueEntry } from './semesterModel';

/**
 * One thing due in the picked week, tinted by its kind (as on the chart), with an icon saying the same.
 * A bolt marks a day with several deadlines (`sameDay`, spoken in full).
 */
export function DueCard({ entry, sameDay }: { entry: DueEntry; sameDay?: string }) {
  const kind = KIND[entry.kind];
  return (
    <li data-kind={entry.kind} className={`w-36 shrink-0 snap-start rounded-card p-3 sm:w-auto ${kind.tint} ${entry.done ? 'opacity-55' : ''}`}>
      <span className="flex items-center gap-1.5">
        <Icon name={entry.done ? 'check' : kind.icon} size={14} className="shrink-0" />
        <span className="sr-only">{kind.word}{entry.done ? ', done' : ''}: </span>
        <span className="font-display text-base leading-none font-extrabold">{shortDay(entry.date, 'ccc d')}</span>
        {sameDay ? (
          <span data-flag="same-day" title={sameDay} className="ml-auto">
            <Icon name="bolt" size={14} />
            <span className="sr-only">Same-day deadlines: {sameDay}</span>
          </span>
        ) : null}
      </span>
      <span className="mt-1.5 block truncate text-xs font-bold text-ink-soft">{entry.code}</span>
      <span className="block truncate text-sm font-semibold text-ink" title={entry.title}>{entry.title}</span>
    </li>
  );
}
