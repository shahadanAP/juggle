import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tourStep } from '../../components/tour/tourStore';
import type { Issue } from '../../lib/engine';
import type { Course, ExtractedSyllabus, PlannerInput } from '../../types';

const app = vi.hoisted(() => ({
  mode: 'anonymous' as 'anonymous' | 'demo' | 'signedIn',
  ready: true,
  stateLoading: false,
  loadError: null as string | null,
  hasPlan: false,
  authAvailable: false,
  createPlan: vi.fn(),
  exitDemo: vi.fn(),
  reloadState: vi.fn(),
}));

vi.mock('../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../lib/appState', () => ({ useApp: () => app }));
vi.mock('../../lib/store', () => ({ track: vi.fn(async () => {}) }));
vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  extractSyllabus: vi.fn(),
}));
vi.mock('../../lib/engine', async () => {
  const m = await import('../../lib/__preview__/mocks');
  return {
    goalTemplates: vi.fn(() => [
      ...m.goalTemplates(),
      { key: 'sleep', type: 'personal', title: '8 hours of sleep', target: '8 hours a night', description: 'Juggle keeps your nights free.', defaultPriority: 4 },
    ]),
    defaultProfile: m.defaultProfile,
    emptyPlannerInput: m.emptyPlannerInput,
    applyPlaybooks: vi.fn(m.applyPlaybooks),
    validateInput: vi.fn(m.validateInput),
    buildPlanSchedule: vi.fn(() => ({ blocks: [], unplaced: [], options: [] })),
    engineReady: () => Promise.resolve(),
    isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  };
});

import { ApiError, extractSyllabus } from '../../lib/api';
import { buildPlanSchedule, validateInput } from '../../lib/engine';
import { courseFromExtraction } from '../../lib/fromExtraction';
import { track } from '../../lib/store';
import { DRAFT_KEY, createDraft, type Draft } from '../../components/onboarding/model';
import { Start } from '../Start';

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

function renderStart() {
  return render(
    <MemoryRouter initialEntries={['/start']}>
      <Routes>
        <Route path="/start" element={<Start />} />
        <Route path="/" element={<p>Crunch Radar home</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function stepHeading() {
  return screen.getByRole('heading', { level: 2, name: /^Your|^Life/ });
}

/** A goal template card (the toggle buttons with aria-pressed). */
function card(name: RegExp): HTMLElement {
  const found = screen.getAllByRole('button', { name }).filter((b) => b.hasAttribute('aria-pressed'));
  if (found.length !== 1) throw new Error(`Expected one goal card for ${name}, found ${found.length}`);
  return found[0];
}

/** Moves on within a step that is split into screens. */
const nextScreen = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));

function seedDraft(patch: Partial<Draft>) {
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...createDraft(), ...patch }));
}

const GPA_GOAL = { id: 'goal:gpa', type: 'academic' as const, title: '3.7+ GPA this term', target: '3.7 GPA', priority: 1 as const, endDate: '2026-12-18' };

const FNCE: Course = courseFromExtraction({
  course_code: 'FNCE 341',
  course_name: 'Corporate Finance',
  credits: 3,
  class_meetings: [],
  deliverables: [
    { title: 'Midterm', type: 'midterm', due: '2026-10-21T18:00:00Z', weight_pct: 25, confidence: 1 },
    { title: 'Final exam', type: 'final', due: '2026-12-12T18:00:00Z', weight_pct: 60, confidence: 1 },
  ],
  weights_sum_pct: 85,
  warnings: [],
});

