import { useState } from 'react';
import { DateTime } from 'luxon';
import { Link } from 'react-router-dom';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { Icon } from '../ui';
import { dueDetail, type DueDetail } from './dueDetails';
import { DuePicker } from './DuePicker';
import { DueSheet } from './DueSheet';
import { dueWithin } from './todayModel';

const DAYS = 7;
const day = (date: ISODate, format: string) => DateTime.fromISO(date).toFormat(format, { locale: 'en-US' });

/**
 * The next seven days in one row: how many things are due each day, in words, with "exam" under a
 * day that has one. Tapping a day with something on it shows what.
 */
export function NextDays({ input, schedule, today, now, tz }: { input: PlannerInput; schedule: ScheduleResult | null; today: ISODate; now: string; tz: string }) {
  const [openDay, setOpenDay] = useState<DueDetail[] | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const coming = dueWithin(input, today, DAYS).filter((d) => d.daysLeft > 0);
  const days = Array.from({ length: DAYS }, (_, i) => {
    const date = DateTime.fromISO(today).plus({ days: i + 1 }).toISODate() as ISODate;
    return { date, due: coming.filter((d) => d.daysLeft === i + 1).map((d) => dueDetail(d, input, schedule, now)) };
  });
  const total = coming.length;
  const open = days.flatMap((d) => d.due).find((d) => d.due.key === openKey);

  return (
    <section aria-labelledby="next-days-title" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="next-days-title" className="font-display text-lg font-extrabold tracking-[-0.02em] text-ink">
          Coming up
        </h2>
        <p className="nums text-sm font-semibold text-ink-muted">{total === 0 ? 'Nothing in the next 7 days' : `${total} due in the next 7 days`}</p>
      </div>
      {total > 0 ? (
      <ul className="grid grid-cols-7 gap-1 sm:gap-2">
        {days.map(({ date, due }) => {
          const exam = due.some((d) => d.exam);
          const name = `${day(date, 'cccc, LLL d')}: ${due.length === 0 ? 'nothing due' : `${due.length} due${exam ? ', with an exam' : ''}`}`;
          return (
            <li key={date}>
              <button
                type="button"
                disabled={due.length === 0}
                aria-label={name}
                onClick={() => (due.length === 1 ? setOpenKey(due[0].due.key) : setOpenDay(due))}
                className={`flex min-h-20 w-full flex-col items-center justify-between rounded-control py-2 transition-colors ${due.length > 0 ? 'bg-brand-50 hover:bg-brand-100' : 'bg-paper-sunk/60'}`}
              >
                <span className="text-[11px] font-bold text-ink-muted">{day(date, 'ccc')}</span>
                <span className={`nums font-display text-lg leading-none font-extrabold ${due.length > 0 ? 'text-ink' : 'text-ink-muted'}`}>{day(date, 'd')}</span>
                {due.length > 0 ? (
                  <span aria-hidden="true" className="mt-1 flex flex-col items-center leading-tight">
                    <span className="nums text-[11px] font-semibold text-ink-soft">{due.length} due</span>
                    {exam ? <span className="text-[11px] font-bold text-load-exam-ink">exam</span> : null}
                  </span>
                ) : (
                  <span className="h-4" />
                )}
              </button>
            </li>
          );
        })}
      </ul>
      ) : null}
      <Link to="/today" className={`inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-800 hover:underline ${total > 0 ? 'mt-2' : '-mt-1'}`}>
        See all deadlines
        <Icon name="arrow-right" size={14} />
      </Link>
      {openDay ? (
        <DuePicker
          title="Due that day"
          details={openDay}
          onPick={(key) => {
            setOpenDay(null);
            setOpenKey(key);
          }}
          onClose={() => setOpenDay(null)}
        />
      ) : null}
      {open ? <DueSheet detail={open} input={input} now={now} tz={tz} onClose={() => setOpenKey(null)} /> : null}
    </section>
  );
}
