import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { interviewQuestions, isApiError, scoreInterview } from '../../lib/api';
import { useApp } from '../../lib/appState';
import { nowIso } from '../../lib/format';
import type { InterviewScore, UserState } from '../../types';
import { Banner, Button, Card, Icon, PageHeader, Select, TextInput } from '../ui';
import { tzOf } from '../week/weekModel';
import {
  COUNTS,
  GENERIC_QUESTIONS,
  checkScore,
  cleanQuestions,
  loadHistory,
  newId,
  saveHistory,
  upsertEntry,
  type HistoryEntry,
} from './interviewModel';
import { SchedulePractice } from './SchedulePractice';
import { ScoreTrend, ScoreView } from './ScoreView';

const QUESTIONS_TIMEOUT_MS = 15_000;
const MIN_ANSWER = 20;

interface Answer {
  id: string;
  question: string;
  text: string;
  score: InterviewScore | null;
  /** The text the score is for (the answer may be edited afterwards). */
  scoredText: string | null;
}

interface SessionData {
  role: string;
  company: string;
  generic: boolean;
  answers: Answer[];
}

/** Mock interview (`/interview`, FR-09). Answers stay on this screen; only scores are kept. */
export function InterviewScreen({ state }: { state: UserState }) {
  const { mode, user } = useApp();
  const [params] = useSearchParams();
  const tz = tzOf(state.input);
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const [session, setSession] = useState<SessionData | null>(null);
  const [setup, setSetup] = useState({
    role: (params.get('role') ?? '').slice(0, 120),
    company: (params.get('company') ?? '').slice(0, 120),
    count: 3,
  });
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory(scope));
  const [cleared, setCleared] = useState<HistoryEntry[] | null>(null);

  function record(answer: Answer, role: string, score: InterviewScore) {
    const { structure, specificity, relevance, clarity } = score;
    const entry: HistoryEntry = { id: answer.id, date: nowIso(), role, structure, specificity, relevance, clarity };
    // Read again first: another tab may have added scores.
    setHistory(saveHistory(scope, upsertEntry(loadHistory(scope), entry)));
    setCleared(null);
  }

  return (
    <div>
      <PageHeader
        kicker="Mock interview"
        title={session ? session.role : 'Practise your answers'}
        lead={
          session
            ? undefined
            : 'Answer a few questions in writing and get feedback on structure, specificity, relevance and clarity.'
        }
      />
      <div className="space-y-4">
        {session ? (
          <Session
            key={session.answers[0].id}
            session={session}
            onScored={(answer, score) => record(answer, session.role, score)}
            onFinish={() => setSession(null)}
          />
        ) : (
          <Setup values={setup} onChange={setSetup} onStart={setSession} />
        )}

        <SchedulePractice state={state} role={session?.role ?? setup.role} />

        <Card
          title="Your scores over time"
          actions={
            history.length > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setCleared(history);
                  setHistory(saveHistory(scope, []));
                }}
              >
                Clear scores
              </Button>
            ) : undefined
          }
        >
          {history.length > 0 ? (
            <ScoreTrend entries={history} tz={tz} />
          ) : (
            <p className="text-sm text-ink-soft">Scores from your practice answers show up here.</p>
          )}
          {cleared ? (
            <Banner
              tone="info"
              className="mt-3"
              action={
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setHistory(saveHistory(scope, [...cleared, ...loadHistory(scope)]));
                    setCleared(null);
                  }}
                >
                  Undo
                </Button>
              }
            >
              Scores cleared.
            </Banner>
          ) : null}
          <p className="mt-3 text-sm text-ink-muted">
            {scope
              ? 'Only the date, role and numbers are kept, on this device. Your answers are not saved.'
              : 'In the demo, scores last until you close the tab. Your answers are not saved.'}
          </p>
        </Card>
      </div>
    </div>
  );
}

// ---------- setup ----------

