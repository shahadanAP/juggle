import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
}));
vi.mock('../../lib/api', () => ({
  interviewQuestions: vi.fn(),
  scoreInterview: vi.fn(),
  explainStream: vi.fn(() => new Promise(() => {})),
  isApiError: (e: unknown) => e instanceof Error && e.name === 'ApiError',
}));

import {
  HISTORY_KEY,
  average,
  checkScore,
  loadHistory,
  practiceEvent,
  saveHistory,
  slotProblem,
  suggestSlot,
} from '../../components/interview/interviewModel';
import { BLOCK_THU, movedResult, testInput, testSchedule } from '../../components/week/__tests__/weekFixture';
import { explainStream, interviewQuestions, scoreInterview } from '../../lib/api';
import { rebalance } from '../../lib/engine';
import type { InterviewScore } from '../../types';
import { Interview } from '../Interview';
import { app, renderPage } from './planHarness';

const questions = vi.mocked(interviewQuestions);
const score = vi.mocked(scoreInterview);
const SCORE: InterviewScore = { structure: 3, specificity: 2, relevance: 4, clarity: 5, rewrite: 'Start with the result.' };
const ANSWER = 'I led a group project and split the work early so we finished on time.';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T16:00:00Z')); // Tue Oct 20, 10 am in Calgary
  vi.mocked(explainStream).mockImplementation(() => new Promise(() => {}));
  questions.mockResolvedValue({ questions: ['Why finance?', ' ', 'Tell me about a model you built.'] });
  score.mockResolvedValue(SCORE);
  saveHistory(null, []);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
  localStorage.clear();
});

async function startRound() {
  fireEvent.click(await screen.findByRole('button', { name: 'Get questions' }));
  await screen.findByText(/Question 1 of/);
}

describe('Mock interview', () => {
  it('prefills from the link, asks, scores and shows the rubric and trend', async () => {
    renderPage(<Interview />, '/interview?role=Summer+analyst&company=RBC', testInput(), testSchedule());
    await startRound();
    expect(questions.mock.calls[0][0]).toEqual({ role: 'Summer analyst', company: 'RBC', count: 3 });
    expect(screen.getByText('Question 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Why finance?' })).toBeInTheDocument();
    expect(screen.queryByText(/General practice questions/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }));
    expect(screen.getByText('Write a sentence or two first.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: ANSWER } });
    fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }));
    const list = await screen.findByRole('list', { name: 'Feedback scores' });
    expect(within(list).getByText('Specificity').parentElement).toHaveTextContent('2 of 5');
    // The weakest part is called out in words, not only by its highlighter background.
    expect(within(list).getByText('Work on this next').closest('li')).toHaveTextContent('Specificity');
    // A scored answer is an earned moment: a short, decorative burst beside the Feedback heading.
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Feedback' }).querySelector('[aria-hidden="true"] .celebrate-piece')).not.toBeNull(),
    );
    expect(screen.getByText('Start with the result.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'One scored answer, averaging 3.5 of 5.' })).toBeInTheDocument();
    // Only date, role and numbers are kept.
    expect(Object.keys(loadHistory(null)[0]).sort()).toEqual(['clarity', 'date', 'id', 'relevance', 'role', 'specificity', 'structure']);

    fireEvent.click(screen.getByRole('button', { name: 'Clear scores' }));
    expect(loadHistory(null)).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(loadHistory(null)).toHaveLength(1);
  });

  it('falls back to labelled general questions when AI fails', async () => {
    questions.mockRejectedValue(new Error('down'));
    renderPage(<Interview />, '/interview?role=Analyst', testInput(), testSchedule());
    await startRound();
    expect(screen.getByText('General practice questions, not written for this role.')).toBeInTheDocument();
    expect(screen.getByText('Question 1 of 3')).toBeInTheDocument();
  });

  it('keeps the answer when scoring fails and retries', async () => {
    score.mockRejectedValueOnce(Object.assign(new Error('That took longer than expected.'), { name: 'ApiError' }));
    renderPage(<Interview />, '/interview?role=Analyst', testInput(), testSchedule());
    await startRound();
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: ANSWER } });
    fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }));
    fireEvent.click(screen.getByRole('button', { name: /Reading your answer/ })); // double submit is ignored
    expect(await screen.findByText(/That took longer than expected\. Your answer is still here\./)).toBeInTheDocument();
    expect(score).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('Your answer')).toHaveValue(ANSWER);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('list', { name: 'Feedback scores' })).toBeInTheDocument();
  });

  it('rejects an unusable score and cancels the request when moving on', async () => {
    score.mockResolvedValueOnce({ ...SCORE, clarity: 9 as never });
    renderPage(<Interview />, '/interview?role=Analyst', testInput(), testSchedule());
    await startRound();
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: ANSWER } });
    fireEvent.click(screen.getByRole('button', { name: 'Get feedback' }));
    expect(await screen.findByText(/didn't come through properly/)).toBeInTheDocument();
    expect(loadHistory(null)).toEqual([]);

    let signal: AbortSignal | undefined;
    score.mockImplementationOnce((_r, o) => {
      signal = o?.signal;
      return new Promise(() => {});
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip to next' }));
    expect(signal?.aborted).toBe(true);
    expect(screen.getByText('Question 2 of 2')).toBeInTheDocument();
  });

  it('schedules a 20-minute practice block, shows what moved and undoes it', async () => {
    vi.mocked(rebalance).mockImplementation((input, _c, change) => {
      const next = structuredClone(input);
      if (change.type === 'add_event') next.oneOffEvents.push(change.event);
      return { input: next, result: movedResult() };
    });
    renderPage(<Interview />, '/interview?role=Analyst', testInput(), testSchedule());
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule practice' }));
    expect(screen.getByLabelText('Day')).toHaveValue('2026-10-20');
    expect(screen.getByLabelText('Start')).toHaveValue('11:00');

    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '18:00' } }); // during the café shift
    fireEvent.click(screen.getByRole('button', { name: 'Add practice' }));
    expect(screen.getByText(/That overlaps Cafe \(5 – 9 pm\)/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '12:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add practice' }));
    const ev = app.current?.state?.input.oneOffEvents.find((e) => e.title === 'Interview practice: Analyst');
    expect(ev).toMatchObject({ start: '2026-10-20T18:00:00Z', end: '2026-10-20T18:20:00Z' });
    expect(screen.getByRole('heading', { name: 'Your plan changed' })).toBeInTheDocument();
    expect(screen.getByText(/FNCE 341 midterm prep · Thu 2 pm → Sat 9 am/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(app.current?.state?.input.oneOffEvents.some((e) => e.title.startsWith('Interview practice'))).toBe(false));
    expect(screen.getByText('Back to your previous plan.')).toBeInTheDocument();
  });

  it('shows a calm error when replanning is not available', async () => {
    vi.mocked(rebalance).mockImplementation(() => {
      throw new Error('not implemented: rebalance');
    });
    renderPage(<Interview />, '/interview', testInput(), testSchedule());
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule practice' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add practice' }));
    expect(screen.getByText("Your plan didn't change")).toBeInTheDocument();
  });
});

