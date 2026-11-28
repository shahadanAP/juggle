import { useState, type ReactNode } from 'react';
import { formatDate } from '../../lib/format';
import { cutoffsFor, gradeOutlook, hasGoal, type Band, type Cutoffs } from '../../logic/gradePlan';
import type { Course, Deliverable, ISODate, PlannerInput } from '../../types';
import { Button, Icon } from '../ui';
import { awaitingMarks } from './awaiting';
import { courseStatus, gradeMessage, pct, pctNeeded } from './gradeText';
import { ItemTiles } from './ItemTiles';
import { MarkQuestion } from './MarkQuestion';
import { Standing } from './Standing';
import { TargetPicker } from './TargetPicker';
import { TryMarks } from './TryMarks';

type View = { name: 'focus' } | { name: 'items' } | { name: 'try' } | { name: 'edit'; id: string };

/** One course: first its target, then what it needs and the next missing mark. The rest is a tap away. */
export function CoursePortfolio({
  input,
  course,
  tz,
  today,
  paused,
  skipped,
  onSkip,
  onMark,
  onTarget,
}: {
  input: PlannerInput;
  course: Course;
  tz: string;
  today: ISODate;
  paused: boolean;
  /** Items the student has said aren't back yet. */
  skipped: ReadonlySet<string>;
  onSkip: (id: string) => void;
  onMark: (d: Deliverable, value: number | null) => void;
  onTarget: (band: Band, cutoffs: Cutoffs) => void;
}) {
  const [changing, setChanging] = useState(false);
  const [view, setView] = useState<View>({ name: 'focus' });
  /** True once a question has been answered, so the next one takes focus. */
  const [moved, setMoved] = useState(false);
  const cutoffs = cutoffsFor(input, course.id);
  const target = cutoffs[course.targetBand];

  if (course.deliverables.length === 0) {
    return <p className="py-8 text-center text-ink-soft">No graded items yet. Add them from the course outline to track this course.</p>;
  }
  if (!hasGoal(input, course.id) || changing) {
    return (
      <TargetPicker
        course={course}
        cutoffs={cutoffs}
        paused={paused}
        onSave={(band, next) => {
          setChanging(false);
          onTarget(band, next);
        }}
        onCancel={changing ? () => setChanging(false) : undefined}
      />
    );
  }

  const numbers = gradeOutlook(course, input.grades, target);
  const need = numbers.neededPct;
  const hint = need !== null && need > 0 && need <= 100 ? `aim for ${pctNeeded(need)}` : undefined;
  const marked = new Map(input.grades.map((g) => [g.deliverableId, g.scorePct]));
  const waiting = awaitingMarks(course, input.grades, today, tz);
  const ask = waiting.find((d) => !skipped.has(d.id));
  const upcoming = course.deliverables
    .filter((d) => !marked.has(d.id) && d.due !== null && !waiting.includes(d))
    .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''))[0];
  const editing = view.name === 'edit' ? course.deliverables.find((d) => d.id === view.id) : undefined;
  const floor = editing ? numbers.floors[editing.id] : undefined;

  const toFocus = <BackButton label="Back to summary" onClick={() => setView({ name: 'focus' })} />;
  let body: ReactNode;
  if (editing) {
    body = (
      <MarkQuestion
        key={editing.id}
        item={editing}
        tz={tz}
        saved={marked.get(editing.id) ?? null}
        paused={paused}
        hint={floor !== undefined && floor > 0 && floor <= 100 && hint ? `${hint}, at least ${pctNeeded(floor)} if the rest are 100%` : hint}
        focus
        onSave={(v) => {
          onMark(editing, v);
          setView({ name: 'items' });
        }}
        onBack={() => setView({ name: 'items' })}
      />
    );
  } else if (view.name === 'items') {
    body = (
      <>
        <p className="nums text-center text-sm text-ink-soft">
          {pct(numbers.gradedWeight)} of the course graded
          {numbers.currentPct !== null ? ` · average so far ${pct(numbers.currentPct)}` : ''}
        </p>
        <ItemTiles course={course} grades={input.grades} tz={tz} need={need} onPick={(id) => setView({ name: 'edit', id })} />
        {Math.abs(numbers.totalWeight - 100) > 0.05 ? (
          <p className="text-center text-sm text-ink-soft">Weights here add up to {pct(numbers.totalWeight)}, not 100%. Check them against the course outline.</p>
        ) : null}
        {toFocus}
      </>
    );
  } else if (view.name === 'try') {
    body = (
      <>
        <TryMarks course={course} grades={input.grades} target={target} />
        {toFocus}
      </>
    );
  } else {
    body = (
      <>
        <Standing message={gradeMessage(course, courseStatus(course, input.grades, target), input.grades, cutoffs)} numbers={numbers} target={target} band={course.targetBand} />
        <div className="border-t border-line pt-3">
          {ask ? (
            <MarkQuestion
              key={ask.id}
              item={ask}
              tz={tz}
              paused={paused}
              hint={hint}
              focus={moved}
              onSave={(v) => {
                setMoved(true);
                onMark(ask, v);
              }}
              onSkip={() => {
                setMoved(true);
                onSkip(ask.id);
              }}
            />
          ) : (
            <p className="text-center text-ink-soft">
              No marks waiting.
              {upcoming?.due ? ` Next up: ${upcoming.title}, ${formatDate(upcoming.due, tz)}.` : ''}
            </p>
          )}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => setView({ name: 'items' })}>
            See all {course.deliverables.length} items
          </Button>
          {course.deliverables.some((d) => d.weightPct > 0 && !marked.has(d.id)) ? (
            <Button size="sm" variant="secondary" onClick={() => setView({ name: 'try' })}>
              What if
            </Button>
          ) : null}
        </div>
      </>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-3">
          <p className="nums shrink-0 font-display text-lg leading-tight font-extrabold text-ink">
            Target {course.targetBand} <span className="font-semibold text-ink-muted">{pct(target)}</span>
          </p>
          <p className="truncate text-sm text-ink-muted" title={course.name}>
            {course.name}
          </p>
        </div>
        <Button size="sm" variant="ghost" disabled={paused} onClick={() => setChanging(true)}>
          Change <span className="sr-only">target for {course.code}</span>
        </Button>
      </div>
      {body}
    </div>
  );
}

function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <div className="flex justify-center">
      <Button size="sm" variant="ghost" onClick={onClick} icon={<Icon name="arrow-left" size={16} />}>
        {label}
      </Button>
    </div>
  );
}
