import { DateTime } from 'luxon';
import { motion, useReducedMotion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { nowIso, toLocalDate } from '../../lib/format';
import type { DeliverableType, ISODate, PlannerInput } from '../../types';
import { Button, Icon } from '../ui';
import { MARK_STYLE, Marker, TermTimeline } from './TermTimeline';
import { daysFrom, deadlineMarks, examContext, examMarks, nextMark, timelineRuns, undatedExams, type TimelineMark } from './termTimelineModel';

const fmt = (date: ISODate, f: string) => DateTime.fromISO(date, { zone: 'utc' }).toFormat(f, { locale: 'en-US' });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function Chip({ tone = 'plain', children }: { tone?: 'plain' | 'tight' | 'brand' | 'ok'; children: ReactNode }) {
  const cls = tone === 'tight' ? 'bg-tight-bg text-tight' : tone === 'brand' ? 'bg-brand-50 text-brand-800' : tone === 'ok' ? 'bg-ok-bg text-ok' : 'bg-paper-sunk text-ink-soft';
  return <span className={`nums inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${cls}`}>{children}</span>;
}

function Legend({ kinds, context }: { kinds: DeliverableType[]; context?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
      {kinds.map((k) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <svg width="14" height="14" aria-hidden="true"><Marker kind={k} x={7} y={7} size={0.85} /></svg>
          {MARK_STYLE[k].label}
        </span>
      ))}
      {context ? (
        <span className="inline-flex items-center gap-1.5">
          <svg width="14" height="14" aria-hidden="true"><Marker kind="final" x={7} y={7} context /></svg>
          Exam
        </span>
      ) : null}
    </div>
  );
}

