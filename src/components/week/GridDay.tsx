import { formatDate, formatHours, formatTime } from '../../lib/format';
import type { ISODate, ISODateTime } from '../../types';
import { CATEGORY } from './category';
import { GridBlock, type GridBlockProps } from './GridBlock';
import { busyHours, hourOn, placeDay } from './gridModel';
import type { WeekItem } from './weekModel';
import { GROUP_COLOR, type DueDetail } from '../today/dueDetails';
import { Icon } from '../ui';

export interface GridDayProps extends Pick<GridBlockProps, 'tz' | 'pinDisabled' | 'onTogglePin' | 'hourPx'> {
  date: ISODate;
  items: WeekItem[];
  due: DueDetail[];
  range: [number, number];
  now: ISODateTime;
  isToday: boolean;
  /** On a phone only the chosen day is shown. */
  chosen: boolean;
  isDimmed: (item: WeekItem) => boolean;
  movedFrom: Map<string, ISODateTime>;
  addedIds: Set<string>;
  onOpenItem: (item: WeekItem) => void;
  onOpenDue: (due: DueDetail) => void;
}

/** One day of the timetable: its heading, what is due, and its items placed by time. */
export function GridDay(props: GridDayProps) {
  const { date, items, due, range: [first, last], now, tz, hourPx, isToday, chosen } = props;
  const headId = `day-${date}`;
  const busy = busyHours(items);
  const nowHour = hourOn(date, now, tz);
  return (
    <section
      aria-labelledby={headId}
      className={`min-w-0 flex-col lg:flex ${chosen ? 'flex' : 'hidden'} ${isToday ? 'rounded-card bg-brand-50/70 ring-2 ring-brand-700' : 'lg:border-l lg:border-line'}`}
    >
      <h3 id={headId} className="flex h-[68px] flex-col items-center justify-center gap-0.5 text-center">
        <span className={`text-sm leading-none font-bold ${isToday ? 'text-brand-800' : 'text-ink'}`}>
          {formatDate(date, tz, { weekday: true }).split(',')[0]}
        </span>{' '}
        <span className="nums text-xs text-ink-muted">{formatDate(date, tz, { weekday: false })}</span>{' '}
        {isToday ? <span className="rounded-full bg-brand-700 px-2 py-px text-[11px] font-semibold text-white">Today</span> : (
          <span className="nums text-[11px] font-semibold text-ink-soft">{busy > 0 ? `${formatHours(busy)} booked` : 'Free'}</span>
        )}
      </h3>
      <ul aria-label="Due" className="flex h-[var(--due-day)] flex-col gap-1 px-1 lg:h-[var(--due-week)]">
        {due.map((d) => (
          <li key={d.due.key}>
            <button
              type="button"
              onClick={() => props.onOpenDue(d)}
              aria-haspopup="dialog"
              className="flex w-full items-center gap-1 rounded-full border border-over-line bg-over-bg px-1.5 py-1 text-left text-[11px] leading-tight font-bold text-over transition-transform hover:-translate-y-px"
            >
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${CATEGORY[GROUP_COLOR[d.group]].solid}`} />
              <span className="min-w-0 flex-1 truncate">{d.title}</span>
              <Icon name="flag" size={10} className="shrink-0" />
              <span className="sr-only">due {formatTime(d.due.due, tz)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="relative border-t border-line" style={{ height: (last - first) * hourPx }}>
        {Array.from({ length: last - first - 1 }, (_, i) => (
          <span key={i} aria-hidden="true" className="absolute inset-x-0 border-t border-line/70" style={{ top: (i + 1) * hourPx }} />
        ))}
        {items.length === 0 ? (
          <p className="absolute inset-x-1 top-3 rounded-control border border-dashed border-line-strong px-2 py-3 text-center text-xs text-ink-muted">Free day. Nothing planned.</p>
        ) : (
          <ul className="absolute inset-0">
            {placeDay(items, date, tz, first, last).map((placed) => {
              const blockId = placed.item.kind === 'block' ? placed.item.block.id : '';
              return (
                <GridBlock
                  key={placed.item.id}
                  placed={placed}
                  hourPx={hourPx}
                  tz={tz}
                  dimmed={props.isDimmed(placed.item)}
                  movedFrom={props.movedFrom.get(blockId)}
                  added={props.addedIds.has(blockId)}
                  pinDisabled={props.pinDisabled}
                  onTogglePin={props.onTogglePin}
                  onOpen={() => props.onOpenItem(placed.item)}
                />
              );
            })}
          </ul>
        )}
        {isToday && nowHour > first && nowHour < last ? (
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-over" style={{ top: (nowHour - first) * hourPx }}>
            <span className="absolute -top-[5px] -left-1 size-3 rounded-full bg-over" />
          </span>
        ) : null}
      </div>
    </section>
  );
}
