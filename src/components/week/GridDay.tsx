import { DateTime } from 'luxon';
import { formatDate } from '../../lib/format';
import type { Course, ISODate } from '../../types';
import type { LifeBlock } from '../../logic/day';
import type { DueDetail } from '../today/dueDetails';
import { DueCell } from './DueCell';
import { isSitting, sittingItem, type ExamSitting } from './exams';
import { GridBlock, type GridBlockProps } from './GridBlock';
import { GridEmptyAdd } from './GridEmptyAdd';
import { placeDay } from './gridModel';
import { LifeLayer } from './LifeLayer';
import type { WeekItem } from './weekModel';

export interface GridDayProps extends Pick<GridBlockProps, 'tz' | 'now' | 'detail' | 'peek' | 'pinDisabled' | 'onTogglePin' | 'hourPx' | 'movedFrom' | 'addedIds'> {
  /** `undefined` disables dragging for the whole day (phones). A block decides on its own whether it
   * personally qualifies (single, undone, non-buffer) — see GridBlock. `date` is the day the pointer
   * is over right now, which may be a different day than the block started on. */
  onMoveBlock?: (blockId: string, deltaMinutes: number, date: ISODate) => { ok: boolean; reason?: string };
  onDropBlock?: (blockId: string, deltaMinutes: number, date: ISODate) => void;
  /** Dropped on the delete zone: remove the block entirely. Only offered alongside onMoveBlock. */
  onDeleteBlock?: (blockId: string) => void;
  onDragStateChange?: (state: { dragging: boolean; armed: boolean }) => void;
  /** Rearrange mode, desktop only: shows the dashed "+" quick-add cell over empty grid space. */
  onAddHere?: () => void;
  date: ISODate;
  items: WeekItem[];
  /** Midterms and finals written this day, drawn as blocks (tap opens the deadline). */
  sittings: ExamSitting[];
  /** This day's travel, meals, rest and free time; empty when hidden. */
  life: LifeBlock[];
  courses: Course[];
  due: DueDetail[];
  /** Whether any day shown has something due, so every column keeps the same rows. */
  dueRow: boolean;
  range: [number, number];
  today: ISODate;
  isToday: boolean;
  /** Time of day now (hours), when this week holds today; null otherwise. */
  nowHour: number | null;
  /** Day view (and phones): only the chosen day is shown, on every screen size. */
  single?: boolean;
  /** On a phone only the chosen day is shown. */
  chosen: boolean;
  /** This day has been widened. */
  focused: boolean;
  onFocus: () => void;
  isDimmed: (item: WeekItem) => boolean;
  onOpenItem: (item: WeekItem) => void;
  onOpenDue: (due: DueDetail) => void;
  onOpenManyDue: (due: DueDetail[]) => void;
}

