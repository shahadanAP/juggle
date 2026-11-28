import { useState } from 'react';
import { useApp } from '../../lib/appState';
import { nowIso, todayIso } from '../../lib/format';
import { cutoffsFor, gradeOutlook, hasGoal, withGoal, type Band, type Cutoffs } from '../../logic/gradePlan';
import type { Course, Deliverable, PlannerInput, ScheduleResult, UserState } from '../../types';
import { PlanChangeNotice } from '../pipeline/PlanGate';
import { rebuildPlan } from '../pipeline/planRebuild';
import { CourseTabs, type CourseTab } from '../portfolio/CourseTabs';
import { Button, ButtonLink, EmptyState } from '../ui';
import { tzOf } from '../week/weekModel';
import { awaitingMarks } from './awaiting';
import { CoursePortfolio } from './CoursePortfolio';
import { courseStatus, gradeMessage, pct, withMark } from './gradeText';
import { MarkQuestion } from './MarkQuestion';

interface LastChange {
  courseId: string;
  text: string;
  undo:
    | { kind: 'mark'; deliverableId: string; prev: number | null; next: number | null }
    | { kind: 'target'; before: { input: PlannerInput; schedule: ScheduleResult | null }; after: { input: PlannerInput; schedule: ScheduleResult | null } }
    | null;
}

/** A course's card: the one figure that matters for it right now, and how much is graded. */
function courseTab(input: PlannerInput, course: Course): CourseTab {
  const cutoffs = cutoffsFor(input, course.id);
  const target = cutoffs[course.targetBand];
  const numbers = gradeOutlook(course, input.grades, target);
  const tab = { id: course.id, code: course.code, share: numbers.totalWeight > 0 ? numbers.gradedWeight / numbers.totalWeight : 0 };
  if (course.deliverables.length === 0) return { ...tab, value: '–', note: 'no items yet' };
  if (!hasGoal(input, course.id)) return { ...tab, value: 'Set', note: 'your target' };
  const message = gradeMessage(course, courseStatus(course, input.grades, target), input.grades, cutoffs);
  if (message.kind === 'needed') return { ...tab, value: message.figure ?? '–', note: 'needed' };
  if (message.kind === 'reached') return { ...tab, value: course.targetBand, note: 'secured' };
  if (message.kind === 'unreachable') return { ...tab, value: course.targetBand, note: 'out of reach' };
  if (message.kind === 'complete') return { ...tab, value: pct(numbers.currentPct ?? 0), note: 'all graded' };
  if (message.kind === 'empty') return { ...tab, value: '–', note: 'no weights' };
  return { ...tab, value: course.targetBand, note: 'no marks yet' };
}

