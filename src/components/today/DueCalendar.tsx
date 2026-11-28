import { DateTime } from 'luxon';
import type { ISODate } from '../../types';
import { Icon } from '../ui';
import type { DueDetail } from './dueDetails';
import { addDays } from './todayModel';

export const CALENDAR_WEEKS = 3;
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SHOWN = 2;

const short = (d: DueDetail) => `${d.course ? d.course.code.replace(/\s+\d+$/, '') : ''} ${d.title}`.trim();

/**
 * Three Monday-to-Sunday weeks, laid out like any calendar. A day with work is tinted and counts it (a flag
 * means an exam or quiz; red means today or tomorrow); wide screens also name the work. Tap a day to open it.
 */
export function DueCalendar({
  weekStart,
  today,
  days,
  selected,
  onSelect,
}: {
  weekStart: ISODate;
  today: ISODate;
  days: Map<ISODate, DueDetail[]>;
  selected: ISODate;
  onSelect: (date: ISODate) => void;
}) {
  const dates = Array.from({ length: CALENDAR_WEEKS * 7 }, (_, i) => addDays(weekStart, i));
  const tomorrow = addDays(today, 1);
  return (
    <div>
      <div aria-hidden="true" className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold tracking-wide text-ink-muted uppercase">
        {DAY_NAMES.map((d) => (
          <span key={d}>
            <span className="lg:hidden">{d.slice(0, 2)}</span>
            <span className="hidden lg:inline">{d}</span>
          </span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-1.5">
        {dates.map((date) => {
          const due = days.get(date) ?? [];
          const day = DateTime.fromISO(date);
          const urgent = date === today || date === tomorrow;
          const flagged = due.some((d) => d.group === 'tests');
          const past = date < today;
          const number = (
            <span
              className={`nums inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1 text-[13px] leading-none whitespace-nowrap lg:self-start ${
                date === today ? 'bg-today font-extrabold text-ink' : `font-bold ${past ? 'text-line-strong' : 'text-ink'}`
              }`}
            >
              {day.day === 1 ? <span className="hidden lg:inline">{day.toFormat('LLL', { locale: 'en-US' })}&nbsp;</span> : null}
              {day.day}
              {day.day === 1 ? <span className="sr-only lg:hidden"> {day.toFormat('LLL', { locale: 'en-US' })}</span> : null}
            </span>
          );
          const cell = 'flex h-16 w-full flex-col items-center gap-1 rounded-[10px] border pt-1.5 lg:h-24 lg:items-stretch lg:px-1.5';
          const todayRing = date === today ? 'border-2 border-today bg-highlight-soft' : '';
          if (due.length === 0) {
            return (
              <li key={date}>
                <span className={`${cell} lg:items-start ${todayRing || (past ? 'border-transparent bg-paper-sunk' : 'border-line bg-paper-raised')}`}>{number}</span>
              </li>
            );
          }
          const name = `${day.toFormat('ccc, LLL d', { locale: 'en-US' })}, ${due.length} due: ${due.map((d) => `${d.course ? `${d.course.code} ` : ''}${d.title}`).join(', ')}`;
          const badge = urgent ? 'bg-over text-white' : flagged ? 'bg-brand-700 text-white' : 'bg-brand-100 text-brand-900';
          return (
            <li key={date}>
              <button
                type="button"
                aria-pressed={date === selected}
                aria-label={name}
                onClick={() => onSelect(date)}
                className={`${cell} text-left transition-[background-color,box-shadow] ${date === selected ? 'border-brand-700 bg-brand-100 ring-2 ring-brand-700' : `border-brand-200 bg-brand-50 hover:shadow-card ${todayRing}`}`}
              >
                <span className="flex items-center justify-center gap-1.5 lg:justify-between">
                  {number}
                  <span aria-hidden="true" className={`nums hidden h-5 items-center gap-0.5 rounded-full px-1.5 text-[11px] font-extrabold lg:inline-flex ${badge}`}>
                    {flagged ? <Icon name="flag" size={10} /> : null}
                    {due.length}
                  </span>
                </span>
                <span aria-hidden="true" className={`nums inline-flex h-5 min-w-8 items-center justify-center gap-0.5 rounded-full px-1.5 text-[11px] font-extrabold lg:hidden ${badge}`}>
                  {flagged ? <Icon name="flag" size={10} /> : null}
                  {due.length}
                </span>
                <span aria-hidden="true" className="hidden min-w-0 flex-col gap-0.5 lg:flex">
                  {due.slice(0, SHOWN).map((d) => (
                    <span key={d.due.key} className={`truncate rounded-[5px] px-1 text-[11px] leading-4 font-semibold ${urgent && d.group === 'tests' ? 'bg-over-bg text-over' : 'bg-paper-raised text-ink-soft'}`}>
                      {short(d)}
                    </span>
                  ))}
                  {due.length > SHOWN ? <span className="px-1 text-[11px] leading-4 font-bold text-brand-800">+{due.length - SHOWN} more</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
