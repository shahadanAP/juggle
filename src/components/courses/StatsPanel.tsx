import { useMemo, useState } from 'react';
import { projectByCourse, projectCapacity, projectSemester, termAdherence, termIsOver } from '../../logic';
import { classHoursInWeek } from '../../logic/classes';
import { countedShare } from '../../logic/progress';
import { termWeeks } from '../../logic/time';
import { DEFAULT_TIMEZONE, formatHours, formatPercent, toLocalDate } from '../../lib/format';
import type { PlannerInput, ScheduleResult } from '../../types';
import { EmptyState, Icon, type IconName } from '../ui';
import { DayStrip } from './DayStrip';

type Slice = { key: string; label: string; hours: number; icon: IconName };
type AssessmentKey = 'assignment' | 'quiz' | 'midterm' | 'final';
const ASSESSMENTS: { key: AssessmentKey; label: string; color: string }[] = [
  { key: 'assignment', label: 'Assignments & projects', color: 'bg-load-due' },
  { key: 'quiz', label: 'Quizzes', color: 'bg-load-due/60' },
  { key: 'midterm', label: 'Midterms', color: 'bg-load-exam/60' },
  { key: 'final', label: 'Final exams', color: 'bg-load-exam' },
];

// A single sequential ramp, darkest = biggest, so the same step always means the same rank whether
// there are 2 slices or 6 — nothing flattens into one leftover gray past the third.
const RAMP = ['bg-brand-800', 'bg-brand-600', 'bg-brand-500', 'bg-brand-300', 'bg-brand-200', 'bg-line-strong'];
const toneFor = (rank: number) => RAMP[Math.min(rank, RAMP.length - 1)];

/** Thin segmented bar: one whole split into parts, read beside the list of figures that names them —
 * so the bar shows the shape at a glance and the numbers sit right next to it, not inside it. */
function SegmentedBar({ slices, total }: { slices: Slice[]; total: number }) {
  if (total <= 0) return null;
  return (
    <div aria-hidden="true" className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full">
      {slices.map((s, i) =>
        s.hours > 0 ? <span key={s.key} className={`h-full ${toneFor(i)}`} style={{ width: `${(s.hours / total) * 100}%` }} /> : null,
      )}
    </div>
  );
}

