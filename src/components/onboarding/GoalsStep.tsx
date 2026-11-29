import { useMemo, useState } from 'react';
import { goalTemplates, type GoalTemplate } from '../../lib/engine';
import type { Goal, GoalType } from '../../types';
import { Button, Card, ErrorState, Icon, type IconName } from '../ui';
import { CellInput, CellSelect, Chevron, IconButton, IssueNotes, SectionTitle } from './cells';
import { issuesAt, issuesWithin, splitIssues } from './issues';
import { MAX_GOALS, defaultGoalEndDate, goalTextForTerm, newKey } from './model';
import { TermFields } from './TermFields';
import { StepPart } from './StepPart';
import type { StepProps } from './types';

const TYPE_LABEL: Record<GoalType, string> = { academic: 'Academic', career: 'Career', work: 'Work', personal: 'Personal' };
/** Each kind of goal has its icon and word; the tiles stay calm until picked. */
const TYPE_ICON: Record<GoalType, IconName> = { academic: 'chart', career: 'briefcase', work: 'calendar', personal: 'heart' };
const TYPE_OPTIONS =(Object.keys(TYPE_LABEL) as GoalType[]).map((t) => ({ value: t, label: TYPE_LABEL[t] }));

function loadTemplates(): { templates: GoalTemplate[]; error: boolean } {
  try {
    return { templates: goalTemplates(), error: false };
  } catch {
    return { templates: [], error: true };
  }
}

function focusSoon(id: string, fallbackId?: string) {
  // After React re-renders the list, keep keyboard focus on the moved goal.
  setTimeout(() => {
    const el = document.getElementById(id) as HTMLButtonElement | null;
    if (el && !el.disabled) el.focus();
    else if (fallbackId) document.getElementById(fallbackId)?.focus();
  }, 0);
}