describe('interview helpers', () => {
  it('checks scores', () => {
    expect(checkScore(SCORE)).toEqual(SCORE);
    expect(checkScore({ ...SCORE, structure: 0 })).toBeNull();
    expect(checkScore({ ...SCORE, clarity: '5' })).toBeNull();
    expect(average({ ...SCORE })).toBe(3.5);
  });

  it('stores signed-in history per account and ignores damaged entries', () => {
    const entry = { id: 'a', date: '2026-10-20T16:00:00Z', role: 'Analyst', structure: 3, specificity: 3, relevance: 3, clarity: 3 };
    saveHistory('user-1', [entry]);
    expect(loadHistory('user-1')).toEqual([entry]);
    expect(loadHistory('user-2')).toEqual([]);
    localStorage.setItem(`juggle:user-1:${HISTORY_KEY}`, JSON.stringify([entry, { id: 'x' }, null]));
    expect(loadHistory('user-1')).toEqual([entry]);
    localStorage.setItem(`juggle:user-1:${HISTORY_KEY}`, '{"a":1}');
    expect(loadHistory('user-1')).toEqual([]);
  });

  it('is DST-safe and treats sleep, classes and pinned blocks as busy, study blocks as movable', () => {
    const input = testInput();
    // Denver still changes clocks: UTC-7 after Nov 1.
    expect(practiceEvent({ date: '2026-11-03', time: '12:00' }, 'A', 'x', 'America/Denver').start).toBe('2026-11-03T19:00:00Z');
    const now = '2026-10-20T16:00:00Z';
    const s = testSchedule();
    const thu = { date: '2026-10-22', time: '14:00' }; // the Thu prep block
    expect(slotProblem(input, s, thu, now)).toBeNull();
    s.blocks = s.blocks.map((b) => (b.id === BLOCK_THU.id ? { ...b, pinned: true } : b));
    expect(slotProblem(input, s, thu, now)?.field).toBe('time');
    expect(slotProblem(input, s, { date: '2026-10-22', time: '02:00' }, now)?.message).toContain('sleep');
    expect(slotProblem(input, s, { date: '2026-10-22', time: '22:50' }, now)?.message).toContain('sleep');
    expect(slotProblem(input, s, { date: '2026-10-19', time: '12:00' }, now)?.field).toBe('date');
    expect(slotProblem(input, s, { date: '2026-10-26', time: '10:00' }, now)?.message).toContain('FNCE 341');
    expect(suggestSlot(input, s, now)).toEqual({ date: '2026-10-20', time: '11:00' });
  });
});
