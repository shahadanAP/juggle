import { motion, useReducedMotion } from 'motion/react';
import type { ISODate } from '../../types';
import { DeadlineCard, dayTone } from './DeadlineCard';
import { examCount, shortDate, type BoardRow, type DeadlineWeek } from './deadlinesModel';

const range = (start: ISODate, end: ISODate) => `${shortDate(start)} – ${shortDate(end)}`;

function Week({ week, today, onOpen }: { week: DeadlineWeek; today: ISODate; onOpen: (id: string) => void }) {
  const name = week.number === null ? `Week of ${shortDate(week.start)}` : `Week ${week.number}`;
  const count = week.items.length;
  return (
    <section aria-label={`${name}, ${count === 0 ? 'nothing due' : `${count} due`}`} className={`flex h-full flex-col overflow-hidden rounded-panel border bg-paper-raised shadow-card ${week.current ? 'border-line-strong' : 'border-line'}`}>
      <header className={`flex min-h-[76px] items-start justify-between gap-2 border-b border-line px-3 py-3 ${week.current ? 'bg-paper-sunk/70' : ''}`}>
        <div>
          <h2 className="font-display text-lg leading-tight font-extrabold text-ink">{name}</h2>
          <p className="nums mt-0.5 text-xs font-semibold text-ink-muted">{range(week.start, week.days[6].date)}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {week.current ? <span className="rounded-full bg-today px-2 py-0.5 text-[10px] font-extrabold text-ink">This week</span> : null}
          <span className="nums text-xs font-bold text-ink-muted">{count === 0 ? 'Clear' : `${count} due${week.exams ? ` · ${examCount(week.exams)}` : ''}`}</span>
        </div>
      </header>

      <ol aria-label={`${name} dates`} className="grid grid-cols-7 gap-1.5 border-b border-line p-2">
        {week.days.map((day) => {
          const isToday = day.date === today;
          return (
            <li key={day.date} data-date={day.date} aria-current={isToday ? 'date' : undefined} className={`min-w-0 rounded-control px-0.5 py-1.5 text-center ${isToday ? 'bg-today/50' : ''}`}>
              <span className="block text-[9px] font-bold uppercase text-ink-muted">{shortDate(day.date, 'ccc')}</span>
              <span className="nums mt-0.5 block text-sm font-extrabold text-ink">{shortDate(day.date, 'd')}</span>
              <span className="mt-1 flex min-h-3 items-center justify-center gap-0.5" aria-label={day.items.length ? `${day.items.length} deadlines: ${day.items.map((item) => `${item.code} ${item.title}`).join(', ')}` : 'No deadlines'}>
                {day.items.map((item) => <span key={item.id} aria-hidden="true" className={`size-2 rounded-full ${dayTone(day.date).dot}`} />)}
              </span>
            </li>
          );
        })}
      </ol>

      {week.items.length ? (
        <ul aria-label={`${name} deadlines`} className="flex-1 space-y-1.5 p-2">
          {week.items.map((item) => <li key={item.id}><DeadlineCard item={item} onOpen={onOpen} showDate /></li>)}
        </ul>
      ) : (
        <p className="flex flex-1 items-center justify-center px-3 py-5 text-sm text-ink-muted">No deadlines this week</p>
      )}
    </section>
  );
}

/** Every week in order, each deadline on its day. Quiet weeks fold into one line. */
export function WeekBoard({ rows, today, onOpen }: { rows: BoardRow[]; today: ISODate; onOpen: (id: string) => void }) {
  const still = useReducedMotion();
  const weeks = rows.flatMap((row) => row.kind === 'week' ? [row.week] : row.weeks);
  const columns = weeks.length >= 3 ? 'sm:grid-cols-2 lg:grid-cols-3' : weeks.length === 2 ? 'sm:grid-cols-2' : '';
  return (
    <ol className={`grid items-stretch gap-3 ${columns}`}>
      {weeks.map((week, i) => (
        <motion.li key={week.start} initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, delay: Math.min(i, 8) * 0.025 }}>
          <Week week={week} today={today} onOpen={onOpen} />
        </motion.li>
      ))}
    </ol>
  );
}
