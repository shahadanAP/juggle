import type { ReactNode } from 'react';
import { formatDayTime, formatTimeRange } from '../../lib/format';
import type { Course, ISODateTime } from '../../types';
import { Icon } from '../ui';
import { isSitting } from './exams';
import { durationText, type Placed } from './gridModel';
import { itemLabel, type ItemLabel } from './itemStyle';
import type { WeekItem } from './weekModel';
import { itemKindLabel } from './weekText';

/** Heights below which a box squeezes one line in, and from which it has room for a second and third. */
const ONE_LINE = 20;
const TWO_LINES = 32;
const THREE_LINES = 48;
const HOUR = 3_600_000;

/** The words in a box: as few as say what it is, more when the column or the height allows. */
export function BlockText({
  label,
  item,
  run,
  px,
  detail,
  tz,
  tags,
  movedFrom,
  courses,
  live = false,
}: {
  label: ItemLabel;
  item: WeekItem;
  run: Placed['run'];
  px: number;
  detail: boolean;
  tz: string;
  tags: ReactNode[];
  movedFrom?: ISODateTime;
  courses: Course[];
  /** Happening now: the card brings its time and name forward, like the time column does. */
  live?: boolean;
}) {
  const block = item.kind === 'block' ? item.block : undefined;
  const allDone = run.items.every((i) => i.kind === 'block' && i.block.done);
  const short = px < ONE_LINE;
  // A course block is named by its code; the work itself is the second line.
  const name = label.code ?? label.title;
  const second = label.code && item.kind !== 'class' ? label.title : null;
  const time = formatTimeRange(run.start, run.end, tz);
  // A class's course name is written out in a wide column.
  const course = item.kind === 'class' ? itemLabel(item, courses).title : null;
  const more = second ?? (detail ? course : null);
  const showSecond = more !== null && px >= TWO_LINES;
  // A short box in a wide column has room beside the name instead.
  const inline = detail && !showSecond ? more : null;
  // A tall-enough box leads with the time, bold, above the title -- the reference's own card order
  // -- rather than a muted line underneath; a short box has no room for that and stays as it was.
  const leadWithTime = px >= TWO_LINES;
  return (
    <div className={`pointer-events-none flex h-full flex-col overflow-hidden ${short ? 'justify-center px-1.5 leading-none' : 'gap-0.5 px-2 pt-1.5 leading-tight'}`}>
      {live && !short ? (
        <p className="mb-0.5 flex">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide">
            <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-current" />
            Now
          </span>
        </p>
      ) : null}
      {leadWithTime ? <p className={`nums truncate ${live ? 'text-[12px] font-bold' : 'text-[11px] font-medium'}`}>{time}</p> : null}
      <p className={`truncate ${live && !short ? 'font-display text-sm font-extrabold' : `font-semibold ${short ? 'text-[10px]' : 'text-[11px] sm:text-xs'}`}`}>
        {allDone ? <Icon name="check" size={11} className="mr-0.5 inline -translate-y-px" /> : null}
        {item.kind === 'protected' ? <Icon name="lock" size={11} className="mr-0.5 inline -translate-y-px" /> : null}
        {isSitting(item) ? <Icon name="flag" size={11} className="mr-0.5 inline -translate-y-px" /> : null}
        <span>{name}</span>
        {item.kind === 'shift' && item.projected ? <span className="ml-1 text-[10px] font-semibold opacity-75">est.</span> : null}
        {inline ? <span className="font-semibold opacity-85"> · {inline}</span> : null}
      </p>
      {showSecond ? <p className="truncate text-[11px] font-semibold">{more}</p> : second && !inline ? <span className="sr-only">{second}</span> : null}
      {!leadWithTime ? (
        detail && px >= THREE_LINES ? <p className="nums truncate text-[11px] opacity-85">{time}</p> : <span className="sr-only">{time}</span>
      ) : null}
      {tags.length ? (px >= THREE_LINES ? <p className="mt-0.5 flex flex-wrap gap-1 text-[10px] font-bold">{tags}</p> : <span className="sr-only">{tags}</span>) : null}
      {movedFrom ? <span className="sr-only">Was {formatDayTime(movedFrom, tz)}</span> : null}
      <span className="sr-only">
        <span>{isSitting(item) ? 'Exam' : itemKindLabel(item)}</span>
        {block?.done ? ', done' : ''}
        {run.items.length > 1 ? `, ${durationText(run.items.reduce((a, i) => a + (Date.parse(i.end) - Date.parse(i.start)) / HOUR, 0))} in ${run.items.length} blocks` : ''}
      </span>
    </div>
  );
}
