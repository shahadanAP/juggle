import type { CSSProperties } from 'react';
import { formatDayTime, formatTime, formatTimeRange } from '../../lib/format';
import type { ISODateTime } from '../../types';
import { Icon } from '../ui';
import { CATEGORY, categoryOf } from './category';
import { cascadeBox, durationText, runHours, type Placed } from './gridModel';
import type { WeekItem } from './weekModel';
import { itemKindLabel } from './weekText';

export interface GridBlockProps {
  placed: Placed;
  hourPx: number;
  tz: string;
  now: ISODateTime;
  /** Desktop week view (narrow overlapping boxes still show their times). */
  wide: boolean;
  /** Faded because another kind is being looked at. */
  dimmed: boolean;
  movedFrom: Map<string, ISODateTime>;
  addedIds: Set<string>;
  pinDisabled: boolean;
  onTogglePin: (blockId: string) => void;
  onOpen: (item: WeekItem) => void;
}

/** Protected time: a faint hatch, so it stays quiet next to real work. */
const HATCH = 'repeating-linear-gradient(135deg, rgb(95 103 121 / 0.05) 0 6px, transparent 6px 12px)';
const HOUR = 3_600_000;

/**
 * One box on the timetable: an item, or a run of back-to-back blocks of one task. Height is its
 * length and colour its kind; the kind's word stays for screen readers, and only news (est., Moved,
 * New, Protected) gets a visible tag. Each block in a run keeps its own tap target and pin.
 */
