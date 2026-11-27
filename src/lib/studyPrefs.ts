// The student's chosen study method. Kept in memory for the plan being shown, and remembered on this
// device for a signed-in student (the demo never touches storage).
import { STUDY_RULES, type StudyMethodId, type StudyRules } from '../logic';
import { readLocal, writeLocal, type LocalScope } from './localData';

const KEY = 'studyMethod';
let current: StudyMethodId = 'balanced';

const known = (id: unknown): StudyMethodId => (typeof id === 'string' && id in STUDY_RULES ? (id as StudyMethodId) : 'balanced');

export const getStudyMethod = (): StudyMethodId => current;

export const studyRules = (): StudyRules => STUDY_RULES[current];

export function setStudyMethod(id: StudyMethodId, scope: LocalScope): void {
  current = id;
  writeLocal(scope, KEY, id);
}

/** Called when the account changes: that account's choice, or the balanced default. */
export function loadStudyMethod(scope: LocalScope): void {
  current = known(readLocal<unknown>(scope, KEY, 'balanced'));
}
