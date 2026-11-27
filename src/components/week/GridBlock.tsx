import type { CSSProperties } from 'react';
import { DateTime } from 'luxon';
import { formatDayTime, formatTimeRange } from '../../lib/format';
import type { Course, ISODateTime } from '../../types';
import { Icon } from '../ui';
import { CATEGORY, categoryOf } from './category';
import { isSitting } from './exams';
import { cascadeBox, durationText, runHours, type Placed } from './gridModel';
import { itemLabel, type ItemLabel } from './itemStyle';
import type { WeekItem } from './weekModel';
import { itemKindLabel } from './weekText';

export interface GridBlockProps {
  placed: Placed;
  hourPx: number;
  tz: string;
  now: ISODateTime;
  /** Desktop week view (all seven days at once). */
  wide: boolean;
  /** Narrow day columns (under ~110 px): times show their start only. */
  compact: boolean;
  /** Faded because another kind is being looked at. */
  dimmed: boolean;
  movedFrom: Map<string, ISODateTime>;
  addedIds: Set<string>;
  pinDisabled: boolean;
  onTogglePin: (blockId: string) => void;
  onOpen: (item: WeekItem) => void;
  /** For naming: a small course code plus a short title. */
  courses: Course[];
}

/** Protected time: a faint hatch, so it stays quiet next to real work. */
const HATCH = 'repeating-linear-gradient(135deg, rgb(95 103 121 / 0.05) 0 6px, transparent 6px 12px)';
const HOUR = 3_600_000;
/** A run's blocks sit this far apart, so each reads as its own piece. */
const GAP = 2;

/**
 * Stacking order: later starts sit on top (like a desktop calendar), and fixed commitments
 * (classes, shifts) always sit above flexible time, so an event never hides a class.
 */
function stackOrder(item: WeekItem, tz: string): number {
  const at = DateTime.fromISO(item.start, { zone: tz });
  const fixed = item.kind === 'class' || item.kind === 'shift';
  return 10 + Math.round((at.hour * 60 + at.minute) / 15) + (fixed ? 100 : 0);
}

/**
 * One box on the timetable: an item, or a run of back-to-back blocks of one task. Height is its
 * length and colour its kind; the kind's word stays for screen readers, and only news (est., Moved,
 * New, Protected) gets a visible tag. Each block in a run keeps its own time, tap target and pin.
 */
export function GridBlock({ placed, hourPx, tz, now, wide, compact, dimmed, movedFrom, addedIds, pinDisabled, onTogglePin, onOpen, courses }: GridBlockProps) {
  const { run, top, height, depth, col, cols } = placed;
  const first = run.items[0];
  const category = categoryOf(first);
  const look = CATEGORY[category];
  const box = cascadeBox(depth, col, cols);
  const px = Math.max(22, height * hourPx - 2);
  const past = Date.parse(run.end) <= Date.parse(now);
  const projected = first.kind === 'shift' && first.projected;
  const multi = run.items.length > 1;
  // Past classes turn a light indigo (a filled colour faded over white turns muddy); the rest fade.
  const fill = past && category === 'class' ? 'bg-brand-200 text-brand-900 border-l-load-class' : look.block;
  const style: CSSProperties = {
    top: top * hourPx + 1,
    height: px,
    left: `calc(${box.left}% + 2px)`,
    width: `calc(${box.width}% - 4px)`,
    zIndex: stackOrder(first, tz),
  };
  return (
    <li className="absolute" style={style}>
      <div
        data-kind={first.kind}
        className={`group relative h-full overflow-clip rounded-[8px] border-l-4 transition-[opacity,box-shadow] duration-200 hover:shadow-float ${fill} ${
          depth > 0 || col > 0 ? 'ring-2 ring-paper-raised' : ''
        } ${dimmed ? 'opacity-25' : past && category !== 'class' ? 'opacity-60' : ''}`}
        style={{
          ...(projected ? { borderLeftStyle: 'dashed' } : {}),
          ...(first.kind === 'protected' ? { backgroundImage: HATCH } : {}),
        }}
      >
        {multi ? (
          <p className={`pointer-events-none px-1.5 pt-1 leading-tight font-bold break-normal hyphens-auto ${compact ? 'text-[11px] tracking-[-0.01em]' : 'text-xs'} ${wide ? 'line-clamp-2' : 'line-clamp-1'}`}>

            <CodeTitle label={itemLabel(first, courses)} stacked={wide} />
            <span className="nums font-semibold opacity-80"> · {durationText(runHours(run))}</span>
            <span className="sr-only"> {formatTimeRange(run.start, run.end, tz)}</span>
          </p>
        ) : null}
        {run.items.map((item, i) => {
          const offset = ((Date.parse(item.start) - Date.parse(run.start)) / HOUR) * hourPx;
          const end = i === run.items.length - 1 ? px : ((Date.parse(item.end) - Date.parse(run.start)) / HOUR) * hourPx;
          // The run's title takes the top of its first block.
          const head = multi && i === 0 ? (wide ? 36 : 22) : 0;
          return (
            <Segment
              key={item.id}
              item={item}
              label={itemLabel(item, courses)}
              index={i}
              inRun={multi}
              top={offset + (i > 0 ? GAP : 0)}
              px={end - offset - (i > 0 ? GAP : 0)}
              padTop={head}
              tz={tz}
              compact={compact}
              tone={category === 'study' ? 'text-brand-800' : ''}
              movedFrom={item.kind === 'block' ? movedFrom.get(item.block.id) : undefined}
              added={item.kind === 'block' && addedIds.has(item.block.id)}
              pinDisabled={pinDisabled}
              onTogglePin={onTogglePin}
              onOpen={() => onOpen(item)}
            />
          );
        })}
      </div>
    </li>
  );
}

