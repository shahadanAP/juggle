import { useId, useState } from 'react';
import { formatHours, formatPercent, formatWeekLabel } from '../../lib/format';
import type { WeekLoad } from '../../types';
import { LoadBar } from '../radar/LoadBar';
import { EstBadge } from '../radar/EstBadge';
import { plural } from '../radar/radarUtils';
import { Button, Icon, StatusBadge } from '../ui';
import { pairWeeks, type WeekPair } from './whatIfModel';

/**
 * The two forecasts side by side (stacked on phones). Opens on the weeks that change.
 * The After bars start at the Before length and slide to the new one, so the change is visible.
 */
export function CompareRadar({ before, after }: { before: WeekLoad[]; after: WeekLoad[] }) {
  const [all, setAll] = useState(false);
  const pairs = pairWeeks(before, after);
  const changed = pairs.filter((p) => p.changed);
  const visible = all ? pairs : changed;

  return (
    <div>
      {visible.length === 0 ? (
        <p className="flex items-center gap-2 rounded-control bg-ok-bg/70 px-3 py-3 text-ink">
          <Icon name="check-circle" size={18} className="shrink-0 text-ok" />
          Every week looks the same as before.
        </p>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 md:gap-4">
          <Column title="Before" pairs={visible} side="before" />
          <Column title="After" pairs={visible} side="after" />
        </div>
      )}
      {changed.length < pairs.length ? (
        <Button variant="ghost" size="sm" className="mt-2 -ml-3.5" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Show only weeks that change' : `Show all ${plural(pairs.length, 'week')}`}
        </Button>
      ) : null}
    </div>
  );
}

function Column({ title, pairs, side }: { title: string; pairs: WeekPair[]; side: 'before' | 'after' }) {
  const id = useId();
  const isAfter = side === 'after';
  return (
    <section aria-labelledby={id} className={`min-w-0 rounded-card p-3 ${isAfter ? 'bg-brand-50' : 'bg-paper-sunk/70'}`}>
      <h3 id={id} className={`mb-2 flex items-center gap-2 px-1 font-display text-base font-bold ${isAfter ? 'text-brand-800' : 'text-ink-soft'}`}>
        <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${isAfter ? 'bg-brand-700' : 'bg-ink-muted'}`} />
        {title}
      </h3>
      <ol className="space-y-2">
        {pairs.map((p) => (
          <MiniWeek
            // A new preview remounts the bar, so the After column always slides from the Before value.
            key={isAfter ? `${p.before.weekStart}:${p.before.load}:${p.after.load}` : p.before.weekStart}
            week={p[side]}
            from={isAfter && p.changed ? p.before.load : undefined}
            highlight={isAfter && p.changed}
          />
        ))}
      </ol>
    </section>
  );
}

/** "Up 23 pts" / "Down 10 pts" (percentage points of free time): how much fuller the week gets, in words and an arrow, not colour alone. */
function Delta({ from, to }: { from: number; to: number }) {
  const pts = Math.round((to - from) * 100);
  if (pts === 0) return null;
  const up = pts > 0;
  return (
    <span
      className={`nums inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${up ? 'bg-over-bg text-over' : 'bg-ok-bg text-ok'}`}
    >
      <Icon name="arrow-right" size={12} className={up ? '-rotate-45' : 'rotate-45'} />
      {up ? 'Up' : 'Down'} {Math.abs(pts)} pts
    </span>
  );
}

function MiniWeek({ week, from, highlight }: { week: WeekLoad; from?: number; highlight: boolean }) {
  return (
    <li
      data-week={week.weekStart}
      className={`rounded-control border bg-paper-raised p-3 ${highlight ? 'border-brand-700 shadow-card' : 'border-line'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p className="nums flex flex-wrap items-center gap-x-2 text-sm font-semibold text-ink">
          {formatWeekLabel(week.weekNumber, week.weekStart)}
          {week.confidence === 'estimated' ? <EstBadge /> : null}
        </p>
        <StatusBadge status={week.status} size="sm" />
      </div>
      <div className="mt-3 flex items-center gap-3">
        <LoadBar load={week.load} status={week.status} from={from} className="min-w-0 flex-1" />
        <span className="nums w-11 shrink-0 text-right font-display text-base font-bold text-ink">{formatPercent(week.load)}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="nums text-sm text-ink-soft">
          {formatHours(week.demandH)} needed / {formatHours(week.capacityH)} free
        </p>
        {from !== undefined ? <Delta from={from} to={week.load} /> : null}
      </div>
      {week.overWorkCap ? (
        <p className="nums mt-1 flex items-start gap-1.5 text-sm text-tight">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{formatHours(week.offCampusH)} of off-campus work (limit 24 h)</span>
        </p>
      ) : null}
      {week.sameDayFlags.length > 0 ? (
        <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-soft" data-flag="same-day">
          <Icon name="bolt" size={16} className="mt-0.5 shrink-0" />
          <span>{plural(week.sameDayFlags.length, 'day')} with 2 or more things due</span>
        </p>
      ) : null}
    </li>
  );
}