/** Step 1: term dates, then pick 1–4 goals from templates and rank them. */
export function GoalsStep(props: StepProps) {
  const { draft, update, issues } = props;
  const [{ templates: rawTemplates, error: templatesError }, setLoaded] = useState(loadTemplates);
  // "by Nov 30" only makes sense in Fall: move the date into the term the student picked.
  const templates = useMemo(
    () =>
      rawTemplates.map((t) => ({
        ...t,
        title: goalTextForTerm(t.title, t.title, draft.term),
        description: goalTextForTerm(t.description, t.title, draft.term),
      })),
    [rawTemplates, draft.term],
  );
  const [announcement, setAnnouncement] = useState('');
  const goals = draft.goals;
  const full = goals.length >= MAX_GOALS;
  const descriptions = useMemo(() => new Map(templates.map((t) => [`goal:${t.key}`, t.description])), [templates]);

  const setGoals = (fn: (goals: Goal[]) => Goal[]) => update((d) => ({ ...d, goals: fn(d.goals) }));

  function toggleTemplate(t: GoalTemplate) {
    const id = `goal:${t.key}`;
    if (goals.some((g) => g.id === id)) {
      setGoals((gs) => gs.filter((g) => g.id !== id));
      setAnnouncement(`Removed ${t.title}.`);
      return;
    }
    if (full) return;
    setGoals((gs) => [
      ...gs,
      { id, type: t.type, title: t.title, target: t.target, priority: 1, endDate: defaultGoalEndDate(t.title, draft.term) },
    ]);
    setAnnouncement(`Added ${t.title} as goal ${goals.length + 1}.`);
  }

  function addCustom() {
    if (full) return;
    const id = newKey('goal:custom');
    setGoals((gs) => [...gs, { id, type: 'personal', title: '', target: '', priority: 1, endDate: draft.term.end }]);
    setTimeout(() => document.getElementById(`${id}-title`)?.focus(), 0);
  }

  function move(index: number, delta: -1 | 1) {
    const to = index + delta;
    if (to < 0 || to >= goals.length) return;
    const goal = goals[index];
    setGoals((gs) => {
      const next = [...gs];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
    setAnnouncement(`Moved ${goal.title || 'goal'} to position ${to + 1} of ${goals.length}.`);
    focusSoon(`${goal.id}-${delta < 0 ? 'up' : 'down'}`, `${goal.id}-${delta < 0 ? 'down' : 'up'}`);
  }

  function editGoal(id: string, patch: Partial<Goal>) {
    setGoals((gs) => gs.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  const listIssues = issuesAt(issues, 'goals');

  return (
    <div className="space-y-6">
      <StepPart index={0} part={props.part}>
        <TermFields {...props} />
      </StepPart>

      <StepPart index={1} part={props.part}>
        <IssueNotes issues={listIssues} />
        <section aria-labelledby="goal-picker-title">
          <SectionTitle>
            <span id="goal-picker-title">What do you want from this term?</span>
          </SectionTitle>
          <p className="mb-3 text-sm font-medium text-ink" aria-live="polite">
            {goals.length} of {MAX_GOALS} picked
            {full ? <span className="font-normal text-ink-soft"> · Remove one to pick another.</span> : goals.length === 0 ? <span className="font-normal text-ink-soft"> · Pick at least one</span> : null}
          </p>

          {templatesError ? (
            <ErrorState
              title="Goal suggestions didn't load"
              message="You can still write your own goals below."
              onRetry={() => setLoaded(loadTemplates())}
            />
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {templates.map((t) => {
                const picked = goals.some((g) => g.id === `goal:${t.key}`);
                return (
                  <li key={t.key}>
                    <button
                      type="button"
                      aria-pressed={picked}
                      disabled={!picked && full}
                      onClick={() => toggleTemplate(t)}
                      title={t.description}
                      className={`pressable lift flex h-full min-h-11 w-full items-start gap-3 rounded-card border p-3 text-left shadow-card disabled:cursor-not-allowed disabled:opacity-55 ${
                        picked ? 'border-brand-700 bg-brand-50 ring-2 ring-brand-700 ring-inset' : 'border-line bg-paper-raised hover:border-line-strong'
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="inline-flex items-center gap-1 rounded-full bg-paper-sunk px-2 py-0.5 text-xs font-semibold text-ink-soft">
                          <Icon name={TYPE_ICON[t.type]} size={13} />
                          {TYPE_LABEL[t.type]}
                        </span>
                        <span className="mt-1.5 block font-display text-[15px] leading-snug font-semibold text-ink">{t.title}</span>
                        {/* What Juggle does with it shows under the goal once picked (and on hover). */}
                        <span className="sr-only">{t.description}</span>
                        <span className="sr-only">{picked ? '(picked)' : ''}</span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-150 ease-out ${
                          picked ? 'scale-100 border-brand-700 bg-brand-700 text-white' : 'scale-90 border-line-strong bg-paper-raised text-transparent'
                        }`}
                      >
                        <Icon name="check" size={15} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="mt-3"
            disabled={full}
            icon={<Icon name="plus" size={16} />}
            onClick={addCustom}
          >
            Write your own goal
          </Button>
        </section>

      </StepPart>

      <StepPart index={2} part={props.part}>
        <section aria-labelledby="goal-rank-title">
          <SectionTitle description="Most important first. Use the arrows to change the order.">
            <span id="goal-rank-title">Your goals, in order</span>
          </SectionTitle>
          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>
          {goals.length === 0 ? (
            <p className="rounded-card border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-soft">
              No goals picked yet. Choose one above to start.
            </p>
          ) : (
            <ol className="space-y-3">
              {goals.map((g, i) => {
                const prefix = `goals[${i}]`;
                const title = splitIssues(issuesAt(issues, `${prefix}.title`));
                const target = splitIssues(issuesAt(issues, `${prefix}.target`));
                const endDate = splitIssues(issuesAt(issues, `${prefix}.endDate`));
                const rest = issuesWithin(issues, prefix, [`${prefix}.title`, `${prefix}.target`, `${prefix}.endDate`]);
                const custom = !descriptions.has(g.id);
                return (
                  <Card as="li" key={g.id} className="p-3! sm:p-4!" aria-label={`Goal ${i + 1}: ${g.title || 'new goal'}`}>
                    <div className="flex items-start gap-3">
                      <span className={`nums inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display font-bold ${i === 0 ? 'bg-brand-700 text-white' : 'border border-line-strong text-ink'}`} aria-hidden="true">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                          <CellInput
                            id={`${g.id}-title`}
                            label="Goal"
                            value={g.title}
                            placeholder="e.g. Run a half marathon in November"
                            onChange={(e) => editGoal(g.id, { title: e.target.value })}
                            error={title.error}
                            notes={title.notes}
                          />
                          {custom ? (
                            <CellSelect
                              label="Kind of goal"
                              value={g.type}
                              options={TYPE_OPTIONS}
                              onChange={(v) => editGoal(g.id, { type: v as GoalType })}
                            />
                          ) : (
                            <div className="text-sm text-ink-soft sm:flex sm:min-h-11 sm:items-center sm:self-end">{TYPE_LABEL[g.type]} goal</div>
                          )}
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <CellInput
                            label="Target (with a number)"
                            value={g.target}
                            placeholder="e.g. 10 applications"
                            onChange={(e) => editGoal(g.id, { target: e.target.value })}
                            error={target.error}
                            notes={target.notes}
                          />
                          <CellInput
                            label="By"
                            type="date"
                            value={g.endDate}
                            onChange={(e) => editGoal(g.id, { endDate: e.target.value })}
                            error={endDate.error}
                            notes={endDate.notes}
                          />
                        </div>
                        {descriptions.get(g.id) ? <p className="text-sm text-ink-muted">{descriptions.get(g.id)}</p> : null}
                        <IssueNotes issues={rest} />
                      </div>
                      <div className="flex shrink-0 flex-col gap-2">
                        <IconButton id={`${g.id}-up`} label={`Move ${g.title || 'goal'} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                          <Chevron direction="up" />
                        </IconButton>
                        <IconButton
                          id={`${g.id}-down`}
                          label={`Move ${g.title || 'goal'} down`}
                          disabled={i === goals.length - 1}
                          onClick={() => move(i, 1)}
                        >
                          <Chevron direction="down" />
                        </IconButton>
                        <IconButton
                          label={`Remove ${g.title || 'goal'}`}
                          tone="danger"
                          onClick={() => {
                            setGoals((gs) => gs.filter((x) => x.id !== g.id));
                            setAnnouncement(`Removed ${g.title || 'goal'}.`);
                          }}
                        >
                          <Icon name="trash" size={18} />
                        </IconButton>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </ol>
          )}
        </section>
      </StepPart>
    </div>
  );
}