/** A small course code before the short title (inline). */
function CodeTitle({ label, stacked = false }: { label: ItemLabel; stacked?: boolean }) {
  return (
    <>
      {label.code ? <span className={`mr-1 text-[11px] font-semibold whitespace-nowrap opacity-80 ${stacked ? 'block' : ''}`}>{label.code}</span> : null}
      <span>{label.title}</span>
    </>
  );
}

function Segment({
  item,
  label,
  index,
  inRun,
  top,
  px,
  padTop,
  tz,
  compact,
  tone,
  movedFrom,
  added,
  pinDisabled,
  onTogglePin,
  onOpen,
}: {
  item: WeekItem;
  label: ItemLabel;
  index: number;
  /** Part of a run: the run shows the title, the block shows only its own time. */
  inRun: boolean;
  top: number;
  px: number;
  /** Room left at the top for the run's title. */
  padTop: number;
  tz: string;
  compact: boolean;
  /** Text colour for the block's own time inside a run. */
  tone: string;
  movedFrom?: ISODateTime;
  added: boolean;
  pinDisabled: boolean;
  onTogglePin: (blockId: string) => void;
  onOpen: () => void;
}) {
  const block = item.kind === 'block' ? item.block : undefined;
  const projected = item.kind === 'shift' && item.projected;
  const time = formatTimeRange(item.start, item.end, tz);
  const shownTime = compact ? DateTime.fromISO(item.start, { zone: tz }).toFormat('h:mm') : time;
  const tight = px - padTop < 40;
  const tags = [
    projected ? <span key="est" className="rounded-[4px] border border-dashed border-current px-1">est.</span> : null,
    movedFrom ? <span key="moved" className="rounded-[4px] bg-brand-700 px-1 text-white">Moved</span> : null,
    added ? <span key="new" className="rounded-[4px] bg-brand-700 px-1 text-white">New</span> : null,
    item.kind === 'protected' ? <span key="protected">Protected</span> : null,
  ].filter(Boolean);
  const titleText = (
    <span>
      {block?.done ? <Icon name="check" size={12} className="mr-0.5 inline -translate-y-px" /> : null}
      {item.kind === 'protected' ? <Icon name="lock" size={11} className="mr-0.5 inline -translate-y-px" /> : null}
      {isSitting(item) ? <Icon name="flag" size={12} className="mr-0.5 inline -translate-y-px" /> : null}
      {label.title}
    </span>
  );
  return (
    <div
      className={`absolute inset-x-0 ${compact ? "px-1" : "px-1.5"} ${index > 0 ? 'border-t border-brand-200' : ''} ${movedFrom || added ? 'rounded-[6px] outline-2 -outline-offset-2 outline-brand-700' : ''}`}
      style={{ top, height: Math.max(px, 14) }}
      title={tight ? `${item.title}, ${time}` : undefined}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={`${item.title}, ${time}: details`}
        className="absolute inset-0 rounded-[6px] focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-inset"
      />
      <div style={padTop ? { paddingTop: padTop } : undefined} className={`pointer-events-none ${tight ? 'flex h-full items-center' : 'py-1 lg:sticky lg:top-[calc(var(--grid-head,0px)+4px)]'} ${block ? 'pr-5' : ''}`}>
        <span className="sr-only">
          <span>{isSitting(item) ? 'Exam' : itemKindLabel(item)}</span>
          {block?.done ? ', done' : ''}.{' '}
        </span>
        {isSitting(item) ? <span className="sr-only">Exam sitting, about {durationText((Date.parse(item.end) - Date.parse(item.start)) / HOUR)}. </span> : null}
        {inRun ? (
          <p className={`nums truncate text-[11px] leading-tight font-semibold ${tone}`}>
            {block?.done ? <Icon name="check" size={11} className="mr-0.5 inline -translate-y-px" /> : null}
            <span>{shownTime}</span>
            {tags.length ? <span className="ml-1 inline-flex gap-1 text-[10px]">{tags}</span> : null}
          </p>
        ) : tight ? (
          <p className="line-clamp-1 min-w-0 text-[11px] leading-tight break-normal hyphens-auto">
            {label.code ? <span className="mr-1 font-semibold whitespace-nowrap opacity-80">{label.code}</span> : null}
            <b className="font-bold">{titleText}</b>
            <span className="nums"> · {DateTime.fromISO(item.start, { zone: tz }).toFormat('h:mm')}</span>
            {tags.length ? <span className="ml-1 inline-flex gap-1 text-[10px] font-semibold">{tags}</span> : null}
          </p>
        ) : (
          <>
            {label.code ? <p className="truncate text-[11px] leading-tight font-semibold opacity-80">{label.code}</p> : null}
            <p className={`leading-tight font-bold break-normal hyphens-auto ${compact ? 'text-[11px] tracking-[-0.01em]' : 'text-xs'} ${px < 56 ? 'line-clamp-1' : 'line-clamp-2'}`}>{titleText}</p>
            <p className="nums truncate text-[11px] leading-tight">
              <span>{shownTime}</span>
              {compact ? <span className="sr-only"> ({time})</span> : null}
            </p>
            {tags.length && px >= 56 ? <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] leading-tight font-semibold">{tags}</p> : null}
            {tags.length && px < 56 ? <span className="sr-only">{tags}</span> : null}
            {movedFrom && px >= 72 ? <p className="text-[11px]">Was {formatDayTime(movedFrom, tz)}</p> : null}
            {movedFrom && px < 72 ? <span className="sr-only">Was {formatDayTime(movedFrom, tz)}</span> : null}
          </>
        )}
        {inRun && movedFrom ? <span className="sr-only">Was {formatDayTime(movedFrom, tz)}</span> : null}
      </div>
      {block && !block.done ? (
        <>
          {block.pinned ? <span className="sr-only">Pinned — Juggle won&apos;t move this</span> : null}
          <button
            type="button"
            onClick={() => onTogglePin(block.id)}
            disabled={pinDisabled}
            aria-label={`${block.pinned ? 'Unpin' : 'Pin'} ${block.title}, ${time}`}
            title={pinDisabled ? 'Accept or undo the change first' : block.pinned ? "Pinned: Juggle won't move this" : 'Pin it so Juggle never moves it'}
            className={`absolute top-0 right-0 z-10 flex size-10 items-start justify-end p-0.5 transition-opacity disabled:cursor-not-allowed ${
              block.pinned ? '' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 disabled:hidden'
            }`}
          >
            {/* A 24 px badge inside a 40 px tap target. */}
            <span className={`grid size-6 place-items-center rounded-full ${block.pinned ? 'bg-brand-700 text-white' : 'bg-white/90 text-brand-800 shadow-card'}`}>
              <Icon name="lock" size={12} />
            </span>
          </button>
        </>
      ) : null}
    </div>
  );
}
