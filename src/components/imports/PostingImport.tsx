import { useEffect, useId, useRef, useState } from 'react';
import { DateTime } from 'luxon';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { extractPosting } from '../../lib/api';
import { formatDate, formatDateTime, formatHours, nowIso, toLocalDate, todayIso } from '../../lib/format';
import { track } from '../../lib/store';
import type { ApplicationTask, UserState } from '../../types';
import { CellInput } from '../onboarding/cells';
import { controlClass } from '../onboarding/styles';
import { isValidDate } from '../onboarding/model';
import { Banner, Button, Card, Icon } from '../ui';
import { tzOf } from '../week/weekModel';
import { readFailure, type Failure } from './failure';
import { AddedPanel, Choice, FailureBanner, FormError, ImportHeader, PendingChangeBanner, ReaderNotes } from './ImportParts';
import { normaliseWebUrl } from './links';
import { taskHours } from './planChange';
import {
  APPLY_CHOICES,
  ROLLING_DAYS,
  applicationFromDraft,
  blankPosting,
  draftFromPosting,
  postingErrors,
  rollingDate,
  sameApplication,
  type PostingDraft,
} from './postingModel';
import { focusFirstInvalid } from './rows';
import { usePlanChange } from './usePlanChange';
import { useRead } from './useRead';

type Source = 'paste' | 'url';
const MAX_TEXT = 30_000;

/** Route state: posting text pasted on the Applications page, read as soon as this screen opens. */
export interface PostingRouteState {
  postingText?: string;
}

const plusDays = (date: string, days: number) => DateTime.fromISO(date).plus({ days }).toISODate() ?? date;

