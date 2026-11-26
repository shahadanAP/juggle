import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { COURSE_CLASSES, COURSE_COLORS } from '../../lib/courseColor';
import { nowIso, todayIso, weekStartOf } from '../../lib/format';
import type { UserState } from '../../types';
import { Banner, Button, ButtonLink, EmptyState, Icon, PageHeader, Select, StatusBadge, TextInput, Toggle } from '../ui';
import { tzOf } from '../week/weekModel';
import { DraftEditor, DraftWriting } from './DraftEditor';
import { useDraft } from './draft';
import {
  ASKS,
  defaultMessageWeek,
  managerRequest,
  managerTemplate,
  shiftKey,
  shiftText,
  upcomingShifts,
  weekChoices,
  type Ask,
  type MessageDetails,
} from './messageModel';

/** Message your manager (`/message?week=YYYY-MM-DD`, FR-15). Drafts only; nothing is ever sent. */
export function MessageScreen({ state }: { state: UserState }) {
  const { input } = state;
  const tz = tzOf(input);
  const [params, setParams] = useSearchParams();
  const [now] = useState(nowIso);
  const choices = useMemo(() => weekChoices(input, weekStartOf(todayIso(tz), tz)), [input, tz]);
  const week = defaultMessageWeek(input, choices, params.get('week'), now);

  const header = (
    <PageHeader
      kicker="Message your manager"
      title="Ask about a shift"
      icon="message"
      lead="Pick the shifts, and Juggle drafts a short message for you to edit and copy. It never sends anything."
    />
  );

  if (input.shiftPatterns.length === 0 && input.shifts.length === 0) {
    return (
      <div>
        {header}
        <EmptyState
          icon="message"
          title="No shifts in your plan"
          description="Add your usual shifts or your roster, and you can draft a message about them here."
          action={
            <>
              <ButtonLink to="/import/roster">Add a roster</ButtonLink>
              <ButtonLink to="/start" variant="secondary">
                Edit my usual week
              </ButtonLink>
            </>
          }
        />
      </div>
    );
  }

  if (!week) {
    return (
      <div>
        {header}
        <EmptyState
          icon="calendar"
          title="No weeks left this semester"
          description="There are no upcoming weeks in your plan to ask about."
          action={<ButtonLink to="/week">Go to your week</ButtonLink>}
        />
      </div>
    );
  }

  return (
    <div>
      {header}
      <MessageForm
        state={state}
        week={week}
        choices={choices}
        now={now}
        onWeek={(w) => setParams({ week: w }, { replace: true })}
      />
    </div>
  );
}

