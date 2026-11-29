import { useState } from 'react';
import { MindMap } from '../components/deadlines/MindMap';
import { WeekBoard } from '../components/deadlines/WeekBoard';
import { boardRows, deadlinesOf, examCount, inDays, isAhead, shortDate, undated, type Deadline } from '../components/deadlines/deadlinesModel';
import { PlanGate } from '../components/pipeline/PlanGate';
import { Button, ButtonLink, EmptyState, Icon, PageHeader } from '../components/ui';
import { withDeliverable } from '../components/week/addTaskModel';
import { Sheet } from '../components/week/Sheet';
import { useApp } from '../lib/appState';
import { DEFAULT_TIMEZONE, nowIso, toLocalDate, weekStartOf } from '../lib/format';
import { buildPlanSchedule } from '../lib/engine';
import { rebalance } from '../logic';
import type { UserState } from '../types';

type View = 'weeks' | 'map';
const VIEWS: { id: View; label: string }[] = [
  { id: 'weeks', label: 'Week by week' },
  { id: 'map', label: 'Mind map' },
];

const chip = (on: boolean) =>
  `min-h-9 rounded-full border px-3.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${on ? 'border-brand-700 bg-brand-700 text-white' : 'border-line bg-paper-raised text-ink-soft hover:border-brand-300 hover:text-ink'}`;

function Stat({ label, value, detail, strong }: { label: string; value: string; detail: string; strong?: boolean }) {
  return (
    <div className={`rounded-card p-4 ${strong ? 'on-brand bg-brand-700 text-white' : 'bg-brand-50'}`}>
      <p className={`meta ${strong ? 'text-brand-100' : 'text-brand-800'}`}>{label}</p>
      <p className={`nums mt-1 font-display text-2xl leading-tight font-extrabold ${strong ? '' : 'text-ink'}`}>{value}</p>
      <p className={`mt-1 truncate text-sm ${strong ? 'text-brand-100' : 'text-ink-muted'}`}>{detail}</p>
    </div>
  );
}

function Details({ item, onToggleDone, onClose }: { item: Deadline; onToggleDone: () => void; onClose: () => void }) {
  const facts = [
    ['Due', `${shortDate(item.date, 'cccc, LLL d')}${item.time ? `, ${item.time}` : ''}`],
    ['When', item.done ? 'Marked done' : inDays(item.daysLeft)],
    ['Type', item.typeLabel],
    ['Worth', item.weightPct ? `${item.weightPct}% of the grade` : 'Not given'],
  ];
  return (
    <Sheet
      title={item.title}
      description={`${item.code} · ${item.courseName}`}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onToggleDone} icon={<Icon name="check" size={15} />}>{item.done ? 'Mark not done' : 'Mark done'}</Button>
          <ButtonLink to={`/week?week=${weekStartOf(item.date)}`}>See that week</ButtonLink>
        </div>
      }
    >
      <dl className="grid grid-cols-2 gap-2">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-control bg-paper-sunk p-3">
            <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
            <dd className="nums mt-0.5 font-bold break-words text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}

