// Resolving a drop position on the timetable from raw screen coordinates: used by an in-grid block
// drag (GridBlock.tsx) and by dropping a new activity in from outside the grid (ActivityTray via
// WeekTimetable.tsx). Reads the real day columns' own positions rather than any width math, so it
// stays correct however wide a focused/widened day column is, or mid-resize.
import type { ISODate } from '../../types';

/** The day column whose horizontal range contains `clientX`, or `null` if it's over none of them
 * (e.g. the hour-label gutter). Every `GridDay` tags its own section with `data-date`. */
export function dayAtX(clientX: number): ISODate | null {
  const columns = document.querySelectorAll<HTMLElement>('[data-date]');
  for (const col of columns) {
    const rect = col.getBoundingClientRect();
    if (clientX >= rect.left && clientX < rect.right && col.dataset.date) return col.dataset.date as ISODate;
  }
  return null;
}

/** Hours after the grid's first shown hour, for a vertical position within a day column. Reads the
 * grid body's own rendered height and divides by the known hour span, rather than needing the
 * caller to pass in `hourPx` (which only `WeekTimetable` computes, from a DOM measurement of its
 * own) — so this works equally from inside the grid or from an external drop (the activity tray). */
export function hoursAtY(clientY: number, date: ISODate, hourSpan: number): number | null {
  const col = document.querySelector<HTMLElement>(`[data-date="${date}"]`);
  const body = col?.querySelector<HTMLElement>('[data-grid-body]');
  if (!body || hourSpan <= 0) return null;
  const rect = body.getBoundingClientRect();
  if (rect.height <= 0) return null;
  return ((clientY - rect.top) / rect.height) * hourSpan;
}
