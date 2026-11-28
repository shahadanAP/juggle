import { Link } from 'react-router-dom';
import { cutoffsFor } from '../../logic/gradePlan';
import type { ISODate, PlannerInput } from '../../types';
import { upcomingExamNeed } from '../grades/finalNeed';
import { Icon } from '../ui';

/** Home: when a final or midterm is within 21 days, what it needs for the student's target. */
export function ExamNeedTile({ input, today, tz }: { input: PlannerInput; today: ISODate; tz: string }) {
  const found = upcomingExamNeed(input.courses, input.grades, (id) => cutoffsFor(input, id), today, tz);
  if (!found) return null;
  return (
    <Link
      to="/grades"
      className="pressable flex min-h-12 items-center gap-3 rounded-card border border-line bg-paper-raised px-4 py-2.5 shadow-card"
    >
      <Icon name="flag" size={18} className="shrink-0 text-brand-700" />
      <span className="nums min-w-0 flex-1 text-sm font-semibold text-ink">{found.line}</span>
      <span className="shrink-0 text-sm font-bold text-brand-700">Grades</span>
      <Icon name="chevron-right" size={16} className="shrink-0 text-brand-700" />
    </Link>
  );
}
