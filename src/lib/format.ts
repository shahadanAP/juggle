/**
 * Formatting helpers for hours, percentages, dates and times.
 * Times are stored as UTC ISO strings and shown in the user's zone (default America/Edmonton).
 * Pass `input.profile.timezone` as `tz` whenever you have it.
 */
import { DateTime } from 'luxon';
import type { HHMM, ISODate, ISODateTime } from '../types';

export const DEFAULT_TIMEZONE = 'America/Edmonton';

/**
 * These helpers are pure (same value + zone → same text) and screens call them for every block on
 * every render, so results are remembered. Bounded: the cache starts over once it gets big.
 */
const MAX_CACHED = 4000;
function memo(fn: (...args: string[]) => string): (...args: string[]) => string {
  const cache = new Map<string, string>();
  return (...args: string[]) => {
    const key = args.join('|');
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const out = fn(...args);
    if (cache.size >= MAX_CACHED) cache.clear();
    cache.set(key, out);
    return out;
  };
}

function inZone(value: ISODate | ISODateTime, tz: string): DateTime {
  // Date-only strings are read as a local date in `tz`; strings with an offset are converted to `tz`.
  return DateTime.fromISO(value, { zone: tz });
}

function trimNumber(n: number, decimals = 1): string {
  const factor = 10 ** decimals;
  const rounded = Math.round(n * factor) / factor;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(decimals);
}

/** 0 → "0 h", 0.5 → "30 min", 1 → "1 h", 40.5 → "40.5 h", 2.25 → "2.3 h". */
export function formatHours(hours: number): string {
  if (!Number.isFinite(hours)) return '–';
  const abs = Math.abs(hours);
  if (abs > 0 && abs < 1) return `${Math.round(hours * 60)} min`;
  return `${trimNumber(hours)} h`;
}

/** A ratio as a whole percentage: 1.124 → "112%". */
export function formatPercent(ratio: number): string {
  if (!Number.isFinite(ratio)) return '–';
  return `${Math.round(ratio * 100)}%`;
}

/** A week's load as a percentage that never reads 100% for an overloaded (>1.0) week. */
export function formatLoad(load: number): string {
  if (!Number.isFinite(load)) return '–';
  const p = Math.round(load * 100);
  return `${load > 1 ? Math.max(101, p) : p}%`;
}

const dateText = memo((value: string, tz: string, flags: string): string => {
  const dt = inZone(value, tz);
  if (!dt.isValid) return '–';
  const weekday = flags[1] === '0' ? '' : 'ccc, ';
  return dt.toFormat(`${weekday}LLL d${flags[0] === '1' ? ', yyyy' : ''}`, { locale: 'en-US' });
});

/** "Wed, Oct 21". Add `{ year: true }` for "Wed, Oct 21, 2026". */
export function formatDate(
  value: ISODate | ISODateTime,
  tz: string = DEFAULT_TIMEZONE,
  opts: { year?: boolean; weekday?: boolean } = {},
): string {
  return dateText(value, tz, `${opts.year ? 1 : 0}${opts.weekday === false ? 0 : 1}`);
}

const timeText = memo((value: string, tz: string): string => {
  const dt = inZone(value, tz);
  if (!dt.isValid) return '–';
  const fmt = dt.minute === 0 ? 'h a' : 'h:mm a';
  return dt.toFormat(fmt, { locale: 'en-US' }).toLowerCase();
});

/** "6 pm", "9:30 am". */
export function formatTime(value: ISODateTime, tz: string = DEFAULT_TIMEZONE): string {
  return timeText(value, tz);
}

/** "Thu 9 am". */
const dayTimeText = memo((value: string, tz: string): string => {
  const dt = inZone(value, tz);
  if (!dt.isValid) return '–';
  return `${dt.toFormat('ccc', { locale: 'en-US' })} ${formatTime(value, tz)}`;
});

export function formatDayTime(value: ISODateTime, tz: string = DEFAULT_TIMEZONE): string {
  return dayTimeText(value, tz);
}

/** "Wed, Oct 21, 6 pm". */
export function formatDateTime(value: ISODateTime, tz: string = DEFAULT_TIMEZONE): string {
  return `${formatDate(value, tz)}, ${formatTime(value, tz)}`;
}

/** "6 – 8 pm" when both ends share am/pm, else "11 am – 1 pm". */
export function formatTimeRange(start: ISODateTime, end: ISODateTime, tz: string = DEFAULT_TIMEZONE): string {
  const a = formatTime(start, tz);
  const b = formatTime(end, tz);
  const suffixA = a.slice(-2);
  const suffixB = b.slice(-2);
  if (suffixA === suffixB) return `${a.slice(0, -3)} – ${b}`;
  return `${a} – ${b}`;
}

const weekRange = memo((weekStart: string): string => {
  const start = DateTime.fromISO(weekStart);
  if (!start.isValid) return '–';
  const end = start.plus({ days: 6 });
  const left = start.toFormat('LLL d', { locale: 'en-US' });
  const right = end.month === start.month ? end.toFormat('d') : end.toFormat('LLL d', { locale: 'en-US' });
  return `${left} – ${right}`;
});
/** A Monday-to-Sunday range: "Oct 19 – 25" or "Oct 26 – Nov 1". */
export function formatWeekRange(weekStart: ISODate): string {
  return weekRange(weekStart);
}

/** "Week 7 · Oct 19 – 25". */
export function formatWeekLabel(weekNumber: number, weekStart: ISODate): string {
  return `Week ${weekNumber} · ${formatWeekRange(weekStart)}`;
}

/** The local calendar date of a UTC instant, e.g. '2026-10-22T00:00:00Z' → '2026-10-21' in Calgary. */
const localDate = memo((value: string, tz: string): string => inZone(value, tz).toISODate() ?? '');
export function toLocalDate(value: ISODateTime, tz: string = DEFAULT_TIMEZONE): ISODate {
  return localDate(value, tz);
}

/** The Monday of the week containing `value` (in `tz`), as 'YYYY-MM-DD'. */
const weekStart = memo((value: string, tz: string): string => inZone(value, tz).startOf('week').toISODate() ?? '');
export function weekStartOf(value: ISODate | ISODateTime, tz: string = DEFAULT_TIMEZONE): ISODate {
  return weekStart(value, tz);
}

/** Local wall time → UTC ISO: ('2026-10-21', '18:00') → '2026-10-22T00:00:00Z'. */
const utcIso = memo((date: string, time: string, tz: string): string => {
  const dt = DateTime.fromISO(`${date}T${time}`, { zone: tz });
  return dt.toUTC().toISO({ suppressMilliseconds: true }) ?? '';
});
export function localToUtcIso(date: ISODate, time: HHMM, tz: string = DEFAULT_TIMEZONE): ISODateTime {
  return utcIso(date, time, tz);
}

/** The current instant as a UTC ISO string (no milliseconds). */
export function nowIso(): ISODateTime {
  return DateTime.utc().startOf('second').toISO({ suppressMilliseconds: true }) ?? '';
}

/** Today's date in `tz`. */
export function todayIso(tz: string = DEFAULT_TIMEZONE): ISODate {
  return DateTime.now().setZone(tz).toISODate() ?? '';
}

/** Hours between two ISO instants (real elapsed time, DST-safe). */
export function hoursBetween(start: ISODateTime, end: ISODateTime): number {
  return DateTime.fromISO(end).diff(DateTime.fromISO(start), 'hours').hours;
}
