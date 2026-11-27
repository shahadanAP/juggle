import { useState } from 'react';
import { formatTime } from '../../lib/format';
import { Icon } from '../ui';
import { CATEGORY } from '../week/category';
import { hoursNumber } from './dayPlan';
import { GROUP_COLOR, type DueDetail } from './dueDetails';
import type { DuePrep } from './duePrep';
import { timeLeft } from './dueText';

const SHOW = 3;

function PrepMeter({ prep }: { prep: DuePrep }) {
  const pct = (h: number) => `${prep.total > 0 ? (h / prep.total) * 100 : 0}%`;
  const label = prep.total > 0 ? `${hoursNumber(prep.done)} of ${hoursNumber(prep.total)} h prep done` : 'No prep planned';
  return (
    <span className="mt-auto block pt-2.5">
      <span aria-hidden="true" className="flex h-1 overflow-hidden rounded-full bg-paper-sunk">
        <span className="h-full bg-brand-700" style={{ width: pct(prep.done) }} />
        <span className="h-full bg-brand-200" style={{ width: pct(prep.ahead) }} />
      </span>
      <span className="nums mt-1 block truncate text-[10px] font-semibold text-ink-muted lg:text-[11px]">{label}</span>
    </span>
  );
}

/** One deadline as a compact tile: when (big), which course, what, the countdown and how ready it is. */
function DueTile({ detail, prep, now, tz, row, onOpen }: { detail: DueDetail; prep: DuePrep; now: string; tz: string; row: boolean; onOpen: () => void }) {
  // A lone deadline (and every tile in the desktop side column) reads across in one row.
  const v = row
    ? { box: 'min-h-[92px] p-3.5', across: 'inline', stacked: 'hidden' }
    : { box: 'min-h-[124px] p-3 lg:min-h-[92px] lg:p-3.5', across: 'hidden lg:inline', stacked: 'lg:hidden' };
  const look = CATEGORY[GROUP_COLOR[detail.group]];
  const passed = Date.parse(detail.due.due) < Date.parse(now);
  const left = passed ? 'Passed' : timeLeft(detail.due.due, now);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`${detail.course ? `${detail.course.code} ` : ''}${detail.title}, due ${formatTime(detail.due.due, tz)}, ${left}`}
      className={`group flex h-full w-full flex-col rounded-card border border-line bg-paper-raised p-3 text-left shadow-card transition-[translate,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-float motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${v.box}`}
    >
      <span className="flex w-full items-center gap-1.5">
        <span aria-hidden="true" className={`grid size-[18px] shrink-0 place-items-center rounded-full text-white ${look.solid}`}>
          <Icon name={detail.icon} size={11} />
        </span>
        <span className="truncate text-[11px] font-bold text-ink-soft">{detail.course?.code ?? 'Application'}</span>
        <span className={`nums ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${v.across} ${passed ? 'bg-paper-sunk text-ink-soft' : 'bg-due-now text-due-now-ink'}`}>{left}</span>
      </span>
      <span className="mt-1.5 flex w-full items-baseline gap-2">
        <span className="nums font-display text-xl leading-none font-extrabold tracking-[-0.02em] whitespace-nowrap text-ink">{formatTime(detail.due.due, tz)}</span>
        <span className={`min-w-0 truncate text-sm font-semibold text-ink ${v.across}`}>{detail.title}</span>
      </span>
      <span className={`mt-1 w-full truncate text-[13px] font-semibold text-ink ${row ? 'hidden' : 'block lg:hidden'}`}>{detail.title}</span>
      <span className={`nums mt-1.5 w-fit rounded-full px-2 py-0.5 text-[11px] font-bold ${v.stacked} ${passed ? 'bg-paper-sunk text-ink-soft' : 'bg-due-now text-due-now-ink'}`}>{left}</span>
      <span className="w-full">
        <PrepMeter prep={prep} />
      </span>
    </button>
  );
}

/** Today's deadlines as tiles, soonest first: three across on a phone, stacked in the side column on a desktop. */
export function DueTiles({ details, preps, now, tz, onOpen }: { details: DueDetail[]; preps: DuePrep[]; now: string; tz: string; onOpen: (key: string) => void }) {
  const [all, setAll] = useState(false);
  const cut = !all && details.length > SHOW;
  const shown = cut ? details.slice(0, SHOW - 1) : details;
  const cols = details.length === 1 ? 'grid-cols-1' : details.length === 2 ? 'grid-cols-2' : 'grid-cols-3';
  return (
    <section aria-labelledby="due-today-title">
      <h2 id="due-today-title" className="meta mb-2 text-ink-muted">Due today</h2>
      <ul aria-label="Due today" className={`grid gap-2.5 ${cols} lg:grid-cols-1`}>
        {shown.map((d) => (
          <li key={d.due.key}>
            <DueTile detail={d} prep={preps[details.indexOf(d)]} now={now} tz={tz} row={details.length === 1} onOpen={() => onOpen(d.due.key)} />
          </li>
        ))}
        {cut ? (
          <li>
            <button
              type="button"
              onClick={() => setAll(true)}
              aria-label={`Show ${details.length - (SHOW - 1)} more`}
              className="flex h-full min-h-[124px] w-full flex-col items-center justify-center gap-1 rounded-card border border-dashed border-line-strong text-sm font-semibold text-brand-800 hover:bg-brand-50 lg:min-h-12"
            >
              <span className="nums font-display text-xl font-extrabold">+{details.length - (SHOW - 1)}</span>
              more
            </button>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
