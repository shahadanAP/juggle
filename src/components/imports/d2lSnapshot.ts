/**
 * What the Chrome extension read from D2L, as the same calendar events a D2L feed gives. So the
 * existing paths take it as is: course matching and "already in your plan" (readCalendar), and
 * setting up courses from D2L (coursesFromCalendar). Pure.
 */
import type { D2lSnapshot } from '../../types';
import type { CalendarEvent } from './d2lModel';
import { plural } from './rows';

/** A course code somewhere in a D2L name: "SENG 511", "SENG-511", "SENG511". */
const HAS_CODE = /\b[A-Za-z]{2,5}\s*-?\s*\d{3}(?!\d)/;
/** D2L codes like "SENG511L01_F2026" → "SENG 511". */
const CODE_START = /^\s*([A-Za-z]{2,5})[\s_-]*(\d{3})(?!\d)/;

/**
 * Where the course is named, the way D2L's calendar feed names it ("SENG 511 L01 - (Fall 2026) -
 * Project Management"), so matching works the same as for the feed.
 */
export function courseLocation(course: Pick<D2lSnapshot['courses'][number], 'code' | 'name'>): string {
  if (HAS_CODE.test(course.name)) return course.name.trim();
  const m = CODE_START.exec(course.code);
  if (m) return `${m[1].toUpperCase()} ${m[2]}${course.name.trim() ? ` - ${course.name.trim()}` : ''}`;
  return course.name.trim() || course.code.trim();
}

export interface SnapshotEvents {
  events: CalendarEvent[];
  /** Items D2L has no due date for: a calendar can't hold them, so they're counted, not listed. */
  undated: number;
}

/** The snapshot's due dates as calendar events (one per item, titled "… - Due" like D2L's feed). */
export function eventsFromSnapshot(snapshot: D2lSnapshot): SnapshotEvents {
  const where = new Map(snapshot.courses.map((c) => [c.orgUnitId, courseLocation(c)]));
  const events: CalendarEvent[] = [];
  let undated = 0;
  for (const item of snapshot.items) {
    if (!item.due) {
      undated++;
      continue;
    }
    const location = where.get(item.orgUnitId);
    events.push({
      uid: item.id,
      title: `${item.title.trim()} - Due`,
      start: item.due,
      end: item.due,
      ...(location ? { location } : {}),
    });
  }
  return { events, undated };
}

/** "5 courses, 23 due dates": what the extension last read, for the status line. */
export function snapshotCounts(snapshot: D2lSnapshot): { courses: number; due: number } {
  return { courses: snapshot.courses.length, due: snapshot.items.filter((i) => i.due).length };
}

/** "just now", "5 min ago", "2 h ago", "3 days ago". */
export function ago(iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (!Number.isFinite(min) || min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return plural(Math.round(h / 24), 'day') + ' ago';
}
