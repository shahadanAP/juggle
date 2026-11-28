import { cleanup, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
}));

import { gradeMessage, parseMark, pctNeeded } from '../../components/grades/gradeText';
import { testInput, testSchedule } from '../../components/week/__tests__/weekFixture';
import { buildPlanSchedule } from '../../lib/engine';
import type { Course, PlannerInput } from '../../types';
import { DEFAULT_CUTOFFS, withGoal } from '../../logic/gradePlan';
import { Grades } from '../Grades';
import { app, renderPage } from './planHarness';

const course: Course = {
  ...testInput().courses[0],
  targetBand: 'B',
  deliverables: [
    { id: 'd1', courseId: 'c1', title: 'Problem set 1', type: 'assignment', due: '2026-09-25T05:59:00Z', weightPct: 20, status: 'scheduled' },
    { id: 'd2', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-21T00:00:00Z', weightPct: 30, status: 'scheduled' },
    { id: 'd3', courseId: 'c1', title: 'Final exam', type: 'final', due: null, weightPct: 50, status: 'TBA' },
  ],
};
const fresh = (): PlannerInput => ({ ...testInput(), courses: [structuredClone(course)], grades: [] });
/** A course whose target the student has already saved. */
const input = (): PlannerInput => withGoal(fresh(), 'c1', DEFAULT_CUTOFFS);
const headline = (text: string) => screen.getByText((_, el) => el?.tagName === 'P' && spoken(el) === text);
/** Text a screen reader gets: aria-hidden parts (the animated count) left out. */
function spoken(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  return copy.textContent ?? '';
}
const mark = (name: RegExp) => screen.getByRole('textbox', { name });
function enter(name: RegExp, value: string) {
  fireEvent.change(mark(name), { target: { value } });
  fireEvent.blur(mark(name));
}
const grades = () => app.current?.state?.input.grades;

beforeEach(() => {
  // The first two items are past due on this day; the final has no date.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-01T18:00:00Z'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('Grades', () => {
  it('starts calm, saves a mark, shows what is needed, and undoes', async () => {
    renderPage(<Grades />, '/grades', input());
    expect(await screen.findByText('No marks yet')).toBeInTheDocument();
    expect(screen.getByText('An average of 75% across the course reaches your B target.')).toBeInTheDocument();

    enter(/Problem set 1/, '63');
    // (75 - 12.6) / 80 = 78%. Screen readers hear the sentence once, with the final figure.
    expect(headline('You need 78% on the rest to hit your B target')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /FNCE 341 78% needed/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/20% of the course graded · average so far 63%/)).toBeInTheDocument();
    // Each open item says what it needs; "What if" adds the least it needs if the others are perfect.
    expect(screen.getAllByText('Need 78%')).toHaveLength(2);
    expect(screen.queryByText(/if others are 100%/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'What if' }));
    expect(screen.getByText('At least 41.4% if others are 100%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'My marks' }));
    expect(grades()).toEqual([{ deliverableId: 'd1', scorePct: 63 }]);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(grades()).toEqual([]);
    expect(mark(/Problem set 1/)).toHaveValue('');
  });

  it('rejects marks outside 0 to 100 without saving, and clears a mark', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('No marks yet');
    enter(/Midterm/, '120');
    expect(screen.getByText('Enter a mark from 0 to 100.')).toBeInTheDocument();
    expect(mark(/Midterm/)).toHaveAttribute('aria-invalid', 'true');
    expect(grades()).toEqual([]);
    enter(/Midterm/, '0');
    expect(grades()).toEqual([{ deliverableId: 'd2', scorePct: 0 }]);
    fireEvent.click(screen.getByRole('button', { name: 'Clear mark for Midterm' }));
    expect(grades()).toEqual([]);
  });

  it('is calm when a target is out of reach, and when everything is graded', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('No marks yet');
    enter(/Problem set 1/, '40');
    enter(/Midterm/, '50');
    // B needs (75-23)/50 = 104%; C needs 84%
    expect(screen.getByText("Your B target isn't reachable with what's left")).toBeInTheDocument();
    expect(screen.getByText(/One option is a C target: you'd need 84% on the rest/)).toBeInTheDocument();
    enter(/Final exam/, '90');
    expect(screen.getByText(/Everything is graded, and your marks come in below your B target/)).toBeInTheDocument();
  });

  it('changes the target and replans only that course, undoably', async () => {
    vi.mocked(buildPlanSchedule).mockImplementation((_i, o) => ({ blocks: o.locked ?? [], unplaced: [], options: [] }));
    const sched = testSchedule();
    sched.blocks[0].taskId = 'prep:d2';
    sched.blocks.forEach((b) => {
      b.start = b.start.replace('2026', '2099');
      b.end = b.end.replace('2026', '2099');
    });
    renderPage(<Grades />, '/grades', input(), sched);
    await screen.findByText('No marks yet');
    fireEvent.click(screen.getByRole('button', { name: 'Change target for FNCE 341' }));
    fireEvent.click(screen.getByRole('radio', { name: /^C/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save target' }));
    expect(app.current?.state?.input.courses[0].targetBand).toBe('C');
    expect(vi.mocked(buildPlanSchedule).mock.calls[0][1].locked?.map((b) => b.taskId)).toEqual(['app:rbc']);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current?.state?.input.courses[0].targetBand).toBe('B');
    expect(app.current?.state?.schedule).toEqual(sched);
  });

  it('asks for the target first, with a cut-off the student can correct', async () => {
    renderPage(<Grades />, '/grades', fresh());
    expect(await screen.findByRole('group', { name: /What are you aiming for/ })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Midterm/ })).not.toBeInTheDocument();
    const cutoff = (band: string) => screen.getByRole('textbox', { name: new RegExp(`Percentage for ${band}`) });
    fireEvent.change(cutoff('B'), { target: { value: '90' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save target' }));
    expect(screen.getByRole('alert')).toHaveTextContent('A needs to be higher than B');
    fireEvent.change(cutoff('B'), { target: { value: '80' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save target' }));
    // Two items are past due, so their marks are asked one at a time.
    expect(screen.getByRole('heading', { name: 'What did you get on Problem set 1?' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Midterm/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'See course' }));
    expect(headline('No marks yet')).toBeInTheDocument();
    expect(screen.getByText('An average of 80% across the course reaches your B target.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current?.state?.input).toEqual(fresh());
    expect(screen.getByRole('group', { name: /What are you aiming for/ })).toBeInTheDocument();
  });

  it('asks for the marks that may be back, one at a time', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('No marks yet');
    fireEvent.click(screen.getByRole('button', { name: 'Add marks (2)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save mark' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your mark');
    fireEvent.change(mark(/Mark for Problem set 1/), { target: { value: '63' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save mark' }));
    expect(screen.getByRole('heading', { name: 'What did you get on Midterm?' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Not back yet' }));
    expect(grades()).toEqual([{ deliverableId: 'd1', scorePct: 63 }]);
    expect(headline('You need 78% on the rest to hit your B target')).toBeInTheDocument();
  });

  it('tries marks without saving them', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('No marks yet');
    fireEvent.click(screen.getByRole('button', { name: 'What if' }));
    fireEvent.change(screen.getByRole('slider', { name: /Final exam/ }), { target: { value: '90' } });
    // (75 - 45) / 50 = 60% on the other two
    expect(screen.getByText('What if · not saved')).toBeInTheDocument();
    expect(screen.getAllByText('Need 60%')).toHaveLength(2);
    expect(grades()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'My marks' }));
    expect(screen.getAllByText('Need 75%')).toHaveLength(3);
  });

  it('shows one course at a time', async () => {
    const two = input();
    two.courses.push({ ...structuredClone(course), id: 'c2', code: 'ACCT 323', deliverables: [] });
    renderPage(<Grades />, '/grades', two);
    await screen.findByText('No marks yet');
    fireEvent.click(screen.getByRole('tab', { name: /ACCT 323/ }));
    expect(screen.getByText(/No graded items yet/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Midterm/ })).not.toBeInTheDocument();
  });


  it('saves a typed mark when leaving the page', async () => {
    function Leavable() {
      const [here, setHere] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setHere(false)}>
            Leave
          </button>
          {here ? <Grades /> : null}
        </>
      );
    }
    renderPage(<Leavable />, '/grades', input());
    await screen.findByText('No marks yet');
    fireEvent.change(mark(/Midterm/), { target: { value: '71.5' } });
    expect(grades()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(grades()).toEqual([{ deliverableId: 'd2', scorePct: 71.5 }]);
  });

  it('shows empty states', async () => {
    renderPage(<Grades />, '/grades', { ...input(), courses: [] });
    expect(await screen.findByText('No courses yet')).toBeInTheDocument();
  });
});

describe('grade text', () => {
  it('parses marks', () => {
    expect(parseMark('')).toEqual({ ok: true, value: null });
    expect(parseMark(' 82.5% ')).toEqual({ ok: true, value: 82.5 });
    expect(parseMark('82,5')).toEqual({ ok: true, value: 82.5 });
    for (const bad of ['abc', '1e2', '-1', '101', '8 2', 'Infinity']) expect(parseMark(bad).ok).toBe(false);
  });

  it('rounds what is needed up, never down', () => {
    expect(pctNeeded(77.31)).toBe('77.4%');
    expect(pctNeeded(78)).toBe('78%');
    expect(pctNeeded(77.30000000001)).toBe('77.3%');
  });

  it('says when the target is already reached', () => {
    const msg = gradeMessage(course, { courseId: 'c1', currentPct: 99, weightDonePct: 80, neededOnRemainingPct: -20, onTrack: true }, []);
    expect(msg.title).toBe('The marks you have already reach your B target');
  });
});
