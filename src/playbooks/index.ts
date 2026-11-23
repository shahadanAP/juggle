// Placeholder stubs (Task 0) so imports work from day 1.
// Owner: Prajnya (src/playbooks/). Replace each body with the real implementation.
// Contract: docs/tasks/prajnya.md. Parameters are prefixed with _ only until implemented.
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
  PlannedNotification,
  PlannerInput,
  Profile,
  RecruitingPack,
  Retrospective,
  ScheduleResult,
  WeekLoad,
} from '../types';
import type { GoalTemplate, Issue } from './types';

export type { GoalTemplate, Issue } from './types';

// ---------- Phase 1 ----------

export function goalTemplates(): GoalTemplate[] {
  throw new Error('not implemented: goalTemplates');
}

export function defaultProfile(): Profile {
  throw new Error('not implemented: defaultProfile');
}

export function emptyPlannerInput(_term: { start: ISODate; end: ISODate; breakWeeks: ISODate[] }): PlannerInput {
  throw new Error('not implemented: emptyPlannerInput');
}

export function applyPlaybooks(_input: PlannerInput, _today: ISODate): PlannerInput {
  throw new Error('not implemented: applyPlaybooks');
}

export function validateInput(_input: PlannerInput): Issue[] {
  throw new Error('not implemented: validateInput');
}

export function workCapMessages(_weeks: WeekLoad[]): string[] {
  throw new Error('not implemented: workCapMessages');
}

// ---------- Phase 2 ----------

export function toICS(_schedule: ScheduleResult, _input: PlannerInput): string {
  throw new Error('not implemented: toICS');
}

export function planNotifications(_args: {
  input: PlannerInput;
  prevWeeks: WeekLoad[];
  weeks: WeekLoad[];
  today: ISODate;
  sentKeys: string[];
  lastCheckins: ISODate[];
}): PlannedNotification[] {
  throw new Error('not implemented: planNotifications');
}

// ---------- Phase 3 ----------

export function gradeStatus(_course: Course, _grades: GradeEntry[]): GradeStatus {
  throw new Error('not implemented: gradeStatus');
}

export function moveStage(_app: ApplicationTask, _stage: PipelineStage, _now: ISODateTime): ApplicationTask {
  throw new Error('not implemented: moveStage');
}

export function followUpsDue(_apps: ApplicationTask[], _today: ISODate): ApplicationTask[] {
  throw new Error('not implemented: followUpsDue');
}

// ---------- Phase 4 ----------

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
