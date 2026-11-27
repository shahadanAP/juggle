import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { applyPlaybooks, buildPlanSchedule, isNotImplemented, validateInput } from '../../lib/engine';
import { nowIso, todayIso } from '../../lib/format';
import { track } from '../../lib/store';
import { Celebrate, prefersReducedMotion } from '../motion';
import { Banner, Button, ButtonLink, Card, ErrorState, Icon } from '../ui';
import { IssueNotes } from './cells';
import { CoursesStep } from './CoursesStep';
import { GoalsStep } from './GoalsStep';
import { placeIssues, sortBySeverity, type Issue } from './issues';
import { LifeStep } from './LifeStep';
import {
  STEP_COUNT,
  STEP_NAMES,
  clearDraft,
  createDraft,
  draftFromExtraction,
  draftToInput,
  loadDraft,
  localIssues,
  newKey,
  queueCourseDraft,
  saveDraft,
  type Draft,
} from './model';
import { OutlineQueueContext, useOutlineQueue } from './outlineQueue';
import { RecruitingStep } from './RecruitingStep';
import { stepLook } from './stepLook';
import { StepTrack } from './StepTrack';
import type { StepProps } from './types';
import { warmUpPlaybooks } from './warmup';
import { WorkStep } from './WorkStep';

warmUpPlaybooks();

const STEPS: { component: ComponentType<StepProps>; title: string; lead: string }[] = [
  { component: GoalsStep, title: 'Your term and goals', lead: 'Start with your term dates, then pick what matters most this term.' },
  {
    component: CoursesStep,
    title: 'Your courses and due dates',
    lead: "Add your course outlines (you can pick several at once) and, if you use D2L, pull every due date from its calendar. You check everything before it's saved.",
  },
  { component: WorkStep, title: 'Your work', lead: 'Your usual week of shifts. You can confirm real rosters week by week later.' },
  { component: LifeStep, title: 'Life outside class', lead: "Sleep, study hours and time that's off-limits to planning." },
  { component: RecruitingStep, title: 'Your applications', lead: 'Optional. Add internship applications you already know about.' },
];

/** Local checks first; engine issues for a field that already has a local error are dropped (same problem). */
function mergeIssues(local: Issue[], engine: Issue[]): Issue[] {
  const localErrorFields = new Set(local.filter((i) => i.severity === 'error').map((i) => i.field));
  return [...local, ...engine.filter((i) => !(i.severity === 'error' && localErrorFields.has(i.field)))];
}

/** Runs applyPlaybooks + validateInput on the draft. Throws if the playbooks aren't available. */
function checkDraft(draft: Draft) {
  const input = applyPlaybooks(draftToInput(draft), todayIso(draft.profile.timezone));
  return { input, issues: mergeIssues(localIssues(draft), validateInput(input)) };
}

function liveIssues(draft: Draft): Issue[] {
  try {
    return checkDraft(draft).issues;
  } catch {
    return localIssues(draft); // the full check runs again (and reports errors) on Build my plan
  }
}

function buildErrorMessage(err: unknown): string {
  if (isNotImplemented(err)) {
    return "The planner isn't finished in this version of Juggle yet. Your answers are kept on this device, so nothing is lost. Try again later.";
  }
  return 'Something went wrong while planning. Your answers are kept on this device. Try again, and if it keeps happening, let us know.';
}

type BuildState = { status: 'idle' } | { status: 'building' } | { status: 'blocked' } | { status: 'done' } | { status: 'error'; message: string };

/** How long the finish celebration plays before the radar opens (skipped with reduced motion). */
const CELEBRATE_MS = 520;

