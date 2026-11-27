import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPlan, testInput } from '../../week/__tests__/weekFixture';
import { DueToday } from '../DueToday';
import { timeLeft } from '../dueText';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-10-20T14:00:00Z')); // Tue 8 am in Edmonton
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function inputDue(...dues: string[]) {
  const input = testInput();
  input.courses[0].deliverables = dues.map((due, i) => ({
    id: `d${i}`, courseId: 'c1', title: `Quiz ${i}`, type: 'quiz', due, weightPct: 5, status: 'scheduled',
  }));
  return input;
}

describe('DueToday', () => {
  it("lists today's deadlines with the time left, and later ones under Coming up", async () => {
    const input = inputDue('2026-10-20T21:00:00Z', '2026-10-23T21:00:00Z');
    renderWithPlan(<DueToday input={input} />, input, null);
    expect(await screen.findByRole('heading', { name: '1 thing due today' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Due today' })).toHaveTextContent('Quiz 0FNCE 341 · 3 pmin 7 h');
    const later = screen.getByRole('region', { name: 'Coming up' });
    expect(later).toHaveTextContent('Quiz 1');
    expect(later).not.toHaveTextContent('Quiz 0');
  });

  it('says so calmly when nothing is due today', async () => {
    const input = inputDue();
    renderWithPlan(<DueToday input={input} />, input, null);
    expect(await screen.findByRole('heading', { name: 'Nothing due today' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Due today' })).not.toBeInTheDocument();
  });

  it('words the time left', () => {
    expect(timeLeft('2026-10-20T14:40:00Z', '2026-10-20T14:00:00Z')).toBe('in 40 min');
    expect(timeLeft('2026-10-20T13:00:00Z', '2026-10-20T14:00:00Z')).toBe('Time has passed');
  });
});
