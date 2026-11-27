import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPlan, testInput, testSchedule } from '../../week/__tests__/weekFixture';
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
  it("lists today's deadlines with the time left, and nothing from later days", async () => {
    const input = inputDue('2026-10-20T21:00:00Z', '2026-10-23T21:00:00Z');
    renderWithPlan(<DueToday input={input} schedule={null} />, input, null);
    expect(await screen.findByRole('heading', { name: '1 thing due today' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Due today' })).toHaveTextContent('Quiz 0FNCE 341 · 3 pmin 7 h');
    expect(screen.queryByText('Quiz 1')).not.toBeInTheDocument();
  });

  it("shows today's work only, with finished blocks folded away and never assumed done", async () => {
    vi.setSystemTime(new Date('2026-10-23T02:00:00Z')); // Thu 8 pm
    const input = inputDue();
    const schedule = testSchedule();
    renderWithPlan(<DueToday input={input} schedule={schedule} />, input, schedule);
    const earlier = await screen.findByRole('list', { name: 'Earlier today', hidden: true });
    expect(earlier).toHaveTextContent('Not checked in');
    expect(screen.getByRole('region', { name: 'Your work today' })).not.toHaveTextContent('Fri, Oct 23');
  });

  it('says so calmly when nothing is due today', async () => {
    const input = inputDue();
    renderWithPlan(<DueToday input={input} schedule={null} />, input, null);
    expect(await screen.findByRole('heading', { name: 'Nothing due today' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Due today' })).not.toBeInTheDocument();
  });

  it('words the time left', () => {
    expect(timeLeft('2026-10-20T14:40:00Z', '2026-10-20T14:00:00Z')).toBe('in 40 min');
    expect(timeLeft('2026-10-20T13:00:00Z', '2026-10-20T14:00:00Z')).toBe('Time has passed');
  });
});
