import { useEffect, useId, useRef, useState } from 'react';
import { useApp } from '../../lib/appState';
import { gradeStatus, isNotImplemented } from '../../lib/engine';
import { formatDate, nowIso } from '../../lib/format';
import { COURSE_CLASSES, courseColor, type CourseColor } from '../../lib/courseColor';
import type { Course, Deliverable, GradeEntry, GradeStatus, PlannerInput, ScheduleResult, UserState } from '../../types';
import { CountUp, Reveal } from '../motion';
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

interface Evaluation {
  status: GradeStatus | null;
  message: GradeMessage | null;
  error: string | null;
}

function evaluate(course: Course, grades: GradeEntry[]): Evaluation {
  try {
    const status = gradeStatus(course, grades);
    return { status, message: gradeMessage(course, status, grades), error: null };
  } catch (err) {
    return {
      status: null,
      message: null,
      error: isNotImplemented(err)
        ? "The target check isn't available in this version yet. Marks you enter are still saved."
        : "Juggle couldn't work out this target. Marks you enter are still saved.",
    };
  }
}

/** The course that needs the most from what's left (and can still get there): its figure gets the highlighter. */
function mostAtRisk(courses: Course[], evals: Evaluation[]): string | null {
  let bestId: string | null = null;
  let bestNeeded = -Infinity;
  courses.forEach((c, i) => {
    const { status, message } = evals[i];
    const needed = status?.neededOnRemainingPct;
    if (message?.kind !== 'needed' || needed == null) return;
    if (needed > bestNeeded) {
      bestId = c.id;
      bestNeeded = needed;
    }
  });
  return bestId;
}

