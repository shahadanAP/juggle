// What the read-only AI-assistant connector (FR-21) can see. Plain functions over the saved
// UserState, so they're easy to test; the MCP endpoint only wraps them as tools.
import { DateTime } from 'luxon';
import { computeWeeklyLoad } from '../../../src/logic/index.js';
import type { ISODate, ISODateTime, LoadStatus, UserState } from '../../../src/types/index.js';
import { blocksInWeek, mondayOf, zoneOf } from './progress.js';

export interface RadarWeek {
  weekStart: ISODate;
  weekNumber: number;
  status: LoadStatus;
  loadPct: number;
  demandH: number;
  capacityH: number;
  confidence: 'confirmed' | 'estimated';
  topItems: string[];
  sameDayFlags: ISODate[];
  overWorkCap: boolean;
}

/** Crunch Radar: this week and every later week of the term. */
export function crunchRadar(state: UserState, nowMs: number): { timezone: string; weeks: RadarWeek[] } {
  const zone = zoneOf(state.input);
  const thisMonday = mondayOf(nowMs, zone);
  const weeks = computeWeeklyLoad(state.input)
    .filter((w) => w.weekStart >= thisMonday)
    .map((w) => ({
      weekStart: w.weekStart,
      weekNumber: w.weekNumber,
      status: w.status,
      loadPct: Math.round(100 * w.load),
      demandH: w.demandH,
      capacityH: w.capacityH,
      confidence: w.confidence,
      topItems: w.topItems,
      sameDayFlags: w.sameDayFlags,
      overWorkCap: w.overWorkCap,
    }));
  return { timezone: zone, weeks };
}

const local = (iso: string, zone: string) => DateTime.fromISO(iso, { zone }).toFormat("ccc d LLL, h:mm a");

/** This week's planned blocks, in order, with local times. */
export function thisWeek(state: UserState, nowMs: number) {
  const zone = zoneOf(state.input);
  const weekStart = mondayOf(nowMs, zone);
  const blocks = blocksInWeek(state.schedule?.blocks ?? [], weekStart, zone)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((b) => ({ title: b.title, kind: b.kind, start: b.start, end: b.end, local: `${local(b.start, zone)} – ${DateTime.fromISO(b.end, { zone }).toFormat('h:mm a')}`, done: b.done }));
  return { timezone: zone, weekStart, blocks, unplaced: (state.schedule?.unplaced ?? []).map((u) => ({ title: u.title, hours: u.hours, reason: u.reason })) };
}

export interface DeadlineItem {
  kind: 'course' | 'application';
  title: string;
  due: ISODateTime;
  local: string;
  weightPct?: number;
  type?: string;
}

/** Graded items and applications due in the next 14 days (not yet done or submitted). */
export function deadlines(state: UserState, nowMs: number, days = 14): { timezone: string; from: ISODateTime; to: ISODateTime; items: DeadlineItem[] } {
  const zone = zoneOf(state.input);
  const toMs = nowMs + days * 24 * 3600 * 1000;
  const inWindow = (iso: string | null | undefined): iso is string => {
    const t = iso ? Date.parse(iso) : NaN;
    return Number.isFinite(t) && t >= nowMs && t <= toMs;
  };
  const items: DeadlineItem[] = [];
  for (const c of state.input.courses ?? []) {
    for (const d of c.deliverables ?? []) {
      if (d.status === 'done' || !inWindow(d.due)) continue;
      items.push({ kind: 'course', title: `${c.code} ${d.title}`, due: d.due, local: local(d.due, zone), weightPct: d.weightPct, type: d.type });
    }
  }
  for (const a of state.input.applications ?? []) {
    if (a.submittedAt || a.stage !== 'researching' || !inWindow(a.deadline)) continue;
    items.push({ kind: 'application', title: `${a.company}: ${a.role}`, due: a.deadline, local: local(a.deadline, zone) });
  }
  items.sort((x, y) => x.due.localeCompare(y.due));
  return { timezone: zone, from: new Date(nowMs).toISOString(), to: new Date(toMs).toISOString(), items };
}