function Setup({
  values,
  onChange,
  onStart,
}: {
  values: { role: string; company: string; count: number };
  onChange: (v: { role: string; company: string; count: number }) => void;
  onStart: (session: SessionData) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const running = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [],
  );

  function start(questions: string[], generic: boolean) {
    running.current?.abort();
    running.current = null;
    const list = questions.length > 0 ? questions : GENERIC_QUESTIONS.slice(0, values.count);
    onStart({
      role: values.role.trim() || 'General practice',
      company: values.company.trim(),
      generic: generic || questions.length === 0,
      answers: list.map((question) => ({ id: newId('answer'), question, text: '', score: null, scoredText: null })),
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (running.current) return;
    const role = values.role.trim();
    if (!role) {
      setError('Add the role you want to practise for.');
      document.getElementById('interview-role')?.focus();
      return;
    }
    setError(null);
    setLoading(true);
    const controller = new AbortController();
    running.current = controller;
    const company = values.company.trim();
    interviewQuestions({ role, count: values.count, ...(company ? { company } : {}) }, { signal: controller.signal, timeoutMs: QUESTIONS_TIMEOUT_MS }).then(
      (res) => {
        if (running.current === controller) start(cleanQuestions(res?.questions, values.count), false);
      },
      () => {
        if (running.current === controller) start([], true);
      },
    );
  }

  const locked = loading;
  return (
    <Card title="Set up a practice round">
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput
            id="interview-role"
            label="Role"
            placeholder="e.g. Summer analyst"
            maxLength={120}
            value={values.role}
            error={error ?? undefined}
            disabled={locked}
            onChange={(e) => {
              setError(null);
              onChange({ ...values, role: e.target.value });
            }}
          />
          <TextInput
            label="Company (optional)"
            placeholder="e.g. ATB Financial"
            maxLength={120}
            value={values.company}
            disabled={locked}
            onChange={(e) => onChange({ ...values, company: e.target.value })}
          />
          <Select
            label="Questions"
            value={String(values.count)}
            disabled={locked}
            options={COUNTS.map((n) => ({ value: String(n), label: `${n} questions` }))}
            onChange={(e) => onChange({ ...values, count: Number(e.target.value) })}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" loading={loading} loadingText="Getting questions…" icon={<Icon name="mic" size={18} />}>
            Get questions
          </Button>
          <Button variant="ghost" onClick={() => start([], true)}>
            Use general questions
          </Button>
        </div>
        <p role="status" className="sr-only">
          {loading ? 'Getting questions' : ''}
        </p>
        <p className="text-sm text-ink-muted">
          The role and company are used to write the questions. Feedback covers how you answer, never your chances of getting the job.
        </p>
      </form>
    </Card>
  );
}

// ---------- questions ----------

function Session({
  session,
  onScored,
  onFinish,
}: {
  session: SessionData;
  onScored: (answer: Answer, score: InterviewScore) => void;
  onFinish: () => void;
}) {
  const [answers, setAnswers] = useState(session.answers);
  const [index, setIndex] = useState(0);
  const [scoring, setScoring] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const [done, setDone] = useState(false);
  const running = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [],
  );

  useEffect(() => {
    heading.current?.focus();
  }, [index, done]);

  const answer = answers[index];
  const total = answers.length;
  const isLast = index === total - 1;
  const busy = scoring === answer.id;
  const stale = answer.score !== null && answer.scoredText !== answer.text;
  const patch = (id: string, p: Partial<Answer>) => setAnswers((as) => as.map((a) => (a.id === id ? { ...a, ...p } : a)));

  function stopScoring() {
    running.current?.abort();
    running.current = null;
    setScoring(null);
  }

  function go(to: number) {
    stopScoring();
    setError(null);
    setIndex(to);
  }

  function getFeedback() {
    if (running.current) return;
    const { id, question, text } = answer;
    if (text.trim().length < MIN_ANSWER) {
      setError({ id, message: 'Write a sentence or two first.' });
      return;
    }
    setError(null);
    setScoring(id);
    const controller = new AbortController();
    running.current = controller;
    scoreInterview({ role: session.role, question, answer: text.trim() }, { signal: controller.signal }).then(
      (res) => {
        if (running.current !== controller) return;
        stopScoring();
        const score = checkScore(res);
        if (!score) {
          setError({ id, message: "The feedback didn't come through properly. Your answer is still here, so you can try again." });
          return;
        }
        patch(id, { score, scoredText: text });
        onScored({ ...answer }, score);
      },
      (err: unknown) => {
        if (running.current !== controller) return;
        stopScoring();
        const why = isApiError(err) ? err.message : "Feedback isn't available right now.";
        setError({ id, message: `${why} Your answer is still here.` });
      },
    );
  }

  if (done) {
    const scored = answers.filter((a) => a.score);
    return (
      <Card>
        <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold text-ink focus:outline-none">
          Round finished
        </h2>
        <p className="mt-1 text-ink-soft">
          {scored.length === 0
            ? 'No answers were scored this time.'
            : `${scored.length} of ${total} ${total === 1 ? 'answer' : 'answers'} scored. The scores are in the chart below.`}{' '}
          Your answers are cleared when you start again.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={onFinish}>Start another round</Button>
          <Button variant="ghost" onClick={() => setDone(false)} icon={<Icon name="arrow-left" size={18} />}>
            Back to questions
          </Button>
        </div>
      </Card>
    );
  }

  const errorHere = error?.id === answer.id ? error.message : null;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="nums text-sm font-medium text-ink-soft">
          Question {index + 1} of {total}
        </p>
        {session.company ? <p className="text-sm text-ink-soft">{session.company}</p> : null}
      </div>
      {session.generic ? (
        <p className="mt-3 flex items-start gap-2 rounded-control bg-paper-sunk/70 px-3 py-2 text-sm text-ink-soft">
          <Icon name="info" size={16} className="mt-0.5 shrink-0" />
          General practice questions, not written for this role.
        </p>
      ) : null}
      <h2 ref={heading} tabIndex={-1} className="mt-3 text-xl leading-snug font-semibold text-balance break-words text-ink focus:outline-none">
        {answer.question}
      </h2>

      <div className="mt-4 space-y-1.5">
        <label htmlFor={answer.id} className="block text-sm font-medium text-ink">
          Your answer
        </label>
        <textarea
          id={answer.id}
          rows={8}
          maxLength={4000}
          value={answer.text}
          readOnly={busy}
          aria-describedby={`${answer.id}-hint${errorHere ? ` ${answer.id}-error` : ''}`}
          onChange={(e) => {
            patch(answer.id, { text: e.target.value });
            setError(null);
          }}
          className="block w-full rounded-control border border-line-strong bg-paper-raised px-3.5 py-2.5 text-base text-ink transition-colors hover:border-ink-muted focus:outline-none focus-visible:border-brand-700 read-only:opacity-70"
        />
        <p id={`${answer.id}-hint`} className="text-sm text-ink-muted">
          Try one real example: the situation, what you did, and what happened. Leave out personal details about other people.
        </p>
      </div>

      {errorHere ? (
        <Banner tone="warning" className="mt-3">
          <span id={`${answer.id}-error`}>{errorHere}</span>
        </Banner>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button onClick={getFeedback} loading={busy} loadingText="Reading your answer…" disabled={answer.score !== null && !stale}>
          {answer.score ? 'Score it again' : errorHere && answer.text.trim().length >= MIN_ANSWER ? 'Try again' : 'Get feedback'}
        </Button>
        {busy ? (
          <Button variant="ghost" onClick={stopScoring}>
            Cancel
          </Button>
        ) : null}
      </div>

      <div role="status" aria-live="polite">
        {answer.score ? (
          <div className="mt-6 border-t border-line pt-4">
            <h3 className="mb-4 font-semibold text-ink">Feedback</h3>
            {stale ? <p className="mb-3 text-sm text-ink-soft">You changed your answer since this feedback.</p> : null}
            <ScoreView score={answer.score} />
          </div>
        ) : null}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <Button variant="ghost" size="sm" disabled={index === 0} onClick={() => go(index - 1)} icon={<Icon name="arrow-left" size={16} />}>
          Previous
        </Button>
        {isLast ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              stopScoring();
              setError(null);
              setDone(true);
            }}
          >
            Finish
          </Button>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => go(index + 1)}>
            {answer.score ? 'Next question' : 'Skip to next'}
          </Button>
        )}
      </div>
    </Card>
  );
}
