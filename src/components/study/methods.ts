// What each study method is, in the student's words. The scheduling rules live in src/logic/methods.ts.
import type { StudyMethodId } from '../../logic';
import type { IconName } from '../ui';

export interface MethodInfo {
  id: StudyMethodId;
  name: string;
  tagline: string;
  icon: IconName;
  how: string[];
  /** How much research supports it, said plainly. */
  evidence: 'Strong evidence' | 'Moderate evidence' | 'Popular routine' | 'Default';
}

export const METHODS: MethodInfo[] = [
  { id: 'spaced', name: 'Spaced practice', tagline: 'Little and often, starting earlier', icon: 'calendar', how: ['One session per task a day', 'Starts each deadline twice as early'], evidence: 'Strong evidence' },
  { id: 'retrieval', name: 'Practice testing', tagline: 'Quiz yourself instead of rereading', icon: 'check-circle', how: ['Early sessions are self-quizzes', 'Later exam sessions are practice tests'], evidence: 'Strong evidence' },
  { id: 'interleaved', name: 'Mix it up', tagline: 'Switch courses between sessions', icon: 'compare', how: ['Avoids one course back to back', 'One session per task a day'], evidence: 'Moderate evidence' },
  { id: 'pomodoro', name: 'Pomodoro', tagline: 'Focus in 25-minute rounds', icon: 'bolt', how: ['Hour sessions as two rounds', 'A 5-minute break after each round'], evidence: 'Popular routine' },
  { id: 'balanced', name: 'Balanced', tagline: 'Sessions that fit around your week', icon: 'refresh', how: ['Hour sessions, 90 minutes for exams', 'Up to two sessions of a task a day'], evidence: 'Default' },
];

export const methodInfo = (id: StudyMethodId): MethodInfo => METHODS.find((m) => m.id === id) ?? METHODS[METHODS.length - 1];

/** Where the evidence labels come from: the Association for Psychological Science on a 2013 review. */
export const EVIDENCE_SOURCE = 'https://www.psychologicalscience.org/news/releases/which-study-strategies-make-the-grade.html';
