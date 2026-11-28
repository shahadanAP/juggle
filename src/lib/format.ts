/**
 * Formatting helpers for hours, percentages, dates and times.
 * Times are stored as UTC ISO strings and shown in the user's zone (default America/Edmonton).
 * Pass `input.profile.timezone` as `tz` whenever you have it.
 */
import { DateTime } from 'luxon';
import type { HHMM, ISODate, ISODateTime } from '../types';

export const DEFAULT_TIMEZONE = 'America/Edmonton';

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

/** "Wed, Oct 21". Add `{ year: true }` for "Wed, Oct 21, 2026". */
export function formatDate(
  value: ISODate | ISODateTime,
  tz: string = DEFAULT_TIMEZONE,
  opts: { year?: boolean; weekday?: boolean } = {},
): string {
  const dt = inZone(value, tz);
  if (!dt.isValid) return '–';
  const weekday = opts.weekday === false ? '' : 'ccc, ';
  return dt.toFormat(`${weekday}LLL d${opts.year ? ', yyyy' : ''}`, { locale: 'en-US' });
}

/** "6 pm", "9:30 am". */
export function formatTime(value: ISODateTime, tz: string = DEFAULT_TIMEZONE): string {
  const dt = inZone(value, tz);
  if (!dt.isValid) return '–';
  const fmt = dt.minute === 0 ? 'h a' : 'h:mm a';
  return dt.toFormat(fmt, { locale: 'en-US' }).toLowerCase();
}

/** "Thu 9 am". */
export function formatDayTime(value: ISODateTime, tz: string = DEFAULT_TIMEZONE): string {
  const dt = inZone(value, tz);
  if (!dt.isValid) return '–';
  return `${dt.toFormat('ccc', { locale: 'en-US' })} ${formatTime(value, tz)}`;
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

/** A Monday-to-Sunday range: "Oct 19 – 25" or "Oct 26 – Nov 1". */
export function formatWeekRange(weekStart: ISODate): string {
  const start = DateTime.fromISO(weekStart);
  if (!start.isValid) return '–';
  const end = start.plus({ days: 6 });
  const left = start.toFormat('LLL d', { locale: 'en-US' });
  const right = end.month === start.month ? end.toFormat('d') : end.toFormat('LLL d', { locale: 'en-US' });
  return `${left} – ${right}`;
}

/** "Week 7 · Oct 19 – 25". */
export function formatWeekLabel(weekNumber: number, weekStart: ISODate): string {
  return `Week ${weekNumber} · ${formatWeekRange(weekStart)}`;
}

/** The local calendar date of a UTC instant, e.g. '2026-10-22T00:00:00Z' → '2026-10-21' in Calgary. */
export function toLocalDate(value: ISODateTime, tz: string = DEFAULT_TIMEZONE): ISODate {
  return inZone(value, tz).toISODate() ?? '';
}

/** The Monday of the week containing `value` (in `tz`), as 'YYYY-MM-DD'. */
export function weekStartOf(value: ISODate | ISODateTime, tz: string = DEFAULT_TIMEZONE): ISODate {
  return inZone(value, tz).startOf('week').toISODate() ?? '';
}

/** Local wall time → UTC ISO: ('2026-10-21', '18:00') → '2026-10-22T00:00:00Z'. */
export function localToUtcIso(date: ISODate, time: HHMM, tz: string = DEFAULT_TIMEZONE): ISODateTime {
  const dt = DateTime.fromISO(`${date}T${time}`, { zone: tz });
  return dt.toUTC().toISO({ suppressMilliseconds: true }) ?? '';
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
