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
export function DueSummary({ input, schedule, blocks, today, now, tz, emphasized }: { input: PlannerInput; schedule: ScheduleResult | null; blocks: PlanBlock[]; today: ISODate; now: string; tz: string; emphasized: boolean }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const coming = dueWithin(input, today, AHEAD_DAYS);
  const due = coming.filter((d) => d.daysLeft === 0).map((d) => dueDetail(d, input, schedule, now));
  const next = coming.find((d) => d.daysLeft > 0);
  const nextDetail = next ? dueDetail(next, input, schedule, now) : undefined;
  const study = blocks.reduce((sum, b) => sum + hoursBetween(b.start, b.end), 0);
  const open = [...due, ...(nextDetail ? [nextDetail] : [])].find((d) => d.due.key === openKey);

  return (
    // The page's one hero: a clear state first, then one obvious next action when today is clear.
    <section aria-labelledby="due-today-title" className={`h-full rounded-[24px] border border-line bg-paper-raised p-4 sm:p-6 ${emphasized ? 'shadow-[0_1px_2px_rgb(15_16_19/0.05),0_20px_40px_-24px_rgb(15_16_19/0.35)]' : 'shadow-[0_1px_2px_rgb(15_16_19/0.04)]'}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {due.length > 0 ? (
            <span aria-hidden="true" className={`nums grid size-12 shrink-0 place-items-center rounded-full font-display text-2xl font-black text-white bg-brand-700 shadow-[0_6px_14px_-6px_var(--color-brand-700)]`}>
              {due.length}
            </span>
          ) : (
            <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-800">
              <Icon name="check-circle" size={23} />
            </span>
          )}
          <div className="min-w-0">
            <h2 id="due-today-title" className="font-display text-xl font-black tracking-[-0.025em] text-ink sm:text-[28px]">
              {due.length === 0 ? 'Nothing due today' : (<><span className="sr-only">{`${due.length} due today`}</span><span aria-hidden="true">due today</span></>)}
            </h2>
            {due.length === 0 ? (
              <p className="mt-0.5 text-sm text-ink-muted">
                {next ? 'A clear day, with your next deadline ahead.' : 'A clear day, with no deadlines in the next four weeks.'}
              </p>
            ) : null}
          </div>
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
        <div className="mt-4">
          <h3 className="mb-2 text-sm font-extrabold text-ink">Coming up</h3>
          <button type="button" aria-haspopup="dialog" onClick={() => setOpenKey(next.key)} className="group flex min-h-[76px] w-full items-center gap-3 rounded-card border border-brand-100 bg-brand-50/80 p-3 text-left shadow-card transition-[background-color,border-color,box-shadow] hover:border-brand-300 hover:bg-brand-50 hover:shadow-float focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 sm:p-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-paper-raised text-brand-700 shadow-card">
              <Icon name={nextDetail.icon} size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-ink">{[nextDetail.course?.code, nextDetail.title].filter(Boolean).join(' · ')}</span>
              <span className="mt-0.5 block text-xs font-semibold text-brand-800">Next deadline</span>
            </span>
            <span className="shrink-0 text-right">
              <Countdown due={next.due} tone={nextDetail.exam ? 'exam' : 'brand'} size="md" />
              <span className="nums mt-0.5 block text-xs font-semibold text-ink-muted">{dayWord(next.daysLeft)}</span>
            </span>
            <Icon name="arrow-right" size={16} className="shrink-0 text-brand-800 transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>
      ) : null}
      {open ? <DueSheet detail={open} input={input} now={now} tz={tz} onClose={() => setOpenKey(null)} /> : null}
    </section>
  );
}
