// Ready-made study setups. A template picks a study method (how sessions are cut and spaced), the
// hours of the day to study in, and the longest study day. Fine-tuning changes just those numbers.
// Applying one never touches classes, shifts or protected time.
import type { PlannerInput } from '../types/index.js';
import { applyRoutine, readRoutine, type Routine } from './habits.js';
import type { StudyMethodId } from './methods.js';

export interface StudyTemplate {
  id: 'steady' | 'bursts' | 'night' | 'early';
  name: string;
  tagline: string;
  method: StudyMethodId;
  studyTime: Routine['studyTime'];
  /** The most study hours on one day. */
  maxHoursPerDay: number;
}

export const STUDY_TEMPLATES: StudyTemplate[] = [
  { id: 'steady', name: 'Steady daily', tagline: 'A little every day, starting early', method: 'spaced', studyTime: 'day', maxHoursPerDay: 3 },
  { id: 'bursts', name: 'Short bursts', tagline: '25-minute rounds with breaks, any time', method: 'pomodoro', studyTime: 'any', maxHoursPerDay: 4 },
  { id: 'early', name: 'Early bird', tagline: 'Mornings, quizzing yourself', method: 'retrieval', studyTime: 'morning', maxHoursPerDay: 4 },
  { id: 'night', name: 'Night owl', tagline: 'Afternoons and evenings, mixing courses', method: 'interleaved', studyTime: 'evening', maxHoursPerDay: 5 },
];

export const DAY_LENGTHS = [2, 3, 4, 6] as const;

export interface Setup {
  method: StudyMethodId;
  studyTime: Routine['studyTime'];
  maxHoursPerDay: number;
}

export const setupOf = (t: StudyTemplate): Setup => ({ method: t.method, studyTime: t.studyTime, maxHoursPerDay: t.maxHoursPerDay });

/** The input with this setup's study hours and longest day. (The method is chosen separately, as it is on Study style.) */
export function applySetup(input: PlannerInput, setup: Setup): PlannerInput {
  const timed = applyRoutine(input, { ...readRoutine(input), studyTime: setup.studyTime });
  return { ...timed, profile: { ...timed.profile, maxFlexHoursPerDay: setup.maxHoursPerDay } };
}

/** The template whose setup this is, if it still is one (so the screen can show which is in use). */
export const templateFor = (setup: Setup): StudyTemplate | undefined =>
  STUDY_TEMPLATES.find((t) => t.method === setup.method && t.studyTime === setup.studyTime && t.maxHoursPerDay === setup.maxHoursPerDay);
