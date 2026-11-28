import { cleanup, fireEvent, screen, within } from '@testing-library/react';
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
const field = () => screen.getByRole('textbox', { name: /^Mark for/ });
const editing = () => screen.queryByRole('textbox', { name: /^Mark for/ })?.getAttribute('aria-label') ?? null;
const row = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title}, `) });
/** Types into the open row and presses Enter. */
function enter(value: string) {
  fireEvent.change(field(), { target: { value } });
  fireEvent.submit(field().closest('form') as HTMLFormElement);
}
const figure = (label: string) => screen.getByText(label).closest('dl')?.textContent;

describe('Grades', () => {
  it('shows the figures and every item at once, with no field open', async () => {
    renderPage(<Grades />, '/grades', input());
    expect(await screen.findByText('2 marks to add')).toBeInTheDocument();
    expect(figure('So far')).toContain('No marks yet');
    expect(figure('Need on the rest')).toContain('75%');
    expect(row('Problem set 1')).toHaveAccessibleName(/needs 75%, Add mark$/);
    expect(row('Final exam')).toHaveAccessibleName(/date TBA.*No date$/);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('enters marks one row after another with Enter, and undoes', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('2 marks to add');
    press('Add marks');
    expect(field()).toHaveFocus();
    enter('63');
    // (75 - 12.6) / 80 = 78%; the next waiting row is open and focused.
    expect(editing()).toBe('Mark for Midterm');
    expect(field()).toHaveFocus();
    expect(figure('So far')).toContain('63%');
    expect(figure('Need on the rest')).toContain('78%');
    expect(figure('Can end')).toContain('between 12.6% and 92.6%');
    expect(row('Problem set 1')).toHaveAccessibleName(/63%$/);
    press('Undo');
    expect(grades()).toEqual([]);
  });

  it('never saves on Cancel, Escape or "Not back yet", and moves with the arrows', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('2 marks to add');
    press('Add marks');
    fireEvent.change(field(), { target: { value: '50' } });
    press('Cancel');
    expect(row('Problem set 1')).toHaveFocus();
    press(/^Problem set 1, /);
    fireEvent.change(field(), { target: { value: '50' } });
    fireEvent.keyDown(field(), { key: 'Escape' });
    press('Add marks');
    fireEvent.change(field(), { target: { value: '50' } });
    press('Not back yet');
    expect(editing()).toBe('Mark for Midterm');
    expect(grades()).toEqual([]);
    expect(row('Problem set 1')).toHaveAccessibleName(/Not back yet$/);
    fireEvent.change(field(), { target: { value: '70' } });
    fireEvent.keyDown(field(), { key: 'ArrowDown' });
    expect(editing()).toBe('Mark for Final exam');
    expect(grades()).toEqual([{ deliverableId: 'd2', scorePct: 70 }]);
  });

  it('never saves an undone mark back from an open row', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('2 marks to add');
    press('Add marks');
    enter('63');
    press(/^Problem set 1, /);
    expect(field()).toHaveValue('63');
    press('Undo');
    expect(field()).toHaveValue('');
    press(/^Final exam, /);
    expect(grades()).toEqual([]);
  });

  it('rejects bad marks, corrects and clears one', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('2 marks to add');
    press(/^Midterm, /);
    enter('120');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a mark from 0 to 100.');
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(grades()).toEqual([]);
    enter('0');
    expect(grades()).toEqual([{ deliverableId: 'd2', scorePct: 0 }]);
    press(/^Midterm, /);
    press('Clear mark');
    expect(grades()).toEqual([]);
  });

  it('keeps a typed mark when another row is opened', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('2 marks to add');
    press('Add marks');
    fireEvent.change(field(), { target: { value: '81' } });
    press(/^Final exam, /);
    expect(grades()).toEqual([{ deliverableId: 'd1', scorePct: 81 }]);
    expect(editing()).toBe('Mark for Final exam'); // stays where the student went
  });

  it('is calm when a target is out of reach, offers the next one, and sums up when all is graded', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('2 marks to add');
    press('Add marks');
    enter('40');
    enter('50');
    // B needs (75-23)/50 = 104%; C needs 84%
    expect(screen.getByText('B is out of reach')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Switch to C (needs 84%)' })).toBeInTheDocument();
    expect(screen.getByText('All marks that were due are in.')).toBeInTheDocument();
    press(/^Final exam, /);
    enter('90');
    expect(screen.getByText(/Your marks total/).textContent).toContain('Your marks total 68%, which is below your B.');
  });

  it('leads with what the final needs, for each letter', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('2 marks to add');
    expect(screen.getByText(/^Enter your marks so far to see what/)).toBeInTheDocument();
    press('Add marks');
    enter('80');
    enter('70');
    // 16 + 21 = 37 of 50 graded; B needs (75 - 37) / 50 = 76%.
    const card = screen.getByRole('region', { name: 'What CODE needs on the final'.replace('CODE', course.code) });
    expect(card).toHaveTextContent(`To get a B in ${course.code} you need 76% on the final (50% of your grade).`);
    const rows = within(card).getAllByRole('row').map((r) => r.textContent);
    expect(rows).toEqual(['LetterFromOn the final', 'A85%96%', 'Byour target75%76%', 'C65%56%']);
  });

  it('moves on to the next course with marks waiting', async () => {
    const two = input();
    two.courses.push({
      ...structuredClone(course),
      id: 'c2',
      code: 'ACCT 323',
      deliverables: [{ id: 'q1', courseId: 'c2', title: 'Quiz 1', type: 'quiz', due: '2026-10-01T18:00:00Z', weightPct: 10, status: 'scheduled' }],
    });
    renderPage(<Grades />, '/grades', two);
    await screen.findByText('2 marks to add');
    expect(screen.getByRole('tab', { name: /ACCT 323.*0 of 1 marks in.*1 to add/ })).toBeInTheDocument();
    press('Add marks');
    enter('63');
    enter(''); // the midterm isn't back
    const next = screen.getByRole('button', { name: /Next: ACCT 323, 1 to add/ });
    expect(next).toHaveFocus();
    fireEvent.click(next);
    expect(editing()).toBe('Mark for Quiz 1');
    enter('88');
    expect(grades()).toEqual([
      { deliverableId: 'd1', scorePct: 63 },
      { deliverableId: 'q1', scorePct: 88 },
    ]);
    expect(screen.getByRole('tab', { name: /ACCT 323/ })).toHaveAttribute('aria-selected', 'true');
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
    await screen.findByText('2 marks to add');
    press(/Change target for FNCE 341/);
    press('C 65%+');
    expect(app.current?.state?.input.courses[0].targetBand).toBe('C');
    expect(vi.mocked(buildPlanSchedule).mock.calls[0][1].locked?.map((b) => b.taskId)).toEqual(['app:rbc']);
    press('Undo');
    expect(app.current?.state?.input.courses[0].targetBand).toBe('B');
    expect(app.current?.state?.schedule).toEqual(sched);
  });

  it('asks for the target in one tap, with cut-offs the student can correct, without blocking marks', async () => {
    renderPage(<Grades />, '/grades', fresh());
    expect(await screen.findByRole('group', { name: /What are you aiming for/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'B 75%+' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Add marks' })).toBeEnabled();
    press('Edit percentages');
    const cutoff = (band: string) => screen.getByRole('textbox', { name: `Percentage for ${band}` });
    fireEvent.change(cutoff('B'), { target: { value: '90' } });
    press('Save target');
    expect(screen.getByRole('alert')).toHaveTextContent('A needs to be higher than B');
    fireEvent.change(cutoff('B'), { target: { value: '80' } });
    press('Save target');
    expect(figure('Need on the rest')).toContain('80%');
    press('Undo');
    expect(app.current?.state?.input).toEqual(fresh());
    expect(screen.getByRole('group', { name: /What are you aiming for/ })).toBeInTheDocument();
  });

  it('tries marks in the same rows without saving them', async () => {
    renderPage(<Grades />, '/grades', input());
    await screen.findByText('2 marks to add');
    press('What if');
    expect(screen.getByText(/What if · not saved/)).toBeInTheDocument();
    expect(editing()).toBe('Mark for Final exam'); // the heaviest open item
    fireEvent.change(field(), { target: { value: '90' } });
    // (75 - 45) / 50 = 60% on the other two
    expect(figure('Need on the others')).toContain('60%');
    press(/^Midterm, /);
    expect(row('Final exam')).toHaveAccessibleName(/try 90%$/);
    expect(row('Final exam')).not.toHaveAccessibleName(/needs/);
    // Emptying a field takes its try away, and Cancel leaves things as they were.
    fireEvent.change(field(), { target: { value: '40' } });
    fireEvent.change(field(), { target: { value: '' } });
    expect(figure('Need on the others')).toContain('60%');
    fireEvent.change(field(), { target: { value: '100' } });
    press('Cancel');
    expect(figure('Need on the others')).toContain('60%');
    press(/^Midterm, /);
    enter('100');
    // 20% still open and 75 already reached by the tries
    expect(screen.getByText('Nothing more needed with these tries')).toBeInTheDocument();
    expect(screen.queryByText(/Your marks already reach/)).not.toBeInTheDocument();
    press('Exit what if');
    expect(figure('Need on the rest')).toContain('75%');
    expect(grades()).toEqual([]);
  });

  it('shows one course at a time', async () => {
    const two = input();
    two.courses.push({ ...structuredClone(course), id: 'c2', code: 'ACCT 323', deliverables: [] });
    renderPage(<Grades />, '/grades', two);
    await screen.findByText('2 marks to add');
    fireEvent.click(screen.getByRole('tab', { name: /ACCT 323/ }));
    expect(screen.getByText(/No graded items yet/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Midterm/ })).not.toBeInTheDocument();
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
    await screen.findByText('2 marks to add');
    press('Add marks');
    fireEvent.change(field(), { target: { value: '71.5' } });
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
