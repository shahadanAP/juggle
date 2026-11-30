import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
  retrospective: vi.fn(),
}));

import { retrospective } from '../../../lib/engine';
import { useApp } from '../../../lib/appState';
import { RetroScreen } from '../RetroScreen';
import type { Retrospective } from '../../../types';
import { renderWithPlan, testInput, testSchedule } from '../../week/__tests__/weekFixture';

function Retro() {
  const { state } = useApp();
  return state ? <RetroScreen state={state} /> : <p>No plan</p>;
}

const mockRetro = vi.mocked(retrospective);
const DATA: Retrospective = {
  plannedH: 120,
  doneH: 90,
  completionPct: 75,
  goals: [
    { goalId: 'g1', title: '10 applications', hit: true, note: '10 of 10 applications sent.' },
    { goalId: 'g2', title: '3.7 GPA', hit: false, note: 'Still open.' },
  ],
  estimateAccuracy: [{ key: 'midterm', plannedH: 10, actualH: 13 }],
};
const EMPTY: Retrospective = { plannedH: 0, doneH: 0, completionPct: 0, goals: [], estimateAccuracy: [] };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-20T18:00:00Z'));
  mockRetro.mockReturnValue(DATA);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('Semester look-back', () => {
  it('shows hours, completion, goals (icon + word) and estimate accuracy in calm words', async () => {
    renderWithPlan(<Retro />, testInput(), testSchedule());
    expect(await screen.findByRole('heading', { level: 2, name: 'Your term' })).toBeInTheDocument();
    expect(screen.getByText('120 h', { selector: '.sr-only' })).toBeInTheDocument(); // counts up on screen; the final value stays readable
    expect(screen.getByRole('img', { name: '75% of planned hours done' })).toBeInTheDocument();
    expect(screen.getByText('Reached').closest('span')!.querySelector('svg')).not.toBeNull();
    expect(screen.getByText('Not this term')).toBeInTheDocument();
    expect(screen.getByText('10 of 10 applications sent.')).toBeInTheDocument();
    expect(screen.getByText('Planned 10 h, took 13 h. 30% longer than planned.')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/!|failed|missed/i);
  });

  it('says goals are in progress mid-term, and passes an empty schedule when there is none', async () => {
    vi.setSystemTime(new Date('2026-10-20T18:00:00Z'));
    renderWithPlan(<Retro />, testInput(), null);
    expect(await screen.findByText('In progress')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Your term so far' })).toBeInTheDocument();
    expect(mockRetro.mock.calls[0][1]).toEqual({ blocks: [], unplaced: [], options: [] });
  });

  it('shows nothing until there is something to look back on, and an error with a retry', async () => {
    mockRetro.mockReturnValue(EMPTY);
    renderWithPlan(<Retro />, testInput(), testSchedule());
    await vi.waitFor(() => expect(mockRetro).toHaveBeenCalled());
    expect(screen.queryByText(/Your term/)).not.toBeInTheDocument();
    cleanup();

    mockRetro.mockImplementation(() => {
      throw new Error('not implemented: retrospective');
    });
    renderWithPlan(<Retro />, testInput(), testSchedule());
    expect(await screen.findByText(/isn't available in this version yet/)).toBeInTheDocument();
    mockRetro.mockReturnValue(DATA);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('120 h', { selector: '.sr-only' })).toBeInTheDocument(); // counts up on screen; the final value stays readable
  });
});
