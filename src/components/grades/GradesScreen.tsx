import { useEffect, useId, useRef, useState } from 'react';
import { useApp } from '../../lib/appState';
import { gradeStatus, isNotImplemented } from '../../lib/engine';
import { formatDate, nowIso } from '../../lib/format';
import type { Course, Deliverable, GradeEntry, GradeStatus, PlannerInput, ScheduleResult, UserState } from '../../types';
import { PlanChangeNotice } from '../pipeline/PlanGate';
import { rebuildPlan } from '../pipeline/planRebuild';
import { Banner, Button, ButtonLink, Card, EmptyState, Icon, PageHeader, Select, type IconName } from '../ui';
import { tzOf } from '../week/weekModel';
import { gradeMessage, parseMark, pct, withMark, type GradeMessage } from './gradeText';

interface LastChange {
  courseId: string;
  text: string;
  undo:
    | { kind: 'mark'; deliverableId: string; prev: number | null; next: number | null }
    | { kind: 'target'; before: { input: PlannerInput; schedule: ScheduleResult | null }; after: { input: PlannerInput; schedule: ScheduleResult | null } }
    | null;
}

const MESSAGE_ICON: Record<GradeMessage['kind'], IconName> = {
  none: 'info',
  empty: 'info',
  needed: 'chart',
  reached: 'check-circle',
  unreachable: 'info',
  complete: 'check-circle',
};

