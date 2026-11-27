import { formatDayTime, formatTimeRange } from '../../lib/format';
import type { ISODateTime } from '../../types';
import { Icon } from '../ui';
import { CATEGORY, categoryOf } from './category';
import type { Placed } from './gridModel';
import { PROTECTED_STRIPES } from './itemStyle';
import { itemKindLabel } from './weekText';

export interface GridBlockProps {
  placed: Placed;
  hourPx: number;
  tz: string;
  /** Faded because another kind is being looked at. */
  dimmed: boolean;
  movedFrom?: ISODateTime;
  added: boolean;
  pinDisabled: boolean;
  onTogglePin: (blockId: string) => void;
  onOpen: () => void;
}

/** One item on the timetable: height is its length, colour and word say what kind of time it is. */
export function GridBlock({ placed, hourPx, tz, dimmed, movedFrom, added, pinDisabled, onTogglePin, onOpen }: GridBlockProps) {
  const { item, top, height, lane, lanes } = placed;
  const look = CATEGORY[categoryOf(item)];
  const projected = item.kind === 'shift' && item.projected;
  const block = item.kind === 'block' ? item.block : undefined;
  const px = Math.max(24, height * hourPx - 3);
  const tight = px < 40;
  const time = formatTimeRange(item.start, item.end, tz);
  return (
    <li
      className="absolute px-0.5"
      style={{ top: top * hourPx + 1, height: px, left: `${(lane / lanes) * 100}%`, width: `${100 / lanes}%` }}
    >
      <div
        data-kind={item.kind}
        className={`group relative flex h-full flex-col overflow-hidden rounded-[10px] border-l-4 px-1.5 transition-[opacity,box-shadow] duration-200 hover:shadow-float ${look.stripe} ${look.soft} ${
          tight ? 'justify-center' : 'py-1'
        } ${projected ? 'border-y border-r border-dashed border-load-work-edge' : ''} ${movedFrom || added ? 'ring-2 ring-brand-700' : ''} ${dimmed ? 'opacity-25' : ''}`}
        style={item.kind === 'protected' ? { backgroundImage: PROTECTED_STRIPES } : undefined}
      >
        <button type="button" onClick={onOpen} aria-haspopup="dialog" aria-label={`${item.title}, ${time}: details`} className="absolute inset-0 rounded-[8px] focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-inset" />
        <p className={`pointer-events-none shrink-0 leading-tight font-bold break-words ${tight ? 'truncate text-[11px]' : 'line-clamp-2 text-xs'}`}>
          {item.kind === 'protected' ? <Icon name="lock" size={11} className="mr-0.5 inline -translate-y-px" /> : null}
          {item.title}
        </p>
        <p className={`nums pointer-events-none shrink-0 text-[11px] leading-tight ${tight ? 'sr-only' : ''}`}>{time}</p>
        <p className={`pointer-events-none flex flex-wrap items-center gap-1 text-[10.5px] leading-tight font-semibold opacity-85 ${px < 56 ? 'sr-only' : 'mt-0.5'}`}>
          <span>{itemKindLabel(item)}</span>
          {projected ? <span className="rounded-[4px] border border-dashed border-current px-1">est.</span> : null}
          {movedFrom ? <span className="rounded-[4px] bg-brand-700 px-1 text-white">Moved</span> : null}
          {added ? <span className="rounded-[4px] bg-brand-700 px-1 text-white">New</span> : null}
          {block?.done ? <span className="inline-flex items-center gap-0.5"><Icon name="check" size={10} />Done</span> : null}
        </p>
        {item.kind === 'class' ? <p className={`pointer-events-none truncate text-[10.5px] opacity-75 ${px < 76 ? 'sr-only' : ''}`}>{item.detail}</p> : null}
        {movedFrom ? <p className="pointer-events-none text-[10.5px] opacity-80">Was {formatDayTime(movedFrom, tz)}</p> : null}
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
    </li>
  );
}
