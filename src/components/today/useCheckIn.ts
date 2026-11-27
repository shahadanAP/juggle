import { useMemo, useState } from 'react';
import { useApp } from '../../lib/appState';
import { toLocalDate } from '../../lib/format';
import { track } from '../../lib/store';
import type { ISODate, UserState } from '../../types';
import { changeFor, rememberChange } from '../week/rebalanceChanges';
import { tzOf } from '../week/weekModel';
import { describeChange, rebalanceErrorMessage } from '../week/weekText';
import { answersFor, blocksOn, checkedInOn, checkinNow, type CheckInAnswer } from './todayModel';

/**
 * The daily check-in (FR-24), shared by Home and Today so both behave the same: which blocks are
 * still open, the form, saving (a rebalance that carries unfinished work over), and the result with
 * Accept, Change answers and Undo.
 */
const READY_MS = 10 * 60_000;

export function useCheckIn(state: UserState, now: string) {
  const { canUndo, applyRebalance, acceptRebalance, undoRebalance } = useApp();
  const { input, schedule } = state;
  const tz = tzOf(input);
  const today = toLocalDate(now, tz);

  const [form, setForm] = useState<{ initial: Record<string, CheckInAnswer> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [accepted, setAccepted] = useState<{ date: ISODate; line: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const answers = useMemo(() => answersFor(input, today), [input, today]);
  const blocks = useMemo(() => blocksOn(schedule, today, tz), [schedule, today, tz]);
  const open = blocks.filter((b) => !b.done && !answers[b.id]);
  // Check-in is offered once a block is within 10 minutes of ending, or has ended without an answer.
  const ready = open.filter((b) => Date.parse(b.end) - READY_MS <= Date.parse(now));
  const checkedIn = checkedInOn(input, today);

  const pending = state.lastRebalance;
  const remembered = changeFor(pending?.result);
  const pendingCheckin = remembered?.change.type === 'checkin' ? remembered.change.checkin : null;
  const showForm = form !== null && open.length > 0;

  function openForm(initial: Record<string, CheckInAnswer> = {}) {
    setError(null);
    setNote(null);
    setForm({ initial });
  }

  function save(results: Record<string, CheckInAnswer>) {
    const change = { type: 'checkin' as const, checkin: { date: today, results } };
    try {
      const result = applyRebalance(change, checkinNow(blocks, results, now));
      rememberChange(result, change, describeChange(change, input));
      setForm(null);
      setError(null);
      setNote(null);
      setAccepted(null);
      setJustSaved(true);
      void track('checkin_saved', { blocks: Object.keys(results).length });
    } catch (err) {
      setError(rebalanceErrorMessage(err));
    }
  }

  return {
    today,
    tz,
    answers,
    blocks,
    open,
    checkedIn,
    pending,
    pendingCheckin,
    canUndo,
    form,
    showForm,
    ready,
    canCheckIn: ready.length > 0 && !pendingCheckin && !showForm,
    error,
    note,
    justSaved,
    accepted,
    openForm,
    save,
    cancel: () => setForm(null),
    accept: (line: string) => {
      if (!pendingCheckin) return;
      acceptRebalance();
      setJustSaved(false);
      setAccepted({ date: pendingCheckin.date, line });
    },
    edit:
      pendingCheckin?.date === today
        ? () => {
            undoRebalance();
            setJustSaved(false);
            openForm(pendingCheckin.results);
          }
        : undefined,
    undo: () => {
      undoRebalance();
      setJustSaved(false);
      setNote('Check-in undone. Your plan is back to how it was.');
    },
  };
}

export type CheckInFlow = ReturnType<typeof useCheckIn>;
