import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatHours } from '../../lib/format';
import type { ISODate, PlannerInput, ScheduleResult } from '../../types';
import { Icon } from '../ui';
import { thisWeekOverview, type WeekDeadline } from './thisWeekModel';

const TAG: Record<WeekDeadline['kind'], string> = {
  assignment: 'bg-load-due-soft text-load-due-ink', quiz: 'bg-load-due-soft text-load-due-ink',
  exam: 'bg-load-exam-soft text-load-exam-ink', application: 'bg-load-apply-soft text-load-apply-ink',
};

function DeadlineRow({ item, today, tz }: { item: WeekDeadline; today: ISODate; tz: string }) {
  const when = item.pastDue ? 'Past due' : item.date === today ? 'Today' : formatDate(item.date, tz);
  return (
    <li className="flex min-w-0 items-start gap-2.5 border-t border-line py-2.5 first:border-0 first:pt-0 last:pb-0">
      <span className={`mt-0.5 shrink-0 rounded-full px-2 py-1 text-[10px] leading-none font-extrabold ${TAG[item.kind]}`}>{item.label}</span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm leading-snug font-bold text-ink">{item.title}</p>
        {item.detail ? <p className="break-words text-xs leading-snug text-ink-muted">{item.detail}</p> : null}
      </div>
      <span className={`shrink-0 pt-0.5 text-right text-xs font-bold ${item.pastDue ? 'text-over' : 'text-ink-muted'}`}>{when}</span>
    </li>
  );
}

function MiniCount({ label, count }: { label: string; count: number }) {
  return <div className="min-w-0 rounded-control border border-line bg-paper-raised px-2.5 py-2"><p className="nums font-display text-xl leading-none font-extrabold text-ink">{count}</p><p className="mt-1 break-words text-[11px] leading-tight font-semibold text-ink-muted">{label}</p></div>;
}

/** Weekly summary: coursework and internship deadlines are distinct, with the week's commitments below. */
export function ThisWeekOverview({ input, schedule, today, now, tz, emphasized }: { input: PlannerInput; schedule: ScheduleResult | null; today: ISODate; now: string; tz: string; emphasized: boolean }) {
  const overview = useMemo(() => thisWeekOverview(input, schedule, today, now), [input, schedule, today, now]);
  const courseworkShown = overview.coursework.slice(0, 4);
  const applicationsShown = overview.applications.slice(0, 3);
  return (
    <section aria-labelledby="this-week-title" className={`flex h-full flex-col rounded-panel bg-brand-100 p-4 sm:p-5 ${emphasized ? 'border-2 border-brand-700/30 shadow-float' : 'border border-line shadow-card'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="meta text-brand-800">Plan at a glance</p><h2 id="this-week-title" className="mt-0.5 font-display text-xl font-extrabold text-ink sm:text-2xl">This week</h2><p className="text-sm text-ink-muted">{overview.range} · Monday to Sunday</p></div>
        <Link to={`/week?week=${overview.start}`} className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-bold text-brand-800 transition-colors hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">Full week <Icon name="arrow-right" size={15} /></Link>
      </div>
      <div className="mt-3 flex-1 divide-y divide-brand-200/70 rounded-card border border-brand-200 bg-paper-raised/75 px-3.5 sm:px-4">
        <article aria-labelledby="week-coursework-title" className="min-w-0 py-3 first:pt-3 last:pb-3">
          <div className="mb-2 flex items-center justify-between gap-2"><h3 id="week-coursework-title" className="font-display text-base font-extrabold text-ink">Coursework</h3><Link to="/courses" className="inline-flex min-h-10 items-center rounded-full px-2 text-xs font-bold text-brand-800 hover:bg-brand-50 hover:underline focus-visible:outline-2 focus-visible:outline-brand-700">Courses</Link></div>
          <div className="grid grid-cols-3 gap-2"><MiniCount label="Assignments" count={overview.assignments} /><MiniCount label="Quizzes" count={overview.quizzes} /><MiniCount label="Exams" count={overview.exams} /></div>
          {courseworkShown.length > 0 ? <ul aria-label="Coursework due this week" className="mt-3">{courseworkShown.map((item) => <DeadlineRow key={item.id} item={item} today={today} tz={tz} />)}</ul> : <p className="mt-3 rounded-control bg-paper-raised px-3 py-2.5 text-sm text-ink-soft">No coursework deadlines this week.</p>}
          {overview.coursework.length > courseworkShown.length ? <p className="mt-2 text-xs font-semibold text-ink-muted">+{overview.coursework.length - courseworkShown.length} more · open the full week to see all</p> : null}
        </article>
        <article aria-labelledby="week-applications-title" className="min-w-0 py-3 first:pt-3 last:pb-3">
          <div className="mb-2 flex items-center justify-between gap-2"><div className="min-w-0"><p className="meta text-load-apply-ink">Weekly plan</p><h3 id="week-applications-title" className="font-display text-base font-extrabold text-ink">Internship applications</h3></div><Link to="/pipeline" className="inline-flex min-h-10 shrink-0 items-center rounded-full px-2 text-xs font-bold text-brand-800 hover:bg-brand-50 hover:underline focus-visible:outline-2 focus-visible:outline-brand-700">Pipeline</Link></div>
          <p className="nums mb-2 font-display text-3xl leading-none font-extrabold text-ink">{overview.applications.length}<span className="ml-1 text-sm font-semibold text-ink-muted">planned this week</span></p>
          {applicationsShown.length > 0 ? <ul aria-label="Internship applications due this week">{applicationsShown.map((item) => <DeadlineRow key={item.id} item={item} today={today} tz={tz} />)}</ul> : <p className="rounded-control bg-paper-raised px-3 py-2.5 text-sm text-ink-soft">No internship applications due this week.</p>}
          {overview.applications.length > applicationsShown.length ? <p className="mt-2 text-xs font-semibold text-ink-muted">+{overview.applications.length - applicationsShown.length} more in your pipeline</p> : null}
        </article>
      </div>
      <div role="group" aria-label="Classes, shifts and study planned this week" className="mt-auto grid grid-cols-3 gap-2 border-t border-line pt-3">
        <div className="rounded-control bg-paper-sunk px-3 py-2.5"><p className="meta text-ink-muted">Work shifts</p><p className="nums mt-1 font-display text-lg leading-tight font-extrabold text-ink">{overview.shiftCount} · {formatHours(overview.shiftHours)}</p><p className="text-[11px] text-ink-muted">{overview.shiftsConfirmed ? 'Roster includes confirmed shifts' : 'Usual schedule estimate'}</p></div>
        <div className="rounded-control bg-paper-sunk px-3 py-2.5"><p className="meta text-ink-muted">Classes</p><p className="nums mt-1 font-display text-lg leading-tight font-extrabold text-ink">{overview.classCount}</p><p className="text-[11px] text-ink-muted">meetings this week</p></div>
        <div className="rounded-control bg-paper-sunk px-3 py-2.5"><p className="meta text-ink-muted">Study planned</p><p className="nums mt-1 font-display text-lg leading-tight font-extrabold text-ink">{formatHours(overview.studyHours)}</p><p className="text-[11px] text-ink-muted">remaining study blocks</p></div>
      </div>
    </section>
  );
}
