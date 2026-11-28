import { useRef, type KeyboardEvent } from 'react';
import { cutoffsFor, gradeOutlook, hasGoal } from '../../logic/gradePlan';
import type { Course, ISODate, PlannerInput } from '../../types';
import { awaitingMarks } from './awaiting';
import { pct, pctNeeded } from './gradeText';

/** Where a course stands, in a few words. */
function courseLine(input: PlannerInput, course: Course): string {
  if (course.deliverables.length === 0) return 'No graded items';
  if (!hasGoal(input, course.id)) {
    const marked = new Set(input.grades.map((g) => g.deliverableId));
    const graded = course.deliverables.filter((d) => marked.has(d.id)).length;
    return `${graded} of ${course.deliverables.length} marks in`;
  }
  const numbers = gradeOutlook(course, input.grades, cutoffsFor(input, course.id)[course.targetBand]);
  const band = course.targetBand;
  if (numbers.neededPct === null) return numbers.totalWeight > 0 ? 'All graded' : 'No weights yet';
  if (numbers.neededPct <= 0) return `${band} secured`;
  if (numbers.neededPct > 100) return `${band} out of reach`;
  return numbers.currentPct === null ? 'No marks yet' : `${band} needs ${pctNeeded(numbers.neededPct)}`;
}

/** Every course at once: its average so far, where it stands, and how many marks may be waiting. */
export function CourseList({
  input,
  selected,
  today,
  tz,
  skipped,
  onSelect,
}: {
  input: PlannerInput;
  selected: string;
  today: ISODate;
  tz: string;
  skipped: ReadonlySet<string>;
  onSelect: (id: string) => void;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const at = input.courses.findIndex((c) => c.id === selected);

  function onKeyDown(e: KeyboardEvent) {
    const next = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: input.courses.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const i = (next + input.courses.length) % input.courses.length;
    onSelect(input.courses[i].id);
    buttons.current[i]?.focus();
  }

  return (
    <div role="tablist" aria-label="Courses" aria-orientation="vertical" onKeyDown={onKeyDown} className="grid grid-cols-2 gap-2 lg:grid-cols-1">
      {input.courses.map((c, i) => {
        const on = c.id === selected;
        const average = gradeOutlook(c, input.grades, 0).currentPct;
        const toAdd = awaitingMarks(c, input.grades, today, tz).filter((d) => !skipped.has(d.id)).length;
        return (
          <button
            key={c.id}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`grade-tab-${c.id}`}
            aria-selected={on}
            aria-controls="grade-panel"
            tabIndex={on ? 0 : -1}
            onClick={() => onSelect(c.id)}
            className={`pressable min-w-0 rounded-card border-2 px-3 py-2 text-left ${on ? 'border-brand-700 bg-brand-50' : 'border-line bg-paper-raised hover:border-brand-300'}`}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="truncate text-sm font-extrabold text-ink">{c.code}</span>{' '}
              <span className={`nums font-display text-lg leading-tight ${average === null ? 'font-medium text-ink-muted' : 'font-extrabold text-ink'}`}>{average === null ? '–' : pct(average)}</span>
            </span>{' '}
            <span className="nums block truncate text-xs text-ink-soft">{courseLine(input, c)}</span>{' '}
            <span className="nums block text-xs font-semibold text-brand-700">{toAdd > 0 ? `${toAdd} to add` : '\u00a0'}</span>
          </button>
        );
      })}
    </div>
  );
}