/** The grade tracker (`/grades`, FR-13): a portfolio per course, side by side. */
export function GradesScreen({ state }: { state: UserState }) {
  const { updateInput, updateState, canUndo: paused } = useApp();
  const { input, schedule } = state;
  const [last, setLast] = useState<LastChange | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  /** Said to be not back yet; asked again next visit. */
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  /** Catching up: every missing mark, across courses, one at a time. */
  const [catchUp, setCatchUp] = useState<{ items: Deliverable[]; at: number } | null>(null);
  const tz = tzOf(input);
  const today = todayIso(tz);
  const missing = input.courses.flatMap((c) => awaitingMarks(c, input.grades, today, tz)).filter((d) => !skipped.has(d.id));
  const asking = catchUp?.items[catchUp.at];
  const courseOfItem = (d: Deliverable) => input.courses.find((c) => c.deliverables.some((x) => x.id === d.id));
  const course = (asking ? courseOfItem(asking) : input.courses.find((c) => c.id === picked)) ?? input.courses[0];
  const skip = (id: string) => setSkipped((all) => new Set(all).add(id));
  const goTo = (at: number) => {
    if (catchUp && at < catchUp.items.length) return setCatchUp({ ...catchUp, at });
    // Stay on the course being looked at.
    setPicked(course.id);
    setCatchUp(null);
  };

  function setMark(of: Course, d: Deliverable, value: number | null) {
    const prev = input.grades.find((g) => g.deliverableId === d.id)?.scorePct ?? null;
    if (prev === value) return;
    // A late save (leaving the page) must never add a mark to a plan that doesn't have this item.
    updateInput((i) =>
      i.courses.some((c) => c.deliverables.some((x) => x.id === d.id)) ? { ...i, grades: withMark(i.grades, d.id, value) } : i,
    );
    setLast({
      courseId: of.id,
      text: value === null ? `Cleared the mark for ${d.title}.` : `Saved ${pct(value)} for ${d.title}.`,
      undo: { kind: 'mark', deliverableId: d.id, prev, next: value },
    });
  }

  function setTarget(of: Course, band: Band, cutoffs: Cutoffs) {
    let next = withGoal(input, of.id, cutoffs);
    let plan = schedule;
    let text = `Target saved: ${band}, from ${pct(cutoffs[band])}.`;
    if (band !== of.targetBand) {
      next = { ...next, courses: next.courses.map((c) => (c.id === of.id ? { ...c, targetBand: band } : c)) };
      // The letter changes how much study time the course gets: replan only this course's unpinned blocks.
      const prepIds = new Set(of.deliverables.map((d) => `prep:${d.id}`));
      const rebuilt = rebuildPlan(next, schedule, nowIso(), {
        release: (b) => !b.pinned && (prepIds.has(b.taskId) || b.taskId.startsWith(`upkeep:${of.id}:`)),
      });
      plan = rebuilt.schedule;
      text = rebuilt.stale
        ? `Target changed to ${band}. Your study time couldn't be replanned right now, so the plan is as it was.`
        : `Target changed to ${band}. Study time for ${of.code} was replanned to match.`;
    }
    const after = { input: next, schedule: plan };
    updateState((s) => ({ ...s, ...after }));
    setLast({ courseId: of.id, text, undo: { kind: 'target', before: { input, schedule }, after } });
  }

  function undoable(change: LastChange): boolean {
    if (paused || !change.undo) return false;
    if (change.undo.kind === 'mark') {
      const { deliverableId, next } = change.undo;
      return (input.grades.find((g) => g.deliverableId === deliverableId)?.scorePct ?? null) === next;
    }
    return input === change.undo.after.input && schedule === change.undo.after.schedule;
  }

  function undo() {
    if (!last?.undo || !undoable(last)) return;
    const u = last.undo;
    if (u.kind === 'mark') updateInput((i) => ({ ...i, grades: withMark(i.grades, u.deliverableId, u.prev) }));
    else updateState((s) => ({ ...s, ...u.before }));
    setLast({ courseId: last.courseId, text: 'Undone.', undo: null });
  }

  return (
    // Slightly into the page margins on a laptop, so a whole course fits without scrolling.
    <div className="lg:-mt-5 lg:-mb-10">
      <header className="on-brand planner-rule-blue relative mb-2 overflow-hidden rounded-card bg-brand-700 px-4 py-2.5 text-white sm:px-5">
        <span aria-hidden="true" className="pointer-events-none absolute -top-12 -right-6 size-24 rounded-full bg-highlight" />
        <div className="relative flex flex-wrap items-center justify-between gap-2 pr-14">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-3">
            <p className="meta text-brand-100">Grades</p>
            <h1 className="font-display text-lg leading-tight font-extrabold tracking-[-0.02em] sm:text-xl">Where each course stands</h1>
          </div>
          {missing.length > 1 && !catchUp ? (
            <button
              type="button"
              disabled={paused}
              onClick={() => setCatchUp({ items: missing, at: 0 })}
              className="min-h-10 rounded-full bg-paper-raised px-4 text-sm font-bold text-brand-800 disabled:opacity-60"
            >
              Add all {missing.length} missing marks
            </button>
          ) : null}
        </div>
      </header>
      {!course ? (
        <EmptyState
          icon="chart"
          title="No courses yet"
          description="Add your courses and their graded items, then enter marks here as they come back."
          action={<ButtonLink to="/start">Add courses</ButtonLink>}
        />
      ) : (
        <div className="space-y-2">
          <PlanChangeNotice />
          <CourseTabs
            label="Courses"
            panelId="grade-panel"
            tabs={input.courses.map((c) => courseTab(input, c))}
            selected={course.id}
            onSelect={(id) => {
              setCatchUp(null);
              setPicked(id);
            }}
          />
          <section id="grade-panel" role="tabpanel" aria-labelledby={`grade-panel-${course.id}`} className="rounded-panel border border-line bg-paper-raised p-3 shadow-card sm:px-5">
            <h2 className="sr-only">
              {course.code} {course.name}
            </h2>
            {asking && catchUp ? (
              <div className="mx-auto max-w-xl space-y-4 py-2">
                <p className="nums text-center text-sm font-semibold text-ink-muted">
                  {catchUp.at + 1} of {catchUp.items.length}
                </p>
                <MarkQuestion
                  key={asking.id}
                  item={asking}
                  tz={tz}
                  saved={input.grades.find((g) => g.deliverableId === asking.id)?.scorePct ?? null}
                  paused={paused}
                  kicker={course.code}
                  focus
                  onSave={(v) => {
                    setMark(course, asking, v);
                    goTo(catchUp.at + 1);
                  }}
                  onSkip={() => {
                    skip(asking.id);
                    goTo(catchUp.at + 1);
                  }}
                  onBack={catchUp.at > 0 ? () => goTo(catchUp.at - 1) : undefined}
                >
                  <Button size="sm" variant="ghost" onClick={() => goTo(catchUp.items.length)}>
                    Done for now
                  </Button>
                </MarkQuestion>
              </div>
            ) : (
              <CoursePortfolio
                key={course.id}
                input={input}
                course={course}
                tz={tz}
                today={today}
                paused={paused}
                skipped={skipped}
                onSkip={skip}
                onMark={(d, v) => setMark(course, d, v)}
                onTarget={(band, cutoffs) => setTarget(course, band, cutoffs)}
              />
            )}
            <div role="status" className="text-center text-sm text-ink-soft">
              {last?.courseId === course.id ? (
                <p className="mt-1 flex flex-wrap items-center justify-center gap-x-2">
                  {last.text}
                  {undoable(last) ? (
                    <Button size="sm" variant="ghost" className="px-2!" onClick={undo}>
                      Undo
                    </Button>
                  ) : null}
                </p>
              ) : null}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