function SliceRow({ s, total, rank }: { s: Slice; total: number; rank: number }) {
  const tone = toneFor(rank);
  return (
    <li className="flex items-center gap-2.5 py-1 text-sm">
      <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${tone}`} />
      <Icon name={s.icon} size={14} className="shrink-0 text-ink-muted" />
      <span className="min-w-0 flex-1 truncate text-ink-soft">{s.label}</span>
      <span className="nums shrink-0 font-semibold text-ink">{formatHours(s.hours)}</span>
      {total > 0 ? <span className="nums w-10 shrink-0 text-right text-xs text-ink-muted">{formatPercent(s.hours / total)}</span> : null}
    </li>
  );
}

type CourseActual = { elapsedPrep: number; elapsedUpkeep: number; countedPrep: number; countedUpkeep: number };

/** Past scheduled hours, paired with the plan's check-in/review answers; this is not stopwatch time. */
function actualByCourse(input: PlannerInput, schedule: ScheduleResult | null, now: string): Map<string, CourseActual> {
  const result = new Map<string, CourseActual>();
  for (const course of input.courses) result.set(course.id, { elapsedPrep: 0, elapsedUpkeep: 0, countedPrep: 0, countedUpkeep: 0 });
  if (!schedule) return result;
  const nowMs = Date.parse(now);
  const deliverableCourse = new Map(input.courses.flatMap((course) => course.deliverables.map((item) => [item.id, course.id] as const)));
  for (const block of schedule.blocks) {
    let courseId: string | undefined;
    let category: 'prep' | 'upkeep' | undefined;
    if (block.taskId.startsWith('prep:')) {
      courseId = deliverableCourse.get(block.taskId.slice('prep:'.length));
      category = 'prep';
    } else if (block.taskId.startsWith('upkeep:')) {
      courseId = input.courses.find((course) => block.taskId.startsWith(`upkeep:${course.id}:`))?.id;
      category = 'upkeep';
    }
    const entry = courseId ? result.get(courseId) : undefined;
    if (!entry || !category) continue;
    const start = Date.parse(block.start);
    const end = Date.parse(block.end);
    const elapsed = Math.max(0, Math.min(end, nowMs) - start) / 3_600_000;
    if (elapsed <= 0) continue;
    if (category === 'prep') {
      entry.elapsedPrep += elapsed;
      entry.countedPrep += elapsed * countedShare(input, block, nowMs);
    } else {
      entry.elapsedUpkeep += elapsed;
      entry.countedUpkeep += elapsed * countedShare(input, block, nowMs);
    }
  }
  return result;
}

function CourseProgressBar({ label, planned, elapsed, counted, color }: { label: string; planned: number; elapsed: number; counted: number; color: string }) {
  const doneWidth = elapsed > 0 ? Math.min(100, (counted / elapsed) * 100) : 0;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-semibold text-ink">{label}</p>
        <p className="nums text-xs text-ink-soft">{formatHours(planned)} planned</p>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-paper-sunk" role="img" aria-label={`${label}: ${formatHours(counted)} counted from ${formatHours(elapsed)} elapsed planned`}>
        <div className={`h-full rounded-full ${color}`} style={{ width: `${doneWidth}%` }} />
      </div>
      <p className="mt-1 text-xs text-ink-muted">{formatHours(counted)} counted of {formatHours(elapsed)} scheduled so far</p>
    </div>
  );
}

/** Progress stats are a small, interactive set of views with one leading metric at a time. */
export function StatsPanel({ input, schedule, now }: { input: PlannerInput; schedule: ScheduleResult | null; now: string }) {
  const [view, setView] = useState<'overview' | 'courses' | 'assessments' | 'time' | 'activity'>('overview');
  const [selectedCourseId, setSelectedCourseId] = useState(input.courses[0]?.id ?? '');
  const [assessmentCourseId, setAssessmentCourseId] = useState('all');
  // The whole-term sums only change with the plan, not with the breakdown being looked at.
  const { projection, capacity, byCourse, contactHours, scheduledEvents } = useMemo(() => {
    const zone = input.profile.timezone || DEFAULT_TIMEZONE;
    return {
      projection: projectSemester(input),
      capacity: projectCapacity(input),
      byCourse: projectByCourse(input),
      contactHours: termWeeks(input).reduce((sum, week) => sum + classHoursInWeek(input, week), 0),
      scheduledEvents: input.oneOffEvents.filter((event) => {
        const date = toLocalDate(event.start, zone);
        return date >= input.semesterStart && date <= input.semesterEnd;
      }).length,
    };
  }, [input]);
  const term = useMemo(() => termAdherence(input, schedule, now), [input, schedule, now]);
  const over = termIsOver(input, now);
  const fit = capacity > 0 ? Math.min(1, projection.totalWorkH / capacity) : 0;
  const allItems = input.courses.flatMap((course) => course.deliverables);
  const assessmentCourse = input.courses.find((course) => course.id === assessmentCourseId);
  const items = assessmentCourse ? assessmentCourse.deliverables : allItems;
  const assessments: Record<AssessmentKey, number> = {
    assignment: items.filter((item) => item.status !== 'TBA' && ['assignment', 'project', 'case_report'].includes(item.type)).length,
    quiz: items.filter((item) => item.status !== 'TBA' && item.type === 'quiz').length,
    midterm: items.filter((item) => item.status !== 'TBA' && item.type === 'midterm').length,
    final: items.filter((item) => item.status !== 'TBA' && item.type === 'final').length,
  };
  const assessmentTotal = Object.values(assessments).reduce((sum, count) => sum + count, 0);
  const tbaCount = items.filter((item) => item.status === 'TBA').length;
  const actuals = useMemo(() => actualByCourse(input, schedule, now), [input, schedule, now]);
  const selectedCourse = byCourse.find((course) => course.course.id === selectedCourseId) ?? byCourse[0];
  const selectedActual = selectedCourse ? actuals.get(selectedCourse.course.id) : undefined;
  const maxCourseHours = Math.max(1, ...byCourse.map((course) => course.total));

  const bySize = (a: Slice, b: Slice) => b.hours - a.hours;
  const workSlices: Slice[] = (
    [
      { key: 'prep', label: 'Assignments & exams', hours: projection.prep, icon: 'tight' },
      { key: 'upkeep', label: 'Weekly course work', hours: projection.upkeep, icon: 'calendar' },
      { key: 'application', label: 'Applications', hours: projection.application, icon: 'briefcase' },
      { key: 'buffer', label: 'Catch-up buffer', hours: projection.buffer, icon: 'refresh' },
    ] satisfies Slice[]
  ).filter((slice) => slice.hours > 0).sort(bySize);
  const lifeSlices: Slice[] = (
    [
      { key: 'sleep', label: 'Sleep', hours: projection.personal.sleep, icon: 'clock' },
      { key: 'living', label: 'Meals & chores', hours: projection.personal.living, icon: 'home' },
      { key: 'gym', label: 'Gym', hours: projection.personal.gym, icon: 'bolt' },
      { key: 'social', label: 'Free time kept clear', hours: projection.personal.social, icon: 'sparkle' },
      { key: 'commute', label: 'Commute', hours: projection.personal.commute, icon: 'arrow-right' },
      { key: 'other', label: 'Other protected time', hours: projection.personal.other, icon: 'heart' },
    ] satisfies Slice[]
  ).filter((slice) => slice.hours > 0).sort(bySize);

  const views = [
    ['overview', 'Overview'], ['courses', 'By course'], ['assessments', 'Assessments'], ['time', 'Time & life'], ['activity', 'Campus & career'],
  ] as const;

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Stats breakdown" className="flex flex-wrap gap-1 rounded-card bg-paper-sunk p-1">
        {views.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`min-h-10 rounded-control px-3 text-sm font-semibold transition-colors ${view === id ? 'bg-brand-700 text-white shadow-card' : 'text-ink-soft hover:bg-paper-raised hover:text-ink'}`}>
            {label}
          </button>
        ))}
      </div>

      {view === 'overview' ? (
        <div className="space-y-4">
          <section aria-labelledby="stats-pace" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 id="stats-pace" className="meta text-ink-muted">{over ? 'How closely you followed the plan' : 'How closely you’re following the plan'}</h2>
                {term.pct === null ? (
                  <p className="mt-2 max-w-xl text-sm text-ink-soft">Once a planned block&apos;s time has passed, check-ins show how much of it you completed.</p>
                ) : (
                  <>
                    <p className="nums mt-1 font-display text-5xl leading-none font-extrabold text-ink sm:text-6xl">{formatPercent(term.pct)}</p>
                    <p className="mt-2 text-sm text-ink-soft">{formatHours(term.countedH)} of {formatHours(term.plannedH)} elapsed planned hours counted done, over {term.daysTracked} tracked days.</p>
                  </>
                )}
              </div>
              <div className="min-w-[170px] rounded-card bg-brand-50 p-3">
                <p className="meta text-brand-800">Whole semester</p>
                <p className="nums mt-1 font-display text-2xl font-extrabold text-ink">{formatHours(projection.totalWorkH)}</p>
                <p className="text-xs text-ink-muted">planned flexible work</p>
              </div>
            </div>
            {term.pct !== null ? <div className="mt-4 border-t border-line pt-4"><DayStrip input={input} schedule={schedule} now={now} /></div> : null}
          </section>
          <section aria-labelledby="stats-work-summary" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="stats-work-summary" className="meta text-ink-muted">Planned work split</h2>
              <p className="text-xs text-ink-muted">{formatPercent(fit)} of estimated free capacity</p>
            </div>
            <SegmentedBar slices={workSlices} total={projection.totalWorkH} />
            <ul className="mt-2">{workSlices.map((slice, index) => <SliceRow key={slice.key} s={slice} total={projection.totalWorkH} rank={index} />)}</ul>
          </section>
        </div>
      ) : null}

      {view === 'courses' ? (
        <section aria-labelledby="stats-course-title" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
          <div className="mb-4">
            <h2 id="stats-course-title" className="font-display text-xl font-extrabold text-ink">Course workload and follow-through</h2>
            <p className="mt-1 text-sm text-ink-muted">Compare the hours each course asks for, then inspect its progress to date.</p>
          </div>
          {byCourse.length === 0 ? <EmptyState icon="book" title="Add a course to compare workload" description="Course estimates will appear here once your plan has course work." /> : (
            <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
              <ul aria-label="Courses ranked by planned hours" className="space-y-2">
                {byCourse.map((course) => (
                  <li key={course.course.id}>
                    <button type="button" aria-pressed={(selectedCourse?.course.id ?? '') === course.course.id} onClick={() => setSelectedCourseId(course.course.id)} className={`w-full rounded-card border p-3 text-left transition-colors ${selectedCourse?.course.id === course.course.id ? 'border-brand-700 bg-brand-50' : 'border-line bg-paper-raised hover:bg-paper-sunk/60'}`}>
                      <span className="flex items-center justify-between gap-3">
                        <span className="min-w-0"><span className="block truncate text-sm font-extrabold text-ink">{course.course.code}</span><span className="block truncate text-xs text-ink-muted">{course.course.name}</span></span>
                        <span className="nums shrink-0 font-bold text-ink">{formatHours(course.total)}</span>
                      </span>
                      <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-paper-sunk"><span className="block h-full rounded-full bg-brand-600" style={{ width: `${Math.max(2, (course.total / maxCourseHours) * 100)}%` }} /></span>
                    </button>
                  </li>
                ))}
              </ul>
              {selectedCourse ? (
                <div className="rounded-card bg-paper-sunk/60 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><p className="meta text-ink-muted">Selected course</p><h3 className="mt-0.5 font-display text-xl font-extrabold text-ink">{selectedCourse.course.code}</h3><p className="text-sm text-ink-soft">{selectedCourse.course.name}</p></div>
                    <p className="nums rounded-full bg-paper-raised px-3 py-1.5 font-bold text-ink">{formatHours(selectedCourse.total)} planned</p>
                  </div>
                  <div className="mt-4 space-y-4">
                    <CourseProgressBar label="Assignments & exam prep" planned={selectedCourse.prep} elapsed={selectedActual?.elapsedPrep ?? 0} counted={selectedActual?.countedPrep ?? 0} color="bg-brand-700" />
                    <CourseProgressBar label="Weekly course study" planned={selectedCourse.upkeep} elapsed={selectedActual?.elapsedUpkeep ?? 0} counted={selectedActual?.countedUpkeep ?? 0} color="bg-load-study" />
                  </div>
                  <p className="mt-4 border-t border-line pt-3 text-xs leading-snug text-ink-muted">“Counted” hours use completed blocks and your check-ins or weekly reviews. Juggle does not measure time outside the plan.</p>
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      {view === 'assessments' ? (
        <section aria-labelledby="stats-assessment-title" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><h2 id="stats-assessment-title" className="font-display text-xl font-extrabold text-ink">Assessment breakdown</h2><p className="mt-1 text-sm text-ink-muted">See what is due across the semester or narrow to one course.</p></div>
            <label className="grid gap-1 text-xs font-semibold text-ink-soft">Course
              <select value={assessmentCourseId} onChange={(event) => setAssessmentCourseId(event.target.value)} className="min-h-10 rounded-control border border-line bg-paper-raised px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-brand-700">
                <option value="all">All courses</option>
                {input.courses.map((course) => <option key={course.id} value={course.id}>{course.code}</option>)}
              </select>
            </label>
          </div>
          <p className="nums mt-5 font-display text-3xl font-extrabold text-ink">{assessmentTotal} <span className="font-display text-base font-semibold text-ink-soft">dated assessments</span></p>
          <ul aria-label="Assessment counts by type" className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {ASSESSMENTS.map((item) => {
              const count = assessments[item.key];
              const width = assessmentTotal > 0 ? (count / assessmentTotal) * 100 : 0;
              return <li key={item.key} className="grid grid-cols-[minmax(0,1fr)_2rem] items-center gap-x-3 gap-y-1"><span className="flex min-w-0 items-center justify-between gap-2 text-sm"><span className="truncate text-ink-soft">{item.label}</span><span className="nums font-bold text-ink">{count}</span></span><span aria-hidden="true" className="col-span-2 block h-2 overflow-hidden rounded-full bg-paper-sunk"><span className={`block h-full rounded-full ${item.color}`} style={{ width: `${width}%` }} /></span></li>;
            })}
          </ul>
          {tbaCount > 0 ? <p className="mt-4 text-xs text-ink-muted">{tbaCount} more item{tbaCount === 1 ? ' has' : 's have'} dates to be announced.</p> : null}
        </section>
      ) : null}

      {view === 'time' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section aria-labelledby="stats-time-work" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
            <h2 id="stats-time-work" className="font-display text-xl font-extrabold text-ink">Planned work hours</h2>
            <p className="mt-1 text-sm text-ink-muted">{formatHours(projection.totalWorkH)} requested against {formatHours(capacity)} estimated flexible capacity.</p>
            <div className="mt-4"><SegmentedBar slices={workSlices} total={projection.totalWorkH} /><ul className="mt-2">{workSlices.map((slice, index) => <SliceRow key={slice.key} s={slice} total={projection.totalWorkH} rank={index} />)}</ul></div>
            <p className={`mt-3 text-sm font-semibold ${fit >= 0.95 ? 'text-over' : 'text-ink-soft'}`}>{formatPercent(fit)} of estimated capacity requested</p>
          </section>
          <section aria-labelledby="stats-time-life" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
            <h2 id="stats-time-life" className="font-display text-xl font-extrabold text-ink">Life and protected time</h2>
            {lifeSlices.length > 0 ? <div className="mt-4"><SegmentedBar slices={lifeSlices} total={lifeSlices.reduce((sum, slice) => sum + slice.hours, 0)} /><ul className="mt-2">{lifeSlices.map((slice, index) => <SliceRow key={slice.key} s={slice} total={lifeSlices.reduce((sum, item) => sum + item.hours, 0)} rank={index} />)}</ul></div> : <EmptyState icon="clock" title="No protected time in this plan" description="Set sleep, commute, or free-time preferences to see the full time picture." />}
          </section>
        </div>
      ) : null}

      {view === 'activity' ? (
        <section aria-labelledby="stats-activity-title" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-6">
          <h2 id="stats-activity-title" className="font-display text-xl font-extrabold text-ink">Campus and career activity</h2>
          <p className="mt-1 text-sm text-ink-muted">Planned time and logged activity for this semester.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-card bg-paper-sunk/70 p-4"><p className="meta text-ink-muted">Career hours planned</p><p className="nums mt-1 font-display text-3xl font-extrabold text-ink">{formatHours(projection.application)}</p><p className="mt-1 text-xs text-ink-muted">Applications and recruiting work</p></div>
            <div className="rounded-card bg-paper-sunk/70 p-4"><p className="meta text-ink-muted">Applications in pipeline</p><p className="nums mt-1 font-display text-3xl font-extrabold text-ink">{input.applications.length}</p><p className="mt-1 text-xs text-ink-muted">{input.applications.filter((app) => app.stage !== 'researching' || app.submittedAt).length} submitted or moved forward</p></div>
            <div className="rounded-card bg-paper-sunk/70 p-4"><p className="meta text-ink-muted">Planned class time</p><p className="nums mt-1 font-display text-3xl font-extrabold text-ink">{formatHours(contactHours)}</p><p className="mt-1 text-xs text-ink-muted">Lectures and tutorials combined</p></div>
            <div className="rounded-card bg-paper-sunk/70 p-4"><p className="meta text-ink-muted">Events on calendar</p><p className="nums mt-1 font-display text-3xl font-extrabold text-ink">{scheduledEvents}</p><p className="mt-1 text-xs text-ink-muted">Attendance isn&apos;t recorded</p></div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
