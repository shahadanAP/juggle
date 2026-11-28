import { formatDate } from '../../lib/format';
import type { Course, GradeEntry } from '../../types';
import { pct, pctNeeded } from './gradeText';

/** Every graded item at a glance: its mark, or what it needs. Tap one to enter or correct it. */
export function ItemTiles({
  course,
  grades,
  tz,
  need,
  onPick,
}: {
  course: Course;
  grades: GradeEntry[];
  tz: string;
  /** The mark needed on every open item; null when it can't be worked out. */
  need: number | null;
  onPick: (id: string) => void;
}) {
  return (
    <ul aria-label={`Marks for ${course.code}`} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {course.deliverables.map((d) => {
        const mark = grades.find((g) => g.deliverableId === d.id)?.scorePct;
        const open = d.weightPct > 0 && need !== null;
        return (
          <li key={d.id}>
            <button
              type="button"
              onClick={() => onPick(d.id)}
              className={`pressable block h-full w-full rounded-card border-2 p-3 text-left hover:border-brand-600 ${mark === undefined ? 'border-line bg-paper-raised' : 'border-brand-200 bg-brand-50'}`}
            >
              <span className="block truncate text-sm font-semibold text-ink" title={d.title}>
                {d.title}
              </span>
              <span className="nums block truncate text-xs text-ink-muted">
                {pct(d.weightPct)}
                {d.due ? ` · ${formatDate(d.due, tz, { weekday: false })}` : d.status === 'TBA' ? ' · date TBA' : ''}
              </span>
              <span className={`nums mt-2 block font-display text-2xl leading-none font-extrabold ${mark === undefined ? 'text-ink-soft' : 'text-brand-800'}`}>
                {mark !== undefined ? pct(mark) : !open ? '–' : need <= 0 ? 'Secured' : need > 100 ? 'Over 100%' : pctNeeded(need)}
              </span>
              <span className="block text-xs text-ink-muted">{mark !== undefined ? 'your mark' : open && need > 0 ? 'needed' : ' '}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
