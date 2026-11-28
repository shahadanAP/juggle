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

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const asked = () => screen.queryByRole('heading', { level: 3 })?.textContent;
/** Opens every item, then one of them. */
function openItem(title: string) {
  if (screen.queryByRole('button', { name: /^See all/ })) press(/^See all/);
  press(new RegExp(`^${title}`));
}
/** Answers the question on screen. */
function save(title: RegExp, value: string) {
  fireEvent.change(mark(title), { target: { value } });
  press('Save mark');
}

describe('Grades', () => {
  it('shows one number and one missing mark, saves it, moves on, and undoes', async () => {
    renderPage(<Grades />, '/grades', input());
    expect(await screen.findByText('No marks yet')).toBeInTheDocument();
    expect(screen.getByText('An average of 75% across the course reaches your B target.')).toBeInTheDocument();
    expect(asked()).toBe('What did you get on Problem set 1?');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);

    save(/Problem set 1/, '63');
    // (75 - 12.6) / 80 = 78%. Screen readers hear the sentence once, with the final figure.
    expect(headline('You need 78% on the rest to hit your B target')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /FNCE 341 78% needed/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'What did you get on Midterm?' })).toHaveFocus();
    expect(grades()).toEqual([{ deliverableId: 'd1', scorePct: 63 }]);

    press('Undo');
    expect(grades()).toEqual([]);
    expect(asked()).toBe('What did you get on Problem set 1?');
  });

  it('moves past a mark that is not back yet, and says when nothing is waiting', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('No marks yet');
    fireEvent.change(mark(/Problem set 1/), { target: { value: '50' } });
    press('Not back yet'); // what was typed is dropped
    expect(asked()).toBe('What did you get on Midterm?');
    press('Not back yet');
    expect(screen.getByText(/No marks waiting/)).toBeInTheDocument();
    expect(grades()).toEqual([]);
  });

  it('lists every item on request, to enter, correct or clear a mark', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('No marks yet');
    press('See all 3 items');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    openItem('Midterm');
    save(/Midterm/, '120');
    expect(screen.getByText('Enter a mark from 0 to 100.')).toBeInTheDocument();
    expect(mark(/Midterm/)).toHaveAttribute('aria-invalid', 'true');
    expect(grades()).toEqual([]);
    save(/Midterm/, '0');
    expect(grades()).toEqual([{ deliverableId: 'd2', scorePct: 0 }]);
    openItem('Midterm');
    press('Clear mark');
    expect(grades()).toEqual([]);
  });

  it('is calm when a target is out of reach, and when everything is graded', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('No marks yet');
    save(/Problem set 1/, '40');
    save(/Midterm/, '50');
    // B needs (75-23)/50 = 104%; C needs 84%
    expect(screen.getByText("Your B target isn't reachable with what's left")).toBeInTheDocument();
    expect(screen.getByText(/One option is a C target: you'd need 84% on the rest/)).toBeInTheDocument();
    openItem('Final exam');
    save(/Final exam/, '90');
    press('Back to summary');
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
    press('Change target for FNCE 341');
    fireEvent.click(screen.getByRole('radio', { name: /^C/ }));
    press('Save target');
    expect(app.current?.state?.input.courses[0].targetBand).toBe('C');
    expect(vi.mocked(buildPlanSchedule).mock.calls[0][1].locked?.map((b) => b.taskId)).toEqual(['app:rbc']);
    press('Undo');
    expect(app.current?.state?.input.courses[0].targetBand).toBe('B');
    expect(app.current?.state?.schedule).toEqual(sched);
  });

  it('asks for the target first, with a cut-off the student can correct', async () => {
    renderPage(<Grades />, '/grades', fresh());
    expect(await screen.findByRole('group', { name: /What are you aiming for/ })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Mark for/ })).not.toBeInTheDocument();
    const cutoff = (band: string) => screen.getByRole('textbox', { name: new RegExp(`Percentage for ${band}`) });
    fireEvent.change(cutoff('B'), { target: { value: '90' } });
    press('Save target');
    expect(screen.getByRole('alert')).toHaveTextContent('A needs to be higher than B');
    fireEvent.change(cutoff('B'), { target: { value: '80' } });
    press('Save target');
    expect(screen.getByText('An average of 80% across the course reaches your B target.')).toBeInTheDocument();
    expect(asked()).toBe('What did you get on Problem set 1?');
    press('Undo');
    expect(app.current?.state?.input).toEqual(fresh());
    expect(screen.getByRole('group', { name: /What are you aiming for/ })).toBeInTheDocument();
  });

  it('catches up on every missing mark across courses, one at a time', async () => {
    const two = input();
    two.courses.push({
      ...structuredClone(course),
      id: 'c2',
      code: 'ACCT 323',
      deliverables: [{ id: 'q1', courseId: 'c2', title: 'Quiz 1', type: 'quiz', due: '2026-10-01T18:00:00Z', weightPct: 10, status: 'scheduled' }],
    });
    renderPage(<Grades />, '/grades', two);
    await screen.findByText('No marks yet');
    press('Add all 3 missing marks');
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    save(/Problem set 1/, '63');
    press('Not back yet'); // the midterm
    expect(asked()).toBe('What did you get on Quiz 1?');
    expect(screen.getByRole('tab', { name: /ACCT 323/ })).toHaveAttribute('aria-selected', 'true');
    save(/Quiz 1/, '88');
    expect(grades()).toEqual([
      { deliverableId: 'd1', scorePct: 63 },
      { deliverableId: 'q1', scorePct: 88 },
    ]);
    expect(screen.queryByText('1 of 3')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /missing marks/ })).not.toBeInTheDocument();
  });

  it('tries marks without saving them', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('No marks yet');
    press('What if');
    press('Final exam');
    fireEvent.change(screen.getByRole('slider', { name: /Final exam/ }), { target: { value: '90' } });
    // (75 - 45) / 50 = 60% on the other two
    expect(screen.getByText('60%')).toBeInTheDocument();
    expect(screen.getByText('needed on the rest for your target')).toBeInTheDocument();
    expect(grades()).toEqual([]);
    press('Back to summary');
    expect(screen.getByText('No marks yet')).toBeInTheDocument();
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
    fireEvent.change(mark(/Problem set 1/), { target: { value: '71.5' } });
    expect(grades()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(grades()).toEqual([{ deliverableId: 'd1', scorePct: 71.5 }]);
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
