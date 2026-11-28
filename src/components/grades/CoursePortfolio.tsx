import { useState } from 'react';
import { cutoffsFor, gradeOutlook, hasGoal, type Band, type Cutoffs } from '../../logic/gradePlan';
import type { Course, Deliverable, PlannerInput } from '../../types';
import { ComponentCard } from './ComponentCard';
import { pct } from './gradeText';
import { Outlook } from './Outlook';
import { TargetPicker } from './TargetPicker';
import { WeightStrip } from './WeightStrip';

/** One course: first its target, then the outlook beside a card for every graded item. */
export function CoursePortfolio({
  input,
  course,
  tz,
  paused,
  onMark,
  onTarget,
}: {
  input: PlannerInput;
  course: Course;
  tz: string;
  paused: boolean;
  onMark: (d: Deliverable, value: number | null) => void;
  onTarget: (band: Band, cutoffs: Cutoffs) => void;
}) {
  const [changing, setChanging] = useState(false);
  const [whatIf, setWhatIf] = useState(false);
  const [tried, setTried] = useState<Record<string, number>>({});
  const cutoffs = cutoffsFor(input, course.id);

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

  const marks = new Map(input.grades.map((g) => [g.deliverableId, g.scorePct]));
  const shown = whatIf ? Object.fromEntries(Object.entries(tried).filter(([id]) => !marks.has(id))) : {};
  const numbers = gradeOutlook(course, input.grades, cutoffs[course.targetBand], shown);
  const anyOpen = course.deliverables.some((d) => !marks.has(d.id));
  // Four or many items read best four across; otherwise three, so the course fits on one screen.
  const columns = course.deliverables.length === 4 || course.deliverables.length > 6 ? 'lg:grid-cols-4' : '';

  return (
    <div className="grid gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <Outlook course={course} grades={input.grades} cutoffs={cutoffs} tried={shown} paused={paused} onChangeTarget={() => setChanging(true)} />
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="nums text-sm text-ink-soft">
            {pct(numbers.gradedWeight)} of the course graded
            {numbers.currentPct !== null ? ` · average so far ${pct(numbers.currentPct)}` : ''}
          </p>
          {anyOpen ? (
            <div role="group" aria-label="Marks shown" className="flex rounded-full bg-paper-sunk p-1">
              {[false, true].map((mode) => (
                <button
                  key={String(mode)}
                  type="button"
                  aria-pressed={whatIf === mode}
                  onClick={() => setWhatIf(mode)}
                  className={`min-h-9 rounded-full px-3 text-sm font-semibold ${whatIf === mode ? 'bg-brand-700 text-white' : 'text-ink-soft hover:text-ink'}`}
                >
                  {mode ? 'What if' : 'My marks'}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <WeightStrip course={course} grades={input.grades} tried={shown} />
        <ul aria-label={`Marks for ${course.code}`} className={`grid grid-cols-2 gap-2 sm:grid-cols-3 ${columns}`}>
          {course.deliverables.map((d) => (
            <ComponentCard
              key={d.id}
              deliverable={d}
              tz={tz}
              saved={marks.get(d.id) ?? null}
              paused={paused}
              onSave={(v) => onMark(d, v)}
              need={d.weightPct > 0 ? numbers.neededPct : null}
              floor={numbers.floors[d.id] ?? 0}
              whatIf={whatIf}
              tried={shown[d.id]}
              onTry={(v) =>
                setTried((t) => {
                  const next = { ...t };
                  if (v === undefined) delete next[d.id];
                  else next[d.id] = v;
                  return next;
                })
              }
            />
          ))}
        </ul>
        {Math.abs(numbers.totalWeight - 100) > 0.05 ? (
          <p className="text-sm text-ink-soft">Weights here add up to {pct(numbers.totalWeight)}, not 100%. Check them against the course outline.</p>
        ) : null}
      </div>
    </div>
  );
}
