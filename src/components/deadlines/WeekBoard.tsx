import { motion, useReducedMotion } from 'motion/react';
import type { ISODate } from '../../types';
import { DeadlineCard } from './DeadlineCard';
import { examCount, shortDate, type BoardRow, type DeadlineWeek } from './deadlinesModel';

const range = (start: ISODate, end: ISODate) => `${shortDate(start)} – ${shortDate(end)}`;

function Week({ week, today, onOpen }: { week: DeadlineWeek; today: ISODate; onOpen: (id: string) => void }) {
  const name = week.number === null ? `Week of ${shortDate(week.start)}` : `Week ${week.number}`;
  const count = week.items.length;
  return (
    <section aria-label={name} className={`overflow-hidden rounded-panel border bg-paper-raised shadow-card ${week.current ? 'border-brand-700 ring-1 ring-brand-700' : 'border-line'}`}>
      <header className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 ${week.current ? 'on-brand bg-brand-700 text-white' : 'border-b border-line'}`}>
        <h2 className="flex flex-wrap items-baseline gap-x-2 font-display text-lg font-extrabold">
          {name}
          <span className={`nums text-sm font-semibold ${week.current ? 'text-brand-100' : 'text-ink-muted'}`}>{range(week.start, week.days[6].date)}</span>
          {week.current ? <span className="self-center rounded-full bg-today px-2 py-0.5 text-[11px] font-extrabold text-ink">This week</span> : null}
        </h2>
        <p className={`nums rounded-full px-2.5 py-1 text-xs font-bold ${week.current ? 'bg-white/15' : 'bg-brand-50 text-brand-800'}`}>
          {count === 0 ? 'Nothing due' : `${count} due${week.exams ? ` · ${examCount(week.exams)}` : ''}`}
        </p>
      </header>
      {/* Seven day columns on wide screens; on narrow ones, a list of just the days with something on. */}
      <ol className="lg:grid lg:grid-cols-7">
        {week.days.map((day) => {
          const isToday = day.date === today;
          const empty = day.items.length === 0;
          return (
            <li
              key={day.date}
              data-date={day.date}
              aria-current={isToday ? 'date' : undefined}
              className={`gap-3 border-line p-2 not-first:border-t lg:flex lg:flex-col lg:gap-1.5 lg:not-first:border-t-0 lg:not-first:border-l ${count === 0 ? 'lg:min-h-16' : 'lg:min-h-28'} ${empty && !isToday ? 'hidden' : 'flex'} ${isToday ? 'bg-brand-50' : ''}`}
            >
              <p className="flex w-14 shrink-0 flex-col items-center lg:w-auto lg:flex-row lg:justify-between lg:px-0.5">
                <span className={`text-[11px] font-bold uppercase ${isToday ? 'text-brand-800' : 'text-ink-muted'}`}>{isToday ? 'Today' : shortDate(day.date, 'ccc')}</span>
                <span className={`nums grid size-7 place-items-center rounded-full font-display text-sm font-extrabold ${isToday ? 'bg-brand-700 text-white' : empty ? 'text-ink-muted' : 'text-ink'}`}>{shortDate(day.date, 'd')}</span>
              </p>
              <ul className="min-w-0 flex-1 space-y-1.5">
                {day.items.map((item) => (
                  <li key={item.id}>
                    <DeadlineCard item={item} onOpen={onOpen} />
                  </li>
                ))}
                {empty && isToday && count > 0 ? <li className="py-1 text-xs font-semibold text-ink-muted">Nothing due</li> : null}
              </ul>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Every week in order, each deadline on its day. Quiet weeks fold into one line. */
export function WeekBoard({ rows, today, onOpen }: { rows: BoardRow[]; today: ISODate; onOpen: (id: string) => void }) {
  const still = useReducedMotion();
  return (
    <ol className="space-y-3">
      {rows.map((row, i) => {
        const first = row.kind === 'week' ? row.week : row.weeks[0];
        return (
          <motion.li key={first.start} initial={still ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: Math.min(i, 6) * 0.05 }}>
            {row.kind === 'week' ? (
              <Week week={row.week} today={today} onOpen={onOpen} />
            ) : (
              <p className="flex items-center gap-3 px-2 text-sm font-semibold text-ink-muted">
                <span aria-hidden="true" className="h-px flex-1 bg-line-strong" />
                <span className="nums">
                  {row.weeks.length === 1 ? `Week of ${shortDate(row.weeks[0].start)}` : `${range(row.weeks[0].start, row.weeks.at(-1)!.days[6].date)} (${row.weeks.length} weeks)`}: nothing due
                </span>
                <span aria-hidden="true" className="h-px flex-1 bg-line-strong" />
              </p>
            )}
          </motion.li>
        );
      })}
    </ol>
  );
}
