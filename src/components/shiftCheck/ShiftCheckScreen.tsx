import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { extractEmail } from '../../lib/api';
import { useApp } from '../../lib/appState';
import { formatPercent, formatWeekRange, nowIso, todayIso } from '../../lib/format';
import { mondayOf } from '../../logic/time';
import type { EmailExtractRequest, PlannerInput, RebalanceResult, Shift, UserState } from '../../types';
import { readFailure, type Failure } from '../imports/failure';
import { FailureBanner, FormError, PendingChangeBanner } from '../imports/ImportParts';
import { useRead } from '../imports/useRead';
import { controlClass } from '../onboarding/styles';
import { DraftEditor, DraftWriting } from '../pipeline/DraftEditor';
import { useDraft } from '../pipeline/draft';
import { LoadBar } from '../radar/LoadBar';
import { Banner, Button, ButtonLink, ErrorState, Icon, StatusBadge, Toggle, type IconName } from '../ui';
import { buildChange, emptyValues, validate, type Errors, type ShiftValues } from '../week/changeForms';
import { DiffList } from '../week/DiffList';
import { rememberChange } from '../week/rebalanceChanges';
import { JobPicker, TimeRow } from '../week/SomethingCameUp';
import { describeChange, diffLines, rebalanceErrorMessage } from '../week/weekText';
import { tzOf } from '../week/weekModel';
import { shiftsFromRead, type ReadShift } from './readShift';
import { replyRequest, replyTemplate, shiftWhen, type ReplyAnswer } from './reply';
import { alternatives, shiftChange, shiftWeek, simulate, verdict, type Alternative, type ShiftSim, type Verdict, type VerdictLevel } from './verdict';

const MAX_TEXT = 4_000;

interface Checked {
  shift: Shift;
  sim: ShiftSim & { result: RebalanceResult };
  verdict: Verdict;
}

const LOOK: Record<VerdictLevel, { word: string; title: string; icon: IconName; cls: string }> = {
  yes: { word: 'Yes', title: 'You can take it', icon: 'check-circle', cls: 'border-ok-line bg-ok-bg text-ok' },
  yes_but: { word: 'Yes, but', title: 'You can take it, and some study moves', icon: 'check-circle', cls: 'border-ok-line bg-ok-bg text-ok' },
  risky: { word: 'Risky', title: 'You can, but it puts something at risk', icon: 'alert', cls: 'border-tight-line bg-tight-bg text-tight' },
  no: { word: 'No', title: 'Better to say no', icon: 'x', cls: 'border-over-line bg-over-bg text-over' },
};

const ALT_NOTE: Record<VerdictLevel, string> = { yes: 'nothing moves', yes_but: 'some study moves', risky: 'risky', no: '' };

