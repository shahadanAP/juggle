import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import type { ISODate, PlannerInput } from '../../types';
import { Icon } from '../ui';
import { describe, toneOf } from './DeadlineCard';
import { examCount, groupsByCourse, groupsByWhen, inDays, isAhead, shortDate, type Deadline, type MapGroup } from './deadlinesModel';

type Grouping = 'when' | 'course';

/** One thread colour per branch, all from the theme. Every branch is also named. */
const THREADS = ['var(--color-brand-700)', 'var(--color-brand-500)', '#d9a400', 'var(--color-brand-900)', 'var(--color-brand-300)', 'var(--color-ink-soft)'];

/**
 * The elbow joining a node to its parent line: a stretch of the vertical line (stopping half way at
 * the first and last child) and a short arm across to the node.
 */
function Twig({ first, last, colour }: { first: boolean; last: boolean; colour: string }) {
  return (
    <>
      {first && last ? null : <span aria-hidden="true" className={`absolute left-0 w-[3px] rounded-full ${first ? 'top-1/2' : 'top-0'} ${last ? 'bottom-1/2' : 'bottom-0'}`} style={{ background: colour }} />}
      <span aria-hidden="true" className="absolute top-1/2 left-0 h-[3px] w-4 -translate-y-1/2 rounded-full sm:w-7" style={{ background: colour }} />
    </>
  );
}

