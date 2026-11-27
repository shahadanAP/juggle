import { DateTime } from 'luxon';
import { formatDate, formatHours, formatTime } from '../../lib/format';
import type { Course, ISODate } from '../../types';
import type { DueDetail } from '../today/dueDetails';
import { Icon } from '../ui';
import { DUE_CHIP, DUE_FOLD, dueTimeLabel, dueTone } from './dueTone';
import { GridBlock, type GridBlockProps } from './GridBlock';
import { isSitting, sittingItem, type ExamSitting } from './exams';
import { busyHours, hourOn, placeDay } from './gridModel';
import type { WeekItem } from './weekModel';

export interface GridDayProps extends Pick<GridBlockProps, 'tz' | 'now' | 'wide' | 'compact' | 'pinDisabled' | 'onTogglePin' | 'hourPx' | 'movedFrom' | 'addedIds'> {
  date: ISODate;
  items: WeekItem[];
  /** Midterms and finals written this day, drawn as blocks (tap opens the deadline). */
  sittings: ExamSitting[];
  courses: Course[];
  due: DueDetail[];
  range: [number, number];
  today: ISODate;
  isToday: boolean;
  /** Time of day now (hours), when this week holds today; null otherwise. */
  nowHour: number | null;
  /** Busy hours of the busiest day shown, to scale the little bar under each date. */
  maxBusy: number;
  /** On a phone only the chosen day is shown. */
  chosen: boolean;
  isDimmed: (item: WeekItem) => boolean;
  onOpenItem: (item: WeekItem) => void;
  onOpenDue: (due: DueDetail) => void;
  /** Show every deadline chip, not just the first two of a long list. */
  allDue: boolean;
  onAllDue: (all: boolean) => void;
}


const dueLabel = (d: DueDetail) => [d.course?.code, d.title].filter(Boolean).join(' ');

