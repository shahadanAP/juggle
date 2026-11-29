import type { IconName } from '../ui';
import type { DueEntry } from './semesterModel';

/**
 * How each kind of deadline looks on the radar: a soft tint of its colour from the week timetable,
 * so exams, assignments and applications read apart without shouting. Words and icons say it too.
 */
export const KIND: Record<DueEntry['kind'], { word: string; row: string; short: string; tint: string; icon: IconName }> = {
  exam: { word: 'Exam', row: 'Exams', short: 'Exams', tint: 'bg-load-exam-soft text-load-exam-ink', icon: 'flag' },
  graded: { word: 'Assignment', row: 'Assignments', short: 'Tasks', tint: 'bg-load-due-soft text-load-due-ink', icon: 'check-circle' },
  application: { word: 'Application', row: 'Applications', short: 'Jobs', tint: 'bg-load-apply-soft text-load-apply-ink', icon: 'briefcase' },
};
