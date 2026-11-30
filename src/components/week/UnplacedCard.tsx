import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { DateTime } from 'luxon';
import { formatHours } from '../../lib/format';
import { schedulerTasks } from '../../logic/tasks';
import type { ISODate, PlannerInput, ScheduleResult, UnplacedItem } from '../../types';
import { Card, Icon } from '../ui';
import { calmTimes } from './weekText';

export interface UnplacedCardProps {
  input: PlannerInput;
  schedule: ScheduleResult;
  /** The first of the seven days shown. */
  weekStart: ISODate;
}

/** The option's own "(frees 7 h)" is dropped: the "Frees 7 h" line under it says the same. */
export const optionLabel = (text: string) => text.replace(/\s*\((frees|about)[^)]*\)$/i, '');

/** The local deadline date of an unplaced task, or null when it can't be told (e.g. carried work). */
function dueDates(input: PlannerInput): Map<string, ISODate> {
  try {
    return new Map(schedulerTasks(input).map((t) => [t.id, t.dueDate]));
  } catch {
    return new Map();
  }
}

/**
 * Work that didn't fit, never hidden: one line with the total, the ranked ways to make room first, then
 * this week's items folded away. Items due in other weeks are on the Crunch Radar.
 */
export function UnplacedCard({ input, schedule, weekStart }: UnplacedCardProps) {
  const due = useMemo(() => dueDates(input), [input]);
  if (schedule.unplaced.length === 0) return null;
  const total = schedule.unplaced.reduce((s, u) => s + u.hours, 0);
  const weekEnd = DateTime.fromISO(weekStart).plus({ days: 6 }).toISODate() ?? weekStart;
  const span = DateTime.fromISO(weekStart).weekday === 1 ? 'this week' : 'in these 7 days';
  const dueOf = (u: UnplacedItem) => due.get(u.taskId) ?? due.get(u.taskId.replace(/^(carry:)+/, '').replace(/#\d+$/, '')) ?? null;
  // Work with no known deadline stays listed here, so nothing is ever out of sight.
  const thisWeek = schedule.unplaced.filter((u) => {
    const d = dueOf(u);
    return d === null || (d >= weekStart && d <= weekEnd);
  });
  const rest = schedule.unplaced.length - thisWeek.length;
  const weekHours = thisWeek.reduce((s, u) => s + u.hours, 0);
  const laterHours = total - weekHours;

  return (
    <Card className="border-line" aria-labelledby="unplaced-title">
      <h2 id="unplaced-title" className="nums font-display text-lg font-bold text-ink">
        {formatHours(total)} doesn&apos;t fit yet
      </h2>
      <p className="text-sm text-ink-soft">Across the rest of the term. Juggle keeps it. Here&apos;s how to make room.</p>

      {schedule.options.length > 0 ? (
        <>
          <h3 className="mt-4 mb-2 font-display text-base font-semibold text-ink">Options, best first</h3>
          <ol className="space-y-2">
            {schedule.options.map((o, i) => (
              <li key={`${o.kind}-${i}`} className="rounded-control border border-line bg-paper px-3 py-2.5">
                <div className="flex items-start gap-3">
                  <span className="nums inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-700 font-display text-sm font-bold text-white" aria-hidden="true">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-ink">{optionLabel(o.text)}</p>
                    <p className="nums text-sm font-semibold text-brand-700">Frees {/\(frees up to/i.test(o.text) ? 'up to ' : /\(frees about/i.test(o.text) ? 'about ' : ''}{formatHours(o.hoursFreed)}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : null}

      {thisWeek.length > 0 ? (
        <details className="group mt-4">
          <summary className="nums inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-semibold text-brand-800">
            <Icon name="chevron-right" size={16} className="transition-transform group-open:rotate-90" />
            Show the {thisWeek.length} {thisWeek.length === 1 ? 'item' : 'items'} due {span} ({formatHours(weekHours)})
          </summary>
          <ul aria-label="Work that didn't fit">
            {thisWeek.map((u) => (
              <li key={u.taskId} className="flex items-baseline justify-between gap-3 border-b border-line py-2">
                <span className="min-w-0">
                  <span className="block font-medium text-ink">{u.title}</span>
                  <span className="block text-sm text-ink-soft">{calmTimes(u.reason)}</span>
                </span>
                <span className="nums shrink-0 text-sm text-ink-soft">{formatHours(u.hours)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {rest > 0 ? (
        <Link to="/radar" className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-800 hover:underline">
          {thisWeek.length > 0 ? `See the other ${formatHours(laterHours)}, due later, on Crunch Radar` : `See where the ${formatHours(total)} falls on Crunch Radar`}
          <Icon name="arrow-right" size={14} />
        </Link>
      ) : null}
    </Card>
  );
}
