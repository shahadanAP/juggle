import { useEffect, useRef, useState } from 'react';
import { cutoffsFor, gradeOutlook, hasGoal, type Band, type Cutoffs } from '../../logic/gradePlan';
import type { Course, Deliverable, ISODate, PlannerInput } from '../../types';
import { Button, Icon } from '../ui';
import { awaitingMarks } from './awaiting';
import { pct, pctNeeded } from './gradeText';
import { ItemRow, MarkEditor, ROW_COLUMNS } from './MarkRow';
import { Summary } from './Summary';
import { TargetStrip } from './TargetStrip';

/** Items in the order the term brings them; undated ones last. */
const byDate = (a: Deliverable, b: Deliverable) => (a.due ?? '9999').localeCompare(b.due ?? '9999');

/** One course on one screen: its figures, then every graded item as a row you can type a mark into. */
export function CourseLedger({
  input,
  course,
  tz,
  today,
  paused,
  skipped,
  startOpen,
  nextCourse,
  onSkip,
  onMark,
  onTarget,
  onNextCourse,
}: {
  input: PlannerInput;
  course: Course;
  tz: string;
  today: ISODate;
  paused: boolean;
  /** Items the student has said aren't back yet. */
  skipped: ReadonlySet<string>;
  /** Open the first waiting row, when arriving to add marks. */
  startOpen: boolean;
  /** Another course with marks waiting. */
  nextCourse: { id: string; code: string; count: number } | null;
  onSkip: (id: string) => void;
  onMark: (d: Deliverable, value: number | null) => void;
  onTarget: (band: Band, cutoffs: Cutoffs) => void;
  onNextCourse: (id: string) => void;
}) {
  const rows = [...course.deliverables].sort(byDate);
  const marks = new Map(input.grades.map((g) => [g.deliverableId, g.scorePct]));
  const waiting = awaitingMarks(course, input.grades, today, tz).filter((d) => !skipped.has(d.id));
  const [openId, setOpenId] = useState<string | null>(() => (startOpen && !paused ? (waiting[0]?.id ?? null) : null));
  const [returnTo, setReturnTo] = useState<string | null>(null);
  /** True once the last waiting mark here has been dealt with, to offer the next course. */
  const [finished, setFinished] = useState(false);
  const [changing, setChanging] = useState(false);
  const [whatIf, setWhatIf] = useState(false);
  const [tried, setTried] = useState<Record<string, number>>({});
  const onward = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (finished) onward.current?.focus();
  }, [finished]);

  if (rows.length === 0) {
    return <p className="py-8 text-center text-ink-soft">No graded items yet. Add them from the course outline to track this course.</p>;
  }

  const goal = hasGoal(input, course.id);
  const cutoffs = cutoffsFor(input, course.id);
  const shown = whatIf ? Object.fromEntries(Object.entries(tried).filter(([id]) => !marks.has(id))) : {};
  const numbers = gradeOutlook(course, input.grades, cutoffs[course.targetBand], shown);
  const needWord = goal && numbers.neededPct !== null && numbers.neededPct > 0 && numbers.neededPct <= 100 ? pctNeeded(numbers.neededPct) : null;
  /** The rows that can be typed into right now. */
  const typable = whatIf ? rows.filter((d) => d.weightPct > 0 && !marks.has(d.id)) : rows;

  const open = (id: string | null, back: string | null = null) => {
    setOpenId(id);
    setReturnTo(back);
    setFinished(false);
  };
  const move = (from: string, step: -1 | 1) => {
    const i = typable.findIndex((d) => d.id === from) + step;
    open(typable[i]?.id ?? null, typable[i] ? null : from);
  };
  /** The next waiting row below this one, else from the top; otherwise this course is done. */
  function onwards(from: Deliverable, wasWaiting: boolean) {
    if (!wasWaiting) return open(null, from.id);
    const rest = waiting.filter((d) => d.id !== from.id);
    const next = rest.find((d) => rows.indexOf(d) > rows.indexOf(from)) ?? rest[0];
    if (next) return open(next.id);
    open(null, nextCourse ? null : from.id);
    setFinished(true);
  }

  const startWhatIf = () => {
    setWhatIf(true);
    // Start on the heaviest open item, usually the final.
    const heaviest = rows.filter((d) => d.weightPct > 0 && !marks.has(d.id)).sort((a, b) => b.weightPct - a.weightPct)[0];
    open(heaviest?.id ?? null);
  };

  function stateOf(d: Deliverable): { word: string; look: 'mark' | 'add' | 'quiet' | 'tried' } {
    const mark = marks.get(d.id);
    if (mark !== undefined) return { word: pct(mark), look: 'mark' };
    if (d.weightPct <= 0) return { word: 'Not weighted', look: 'quiet' };
    if (whatIf) return shown[d.id] === undefined ? { word: 'Try', look: 'tried' } : { word: `try ${pct(shown[d.id])}`, look: 'tried' };
    if (skipped.has(d.id)) return { word: 'Not back yet', look: 'quiet' };
    if (waiting.some((w) => w.id === d.id)) return { word: 'Add mark', look: 'add' };
    return { word: d.due ? 'Upcoming' : 'No date', look: 'quiet' };
  }

  return (
    <div className={`space-y-1.5 ${whatIf ? 'rounded-card border-2 border-dashed border-brand-600 p-2' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-baseline gap-2 font-display text-lg font-extrabold text-ink">
          {course.code} <span className="truncate text-sm font-medium text-ink-muted max-sm:hidden">{course.name}</span>
        </h2>
        {whatIf ? (
          <p className="meta flex items-center gap-1 text-brand-700">
            <Icon name="sparkle" size={14} /> What if · not saved
          </p>
        ) : goal && !changing ? (
          <Button size="sm" variant="secondary" disabled={paused} onClick={() => setChanging(true)}>
            Target {course.targetBand} {pct(cutoffs[course.targetBand])}
            <span className="sr-only">, change target for {course.code}</span>
          </Button>
        ) : null}
      </div>

      {!whatIf && (!goal || changing) ? (
        <TargetStrip
          course={course}
          cutoffs={cutoffs}
          current={goal ? course.targetBand : undefined}
          paused={paused}
          onSave={(band, next) => {
            setChanging(false);
            onTarget(band, next);
          }}
          onCancel={changing ? () => setChanging(false) : undefined}
        />
      ) : null}
      {goal && (!changing || whatIf) ? (
        <Summary
          course={course}
          grades={input.grades}
          cutoffs={cutoffs}
          numbers={numbers}
          whatIf={whatIf}
          paused={paused}
          onSwitch={(band) => onTarget(band, cutoffs)}
        />
      ) : null}

      {!whatIf ? (
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-t border-line pt-1.5">
          <p className="nums text-sm font-bold text-ink">
            {waiting.length > 0 ? `${waiting.length} ${waiting.length === 1 ? 'mark' : 'marks'} to add` : 'All marks that were due are in.'}
          </p>
          {waiting.length > 0 && !openId ? (
            <Button size="sm" disabled={paused} onClick={() => open(waiting[0].id)} icon={<Icon name="plus" size={16} />}>
              Add marks
            </Button>
          ) : waiting.length === 0 && nextCourse ? (
            <button ref={onward} type="button" onClick={() => onNextCourse(nextCourse.id)} className="pressable inline-flex min-h-10 items-center gap-1.5 rounded-control bg-brand-700 px-3 text-sm font-bold text-white">
              Next: {nextCourse.code}, {nextCourse.count} to add
              <Icon name="arrow-right" size={16} />
            </button>
          ) : null}
        </div>
      ) : null}

      <div>
        <div aria-hidden="true" className={`${ROW_COLUMNS} px-2 text-[11px] font-semibold text-ink-muted`}>
          <span>Item · weight · date</span>
          <span className="text-right">{needWord ? 'Need' : ''}</span>
          <span className="text-right">Mark</span>
        </div>
        <ul aria-label={`Marks for ${course.code}`} className="divide-y divide-line">
          {rows.map((d) => {
            const mark = marks.get(d.id) ?? null;
            const need = mark === null && d.weightPct > 0 ? needWord : null;
            const isWaiting = !whatIf && waiting.some((w) => w.id === d.id);
            return (
              <li key={d.id}>
                {openId === d.id && typable.includes(d) ? (
                  <MarkEditor
                    // What-if and real marks never share a field.
                    key={`${d.id}-${whatIf}`}
                    item={d}
                    tz={tz}
                    need={need}
                    saved={whatIf ? (shown[d.id] ?? null) : mark}
                    paused={paused}
                    onSave={(value, then) => {
                      if (whatIf) setTried((t) => ({ ...t, [d.id]: value }));
                      else onMark(d, value);
                      if (then) move(d.id, then);
                      else if (whatIf) move(d.id, 1);
                      else onwards(d, isWaiting);
                    }}
                    // What-if marks follow the typing and are never saved.
                    onType={whatIf ? (value) => setTried((t) => ({ ...t, [d.id]: value })) : undefined}
                    onLeave={(value) => {
                      if (!whatIf) onMark(d, value);
                    }}
                    onEmpty={() => {
                      if (whatIf) return move(d.id, 1);
                      if (isWaiting) onSkip(d.id);
                      onwards(d, isWaiting);
                    }}
                    onMove={(step) => move(d.id, step)}
                    onCancel={() => open(null, d.id)}
                  >
                    {(drop) =>
                      isWaiting ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={drop(() => {
                            onSkip(d.id);
                            onwards(d, true);
                          })}
                        >
                          Not back yet
                        </Button>
                      ) : !whatIf && mark !== null ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={paused}
                          onClick={drop(() => {
                            onMark(d, null);
                            open(null, d.id);
                          })}
                        >
                          Clear mark
                        </Button>
                      ) : null
                    }
                  </MarkEditor>
                ) : (
                  <ItemRow
                    item={d}
                    tz={tz}
                    need={need}
                    state={stateOf(d)}
                    disabled={paused || !typable.includes(d)}
                    focus={returnTo === d.id}
                    onOpen={() => open(d.id)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {Math.abs(numbers.totalWeight - 100) > 0.05 ? (
        <p className="text-xs text-ink-soft">Weights here add up to {pct(numbers.totalWeight)}, not 100%. Check them against the course outline.</p>
      ) : null}
      {whatIf ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setWhatIf(false);
              setTried({});
              open(null);
            }}
          >
            Exit what if
          </Button>
          {Object.keys(tried).length > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setTried({});
                open(null);
              }}
            >
              Clear tries
            </Button>
          ) : null}
        </div>
      ) : goal && rows.some((d) => d.weightPct > 0 && !marks.has(d.id)) ? (
        <Button size="sm" variant="secondary" onClick={startWhatIf} icon={<Icon name="sparkle" size={16} />}>
          What if
        </Button>
      ) : null}
    </div>
  );
}