/** `/import/posting`: paste a posting or its link → check the form → added as an application and planned. */
export function PostingImport({ state }: { state: UserState }) {
  const { mode } = useApp();
  const { input } = state;
  const tz = tzOf(input);
  const ids = useId();
  const read = useRead();
  const plan = usePlanChange();
  const [source, setSource] = useState<Source>('paste');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [draft, setDraft] = useState<PostingDraft | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  /** Opened from the Applications page with pasted text (read once, then cleared from history). */
  const sourceNow = source;
  const textNow = text;
  const [fromBoard] = useState(() => !!(location.state as PostingRouteState | null)?.postingText);

  const stage = plan.applied ? 'added' : draft ? 'confirm' : 'source';
  const lastStage = useRef(stage);
  useEffect(() => {
    if (lastStage.current === stage) return;
    lastStage.current = stage;
    if (stage !== 'added') stageRef.current?.focus();
    if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0 });
  }, [stage]);

  function typeIn() {
    read.cancel();
    setNotice(null);
    setDraft(blankPosting(source === 'url' ? (normaliseWebUrl(url) ?? '') : '', todayIso(tz)));
  }

  // Text pasted on the Applications page: show it here and read it straight away, once.
  useEffect(() => {
    const pasted = (location.state as PostingRouteState | null)?.postingText;
    if (!pasted) return;
    navigate(location.pathname, { replace: true, state: null });
    setText(pasted);
    void readPosting({ source: 'paste', text: pasted });
    // Runs on arrival only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function readPosting(given?: { source: 'paste'; text: string }) {
    setFailure(null);
    setInputError(null);
    const source: Source = given?.source ?? sourceNow;
    const text = given?.text ?? textNow;
    const link = given ? null : normaliseWebUrl(url);
    if (source === 'paste' && text.trim().length < 40) {
      setInputError('Paste the posting, including the company, role and deadline.');
      document.getElementById(`${ids}-text`)?.focus();
      return;
    }
    if (source === 'paste' && text.length > MAX_TEXT) {
      setInputError('That is more text than a posting usually has. Paste only the posting.');
      document.getElementById(`${ids}-text`)?.focus();
      return;
    }
    if (source === 'url' && !link) {
      setInputError('Enter a web link that starts with https://');
      document.getElementById(`${ids}-url`)?.focus();
      return;
    }
    const req = source === 'url' && link ? { url: link } : { text: text.trim() };
    const result = await read.run((signal) => extractPosting(req, { signal }));
    if (!result) return;
    void track('posting_extracted', { ok: result.ok, source });
    if (result.ok && result.value && typeof result.value === 'object') {
      setNotice(null);
      setDraft(draftFromPosting(result.value, source, source === 'url' && link ? link : '', tz));
      return;
    }
    setFailure(
      readFailure(result.ok ? null : result.error, {
        title: "Juggle couldn't read that posting",
        offTitle: "Reading postings isn't switched on yet",
        manual: source === 'url' ? 'You can paste the text instead, or type the details in.' : 'You can type the details in instead.',
        signedIn: mode === 'signedIn',
      }),
    );
  }

  function confirm(d: PostingDraft) {
    const app = applicationFromDraft(d, tz);
    const change = plan.apply({ ...input, applications: [...input.applications.filter((a) => a.id !== app.id), app] });
    if (change) void track('application_added', { source: d.source });
  }

  const header = <ImportHeader title="Job posting" icon="briefcase" lead="Paste a posting or its link. Juggle fills in the application for you to check, then plans time for it." />;

  if (plan.applied && draft) {
    const app = plan.applied.after.input.applications.find((a) => a.id === draft.id);
    const hours = taskHours(plan.applied.after.schedule, [`app:${draft.id}`]);
    const applyBy = app?.applyBy;
    return (
      <div className="space-y-5">
        {header}
        <AddedPanel
          title={`${draft.company.trim()} is in your plan`}
          change={plan.applied}
          canUndo={plan.canUndo}
          summary={
            <>
              <p>
                {draft.role.trim()}
                {app ? `, due ${formatDateTime(app.deadline, tz)}` : ''}. Stage: Researching.
              </p>
              <p className="nums">
                {hours.planned > 0 && hours.first
                  ? `${formatHours(hours.planned)} planned, starting ${formatDateTime(hours.first, tz)}.`
                  : 'No time is planned for it yet.'}
                {hours.unplaced > 0 ? ` ${formatHours(hours.unplaced)} couldn't be placed. See the options on This week.` : ''}
              </p>
              {applyBy ? <p>Aiming to apply by {formatDate(applyBy, tz)}. Juggle reminds you on Today when the day comes.</p> : null}
            </>
          }
          onUndo={() => {
            plan.undo();
            setNotice("Removed, and your plan is back to how it was. The details are still here if you need them.");
          }}
          againLabel="Add another posting"
          extraLink={{ to: '/pipeline', label: fromBoard ? 'Back to applications' : 'See it on Applications' }}
          onAgain={() => {
            plan.reset();
            setDraft(null);
            setText('');
            setUrl('');
            setFailure(null);
            setNotice(null);
          }}
        />
      </div>
    );
  }

  if (draft) {
    return (
      <div className="space-y-5">
        {header}
        <PendingChangeBanner />
        {notice ? <Banner tone="info">{notice}</Banner> : null}
        <div ref={stageRef} tabIndex={-1} className="focus:outline-none">
          <PostingForm
            key={draft.id}
            draft={draft}
            tz={tz}
            today={todayIso(tz)}
            duplicate={sameApplication(input, draft.company, draft.role, draft.deadlineDate, tz)}
            busy={!!state.lastRebalance}
            error={plan.error}
            onChange={setDraft}
            onConfirm={() => confirm(draft)}
            onBack={() => {
              setDraft(null);
              setNotice(null);
              plan.reset();
            }}
          />
        </div>
      </div>
    );
  }

  const errorId = inputError ? `${ids}-error` : undefined;
  return (
    <div className="space-y-5">
      {header}
      <PendingChangeBanner />
      <div ref={stageRef} tabIndex={-1} className="focus:outline-none">
        <Card>
          <div className="space-y-4">
            <Choice
              label="How to add the posting"
              value={source}
              disabled={read.loading}
              options={[
                { value: 'paste', label: 'Paste text' },
                { value: 'url', label: 'Use a link' },
              ]}
              onChange={(v) => {
                setSource(v);
                setInputError(null);
                setFailure(null);
              }}
            />
            {source === 'paste' ? (
              <div>
                <label htmlFor={`${ids}-text`} className="block text-sm font-medium text-ink">
                  Posting text
                </label>
                <p id={`${ids}-hint`} className="text-sm text-ink-muted">
                  Copy the whole posting, including the deadline if there is one.
                </p>
                <textarea
                  id={`${ids}-text`}
                  rows={8}
                  value={text}
                  disabled={read.loading}
                  aria-describedby={[`${ids}-hint`, errorId].filter(Boolean).join(' ')}
                  aria-invalid={inputError ? true : undefined}
                  onChange={(e) => setText(e.target.value)}
                  className={`${controlClass(!!inputError)} mt-1.5 py-2.5`}
                />
              </div>
            ) : (
              <div>
                <label htmlFor={`${ids}-url`} className="block text-sm font-medium text-ink">
                  Posting link
                </label>
                <p id={`${ids}-hint`} className="text-sm text-ink-muted">
                  Works for public pages. If the page needs a sign-in, paste the text instead.
                </p>
                <input
                  id={`${ids}-url`}
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  placeholder="https://"
                  value={url}
                  disabled={read.loading}
                  aria-describedby={[`${ids}-hint`, errorId].filter(Boolean).join(' ')}
                  aria-invalid={inputError ? true : undefined}
                  onChange={(e) => setUrl(e.target.value)}
                  className={`${controlClass(!!inputError)} mt-1.5`}
                />
              </div>
            )}
            <FormError id={errorId}>{inputError}</FormError>
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => void readPosting()} loading={read.loading} loadingText="Reading posting…">
                Read posting
              </Button>
              {read.loading ? (
                <Button variant="ghost" onClick={read.cancel}>
                  Cancel
                </Button>
              ) : (
                <Button variant="secondary" onClick={typeIn}>
                  Type it in instead
                </Button>
              )}
            </div>
            {read.loading ? (
              <p className="text-sm text-ink-soft" role="status">
                This usually takes a few seconds. You&apos;ll check the details before anything is saved.
              </p>
            ) : (
              <p className="text-sm text-ink-muted">Nothing is added to your plan until you confirm.</p>
            )}
            <FailureBanner failure={failure} actionLabel="Type it in" onManual={typeIn} />
          </div>
        </Card>
      </div>
    </div>
  );
}

