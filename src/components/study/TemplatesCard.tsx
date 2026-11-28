import { useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { formatHours, nowIso } from '../../lib/format';
import { getStudyMethod, setStudyMethod } from '../../lib/studyPrefs';
import { STUDY_RULES, type StudyMethodId } from '../../logic';
import { applySetup, DAY_LENGTHS, setupOf, STUDY_TEMPLATES, templateFor, type Setup, type StudyTemplate } from '../../logic/templates';
import type { PlannerInput, ScheduleResult, UserState } from '../../types';
import { AnswerButtons } from '../flow/AnswerButtons';
import { ChoiceCard } from '../flow/ChoiceCard';
import { QuestionCard } from '../flow/QuestionCard';
import { rebuildPlan } from '../pipeline/planRebuild';
import { Button, type IconName } from '../ui';

const ICON: Record<StudyTemplate['id'], IconName> = { steady: 'calendar', bursts: 'bolt', early: 'sparkle', night: 'star' };
const unplaced = (s: ScheduleResult | null) => (s?.unplaced ?? []).reduce((sum, u) => sum + u.hours, 0);

/**
 * Ready-made study setups, then one question to fine-tune (the longest study day). The plan is
 * rebuilt around the choice, with the change shown first, and can be undone.
 */
export function TemplatesCard({ state, scope, onMethod }: { state: UserState; scope: string | null; onMethod: (id: StudyMethodId) => void }) {
  const { canUndo, updateInput, setSchedule } = useApp();
  const { input, schedule } = state;
  const [pick, setPick] = useState<StudyTemplate | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [step, setStep] = useState<'template' | 'day' | 'result'>('template');
  const [undo, setUndo] = useState<{ input: PlannerInput; schedule: ScheduleResult | null; method: StudyMethodId } | null>(null);
  const [now] = useState(nowIso);

  const next = useMemo(() => {
    if (!setup) return null;
    const changed = applySetup(input, setup);
    return { input: changed, rebuilt: rebuildPlan(changed, schedule, now, { release: (b) => !b.pinned, method: STUDY_RULES[setup.method] }) };
  }, [setup, input, schedule, now]);

  function choose(t: StudyTemplate) {
    setPick(t);
    setSetup(setupOf(t));
    setStep('day');
  }

  function apply() {
    if (!next || !setup) return;
    setUndo({ input, schedule, method: getStudyMethod() });
    updateInput(() => next.input);
    setSchedule(next.rebuilt.schedule);
    setStudyMethod(setup.method, scope);
    onMethod(setup.method);
    setStep('template');
  }

  function revert() {
    if (!undo) return;
    updateInput(() => undo.input);
    setSchedule(undo.schedule);
    setStudyMethod(undo.method, scope);
    onMethod(undo.method);
    setUndo(null);
  }

  const chosenName = setup ? (templateFor(setup)?.name ?? `${pick?.name ?? 'Your setup'}, tuned`) : '';

  if (step === 'day' && setup) {
    return (
      <QuestionCard step="day" done={1} total={3} kicker={pick?.name} question="What is the longest study day you want?" detail="Juggle keeps each day at or under this." onBack={() => setStep('template')} onSkip={() => setStep('result')} skipLabel="Keep this">
        <AnswerButtons
          label="Longest study day"
          options={DAY_LENGTHS.map((h) => ({ value: h, label: `${h} hours` }))}
          value={setup.maxHoursPerDay as (typeof DAY_LENGTHS)[number]}
          onAnswer={(h) => {
            setSetup({ ...setup, maxHoursPerDay: h });
            setStep('result');
          }}
        />
      </QuestionCard>
    );
  }

  if (step === 'result' && setup && next) {
    return (
      <QuestionCard step="result" done={2} total={3} kicker={chosenName} question="Use this setup?" onBack={() => setStep('day')}>
        <p className="text-sm text-ink-soft">
          Study in the {setup.studyTime === 'any' ? 'whole day' : setup.studyTime === 'morning' ? 'mornings' : setup.studyTime === 'day' ? 'daytime' : 'afternoons and evenings'}, up to {setup.maxHoursPerDay} hours a day.
        </p>
        <p className="nums mt-3 text-ink">
          Work that doesn&apos;t fit yet: <span className="font-bold">{formatHours(unplaced(next.rebuilt.schedule))}</span>
          <span className="text-ink-muted"> (now {formatHours(unplaced(schedule))})</span>
        </p>
        {next.rebuilt.stale ? <p className="mt-2 text-sm text-ink-soft">Planning isn&apos;t available right now, so nothing would change.</p> : null}
        <Button className="mt-4" onClick={apply} disabled={canUndo || next.rebuilt.stale || !schedule}>
          Use this setup
        </Button>
        <p className="mt-2 text-xs text-ink-muted">Pinned, started and finished sessions don&apos;t move. You can undo it.</p>
      </QuestionCard>
    );
  }

  return (
    <div className="space-y-3">
      {undo ? (
        <div role="status" className="mx-auto flex max-w-xl items-center justify-between gap-3 rounded-card border border-ok-line bg-ok-bg px-4 py-3 text-sm font-semibold text-ink">
          Your plan now uses this setup.
          <Button size="sm" variant="secondary" onClick={revert}>
            Undo
          </Button>
        </div>
      ) : null}
      <QuestionCard step="template" done={0} total={3} kicker="Templates" question="How do you like to study?" detail="Pick one to start. You can fine-tune it next.">
        <div className="grid gap-3 text-left">
          {STUDY_TEMPLATES.map((t) => (
            <ChoiceCard key={t.id} icon={ICON[t.id]} title={t.name} description={t.tagline} onClick={() => choose(t)} />
          ))}
        </div>
      </QuestionCard>
    </div>
  );
}