/** One day of the timetable: its date (tap to widen the day), what is due, and its items by time. */
export function GridDay(props: GridDayProps) {
  const { date, items, due, range: [first, last], now, tz, hourPx, isToday, chosen, nowHour, today, focused } = props;
  const headId = `day-${date}`;
  const day = DateTime.fromISO(date, { zone: tz });
  // Whole pixels, so hour lines and the now line render as crisp 1px lines, not blurred across two.
  const nowY = nowHour !== null && nowHour >= first && nowHour < last ? Math.round((nowHour - first) * hourPx) : null;
  const placed = placeDay([...items, ...props.sittings.map(sittingItem)], date, tz, first, last);
  return (
    <section
      aria-labelledby={headId}
      data-date={date}
      className={`min-w-0 flex-col lg:border-l lg:border-line ${props.single ? '' : 'lg:flex'} ${chosen ? 'flex' : 'hidden'} ${focused ? 'lg:bg-brand-50/60' : ''}`}
    >
      <h3 id={headId} className={props.single ? 'sr-only' : 'hidden h-14 lg:block'}>
        <button type="button" aria-pressed={focused} onClick={props.onFocus} title={focused ? 'Back to the whole week' : 'Widen this day'} className={`flex size-full flex-col items-start justify-center gap-0.5 px-2.5 transition-colors hover:bg-paper-sunk ${isToday ? 'bg-paper-sunk' : ''}`}>
          <span className="text-[10px] font-semibold tracking-wide text-ink-muted uppercase">{day.toFormat('ccc', { locale: 'en-US' })}</span>
          <span className="nums font-display text-xl leading-none font-semibold text-ink">{day.day}</span>
          <span className="sr-only">{formatDate(date, tz, { weekday: false })}</span>
          {items.length === 0 ? <span className="sr-only">Free</span> : null}
        </button>
      </h3>
      {isToday ? <span className="sr-only">Today</span> : null}
      {props.dueRow ? (
        <div className="border-t border-line">
          <DueCell due={due} detail={props.detail} today={today} now={now} tz={tz} onOpen={props.onOpenDue} onOpenMany={props.onOpenManyDue} />
        </div>
      ) : null}
      <div data-grid-body className="relative isolate border-t border-line has-[[data-testid=peek]]:z-20" style={{ height: (last - first) * hourPx }}>
        {Array.from({ length: last - first - 1 }, (_, i) => (
          <span key={i} aria-hidden="true" className="absolute inset-x-0 border-t border-line" style={{ top: Math.round((i + 1) * hourPx) }} />
        ))}
        {isToday && nowY !== null ? <span aria-hidden="true" className="absolute inset-x-0 top-0 bg-paper-sunk/50" style={{ height: nowY }} /> : null}
        {props.onAddHere ? <GridEmptyAdd hourPx={hourPx} hours={last - first} onAdd={props.onAddHere} /> : null}
        {props.life.length > 0 ? <LifeLayer blocks={props.life} date={date} tz={tz} range={props.range} hourPx={hourPx} /> : null}
        {placed.length === 0 ? (
          <p className="absolute inset-x-0 top-6 text-center text-xs text-ink-muted lg:sr-only">Nothing planned</p>
        ) : (
          <ul className="absolute inset-0">
            {placed.map((p) => (
              <GridBlock
                key={p.run.key}
                placed={p}
                hourPx={hourPx}
                hours={last - first}
                tz={tz}
                now={now}
                detail={props.detail}
                peek={props.detail ? null : props.peek}
                dimmed={p.run.items.every((i) => props.isDimmed(i))}
                movedFrom={props.movedFrom}
                addedIds={props.addedIds}
                pinDisabled={props.pinDisabled}
                onTogglePin={props.onTogglePin}
                drag={
                  props.onMoveBlock && props.onDropBlock
                    ? {
                        check: (deltaMinutes, dropDate) => props.onMoveBlock!(p.run.items[0].kind === 'block' ? p.run.items[0].block.id : '', deltaMinutes, dropDate),
                        onDrop: (deltaMinutes, dropDate) => props.onDropBlock!(p.run.items[0].kind === 'block' ? p.run.items[0].block.id : '', deltaMinutes, dropDate),
                        onDelete: props.onDeleteBlock ? () => props.onDeleteBlock!(p.run.items[0].kind === 'block' ? p.run.items[0].block.id : '') : undefined,
                      }
                    : undefined
                }
                onDragStateChange={props.onDragStateChange}
                onOpen={(item) => {
                  const sitting = isSitting(item) ? props.sittings.find((x) => x.id === item.id) : undefined;
                  const detail = sitting && due.find((d) => d.due.key === sitting.dueKey);
                  if (detail) props.onOpenDue(detail);
                  else props.onOpenItem(item);
                }}
                courses={props.courses}
              />
            ))}
          </ul>
        )}
        {nowY !== null && isToday ? (
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-[300] h-[2px] bg-due-now shadow-[0_0_0_1.5px_white]" style={{ top: nowY - 1 }}>
            <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-due-now ring-2 ring-white" />
          </span>
        ) : nowY !== null ? (
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-[300] border-t border-ink/20" style={{ top: nowY }} />
        ) : null}
      </div>
    </section>
  );
}
