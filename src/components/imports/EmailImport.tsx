import { useEffect, useId, useRef, useState } from 'react';
import { useApp } from '../../lib/appState';
import { extractEmail } from '../../lib/api';
import { COURSE_CLASSES, courseColor } from '../../lib/courseColor';
import { formatDate, formatDateTime, formatTimeRange, nowIso, todayIso } from '../../lib/format';
import { track } from '../../lib/store';
import type { ChangeEvent, EmailExtractRequest, UserState } from '../../types';
import { CellInput, CellSelect, CheckRow } from '../onboarding/cells';
import { DELIVERABLE_TYPES } from '../onboarding/model';
import { controlClass } from '../onboarding/styles';
import { Banner, Button, ButtonLink, Card, EmptyState, Icon } from '../ui';
import { tzOf } from '../week/weekModel';
import { emailText, parseEml } from './eml';
import {
  KIND_LABELS,
  KIND_OPTIONS,
  MAX_EMAIL_CHARS,
  PRIVACY_LINE,
  SAMPLE_EMAIL,
  appliedLine,
  applyEmailRows,
  emailErrors,
  explainChange,
  isLowConfidence,
  matchRow,
  rowDue,
  rowNotes,
  rowSpan,
  rowsFromEmail,
  type AppliedItem,
  type EmailRow,
} from './emailModel';
import { readFailure, type Failure } from './failure';
import { AddedPanel, CheckStrip, FileField, FormError, ImportHeader, PendingChangeBanner, ReaderNotes } from './ImportParts';
import { focusFirstInvalid, plural, rowSurface } from './rows';
import { usePlanChange } from './usePlanChange';
import { useRead } from './useRead';

type Source = 'paste' | 'file' | 'sample';
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MANUAL = '/week?add=1';

interface Table {
  rows: EmailRow[];
  warnings: string[];
}

interface Applied {
  items: AppliedItem[];
  explain: ChangeEvent | null;
}

