import { useState } from 'react';
import { DateTime } from 'luxon';
import { Link } from 'react-router-dom';
import { cutoffsFor } from '../../logic/gradePlan';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { finalNeed, needShort } from '../grades/finalNeed';
import { Icon } from '../ui';
import { dueDetail, type DueDetail } from './dueDetails';
import { DueSheet } from './DueSheet';
import { dueWithin } from './todayModel';

/** How far ahead the list looks, and how many it shows. A short list is read; a long one is skimmed. */
const DAYS = 14;
const SHOW = 3;
const day = (date: string, tz: string, format: string) => DateTime.fromISO(date, { zone: tz }).toFormat(format, { locale: 'en-US' });

/** For an exam with marks in: what it needs for the course target ("Need 78% for an A"). */
function examNote(d: DueDetail, input: PlannerInput): string | null {
  if (!d.exam || !d.course || !d.due.key.startsWith('d:')) return null;
  return needShort(finalNeed(d.course, input.grades, cutoffsFor(input, d.course.id)));
}

/**
 * The next few deadlines after the one Home already leads with (`skipKey`), soonest first. Each
 * opens its details; an exam also says what it needs for the student's target.
 */
export function NextDays({ input, schedule, today, now, tz, skipKey }: { input: PlannerInput; schedule: ScheduleResult | null; today: ISODate; now: string; tz: string; skipKey?: string }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const coming = dueWithin(input, today, DAYS).filter((d) => d.daysLeft > 0 && d.key !== skipKey);
  const shown = coming.slice(0, SHOW).map((d) => ({ d, detail: dueDetail(d, input, schedule, now) }));
  const open = shown.find((x) => x.d.key === openKey)?.detail;

  return (
    <section aria-labelledby="next-days-title" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="meta text-brand-800">{skipKey ? 'More coming up' : 'Upcoming deadlines'}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <h2 id="next-days-title" className="font-display text-xl font-extrabold text-ink sm:text-2xl">
              {skipKey ? 'After that' : 'Coming up'}
            </h2>
            {coming.length > 0 ? (
              <span className="rounded-full bg-paper-sunk px-2.5 py-1 text-xs font-bold text-ink-soft">
                {coming.length} {coming.length === 1 ? 'deadline' : 'deadlines'}
              </span>
            ) : null}
          </div>
        </div>
        <Link to="/today" className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-bold text-brand-800 transition-colors hover:bg-brand-50 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
          All deadlines <Icon name="arrow-right" size={14} />
        </Link>
      </div>
      {shown.length === 0 ? (
        <div className="mt-3 flex items-center gap-3 rounded-card border border-line bg-paper-sunk/70 p-3.5">
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-paper-raised text-brand-800">
            <Icon name="check-circle" size={18} />
          </span>
          <div>
            <p className="font-semibold text-ink">You have some breathing room.</p>
            <p className="text-sm text-ink-muted">Nothing else due in the next two weeks.</p>
          </div>
        </div>
      ) : (
        <ul aria-label="Upcoming deadlines" className="mt-3 space-y-2">
          {shown.map(({ d, detail }) => {
            const note = examNote(detail, input);
            const countdown = d.daysLeft === 1 ? 'Tomorrow' : `In ${d.daysLeft} days`;
            return (
              <li key={d.key}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setOpenKey(d.key)}
                  aria-label={`Open ${detail.course ? `${detail.course.code} ` : ''}${detail.title}, due ${countdown}`}
                  className="group flex min-h-[82px] w-full items-center gap-3 rounded-card border border-line bg-paper-raised p-3 text-left shadow-card transition-[border-color,background-color,box-shadow] duration-150 hover:border-brand-200 hover:bg-brand-50/35 hover:shadow-float focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 sm:p-3.5"
                >
                  <span className={`grid size-12 shrink-0 content-center justify-items-center rounded-card ${detail.exam ? 'bg-load-exam-soft text-load-exam-ink' : 'bg-load-due-soft text-load-due-ink'}`}>
                    <span className="text-[10px] leading-none font-extrabold uppercase">{day(d.due, tz, 'ccc')}</span>
                    <span className="nums mt-1 font-display text-xl leading-none font-extrabold">{day(d.due, tz, 'd')}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="mb-1 flex min-w-0 items-center gap-2">
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] leading-tight font-extrabold ${detail.exam ? 'bg-load-exam/10 text-load-exam-ink' : 'bg-paper-sunk text-ink-soft'}`}>
                        {detail.exam ? 'Exam' : detail.typeLabel}
                      </span>
                      <span className="truncate text-[11px] font-bold tracking-wide text-ink-muted">{detail.course?.code ?? 'Internship'}</span>
                    </span>
                    <span className="block truncate font-display text-base leading-tight font-extrabold text-ink">{detail.title}</span>
                    {note ? (
                      <span className="mt-1 inline-flex max-w-full items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-xs leading-snug font-bold text-brand-800">
                        <Icon name="info" size={13} className="shrink-0" />
                        <span className="line-clamp-2">{note}</span>
                      </span>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-paper-sunk px-2.5 py-1.5 text-xs font-bold text-ink-soft">
                    <Icon name="clock" size={14} />
                    {countdown}
                  </span>
                  <Icon name="arrow-right" size={16} className="shrink-0 text-brand-800 transition-transform group-hover:translate-x-0.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {coming.length > shown.length ? (
        <p className="mt-2 text-right text-xs font-semibold text-ink-muted">
          +{coming.length - shown.length} more in <Link to="/today" className="text-brand-800 underline underline-offset-2">All deadlines</Link>
        </p>
      ) : null}
      {open ? <DueSheet detail={open} input={input} now={now} tz={tz} onClose={() => setOpenKey(null)} /> : null}
    </section>
  );
}