function DeadlineViews({ state }: { state: UserState }) {
  const { input } = state;
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const today = toLocalDate(nowIso(), tz);
  const [view, setView] = useState<View>('weeks');
  const [courseId, setCourseId] = useState('all');
  const [showPast, setShowPast] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const all = deadlinesOf(input, tz, today);
  const mine = courseId === 'all' ? all : all.filter((d) => d.courseId === courseId);
  const ahead = mine.filter(isAhead);
  const past = mine.length - ahead.length;
  const shown = showPast ? mine : ahead;
  const next = ahead[0];
  const week = ahead.filter((d) => d.daysLeft < 7);
  const exams = ahead.filter((d) => d.exam);
  const tba = undated(input).filter((d) => courseId === 'all' || input.courses.find((c) => c.id === courseId)?.code === d.code);
  const open = all.find((d) => d.id === openId);
  const { updateState } = useApp();

  /** Done work needs no more study time, so the plan is worked out again around it. */
  function toggleDone(item: Deadline) {
    const now = nowIso();
    const found = input.courses.find((c) => c.id === item.courseId)?.deliverables.find((d) => d.id === item.id);
    if (!found) return;
    const deliverable = { ...found, status: item.done ? ('scheduled' as const) : ('done' as const) };
    const schedule = state.schedule ?? buildPlanSchedule(input, { from: now });
    const { input: next, result } = rebalance(withDeliverable(input, item.courseId, deliverable), schedule, { type: 'edit_deliverable', deliverable }, now);
    updateState((s) => ({ ...s, input: next, schedule: result.schedule }));
    setOpenId(null);
  }

  return (
    <div>
      <PageHeader kicker="Deadlines" title="Every deadline, at a glance" className="mb-4" />
      {all.length === 0 ? (
        <EmptyState title="No dated deadlines yet" description="Add a course outline, or a task with a date, to see it here." />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat strong label="Next up" value={next ? inDays(next.daysLeft) : 'All clear'} detail={next ? `${next.code} · ${next.title}` : 'Nothing left to hand in'} />
            <Stat label="Next 7 days" value={`${week.length} due`} detail={week.length ? week.map((d) => d.code).filter((code, i, codes) => codes.indexOf(code) === i).join(', ') : 'A clear week'} />
            <Stat label="Still ahead" value={`${ahead.length} left`} detail={exams.length ? `Including ${examCount(exams.length)}` : tba.some((d) => d.exam) ? 'Plus an exam with no date yet' : 'No exams left'} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label="View" className="flex rounded-full bg-paper-sunk p-1">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => setView(v.id)} className={`min-h-9 rounded-full px-4 text-sm font-bold transition-colors ${view === v.id ? 'bg-brand-700 text-white shadow-card' : 'text-ink-soft hover:text-ink'}`}>
                  {v.label}
                </button>
              ))}
            </div>
            {past > 0 ? (
              <button type="button" aria-pressed={showPast} onClick={() => setShowPast(!showPast)} className={chip(showPast)}>
                {showPast ? 'Hide' : 'Show'} past and done ({past})
              </button>
            ) : null}
          </div>

          <div role="group" aria-label="Course" className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={courseId === 'all'} onClick={() => setCourseId('all')} className={chip(courseId === 'all')}>All courses</button>
            {input.courses.map((c) => (
              <button key={c.id} type="button" aria-pressed={courseId === c.id} onClick={() => setCourseId(c.id)} className={chip(courseId === c.id)}>{c.code}</button>
            ))}
          </div>

          <ul aria-label="Colour key" className="flex flex-wrap gap-4 text-xs font-bold text-ink-soft">
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-[3px] bg-load-exam" />Exams</li>
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-[3px] bg-load-due" />Assignments, cases, projects and quizzes</li>
          </ul>

          {shown.length === 0 ? (
            <EmptyState icon="check-circle" title="Nothing left to hand in" description="Show past and done to look back at the term." />
          ) : view === 'weeks' ? (
            <WeekBoard rows={boardRows(input, shown, today, tz, showPast)} today={today} onOpen={setOpenId} />
          ) : (
            <section aria-label="Mind map" className="rounded-panel border border-line bg-paper-raised p-3 shadow-card sm:p-4">
              <MindMap input={input} items={shown} courseId={courseId} today={today} tz={tz} onOpen={setOpenId} />
            </section>
          )}

          {tba.length > 0 ? (
            <section aria-label="Date to be announced" className="rounded-card border border-dashed border-line-strong p-4">
              <h2 className="meta text-ink-muted">Date to be announced</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {tba.map((d) => (
                  <li key={d.id} className="rounded-full bg-paper-sunk px-3 py-1 text-sm font-semibold text-ink-soft">{d.code} · {d.title}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
      {open ? <Details item={open} onToggleDone={() => toggleDone(open)} onClose={() => setOpenId(null)} /> : null}
    </div>
  );
}

/** `/deadlines`: every course deadline, week by week or as a mind map by course. */
export function Deadlines() {
  return (
    <PlanGate title="Deadlines" icon="calendar" noPlanText="Build a plan to see your deadlines." loadingLabel="Loading deadlines…">
      {(state) => <DeadlineViews state={state} />}
    </PlanGate>
  );
}