export function GridBlock({ placed, hourPx, tz, now, wide, dimmed, movedFrom, addedIds, pinDisabled, onTogglePin, onOpen }: GridBlockProps) {
  const { run, top, height, depth } = placed;
  const first = run.items[0];
  const look = CATEGORY[categoryOf(first)];
  const box = cascadeBox(depth);
  const px = Math.max(22, height * hourPx - 2);
  const past = Date.parse(run.end) <= Date.parse(now);
  const projected = first.kind === 'shift' && first.projected;
  const style: CSSProperties = {
    top: top * hourPx + 1,
    height: px,
    left: `calc(${box.left}% + 2px)`,
    width: `calc(${box.width}% - 4px)`,
    zIndex: 1 + depth,
  };
  return (
    <li className="absolute" style={style}>
      <div
        data-kind={first.kind}
        className={`group relative h-full overflow-clip rounded-[8px] border-l-4 transition-[opacity,box-shadow,filter] duration-200 hover:z-10 hover:shadow-float ${look.block} ${
          depth > 0 ? 'shadow-[0_0_0_2px_var(--color-paper-raised)]' : ''
        } ${dimmed ? 'opacity-25' : ''}`}
        style={{
          ...(projected ? { borderLeftStyle: 'dashed' } : {}),
          ...(first.kind === 'protected' ? { backgroundImage: HATCH } : {}),
        }}
      >
        {past && !dimmed ? <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] bg-paper-raised/50" /> : null}
        {run.items.map((item, i) => {
          const offset = ((Date.parse(item.start) - Date.parse(run.start)) / HOUR) * hourPx;
          const segPx = i === run.items.length - 1 ? px - offset : ((Date.parse(item.end) - Date.parse(item.start)) / HOUR) * hourPx;
          return (
            <Segment
              key={item.id}
              item={item}
              index={i}
              total={run.items.length > 1 ? runHours(run) : null}
              runTime={run.items.length > 1 ? formatTimeRange(run.start, run.end, tz) : null}
              offset={offset}
              px={segPx}
              tz={tz}
              narrow={wide && depth >= 2}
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

function Segment({
  item,
  index,
  total,
  runTime,
  offset,
  px,
  tz,
  narrow,
  movedFrom,
  added,
  pinDisabled,
  onTogglePin,
  onOpen,
}: {
  item: WeekItem;
  index: number;
  /** Hours in the whole run, shown on its first block when it has more than one. */
  total: number | null;
  /** The whole run's start – end, shown on its first block. */
  runTime: string | null;
  offset: number;
  px: number;
  tz: string;
  narrow: boolean;
  movedFrom?: ISODateTime;
  added: boolean;
  pinDisabled: boolean;
  onTogglePin: (blockId: string) => void;
  onOpen: () => void;
}) {
  const block = item.kind === 'block' ? item.block : undefined;
  const projected = item.kind === 'shift' && item.projected;
  const time = formatTimeRange(item.start, item.end, tz);
  const tight = px < 40;
  const lead = index === 0;
  const shown = lead && runTime ? runTime : time;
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
      {item.title}
    </span>
  );
  return (
    <div
      className={`absolute inset-x-0 px-1.5 ${index > 0 ? 'border-t border-current/15' : ''} ${movedFrom || added ? 'rounded-[6px] outline-2 -outline-offset-2 outline-brand-700' : ''}`}
      style={{ top: offset, height: px }}
      title={tight ? `${item.title}, ${time}` : undefined}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={`${item.title}, ${time}: details`}
        className="absolute inset-0 rounded-[6px] focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-inset"
      />
      <div className={`pointer-events-none ${tight ? 'flex h-full items-center' : 'py-1 lg:sticky lg:top-[calc(var(--grid-head,0px)+4px)]'} ${block ? 'pr-5' : ''}`}>
        <span className="sr-only">
          <span>{itemKindLabel(item)}</span>
          {block?.done ? ', done' : ''}.{' '}
        </span>
        {tight ? (
          <p className="min-w-0 truncate text-[11px] leading-tight">
            {lead ? <b className="font-bold">{titleText}</b> : null}
            <span className="nums">{lead ? ' · ' : ''}{formatTime(item.start, tz)}</span>
            {tags.length && lead ? <span className="ml-1 inline-flex gap-1 text-[10px] font-semibold">{tags}</span> : null}
          </p>
        ) : (
          <>
            {lead ? (
              <p className={`text-xs leading-tight font-bold ${px < 56 ? 'truncate' : 'line-clamp-2'}`}>
                {titleText}
                {total !== null ? <span className="nums font-semibold opacity-80"> · {durationText(total)}</span> : null}
              </p>
            ) : null}
            <p className={`nums truncate text-[11px] leading-tight ${narrow && lead ? 'sr-only' : lead ? '' : 'font-semibold opacity-80'}`}>{shown}</p>
            {tags.length && px >= 56 ? <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] leading-tight font-semibold">{tags}</p> : null}
            {tags.length && px < 56 ? <span className="sr-only">{tags}</span> : null}
            {item.kind === 'class' && px >= 76 ? <p className="mt-0.5 truncate text-[11px] opacity-85">{item.detail}</p> : null}
            {movedFrom && px >= 72 ? <p className="text-[11px]">Was {formatDayTime(movedFrom, tz)}</p> : null}
            {movedFrom && px < 72 ? <span className="sr-only">Was {formatDayTime(movedFrom, tz)}</span> : null}
          </>
        )}
      </div>
      {block && !block.done ? (
        <>
          {block.pinned ? <span className="sr-only">Pinned — Juggle won&apos;t move this</span> : null}
          <button
            type="button"
            onClick={() => onTogglePin(block.id)}
            disabled={pinDisabled}
            aria-label={`${block.pinned ? 'Unpin' : 'Pin'} ${block.title}`}
            title={pinDisabled ? 'Accept or undo the change first' : block.pinned ? "Pinned: Juggle won't move this" : 'Pin it so Juggle never moves it'}
            className={`absolute top-0.5 right-0.5 z-10 grid size-6 place-items-center rounded-full transition-opacity disabled:cursor-not-allowed ${
              block.pinned ? 'bg-brand-700 text-white' : 'bg-white/90 text-brand-800 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 disabled:hidden'
            }`}
          >
            <Icon name="lock" size={12} />
          </button>
        </>
      ) : null}
    </div>
  );
}
