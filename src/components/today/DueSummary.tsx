import { useState } from 'react';
import { formatHours, hoursBetween } from '../../lib/format';
import type { ISODate, PlanBlock, PlannerInput, ScheduleResult } from '../../types';
import { ButtonLink, Icon } from '../ui';
import { DueDayCards } from './DueDayCards';
import { Countdown } from './Countdown';
import { dueDetail } from './dueDetails';
import { dayWord } from './dueGroups';
import { DueSheet } from './DueSheet';
import { dueWithin } from './todayModel';

/** How far ahead to look for the next thing, when nothing is due today. */
const AHEAD_DAYS = 28;

/**
 * Home's first answer: what is due today. Cards for each, or one calm line with the next deadline;
 * today's study is one number that opens Today.
 */
export function DueSummary({ input, schedule, blocks, today, now, tz }: { input: PlannerInput; schedule: ScheduleResult | null; blocks: PlanBlock[]; today: ISODate; now: string; tz: string }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const coming = dueWithin(input, today, AHEAD_DAYS);
  const due = coming.filter((d) => d.daysLeft === 0).map((d) => dueDetail(d, input, schedule, now));
  const next = coming.find((d) => d.daysLeft > 0);
  const nextDetail = next ? dueDetail(next, input, schedule, now) : undefined;
  const study = blocks.reduce((sum, b) => sum + hoursBetween(b.start, b.end), 0);
  const open = [...due, ...(nextDetail ? [nextDetail] : [])].find((d) => d.due.key === openKey);

  return (
    // The page's one hero: a visibly stronger border than any card below it, so the eye lands here first.
    <section aria-labelledby="due-today-title" className="rounded-panel border-2 border-brand-700/25 bg-paper-raised p-4 shadow-card sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {due.length > 0 ? (
            <span aria-hidden="true" className={`nums grid size-12 shrink-0 place-items-center rounded-full font-display text-2xl font-black text-white ${due.some((d) => d.exam) ? 'bg-load-exam' : 'bg-brand-700'}`}>
              {due.length}
            </span>
          ) : null}
          <h2 id="due-today-title" className="font-display text-xl font-black tracking-[-0.025em] text-ink sm:text-[28px]">
            {due.length === 0 ? 'Nothing due today' : (<><span className="sr-only">{`${due.length} due today`}</span><span aria-hidden="true">due today</span></>)}
          </h2>
        </div>
        {study > 0 && input.courses.length > 0 ? (
          <ButtonLink to="/today" size="sm" variant="ghost" className="-mr-2 shrink-0">
            <span className="nums">{formatHours(study)} study</span>
            <Icon name="arrow-right" size={14} className="ml-1 inline" />
          </ButtonLink>
        ) : null}
      </div>
      {due.length > 0 ? (
        <div className="mt-3">
          <DueDayCards details={due} tz={tz} onOpen={setOpenKey} focus />
        </div>
      ) : next && nextDetail ? (
        <button type="button" aria-haspopup="dialog" onClick={() => setOpenKey(next.key)} className="mt-3 flex min-h-14 w-full items-center gap-3 rounded-card bg-brand-50 px-3 text-left transition-colors hover:bg-brand-100">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-paper-raised text-brand-700">
            <Icon name={nextDetail.icon} size={17} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold text-ink">{[nextDetail.course?.code, nextDetail.title].filter(Boolean).join(' · ')}</span>
            <span className="block text-xs text-ink-muted">Next up</span>
          </span>
          <span className="shrink-0 text-right">
            <Countdown due={next.due} tone={nextDetail.exam ? 'exam' : 'brand'} size="md" />
            <span className="nums mt-0.5 block text-xs font-semibold text-ink-muted">{dayWord(next.daysLeft)}</span>
          </span>
        </button>
      ) : null}
      {open ? <DueSheet detail={open} input={input} now={now} tz={tz} onClose={() => setOpenKey(null)} /> : null}
    </section>
  );
}