/** The five-step setup at `/start`. The draft is kept on this device until "Build my plan". */
export function OnboardingWizard() {
  const { mode, hasPlan, authAvailable, createPlan, exitDemo } = useApp();
  const navigate = useNavigate();
  const [initial] = useState(() => {
    const saved = loadDraft();
    return { draft: saved ?? createDraft(), fresh: !saved };
  });
  const [draft, setDraft] = useState<Draft>(initial.draft);
  const [revealed, setRevealed] = useState<boolean[]>(() => Array(STEP_COUNT).fill(false));
  const [blockedNotice, setBlockedNotice] = useState(false);
  const [build, setBuild] = useState<BuildState>({ status: 'idle' });
  const [confirmReset, setConfirmReset] = useState(false);
  // Saving once up front tells us whether this browser keeps the draft at all.
  const [storageOk] = useState(() => saveDraft(initial.draft));
  const finished = useRef(false);
  const started = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const stepBody = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const lastStep = useRef(draft.step);
  // The redirect after the celebration; cancelled if the user leaves the page first.
  const redirect = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (redirect.current) clearTimeout(redirect.current);
  }, []);

  const step = draft.step;
  const issues = useMemo(() => liveIssues(draft), [draft]);
  const placed = useMemo(() => placeIssues(issues, draft, STEP_COUNT), [issues, draft]);
  const visibleFor = (s: number) => placed.byStep[s].filter((i) => i.severity !== 'error' || revealed[s]);
  const anyRevealed = revealed.some(Boolean);
  const unplaced = sortBySeverity(placed.unplaced.filter((i) => i.severity !== 'error' || anyRevealed));
  const stepErrors = placed.byStep.map((list) => list.filter((i) => i.severity === 'error').length);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (initial.fresh) void track('onboarding_started');
  }, [initial.fresh]);

  // Keep the draft on this device so a refresh doesn't lose anything.
  useEffect(() => {
    if (!finished.current) saveDraft(draft);
  }, [draft]);

  // Move focus to the new step's heading (not on first load).
  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    heading.current?.focus();
    if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0 });
  }, [step]);

  const update = (fn: (d: Draft) => Draft) => {
    setDraft(fn);
    if (build.status === 'error') setBuild({ status: 'idle' });
  };

  // Syllabi are read one at a time here, so reading carries on if the student opens another step.
  // Each result opens in the Courses step's confirm table (or waits behind the one open there).
  const outlines = useOutlineQueue((x) => {
    const key = newKey('course');
    update((d) => queueCourseDraft(d, { ...draftFromExtraction(x, d.profile.timezone), key }));
    return key;
  });

  function goTo(target: number) {
    if (target < 0 || target >= STEP_COUNT) return;
    setBlockedNotice(false);
    setDraft((d) => ({ ...d, step: target, visited: Math.max(d.visited, target) }));
  }

  function reveal(steps: number[]) {
    setRevealed((r) => r.map((v, i) => v || steps.includes(i)));
  }

  function focusFirstProblem() {
    setTimeout(() => {
      const el = stepBody.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (el) el.focus();
      else document.getElementById('step-blocked')?.focus();
    }, 0);
  }

  function next() {
    if (stepErrors[step] > 0) {
      reveal([step]);
      setBlockedNotice(true);
      focusFirstProblem();
      return;
    }
    void track('step_completed', { step: STEP_NAMES[step].toLowerCase(), index: step + 1 });
    goTo(step + 1);
  }

  function buildPlan() {
    setBuild({ status: 'building' });
    const snapshot = draft;
    setTimeout(() => {
      try {
        const { input, issues: found } = checkDraft(snapshot);
        const placedNow = placeIssues(found, snapshot, STEP_COUNT);
        const blocking = found.filter((i) => i.severity === 'error');
        if (blocking.length > 0) {
          reveal(placedNow.byStep.map((list, i) => (list.some((x) => x.severity === 'error') ? i : -1)).filter((i) => i >= 0));
          setRevealed((r) => (placedNow.unplaced.length ? r.map(() => true) : r));
          setBuild({ status: 'blocked' });
          setTimeout(() => summary.current?.focus(), 0);
          return;
        }
        const schedule = buildPlanSchedule(input, { from: nowIso() });
        void track('step_completed', { step: STEP_NAMES[STEP_COUNT - 1].toLowerCase(), index: STEP_COUNT });
        finished.current = true;
        if (mode === 'demo') exitDemo();
        createPlan(input, schedule);
        void track('plan_built', {
          goals: input.goals.length,
          courses: input.courses.length,
          shiftPatterns: input.shiftPatterns.length,
          applications: input.applications.length,
          unplaced: schedule.unplaced.length,
        });
        clearDraft();
        // A short burst of juggling balls on the button, then straight to the new radar.
        setBuild({ status: 'done' });
        redirect.current = setTimeout(() => navigate('/'), prefersReducedMotion() ? 0 : CELEBRATE_MS);
      } catch (err) {
        setBuild({ status: 'error', message: buildErrorMessage(err) });
      }
    }, 0);
  }

  function startOver() {
    outlines.reset();
    clearDraft();
    const fresh = createDraft();
    lastStep.current = fresh.step;
    setDraft(fresh);
    setRevealed(Array(STEP_COUNT).fill(false));
    setBlockedNotice(false);
    setBuild({ status: 'idle' });
    setConfirmReset(false);
    heading.current?.focus();
  }

  const Step = STEPS[step].component;
  const isLast = step === STEP_COUNT - 1;
  const stepsWithErrors = stepErrors.map((n, i) => ({ n, i })).filter((x) => x.n > 0);

  return (
    <div className="space-y-6">
      {mode === 'demo' ? (
        <Banner tone="info" title="You're in the demo">
          Building your own plan closes Priya&apos;s demo. Nothing from her semester is copied into yours.
        </Banner>
      ) : null}
      {mode === 'anonymous' ? (
        <Banner
          tone="info"
          title="Sign in to keep this plan"
          action={
            authAvailable ? (
              <ButtonLink to="/" size="sm" variant="secondary">
                Sign in
              </ButtonLink>
            ) : undefined
          }
        >
          {authAvailable
            ? 'Without an account, your plan lives in this tab only. Your answers here stay on this device until you build.'
            : "Sign-in isn't available in this build, so your plan lives in this tab only."}
        </Banner>
      ) : null}
      {mode === 'signedIn' && hasPlan && build.status !== 'done' ? (
        <Banner tone="warning" title="You already have a plan">
          Building a new plan replaces it. Your current plan stays as it is until you tap Build my plan.
        </Banner>
      ) : null}
      {!storageOk ? (
        <Banner tone="warning" title="Answers aren't being kept on this device">
          This browser is blocking storage, so a refresh will clear your answers. Finish in one go if you can.
        </Banner>
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <StepTrack steps={[...STEP_NAMES]} current={step} onStepClick={goTo} className="min-w-0 flex-1" />
        <div className="shrink-0">
          {confirmReset ? (
            <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Start over">
              <span className="text-ink-soft">Clear all answers?</span>
              <Button size="sm" variant="danger" onClick={startOver}>
                Clear
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)}>
                Keep
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" icon={<Icon name="refresh" size={16} />} onClick={() => setConfirmReset(true)}>
              Start over
            </Button>
          )}
        </div>
      </div>

      {draft.visited > 0 ? (
        <nav aria-label="Jump to a step" className="flex flex-wrap gap-2 sm:hidden">
          {STEP_NAMES.slice(0, draft.visited + 1).map((name, i) => (
            <button
              key={name}
              type="button"
              aria-current={i === step ? 'step' : undefined}
              onClick={() => goTo(i)}
              className={`pressable min-h-11 rounded-control border px-3.5 text-sm font-medium ${
                i === step ? 'border-brand-700 bg-brand-700 text-white' : 'border-line-strong bg-paper-raised text-ink-soft hover:bg-paper'
              }`}
            >
              {name}
              {stepErrors[i] > 0 && revealed[i] ? <span className="sr-only"> (needs a fix)</span> : null}
            </button>
          ))}
        </nav>
      ) : null}
      {draft.visited > step ? (
        <p className="hidden text-sm sm:block">
          <button type="button" className="min-h-11 font-medium text-brand-800 underline decoration-brand-200 underline-offset-4 transition-colors hover:decoration-brand-800" onClick={() => goTo(draft.visited)}>
            Continue where you left off: {STEP_NAMES[draft.visited]}
          </button>
        </p>
      ) : null}

      {build.status === 'blocked' && (stepsWithErrors.length > 0 || unplaced.some((i) => i.severity === 'error')) ? (
        <div ref={summary} tabIndex={-1} className="focus:outline-none">
          <Banner tone="error" title="A few things need a fix before Juggle can build your plan">
            <ul className="mt-1 flex flex-wrap gap-2">
              {stepsWithErrors.map(({ n, i }) => (
                <li key={i}>
                  <Button size="sm" variant="secondary" onClick={() => goTo(i)}>
                    {STEP_NAMES[i]}: {n} to fix
                  </Button>
                </li>
              ))}
            </ul>
          </Banner>
        </div>
      ) : null}
      {unplaced.length > 0 ? (
        <Card tone="quiet" title="Also worth a look" headingLevel={3}>
          <IssueNotes issues={unplaced} />
        </Card>
      ) : null}

      <section aria-labelledby="step-title" key={step}>
        <div className="flex items-center gap-3">
          <Icon name={stepLook(step).icon} size={24} className="shrink-0 text-brand-700" />
          <h2 id="step-title" ref={heading} tabIndex={-1} className="font-display text-[28px] leading-tight font-extrabold tracking-[-0.025em] text-ink focus:outline-none">
            {STEPS[step].title}
          </h2>
        </div>
        <p className="mt-2 mb-6 text-ink-soft">{STEPS[step].lead}</p>
        <div ref={stepBody}>
          <OutlineQueueContext.Provider value={outlines}>
            <Step draft={draft} update={update} issues={sortBySeverity(visibleFor(step))} />
          </OutlineQueueContext.Provider>
        </div>
      </section>

      {build.status === 'error' ? (
        <ErrorState title="Juggle couldn't build your plan" message={build.message} onRetry={buildPlan} />
      ) : null}

      {blockedNotice && stepErrors[step] > 0 ? (
        <p id="step-blocked" tabIndex={-1} role="alert" className="flex items-start gap-1.5 text-sm font-medium text-over focus:outline-none">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>Fix the {stepErrors[step] === 1 ? 'item' : `${stepErrors[step]} items`} marked above to continue.</span>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
        {step > 0 ? (
          <Button variant="secondary" icon={<Icon name="arrow-left" size={18} />} onClick={() => goTo(step - 1)}>
            Back
          </Button>
        ) : (
          <span />
        )}
        {isLast ? (
          <div className="flex flex-wrap items-center justify-end gap-3">
            {build.status === 'done' ? (
              <p role="status" className="text-sm font-medium text-ok">
                Your plan is ready. Opening your radar…
              </p>
            ) : null}
            <span className="relative inline-flex">
              <Celebrate burst={build.status === 'done' ? 1 : 0} />
              <Button
                onClick={buildPlan}
                loading={build.status === 'building'}
                loadingText="Building your plan…"
                disabled={build.status === 'done'}
                icon={<Icon name={build.status === 'done' ? 'check' : 'sparkle'} size={18} />}
              >
                Build my plan
              </Button>
            </span>
          </div>
        ) : (
          <Button onClick={next} aria-label={`Next: ${STEP_NAMES[step + 1]}`}>
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              Next: {STEP_NAMES[step + 1]}
              <Icon name="arrow-right" size={18} />
            </span>
          </Button>
        )}
      </div>
    </div>
  );
}
