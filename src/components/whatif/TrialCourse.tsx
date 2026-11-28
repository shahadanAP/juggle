import { useMemo, useState, type FormEvent } from 'react';
import { CANDIDATE_CREDITS, tryCourses, type Candidate } from '../../logic/trialCourse';
import type { PlannerInput } from '../../types';
import { AnswerButtons } from '../flow/AnswerButtons';
import { QuestionCard } from '../flow/QuestionCard';
import { Button, Icon, TextInput } from '../ui';
import { CompareRadar } from './CompareRadar';

type Step = 'code' | 'credits' | 'difficulty' | 'result';
const HARD = [
  { value: 'easy', label: 'Light' },
  { value: 'normal', label: 'Typical' },
  { value: 'hard', label: 'Heavy' },
] as const;

/**
 * Try a course before enrolling: a few questions, then the weeks before and after. With no outline
 * the course gets a typical term, which the result says. Nothing is saved.
 */
export function TrialCourse({ input }: { input: PlannerInput }) {
  const [added, setAdded] = useState<Candidate[]>([]);
  const [draft, setDraft] = useState<Candidate>({ code: '', credits: 3, difficulty: 'normal' });
  const [step, setStep] = useState<Step>('code');
  const [everyWeek, setEveryWeek] = useState(false);
  const trial = useMemo(() => (step === 'result' ? tryCourses(input, added) : null), [step, input, added]);

  function submitCode(e: FormEvent) {
    e.preventDefault();
    setStep('credits');
  }

  function finish(difficulty: Candidate['difficulty']) {
    setAdded((a) => [...a, { ...draft, difficulty }]);
    setStep('result');
  }

  function another() {
    setDraft({ code: '', credits: 3, difficulty: 'normal' });
    setStep('code');
  }

  if (step === 'code') {
    return (
      <QuestionCard step="code" done={0} total={3} kicker={added.length ? `Course ${added.length + 1}` : 'Try a course'} question="Which course are you thinking about?" detail="A code is enough. Leave it blank if you only want to see the effect." onBack={added.length ? () => setStep('result') : undefined}>
        <form onSubmit={submitCode} noValidate>
          <TextInput label="Course code" hideLabel placeholder="e.g. FNCE 441" maxLength={20} value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />
          <Button type="submit" className="mt-4" icon={<Icon name="arrow-right" size={16} />}>
            Next
          </Button>
        </form>
      </QuestionCard>
    );
  }
  if (step === 'credits') {
    return (
      <QuestionCard step="credits" done={1} total={3} kicker={draft.code.trim() || 'Try a course'} question="How many credits is it?" onBack={() => setStep('code')}>
        <AnswerButtons label="Credits" options={CANDIDATE_CREDITS.map((n) => ({ value: n, label: `${n} credits` }))} value={draft.credits as (typeof CANDIDATE_CREDITS)[number]} onAnswer={(credits) => { setDraft({ ...draft, credits }); setStep('difficulty'); }} />
      </QuestionCard>
    );
  }
  if (step === 'difficulty') {
    return (
      <QuestionCard step="difficulty" done={2} total={3} kicker={draft.code.trim() || 'Try a course'} question="How heavy is the workload?" detail="Ask a classmate or check the outline if you can." onBack={() => setStep('credits')}>
        <AnswerButtons label="Workload" options={HARD} value={draft.difficulty} onAnswer={finish} />
      </QuestionCard>
    );
  }

  const t = trial!;
  // A new course touches every week, so start with the weeks that get worse in a way that matters.
  const worse = new Set(t.after.filter((w, i) => w.status === 'red' || w.status !== t.before[i].status).map((w) => w.weekStart));
  const shownBefore = everyWeek || worse.size === 0 ? t.before : t.before.filter((w) => worse.has(w.weekStart));
  const shownAfter = everyWeek || worse.size === 0 ? t.after : t.after.filter((w) => worse.has(w.weekStart));
  const names = added.map((c) => c.code.trim().toUpperCase() || 'this course').join(' and ');
  const delta = t.overloadedAfter - t.overloadedBefore;
  return (
    <div className="space-y-4">
      <QuestionCard step="result" done={3} total={3} kicker="Try a course" question={delta > 0 ? `${names} adds ${delta} overloaded week${delta === 1 ? '' : 's'}` : delta < 0 ? `${names} leaves you with fewer overloaded weeks` : `${names} doesn’t add an overloaded week`} detail={`Overloaded weeks: ${t.overloadedBefore} now, ${t.overloadedAfter} with it.`} onBack={() => setStep('difficulty')}>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="secondary" onClick={another} icon={<Icon name="plus" size={16} />}>
            Try another course
          </Button>
          <Button variant="ghost" onClick={() => { setAdded([]); another(); }}>
            Start over
          </Button>
        </div>
        <p className="mt-3 text-xs text-ink-muted">Estimated with a typical term: three assignments, a midterm and a final, and class on Tuesday and Thursday afternoons. Nothing is saved to your plan.</p>
      </QuestionCard>
      <section aria-label="Weeks before and after" className="rounded-panel border border-line bg-paper-raised p-4 shadow-card sm:p-5">
        <p className="mb-3 text-sm text-ink-soft">{everyWeek || worse.size === 0 ? 'Every week of the term.' : `${worse.size} week${worse.size === 1 ? '' : 's'} that ${worse.size === 1 ? 'is' : 'are'} overloaded or get tighter.`}</p>
        <CompareRadar before={shownBefore} after={shownAfter} />
        {worse.size > 0 ? (
          <Button variant="ghost" size="sm" className="mt-2 -ml-3.5" aria-expanded={everyWeek} onClick={() => setEveryWeek((v) => !v)}>
            {everyWeek ? 'Show only the tighter weeks' : 'Show every week'}
          </Button>
        ) : null}
      </section>
    </div>
  );
}
