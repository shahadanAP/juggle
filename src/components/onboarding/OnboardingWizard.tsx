import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { beginTour } from '../tour/tourStore';
import { markD2lConnected } from '../../lib/connectD2l';
import { lastExtensionStatus, useD2lExtension } from '../imports/useD2lExtension';
import { plural } from '../imports/rows';
import { applyPlaybooks, buildPlanSchedule, isNotImplemented, validateInput } from '../../lib/engine';
import { withBlockWeeks } from '../../lib/blockWeek';
import { nowIso, todayIso } from '../../lib/format';
import { track } from '../../lib/store';
import { Celebrate, prefersReducedMotion } from '../motion';
import { Banner, Button, ButtonLink, Card, ErrorState, Icon } from '../ui';
import { IssueNotes } from './cells';
import { CoursesStep } from './CoursesStep';
import { COURSES_STEP, skipsCourses, withD2lSemester } from './fromD2l';
import { LATE_FROM_WEEK, pastItems, settlePast, termProgress } from '../../lib/joinLate';
import { d2lTrack } from '../today/d2lTrack';
import { outlineCounts } from './outlines';
import { OutlineReadingContext } from './OutlinesPanel';
import { useOutlineReader } from './useOutlineReader';
import { GoalsStep } from './GoalsStep';
import { STEP_PARTS, issuePart, placeIssues, sortBySeverity, type Issue } from './issues';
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
import { SetupHero } from './SetupHero';
import { StepTrack } from './StepTrack';
import type { StepProps } from './types';
import { warmUpPlaybooks } from './warmup';
import { WorkStep } from './WorkStep';

warmUpPlaybooks();

const STEPS: { component: ComponentType<StepProps>; title: string }[] = [
  { component: GoalsStep, title: 'Your term and goals' },
  { component: CoursesStep, title: 'Your courses and due dates' },
  { component: WorkStep, title: 'Your work' },
  { component: LifeStep, title: 'Life outside class' },
  { component: RecruitingStep, title: 'Your applications' },
]

/** Local checks first; engine issues for a field that already has a local error are dropped (same problem). */
function mergeIssues(local: Issue[], engine: Issue[]): Issue[] {
  const localErrorFields = new Set(local.filter((i) => i.severity === 'error').map((i) => i.field));
  return [...local, ...engine.filter((i) => !(i.severity === 'error' && localErrorFields.has(i.field)))];
}

