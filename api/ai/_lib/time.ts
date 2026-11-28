// Local wall-clock → UTC helpers shared by the AI readers. The model reports times as written on
// the page; code converts them, so offsets always come from the tz database (DST-safe).
import { DateTime } from 'luxon';

/** Juggle's default zone. Alberta stays on UTC-6 from Nov 2026; the tz database knows this. */
export const CALGARY_ZONE = 'America/Edmonton';
/** A date with no time means end of day (same convention as the seed labels and the front end). */
export const DEFAULT_DUE_TIME = '23:59';

/** '9:30' → '09:30'; null for anything that isn't a valid 24-hour time. */
export function normaliseHHMM(value: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

/** 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:mm' local time in `zone` → UTC ISO; null when it can't be read. */
export function localDueToUtc(dueLocal: string, zone: string = CALGARY_ZONE): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}:\d{2}))?$/.exec(dueLocal.trim());
  if (!m) return null;
  const time = normaliseHHMM(m[2] ?? DEFAULT_DUE_TIME);
  if (!time) return null;
  const dt = DateTime.fromISO(`${m[1]}T${time}`, { zone });
  if (!dt.isValid) return null;
  return dt.toUTC().toISO({ suppressMilliseconds: true });
}

/** True for a real IANA zone name such as 'America/Toronto'. */
export function isValidZone(zone: string): boolean {
  return DateTime.now().setZone(zone).isValid;
}
