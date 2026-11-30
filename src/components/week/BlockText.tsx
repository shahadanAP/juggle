import type { ReactNode } from 'react';
import { DateTime } from 'luxon';
import { formatDayTime, formatTimeRange } from '../../lib/format';
import type { Course, ISODateTime } from '../../types';
import { Icon } from '../ui';
import { CATEGORY, categoryOf } from './category';
import { isSitting } from './exams';
import { Glyph } from './Glyph';
import { durationText, type Placed } from './gridModel';
import { itemLabel, type ItemLabel } from './itemStyle';
import type { WeekItem } from './weekModel';
import { itemKindLabel } from './weekText';

/** Below this height a box squeezes its name onto one small line. */
const ONE_LINE = 20;
const HOUR = 3_600_000;
/** One line of card text (11-12px type, tight leading, the gap between lines). */
const LINE = 16;
/** The card's own top padding, and the round badge GridBlock draws in the bottom corner of tall cards. */
const TOP_PAD = 6;
const BADGE = 24;
const BADGE_FROM = 96;

/** "9:30–10:45 am", "11 am–12:15 pm": the narrow week columns can't fit the spaced-out range. */
function compactRange(start: string, end: string, tz: string): string {
  const s = DateTime.fromISO(start, { zone: tz });
  const e = DateTime.fromISO(end, { zone: tz });
  const clock = (d: DateTime) => (d.minute ? d.toFormat('h:mm') : d.toFormat('h'));
  const mer = (d: DateTime) => d.toFormat('a', { locale: 'en-US' }).toLowerCase();
  return mer(s) === mer(e) ? `${clock(s)}–${clock(e)} ${mer(e)}` : `${clock(s)} ${mer(s)}–${clock(e)} ${mer(e)}`;
}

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
  const glyph = CATEGORY[categoryOf(item)].glyph;
  const allDone = run.items.every((i) => i.kind === 'block' && i.block.done);
  const short = px < ONE_LINE;
  // A course block is named by its code; the work itself is the second line.
  const name = label.code ?? label.title;
  const second = label.code && item.kind !== 'class' ? label.title : null;
  const time = detail ? formatTimeRange(run.start, run.end, tz) : compactRange(run.start, run.end, tz);
  const startOnly = DateTime.fromISO(run.start, { zone: tz }).toFormat(DateTime.fromISO(run.start, { zone: tz }).minute ? 'h:mm a' : 'h a', { locale: 'en-US' }).toLowerCase();
  // A class's course name is written out in a wide column.
  const course = item.kind === 'class' ? itemLabel(item, courses).title : null;
  const more = second ?? (detail ? course : null);
  // A line budget from the box's real height, spent in order of what matters: the name, then the
  // time above it, then the second line, then tags. Nothing is drawn that would be cut off at the
  // bottom, and a spare line lets the name wrap onto two lines instead of ending in "...".
  let left = Math.max(1, Math.floor((px - TOP_PAD - (px >= BADGE_FROM ? BADGE : 0)) / LINE));
  const pill = live && !short && left >= 4;
  if (pill) left--;
  const leadWithTime = !short && left >= 2;
  if (leadWithTime) left--;
  left--;
  const showSecond = more !== null && left >= 1;
  if (showSecond) left--;
  const showTags = tags.length > 0 && left >= 1;
  if (showTags) left--;
  // The spare line goes to whichever line is longer: the name, or the line under it.
  const spare = !short && left >= 1;
  const wrapSecond = spare && showSecond && (more ?? '').length > name.length;
  const wrapName = spare && !wrapSecond;
  // A short box in a wide column has room beside the name instead.
  const inline = detail && !showSecond ? more : null;
  return (
    <div className={`@container pointer-events-none flex h-full flex-col overflow-hidden ${short ? 'justify-center px-1.5 leading-none' : 'gap-0.5 px-2 pt-1.5 leading-tight'} ${item.kind === 'protected' ? 'opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100' : ''}`}>
      {pill ? (
        <p className="mb-0.5 flex">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide">
            <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-current" />
            Now
          </span>
        </p>
      ) : null}
      {leadWithTime ? (
        <p className={`nums truncate ${live ? 'text-[12px] font-semibold' : 'text-[11px] font-medium'}`}>
          {/* Too narrow for the whole range (a busy week on a small screen): just when it starts. */}
          <span className="@[86px]:hidden">{startOnly}</span>
          <span className="hidden @[86px]:inline">{time}</span>
        </p>
      ) : null}
      <p className={`${wrapName ? 'line-clamp-2 break-words' : 'truncate'} ${live && !short ? 'text-[13px] font-semibold' : `font-semibold ${short ? 'text-[10px]' : 'text-[11px] sm:text-xs'}`}`}>
        {allDone ? <Icon name="check" size={11} className="mr-0.5 inline -translate-y-px" /> : null}
        {allDone ? null : (
          // The kind's own symbol leads the name; an exam's stopwatch is yellow on its ink.
          <Glyph name={glyph} size={short ? 10 : 12} className={`mr-1 inline -translate-y-px ${glyph === 'exam' ? 'text-highlight' : ''}`} />
        )}
        <span>{name}</span>
        {item.kind === 'shift' && item.projected ? <span className="ml-1 text-[10px] font-semibold opacity-75">est.</span> : null}
        {inline ? <span className="font-semibold opacity-85"> · {inline}</span> : null}
      </p>
      {showSecond ? <p className={`${wrapSecond ? 'line-clamp-2 break-words' : 'truncate'} text-[11px] font-semibold`}>{more}</p> : second && !inline ? <span className="sr-only">{second}</span> : null}
      {!leadWithTime ? <span className="sr-only">{time}</span> : null}
      {tags.length ? (showTags ? <p className="mt-0.5 flex flex-wrap gap-1 text-[10px] font-bold">{tags}</p> : <span className="sr-only">{tags}</span>) : null}
      {movedFrom ? <span className="sr-only">Was {formatDayTime(movedFrom, tz)}</span> : null}
      <span className="sr-only">
        <span>{isSitting(item) ? 'Exam' : itemKindLabel(item)}</span>
        {block?.done ? ', done' : ''}
        {run.items.length > 1 ? `, ${durationText(run.items.reduce((a, i) => a + (Date.parse(i.end) - Date.parse(i.start)) / HOUR, 0))} in ${run.items.length} blocks` : ''}
      </span>
    </div>
  );
}
