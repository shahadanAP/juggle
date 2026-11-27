import { useMemo } from 'react';
import { DateTime } from 'luxon';
import { Link } from 'react-router-dom';
import { formatHours } from '../../lib/format';
import { STATUS_WORD } from '../../lib/status';
import type { LoadStatus, PlannerInput, ScheduleResult, WeekLoad } from '../../types';
import { Icon, type IconName } from '../ui';
import { BAR_MAX } from './LoadBar';
import { plural, STRIP } from './radarUtils';
import { unplacedHours, weeksAhead } from './weeksAhead';

const SHOWN = 4;
/** The Radar's own words, icons and colours, so Home and the Radar read the same. */
const LOOK: Record<LoadStatus, { icon: IconName; tone: string }> = {
  green: { icon: 'check-circle', tone: 'text-ok' },
  amber: { icon: 'tight', tone: 'text-tight' },
  red: { icon: 'alert', tone: 'text-over' },
};

/** A week over the 24 h off-campus limit is at least tight, and says why. */
function shown(w: WeekLoad): { status: LoadStatus; word: string } {
  if (w.overWorkCap && w.status !== 'red') return { status: 'amber', word: 'Work 24 h+' };
  return { status: w.status, word: STATUS_WORD[w.status] };
}

/**
 * Home's glance at the Crunch Radar, drawn like the Radar's own strip: one bar per week (height = how
 * full the week is, the dashed line = all free time) with its status in words. The headline counts
 * overloaded weeks to the end of term and any hours the plan couldn't place yet.
 */
export function WeeksStrip({ input, schedule }: { input: PlannerInput; schedule: ScheduleResult | null }) {
  const all = useMemo(() => weeksAhead(input), [input]);
  if (all.length === 0) return null;
  const weeks = all.slice(0, SHOWN);
  const red = all.filter((w) => w.status === 'red').length;
  const unplaced = unplacedHours(schedule);
  const overCap = weeks.filter((w) => w.overWorkCap);
  const label = (w: WeekLoad, i: number) => (i === 0 ? 'This week' : DateTime.fromISO(w.weekStart).toFormat('LLL d', { locale: 'en-US' }));
  return (
    <section aria-labelledby="weeks-strip-title" className="mb-6">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="weeks-strip-title" className="meta text-ink-muted">
          Your weeks ahead
        </h3>
        <a href="#crunch-radar" className="-mr-1 inline-flex min-h-11 items-center gap-0.5 px-1 text-sm font-semibold text-brand-800">
          Crunch Radar
          <Icon name="chevron-down" size={16} />
        </a>
      </div>
      <p className="-mt-1 mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-ink">
        <span className={`inline-flex items-center gap-1.5 ${red > 0 ? 'text-over' : 'text-ok'}`}>
          <Icon name={red > 0 ? 'alert' : 'check-circle'} size={18} />
          {red > 0 ? `${plural(red, 'week')} overloaded` : 'Nothing overloaded'}
        </span>
        {unplaced > 0 ? <span className="nums w-full text-sm text-tight sm:w-auto">{formatHours(unplaced)} not placed yet</span> : null}
      </p>
      <ol className="grid grid-cols-4 gap-2 sm:gap-3">
        {weeks.map((w, i) => {
          const s = shown(w);
          const pct = Math.min(1, w.load / BAR_MAX) * 100;
          return (
            <li key={w.weekStart} className="min-w-0">
<Link
                to={i === 0 ? '/week' : `/week?week=${w.weekStart}`}
                aria-label={`${i === 0 ? 'This week' : `Week of ${label(w, i)}`}, ${s.word.toLowerCase()}, ${Math.round(w.load * 100)}% of free time, open`}
                className="block rounded-control p-0.5 hover:bg-paper-sunk focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:outline-none"
              >
                <span aria-hidden="true" className="relative mx-auto block h-14 w-full max-w-24 rounded-[6px] bg-paper-sunk">
                  <span className={`absolute inset-x-0 bottom-0 rounded-[6px] ${STRIP[s.status]}`} style={{ height: `${Math.max(pct, 4)}%` }} />
                  <span className="absolute inset-x-0 border-t border-dashed border-ink-muted/60" style={{ bottom: `${100 / BAR_MAX}%` }} />
                </span>
                <span aria-hidden="true" className="mt-1.5 block truncate text-center text-xs font-semibold text-ink">
                  {label(w, i)}
                </span>
                <span
                  aria-hidden="true"
                  className={`flex items-center justify-center gap-1 text-center text-[11px] leading-tight font-bold ${w.overWorkCap ? 'text-over' : LOOK[s.status].tone}`}
                >
                  <Icon name={w.overWorkCap ? 'alert' : LOOK[s.status].icon} size={12} className="hidden shrink-0 sm:inline" />
                  <span className="truncate">{s.word}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {overCap.length > 0 ? (
        <p className="mt-2.5 flex gap-1.5 text-[13px] text-ink">
          <Icon name="alert" size={15} className="mt-0.5 shrink-0 text-over" />
          <span>Work 24 h+: off-campus hours go over the 24 h study-permit limit during classes.</span>
        </p>
      ) : null}
    </section>
  );
}