/** Date-by-date list: the same information as the timeline, for reading or screen readers. */
function DateList({ marks, today }: { marks: TimelineMark[]; today: ISODate }) {
  const dates = [...new Set(marks.map((m) => m.date))].sort();
  return (
    <ol className="max-h-56 space-y-1 overflow-y-auto pr-1">
      {dates.map((date, i) => {
        const between = i > 0 ? daysFrom(dates[i - 1], date) - 1 : null;
        const past = date < today;
        return (
          <li key={date}>
            {between !== null ? (
              <p className={`nums py-0.5 pl-24 text-[11px] font-semibold ${between <= 1 ? 'text-tight' : 'text-ink-muted'}`}>↕ {plural(between, 'full day')} between</p>
            ) : null}
            <div className={`flex items-start gap-3 ${past ? 'opacity-50' : ''}`}>
              <p className="nums w-20 shrink-0 pt-0.5 text-sm font-semibold text-ink">{fmt(date, 'ccc LLL d')}</p>
              <ul className="min-w-0 flex-1 space-y-0.5">
                {marks.filter((m) => m.date === date).map((m) => (
                  <li key={m.id} className="flex items-center gap-2 text-sm text-ink-soft">
                    <svg width="12" height="12" aria-hidden="true" className="shrink-0"><Marker kind={m.kind} x={6} y={6} size={0.75} context={m.context} /></svg>
                    <span className="min-w-0 truncate"><span className="font-semibold text-ink">{m.code}</span> · {m.title}</span>
                    <span className="ml-auto shrink-0 text-xs text-ink-muted">{m.time ?? 'no time'}</span>
                  </li>
                ))}
              </ul>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function TimelineCard({
  id,
  title,
  chips,
  legend,
  note,
  marks,
  today,
  next,
  noun,
  nameGroup,
  context,
}: {
  id: string;
  title: string;
  chips: ReactNode;
  legend: ReactNode;
  note?: ReactNode;
  marks: TimelineMark[];
  today: ISODate;
  next: TimelineMark | null;
  noun: string;
  nameGroup: (marks: TimelineMark[]) => string;
  context?: TimelineMark[];
}) {
  const [view, setView] = useState<'line' | 'list'>('line');
  const still = useReducedMotion() ?? false;
  return (
    <motion.section
      aria-labelledby={id}
      initial={still ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="rounded-panel border border-line bg-paper-raised p-4 shadow-card transition-shadow hover:shadow-[0_10px_30px_-14px_rgb(15_16_19/0.25)] sm:px-6 sm:py-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 id={id} className="mr-1 font-display text-lg font-extrabold text-ink">{title}</h2>
          {chips}
        </div>
        <div className="flex items-center gap-3">
          <div className="lg:hidden">{legend}</div>
          <div role="group" aria-label="Show as" className="flex rounded-full bg-paper-sunk p-0.5 text-xs font-semibold">
            {(['line', 'list'] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`rounded-full px-2.5 py-1 transition-colors ${view === v ? 'bg-paper-raised text-ink shadow-sm' : 'text-ink-muted hover:text-ink'}`}>
                {v === 'line' ? 'Timeline' : 'List'}
              </button>
            ))}
          </div>
        </div>
      </div>
      {note}
      <div className="relative mt-2.5 rounded-card bg-[linear-gradient(180deg,var(--color-brand-50)_0%,transparent_70%)] px-2 pt-1 pb-1">
        {view === 'line' ? <div className="absolute top-2.5 right-3 z-[1] hidden lg:block">{legend}</div> : null}
        {view === 'line' ? <TermTimeline marks={marks} today={today} next={next} noun={noun} nameGroup={nameGroup} context={context} /> : <DateList marks={[...marks, ...(context ?? [])]} today={today} />}
      </div>
    </motion.section>
  );
}

function sameDayClashes(marks: TimelineMark[]) {
  const byDate = new Map<ISODate, TimelineMark[]>();
  for (const m of marks) byDate.set(m.date, [...(byDate.get(m.date) ?? []), m]);
  return [...byDate].filter(([, ms]) => ms.some((a, i) => ms.slice(i + 1).some((b) => a.code !== b.code && (!a.time || !b.time || a.time === b.time))));
}

function UndatedExamDates({ exams, onSetDate }: { exams: ReturnType<typeof undatedExams>; onSetDate: (id: string, date: string, time: string) => void }) {
  if (exams.length === 0) return null;
  return (
    <section aria-label="Exam dates to add" className="rounded-panel border border-dashed border-line-strong bg-paper-raised p-4 shadow-card sm:px-6">
      <h2 className="font-display text-lg font-extrabold text-ink">Exam dates to add</h2>
      <p className="mt-1 text-sm text-ink-muted">Enter the date when your course publishes its exam schedule.</p>
      <ul className="mt-3 grid gap-2 md:grid-cols-2">
        {exams.map((exam) => (
          <li key={exam.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-paper-sunk/50 p-3">
            <div className="min-w-0 flex-1 basis-44">
              <p className="text-xs font-extrabold text-ink-muted">{exam.code} · {exam.kind === 'final' ? 'Final exam' : 'Midterm'}</p>
              <p className="text-sm font-semibold break-words text-ink">{exam.title}</p>
            </div>
            <form className="flex min-w-0 flex-wrap items-center gap-2" onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              onSetDate(exam.id, String(form.get('examDate') ?? ''), String(form.get('examTime') ?? ''));
            }}>
              <label className="sr-only" htmlFor={`exam-date-${exam.id}`}>Exam date for {exam.code} {exam.title}</label>
              <input id={`exam-date-${exam.id}`} name="examDate" type="date" required className="min-h-10 min-w-0 rounded-control border border-line bg-paper px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-brand-700" />
              <label className="sr-only" htmlFor={`exam-time-${exam.id}`}>Exam start time for {exam.code} {exam.title}</label>
              <input id={`exam-time-${exam.id}`} name="examTime" type="time" defaultValue="09:00" required className="min-h-10 min-w-0 rounded-control border border-line bg-paper px-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-brand-700" />
              <Button type="submit" size="sm" variant="secondary">Save</Button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Midterms and finals on one line, with the full days between each and the countdown to the next. */
export function ExamSpacing({ input, tz, onSetDate }: { input: PlannerInput; tz: string; onSetDate: (id: string, date: string, time: string) => void }) {
  const marks = examMarks(input, tz);
  const tba = undatedExams(input);
  if (marks.length === 0 && tba.length === 0) return null;
  const today = toLocalDate(nowIso(), tz);
  const next = nextMark(marks, today);
  const runs = timelineRuns(marks);
  const tightest = [...runs].sort((a, b) => b.marks.length - a.marks.length || a.span - b.span)[0];
  const clashes = sameDayClashes(marks);
  return (
    <>
    {marks.length > 0 ? <TimelineCard
      id="exam-spacing"
      title="Exam spacing"
      marks={marks}
      today={today}
      next={next}
      noun="exam"
      nameGroup={(ms) => {
        if (ms.length === 1) return ms[0].code;
        const kinds = new Set(ms.map((m) => m.kind));
        return kinds.size === 1 ? plural(ms.length, MARK_STYLE[ms[0].kind].label.toLowerCase()) : `${ms.length} exams`;
      }}
      chips={
        <>
          {next ? <Chip tone="brand">Next: {next.code} {MARK_STYLE[next.kind].label.toLowerCase()} in {plural(daysFrom(today, next.date), 'day')}</Chip> : <Chip>All exams written</Chip>}
          {marks.some((m) => m.date < today) ? <Chip tone="ok">🎉 {plural(marks.filter((m) => m.date < today).length, 'exam')} behind you</Chip> : null}
          {tightest ? <Chip tone="tight">Tightest: {tightest.marks.length} in {tightest.span} days</Chip> : null}
          {tba.length > 0 ? <span title={tba.map((t) => `${t.code} ${t.kind}`).join(', ')}><Chip>{tba.length} date{tba.length === 1 ? '' : 's'} TBA</Chip></span> : null}
        </>
      }
      legend={<Legend kinds={['midterm', 'final']} />}
      note={
        clashes.length > 0 ? (
          <p role="status" className="mt-2 flex items-center gap-2 rounded-control bg-tight-bg px-3 py-1.5 text-sm text-ink">
            <span className="text-tight"><Icon name="alert" size={16} /></span>
            Possible same-day clash: {clashes.map(([d, ms]) => `${fmt(d, 'LLL d')} (${ms.map((m) => m.code).join(', ')})`).join('; ')}
          </p>
        ) : null
      }
    /> : null}
    <UndatedExamDates exams={tba} onSetDate={onSetDate} />
    </>
  );
}

/** Assignments, projects, case reports and quizzes, with exams shown faintly so a deadline beside an exam stands out. */
export function DeadlineClashes({ input, tz }: { input: PlannerInput; tz: string }) {
  const deadlines = deadlineMarks(input, tz);
  if (deadlines.length === 0) return null;
  const exams = examContext(input, tz);
  const today = toLocalDate(nowIso(), tz);
  const next = nextMark(deadlines, today);
  const runs = timelineRuns(deadlines).filter((r) => r.to >= today);
  const nearExam = deadlines.filter((d) => d.date >= today && exams.some((e) => Math.abs(daysFrom(e.date, d.date)) <= 1));
  return (
    <TimelineCard
      id="deadline-clashes"
      title="Deadline clashes"
      marks={deadlines}
      context={exams}
      today={today}
      next={next}
      noun="deadline"
      nameGroup={(ms) => (ms.length === 1 ? ms[0].code : `${ms.length} due`)}
      chips={
        <>
          {next ? <Chip tone="brand">Next: {next.code} in {plural(daysFrom(today, next.date), 'day')}</Chip> : null}
          {runs.length > 0 ? <Chip tone="tight">{plural(runs.length, 'tight stretch').replace('stretchs', 'stretches')} ahead</Chip> : null}
          {deadlines.some((d) => d.done || d.date < today) ? <Chip tone="ok">🎉 {deadlines.filter((d) => d.done || d.date < today).length} done</Chip> : null}
          {nearExam.length > 0 ? <Chip tone="tight">{nearExam.length} next to an exam</Chip> : null}
        </>
      }
      legend={<Legend kinds={['assignment', 'project', 'quiz']} context={exams.length > 0} />}
    />
  );
}