/** The grade tracker (`/grades`, FR-13): enter marks, see what the rest needs to be for each target. */
export function GradesScreen({ state }: { state: UserState }) {
  const { updateInput, updateState, canUndo: paused } = useApp();
  const { input, schedule } = state;
  const [last, setLast] = useState<LastChange | null>(null);

  function setMark(course: Course, d: Deliverable, value: number | null) {
    const prev = input.grades.find((g) => g.deliverableId === d.id)?.scorePct ?? null;
    if (prev === value) return;
    // A late save (leaving the page) must never add a mark to a plan that doesn't have this item.
    updateInput((i) =>
      i.courses.some((c) => c.deliverables.some((x) => x.id === d.id)) ? { ...i, grades: withMark(i.grades, d.id, value) } : i,
    );
    setLast({
      courseId: course.id,
      text: value === null ? `Cleared the mark for ${d.title}.` : `Saved ${pct(value)} for ${d.title}.`,
      undo: { kind: 'mark', deliverableId: d.id, prev, next: value },
    });
  }

  function setTarget(course: Course, targetBand: Course['targetBand']) {
    if (targetBand === course.targetBand) return;
    const next: PlannerInput = { ...input, courses: input.courses.map((c) => (c.id === course.id ? { ...c, targetBand } : c)) };
    // The target changes how much study time the course gets: replan only this course's unpinned blocks.
    const prepIds = new Set(course.deliverables.map((d) => `prep:${d.id}`));
    const rebuilt = rebuildPlan(next, schedule, nowIso(), {
      release: (b) => !b.pinned && (prepIds.has(b.taskId) || b.taskId.startsWith(`upkeep:${course.id}:`)),
    });
    const after = { input: next, schedule: rebuilt.schedule };
    updateState((s) => ({ ...s, ...after }));
    setLast({
      courseId: course.id,
      text: rebuilt.stale
        ? `Target changed to ${targetBand}. Your study time couldn't be replanned right now, so the plan is as it was.`
        : `Target changed to ${targetBand}. Study time for ${course.code} was replanned to match.`,
      undo: { kind: 'target', before: { input, schedule }, after },
    });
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

  const header = (
    <PageHeader
      kicker="Grades"
      title="Where each course stands"
      lead="Add marks as you get them. Juggle works out what the rest needs to be for your target. It doesn't predict grades."
    />
  );

  if (input.courses.length === 0) {
    return (
      <div className="animate-rise">
        {header}
        <EmptyState
          icon="chart"
          title="No courses yet"
          description="Add your courses and their graded items, then enter marks here as they come back."
          action={<ButtonLink to="/start">Add courses</ButtonLink>}
        />
      </div>
    );
  }

  return (
    <div className="animate-rise">
      {header}
      <div className="space-y-4">
        <PlanChangeNotice />
        {input.courses.map((course) => (
          <CourseCard
            key={course.id}
            course={course}
            grades={input.grades}
            tz={tzOf(input)}
            paused={paused}
            onMark={(d, v) => setMark(course, d, v)}
            onTarget={(band) => setTarget(course, band)}
            change={last?.courseId === course.id ? last : null}
            canUndoChange={!!last && undoable(last)}
            onUndo={undo}
          />
        ))}
        <p className="text-sm text-ink-muted">
          Targets use typical cut-offs for A, B and C. Your course outline has the real ones for each class.
        </p>
      </div>
    </div>
  );
}

function CourseCard({
  course,
  grades,
  tz,
  paused,
  onMark,
  onTarget,
  change,
  canUndoChange,
  onUndo,
}: {
  course: Course;
  grades: GradeEntry[];
  tz: string;
  paused: boolean;
  onMark: (d: Deliverable, value: number | null) => void;
  onTarget: (band: Course['targetBand']) => void;
  change: LastChange | null;
  canUndoChange: boolean;
  onUndo: () => void;
}) {
  let status: GradeStatus | null = null;
  let message: GradeMessage | null = null;
  let error: string | null = null;
  try {
    status = gradeStatus(course, grades);
    message = gradeMessage(course, status, grades);
  } catch (err) {
    error = isNotImplemented(err)
      ? "The target check isn't available in this version yet. Marks you enter are still saved."
      : "Juggle couldn't work out this target. Marks you enter are still saved.";
  }

  const totalWeight = Math.round(course.deliverables.reduce((s, d) => s + d.weightPct, 0) * 10) / 10;
  const done = status && Number.isFinite(status.weightDonePct) ? status.weightDonePct : null;
  const doneOf = totalWeight > 0 ? totalWeight : 100;

  return (
    <Card>
      <div className="mb-3 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-lg leading-snug font-semibold text-ink">{course.code}</h2>
          <p className="mt-0.5 text-sm text-ink-muted">{course.name}</p>
        </div>
        <Select
          label={
            <>
              Target <span className="sr-only">for {course.code}</span>
            </>
          }
          containerClassName="w-24 shrink-0"
          value={course.targetBand}
          disabled={paused}
          options={(['A', 'B', 'C'] as const).map((b) => ({ value: b, label: b }))}
          onChange={(e) => onTarget(e.target.value as Course['targetBand'])}
        />
      </div>
      {course.deliverables.length === 0 ? (
        <p className="text-sm text-ink-soft">
          No graded items yet. Add them from the course outline to track this course.
        </p>
      ) : (
        <>
          {error ? <Banner tone="error">{error}</Banner> : null}
          {message ? (
            <div className="flex items-start gap-3 rounded-xl bg-paper-sunk/70 px-3.5 py-3">
              <Icon name={MESSAGE_ICON[message.kind]} className="mt-0.5 shrink-0 text-brand-800" />
              <div className="min-w-0">
                <p className="font-bold text-ink">{message.title}</p>
                {message.detail ? <p className="mt-0.5 text-sm text-ink-soft">{message.detail}</p> : null}
              </div>
            </div>
          ) : null}

          {done !== null ? (
            <div className="mt-3">
              <div aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-paper-sunk">
                <div className="h-full rounded-full bg-brand-700" style={{ width: `${Math.min(100, Math.max(0, (done / doneOf) * 100))}%` }} />
              </div>
              <p className="nums mt-1.5 text-sm text-ink-soft">
                {pct(done)} of the course graded
                {status?.currentPct != null ? ` · average so far ${pct(status.currentPct)}` : ''}
              </p>
            </div>
          ) : null}

          {Math.abs(totalWeight - 100) > 0.05 ? (
            <p className="mt-2 flex items-start gap-1.5 text-sm text-ink-soft">
              <Icon name="info" size={16} className="mt-0.5 shrink-0" />
              Weights here add up to {pct(totalWeight)}, not 100%. Check them against the course outline.
            </p>
          ) : null}

          <ul className="mt-4 divide-y divide-line border-y border-line" aria-label={`Marks for ${course.code}`}>
            {course.deliverables.map((d) => (
              <MarkRow
                key={d.id}
                deliverable={d}
                tz={tz}
                saved={grades.find((g) => g.deliverableId === d.id)?.scorePct ?? null}
                paused={paused}
                onSave={(v) => onMark(d, v)}
              />
            ))}
          </ul>
        </>
      )}
      <div role="status" className="text-sm text-ink-soft">
        {change ? (
          <p className="mt-3 flex flex-wrap items-center gap-x-2">
            {change.text}
            {canUndoChange ? (
              <Button size="sm" variant="ghost" className="px-2!" onClick={onUndo}>
                Undo
              </Button>
            ) : null}
          </p>
        ) : null}
      </div>
    </Card>
  );
}

/** One graded item. The mark saves when the student leaves the field or presses Enter. */
function MarkRow({
  deliverable: d,
  tz,
  saved,
  paused,
  onSave,
}: {
  deliverable: Deliverable;
  tz: string;
  saved: number | null;
  paused: boolean;
  onSave: (value: number | null) => void;
}) {
  const id = useId();
  const savedText = saved === null ? '' : String(saved);
  const [text, setText] = useState(savedText);
  const [seen, setSeen] = useState(savedText);
  const [error, setError] = useState<string | null>(null);

  // Undo (or another change) updated the saved mark: show it.
  if (seen !== savedText) {
    setSeen(savedText);
    setText(savedText);
    setError(null);
  }

  function commit() {
    const r = parseMark(text);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setError(null);
    if (r.value !== saved) onSave(r.value);
    else setText(savedText);
  }

  // Leaving the page with a typed mark still in the field: save it.
  const pending = useRef<() => void>(() => {});
  useEffect(() => {
    pending.current = () => {
      const r = parseMark(text);
      if (!paused && r.ok && r.value !== saved) onSave(r.value);
    };
  });
  useEffect(() => () => pending.current(), []);

  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <label htmlFor={id} className="min-w-0 flex-1">
          <span className="block font-bold break-words text-ink">{d.title}</span>
          <span className="nums block text-sm text-ink-soft">
            {pct(d.weightPct)} of grade
            {d.due ? ` · due ${formatDate(d.due, tz)}` : d.status === 'TBA' ? ' · date TBA' : ''}
          </span>
        </label>
        <div className="flex shrink-0 items-center gap-1">
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="–"
            value={text}
            disabled={paused}
            maxLength={7}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
            }}
            className={`nums block min-h-11 w-[4.75rem] rounded-xl border bg-paper-raised px-3 text-right text-base text-ink placeholder:text-ink-muted focus:outline-none focus-visible:border-brand-700 disabled:opacity-60 ${
              error ? 'border-over' : 'border-line-strong'
            }`}
          />
          <span aria-hidden="true" className="text-ink-soft">
            %
          </span>
          <button
            type="button"
            onClick={() => {
              setText('');
              setError(null);
              if (saved !== null) onSave(null);
            }}
            disabled={paused || (saved === null && text === '')}
            aria-label={`Clear mark for ${d.title}`}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink-soft hover:bg-paper-sunk disabled:opacity-30"
          >
            <Icon name="x" size={18} />
          </button>
        </div>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1 text-right text-sm font-bold text-over">
          <span aria-hidden="true">! </span>
          {error}
        </p>
      ) : null}
    </li>
  );
}
