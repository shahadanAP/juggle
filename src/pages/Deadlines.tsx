import { useState, type FormEvent } from 'react';
import { DateTime } from 'luxon';
import { useSearchParams } from 'react-router-dom';
import { ExamTimeline } from '../components/deadlines/ExamTimeline';
import { MindMap } from '../components/deadlines/MindMap';
import { WeekBoard } from '../components/deadlines/WeekBoard';
import { boardRows, deadlinesOf, inDays, isAhead, shortDate, undated, type Deadline } from '../components/deadlines/deadlinesModel';
import { PlanGate } from '../components/pipeline/PlanGate';
import { Button, ButtonLink, EmptyState, Icon, PageHeader } from '../components/ui';
import { withDeliverable } from '../components/week/addTaskModel';
import { Sheet } from '../components/week/Sheet';
import { useApp } from '../lib/appState';
import { DEFAULT_TIMEZONE, nowIso, toLocalDate, weekStartOf } from '../lib/format';
import { buildPlanSchedule } from '../lib/engine';
import { rebalance } from '../logic';
import type { UserState } from '../types';

type View = 'weeks' | 'map' | 'exams';
const VIEWS: { id: View; label: string }[] = [
  { id: 'weeks', label: 'Week by week' },
  { id: 'map', label: 'Mind map' },
  { id: 'exams', label: 'Exams' },
];

const chip = (on: boolean) =>
  `min-h-9 rounded-full border px-3.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${on ? 'border-ink bg-ink text-white' : 'border-line bg-paper-raised text-ink-soft hover:border-line-strong hover:text-ink'}`;

function Details({ item, today, onToggleDone, onClose }: { item: Deadline; today: string; onToggleDone: () => void; onClose: () => void }) {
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
          {/* A day already gone is only on its calendar week, not on the seven days from today. */}
          <ButtonLink to={`/week?${item.date < today ? 'from' : 'week'}=${weekStartOf(item.date)}`}>See that week</ButtonLink>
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
  const [params, setParams] = useSearchParams();
  const asked = params.get('view');
  const view: View = asked === 'map' || asked === 'exams' ? asked : 'weeks';
  const setView = (v: View) => setParams(v === 'weeks' ? {} : { view: v }, { replace: true });
  const [courseId, setCourseId] = useState('all');
  const [showPast, setShowPast] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const all = deadlinesOf(input, tz, today);
  const mine = courseId === 'all' ? all : all.filter((d) => d.courseId === courseId);
  const ahead = mine.filter(isAhead);
  const past = mine.length - ahead.length;
  const shown = showPast ? mine : ahead;
  const tba = undated(input).filter((d) => !d.exam && (courseId === 'all' || input.courses.find((c) => c.id === courseId)?.code === d.code));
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

  function saveUndatedDate(id: string, date: string) {
    if (!date) return;
    const course = input.courses.find((c) => c.deliverables.some((d) => d.id === id));
    const found = course?.deliverables.find((d) => d.id === id);
    const localDue = DateTime.fromISO(`${date}T23:59`, { zone: tz });
    if (!course || !found || !localDue.isValid) return;
    const deliverable = { ...found, due: localDue.toUTC().toISO(), status: 'scheduled' as const };
    const now = nowIso();
    const schedule = state.schedule ?? buildPlanSchedule(input, { from: now });
    const { input: next, result } = rebalance(withDeliverable(input, course.id, deliverable), schedule, { type: 'edit_deliverable', deliverable }, now);
    updateState((s) => ({ ...s, input: next, schedule: result.schedule }));
  }

  return (
    <div>
      <PageHeader kicker="Deadlines" title="Every deadline, at a glance" className="mb-4" />
      {all.length === 0 && view !== 'exams' && tba.length === 0 && undated(input).length === 0 ? (
        <EmptyState title="No dated deadlines yet" description="Add a course outline, or a task with a date, to see it here." />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label="View" className="flex rounded-full bg-paper-sunk p-1">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => setView(v.id)} className={`min-h-9 rounded-full px-4 text-sm font-bold transition-colors ${view === v.id ? 'bg-ink text-white shadow-card' : 'text-ink-soft hover:text-ink'}`}>
                  {v.label}
                </button>
              ))}
            </div>
            {past > 0 && view !== 'exams' ? (
              <button type="button" aria-pressed={showPast} onClick={() => setShowPast(!showPast)} className={chip(showPast)}>
                {showPast ? 'Hide' : 'Show'} past and done ({past})
              </button>
            ) : null}
          </div>

          {view === 'exams' ? (
            <ExamTimeline state={state} />
          ) : (
          <>
          <div role="group" aria-label="Course" className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={courseId === 'all'} onClick={() => setCourseId('all')} className={chip(courseId === 'all')}>All courses</button>
            {input.courses.map((c) => (
              <button key={c.id} type="button" aria-pressed={courseId === c.id} onClick={() => setCourseId(c.id)} className={chip(courseId === c.id)}>{c.code}</button>
            ))}
          </div>

          <p className="text-xs font-semibold text-ink-muted">Each weekday has its own color. The dots and matching cards show what is due that day.</p>

          {shown.length === 0 ? (
            <EmptyState icon="check-circle" title="Nothing left to hand in" description="Show past and done to look back at the term." />
          ) : view === 'weeks' ? (
            <WeekBoard rows={boardRows(input, shown, today, tz, showPast)} today={today} onOpen={setOpenId} />
          ) : (
            <section aria-label="Mind map" className="rounded-panel border border-line bg-paper-raised p-3 shadow-card sm:p-4">
              <MindMap input={input} items={shown} courseId={courseId} today={today} tz={tz} onOpen={setOpenId} />
            </section>
          )}
          </>
          )}
        </div>
      )}
      {tba.length > 0 && view !== 'exams' ? (
        <section aria-label="Date to be announced" className="mt-5 rounded-card border border-dashed border-line-strong p-4">
          <h2 className="font-display text-lg font-extrabold text-ink">Date to be announced</h2>
          <p className="mt-1 text-sm text-ink-muted">Add dates here when your course posts them. The study plan will update too.</p>
          <ul className="mt-3 grid gap-2 md:grid-cols-2">
            {tba.map((d) => (
              <li key={d.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-paper-raised p-3">
                <div className="min-w-0 flex-1 basis-44">
                  <p className="text-xs font-extrabold text-ink-muted">{d.code}{d.exam ? ' · Final exam' : ''}</p>
                  <p className="text-sm font-semibold break-words text-ink">{d.title}</p>
                </div>
                <form
                  className="flex min-w-0 items-center gap-2"
                  onSubmit={(event: FormEvent<HTMLFormElement>) => {
                    event.preventDefault();
                    const date = String(new FormData(event.currentTarget).get('dueDate') ?? '');
                    saveUndatedDate(d.id, date);
                  }}
                >
                  <label className="sr-only" htmlFor={`due-date-${d.id}`}>Due date for {d.code} {d.title}</label>
                  <input id={`due-date-${d.id}`} name="dueDate" type="date" required className="min-h-10 min-w-0 rounded-control border border-line bg-paper px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-brand-700" />
                  <Button type="submit" size="sm" variant="secondary">Save</Button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {open ? <Details today={today} item={open} onToggleDone={() => toggleDone(open)} onClose={() => setOpenId(null)} /> : null}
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
