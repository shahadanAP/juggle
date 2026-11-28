import { DateTime } from 'luxon';
import type { ISODate } from '../../types';

export const GRID_FROM = 8;
export const GRID_TO = 22; // the last hour shown starts at 21

const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'am' : 'pm'}`;
export const cellKey = (day: number, hour: number) => `${day}-${hour}`;

/** The free hours the grid holds, one list of hours per day. */
export const hoursByDay = (cells: ReadonlySet<string>): number[][] =>
  Array.from({ length: 7 }, (_, d) => Array.from({ length: GRID_TO - GRID_FROM }, (_, i) => GRID_FROM + i).filter((h) => cells.has(cellKey(d, h))));

/** A week of hours to tap: a lit cell means free. For people who don't use Juggle. */
export function FreeGrid({ weekStart, cells, onChange }: { weekStart: ISODate; cells: ReadonlySet<string>; onChange: (next: Set<string>) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => DateTime.fromISO(weekStart).plus({ days: i }));
  const toggle = (key: string) => {
    const next = new Set(cells);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onChange(next);
  };
  const hours = Array.from({ length: GRID_TO - GRID_FROM }, (_, i) => GRID_FROM + i);
  return (
    <div role="group" aria-label="Tap the hours they are free" className="overflow-x-auto">
      <div className="grid grid-cols-[2.5rem_repeat(7,minmax(0,1fr))] gap-px text-center text-xs">
        <span />
        {days.map((d) => (
          <span key={d.toISODate()} className="pb-1 font-bold text-ink-soft">
            {d.toFormat('ccc', { locale: 'en-US' })}
            <span className="nums block text-[11px] font-medium text-ink-muted">{d.day}</span>
          </span>
        ))}
        {hours.map((h) => (
          <div key={h} className="contents">
            <span className="nums pr-1 text-right text-[11px] leading-7 text-ink-muted">{hourLabel(h)}</span>
            {days.map((d, di) => {
              const on = cells.has(cellKey(di, h));
              return (
                <button
                  key={di}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${d.toFormat('cccc d', { locale: 'en-US' })}, ${hourLabel(h)}: ${on ? 'free' : 'not free'}`}
                  onClick={() => toggle(cellKey(di, h))}
                  className={`h-7 rounded-[4px] border ${on ? 'border-ok bg-ok text-white' : 'border-line bg-paper-sunk hover:bg-brand-50'}`}
                >
                  <span aria-hidden="true">{on ? '✓' : ''}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
