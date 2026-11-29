// The Juggle engine: pure, deterministic TypeScript (no clock, network or randomness).
// Owner: Abdul (src/logic/). Contract: docs/tasks/abdul.md.
export { weeklyCapacity } from './capacity.js';
export { classesOn, classKey, missedClasses, type ClassOccurrence, type MissedClass } from './classes.js';
export { computeWeeklyLoad } from './load.js';
export { buildSchedule } from './full.js';
export { suggestFixes } from './fixes.js';
export { updatePace } from './pace.js';
export { whatIf } from './whatif.js';
export { buildScheduleSimple } from './simple.js';
export { rebalance, replan } from './rebalance.js';
export { REAL_DAY, STUDY_RULES, type StudyMethodId, type StudyRules } from './methods.js';
export { applyRoutine, gymBlocks, readRoutine, type Routine, type TimeOfDay } from './habits.js';
export { makeRoom, type Room, type RoomCost, type RoomPlan } from './room.js';
export { DEFAULT_FLEXIBILITY, flexibilityOf, roomOf, withRoom, type Flexibility, type PlanChange, type RoomSettings } from './settings.js';
export {
  dayAdherence,
  projectByCourse,
  projectCapacity,
  projectSemester,
  termAdherence,
  termIsOver,
  type DayAdherence,
  type CourseProjection,
  type PersonalHours,
  type SemesterProjection,
  type TermAdherence,
} from './semesterStats.js';
export {
  applicationStageFor,
  pendingFollowUps,
  type ApplicationAnswer,
  type FollowUpAnswer,
  type FollowUpAsk,
  type FollowUpKind,
} from './followUp.js';
export { canPlaceAt, moveBlock, newAdhocBlock, type MoveCheck } from './moveBlock.js';
export { recruitingDone, withRecruitingDone, withRecruitingOpen, type RecruitingDone } from './recruiting.js';