beforeEach(() => {
  // Setup fills in the coming term from today's date; these tests are written for early Fall 2026.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-09-10T16:00:00Z'));
  localStorage.clear();
  app.mode = 'anonymous';
  app.hasPlan = false;
  app.createPlan.mockReset();
  app.exitDemo.mockReset();
  vi.mocked(track).mockClear();
  vi.mocked(extractSyllabus).mockReset();
  vi.mocked(buildPlanSchedule).mockClear();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe('Start (onboarding)', () => {
  it('moves between steps with Next and Back, and blocks Next until a goal is picked', () => {
    renderStart();
    expect(stepHeading()).toHaveTextContent('Your term and goals');
    expect(screen.getByText('Step 1 of 5')).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('onboarding_started');

    // One screen at a time: the term, then goals, then their order.
    expect(screen.getByRole('heading', { name: 'Is this your term?' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /3\.7\+ GPA this term/ })).not.toBeInTheDocument();
    nextScreen();
    nextScreen();
    expect(screen.getByRole('heading', { name: 'What do you want from this term?' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/to continue/);
    expect(screen.getByText(/Pick at least one goal/)).toBeInTheDocument();

    fireEvent.click(card(/3\.7\+ GPA this term/));
    nextScreen();
    fireEvent.click(screen.getByRole('button', { name: 'Next: Courses' }));
    expect(stepHeading()).toHaveTextContent('Your courses');
    expect(screen.getByText('Step 2 of 5')).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('step_completed', { step: 'goals', index: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'Next: Work' }));
    expect(stepHeading()).toHaveTextContent('Your work');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(stepHeading()).toHaveTextContent('Your courses');

    // A step already reached is one tap away.
    fireEvent.click(screen.getByRole('button', { name: 'Continue where you left off: Work' }));
    expect(stepHeading()).toHaveTextContent('Your work');
  });

  it('answers the Life questions with one tap each, and still takes exact times', () => {
    seedDraft({ goals: [GPA_GOAL], step: 3, visited: 3 });
    renderStart();
    const draft = () => JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}') as Draft;
    const tap = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));

    // Sleep: the typical night is already picked; one tap changes it.
    expect(screen.getByRole('button', { name: /Typical/ })).toHaveAttribute('aria-pressed', 'true');
    tap(/Night owl/);
    expect(draft().profile).toMatchObject({ sleepStart: '01:00', sleepEnd: '09:00' });
    tap(/Pick exact times/);
    fireEvent.change(screen.getByLabelText('Bedtime'), { target: { value: '23:30' } });
    expect(screen.getByRole('button', { name: /Night owl/ })).toHaveAttribute('aria-pressed', 'false'); // not one of the cards now
    nextScreen();

    tap(/Mornings/);
    expect(draft().profile).toMatchObject({ preferredStudyStart: '07:00', preferredStudyEnd: '15:00' });
    nextScreen();

    tap(/^Sunday family time/);
    expect(draft().protectedBlocks).toMatchObject([{ label: 'Sunday family time', day: 'SUN', start: '14:00', end: '18:00' }]);
    tap(/^Sunday family time/);
    expect(draft().protectedBlocks).toEqual([]);
    nextScreen();

    tap(/^Yes/);
    expect(draft().profile.intlWorkCap).toBe(true);
    expect(screen.getByRole('button', { name: /^No/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('asks about the term, work and applications with cards before showing any form', () => {
    const draft = () => JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}') as Draft;
    const tap = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));

    // The usual term is one card; the date pickers wait behind "Change the dates".
    renderStart();
    expect(screen.getByRole('heading', { name: 'Is this your term?' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Last day of the term')).not.toBeInTheDocument();
    tap(/Change the dates/);
    expect(screen.getByLabelText('Last day of the term')).toBeInTheDocument();
    cleanup();
    localStorage.clear();

    // Work: no shift form until the answer is yes.
    seedDraft({ goals: [GPA_GOAL], step: 2, visited: 2 });
    renderStart();
    expect(screen.getByRole('heading', { name: 'Do you work this term?' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a shift' })).not.toBeInTheDocument();
    tap(/Add shifts by hand/);
    expect(screen.getByRole('button', { name: 'Add a shift' })).toBeInTheDocument();
    tap(/Upload my schedule/);
    expect(screen.getByLabelText(/Your schedule/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a shift' })).not.toBeInTheDocument();
    tap(/Skip for now/);
    expect(draft().noWork).toBe(true);
    expect(screen.queryByRole('button', { name: 'Add a shift' })).not.toBeInTheDocument();
    cleanup();
    localStorage.clear();

    // Applications: asked first, and "not right now" asks for nothing more.
    seedDraft({ goals: [GPA_GOAL], noWork: true, step: 4, visited: 4 });
    renderStart();
    expect(screen.getByRole('heading', { name: 'Are you applying for internships?' })).toBeInTheDocument();
    tap(/Not right now/);
    expect(screen.queryByRole('button', { name: /Add an application/ })).not.toBeInTheDocument();
    tap(/Yes, add what I know/);
    expect(draft().applications).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Add another application/ })).toBeInTheDocument();
  });

  it('keeps the draft through a refresh and clears it with Start over', () => {
    const { unmount } = renderStart();
    nextScreen();
    fireEvent.click(card(/3\.7\+ GPA this term/));
    unmount();
    renderStart();
    nextScreen();
    expect(card(/3\.7\+ GPA this term/)).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    nextScreen();
    expect(card(/3\.7\+ GPA this term/)).toHaveAttribute('aria-pressed', 'false');
  });

  it('allows at most 4 goals and ranks them with the arrow buttons', () => {
    renderStart();
    nextScreen();
    for (const name of [/10 internship applications/, /3\.7\+ GPA/, /12–15 work hours/, /Sunday family time/]) {
      fireEvent.click(card(name));
    }
    expect(screen.getByText(/4 of 4 picked/)).toBeInTheDocument();
    expect(card(/8 hours of sleep/)).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Write your own goal' })).toBeDisabled();
    nextScreen();

    expect(screen.getByRole('listitem', { name: /^Goal 1:/ })).toHaveAccessibleName(/10 internship applications/);
    expect(screen.getByRole('button', { name: 'Move 10 internship applications by Nov 30 up' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Move 3.7+ GPA this term up' }));
    expect(screen.getByRole('listitem', { name: /^Goal 1:/ })).toHaveAccessibleName(/3\.7\+ GPA/);
    expect(screen.getByRole('listitem', { name: /^Goal 2:/ })).toHaveAccessibleName(/10 internship applications/);

    fireEvent.click(screen.getByRole('button', { name: 'Move 3.7+ GPA this term down' }));
    expect(screen.getByRole('listitem', { name: /^Goal 2:/ })).toHaveAccessibleName(/3\.7\+ GPA/);

    // Removing one frees a slot again.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(card(/Sunday family time/));
    expect(card(/8 hours of sleep/)).toBeEnabled();
  });

  it('adds a course by hand and only saves it on Confirm & save', () => {
    seedDraft({ goals: [GPA_GOAL], step: 1, visited: 1 });
    renderStart();
    expect(stepHeading()).toHaveTextContent('Your courses');

    // One question first, three cards: adding by hand opens the table straight away.
    expect(screen.getByRole('heading', { name: 'How do you want to add your courses?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Add by hand/ }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm & save/ }));
    expect(screen.getByText(/fields need a fix before saving/)).toBeInTheDocument();
    expect(screen.getByText(/No courses yet/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Course code'), { target: { value: 'ACCT 217' } });
    fireEvent.change(screen.getByLabelText('Item'), { target: { value: 'Midterm' } });
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2026-10-14' } });
    fireEvent.change(screen.getByLabelText('Weight %'), { target: { value: '100' } });
    expect(screen.getByText('Weights add up to 100%')).toBeInTheDocument();

    // Not saved yet: leaving the step is blocked while the table is open.
    fireEvent.click(screen.getByRole('button', { name: 'Next: Work' }));
    expect(stepHeading()).toHaveTextContent('Your courses');

    fireEvent.click(screen.getByRole('button', { name: /Confirm & save/ }));
    expect(screen.getByText('ACCT 217 is saved with 1 graded item.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit ACCT 217' })).toBeInTheDocument();
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}') as Draft;
    expect(saved.courses[0]).toMatchObject({ id: 'course:acct-217', code: 'ACCT 217' });
    expect(saved.courses[0].deliverables[0]).toMatchObject({ title: 'Midterm', due: '2026-10-15T05:59:00Z', weightPct: 100 });

    fireEvent.click(screen.getByRole('button', { name: 'Next: Work' }));
    expect(stepHeading()).toHaveTextContent('Your work');
  });

  it('marks low-confidence rows with "Check" in the confirm table', async () => {
    const extracted: ExtractedSyllabus = {
      course_code: 'FNCE 341',
      course_name: 'Corporate Finance',
      credits: 3,
      class_meetings: [{ day: 'TUE', start: '10:00', end: '11:15', recurrence: 'weekly' }],
      deliverables: [
        { title: 'Midterm', type: 'midterm', due: '2026-10-21T18:00:00Z', weight_pct: 30, confidence: 0.95 },
        { title: 'Final exam', type: 'final', due: null, status: 'TBA', weight_pct: 55, confidence: 0.55 },
      ],
      weights_sum_pct: 85,
      warnings: ['Final exam date is set by the Registrar.'],
    };
    vi.mocked(extractSyllabus).mockResolvedValue(extracted);
    seedDraft({ goals: [GPA_GOAL], step: 1, visited: 1 });
    renderStart();

    fireEvent.click(screen.getByRole('button', { name: /Upload syllabi/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Paste text' }));
    fireEvent.change(screen.getByLabelText('Syllabus text'), {
      target: { value: 'FNCE 341 Corporate Finance. Midterm Oct 21 30%. Final exam TBA 55%. Tuesdays 10:00.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Read syllabus/ }));

    expect(await screen.findByRole('heading', { name: 'Check what Juggle read' })).toBeInTheDocument();
    expect(extractSyllabus).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining('FNCE 341'), termHint: expect.stringMatching(/^Fall 2026, starts 2026-08-31/) }),
      expect.anything(),
    );
    expect(track).toHaveBeenCalledWith('syllabus_extracted', { ok: true, source: 'text' });

    const rows = screen.getByRole('region', { name: 'Graded items' }).querySelectorAll('li[data-row]');
    expect(rows).toHaveLength(2);
    expect(rows[0]).not.toHaveAttribute('data-check');
    expect(within(rows[0] as HTMLElement).queryByText('Check')).not.toBeInTheDocument();
    expect(rows[1]).toHaveAttribute('data-check', 'true');
    expect(within(rows[1] as HTMLElement).getByText('Check')).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText(/wasn.t sure it read this row right \(55% sure\)/)).toBeInTheDocument();

    expect(screen.getByText('Weights add up to 85%')).toBeInTheDocument();
    expect(screen.getByText('Final exam date is set by the Registrar.')).toBeInTheDocument();
    expect(screen.getByText(/No courses yet/)).toBeInTheDocument(); // not saved until confirmed

    fireEvent.click(within(rows[1] as HTMLElement).getByRole('button', { name: 'Final exam looks right' }));
    expect(screen.getByRole('region', { name: 'Graded items' }).querySelector('[data-check]')).toBeNull();
  });

  it('shows a calm error with the manual path when the syllabus reader is missing', async () => {
    vi.mocked(extractSyllabus).mockRejectedValue(new ApiError('not found', { code: 'not_found', status: 404, endpoint: '/api/ai/syllabus' }));
    seedDraft({ goals: [GPA_GOAL], step: 1, visited: 1 });
    renderStart();
    fireEvent.click(screen.getByRole('button', { name: /Upload syllabi/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Paste text' }));
    fireEvent.change(screen.getByLabelText('Syllabus text'), { target: { value: 'x'.repeat(60) } });
    fireEvent.click(screen.getByRole('button', { name: /Read syllabus/ }));

    expect(await screen.findByText("Reading syllabi isn't switched on yet")).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('syllabus_extracted', { ok: false, source: 'text' });
    const manual = screen.getAllByRole('button', { name: 'Add manually' });
    fireEvent.click(manual[manual.length - 1]);
    expect(screen.getByRole('heading', { name: 'Add a course' })).toBeInTheDocument();
    expect(screen.getByLabelText('Course code')).toBeInTheDocument();
  });

  it('places validation issues under their fields and blocks building on errors', async () => {
    const real = vi.mocked(validateInput).getMockImplementation()!;
    vi.mocked(validateInput).mockImplementation((input: PlannerInput): Issue[] => [
      ...real(input),
      { field: 'mystery.field', severity: 'warning', message: 'Something Juggle could not place.' },
    ]);
    seedDraft({
      goals: [{ ...GPA_GOAL, target: 'a high GPA' }],
      courses: [FNCE],
      noWork: true,
      step: 4,
      visited: 4,
    });
    renderStart();

    // Unmatched issues are listed at the top.
    expect(screen.getByText('Something Juggle could not place.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Build my plan/ }));
    const goalsFix = await screen.findByRole('button', { name: 'Goals: 1 to fix' });
    expect(app.createPlan).not.toHaveBeenCalled();

    fireEvent.click(goalsFix);
    expect(stepHeading()).toHaveTextContent('Your term and goals');
    const target = screen.getByLabelText('Target (with a number)');
    expect(target).toHaveAttribute('aria-invalid', 'true');
    expect(target).toHaveAccessibleDescription(/Add a number so Juggle can track it/);

    // Warnings sit with the course they belong to, and under the exact row when editing.
    fireEvent.click(screen.getByRole('button', { name: 'Next: Courses' }));
    expect(stepHeading()).toHaveTextContent('Your term and goals'); // still blocked by the goal error
    fireEvent.change(target, { target: { value: '3.7 GPA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next: Courses' }));
    expect(stepHeading()).toHaveTextContent('Your courses');
    expect(screen.getByText('FNCE 341 weights add up to 85%. Check the syllabus.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Edit FNCE 341' }));
    const rows = screen.getByRole('region', { name: 'Graded items' }).querySelectorAll('li[data-row]');
    expect(within(rows[1] as HTMLElement).getByText(/A 60% final is unusual/)).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).queryByText(/is unusual/)).not.toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByLabelText('Weight %')).toHaveAccessibleDescription(/A 60% final is unusual/);
  });

  it('Build my plan runs the playbooks, builds the schedule, calls createPlan and goes home', async () => {
    seedDraft({ goals: [{ ...GPA_GOAL, id: 'goal:applications', type: 'career', title: '5 applications', target: '5 applications', endDate: '2026-11-30' }], courses: [FNCE], noWork: true, step: 4, visited: 4 });
    renderStart();
    fireEvent.click(screen.getByRole('button', { name: /Build my plan/ }));

    expect(await screen.findByText('Crunch Radar home')).toBeInTheDocument();
    expect(app.createPlan).toHaveBeenCalledTimes(1);
    const [input, schedule] = app.createPlan.mock.calls[0] as [PlannerInput, unknown];
    expect(input.semesterStart).toBe('2026-08-31');
    expect(input.noClassDays?.map((d) => d.label)).toContain('Thanksgiving Day');
    expect(input.courses).toHaveLength(1);
    expect(input.goals[0]).toMatchObject({ priority: 1, target: '5 applications' });
    expect(input.applications).toHaveLength(5); // placeholders from applyPlaybooks
    expect(schedule).toEqual({ blocks: [], unplaced: [], options: [] });
    expect(buildPlanSchedule).toHaveBeenCalledWith(input, { from: expect.any(String) });
    expect(app.exitDemo).not.toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('plan_built', expect.objectContaining({ courses: 1, goals: 1 }));
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    // Jot's tour starts from its hello.
    expect(tourStep(null)).toBe(-1);
  });

  it('leaves the demo first, and keeps answers when building fails', async () => {
    app.mode = 'demo';
    vi.mocked(buildPlanSchedule).mockImplementationOnce(() => {
      throw new Error('not implemented: buildScheduleSimple');
    });
    seedDraft({ goals: [GPA_GOAL], noWork: true, step: 4, visited: 4 });
    renderStart();
    expect(screen.getByText(/Building your own plan closes Priya/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Build my plan/ }));
    expect(await screen.findByText("Juggle couldn't build your plan")).toBeInTheDocument();
    expect(screen.getByText(/isn't finished in this version/)).toBeInTheDocument();
    expect(app.createPlan).not.toHaveBeenCalled();
    expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });
    await waitFor(() => expect(app.createPlan).toHaveBeenCalledTimes(1));
    expect(app.exitDemo).toHaveBeenCalledTimes(1);
    expect(app.exitDemo.mock.invocationCallOrder[0]).toBeLessThan(app.createPlan.mock.invocationCallOrder[0]);
  });
});
