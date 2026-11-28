// Test-only helpers for src/playbooks tests.
import { DateTime } from 'luxon';
import type { Course, Deliverable, PlannerInput, WeekLoad } from '../../types/index.js';
import { emptyPlannerInput } from '../setup.js';

/**
 * An Edmonton wall-clock time ('2026-12-01T12:00') as a UTC ISO string. Tests use this instead of
 * hard-coded offsets because time-zone data differs between machines (tzdata 2026e keeps Alberta
 * on UTC−6 after Nov 1, 2026; older data switches back to UTC−7).
 */
export function edm(local: string): string {
  return DateTime.fromISO(local, { zone: 'America/Edmonton' }).toUTC().toISO({ suppressMilliseconds: true }) ?? '';
}

export function baseInput(over: Partial<PlannerInput> = {}): PlannerInput {
  return { ...emptyPlannerInput({ start: '2026-09-07', end: '2026-12-11', breakWeeks: ['2026-11-09'] }), ...over };
}

export function deliverable(over: Partial<Deliverable> & { id: string }): Deliverable {
  return {
    courseId: 'c1',
    title: 'Assignment 1',
    type: 'assignment',
    due: '2026-10-21T23:59:00Z',
    weightPct: 10,
    status: 'scheduled',
    ...over,
  };
}

export function course(over: Partial<Course> & { id: string }): Course {
  return {
    code: 'FNCE 341',
    name: 'Finance',
    credits: 3,
    difficulty: 'normal',
    targetBand: 'A',
    classMeetings: [],
    deliverables: [],
    ...over,
  };
}

export function week(over: Partial<WeekLoad> & { weekStart: string }): WeekLoad {
  return {
    weekNumber: 1,
    capacityH: 40,
    demandH: 20,
    load: 0.5,
    status: 'green',
    confidence: 'confirmed',
    sameDayFlags: [],
    offCampusH: 0,
    overWorkCap: false,
    topItems: [],
    ...over,
  };
}
