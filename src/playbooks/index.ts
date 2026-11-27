// src/playbooks (owner: Prajnya). Plain TypeScript used by Shahadan's screens and Tristan's endpoints.
// Contract: docs/tasks/prajnya.md. Pure functions only: no React, Supabase, fetch, clock or randomness.
import type {
  ApplicationTask,
  CohortStats,
  Course,
  Deliverable,
  GradeEntry,
  GradeStatus,
  ISODate,
  ISODateTime,
  PipelineStage,
  PlannerInput,
  RecruitingPack,
  Retrospective,
  ScheduleResult,
} from '../types/index.js';

export type { GoalTemplate, Issue } from './types.js';

// ---------- Phase 1 ----------

export { goalTemplates, defaultProfile, emptyPlannerInput, applyPlaybooks } from './setup.js';
export { validateInput, workCapMessages } from './validate.js';

// ---------- Phase 2 ----------

export { toICS } from './ics.js';
export { planNotifications } from './notifications.js';

// ---------- Phase 3 (placeholders until Thu – Sat Nov 28) ----------

export function gradeStatus(_course: Course, _grades: GradeEntry[]): GradeStatus {
  throw new Error('not implemented: gradeStatus');
}

export function moveStage(_app: ApplicationTask, _stage: PipelineStage, _now: ISODateTime): ApplicationTask {
  throw new Error('not implemented: moveStage');
}

export function followUpsDue(_apps: ApplicationTask[], _today: ISODate): ApplicationTask[] {
  throw new Error('not implemented: followUpsDue');
}

// ---------- Phase 4 (placeholders until Sat – Sun Nov 29 noon) ----------

export function parseICS(_text: string): { uid: string; title: string; start: ISODateTime; end: ISODateTime }[] {
  throw new Error('not implemented: parseICS');
}

export function deliverablesFromCalendar(_events: ReturnType<typeof parseICS>, _courses: Course[]): Deliverable[] {
  throw new Error('not implemented: deliverablesFromCalendar');
}

export function recruitingPacks(): RecruitingPack[] {
  throw new Error('not implemented: recruitingPacks');
}

export function applyPack(_input: PlannerInput, _packId: string): PlannerInput {
  throw new Error('not implemented: applyPack');
}

export function retrospective(_input: PlannerInput, _schedule: ScheduleResult): Retrospective {
  throw new Error('not implemented: retrospective');
}

export function cohortStats(_cohortId: string, _members: { onTrack: boolean; crunchWeeks: ISODate[] }[]): CohortStats {
  throw new Error('not implemented: cohortStats');
}
