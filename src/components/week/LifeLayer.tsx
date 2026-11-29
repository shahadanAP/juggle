import type { LifeBlock } from '../../logic/day';
import { formatTimeRange } from '../../lib/format';
import type { ISODate } from '../../types';
import { Glyph } from './Glyph';
import { hourOn } from './gridModel';

const iso = (ms: number) => new Date(ms).toISOString();

/**
 * Daily life behind a day's plan: travel, rest, meals, free time and the like, kept faint so classes,
 * work and study stay in front. Study is never planned over any of it.
 */
export function LifeLayer({ blocks, date, tz, range: [first, last], hourPx }: { blocks: LifeBlock[]; date: ISODate; tz: string; range: [number, number]; hourPx: number }) {
  return (
    <ul aria-label="Daily life" className="absolute inset-0">
      {blocks.map((b) => {
        const start = Math.max(first, hourOn(date, iso(b.startMs), tz));
        const end = Math.min(last, hourOn(date, iso(b.endMs), tz));
        if (end <= start) return null;
        const px = (end - start) * hourPx;
        const words = `${b.label}, ${formatTimeRange(iso(b.startMs), iso(b.endMs), tz)}`;
        return (
          <li
            key={`${b.kind}-${b.startMs}`}
            title={words}
            className={`absolute inset-x-1 overflow-hidden rounded-[4px] px-1 text-[10px] leading-tight font-medium text-ink-muted ${b.kind === 'free' ? 'border border-dashed border-line-strong' : 'bg-paper-sunk'}`}
            style={{ top: (start - first) * hourPx + 1, height: Math.max(px - 2, 2) }}
          >
            <span className={px >= 14 ? 'flex items-center gap-1 truncate' : px >= 9 ? 'flex items-center gap-0.5 truncate text-[9px] leading-[9px]' : 'sr-only'}>
              {/* Its own symbol first, so a column of travel, meals and rest reads at a glance. */}
              <Glyph name={b.kind} size={px >= 14 ? 11 : 9} className="shrink-0 text-ink-soft" />
              <span className="truncate">{b.label}</span>
            </span>
            <span className="sr-only">, {formatTimeRange(iso(b.startMs), iso(b.endMs), tz)}</span>
          </li>
        );
      })}
    </ul>
  );
}