/** `/shift-check`: a manager asked for a shift; paste the text or enter it, and see whether it fits. */
export function ShiftCheckScreen({ state }: { state: UserState }) {
  const { applyRebalance, undoRebalance, canUndo, mode } = useApp();
  const { input, schedule } = state;
  const tz = tzOf(input);
  const ids = useId();
  const read = useRead();
  const [text, setText] = useState('');
  const [textError, setTextError] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [found, setFound] = useState<ReadShift[] | null>(null);
  const [form, setForm] = useState<ShiftValues>(() => {
    const today = todayIso(tz);
    const v = emptyValues('add_shift', input, mondayOf(today), today);
    if (v.kind !== 'add_shift') throw new Error('unreachable');
    return v.values;
  });
  const [errors, setErrors] = useState<Errors>({});
  const [checked, setChecked] = useState<Checked | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<ReplyAnswer | null>(null);
  const [others, setOthers] = useState<Alternative[] | null>(null);
  const [taken, setTaken] = useState<RebalanceResult | null>(null);
  const pending = !!state.lastRebalance && state.lastRebalance.result !== taken;
  const undoable = !!taken && canUndo && state.lastRebalance?.result === taken;

  function edit(values: ShiftValues) {
    setForm(values);
    // A changed shift is a new question.
    setChecked(null);
    setAnswer(null);
    setOthers(null);
  }

  async function readText() {
    setFailure(null);
    setTextError(null);
    const body = text.trim();
    if (body.length < 8) return setTextError('Paste the message first, with the day and time.');
    if (body.length > MAX_TEXT) return setTextError('That is too long to read. Paste just the message about the shift.');
    const req: EmailExtractRequest = { text: body, sentAt: nowIso(), timezone: tz, courses: [] };
    const result = await read.run((signal) => extractEmail(req, { signal }));
    if (!result) return;
    if (result.ok && Array.isArray(result.value?.items)) {
      const shifts = shiftsFromRead(result.value, input, body, nowIso());
      if (shifts.length === 0) {
        setFailure({ title: 'No shift found in that message', message: 'Enter the day and time below instead.' });
        return;
      }
      setFound(shifts);
      edit(shifts[0].values);
      return;
    }
    setFailure(
      readFailure(result.ok ? null : result.error, {
        title: "Juggle couldn't read that message",
        offTitle: "Reading messages isn't switched on yet",
        manual: 'Enter the day and time below instead.',
        signedIn: mode === 'signedIn',
      }),
    );
  }

  function check() {
    const errs = validate({ kind: 'add_shift', values: form }, input);
    setErrors(errs);
    setCheckError(null);
    if (Object.keys(errs).length > 0) return;
    const change = buildChange({ kind: 'add_shift', values: form }, input);
    if (change.type !== 'add_shift') return;
    const shift = { ...change.shift, id: `shift-ask-${form.date}-${form.start.replace(':', '')}` };
    if (Date.parse(shift.end) <= Date.now()) return setErrors({ date: 'That shift is already over. Pick a time that is still ahead.' });
    try {
      const sim = simulate(input, schedule, shift, nowIso());
      setChecked({ shift, sim, verdict: verdict(shift, input, sim) });
      setAnswer(null);
      setOthers(null);
    } catch (err) {
      setCheckError(rebalanceErrorMessage(err));
    }
  }

  function take() {
    if (!checked || pending) return;
    try {
      const change = shiftChange(input, checked.shift);
      const summary = describeChange(change, input);
      const result = applyRebalance(change);
      rememberChange(result, change, summary);
      setTaken(result);
      setAnswer('yes');
    } catch (err) {
      setCheckError(rebalanceErrorMessage(err));
    }
  }

  function undo() {
    if (!undoable) return;
    undoRebalance();
    setTaken(null);
    setAnswer(null);
  }

  function offerOther() {
    if (!checked) return;
    setAnswer('other_time');
    try {
      setOthers(alternatives(input, schedule, checked.shift, nowIso()));
    } catch {
      setOthers([]);
    }
  }

  return (
    <div className="space-y-4">
      <header className="on-brand planner-rule-blue relative overflow-hidden rounded-card bg-brand-700 px-4 py-3 text-white sm:px-5">
        <span aria-hidden="true" className="pointer-events-none absolute -top-12 -right-6 size-24 rounded-full bg-highlight" />
        <div className="relative pr-14">
          <p className="meta text-brand-100">Shift check</p>
          <h1 className="font-display text-xl leading-tight font-extrabold tracking-[-0.02em] sm:text-2xl">Can I take this shift?</h1>
          <p className="mt-1 text-sm text-brand-100">Paste what your manager sent, or enter the time. Juggle checks it against your classes, exams and study plan.</p>
        </div>
      </header>

      {pending ? <PendingChangeBanner /> : null}

      {taken ? (
        <Banner
          tone="success"
          title="It's in your plan"
          action={
            <div className="flex flex-wrap gap-2">
              {undoable ? (
                <Button size="sm" variant="secondary" onClick={undo}>
                  Undo
                </Button>
              ) : null}
              <ButtonLink size="sm" variant="ghost" to={`/week?week=${checked ? shiftWeek(checked.shift, tz) : ''}`}>
                See what moved
              </ButtonLink>
            </div>
          }
        >
          {checked ? `${checked.shift.jobLabel}, ${shiftWhen(checked.shift, tz)}. Study time was replanned around it.` : null}
        </Banner>
      ) : (
        <section aria-labelledby={`${ids}-ask`} className="space-y-4 rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-5">
          <h2 id={`${ids}-ask`} className="font-display text-lg font-extrabold text-ink">
            What did they ask?
          </h2>
          <div>
            <label htmlFor={`${ids}-text`} className="block text-sm font-medium text-ink">
              Their message
            </label>
            <textarea
              id={`${ids}-text`}
              rows={3}
              value={text}
              disabled={read.loading}
              placeholder="can you work Sat 10–4?"
              aria-invalid={textError ? true : undefined}
              aria-describedby={textError ? `${ids}-text-error` : undefined}
              onChange={(e) => setText(e.target.value)}
              className={`${controlClass(!!textError)} mt-1.5 py-2.5`}
            />
            <FormError id={`${ids}-text-error`}>{textError}</FormError>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => void readText()} loading={read.loading} loadingText="Reading…" icon={<Icon name="sparkle" size={16} />}>
                Read it
              </Button>
              {read.loading ? (
                <Button variant="ghost" size="sm" onClick={read.cancel}>
                  Cancel
                </Button>
              ) : null}
            </div>
          </div>
          <FailureBanner failure={failure} actionLabel="Enter it myself" onManual={() => document.getElementById(`${ids}-form`)?.querySelector<HTMLElement>('select, input')?.focus()} />

          {found && found.length > 1 ? (
            <fieldset>
              <legend className="text-sm font-semibold text-ink">That message has {found.length} shifts. Which one?</legend>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {found.map((f) => {
                  const on = f.values.date === form.date && f.values.start === form.start;
                  return (
                    <button
                      key={`${f.values.date}${f.values.start}`}
                      type="button"
                      aria-pressed={on}
                      onClick={() => edit(f.values)}
                      className={`pressable min-h-11 rounded-control border-2 px-3 text-sm font-semibold ${on ? 'border-brand-700 bg-brand-50 text-brand-800' : 'border-line bg-paper text-ink'}`}
                    >
                      {shiftLabel(f.values, input)}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ) : null}
          {found?.some((f) => f.guessedEnd && f.values.date === form.date && f.values.start === form.start) ? (
            <p className="text-sm text-ink-soft">The message didn&apos;t say when it ends, so 4 hours is filled in. Change it if you know.</p>
          ) : null}

          <form
            id={`${ids}-form`}
            noValidate
            data-change-form
            className="space-y-3 border-t border-line pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              check();
            }}
          >
            <p className="text-sm font-semibold text-ink">{found ? 'Check what was read' : 'Or enter it yourself'}</p>
            <JobPicker input={input} value={form.jobLabel} newJob={form.newJob} errors={errors} onChange={(p) => edit({ ...form, ...p })} />
            <TimeRow values={form} errors={errors} onChange={(p) => edit({ ...form, ...p })} />
            <Toggle
              label="Off-campus job"
              description="Off-campus hours count toward the 24 h weekly limit for international students."
              checked={form.offCampus}
              onChange={(offCampus) => edit({ ...form, offCampus })}
            />
            <Button type="submit" icon={<Icon name="search" size={18} />}>
              Check this shift
            </Button>
          </form>
        </section>
      )}

      {checkError ? <ErrorState title="Juggle couldn't check that shift" message={checkError} /> : null}

      {checked && !taken ? (
        <VerdictCard checked={checked} input={input} tz={tz}>
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            {checked.verdict.level !== 'no' ? (
              <Button onClick={take} disabled={pending} icon={<Icon name="check" size={18} />}>
                Take it
              </Button>
            ) : null}
            <Button variant={answer === 'no' ? 'primary' : 'secondary'} aria-pressed={answer === 'no'} onClick={() => setAnswer('no')}>
              Say no
            </Button>
            <Button variant={answer === 'other_time' ? 'primary' : 'secondary'} aria-pressed={answer === 'other_time'} onClick={offerOther}>
              Offer another time
            </Button>
          </div>
          {answer === 'other_time' && others ? (
            others.length > 0 ? (
              <div className="mt-3">
                <p className="text-sm font-semibold text-ink">
                  {others.every((o) => o.verdict.level === 'risky') ? 'Times that week with no clash (the week stays busy)' : 'Times that week that fit'}
                </p>
                <ul className="mt-1 space-y-1 text-sm text-ink">
                  {others.map((o) => (
                    <li key={o.shift.id} className="flex items-center gap-2">
                      <Icon name={o.verdict.level === 'risky' ? 'alert' : 'check'} size={16} className={o.verdict.level === 'risky' ? 'text-tight' : 'text-ok'} />
                      <span className="nums">{shiftWhen(o.shift, tz)}</span>
                      <span className="text-ink-muted">{ALT_NOTE[o.verdict.level]}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-3 text-sm text-ink-soft">Every other time that week clashes with something, so the reply below just says no.</p>
            )
          ) : null}
        </VerdictCard>
      ) : null}

      {checked && answer && (answer !== 'other_time' || others) ? (
        <ReplyBox
          key={`${answer}-${checked.shift.id}-${others?.length ?? 0}`}
          answer={answer === 'other_time' && others?.length === 0 ? 'no' : answer}
          shift={checked.shift}
          others={(others ?? []).map((o) => o.shift)}
          tz={tz}
        />
      ) : null}
    </div>
  );
}

function shiftLabel(v: ShiftValues, input: PlannerInput): string {
  const change = buildChange({ kind: 'add_shift', values: v }, input);
  return change.type === 'add_shift' ? shiftWhen(change.shift, tzOf(input)) : `${v.date} ${v.start}`;
}

function VerdictCard({
  checked,
  input,
  tz,
  children,
}: {
  checked: Checked;
  input: PlannerInput;
  tz: string;
  children: ReactNode;
}) {
  const { shift, sim, verdict: v } = checked;
  const look = LOOK[v.level];
  const week = shiftWeek(shift, tz);
  const before = sim.before.find((w) => w.weekStart === week);
  const after = sim.after.find((w) => w.weekStart === week);
  // Only what changes in the shift's week (sim.diff is already narrowed to it).
  const lines = useMemo(() => diffLines({ ...sim.result, diff: sim.diff }, input), [sim.result, sim.diff, input]);
  return (
    <section aria-labelledby="shift-verdict" className="space-y-3 rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-5">
      <div className={`flex items-start gap-3 rounded-card border px-3 py-2.5 ${look.cls}`}>
        <Icon name={look.icon} size={24} className="mt-0.5 shrink-0" />
        <div className="min-w-0">
          <h2 id="shift-verdict" className="font-display text-2xl leading-tight font-extrabold">
            {look.word}
            <span className="sr-only">: </span>
          </h2>
          <p className="font-semibold text-ink">{look.title}</p>
          <p className="nums text-sm text-ink-soft">
            {shift.jobLabel}, {shiftWhen(shift, tz)}
          </p>
        </div>
      </div>
      <ul className="space-y-1.5">
        {v.reasons.map((r) => (
          <li key={r} className="flex items-start gap-2 text-ink">
            <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-ink-muted" />
            <span className="nums">{r}</span>
          </li>
        ))}
      </ul>
      {before && after ? (
        <div className="rounded-card bg-paper-sunk px-3 py-2.5">
          <p className="text-sm font-semibold text-ink">Week of {formatWeekRange(week)}</p>
          <WeekRow label="Now" load={before.load} status={before.status} />
          <WeekRow label="With it" load={after.load} status={after.status} from={before.load} />
        </div>
      ) : null}
      {lines.length > 0 ? (
        <div>
          <p className="text-sm font-semibold text-ink">What would change that week</p>
          <DiffList lines={lines} courses={input.courses} className="mt-1" />
        </div>
      ) : null}
      {children}
    </section>
  );
}

function WeekRow({ label, load, status, from }: { label: string; load: number; status: 'green' | 'amber' | 'red'; from?: number }) {
  return (
    <div className="mt-1.5 grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-2">
      <span className="text-sm text-ink-soft">{label}</span>
      <LoadBar load={load} status={status} from={from} />
      <span className="flex items-center gap-2">
        <span className="nums text-sm font-semibold text-ink">{formatPercent(load)}</span>
        <StatusBadge status={status} size="sm" />
      </span>
    </div>
  );
}

/** The drafted reply to the manager: AI when it answers in time, the template otherwise. Never sent by Juggle. */
function ReplyBox({ answer, shift, others, tz }: { answer: ReplyAnswer; shift: Shift; others: Shift[]; tz: string }) {
  const { status, draft, version, write, skipToTemplate } = useDraft();
  // Fixed for this box's life: the parent remounts it (a new key) when the answer or times change.
  const [req] = useState(() => replyRequest(answer, shift, tz, others));
  useEffect(() => {
    write(req, replyTemplate(req));
  }, [req, write]);
  return (
    <section aria-label="Reply to your manager" className="space-y-2 rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-5">
      <h2 className="font-display text-lg font-extrabold text-ink">Reply to your manager</h2>
      {status === 'writing' && !draft ? <DraftWriting onUseTemplate={skipToTemplate} /> : null}
      {draft ? (
        <DraftEditor
          draft={draft}
          version={version}
          label="Your reply"
          rows={4}
          copiedText="Copied. Paste it into your chat with your manager."
          onRewrite={() => write(req, replyTemplate(req))}
        />
      ) : null}
      <p className="text-xs text-ink-muted">It gives no reasons. Add one only if you want to.</p>
    </section>
  );
}
