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
    // Quiet, not a card: supporting detail under the one hero above, not another headline.
    <section aria-labelledby="next-days-title" className="px-1">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 id="next-days-title" className="meta text-ink-muted">
          {skipKey ? 'After that' : 'Coming up'}
        </h2>
        <Link to="/today" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-800 hover:underline">
          All deadlines
          <Icon name="arrow-right" size={14} />
        </Link>
      </div>
      {shown.length === 0 ? (
        <p className="text-ink-soft">Nothing else due in the next two weeks.</p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map(({ d, detail }) => {
            const note = examNote(detail, input);
            return (
              <li key={d.key}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setOpenKey(d.key)}
                  className="-mx-2 flex min-h-16 w-[calc(100%+1rem)] items-center gap-3 rounded-control px-2 py-2.5 text-left transition-colors duration-150 hover:bg-paper-sunk/70"
                >
                  <span className={`grid w-11 shrink-0 justify-items-center rounded-control py-1 ${detail.exam ? 'bg-load-exam/15' : 'bg-brand-50'}`}>
                    <span className="text-[11px] font-bold text-ink-muted uppercase">{day(d.due, tz, 'ccc')}</span>
                    <span className="nums font-display text-lg leading-none font-extrabold text-ink">{day(d.due, tz, 'd')}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{[detail.course?.code, detail.title].filter(Boolean).join(' · ')}</span>
                    {/* An exam's title already says what it is; its line says what it needs instead. */}
                    {note ? (
                      <span className="block text-sm font-semibold text-brand-800">{note}</span>
                    ) : (
                      <span className="block truncate text-sm text-ink-muted">{detail.typeLabel}</span>
                    )}
                  </span>
                  <span className="nums shrink-0 text-sm text-ink-muted">{d.daysLeft === 1 ? 'Tomorrow' : `In ${d.daysLeft} days`}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {open ? <DueSheet detail={open} input={input} now={now} tz={tz} onClose={() => setOpenKey(null)} /> : null}
    </section>
  );
}
