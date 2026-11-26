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
  gradeStatus: vi.fn(),
}));

import { gradeMessage, parseMark, pctNeeded } from '../../components/grades/gradeText';
import { testInput, testSchedule } from '../../components/week/__tests__/weekFixture';
import { buildPlanSchedule, gradeStatus } from '../../lib/engine';
import { gradeStatus as realShape } from '../../lib/__preview__/mocksLater';
import type { Course, PlannerInput } from '../../types';
import { Grades } from '../Grades';
import { app, renderPage } from './planHarness';

const status = vi.mocked(gradeStatus);

const course: Course = {
  ...testInput().courses[0],
  targetBand: 'B',
  deliverables: [
    { id: 'd1', courseId: 'c1', title: 'Problem set 1', type: 'assignment', due: '2026-09-25T05:59:00Z', weightPct: 20, status: 'scheduled' },
    { id: 'd2', courseId: 'c1', title: 'Midterm', type: 'midterm', due: '2026-10-21T00:00:00Z', weightPct: 30, status: 'scheduled' },
    { id: 'd3', courseId: 'c1', title: 'Final exam', type: 'final', due: null, weightPct: 50, status: 'TBA' },
  ],
};
const input = (): PlannerInput => ({ ...testInput(), courses: [structuredClone(course)], grades: [] });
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
  status.mockImplementation(realShape);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('Grades', () => {
  it('starts calm, saves a mark, shows what is needed, and undoes', async () => {
    renderPage(<Grades />, '/grades', input());
    expect(await screen.findByText('No marks yet')).toBeInTheDocument();
    expect(screen.getByText('An average of 75% across the course reaches your B target.')).toBeInTheDocument();

    enter(/Problem set 1/, '63');
    // (75 - 12.6) / 80 = 78%
    // The figure is its own big, counting span (highlighted: this is the only course that needs anything).
    // Screen readers hear the sentence once, with the final figure.
    expect(screen.getByText((_, el) => el?.tagName === 'P' && spoken(el) === 'You need 78% on the rest to hit your B target')).toBeInTheDocument();
    expect(screen.getByText('78%', { selector: '.sr-only' }).closest('.highlight')).not.toBeNull();
    expect(screen.getByText(/20% of the course graded · average so far 63%/)).toBeInTheDocument();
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
    fireEvent.change(screen.getByRole('combobox', { name: /Target for FNCE 341/ }), { target: { value: 'C' } });
    expect(app.current?.state?.input.courses[0].targetBand).toBe('C');
    expect(vi.mocked(buildPlanSchedule).mock.calls[0][1].locked?.map((b) => b.taskId)).toEqual(['app:rbc']);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(app.current?.state?.input.courses[0].targetBand).toBe('B');
    expect(app.current?.state?.schedule).toEqual(sched);
  });

  it('still lets marks be entered when gradeStatus is not available', async () => {
    status.mockImplementation(() => {
      throw new Error('not implemented: gradeStatus');
    });
    renderPage(<Grades />, '/grades', input());
    expect(await screen.findByText(/target check isn't available in this version yet/)).toBeInTheDocument();
    enter(/Midterm/, '88');
    expect(grades()).toEqual([{ deliverableId: 'd2', scorePct: 88 }]);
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
