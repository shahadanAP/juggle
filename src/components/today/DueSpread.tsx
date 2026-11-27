import { useState } from 'react';
import type { PlannerInput, ScheduleResult } from '../../types';
import { CATEGORY } from '../week/category';
import { DueCard } from './DueCard';
import { dueDetail, GROUP_COLOR, GROUP_LABEL, type DueGroup } from './dueDetails';
import { DueSheet } from './DueSheet';
import type { DueItem } from './todayModel';

/**
 * Today's deadlines side by side, soonest first, swiped sideways on a phone. Chips filter by kind;
 * a card opens its details.
 */
export function DueSpread({ items, input, schedule, now, tz }: { items: DueItem[]; input: PlannerInput; schedule: ScheduleResult | null; now: string; tz: string }) {
  const [only, setOnly] = useState<DueGroup | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const details = items.map((d) => dueDetail(d, input, schedule, now));
  const groups = (Object.keys(GROUP_LABEL) as DueGroup[]).filter((g) => details.some((d) => d.group === g));
  const shown = only ? details.filter((d) => d.group === only) : details;
  const open = details.find((d) => d.due.key === openKey);
  const chip = (on: boolean) =>
    `inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors ${on ? 'border-brand-700 bg-brand-700 text-white' : 'border-line bg-paper-raised text-ink-soft hover:bg-paper-sunk'}`;

  return (
    <section aria-labelledby="due-today-title">
      <h2 id="due-today-title" className="meta mb-2 text-ink-muted">Due today</h2>
      {groups.length > 1 ? (
        <div role="group" aria-label="Show kind of work" className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <button type="button" aria-pressed={only === null} className={chip(only === null)} onClick={() => setOnly(null)}>All {details.length}</button>
          {groups.map((g) => (
            <button key={g} type="button" aria-pressed={only === g} className={chip(only === g)} onClick={() => setOnly(only === g ? null : g)}>
              <span aria-hidden="true" className={`size-2.5 rounded-full ${CATEGORY[GROUP_COLOR[g]].solid}`} />
              {GROUP_LABEL[g]} {details.filter((d) => d.group === g).length}
            </button>
          ))}
        </div>
      ) : null}
      {/* Always one row, soonest on the left: cards share the width, and swipe sideways when there are many. */}
      <ul aria-label="Due today" className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pt-1 pb-3 sm:mx-0 sm:snap-proximity sm:px-0">
        {shown.map((d) => (
          <li key={d.due.key} className="w-[78%] max-w-[300px] shrink-0 snap-center animate-page sm:w-auto sm:max-w-[360px] sm:min-w-[216px] sm:flex-1 sm:basis-0 sm:snap-start">
            <DueCard detail={d} now={now} tz={tz} onOpen={() => setOpenKey(d.due.key)} />
          </li>
        ))}
      </ul>
      {open ? <DueSheet detail={open} input={input} now={now} tz={tz} onClose={() => setOpenKey(null)} /> : null}
    </section>
  );
}
