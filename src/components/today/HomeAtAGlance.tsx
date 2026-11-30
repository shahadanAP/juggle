import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { recruitingDone, replan, withRecruitingDone, withRecruitingOpen } from '../../logic';
import { gradeOutlook, targetLetterFor } from '../../logic/gradePlan';
import { DEFAULT_TIMEZONE, formatDate, nowIso, toLocalDate } from '../../lib/format';
import type { PlannerInput, ScheduleResult, WeekLoad } from '../../types';
import { homeOverview } from './homeOverviewModel';
import { thisWeekOverview } from './thisWeekModel';
import { useNow } from './useNow';

function termLabel(start: string): string {
  const raw = Number(start.slice(5, 7));
  // A term starting in the last days of August is Fall (UCalgary's Fall 2026 starts Aug 31).
  const month = raw === 8 && Number(start.slice(8, 10)) >= 20 ? 9 : raw;
  const season = month >= 1 && month <= 4 ? 'Winter' : month >= 5 && month <= 8 ? 'Summer' : 'Fall';
  return `${season} ${start.slice(0, 4)}`;
}

/** A course tile: a ring of the mark so far against its own target, and one chip that says where it stands. */
function CourseTile({ course, input }: { course: PlannerInput['courses'][number]; input: PlannerInput }) {
  const average = gradeOutlook(course, input.grades, 0).currentPct;
  const target = targetLetterFor(input, course);
  const amount = average === null ? 0 : Math.max(0, Math.min(100, average));
  const on = average !== null && average >= target.min;
  const gap = average === null ? 0 : Math.ceil(target.min - average);
  // The app's own two colours: indigo when on track, its yellow when under (the chip says which in words).
  const stroke = average === null ? 'var(--color-line-strong)' : on ? 'var(--color-brand-600)' : 'var(--color-highlight)';
  const chip = average === null ? 'bg-paper-sunk text-ink-soft' : on ? 'bg-brand-50 text-brand-800' : 'bg-highlight-soft text-ink';
  const label = average === null ? `Aiming for ${target.letter}` : on ? `On track · ${target.letter}` : `${gap} pt${gap === 1 ? '' : 's'} under ${target.letter}`;
  const R = 30;
  const C = 2 * Math.PI * R;
  return (
    <li>
      <Link
        to="/courses"
        className="group flex h-full flex-col items-center rounded-[20px] px-3 pt-4 pb-3.5 text-center transition-[background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-brand-50/70 focus-visible:outline-2 focus-visible:outline-brand-700"
      >
        <span className="relative size-[76px]" aria-hidden="true">
          <svg viewBox="0 0 76 76" className="size-full -rotate-90">
            <circle cx="38" cy="38" r={R} fill="none" stroke="var(--color-paper-sunk)" strokeWidth="7" />
            <circle cx="38" cy="38" r={R} fill="none" stroke={stroke} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(amount / 100) * C} ${C}`} className="transition-[stroke-dasharray] duration-700" />
          </svg>
          <span className="absolute inset-0 grid place-items-center">
            <span className="nums font-display text-xl leading-none font-extrabold text-ink">
              {average === null ? '–' : Math.round(average)}
              {average === null ? null : <span className="text-[11px] font-bold text-ink-muted">%</span>}
            </span>
          </span>
        </span>
        <span className="mt-2.5 block w-full truncate text-[15px] font-semibold text-ink">{course.code}</span>
        {course.name !== course.code ? <span className="block w-full truncate text-xs text-ink-muted">{course.name}</span> : null}
        <span className={`nums mt-2 inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${chip}`}>{label}</span>
      </Link>
    </li>
  );
}

/** One number in the week row. The one that needs attention (past due / due today) fills with the theme colour. */
function Stat({ label, value, dot, cue, sub }: { label: string; value: string; dot?: string; cue?: string; sub?: string }) {
  const hot = Boolean(cue);
  return (
    <li
      className={`min-w-0 rounded-[18px] px-4 py-3.5 transition-transform duration-200 hover:-translate-y-0.5 ${
        hot ? 'bg-brand-700 text-white shadow-[0_14px_28px_-16px_var(--color-brand-700)]' : 'bg-paper-raised shadow-[0_1px_2px_rgb(15_16_19/0.05)]'
      }`}
    >
      <p className={`flex items-center gap-1.5 text-[12px] font-semibold ${hot ? 'text-brand-100' : 'text-ink-muted'}`}>
        {dot ? <span aria-hidden="true" className={`size-2 rounded-full ${hot ? 'bg-highlight' : dot}`} /> : null}
        {label}
      </p>
      <p className={`nums mt-1 font-display text-[32px] leading-none font-extrabold tracking-tight ${hot ? 'text-white' : 'text-ink'}`}>{value}</p>
      <p className={`mt-1 truncate text-xs ${hot ? 'font-semibold text-highlight' : 'text-ink-muted'}`}>{cue ?? sub ?? 'this week'}</p>
    </li>
  );
}

/**
 * Home below Today: this week in one row of numbers, then each course as a ring against its own
 * target, and applications as one progress line. Colours mean the same as everywhere else: deadline
 * magenta, exam pink, applications green; green/amber on a course means on/under target.
 */
export function HomeAtAGlance({ input, schedule, weeks }: { input: PlannerInput; schedule: ScheduleResult | null; weeks: WeekLoad[] }) {
  const now = useNow();
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const today = toLocalDate(now, tz);
  // Both read the whole plan: recompute when it changes, or when the day (overview reads today's
  // date itself) or the minute moves on.
  const overview = useMemo(() => homeOverview(input, schedule, weeks), [input, schedule, weeks, today]);
  const weekly = useMemo(() => thisWeekOverview(input, schedule, today, now), [input, schedule, today, now]);
  const focusRank = { exam: 0, assignment: 1, quiz: 2, application: 3 } as const;
  const focusItem = [...weekly.coursework, ...weekly.applications].sort((a, b) => a.date.localeCompare(b.date) || focusRank[a.kind] - focusRank[b.kind])[0];
  const cueFor = (kind: keyof typeof focusRank) =>
    focusItem?.kind === kind ? (focusItem.pastDue ? `Past due · ${formatDate(focusItem.date, tz, { weekday: false })}` : focusItem.date === today ? 'Due today' : undefined) : undefined;
  const submitted = input.applications.filter((a) => a.stage !== 'researching' || a.submittedAt).length;
  const total = input.applications.length;
  const progress = total > 0 ? Math.round((submitted / total) * 100) : 0;
  const goal = input.goals.find((g) => g.type === 'career' && /application/i.test(`${g.title} ${g.target}`));

  return (
    <section
      aria-labelledby="glance-title"
      className="mt-8 space-y-3 rounded-[30px] bg-[linear-gradient(150deg,var(--color-wash-1)_0%,var(--color-wash-2)_45%,var(--color-wash-3)_100%)] p-3 shadow-[inset_0_1px_0_var(--color-wash-edge)] sm:p-4"
    >
      <div className="flex items-end justify-between gap-2 px-2 pt-1">
        <h2 id="glance-title" className="font-display text-xl font-extrabold tracking-tight text-ink">
          {termLabel(input.semesterStart)} <span className="text-brand-700/70">at a glance</span>
        </h2>
        <p className="text-xs font-semibold text-brand-800/70">This week · {weekly.range}</p>
      </div>

      {/* This week, in one row of numbers */}
      <ul aria-label="This week" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Stat label="Assignments" value={String(weekly.assignments)} dot="bg-load-due" cue={cueFor('assignment')} />
        <Stat label="Quizzes" value={String(weekly.quizzes)} dot="bg-load-due" cue={cueFor('quiz')} />
        <Stat label="Exams" value={String(weekly.exams)} dot="bg-load-exam" cue={cueFor('exam')} />
        <Stat label="Applications" value={String(weekly.applications.length)} dot="bg-load-apply" cue={cueFor('application')} />
        <Stat label="Est. GPA" value={overview.gpaEstimate === null ? '–' : overview.gpaEstimate.toFixed(2)} sub="from marks so far" />
      </ul>

      {/* Courses: one even row of tiles */}
      <article aria-labelledby="course-glance-title" className="rounded-[22px] bg-paper-raised p-3 shadow-[0_1px_2px_rgb(15_16_19/0.05)] sm:p-4">
        <div className="flex items-center justify-between px-2">
          <h3 id="course-glance-title" className="text-[15px] font-semibold text-ink">Your courses</h3>
          <Link to="/courses" className="text-sm font-semibold text-brand-700 hover:underline">
            Marks &amp; targets <span aria-hidden="true">›</span>
          </Link>
        </div>
        {input.courses.length === 0 ? (
          <p className="p-3 text-sm text-ink-muted">Add courses and marks to see where each one stands.</p>
        ) : (
          <ul aria-label="Current course averages" className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-3 lg:[grid-template-columns:repeat(auto-fit,minmax(140px,1fr))]">
            {input.courses.map((course) => (
              <CourseTile key={course.id} course={course} input={input} />
            ))}
          </ul>
        )}
      </article>

      <ApplicationsBand input={input} schedule={schedule} submitted={submitted} total={total} progress={progress} goal={goal ? `Goal: ${goal.target}, by ${formatDate(goal.endDate, tz)}` : total > 0 ? `${total - submitted} still to send` : 'Add one to start tracking'} today={today} />
    </section>
  );
}

/**
 * Applications as one indigo band: how many are sent, against the goal. "Got an offer?" ends
 * recruiting: no more application prep or recruiting time is planned (the board stays as it is),
 * and the band turns into a quiet celebration with a way to start again.
 */
function ApplicationsBand({ input, schedule, submitted, total, progress, goal, today }: { input: PlannerInput; schedule: ScheduleResult | null; submitted: number; total: number; progress: number; goal: string; today: string }) {
  const { updateState } = useApp();
  const done = recruitingDone(input);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const apply = (next: PlannerInput) =>
    updateState((st) => ({ ...st, input: next, schedule: st.schedule ?? schedule ? replan(next, (st.schedule ?? schedule)!, nowIso()) : null }));
  const band = 'on-brand relative overflow-hidden rounded-[22px] bg-brand-700 px-5 py-4 text-white shadow-[0_16px_32px_-20px_var(--color-brand-700)]';

  if (done) {
    return (
      <section aria-labelledby="applications-glance-title" className={band}>
        <span aria-hidden="true" className="pointer-events-none absolute -top-10 -right-6 size-28 rounded-full bg-highlight/90" />
        <div className="relative flex flex-wrap items-center gap-x-5 gap-y-2 pr-20">
          <span aria-hidden="true" className="text-3xl">🎉</span>
          <div className="min-w-0 flex-1">
            <h3 id="applications-glance-title" className="font-display text-xl font-extrabold tracking-tight">Internship secured{done.note ? ` · ${done.note}` : ''}</h3>
            <p className="text-sm text-brand-100">Done applying since {formatDate(done.doneAt, input.profile.timezone)}. No more application or recruiting time is planned.</p>
          </div>
          <button type="button" onClick={() => apply(withRecruitingOpen(input))} className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-white/25">
            Start applying again
          </button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="applications-glance-title" className={band}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link to="/pipeline" className="flex items-baseline gap-2 focus-visible:outline-2 focus-visible:outline-highlight">
          <span className="nums font-display text-[34px] leading-none font-extrabold tracking-tight text-white">{submitted}</span>
          {total > 0 ? <span className="nums text-lg font-bold text-brand-200">/ {total}</span> : null}
        </Link>
        <span className="min-w-0">
          <span id="applications-glance-title" className="flex items-center gap-1.5 text-[15px] font-semibold text-white">
            <span aria-hidden="true" className="size-2 rounded-full bg-highlight" />
            Applications submitted
          </span>
          <span className="block text-xs text-brand-100">{goal}</span>
        </span>
        <span className="min-w-40 flex-1" role="img" aria-label={`${submitted} of ${total} applications submitted`}>
          <span className="block h-2.5 overflow-hidden rounded-full bg-white/20">
            <span className="block h-full rounded-full bg-highlight transition-[width] duration-700" style={{ width: `${progress}%` }} />
          </span>
          <span className="nums mt-1 block text-right text-[11px] font-semibold text-brand-100">{progress}%</span>
        </span>
        <span className="flex items-center gap-2">
          {asking ? null : (
            <button type="button" onClick={() => setAsking(true)} className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-white/25">
              Got an offer?
            </button>
          )}
          <Link to="/pipeline" className="rounded-full bg-white px-3.5 py-1.5 text-sm font-bold text-brand-800 transition-transform hover:translate-x-0.5">
            Open board <span aria-hidden="true">›</span>
          </Link>
        </span>
      </div>
      {asking ? (
        <form
          className="mt-4 flex flex-wrap items-end gap-2 rounded-[16px] bg-white/10 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            apply(withRecruitingDone(input, today, note));
            setAsking(false);
          }}
        >
          <label className="min-w-52 flex-1 text-xs font-semibold text-brand-100">
            Congrats! Where? <span className="font-normal">(optional)</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              autoComplete="off"
              placeholder="e.g. RBC summer analyst"
              className="mt-1 block h-10 w-full rounded-[10px] bg-white px-3 text-sm font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-muted focus-visible:ring-2 focus-visible:ring-highlight"
            />
          </label>
          <button type="submit" className="h-10 rounded-full bg-highlight px-4 text-sm font-bold text-ink">I&apos;m done applying</button>
          <button type="button" onClick={() => setAsking(false)} className="h-10 rounded-full px-3 text-sm font-semibold text-brand-100 hover:text-white">
            Not yet
          </button>
          <p className="w-full text-xs text-brand-100">Juggle stops planning application and recruiting time from today. Your board stays as it is, and you can start again any time.</p>
        </form>
      ) : null}
    </section>
  );
}