/** One deadline, read like a sentence: when, what, which course, how much it counts. */
function Leaf({ item, showCourse, onOpen }: { item: Deadline; showCourse: boolean; onOpen: (id: string) => void }) {
  const faded = !isAhead(item);
  const soon = !faded && item.daysLeft <= 7;
  // Don't repeat the type when the title already says it ("Midterm · Midterm").
  const kind = item.title.toLowerCase().includes(item.typeLabel.toLowerCase()) ? null : item.typeLabel;
  const line = [showCourse ? item.courseName : kind, item.time ?? (showCourse || kind ? null : 'By end of day')].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      onClick={() => onOpen(item.id)}
      aria-label={`${describe(item)}, ${shortDate(item.date, 'ccc LLL d')}`}
      className={`flex w-full items-center gap-2.5 rounded-card sm:gap-3 border border-line bg-paper-raised p-2.5 text-left shadow-card transition-transform duration-150 hover:translate-x-1 hover:border-brand-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${faded ? 'opacity-60' : ''}`}
    >
      <span className={`nums flex h-14 w-11 shrink-0 sm:w-14 flex-col items-center justify-center rounded-[10px] border-l-[3px] leading-none ${toneOf(item)}`}>
        <span className="text-[11px] font-extrabold uppercase">{shortDate(item.date, 'ccc')}</span>
        <span className="mt-1 font-display text-xl font-extrabold text-ink">{shortDate(item.date, 'd')}</span>
        <span className="mt-0.5 text-[10px] font-bold uppercase">{shortDate(item.date, 'LLL')}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-base leading-snug font-extrabold break-words text-ink ${item.done ? 'line-through' : ''}`}>{showCourse ? `${item.code} ${item.title}` : item.title}</span>
        <span className="mt-0.5 block text-[13px] text-ink-muted">{line}</span>
        <span className="nums mt-1.5 flex flex-wrap items-center gap-1.5 text-xs font-bold">
          <span className={`rounded-full px-2 py-0.5 ${soon ? 'bg-today text-ink' : 'bg-paper-sunk text-ink-soft'}`}>{item.done ? 'Done' : inDays(item.daysLeft)}</span>
          {item.weightPct ? <span className="rounded-full bg-brand-50 px-2 py-0.5 text-brand-800">Worth {item.weightPct}%</span> : null}
          {item.exam ? <span className="rounded-full bg-load-exam-soft px-2 py-0.5 text-load-exam-ink">Exam</span> : null}
        </span>
      </span>
      <Icon name="chevron-right" size={16} className="hidden shrink-0 text-ink-muted sm:block" />
    </button>
  );
}

function Node({ group, colour }: { group: MapGroup; colour: string }) {
  return (
    <div className="rounded-panel border-[3px] bg-paper-raised px-3 py-2.5 shadow-card" style={{ borderColor: colour }}>
      <h3 className="font-display text-lg leading-tight font-extrabold text-ink">{group.title}</h3>
      <p className="mt-0.5 text-[13px] leading-snug text-ink-muted">{group.subtitle}</p>
      {group.headsUp ? (
        <p className="mt-2 flex items-start gap-1.5 rounded-[8px] bg-today px-2 py-1 text-xs font-extrabold text-ink">
          <Icon name="alert" size={13} className="mt-px shrink-0" />
          {group.headsUp}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The deadlines as a mind map that reads top to bottom: one trunk, a branch per time (this week, next
 * week, each month) or per course, and every deadline hanging off its branch in date order.
 */
export function MindMap({ input, items, courseId, today, tz, onOpen }: { input: PlannerInput; items: Deadline[]; courseId: string; today: ISODate; tz: string; onOpen: (id: string) => void }) {
  const [by, setBy] = useState<Grouping>('when');
  const still = useReducedMotion();
  const groups = by === 'when' ? groupsByWhen(items, today, tz) : groupsByCourse(input, items).filter((g) => courseId === 'all' || g.id === courseId);
  const open = items.filter(isAhead);
  const exams = open.filter((d) => d.exam).length;
  const next = open[0];

  return (
    <div>
      <div role="group" aria-label="Branch the map by" className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-ink-muted">Branch by</span>
        {([['when', 'When it’s due'], ['course', 'Course']] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={by === id} onClick={() => setBy(id)} className={`min-h-9 rounded-full px-3.5 font-bold transition-colors ${by === id ? 'bg-ink text-white' : 'bg-paper-sunk text-ink-soft hover:text-ink'}`}>
            {label}
          </button>
        ))}
      </div>

      {/* The trunk everything grows from. */}
      <div className="on-brand inline-block max-w-full rounded-panel bg-brand-700 px-5 py-3.5 text-white shadow-[0_0_0_5px_var(--color-brand-100)]">
        <p className="nums font-display text-2xl leading-tight font-extrabold">
          {open.length} thing{open.length === 1 ? '' : 's'} left{exams ? `, ${examCount(exams)}` : ''}
        </p>
        <p className="mt-0.5 text-sm text-brand-100">{next ? `Next: ${next.code} ${next.title}, ${inDays(next.daysLeft).toLowerCase()}` : 'Nothing left to hand in'}</p>
      </div>

      <ul key={by} aria-label="Deadline map" className="ml-2 sm:ml-8">
        {groups.map((group, i) => {
          const colour = THREADS[i % THREADS.length];
          const lastGroup = i === groups.length - 1;
          return (
            <motion.li key={group.id} className="relative py-3 pl-3 sm:pl-7" initial={still ? false : { opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, delay: Math.min(i, 6) * 0.07 }}>
              {/* The trunk runs from the top of the list down to the last branch. */}
              <span aria-hidden="true" className={`absolute top-0 left-0 w-[3px] bg-brand-200 ${lastGroup ? 'h-[42px] md:h-1/2' : 'h-full'}`} />
              <span aria-hidden="true" className="absolute top-[42px] left-0 h-[3px] w-3 -translate-y-1/2 sm:w-7 md:top-1/2" style={{ background: colour }} />
              <div className="md:flex md:items-center">
                <div className="md:w-52 md:shrink-0">
                  <Node group={group} colour={colour} />
                </div>
                {group.items.length > 0 ? (
                  <>
                    <span aria-hidden="true" className="hidden h-[3px] w-5 shrink-0 md:block" style={{ background: colour }} />
                    <ul aria-label={`${group.title} deadlines`} className="ml-2 min-w-0 flex-1 sm:ml-4 md:ml-0">
                      {group.items.map((item, j) => (
                        <li key={item.id} className="relative py-1 pl-4 first:pt-2 sm:pl-7 md:first:pt-1">
                          <Twig first={j === 0} last={j === group.items.length - 1} colour={colour} />
                          <Leaf item={item} showCourse={by === 'when'} onOpen={onOpen} />
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </div>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
