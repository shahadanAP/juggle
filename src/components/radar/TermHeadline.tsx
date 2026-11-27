import { DateTime } from 'luxon';
import { formatPercent } from '../../lib/format';
import type { ISODate } from '../../types';
import { shortDay } from './chartText';
import { plural } from './radarUtils';
import type { Semester } from './semesterModel';

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
      <dd className="nums font-display text-xl leading-tight font-extrabold text-ink">{value}</dd>
      {note ? <dd className="text-xs text-ink-muted">{note}</dd> : null}
    </div>
  );
}

/** The answer before the chart: is anything heavy coming, when is the next exam, how full is the term. */
export function TermHeadline({ semester, today }: { semester: Semester; today: ISODate }) {
  const ahead = semester.weeks.filter((w) => w.timing !== 'past');
  const heavy = ahead.filter((w) => w.status === 'red').length;
  const busiest = ahead.length > 0 ? ahead.reduce((a, b) => (b.load > a.load ? b : a)) : null;
  const exam = ahead.flatMap((w) => w.due).find((d) => d.kind === 'exam' && !d.done && d.date >= today);
  const days = exam ? Math.round(DateTime.fromISO(exam.date).diff(DateTime.fromISO(today), 'days').days) : 0;

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
      <div>
        <h2 id="radar-term-title" className={`font-display text-2xl leading-tight font-black tracking-[-0.025em] sm:text-[32px] ${heavy > 0 ? 'text-over' : 'text-ink'}`}>
          {!busiest ? 'This term is behind you' : heavy > 0 ? `${plural(heavy, 'heavy week')} ahead` : 'No heavy weeks ahead'}
        </h2>
        <p className="mt-1 text-sm text-ink-soft sm:text-base">
          {busiest ? `Busiest: week ${busiest.weekNumber}, ${shortDay(busiest.weekStart)}` : 'Start a new plan when next term begins.'}
        </p>
      </div>
      <dl className="flex gap-8">
        {busiest ? <Fact label="Next exam" value={!exam ? 'None left' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `${days} days`} note={exam?.code} /> : null}
        <Fact label="Whole term" value={`${formatPercent(semester.fullness)} full`} />
      </dl>
    </div>
  );
}