/** One numbered step of the screen: a pen-blue number, a heading, then its card. */
function Step({ n, title, children, quiet = false }: { n: number; title: string; children: ReactNode; quiet?: boolean }) {
  return (
    <section
      className={`rounded-card p-4 sm:p-5 ${quiet ? 'border-2 border-dashed border-line-strong bg-paper/60' : 'border border-line bg-paper-raised shadow-card'}`}
    >
      <div className="mb-4 flex items-center gap-3">
        <span
          aria-hidden="true"
          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-lg font-bold ${
            quiet ? 'bg-paper-sunk text-ink-soft' : 'bg-brand-700 text-white'
          }`}
        >
          {n}
        </span>
        <h2 className="font-display text-xl leading-snug font-semibold text-ink">
          <span className="sr-only">Step {n}: </span>
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

function MessageForm({
  state,
  week,
  choices,
  now,
  onWeek,
}: {
  state: UserState;
  week: string;
  choices: ReturnType<typeof weekChoices>;
  now: string;
  onWeek: (week: string) => void;
}) {
  const { input } = state;
  const tz = tzOf(input);
  const shifts = useMemo(() => upcomingShifts(input, week, now), [input, week, now]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [managerName, setManagerName] = useState('');
  const [ask, setAsk] = useState<Ask>('swap');
  const [mentionSchool, setMentionSchool] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftedFor, setDraftedFor] = useState<string | null>(null);
  const { status, draft, version, write, skipToTemplate } = useDraft();

  // A week with a single shift needs no choosing.
  const selected = shifts.length === 1 ? shifts : shifts.filter((s) => picked.has(shiftKey(s)));
  const details: MessageDetails = { managerName, shifts: selected, ask, mentionSchool };
  const request = managerRequest(input, details);
  const requestKey = JSON.stringify(request.context);
  const status_ = choices.find((c) => c.weekStart === week)?.status ?? null;
  const jobs = new Set(selected.map((s) => s.jobLabel));
  // Each job keeps one colour on its tag, so shifts at different jobs are easy to tell apart.
  const jobList = [...new Set(shifts.map((s) => s.jobLabel))];
  const jobChip = (job: string) => COURSE_CLASSES[COURSE_COLORS[Math.max(0, jobList.indexOf(job)) % COURSE_COLORS.length]].chip;
  const errorId = 'message-shifts-error';

  function writeDraft() {
    if (status === 'writing') return;
    if (selected.length === 0) {
      setError('Pick at least one shift.');
      document.querySelector<HTMLInputElement>('[data-message-form] input[type="checkbox"]')?.focus();
      return;
    }
    setError(null);
    setDraftedFor(requestKey);
    write(request, managerTemplate(input, details));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    writeDraft();
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Step n={1} title="Pick the shifts">
        <form onSubmit={submit} noValidate data-message-form className="space-y-5">
          <div>
            <Select
              label="Week"
              hint="Overloaded weeks are listed first."
              value={week}
              options={choices.map((c) => ({ value: c.weekStart, label: c.label }))}
              onChange={(e) => {
                setPicked(new Set());
                setError(null);
                onWeek(e.target.value);
              }}
            />
            {status_ ? (
              <p className="mt-2">
                <StatusBadge status={status_} size="sm" />
              </p>
            ) : null}
          </div>

          {shifts.length === 0 ? (
            <p className="rounded-control bg-paper-sunk px-4 py-3 text-ink-soft">No upcoming shifts that week. Pick another week to ask about.</p>
          ) : (
            <fieldset aria-describedby={error ? errorId : undefined}>
              <legend className="mb-2 text-sm font-medium text-ink">Which shifts?</legend>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {shifts.map((s) => {
                  const key = shiftKey(s);
                  const on = shifts.length === 1 || picked.has(key);
                  return (
                    // A tappable chip: pen blue with a tick when picked, dashed while the shift is only estimated.
                    <label
                      key={key}
                      className={`pressable flex min-h-11 cursor-pointer items-start gap-3 rounded-[16px] border-2 px-3.5 py-3 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-700 ${
                        on ? 'border-brand-700 bg-brand-700 text-white' : 'border-line-strong bg-paper-raised text-ink hover:border-ink-muted'
                      } ${s.confirmed ? '' : 'border-dashed'}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                          on ? 'border-white bg-white text-brand-700' : 'border-line-strong bg-paper-raised'
                        }`}
                      >
                        {on ? <Icon name="check" size={14} /> : null}
                      </span>
                      <input
                        type="checkbox"
                        checked={on}
                        disabled={shifts.length === 1}
                        onChange={() => {
                          setError(null);
                          setPicked((prev) => {
                            const next = new Set(prev);
                            if (next.has(key)) next.delete(key);
                            else next.add(key);
                            return next;
                          });
                        }}
                        className="sr-only"
                      />
                      <span className="min-w-0">
                        <span className="nums block font-semibold">{shiftText(s, tz)}</span>
                        <span className={`mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm ${on ? 'text-brand-100' : 'text-ink-soft'}`}>
                          <span className={`rounded-full px-2 py-px text-xs font-semibold ${jobChip(s.jobLabel)}`}>{s.jobLabel}</span>
                          {s.confirmed ? '' : 'est. (from your usual week)'}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {error ? (
                <p id={errorId} role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-medium text-over">
                  <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </p>
              ) : null}
              {jobs.size > 1 ? (
                <p className="mt-2 text-sm text-ink-soft">These shifts are at different jobs. You may want one message per manager.</p>
              ) : null}
            </fieldset>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              label="Manager's name (optional)"
              autoComplete="off"
              maxLength={60}
              placeholder="e.g. Jordan"
              value={managerName}
              onChange={(e) => setManagerName(e.target.value)}
            />
            <Select
              label="What are you asking for?"
              value={ask}
              options={ASKS}
              onChange={(e) => setAsk(e.target.value as Ask)}
            />
          </div>

          <Toggle
            label="Mention school deadlines"
            description="Off by default. The message just says you have a scheduling conflict."
            checked={mentionSchool}
            onChange={setMentionSchool}
          />

          <div className="space-y-2">
            <Button
              type="submit"
              loading={status === 'writing'}
              loadingText="Writing…"
              disabled={shifts.length === 0}
              icon={<Icon name="message" size={18} />}
            >
              {draft ? 'Write a new draft' : 'Write a draft'}
            </Button>
            <p className="text-sm text-ink-muted">
              Only the name, dates, request and reason above are used to write it. Never your grades, courses or study permit details.
            </p>
          </div>
        </form>
      </Step>

      {status === 'idle' ? (
        <Step n={2} title="Your message" quiet>
          <p className="text-sm text-ink-soft">Your draft shows up here on a fresh page, ready to edit and copy.</p>
        </Step>
      ) : (
        <Step n={2} title="Your message">
          <div className="space-y-4">
            {status === 'writing' ? <DraftWriting onUseTemplate={skipToTemplate} /> : null}
            {draft && status === 'ready' && draftedFor !== requestKey ? (
              <Banner tone="info">You changed the details since this draft. Write a new draft, or edit this one.</Banner>
            ) : null}
            {draft ? (
              <DraftEditor
                draft={draft}
                version={version}
                label="Message"
                copiedText="Copied. Paste it into your usual chat with your manager."
              />
            ) : null}
          </div>
        </Step>
      )}
    </div>
  );
}
