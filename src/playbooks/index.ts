// src/playbooks (owner: Prajnya). Plain TypeScript used by Shahadan's screens and Tristan's endpoints.
// Contract: docs/tasks/prajnya.md. Pure functions only: no React, Supabase, fetch, clock or randomness.
export type { GoalTemplate, Issue } from './types.js';

// ---------- Phase 1 ----------

export { goalTemplates, defaultProfile, emptyPlannerInput, applyPlaybooks } from './setup.js';
export { validateInput, workCapMessages } from './validate.js';

// ---------- Phase 2 ----------

export { toICS } from './ics.js';
export { planNotifications } from './notifications.js';

// ---------- Phase 3 ----------

export { gradeStatus, BAND_A_PCT, BAND_B_PCT, BAND_C_PCT } from './grades.js';
export { moveStage, followUpsDue, FOLLOW_UP_AFTER_DAYS } from './pipeline.js';

// ---------- Phase 4 ----------

export { parseICS, deliverablesFromCalendar } from './icsImport.js';
export type { IcsEvent } from './icsImport.js';
export { recruitingPacks, applyPack, SAMPLE_PACK_ID, SAMPLE_PACK_TITLE } from './packs.js';
export { retrospective } from './retro.js';
export { cohortStats, MIN_COHORT_SIZE, CRUNCH_SHARE } from './cohort.js';
