import { useId, useState } from 'react';
import { formatHours, formatPercent, formatWeekLabel } from '../../lib/format';
import type { WeekLoad } from '../../types';
import { LoadBar } from '../radar/LoadBar';
import { EstBadge } from '../radar/WeekRow';
import { plural } from '../radar/radarUtils';
import { Button, Icon, StatusBadge } from '../ui';
import { pairWeeks, type WeekPair } from './whatIfModel';

/** The two forecasts side by side (stacked on phones). Opens on the weeks that change. */
export function CompareRadar({ before, after }: { before: WeekLoad[]; after: WeekLoad[] }) {
  const [all, setAll] = useState(false);
  const pairs = pairWeeks(before, after);
  const changed = pairs.filter((p) => p.changed);
  const visible = all ? pairs : changed;

  return (
    <div>
      {visible.length === 0 ? (
        <p className="rounded-xl bg-paper-sunk/70 px-3.5 py-3 text-ink">Every week looks the same as before.</p>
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
  return (
    <section aria-labelledby={id} className="min-w-0">
      <h3 id={id} className="mb-2 font-display text-base font-semibold text-ink">
        {title}
      </h3>
      <ol className="space-y-2">
        {pairs.map((p) => (
          <MiniWeek key={p.before.weekStart} week={p[side]} highlight={side === 'after' && p.changed} />
        ))}
      </ol>
    </section>
  );
}

function MiniWeek({ week, highlight }: { week: WeekLoad; highlight: boolean }) {
  return (
    <li
      data-week={week.weekStart}
      className={`rounded-xl border bg-paper-raised p-3 ${highlight ? 'border-brand-700/60' : 'border-line'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p className="nums flex flex-wrap items-center gap-x-2 text-sm font-bold text-ink">
          {formatWeekLabel(week.weekNumber, week.weekStart)}
          {week.confidence === 'estimated' ? <EstBadge /> : null}
        </p>
        <StatusBadge status={week.status} size="sm" />
      </div>
      <LoadBar load={week.load} status={week.status} className="mt-2.5 mr-2" />
      <p className="nums mt-1.5 text-sm text-ink-soft">
        <span className="font-bold text-ink">{formatPercent(week.load)}</span> {formatHours(week.demandH)} needed /{' '}
        {formatHours(week.capacityH)} free
      </p>
      {week.overWorkCap ? (
        <p className="nums mt-1 text-sm text-tight">
          <Icon name="alert" size={14} className="mr-1 inline -translate-y-px" />
          {formatHours(week.offCampusH)} of off-campus work (limit 24 h)
        </p>
      ) : null}
      {week.sameDayFlags.length > 0 ? (
        <p className="mt-1 text-sm text-ink-soft">
          <span aria-hidden="true">⚡ </span>
          {plural(week.sameDayFlags.length, 'day')} with 2 or more things due
        </p>
      ) : null}
    </li>
  );
}
