import { Icon } from '../ui';
import { shortDay } from './chartText';
import type { DueEntry } from './semesterModel';

const KIND_ICON = { exam: 'flag', graded: 'check-circle', application: 'briefcase' } as const;
const KIND_WORD = { exam: 'Exam', graded: 'Due', application: 'Application' } as const;

/**
 * One thing due in the picked week. Neutral on purpose: an icon says what it is, only exams get a
 * dark edge, and a bolt marks a day with several deadlines (`sameDay`, spoken in full).
 */
export function DueCard({ entry, sameDay }: { entry: DueEntry; sameDay?: string }) {
  return (
    <li className={`w-36 shrink-0 snap-start rounded-card border p-3 sm:w-auto ${entry.kind === 'exam' ? 'border-ink' : 'border-line'} ${entry.done ? 'opacity-55' : ''}`}>
      <span className="flex items-center gap-1.5 text-ink">
        <Icon name={entry.done ? 'check' : KIND_ICON[entry.kind]} size={14} className="shrink-0" />
        <span className="sr-only">{KIND_WORD[entry.kind]}{entry.done ? ', done' : ''}: </span>
        <span className="font-display text-base leading-none font-extrabold">{shortDay(entry.date, 'ccc d')}</span>
        {sameDay ? (
          <span data-flag="same-day" title={sameDay} className="ml-auto">
            <Icon name="bolt" size={14} />
            <span className="sr-only">Same-day deadlines: {sameDay}</span>
          </span>
        ) : null}
      </span>
      <span className="mt-1.5 block truncate text-xs font-bold text-ink-muted">{entry.code}</span>
      <span className="block truncate text-sm font-semibold text-ink" title={entry.title}>{entry.title}</span>
    </li>
  );
}