/** Solid course ink for the earned part of the bar and its key (written out so Tailwind finds them). */
const COURSE_BAR: Record<CourseColor, string> = {
  sky: 'bg-course-sky-fg',
  coral: 'bg-course-coral-fg',
  lilac: 'bg-course-lilac-fg',
  teal: 'bg-course-teal-fg',
  rose: 'bg-course-rose-fg',
};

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
      icon="chart"
      lead="Add marks as you get them. Juggle works out what the rest needs to be for your target. It doesn't predict grades."
    />
  );

  if (input.courses.length === 0) {
    return (
      <div>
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

  const evals = input.courses.map((c) => evaluate(c, input.grades));
  const highlighted = mostAtRisk(input.courses, evals);

  return (
    <div>
      {header}
      <div className="space-y-4">
        <PlanChangeNotice />
        {input.courses.map((course, i) => (
          // Course cards arrive one after another as they scroll into view; the bars fill as they do.
          <Reveal key={course.id} delay={Math.min(i, 3) * 70}>
            <CourseCard
            color={courseColor(course.id, input.courses)}
            course={course}
            evaluation={evals[i]}
            highlight={course.id === highlighted}
            grades={input.grades}
            tz={tzOf(input)}
            paused={paused}
            onMark={(d, v) => setMark(course, d, v)}
            onTarget={(band) => setTarget(course, band)}
            change={last?.courseId === course.id ? last : null}
            canUndoChange={!!last && undoable(last)}
            onUndo={undo}
          />
          </Reveal>
        ))}
        <p className="text-sm text-ink-muted">
          Targets use typical cut-offs for A, B and C. Your course outline has the real ones for each class.
        </p>
      </div>
    </div>
  );
}

function CourseCard({
  color,
  course,
  evaluation,
  highlight,
  grades,
  tz,
  paused,
  onMark,
  onTarget,
  change,
  canUndoChange,
  onUndo,
}: {
  /** The course's own colour: header chip, left stripe, message tint and the earned bar. */
  color: CourseColor;
  course: Course;
  evaluation: Evaluation;
  /** This course's needed figure is the one thing to look at on the screen. */
  highlight: boolean;
  grades: GradeEntry[];
  tz: string;
  paused: boolean;
  onMark: (d: Deliverable, value: number | null) => void;
  onTarget: (band: Course['targetBand']) => void;
  change: LastChange | null;
  canUndoChange: boolean;
  onUndo: () => void;
}) {
  const { status, message, error } = evaluation;
  const totalWeight = Math.round(course.deliverables.reduce((s, d) => s + d.weightPct, 0) * 10) / 10;
  const done = status && Number.isFinite(status.weightDonePct) ? status.weightDonePct : null;
  const doneOf = totalWeight > 0 ? totalWeight : 100;
  const look = COURSE_CLASSES[color];

  return (
    <Card className={`border-l-[6px] ${look.stripe}`}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-lg leading-snug font-bold">
            <span className={`inline-block rounded-full px-3 py-0.5 ${look.chip}`}>{course.code}</span>
          </h2>
          <p className="mt-1.5 text-sm text-ink-soft">{course.name}</p>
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
            <div className={`flex items-start gap-3 rounded-[16px] px-4 py-3.5 ${look.fill}`}>
              <span aria-hidden="true" className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-paper-raised ${look.text}`}>
                <Icon name={MESSAGE_ICON[message.kind]} size={18} />
              </span>
              <div className="min-w-0 pt-1">
                <p className="font-medium text-ink">
                  <MessageTitle message={message} highlight={highlight} />
                </p>
                {message.detail ? <p className="mt-1 text-sm text-ink-soft">{message.detail}</p> : null}
              </div>
            </div>
          ) : null}

          {done !== null && status ? (
            <div className="mt-4">
              {status.currentPct != null ? <StandingBar status={status} total={doneOf} band={course.targetBand} bar={COURSE_BAR[color]} /> : null}
              <p className="nums mt-2 text-sm text-ink-soft">
                {pct(done)} of the course graded
                {status.currentPct != null ? ` · average so far ${pct(status.currentPct)}` : ''}
              </p>
            </div>
          ) : null}

          {Math.abs(totalWeight - 100) > 0.05 ? (
            <p className="mt-2 flex items-start gap-1.5 text-sm text-ink-soft">
              <Icon name="info" size={16} className="mt-0.5 shrink-0" />
              Weights here add up to {pct(totalWeight)}, not 100%. Check them against the course outline.
            </p>
          ) : null}

          <ul className="mt-4 divide-y divide-line border-t border-line" aria-label={`Marks for ${course.code}`}>
            {course.deliverables.map((d) => (
              <MarkRow
                key={d.id}
                deliverable={d}
                tz={tz}
                saved={grades.find((g) => g.deliverableId === d.id)?.scorePct ?? null}
                savedTint={look.fill}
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
  savedTint,
  paused,
  onSave,
}: {
  deliverable: Deliverable;
  tz: string;
  saved: number | null;
  /** The course's soft fill, so a saved mark sits on the course colour. */
  savedTint: string;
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
          <span className="block font-medium break-words text-ink">{d.title}</span>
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
            className={`nums block min-h-11 w-20 rounded-control border-2 px-3 text-right text-base font-semibold text-ink transition-colors placeholder:font-normal placeholder:text-ink-muted hover:border-ink-muted focus:outline-none focus-visible:border-brand-700 disabled:opacity-60 ${
              error
                ? 'border-over bg-paper-raised'
                : saved !== null && text === savedText
                  ? `border-transparent ${savedTint}`
                  : 'border-line-strong bg-paper-raised'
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
            className="inline-flex h-11 w-11 items-center justify-center rounded-control text-ink-muted transition-colors duration-150 hover:bg-paper-sunk hover:text-ink-soft disabled:opacity-30"
          >
            <Icon name="x" size={18} />
          </button>
        </div>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1 flex items-start justify-end gap-1.5 text-sm font-medium text-over">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </li>
  );
}

/** The message line. In "You need X% on the rest…" the figure is set apart, and highlighted for the one course that needs it most. */
function MessageTitle({ message, highlight }: { message: GradeMessage; highlight: boolean }) {
  const { title, figure } = message;
  const at = figure ? title.indexOf(figure) : -1;
  if (!figure || at < 0) return <>{title}</>;
  return (
    <>
      {title.slice(0, at)}
      {/* The one number to act on, big in the display face, counting up as the card arrives. */}
      <span className="my-1 block">
        <span className={`inline-block font-display text-[44px] leading-none font-bold tracking-[-0.02em]${highlight ? ' highlight' : ''}`}>
          <CountUp value={Number.parseFloat(figure)} format={(n) => `${Math.round(n * 10) / 10}%`} />
        </span>
      </span>
      {title.slice(at + figure.length)}
    </>
  );
}

/**
 * Where the course stands, as one bar for the whole course: marks earned so far (pen blue), the part
 * still to come, and the part already lost, with a tick at the target's cut-off. Shown once there is
 * a mark (before that, the sentence says it all). The sentence above
 * and the line below say the same in words, so the bar is hidden from screen readers.
 */
function StandingBar({
  status,
  total,
  band,
  bar,
}: {
  status: GradeStatus;
  total: number;
  band: Course['targetBand'];
  /** Fill class for the earned part, in the course colour. */
  bar: string;
}) {
  const done = Math.min(total, Math.max(0, status.weightDonePct));
  const earned = status.currentPct != null ? (status.currentPct * done) / 100 : 0;
  const remaining = total - done;
  const lost = done - earned;
  const needed = status.neededOnRemainingPct;
  // No tick when the target is out of reach: the sentence above says so, and a tick at the end would suggest it isn't.
  const cutoff = needed == null || needed > 100 ? null : earned + (needed * remaining) / 100;
  const at = (n: number) => `${Math.min(100, Math.max(0, (n / total) * 100))}%`;
  // Keep the band label inside the bar near either end.
  const labelShift = cutoff == null ? '' : cutoff / total > 0.9 ? '-translate-x-full' : cutoff / total < 0.1 ? '' : '-translate-x-1/2';

  return (
    <div aria-hidden="true">
      <div className="relative pt-5">
        {cutoff != null ? (
          <span className={`absolute top-0 text-xs font-medium text-ink-soft ${labelShift}`} style={{ left: at(cutoff) }}>
            {band}
          </span>
        ) : null}
        <div className="relative h-3 overflow-hidden rounded-full bg-line">
          {/* Grows from the left when the card scrolls into view (inside its <Reveal>). */}
          <div className="fill-on-reveal absolute inset-0 flex">
            <span className={`h-full ${bar}`} style={{ width: at(earned) }} />
            <span className="h-full" style={{ width: at(remaining) }} />
            <span className="h-full bg-ink-muted/40" style={{ width: at(lost) }} />
          </div>
        </div>
        {cutoff != null ? (
          <span
            className="absolute -bottom-1 h-5 w-1 -translate-x-1/2 rounded-full bg-ink ring-2 ring-paper-raised"
            style={{ left: at(cutoff) }}
          />
        ) : null}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-full ${bar}`} />
          Earned
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
          Still to come
        </span>
        {lost > 0.05 ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-ink-muted/40" />
            Lost
          </span>
        ) : null}
        {cutoff != null ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-1 rounded-full bg-ink" />
            {band} cut-off
          </span>
        ) : null}
      </p>
    </div>
  );
}