/** Runs applyPlaybooks + validateInput on the draft. Throws if the playbooks aren't available. */
function checkDraft(draft: Draft) {
  // Intensive courses (all day, every weekday) are held to Block Week, not repeated all term.
  const input = applyPlaybooks(withBlockWeeks(draftToInput(draft)), todayIso(draft.profile.timezone));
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

/**
 * The setup at `/start`: five steps, or four when D2L brought the courses in. The draft is kept on
 * this device until "Build my plan".
 */
export function OnboardingWizard() {
  const { mode, user, hasPlan, authAvailable, createPlan, exitDemo } = useApp();
  const navigate = useNavigate();
  const [initial] = useState(() => {
    const saved = loadDraft();
    const base = saved ?? createDraft();
    // D2L was just read ("First, connect D2L"): start with its term and courses on the first screen,
    // not a moment later, so nobody builds a plan with no courses while the extension answers.
    const known = mode === 'signedIn' && user ? (lastExtensionStatus()?.snapshot ?? null) : null;
    const draft = known && !base.fromD2l ? (withD2lSemester(base, known, todayIso(base.profile.timezone)) ?? base) : base;
    return { draft, fresh: !saved };
  });
  const [draft, setDraft] = useState<Draft>(initial.draft);
  const [revealed, setRevealed] = useState<boolean[]>(() => Array(STEP_COUNT).fill(false));
  const [blockedNotice, setBlockedNotice] = useState(false);
  const [build, setBuild] = useState<BuildState>({ status: 'idle' });
  /** The screen within the step. Not saved: a refresh opens the step at its start. */
  const [part, setPart] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  // Saving once up front tells us whether this browser keeps the draft at all.
  const [storageOk] = useState(() => saveDraft(initial.draft));
  const finished = useRef(false);
  const started = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const stepBody = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const lastStep = useRef(draft.step * 10);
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
  // D2L brought the courses in: the Courses screen isn't needed, so it leaves the track.
  const skipCourses = skipsCourses(draft, stepErrors[COURSES_STEP]);
  const shown = STEP_NAMES.map((_, i) => i).filter((i) => !(skipCourses && i === COURSES_STEP));
  const nextShown = (s: number) => shown.find((i) => i > s) ?? s + 1;
  const prevShown = (s: number) => [...shown].reverse().find((i) => i < s) ?? s - 1;

  // The extension already read D2L: the term and every course with its due dates come straight in.
  const d2l = useD2lExtension();
  const snapshot = d2l.ext.kind === 'there' ? d2l.ext.status.snapshot : null;
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  useEffect(() => {
    if (!scope || !snapshot) return;
    markD2lConnected(scope);
    setDraft((d) => (d.fromD2l ? d : (withD2lSemester(d, snapshot, todayIso(d.profile.timezone)) ?? d)));
  }, [scope, snapshot]);
  // Then each course's outline, in the background: class times, weights, and what to ask.
  const outlineReading = useOutlineReader(draft, setDraft, snapshot, !!scope);
  const outlineStatus = outlineCounts(draft);
  // Joining part-way through the term: work already past isn't planned, except what D2L shows as not handed in.
  const today = todayIso(draft.profile.timezone);
  const late = termProgress(draft.term, today);
  const past = useMemo(() => pastItems({ courses: draft.courses, grades: [] }, nowIso()), [draft.courses]);
  const stillOwed = useMemo(() => {
    if (!snapshot || past.length === 0) return new Set<string>();
    const track = d2lTrack(snapshot, draftToInput(draft), draft.profile.timezone, Date.now());
    return new Set(track.missing.map((m) => m.deliverable.id));
  }, [snapshot, past, draft]);
  const pastDone = past.filter((p) => !stillOwed.has(p.item.id)).length;

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (initial.fresh) void track('onboarding_started');
  }, [initial.fresh]);

  // Keep the draft on this device so a refresh doesn't lose anything.
  useEffect(() => {
    if (!finished.current) saveDraft(draft);
  }, [draft]);

  // Move focus to the new screen's heading (not on first load).
  useEffect(() => {
    const at = step * 10 + part;
    if (lastStep.current === at) return;
    lastStep.current = at;
    heading.current?.focus();
    if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0 });
  }, [step, part]);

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

  /** The screens of a step that hold something to fix. */
  const partsToFix = (s: number) => placed.byStep[s].filter((i) => i.severity === 'error').map((i) => issuePart(i.field));

  function goTo(target: number, at?: number) {
    if (target < 0 || target >= STEP_COUNT) return;
    setBlockedNotice(false);
    // A step with a marked problem opens on it.
    const wrong = revealed[target] ? partsToFix(target) : [];
    setPart(at ?? (wrong.length > 0 ? Math.min(...wrong) : 0));
    setDraft((d) => ({ ...d, step: target, visited: Math.max(d.visited, target) }));
  }

  function reveal(steps: number[]) {
    setRevealed((r) => r.map((v, i) => v || steps.includes(i)));
  }

  function focusFirstProblem() {
    setTimeout(() => {
      const el = stepBody.current?.querySelector<HTMLElement>('[data-part]:not([hidden]) [aria-invalid="true"], :not([data-part]) > [aria-invalid="true"]') ?? stepBody.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (el) el.focus();
      else document.getElementById('step-blocked')?.focus();
    }, 0);
  }

  function block(at: number) {
    reveal([step]);
    setPart(at);
    setBlockedNotice(true);
    focusFirstProblem();
  }

  function next() {
    const wrong = partsToFix(step);
    if (wrong.includes(part)) return block(part);
    if (part < STEP_PARTS[step] - 1) {
      setBlockedNotice(false);
      return setPart(part + 1);
    }
    if (wrong.length > 0) return block(Math.min(...wrong));
    void track('step_completed', { step: STEP_NAMES[step].toLowerCase(), index: step + 1 });
    goTo(nextShown(step), 0);
  }

  function back() {
    if (part > 0) {
      setBlockedNotice(false);
      return setPart(part - 1);
    }
    const prev = prevShown(step);
    goTo(prev, STEP_PARTS[prev] - 1);
  }

  function buildPlan() {
    setBuild({ status: 'building' });
    const built = draft;
    const owed = stillOwed;
    setTimeout(() => {
      try {
        const { input: checked, issues: found } = checkDraft(built);
        // Joining part-way through the term: what's already past is done, not overdue.
        const input = settlePast(checked, nowIso(), owed);
        const placedNow = placeIssues(found, built, STEP_COUNT);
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
        // Jot shows the student around once they land on Home.
        beginTour(user?.id ?? null);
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
    const blank = createDraft();
    // Starting over keeps what D2L knows: it would come straight back in anyway.
    const fresh = scope && snapshot ? (withD2lSemester(blank, snapshot, todayIso(blank.profile.timezone)) ?? blank) : blank;
    lastStep.current = fresh.step;
    setDraft(fresh);
    setPart(0);
    setRevealed(Array(STEP_COUNT).fill(false));
    setBlockedNotice(false);
    setBuild({ status: 'idle' });
    setConfirmReset(false);
    heading.current?.focus();
  }

  const Step = STEPS[step].component;
  const parts = STEP_PARTS[step];
  const lastPart = part >= parts - 1;
  const isLast = step === STEP_COUNT - 1 && lastPart;
  const errorsHere = partsToFix(step).filter((p) => p === part).length;
  const stepsWithErrors = stepErrors.map((n, i) => ({ n, i })).filter((x) => x.n > 0);

  return (
    <div className="space-y-6">
      {mode === 'demo' ? (
        <Banner tone="info" title="You're in the demo">
          Building your own plan closes Priya&apos;s demo.
        </Banner>
      ) : null}
      {mode === 'anonymous' && step === 0 && part === 0 ? (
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
            ? 'Without an account, your plan only lives in this tab.'
            : "Sign-in isn't available in this build, so your plan lives in this tab only."}
        </Banner>
      ) : null}
      {mode === 'signedIn' && hasPlan && build.status !== 'done' ? (
        <Banner tone="warning" title="You already have a plan">
          Building a new one replaces it.
        </Banner>
      ) : null}
      {!storageOk ? (
        <Banner tone="warning" title="Answers aren't being kept on this device">
          A refresh will clear them, so finish in one go if you can.
        </Banner>
      ) : null}

      <SetupHero title={STEPS[step].title} titleId="step-title" titleRef={heading}>
        <StepTrack steps={shown.map((i) => STEP_NAMES[i])} current={Math.max(0, shown.indexOf(step))} onStepClick={(i) => goTo(shown[i])} />
      </SetupHero>

      {draft.fromD2l && step !== COURSES_STEP && draft.courses.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card bg-brand-50 px-4 py-3 text-sm text-ink">
          <Icon name="check-circle" size={18} className="shrink-0 text-brand-700" />
          <p className="min-w-0 flex-1">
            <span className="nums font-semibold">
              {plural(draft.courses.length, 'course')} and {plural(draft.fromD2l.due, 'due date')}
            </span>{' '}
            <span className="text-ink-soft">
              {outlineStatus.reading > 0
                ? `from D2L. Reading outlines for class times (${draft.courses.length - outlineStatus.reading} of ${draft.courses.length})…`
                : outlineStatus.attention > 0
                  ? `from D2L. ${outlineStatus.attention === 1 ? 'One needs' : `${outlineStatus.attention} need`} a quick answer about class times.`
                  : 'from D2L, with class times and weights.'}
            </span>
          </p>
          <Button size="sm" variant={outlineStatus.attention > 0 ? 'primary' : 'secondary'} onClick={() => goTo(COURSES_STEP)}>
            {outlineStatus.attention > 0 ? 'Answer' : 'Check courses'}
          </Button>
        </div>
      ) : null}
      {late.week >= LATE_FROM_WEEK && past.length > 0 ? (
        <div className="nums flex items-start gap-2 rounded-card bg-paper-sunk px-4 py-3 text-sm text-ink">
          <Icon name="calendar" size={18} className="mt-0.5 shrink-0 text-brand-700" />
          <p>
            <span className="font-semibold">
              You&apos;re joining in week {late.week} of {late.weeks}.
            </span>{' '}
            <span className="text-ink-soft">
              Juggle plans from today.{pastDone > 0 ? ` ${plural(pastDone, 'graded item')} already past will be marked done.` : ''}
              {stillOwed.size > 0 ? ` ${stillOwed.size === 1 ? 'One D2L shows as not handed in stays' : `${stillOwed.size} D2L shows as not handed in stay`} open.` : ''} Add your marks in Courses so it knows what you need on the rest.
            </span>
          </p>
        </div>
      ) : null}
      {draft.visited > step ? (
        <p className="text-sm">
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
        <div ref={stepBody}>
          <OutlineQueueContext.Provider value={outlines}>
            <OutlineReadingContext.Provider value={outlineReading}>
              <Step draft={draft} update={update} issues={sortBySeverity(visibleFor(step))} part={part} />
            </OutlineReadingContext.Provider>
          </OutlineQueueContext.Provider>
        </div>
      </section>

      {build.status === 'error' ? (
        <ErrorState title="Juggle couldn't build your plan" message={build.message} onRetry={buildPlan} />
      ) : null}

      {blockedNotice && errorsHere > 0 ? (
        <p id="step-blocked" tabIndex={-1} role="alert" className="flex items-start gap-1.5 text-sm font-medium text-over focus:outline-none">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          <span>Fix the {errorsHere === 1 ? 'item' : `${errorsHere} items`} marked above to continue.</span>
        </p>
      ) : null}

      {isLast && draft.courses.length === 0 ? (
        <Banner tone="info" title="No courses yet" action={<Button size="sm" variant="secondary" onClick={() => goTo(COURSES_STEP)}>Add courses</Button>}>
          You can build your plan now and add them later from Add to your plan, but there&apos;s no study to plan until you do.
        </Banner>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        {step > 0 || part > 0 ? (
          <Button variant="secondary" icon={<Icon name="arrow-left" size={18} />} onClick={back}>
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
          <Button onClick={next} aria-label={lastPart ? `Next: ${STEP_NAMES[nextShown(step)]}` : 'Next'}>
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              {lastPart ? `Next: ${STEP_NAMES[nextShown(step)]}` : 'Next'}
              <Icon name="arrow-right" size={18} />
            </span>
          </Button>
        )}
      </div>

      <div className="flex justify-center text-sm">
        {confirmReset ? (
          <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Start over">
            <span className="text-ink-soft">Clear all answers?</span>
            <Button size="sm" variant="danger" onClick={startOver}>
              Clear
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)}>
              Keep
            </Button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmReset(true)} className="min-h-11 px-2 font-medium text-ink-muted transition-colors hover:text-ink">
            Start over
          </button>
        )}
      </div>
    </div>
  );
}
