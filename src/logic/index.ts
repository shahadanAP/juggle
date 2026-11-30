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
export { deadlineOf, nearestFree, placementProblem, dayWords, spanWords, type Deadline, type Placement, type Span, SLEEP_PROBLEM, nearestInSleep, onlySleep, onlyTheirs } from './calendarRules.js';
export { busyNamed, type Busy } from './busy.js';
export { classItemId, classesInWeek, isStudyFree, skippedClasses } from './classes.js';
export { recruitingDone, withRecruitingDone, withRecruitingOpen, type RecruitingDone } from './recruiting.js';
export { ACTIVITY_CATEGORIES, itemsBetween, resolveClashes, type Activity, type ActivityCategory, type Clash, type ClashAction, type ClashChoice, type Firmness, type HeldItem, type Item } from './commitments.js';
export { activityProblem, applyRescue, CUSHION_H, DUE_BUFFER_MIN, studyBy, studyItemId, type ChosenStudy, type StudyResult, MAX_SHORT_NIGHTS, NO_CHOICES, OVERRIDE_KINDS, rescue, rescueTasks, SLEEP_FLOOR_H, SPEED_MAX, type SpeedUp, type Choices, type Offer, type Override, type OverrideKind, type Background, type Rescue, type RescuePlan, type RescueTask, type Session, type TaskOutcome, type Verdict } from './rescue.js';
export { defaultLevel, draftsToActivities, endFrom, groundDrafts, readCommitments, slotsIn, type CommitmentDraft, type ReadResult, type Slots, type Unread } from './readCommitments.js';
export type { PlannerInputWithEstimates } from './demand.js';
