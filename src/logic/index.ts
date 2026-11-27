// The Juggle engine: pure, deterministic TypeScript (no clock, network or randomness).
// Owner: Abdul (src/logic/). Contract: docs/tasks/abdul.md.
export { weeklyCapacity } from './capacity.js';
export { computeWeeklyLoad } from './load.js';
export { buildSchedule } from './full.js';
export { suggestFixes } from './fixes.js';
export { updatePace } from './pace.js';
export { whatIf } from './whatif.js';
export { buildScheduleSimple } from './simple.js';
export { rebalance } from './rebalance.js';
export { STUDY_RULES, type StudyMethodId, type StudyRules } from './methods.js';
export { applyRoutine, gymBlocks, readRoutine, type Routine, type TimeOfDay } from './habits.js';
