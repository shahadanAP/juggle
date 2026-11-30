import { useState } from 'react';
import { formatDate, todayIso } from '../../lib/format';
import { ChoiceCard } from '../flow/ChoiceCard';
import { Button, Card, Icon } from '../ui';
import { CellInput, IconButton, IssueNotes } from './cells';
import { issuesAt, issuesWithin, splitIssues } from './issues';
import { officialTerm } from '../../lib/academicCalendar';
import { KNOWN_TERMS, knownTermLabel, suggestedTerm } from './model';
import type { StepProps } from './types';

/** Term basics: first Monday of classes, last day, and break weeks (Mondays). */
export function TermFields({ draft, update, issues }: StepProps) {
  const { term } = draft;
  const start = splitIssues(issuesAt(issues, 'semesterStart'));
  const end = splitIssues(issuesAt(issues, 'semesterEnd'));
  const shownBreaks = term.breakWeeks.map((_, i) => `breakWeeks[${i}]`);
  const breakRest = issuesWithin(issues, 'breakWeeks', shownBreaks);

  const setTerm = (patch: Partial<typeof term>) => update((d) => ({ ...d, term: { ...d.term, ...patch } }));
  const today = todayIso(draft.profile.timezone);
  const [changing, setChanging] = useState(false);
  const usual = knownTermLabel(term);
  const official = officialTerm({ ...term, breakWeeks: term.breakWeeks.filter(Boolean) });
  const wrong = !!start.error || !!end.error || issues.some((i) => i.field === 'breakWeeks' || i.field.startsWith('breakWeeks['));

  // The coming term's usual dates are filled in: one card to accept, and the dates only if they're wrong.
  if (!changing && !wrong) {
    const day = (iso: string) => formatDate(iso, draft.profile.timezone, { weekday: false });
    return (
      <section aria-labelledby="term-q" className="space-y-3">
        <h3 id="term-q" className="font-display text-xl leading-snug font-extrabold tracking-tight text-ink sm:text-2xl">
          Is this your term?
        </h3>
        <ChoiceCard
          icon="calendar"
          title={`${day(term.start)} to ${day(term.end)}`}
          description={
            <>
              {term.breakWeeks.length > 0 ? `Break week of ${term.breakWeeks.filter(Boolean).map(day).join(', ')}` : 'No break week'}
              {official ? ` · Exams ${day(official.exams.start)} to ${day(official.exams.end)}` : ''}
              {official && official.closures.length > 0 ? (
                <span className="mt-0.5 block text-ink-muted">Holidays are left out for you.</span>
              ) : null}
            </>
          }
          badge={usual ?? undefined}
          selected
          onClick={() => {}}
        />
        <Button variant="ghost" size="sm" onClick={() => setChanging(true)}>
          Change the dates
        </Button>
      </section>
    );
  }

  return (
    <Card
      title="Your term"
      headingLevel={3}
      description={`${usual ?? suggestedTerm().label} dates are filled in. Change them if your term is different.`}
    >
      <div role="group" aria-label="Usual terms" className="mb-4 flex flex-wrap gap-2">
        {KNOWN_TERMS.filter((t) => t.end >= today).map((t) => (
          <Button key={t.label} size="sm" variant={usual === t.label ? 'primary' : 'secondary'} aria-pressed={usual === t.label} onClick={() => setTerm({ start: t.start, end: t.end, breakWeeks: [...t.breakWeeks] })}>
            {t.label}
          </Button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <CellInput
          label="First day of classes (a Monday)"
          type="date"
          value={term.start}
          onChange={(e) => setTerm({ start: e.target.value })}
          error={start.error}
          notes={start.notes}
        />
        <CellInput
          label="Last day of the term"
          type="date"
          value={term.end}
          onChange={(e) => setTerm({ end: e.target.value })}
          error={end.error}
          notes={end.notes}
        />
      </div>

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-ink">Break weeks (no classes)</legend>
        <p className="mt-1 text-sm text-ink-muted">Pick the Monday of each week off, like reading week.</p>
        <IssueNotes issues={breakRest} className="mt-2" />
        <ul className="mt-2 space-y-2">
          {term.breakWeeks.map((week, i) => {
            const s = splitIssues(issuesAt(issues, `breakWeeks[${i}]`));
            return (
              <li key={i} className="flex items-start gap-2">
                <CellInput
                  label={`Break week ${i + 1} (Monday)`}
                  type="date"
                  value={week}
                  className="flex-1 sm:max-w-xs"
                  onChange={(e) => setTerm({ breakWeeks: term.breakWeeks.map((w, j) => (j === i ? e.target.value : w)) })}
                  error={s.error}
                  notes={s.notes}
                />
                <div className="pt-6.5">
                  <IconButton
                    label={`Remove break week ${i + 1}`}
                    tone="danger"
                    onClick={() => setTerm({ breakWeeks: term.breakWeeks.filter((_, j) => j !== i) })}
                  >
                    <Icon name="trash" size={18} />
                  </IconButton>
                </div>
              </li>
            );
          })}
        </ul>
        <Button
          variant="ghost"
          size="sm"
          className="mt-2"
          icon={<Icon name="plus" size={16} />}
          onClick={() => setTerm({ breakWeeks: [...term.breakWeeks, ''] })}
        >
          Add a break week
        </Button>
      </fieldset>
    </Card>
  );
}
