import { formatHours, hoursBetween } from '../../lib/format';
import type { Course, ISODate } from '../../types';
import { blockCourse } from '../week/itemStyle';
import type { WeekItem } from '../week/weekModel';
import { DayBars, DayTicks } from './DayBars';
import { DayFree } from './DayFree';
import { daySpans, freeGaps, hourlyLoad, LOAD_KINDS, loadTotals } from './dayLoadModel';
import { KIND_NAME } from './dayLoadStyle';
import { DayTags } from './DayTags';
import { layoutTags, NARROWEST } from './dayTagLayout';
import { useWidth } from './useWidth';

/**
 * How busy today is and with what: hours booked, then a bar for each hour of the day with a tag naming
 * the class, shift or study over it. The dashed line is now.
 */
export function DayLoad({ items, date, now, tz, courses }: { items: WeekItem[]; date: ISODate; now: string; tz: string; courses: Course[] }) {
  const [chart, width] = useWidth(NARROWEST);
  if (items.length === 0) return null;
  const hours = hourlyLoad(items, date, tz, now);
  const totals = loadTotals(hours);
  const kinds = LOAD_KINDS.filter((k) => totals[k] > 0);
  const booked = kinds.reduce((sum, k) => sum + totals[k], 0);
  const summary = `Your day: ${formatHours(booked)} booked. ${kinds.map((k) => `${KIND_NAME[k]} ${formatHours(totals[k])}`).join(', ')}.`;
  // Study blocks are tagged by course code, which is short; the full title shows on the column and tag.
  const spans = daySpans(items, (i) => (i.kind === 'block' ? blockCourse(i.block, courses)?.course.code : undefined) ?? i.title);
  const from = Date.parse(hours[0].start);
  const tags = layoutTags(spans, from, hours.length, (s) => `${KIND_NAME[s.kind]} · ${formatHours(hoursBetween(s.start, s.end))}`, width);
  const to = from + hours.length * 3_600_000;
  const nowAt = (Date.parse(now) - from) / (to - from);

  return (
    <section ref={chart} aria-labelledby="day-load-title" className="mb-6">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 id="day-load-title" className="meta text-ink-muted">Your day</h3>
        <p className="nums text-sm text-ink-muted">
          <span className="font-semibold text-ink">{formatHours(booked)}</span> booked
        </p>
      </div>
      <DayTags tags={tags} />
      <div className="relative">
        <DayBars hours={hours} spans={spans} tz={tz} label={summary} />
        <DayFree gaps={freeGaps(items, from, to)} from={from} to={to} />
        {nowAt >= 0 && nowAt <= 1 ? (
          <span aria-hidden="true" className="pointer-events-none absolute -top-1.5 -bottom-2 z-10 border-l-2 border-dashed border-brand-700" style={{ left: `${nowAt * 100}%` }} />
        ) : null}
      </div>
      <DayTicks hours={hours} now={now} nowAt={nowAt} tz={tz} width={width} />
    </section>
  );
}