/** One day of the timetable: its date, what is due, and its items placed by time. */
export function GridDay(props: GridDayProps) {
  const { date, items, due, range: [first, last], now, tz, hourPx, isToday, chosen, nowHour, today } = props;
  const headId = `day-${date}`;
  const busy = busyHours(items);
  const day = DateTime.fromISO(date, { zone: tz });
  const height = (last - first) * hourPx;
  const nowY = nowHour !== null && nowHour > first && nowHour < last ? (nowHour - first) * hourPx : null;
  return (
    <section aria-labelledby={headId} className={`min-w-0 flex-col lg:flex lg:border-l lg:border-line ${chosen ? 'flex' : 'hidden'} ${isToday ? 'lg:bg-brand-50/50' : ''}`}>
      <div className="z-30 bg-paper-raised lg:sticky lg:top-0 lg:border-b lg:border-line">
        <h3 id={headId} className={`hidden h-[72px] flex-col items-center justify-center gap-1 lg:flex ${isToday ? 'bg-brand-50/50' : ''}`}>
          <span className="text-[11px] leading-none font-semibold tracking-wide text-ink-muted uppercase">{day.toFormat('ccc', { locale: 'en-US' })}</span>
          <span
            className={`nums grid place-items-center font-display leading-none font-bold ${isToday ? 'size-8 rounded-full bg-brand-700 text-lg text-white' : 'h-8 text-[22px] text-ink'}`}
          >
            {day.day}
          </span>
          <span className="sr-only">{formatDate(date, tz, { weekday: false })}, </span>
          {busy > 0 ? (
            <span className="flex flex-col items-center gap-0.5">
              <span aria-hidden="true" className="h-[3px] w-10 overflow-hidden rounded-full bg-paper-sunk">
                <span className="block h-full rounded-full bg-ink-soft" style={{ width: `${props.maxBusy ? (busy / props.maxBusy) * 100 : 0}%` }} />
              </span>
              <span className="nums text-[10px] leading-none text-ink-muted">
                {formatHours(Math.round(busy * 2) / 2)}
                <span className="sr-only"> booked</span>
              </span>
            </span>
          ) : (
            <span className="text-[10px] leading-none text-ink-muted">Free</span>
          )}
        </h3>
        {isToday ? <span className="sr-only">Today</span> : null}
        <ul aria-label="Due" className={`flex h-[var(--due-day)] flex-col items-start gap-1 px-1 lg:h-[var(--due-week)] lg:items-stretch ${isToday ? 'lg:bg-brand-50/50' : ''}`}>
          {(props.allDue || due.length <= DUE_FOLD ? due : due.slice(0, DUE_FOLD - 1)).map((d) => {
            const tone = dueTone(d.due.due, today, tz, now);
            const when = dueTimeLabel(d.due.due, today, tz);
            return (
              <li key={d.due.key} className="max-w-full">
                <button
                  type="button"
                  onClick={() => props.onOpenDue(d)}
                  aria-haspopup="dialog"
                  aria-label={`${dueLabel(d)}, due ${DateTime.fromISO(d.due.due, { zone: tz }).toFormat('ccc', { locale: 'en-US' })} ${formatTime(d.due.due, tz)}`}
                  title={`${dueLabel(d)}, due ${formatTime(d.due.due, tz)}`}
                  className={`inline-flex h-8 max-w-full items-center gap-1 rounded-[8px] px-2 text-left text-[11px] leading-none font-semibold transition-transform hover:-translate-y-px lg:flex lg:h-9 lg:w-full lg:items-start lg:px-1.5 lg:py-1 lg:leading-tight ${DUE_CHIP[tone]} ${tone === 'past' ? 'opacity-70' : ''}`}
                >
                  <span className="min-w-0 truncate lg:line-clamp-2 lg:whitespace-normal lg:break-normal">
                    {when ? <span className="nums">{when} </span> : null}
                    {dueLabel(d)}
                  </span>
                </button>
              </li>
            );
          })}
          {due.length > DUE_FOLD ? (
            <li>
              <button
                type="button"
                aria-expanded={props.allDue}
                onClick={() => props.onAllDue(!props.allDue)}
                className="flex h-8 w-full items-center justify-center rounded-[8px] px-2 text-[11px] font-semibold text-brand-700 hover:bg-paper-sunk lg:h-9"
              >
                {props.allDue ? 'Show fewer' : `+${due.length - (DUE_FOLD - 1)} more due`}
              </button>
            </li>
          ) : null}
        </ul>
      </div>
      <div className="relative isolate border-t border-line lg:border-t-0" style={{ height }}>
        {Array.from({ length: last - first }, (_, i) => (
          <span key={i} aria-hidden="true">
            {i > 0 ? <span className="absolute inset-x-0 border-t border-line/70" style={{ top: i * hourPx }} /> : null}
            <span className="absolute inset-x-0 border-t border-dashed border-line/35" style={{ top: (i + 0.5) * hourPx }} />
          </span>
        ))}
        {isToday && nowY !== null ? <span aria-hidden="true" className="absolute inset-x-0 top-0 bg-paper-sunk/40" style={{ height: nowY }} /> : null}
        {items.length === 0 && props.sittings.length === 0 ? (
          <p className="absolute inset-x-0 top-6 text-center text-xs text-ink-muted lg:sr-only">Nothing planned</p>
        ) : (
          <ul className="absolute inset-0">
            {placeDay([...items, ...props.sittings.map(sittingItem)], date, tz, first, last).map((placed) => (
              <GridBlock
                key={placed.run.key}
                placed={placed}
                hourPx={hourPx}
                tz={tz}
                now={now}
                wide={props.wide}
                compact={props.compact}
                dimmed={placed.run.items.every((i) => props.isDimmed(i))}
                movedFrom={props.movedFrom}
                addedIds={props.addedIds}
                pinDisabled={props.pinDisabled}
                onTogglePin={props.onTogglePin}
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
        {due.map((d) => {
          // Only deadlines inside the hours shown get a marker; the chip above covers the rest.
          const at = hourOn(date, d.due.due, tz);
          const tone = dueTone(d.due.due, today, tz, now);
          // An exam already shows as its sitting block.
          if (at < first || at > last || tone === 'past' || props.sittings.some((x) => x.dueKey === d.due.key)) return null;
          const urgent = tone === 'now' || tone === 'today';
          return (
            <div key={d.due.key} aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-[250] h-0" style={{ top: Math.min((at - first) * hourPx, height - 1) }}>
              <span className={`absolute inset-x-0 -top-px border-t-[1.5px] border-dashed ${urgent ? 'border-due-now' : 'border-load-work-edge'}`} />
              {props.wide ? null : (
                <span className={`nums absolute right-8 -top-2 max-w-[45%] truncate rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold shadow-card ${DUE_CHIP[tone]}`}>
                  {formatTime(d.due.due, tz)} {d.title}
                </span>
              )}
              <button
                type="button"
                tabIndex={-1}
                onClick={() => props.onOpenDue(d)}
                className="pointer-events-auto absolute right-0 grid size-8 -translate-y-1/2 place-items-center"
              >
                <span className={`grid size-4 place-items-center rounded-[4px] text-white ring-2 ring-paper-raised ${urgent ? 'bg-due-now' : 'bg-load-work-edge'}`}>
                  <Icon name="flag" size={10} />
                </span>
              </button>
            </div>
          );
        })}
        {nowY !== null ? (
          isToday ? (
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-[300] h-[2px] bg-due-now" style={{ top: nowY - 1 }}>
              <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-due-now" />
            </span>
          ) : props.wide ? (
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-[300] h-px bg-due-now/30" style={{ top: nowY }} />
          ) : null
        ) : null}
      </div>
    </section>
  );
}
