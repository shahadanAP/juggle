import { useState } from 'react';
import { useApp } from '../../lib/appState';
import { formatDate, formatHours, todayIso } from '../../lib/format';
import type { Lesson, UserState } from '../../types';
import { PendingChangeBanner } from '../imports/ImportParts';
import { mondayOf } from '../imports/lessonsModel';
import { planChange, planErrorMessage } from '../imports/planChange';
import { plural } from '../imports/rows';
import { Banner, Button, ButtonLink, EmptyState, Icon, PageHeader } from '../ui';
import { tzOf } from '../week/weekModel';
import { LessonFacts, LevelBadge, StudySteps, TopicChips } from './LessonParts';

/** `/lessons`: every lesson in the plan by week, each with its level, hours and study plan. */
export function LessonsScreen({ state }: { state: UserState }) {
  const { updateState } = useApp();
  const { input } = state;
  const tz = tzOf(input);
  const thisWeek = mondayOf(`${todayIso(tz)}T12:00:00`, tz);
  const [error, setError] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);
  const lessons = input.lessons ?? [];
  const locked = !!state.lastRebalance;

  const header = (
    <PageHeader
      title="Lessons"
      icon="book"
      lead="How hard each lecture is, and the steps to learn it. Their hours are in your weekly study time."
      actions={
        <ButtonLink to="/import/lessons" icon={<Icon name="plus" size={18} />}>
          Add lessons
        </ButtonLink>
      }
    />
  );

  if (lessons.length === 0) {
    return (
      <div>
        {header}
        <EmptyState
          title="No lessons yet"
          description="Juggle can read your lecture PDFs from D2L, rate how hard each one is, and plan the time to learn it."
          action={<ButtonLink to="/import/lessons">Add lessons from D2L</ButtonLink>}
        />
      </div>
    );
  }

  /** Saves a change to the lessons and replans. */
  function change(next: Lesson[]) {
    if (locked) return;
    setError(null);
    try {
      const done = planChange(state, { ...input, lessons: next });
      updateState((s) => ({ ...s, input: done.after.input, schedule: done.after.schedule }));
    } catch (err) {
      setError(planErrorMessage(err));
    }
  }

  const upcoming = lessons.filter((l) => l.week >= thisWeek && l.status === 'planned');
  const earlier = lessons.filter((l) => l.week < thisWeek || l.status === 'done');
  const weeks = [...new Set(upcoming.map((l) => l.week))].sort();
  const courseCode = (id: string) => input.courses.find((c) => c.id === id)?.code ?? '';

  const card = (l: Lesson) => (
    <li key={l.id} className={`rounded-card border p-4 ${l.status === 'done' ? 'border-line bg-paper-raised' : 'border-brand-200 bg-paper shadow-card'}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-800">{courseCode(l.courseId)}</span>
        <h3 className={`min-w-0 flex-1 font-semibold break-words ${l.status === 'done' ? 'text-ink-soft line-through' : 'text-ink'}`}>{l.title}</h3>
        <LevelBadge level={l.level} />
      </div>
      {l.module ? <p className="mt-0.5 text-xs text-ink-muted">{l.module}</p> : null}
      <div className="mt-2 space-y-3">
        <LessonFacts lesson={l} />
        <TopicChips topics={l.topics} />
        {l.status === 'planned' ? <StudySteps lesson={l} open={l.week === thisWeek} /> : null}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={l.status === 'done' ? 'ghost' : 'secondary'}
            disabled={locked}
            icon={<Icon name={l.status === 'done' ? 'refresh' : 'check'} size={16} />}
            onClick={() => change(lessons.map((x) => (x.id === l.id ? { ...x, status: x.status === 'done' ? 'planned' : 'done' } : x)))}
            aria-label={`${l.status === 'done' ? 'Not done yet' : 'Done'}: ${l.title}`}
          >
            {l.status === 'done' ? 'Not done yet' : 'Done'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={locked}
            icon={<Icon name="trash" size={16} />}
            onClick={() => change(lessons.filter((x) => x.id !== l.id))}
            aria-label={`Remove ${l.title}`}
          >
            Remove
          </Button>
        </div>
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      {header}
      <PendingChangeBanner />
      {error ? (
        <Banner tone="error" title="Your plan hasn't changed">
          {error}
        </Banner>
      ) : null}
      {weeks.length === 0 ? <p className="text-ink-soft">Nothing left to study from your lessons. Add more when your next lectures go up.</p> : null}
      {weeks.map((w) => {
        const mine = upcoming.filter((l) => l.week === w).sort((a, b) => b.level - a.level);
        const hours = mine.reduce((h, l) => h + l.hours, 0);
        return (
          <section key={w} aria-labelledby={`week-${w}`}>
            <h2 id={`week-${w}`} className="nums mb-2 flex flex-wrap items-baseline gap-x-2 font-display text-xl font-bold text-ink">
              {w === thisWeek ? 'This week' : `Week of ${formatDate(w, tz, { weekday: false })}`}
              <span className="text-sm font-normal text-ink-soft">
                {plural(mine.length, 'lesson')} · {formatHours(hours)}
              </span>
            </h2>
            <ul className="space-y-3">{mine.map(card)}</ul>
          </section>
        );
      })}
      {earlier.length > 0 ? (
        <section aria-label="Earlier and done">
          <Button variant="ghost" onClick={() => setShowPast((v) => !v)} icon={<Icon name={showPast ? 'chevron-down' : 'chevron-right'} size={16} />}>
            {showPast ? 'Hide' : 'Show'} earlier and done ({earlier.length})
          </Button>
          {showPast ? <ul className="mt-3 space-y-3">{earlier.map(card)}</ul> : null}
        </section>
      ) : null}
    </div>
  );
}