/** `/import/email`: paste an email (or open a saved one) → check the table → one change to the plan, explained, with Undo. */
export function EmailImport({ state }: { state: UserState }) {
  const { mode } = useApp();
  const { input } = state;
  const tz = tzOf(input);
  const ids = useId();
  const read = useRead();
  const plan = usePlanChange();
  const [text, setText] = useState('');
  const [source, setSource] = useState<Source>('paste');
  const [file, setFile] = useState<{ name: string; sentAt: string | null } | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [table, setTable] = useState<Table | null>(null);
  const [nothing, setNothing] = useState<string[] | null>(null);
  const [applied, setApplied] = useState<Applied | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const stage = plan.applied ? 'added' : table ? 'confirm' : nothing ? 'nothing' : 'source';
  const lastStage = useRef(stage);
  useEffect(() => {
    if (lastStage.current === stage) return;
    lastStage.current = stage;
    if (stage !== 'added') stageRef.current?.focus();
    if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0 });
  }, [stage]);

  const header = (
    <ImportHeader title="Email" icon="mail" lead="Paste an email from your manager or a professor. Juggle picks out what changes for you to check, then replans." />
  );

  function startOver(keepText: boolean) {
    plan.reset();
    setTable(null);
    setNothing(null);
    setApplied(null);
    setFailure(null);
    setNotice(null);
    if (!keepText) {
      setText('');
      setFile(null);
      setSource('paste');
    }
  }

  function fillSample() {
    setText(SAMPLE_EMAIL);
    setSource('sample');
    setFile(null);
    setInputError(null);
    setFileError(null);
    setFailure(null);
  }

  async function openFile(f: File) {
    setFailure(null);
    setInputError(null);
    if (f.size > MAX_FILE_BYTES) {
      setFileError('That file is over 10 MB. Open the email and paste its text instead.');
      return;
    }
    try {
      const parsed = parseEml(await f.text());
      const body = emailText(parsed);
      if (!parsed.body.trim()) {
        setFileError("Juggle couldn't find the message in that file. Open the email and paste its text instead.");
        return;
      }
      setFileError(null);
      setText(body);
      setSource('file');
      setFile({ name: f.name, sentAt: parsed.sentAt });
    } catch {
      setFileError("That file couldn't be opened. Save the email as .eml or .txt, or paste its text instead.");
    }
  }

  async function readEmail() {
    setFailure(null);
    setInputError(null);
    const body = text.trim();
    const problem =
      body.length < 20
        ? 'Paste the email first, including the part with the dates or times.'
        : body.length > MAX_EMAIL_CHARS
          ? 'That email is too long to read in one go. Paste just the message, without the earlier replies.'
          : null;
    if (problem) {
      setInputError(problem);
      document.getElementById(`${ids}-text`)?.focus();
      return;
    }
    const req: EmailExtractRequest = {
      text: body,
      sentAt: file?.sentAt ?? nowIso(),
      timezone: tz,
      courses: input.courses.slice(0, 40).map((c) => ({ code: c.code.slice(0, 40), name: c.name.slice(0, 200) })),
    };
    const result = await read.run((signal) => extractEmail(req, { signal }));
    if (!result) return;
    if (result.ok && result.value && Array.isArray(result.value.items)) {
      const warnings = Array.isArray(result.value.warnings) ? result.value.warnings.filter((w): w is string => typeof w === 'string') : [];
      const rows = rowsFromEmail(result.value, input, tz, todayIso(tz));
      void track('email_extracted', { ok: true, source, items: rows.length });
      setNotice(null);
      if (rows.length === 0) setNothing(warnings);
      else setTable({ rows, warnings });
      return;
    }
    void track('email_extracted', { ok: false, source });
    setFailure(
      readFailure(result.ok ? null : result.error, {
        title: "Juggle couldn't read that email",
        offTitle: "Reading emails isn't switched on yet",
        manual: 'You can try again, or add it by hand.',
        signedIn: mode === 'signedIn',
      }),
    );
  }

  function confirm(rows: EmailRow[]) {
    const merged = applyEmailRows(input, rows, tz);
    if (merged.items.length === 0) return;
    const change = plan.apply(merged.input);
    if (!change) return;
    setApplied({ items: merged.items, explain: explainChange(merged.items) });
    void track('email_items_added', { count: merged.items.length, source });
  }

  if (plan.applied && applied) {
    const n = applied.items.length;
    return (
      <div className="space-y-5">
        {header}
        <AddedPanel
          title={n === 1 ? '1 change from the email is in your plan' : `${n} changes from the email are in your plan`}
          change={plan.applied}
          explain={applied.explain}
          canUndo={plan.canUndo}
          summary={
            <ul className="space-y-0.5">
              {applied.items.map((item, i) => (
                <li key={i} className="break-words">
                  {appliedLine(item, tz)}
                </li>
              ))}
            </ul>
          }
          onUndo={() => {
            plan.undo();
            setApplied(null);
            setNotice('Removed, and your plan is back to how it was. The table is still here if you need it.');
          }}
          againLabel="Add another email"
          onAgain={() => startOver(false)}
        />
      </div>
    );
  }

  if (table) {
    return (
      <div className="space-y-5">
        {header}
        <PendingChangeBanner />
        {notice ? <Banner tone="info">{notice}</Banner> : null}
        <div ref={stageRef} tabIndex={-1} className="focus:outline-none">
          <EmailConfirm
            table={table}
            state={state}
            tz={tz}
            error={plan.error}
            onRows={(rows) => setTable({ ...table, rows })}
            onConfirm={() => confirm(table.rows)}
            onBack={() => startOver(true)}
          />
        </div>
      </div>
    );
  }

  if (nothing) {
    return (
      <div className="space-y-5">
        {header}
        <div ref={stageRef} tabIndex={-1} className="space-y-4 focus:outline-none">
          <ReaderNotes warnings={nothing} />
          <EmptyState
            icon="mail"
            title="Juggle didn't find any dates in that email"
            description="It looks for shifts, due dates and appointments with a day. Nothing was added. If something in the email does change your week, add it by hand."
            action={
              <>
                <ButtonLink to={MANUAL}>Add it by hand</ButtonLink>
                <Button variant="secondary" onClick={() => startOver(true)}>
                  Try another email
                </Button>
              </>
            }
          />
        </div>
      </div>
    );
  }

  const errorId = inputError ? `${ids}-error` : undefined;
  const sentLine = file?.sentAt
    ? `Sent ${formatDateTime(file.sentAt, tz)}, from ${file.name}. Dates like "next Tuesday" count from that day.`
    : 'Dates like "next Tuesday" count from today.';
  return (
    <div className="space-y-5">
      {header}
      <PendingChangeBanner />
      <div ref={stageRef} tabIndex={-1} className="focus:outline-none">
        <Card>
          <div className="space-y-4">
            <p className="flex items-start gap-2 rounded-control bg-paper-sunk/70 px-4 py-3 text-sm text-ink">
              <Icon name="lock" size={16} className="mt-0.5 shrink-0 text-ink-muted" />
              <span>
                <span className="font-medium">{PRIVACY_LINE}</span> <span className="text-ink-soft">The text is read once to find the dates, and only what you confirm is saved.</span>
              </span>
            </p>
            <div>
              <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                <label htmlFor={`${ids}-text`} className="block text-sm font-medium text-ink">
                  Email text
                </label>
                <Button variant="secondary" size="sm" disabled={read.loading} onClick={fillSample} icon={<Icon name="mail" size={16} />}>
                  Use a sample email
                </Button>
              </div>
              <p id={`${ids}-hint`} className="text-sm text-ink-muted">
                Copy the subject and the message. {sentLine}
              </p>
              <textarea
                id={`${ids}-text`}
                rows={10}
                value={text}
                disabled={read.loading}
                placeholder={'Subject: Shift change\n\nHi, could you…'}
                aria-describedby={[`${ids}-hint`, errorId].filter(Boolean).join(' ')}
                aria-invalid={inputError ? true : undefined}
                onChange={(e) => {
                  setText(e.target.value);
                  if (source === 'sample') setSource('paste');
                  // A cleared box is a new email: its dates count from today again.
                  if (e.target.value.trim() === '') setFile(null);
                }}
                className={`${controlClass(!!inputError)} mt-1.5 py-2.5`}
              />
              {source === 'sample' ? <p className="mt-1.5 text-sm text-ink-soft">This is a made-up example email, so you can see how it works.</p> : null}
            </div>
            <FormError id={errorId}>{inputError}</FormError>
            <FileField
              id={`${ids}-file`}
              label="Or open a saved email"
              hint="A .eml or .txt file. It's read on this device; only the text above is sent when you tap Read email."
              accept=".eml,.txt,message/rfc822,text/plain"
              disabled={read.loading}
              error={fileError}
              onPick={(f) => void openFile(f)}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => void readEmail()} loading={read.loading} loadingText="Reading email…">
                Read email
              </Button>
              {read.loading ? (
                <Button variant="ghost" onClick={read.cancel}>
                  Cancel
                </Button>
              ) : (
                <ButtonLink variant="secondary" to={MANUAL}>
                  Add it by hand
                </ButtonLink>
              )}
            </div>
            {read.loading ? (
              <p className="text-sm text-ink-soft" role="status">
                This usually takes a few seconds. You&apos;ll check every date before anything is saved.
              </p>
            ) : (
              <p className="text-sm text-ink-muted">Nothing is added to your plan until you confirm.</p>
            )}
            {failure ? (
              <Banner
                tone="warning"
                title={failure.title}
                action={
                  <>
                    <Button size="sm" variant="secondary" onClick={() => void readEmail()}>
                      Try again
                    </Button>
                    <ButtonLink size="sm" variant="ghost" to={MANUAL}>
                      Add it by hand
                    </ButtonLink>
                  </>
                }
              >
                {failure.message}
              </Banner>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
}

/** The editable confirm table: one row per item the reader found. */
function EmailConfirm({
  table,
  state,
  tz,
  error,
  onRows,
  onConfirm,
  onBack,
}: {
  table: Table;
  state: UserState;
  tz: string;
  error: string | null;
  onRows: (rows: EmailRow[]) => void;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const { input } = state;
  const { courses } = input;
  const [attempted, setAttempted] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const { rows } = table;
  const today = todayIso(tz);
  const errors = attempted ? emailErrors(rows, courses) : {};
  const errorCount = Object.keys(errors).length;
  const included = rows.filter((r) => r.include).length;
  const newDeadlines = rows.filter((r) => r.include && r.kind === 'deadline' && matchRow(r, input, tz).kind !== 'moves').length;
  const courseOptions = [{ value: '', label: courses.length > 0 ? 'Pick a course' : 'No courses yet' }, ...courses.map((c) => ({ value: c.id, label: c.code }))];
  const setRow = (key: string, patch: Partial<EmailRow>) => onRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function confirm() {
    setAttempted(true);
    if (Object.keys(emailErrors(rows, courses)).length > 0) focusFirstInvalid(root.current);
    else onConfirm();
  }

  return (
    <div ref={root}>
      <Card
        title="Check what Juggle found"
        description="Tick what belongs in your plan and fix anything that looks off. Nothing is saved until you confirm."
      >
        <div className="space-y-4">
          <ReaderNotes warnings={table.warnings} />
          <p className="text-sm text-ink-soft">
            {plural(rows.length, 'date')} found in the email. The words each one came from are under it.
          </p>

          <ul className="space-y-2" aria-label="Dates from the email">
            {rows.map((r, i) => {
              const name = r.title.trim() || `item ${i + 1}`;
              const match = matchRow(r, input, tz);
              const notes = rowNotes(r, match, tz, today);
              const info = notes.filter((n) => n.tone === 'info');
              const check = notes.find((n) => n.tone === 'check');
              const code = r.kind === 'deadline' ? courses.find((c) => c.id === r.courseId)?.code : undefined;
              return (
                <li key={r.key} data-check={isLowConfidence(r) || undefined} className={rowSurface(isLowConfidence(r))}>
                  <div className="flex flex-wrap items-center gap-x-3">
                    <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-bold tracking-wide text-brand-800">{KIND_LABELS[r.kind]}</span>
                    {code ? (
                      <span aria-hidden="true" className={`rounded-md px-2 py-0.5 text-xs font-semibold ${COURSE_CLASSES[courseColor(r.courseId, courses)].chip}`}>
                        {code}
                      </span>
                    ) : null}
                    <CheckRow
                      label={
                        <>
                          Add to my plan<span className="sr-only">: {name}</span>
                        </>
                      }
                      checked={r.include}
                      onChange={(include) => setRow(r.key, { include })}
                    />
                  </div>
                  {info.length > 0 ? (
                    <ul className="mb-2 space-y-1">
                      {info.map((n) => (
                        <li key={n.text} className="flex items-start gap-1.5 text-sm text-ink-soft">
                          <Icon name="info" size={16} className="mt-0.5 shrink-0 text-info" />
                          <span className="min-w-0 break-words">{n.text}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {check ? <CheckStrip>{check.text}</CheckStrip> : null}
                  {!r.include ? <p className="text-sm break-words text-ink-soft">{summaryLine(r, name, code, tz)}</p> : null}
                  <div role="group" aria-label={name} hidden={!r.include} className={r.include ? 'grid grid-cols-2 gap-3 sm:grid-cols-4' : undefined}>
                    <CellSelect
                      className="col-span-2 sm:col-span-1"
                      label="Kind"
                      value={r.kind}
                      options={KIND_OPTIONS}
                      onChange={(v) => {
                        const kind = v as EmailRow['kind'];
                        setRow(r.key, { kind, start: kind === 'deadline' && r.start === '' ? '23:59' : r.start, endGuessed: false });
                      }}
                    />
                    <CellInput
                      className="col-span-2 sm:col-span-3"
                      label="Title"
                      value={r.title}
                      placeholder={r.kind === 'shift' ? 'Cover shift' : r.kind === 'deadline' ? 'Quiz 3' : 'Interview'}
                      onChange={(e) => setRow(r.key, { title: e.target.value })}
                      error={errors[`${r.key}.title`]}
                    />
                    {r.kind === 'deadline' ? (
                      <>
                        <CellSelect
                          className="col-span-2"
                          label="Course"
                          value={r.courseId}
                          options={courseOptions}
                          onChange={(courseId) => setRow(r.key, { courseId })}
                          error={errors[`${r.key}.courseId`]}
                        />
                        <CellSelect
                          className="col-span-2"
                          label="Type"
                          value={r.type}
                          options={DELIVERABLE_TYPES}
                          onChange={(v) => setRow(r.key, { type: v as EmailRow['type'] })}
                        />
                        <CellInput className="col-span-2" label="Due date" type="date" value={r.date} onChange={(e) => setRow(r.key, { date: e.target.value })} error={errors[`${r.key}.date`]} />
                        <CellInput className="col-span-2" label="Due time" type="time" value={r.start} onChange={(e) => setRow(r.key, { start: e.target.value })} error={errors[`${r.key}.start`]} />
                      </>
                    ) : (
                      <>
                        <CellInput className="col-span-2" label="Date" type="date" value={r.date} onChange={(e) => setRow(r.key, { date: e.target.value })} error={errors[`${r.key}.date`]} />
                        <CellInput label="Starts" type="time" value={r.start} onChange={(e) => setRow(r.key, { start: e.target.value })} error={errors[`${r.key}.start`]} />
                        <CellInput label="Ends" type="time" value={r.end} onChange={(e) => setRow(r.key, { end: e.target.value, endGuessed: false })} error={errors[`${r.key}.end`]} />
                      </>
                    )}
                  </div>
                  {r.quote ? (
                    <blockquote className="mt-3 border-l-2 border-line-strong pl-3 text-sm break-words text-ink-soft">
                      <span className="sr-only">From the email: </span>
                      &ldquo;{r.quote}&rdquo;
                    </blockquote>
                  ) : null}
                </li>
              );
            })}
          </ul>

          {newDeadlines > 0 ? (
            <p className="text-sm text-ink-soft">
              New deadlines are added without a grade weight, so Juggle plans a little prep for {newDeadlines === 1 ? 'it' : 'them'}. A moved deadline keeps its weight.
            </p>
          ) : null}
          {error ? (
            <Banner tone="error" title="Your plan hasn't changed">
              {error}
            </Banner>
          ) : null}
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button onClick={confirm} disabled={included === 0 || !!state.lastRebalance} icon={<Icon name="check" size={18} />}>
              {included > 0 ? `Confirm & add ${plural(included, 'item')}` : 'Confirm & add'}
            </Button>
            <Button variant="ghost" onClick={onBack}>
              Back
            </Button>
            {included === 0 ? <p className="text-sm text-ink-soft">Tick at least one item to add.</p> : null}
            {errorCount > 0 ? <FormError>{errorCount === 1 ? '1 field needs' : `${errorCount} fields need`} a fix before saving.</FormError> : null}
          </div>
        </div>
      </Card>
    </div>
  );
}

/** One line for an unticked row, so it can still be recognised. */
function summaryLine(r: EmailRow, name: string, code: string | undefined, tz: string): string {
  const title = code ? `${code} ${name}` : name;
  if (r.kind === 'deadline') {
    const due = rowDue(r, tz);
    return due ? `${title}, due ${formatDateTime(due, tz)}` : title;
  }
  const span = rowSpan(r, tz);
  if (span) return `${title}, ${formatDate(span.start, tz)}, ${formatTimeRange(span.start, span.end, tz)}`;
  return r.date ? `${title}, ${formatDate(r.date, tz)}` : title;
}