/** The editable confirm form. */
function PostingForm({
  draft,
  tz,
  today,
  duplicate,
  busy,
  error,
  onChange,
  onConfirm,
  onBack,
}: {
  draft: PostingDraft;
  tz: string;
  today: string;
  duplicate: ApplicationTask | null;
  busy: boolean;
  error: string | null;
  onChange: (next: PostingDraft) => void;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const [attempted, setAttempted] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const errors = attempted ? postingErrors(draft, today) : {};
  const set = (patch: Partial<PostingDraft>) => onChange({ ...draft, ...patch });
  const errorCount = Object.keys(errors).length;
  const past = isValidDate(draft.deadlineDate) && draft.deadlineDate < toLocalDate(nowIso(), tz);

  return (
    <div ref={root}>
      <Card
        title={draft.source === 'manual' ? 'Type in the application' : 'Check what Juggle read'}
        description="Fix anything that looks off. Nothing is saved until you confirm."
      >
        <div className="space-y-4">
          <ReaderNotes warnings={draft.warnings} />
          {draft.rolling ? (
            <Banner tone="info" title="No deadline found">
              Rolling postings can fill early, so apply soon. Juggle keeps it in your plan until {formatDate(draft.deadlineDate, tz)}. Change the date if you know it.
            </Banner>
          ) : null}
          {duplicate ? (
            <Banner tone="warning" title="This may already be in your plan">
              You already have {duplicate.company.trim()}, {duplicate.role.trim() || 'an application'}, due {formatDate(duplicate.deadline, tz, { weekday: false })}. Confirming adds a second one.
            </Banner>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <CellInput label="Company" value={draft.company} placeholder="e.g. ATB Financial" onChange={(e) => set({ company: e.target.value })} error={errors.company} />
            <CellInput label="Role" value={draft.role} placeholder="e.g. Summer analyst" onChange={(e) => set({ role: e.target.value })} error={errors.role} />
            <CellInput label="Deadline" type="date" value={draft.deadlineDate} onChange={(e) => set({ deadlineDate: e.target.value, rolling: false })} error={errors.deadlineDate} />
            <CellInput label="Time" type="time" value={draft.deadlineTime} onChange={(e) => set({ deadlineTime: e.target.value })} error={errors.deadlineTime} />
            <CellInput
              label="Hours to prepare"
              type="number"
              inputMode="decimal"
              min={0.5}
              max={40}
              step={0.5}
              value={draft.hours}
              onChange={(e) => set({ hours: e.target.value })}
              error={errors.hours}
            />
            <CellInput label="Posting link (optional)" type="url" inputMode="url" placeholder="https://" value={draft.url} onChange={(e) => set({ url: e.target.value })} error={errors.url} />
          </div>
          {!draft.deadlineDate ? (
            <Button variant="ghost" size="sm" onClick={() => set({ deadlineDate: rollingDate(tz, todayIso(tz)), deadlineTime: '23:59', rolling: true })}>
              No deadline? Plan it {ROLLING_DAYS} days out
            </Button>
          ) : null}
          {past ? (
            <p className="flex items-start gap-1.5 text-sm text-ink-soft">
              <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-tight" />
              <span>
                <span className="font-semibold text-tight">Check:</span> this date has passed, so Juggle won&apos;t plan time for it.
              </span>
            </p>
          ) : null}
          <p className="text-sm text-ink-muted">A tailored application usually takes about 2.5 h.</p>
          <ApplyByPicker draft={draft} today={today} tz={tz} error={errors.applyBy} onChange={(applyBy) => set({ applyBy })} />
          <div>
            <label htmlFor={`${draft.id}-summary`} className="block text-sm font-medium text-ink">
              What the job is (optional)
            </label>
            <textarea
              id={`${draft.id}-summary`}
              rows={3}
              maxLength={600}
              value={draft.summary}
              placeholder="e.g. Summer 2027 analyst role in Calgary, 16 weeks."
              onChange={(e) => set({ summary: e.target.value })}
              className={`${controlClass(false)} mt-1.5 py-2.5`}
            />
          </div>
          <CellInput
            label="What to send (optional)"
            value={draft.materials}
            placeholder="e.g. Resume, cover letter, transcript"
            onChange={(e) => set({ materials: e.target.value })}
          />
          {error ? (
            <Banner tone="error" title="Your plan hasn't changed">
              {error}
            </Banner>
          ) : null}
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button
              disabled={busy}
              icon={<Icon name="check" size={18} />}
              onClick={() => {
                setAttempted(true);
                if (Object.keys(postingErrors(draft, today)).length > 0) focusFirstInvalid(root.current);
                else onConfirm();
              }}
            >
              Confirm &amp; add
            </Button>
            <Button variant="ghost" onClick={onBack}>
              Back
            </Button>
            {errorCount > 0 ? <FormError>{errorCount === 1 ? '1 field needs' : `${errorCount} fields need`} a fix before saving.</FormError> : null}
          </div>
        </div>
      </Card>
    </div>
  );
}

/** "When do you want to apply?": quick picks plus a date. The plan aims for that day; the deadline stays the limit. */
function ApplyByPicker({
  draft,
  today,
  tz,
  error,
  onChange,
}: {
  draft: PostingDraft;
  today: string;
  tz: string;
  error?: string;
  onChange: (applyBy: string) => void;
}) {
  const deadline = isValidDate(draft.deadlineDate) ? draft.deadlineDate : '';
  const picks = APPLY_CHOICES.map((c) => ({ ...c, date: plusDays(today, c.days) })).filter((c) => !deadline || c.date <= deadline);
  return (
    <fieldset className="space-y-3 rounded-control border border-line p-3">
      <legend className="px-1 text-sm font-semibold text-ink">When do you want to apply?</legend>
      <p className="text-sm text-ink-soft">
        Many postings fill before the deadline. Juggle plans the work before the day you pick and reminds you on it.
      </p>
      <div className="flex flex-wrap gap-2">
        {picks.map((c) => (
          <Button
            key={c.days}
            size="sm"
            variant={draft.applyBy === c.date ? 'primary' : 'secondary'}
            aria-pressed={draft.applyBy === c.date}
            onClick={() => onChange(c.date)}
          >
            {c.label}
          </Button>
        ))}
        <Button size="sm" variant={draft.applyBy ? 'ghost' : 'primary'} aria-pressed={!draft.applyBy} onClick={() => onChange('')}>
          Any time before the deadline
        </Button>
      </div>
      <CellInput
        label="Apply by"
        type="date"
        min={today}
        max={deadline || undefined}
        value={draft.applyBy}
        onChange={(e) => onChange(e.target.value)}
        error={error}
      />
      {draft.applyBy && isValidDate(draft.applyBy) && !error ? (
        <p className="text-sm text-ink-soft">Juggle aims to have it ready by the end of {formatDate(draft.applyBy, tz)}.</p>
      ) : null}
    </fieldset>
  );
}
