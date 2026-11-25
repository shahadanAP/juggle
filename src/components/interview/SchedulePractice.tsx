import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useApp } from '../../lib/appState';
import { formatDateTime, nowIso, todayIso } from '../../lib/format';
import type { OneOffEvent, RebalanceResult, UserState } from '../../types';
import { PlanChangeNotice } from '../pipeline/PlanGate';
import { Banner, Button, Card, ErrorState, Icon, TextInput } from '../ui';
import { RebalanceCard } from '../week/RebalanceCard';
import { changeFor, rememberChange } from '../week/rebalanceChanges';
import { tzOf } from '../week/weekModel';
import { describeChange, rebalanceErrorMessage } from '../week/weekText';
import { PRACTICE_MIN, newId, practiceEvent, slotProblem, suggestSlot, type PracticeSlot } from './interviewModel';

/** "Schedule practice": adds a 20-minute block, shows what moved, with Accept / Edit / Undo. */
export function SchedulePractice({ state, role }: { state: UserState; role: string }) {
  const { applyRebalance, acceptRebalance, undoRebalance, setRebalanceExplanation, canUndo } = useApp();
  const { input, schedule } = state;
  const tz = tzOf(input);
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState<PracticeSlot>({ date: '', time: '' });
  const [suggested, setSuggested] = useState<PracticeSlot | null>(null);
  const [problem, setProblem] = useState<{ field: 'date' | 'time'; message: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'info'; text: string } | null>(null);
  const [mine, setMine] = useState<{ result: RebalanceResult; event: OneOffEvent } | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  const pending = state.lastRebalance;
  // Show the diff here only for the practice block this screen added.
  const ours = pending && mine && pending.result === mine.result ? mine : null;
  const otherWaiting = canUndo && !ours;

  function openForm() {
    const s = suggestSlot(input, schedule, nowIso());
    setSuggested(s);
    setSlot(s ?? { date: todayIso(tz), time: '' });
    setProblem(null);
    setFailed(null);
    setNotice(null);
    setOpen(true);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const p = slotProblem(input, schedule, slot, nowIso());
    setProblem(p);
    setFailed(null);
    if (p) {
      document.querySelector<HTMLInputElement>(`[data-practice-form] input[type="${p.field}"]`)?.focus();
      return;
    }
    const event = practiceEvent(slot, role, newId('practice'), tz);
    const change = { type: 'add_event' as const, event };
    try {
      const result = applyRebalance(change);
      rememberChange(result, change, describeChange(change, input));
      setMine({ result, event });
      setOpen(false);
    } catch (err) {
      setFailed(rebalanceErrorMessage(err));
    }
  }

  if (ours && pending) {
    const remembered = changeFor(pending.result);
    return (
      <RebalanceCard
        input={input}
        goals={input.goals}
        result={pending.result}
        change={remembered?.change ?? null}
        summary={remembered?.summary ?? null}
        explanation={pending.explanation}
        canUndo={canUndo}
        onExplained={setRebalanceExplanation}
        onAccept={() => {
          acceptRebalance();
          setNotice({ tone: 'success', text: `Practice is in your plan: ${formatDateTime(ours.event.start, tz)}.` });
        }}
        onUndo={() => {
          undoRebalance();
          setNotice({ tone: 'info', text: 'Back to your previous plan.' });
        }}
        onEdit={() => {
          undoRebalance();
          setNotice(null);
          setOpen(true);
        }}
      />
    );
  }

  return (
    <Card
      title="Schedule practice"
      description={`Set aside ${PRACTICE_MIN} minutes. Study blocks in the way are replanned, and you can undo it.`}
    >
      <div className="space-y-4">
        {notice ? (
          <div ref={noticeRef} tabIndex={-1} className="focus:outline-none">
            <Banner tone={notice.tone} onDismiss={() => setNotice(null)}>
              {notice.text}
            </Banner>
          </div>
        ) : null}
        {otherWaiting ? <PlanChangeNotice /> : null}

        {open ? (
          <form onSubmit={submit} noValidate data-practice-form className="space-y-4">
            {failed ? <ErrorState title="Your plan didn't change" message={failed} /> : null}
            {suggested ? (
              <p className="text-sm text-ink-soft">
                Suggested: {formatDateTime(practiceEvent(suggested, '', 'x', tz).start, tz)}, the next free time in your plan.
              </p>
            ) : (
              <p className="text-sm text-ink-soft">No free time found in the next two weeks. Pick any time that works for you.</p>
            )}
            <div className="grid grid-cols-2 gap-3 sm:max-w-md">
              <TextInput
                label="Day"
                type="date"
                min={todayIso(tz)}
                value={slot.date}
                error={problem?.field === 'date' ? problem.message : undefined}
                onChange={(e) => setSlot({ ...slot, date: e.target.value })}
              />
              <TextInput
                label="Start"
                type="time"
                value={slot.time}
                error={problem?.field === 'time' ? problem.message : undefined}
                onChange={(e) => setSlot({ ...slot, time: e.target.value })}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={otherWaiting}>
                Add practice
              </Button>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="secondary" disabled={otherWaiting} icon={<Icon name="calendar" size={18} />} onClick={openForm}>
            Schedule practice
          </Button>
        )}
      </div>
    </Card>
  );
}
