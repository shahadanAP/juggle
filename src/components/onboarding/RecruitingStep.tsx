import { useState } from 'react';
import { ChoiceCard } from '../flow/ChoiceCard';
import { Button, Card, Icon } from '../ui';
import { CellInput, IconButton, IssueNotes } from './cells';
import { issuesAt, issuesWithin, sortBySeverity, splitIssues } from './issues';
import { blankApplication, type ApplicationRow } from './model';
import type { StepProps } from './types';

const SHOWN = ['company', 'role', 'deadline', 'url', 'hours'];

/** Step 5: applications the student already knows about (optional). */
export function RecruitingStep({ draft, update, issues }: StepProps) {
  const apps = draft.applications;
  const setApps = (fn: (a: ApplicationRow[]) => ApplicationRow[]) => update((d) => ({ ...d, applications: fn(d.applications) }));
  const setApp = (i: number, patch: Partial<ApplicationRow>) => setApps((as) => as.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const careerGoal = draft.goals.find((g) => g.type === 'career');
  // Asked first; applications already added settle it.
  const [applying, setApplying] = useState<boolean | null>(apps.length > 0 ? true : null);
  const asking = apps.length === 0 && applying !== true;

  function add() {
    const row = blankApplication();
    setApps((as) => [...as, row]);
    setTimeout(() => document.getElementById(`${row.id}-company`)?.focus(), 0);
  }

  if (asking) {
    return (
      <section aria-labelledby="apply-q" className="space-y-3">
        <h3 id="apply-q" className="font-display text-xl leading-snug font-extrabold tracking-tight text-ink sm:text-2xl">
          Are you applying for internships?
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <ChoiceCard
            icon="briefcase"
            title="Yes, add what I know"
            description={
              careerGoal
                ? `For your goal "${careerGoal.title}", Juggle adds placeholders for the rest, spread out until the goal date.`
                : 'Add applications you already have in mind.'
            }
            selected={false}
            onClick={() => {
              setApplying(true);
              add();
            }}
          />
          <ChoiceCard
            icon="check-circle"
            title="Not right now"
            description="You can add applications any time from Applications."
            selected={applying === false}
            onClick={() => setApplying(false)}
          />
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <p className="text-ink-soft">
        {careerGoal ? (
          <>
            For your goal &ldquo;{careerGoal.title}&rdquo;, Juggle adds placeholder applications for the rest, spread out until the goal date.
          </>
        ) : (
          'Add applications you already have in mind.'
        )}
      </p>
      <IssueNotes issues={sortBySeverity(issuesAt(issues, 'applications'))} />

      {apps.length === 0 ? (
        <p className="rounded-card border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-soft">
          No applications yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {apps.map((a, i) => {
            const p = `applications[${i}]`;
            const company = splitIssues(issuesAt(issues, `${p}.company`));
            const role = splitIssues(issuesAt(issues, `${p}.role`));
            const deadline = splitIssues(issuesAt(issues, `${p}.deadline`));
            const url = splitIssues(issuesAt(issues, `${p}.url`));
            const hours = splitIssues(issuesAt(issues, `${p}.hours`));
            const rest = sortBySeverity(issuesWithin(issues, p, SHOWN.map((f) => `${p}.${f}`)));
            const name = a.company.trim() || `application ${i + 1}`;
            return (
              <Card as="li" key={a.id} className="p-3! sm:p-4!">
                <div className="grid gap-3 sm:grid-cols-2">
                  <CellInput id={`${a.id}-company`} label="Company" value={a.company} placeholder="e.g. ATB Financial" onChange={(e) => setApp(i, { company: e.target.value })} error={company.error} notes={company.notes} />
                  <CellInput label="Role" value={a.role} placeholder="e.g. Summer analyst" onChange={(e) => setApp(i, { role: e.target.value })} error={role.error} notes={role.notes} />
                  <CellInput label="Deadline" type="date" value={a.deadline} onChange={(e) => setApp(i, { deadline: e.target.value, time: undefined })} error={deadline.error} notes={deadline.notes} />
                  <CellInput
                    label="Hours to prepare"
                    type="number"
                    inputMode="decimal"
                    min={0.5}
                    max={40}
                    step={0.5}
                    value={a.hours}
                    onChange={(e) => setApp(i, { hours: e.target.value })}
                    error={hours.error}
                    notes={hours.notes}
                  />
                  <CellInput
                    className="sm:col-span-2"
                    label="Posting link (optional)"
                    type="url"
                    inputMode="url"
                    placeholder="https://"
                    value={a.url}
                    onChange={(e) => setApp(i, { url: e.target.value })}
                    error={url.error}
                    notes={url.notes}
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-ink-muted">A tailored application usually takes about 2.5 h.</p>
                  <IconButton label={`Remove ${name}`} tone="danger" onClick={() => setApps((as) => as.filter((_, j) => j !== i))}>
                    <Icon name="trash" size={18} />
                  </IconButton>
                </div>
                <IssueNotes issues={rest} className="mt-2" />
              </Card>
            );
          })}
        </ul>
      )}
      <Button variant="secondary" size="sm" icon={<Icon name="plus" size={16} />} onClick={add}>
        {apps.length ? 'Add another application' : 'Add an application'}
      </Button>
    </div>
  );
}
