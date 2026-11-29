import { formatHours } from '../../lib/format';
import { LEVEL_LABEL } from '../../lib/lessons/estimate';
import type { Lesson } from '../../types';
import { Icon } from '../ui';

/** "Hard" with 4 of 5 dots filled. Always a word, so colour is never the only signal. */
export function LevelBadge({ level }: { level: Lesson['level'] }) {
  const hard = level >= 4;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${hard ? 'bg-tight-bg text-tight' : 'bg-brand-50 text-brand-800'}`}
      title={`Difficulty ${level} of 5`}
    >
      <span aria-hidden="true" className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={`size-1.5 rounded-full ${n <= level ? (hard ? 'bg-tight' : 'bg-brand-700') : 'bg-line-strong'}`} />
        ))}
      </span>
      {LEVEL_LABEL[level]}
      <span className="sr-only">, difficulty {level} of 5</span>
    </span>
  );
}

const KIND: Record<Lesson['kind'], string> = { slides: 'Slides', reading: 'Reading', scanned: 'Scanned PDF' };

/** "Slides · 2 h 15 min · Lots of formulas and numbers, Many technical terms" */
export function LessonFacts({ lesson }: { lesson: Lesson }) {
  return (
    <p className="nums text-sm text-ink-soft">
      {KIND[lesson.kind]} · <span className="font-semibold text-ink">{formatHours(lesson.hours)}</span> to study · {lesson.reasons.join(' · ')}
    </p>
  );
}

export function TopicChips({ topics }: { topics: string[] }) {
  if (topics.length === 0) return null;
  return (
    <ul aria-label="Topics" className="flex flex-wrap gap-1.5">
      {topics.map((t) => (
        <li key={t} className="rounded-md bg-paper-sunk px-2 py-0.5 text-xs font-medium text-ink">
          {t}
        </li>
      ))}
    </ul>
  );
}

/** The lesson's study plan: numbered steps with minutes, and the AI's one-line approach when there is one. */
export function StudySteps({ lesson, open = false }: { lesson: Lesson; open?: boolean }) {
  return (
    <details open={open} className="group rounded-control border border-line bg-paper px-3">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-brand-800">
        <Icon name="chevron-right" size={16} className="transition-transform group-open:rotate-90" />
        Study plan · {lesson.sessions.length} {lesson.sessions.length === 1 ? 'step' : 'steps'}
      </summary>
      <div className="space-y-2 pb-3">
        {lesson.approach ? (
          <p className="flex items-start gap-1.5 text-sm text-ink">
            <Icon name="sparkle" size={16} className="mt-0.5 shrink-0 text-brand-700" />
            <span>{lesson.approach}</span>
          </p>
        ) : null}
        <ol className="space-y-1.5">
          {lesson.sessions.map((s, i) => (
            <li key={`${i}-${s.label}`} className="flex items-baseline gap-3 text-sm">
              <span className="nums grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-800">{i + 1}</span>
              <span className="min-w-0 flex-1 text-ink">{s.label}</span>
              <span className="nums shrink-0 text-ink-soft">{s.minutes} min</span>
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}
