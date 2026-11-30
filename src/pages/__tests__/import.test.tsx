import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useEffect, useRef } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanBlock, PlannerInput, ScheduleResult } from '../../types';

vi.mock('../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../lib/store', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../lib/store')>()), track: vi.fn(async () => {}) }));
vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  extractRoster: vi.fn(),
  extractPosting: vi.fn(),
  importIcs: vi.fn(),
  explainStream: vi.fn(),
  lessonNotes: vi.fn(),
}));
vi.mock('../../lib/d2l/extension', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/d2l/extension')>()),
  getExtensionStatus: vi.fn(async () => null),
  getCourseFile: vi.fn(),
}));
vi.mock('../../lib/lessons/pdfText', () => ({ pdfText: vi.fn() }));
const engine = vi.hoisted(() => ({ buildPlanSchedule: vi.fn(), rebalance: vi.fn() }));
vi.mock('../../lib/engine', async () => {
  const later = await import('../../lib/__preview__/mocksLater');
  return {
    ...engine,
    deliverablesFromCalendar: later.deliverablesFromCalendar,
    parseICS: later.parseICS,
    engineReady: () => Promise.resolve(),
    reportPreviewUse: () => {},
    isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  };
});

import { ApiError, explainStream, extractPosting, extractRoster, importIcs, lessonNotes } from '../../lib/api';
import { getCourseFile, getExtensionStatus } from '../../lib/d2l/extension';
import { pdfText } from '../../lib/lessons/pdfText';
import { AppProvider, useApp, type AppContextValue } from '../../lib/appState';
import { movedResult, testInput, testSchedule } from '../../components/week/__tests__/weekFixture';
import { ImportHub } from '../ImportHub';
import { resetExtensionStatusForTests } from '../../components/imports/useD2lExtension';

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

const app: { current: AppContextValue | null } = { current: null };
function Seed({ input }: { input: PlannerInput | null }) {
  const ctx = useApp();
  const seeded = useRef(false);
  useEffect(() => {
    app.current = ctx;
    if (ctx.ready && input && !seeded.current) {
      seeded.current = true;
      ctx.createPlan(input, testSchedule());
    }
  }, [ctx, input]);
  if (input && !ctx.state) return <p>Seeding…</p>;
  return (
    <Routes>
      <Route path="/import" element={<ImportHub />} />
      <Route path="/import/:kind" element={<ImportHub />} />
      <Route path="*" element={<p>Other page</p>} />
    </Routes>
  );
}

function renderAt(path: string | { pathname: string; state: unknown }, input: PlannerInput | null = testInput()) {
  return render(
    <AppProvider>
      <MemoryRouter initialEntries={[path]}>
        <Seed input={input} />
      </MemoryRouter>
    </AppProvider>,
  );
}

/** Adds one block per application / d2l item so "planned" can be asserted. */
function fakeBuild(input: PlannerInput, o: { locked?: PlanBlock[] }): ScheduleResult {
  const base = testSchedule();
  const tasks = [
    ...input.applications.map((a) => ({ taskId: `app:${a.id}`, title: `${a.company} application` })),
    ...input.courses.flatMap((c) => c.deliverables.map((d) => ({ taskId: `prep:${d.id}`, title: d.title }))),
  ];
  const extra = tasks.map(
    (t): PlanBlock => ({ id: `${t.taskId}#1`, ...t, kind: 'application', start: '2026-10-24T15:00:00Z', end: '2026-10-24T17:00:00Z', pinned: false, done: false }),
  );
  return { ...base, blocks: [...base.blocks.filter((b) => !o.locked?.some((l) => l.id === b.id)), ...(o.locked ?? []), ...extra] };
}

const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  resetExtensionStatusForTests();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T16:00:00Z'));
  engine.buildPlanSchedule.mockReset().mockImplementation(fakeBuild);
  engine.rebalance.mockReset().mockImplementation((input: PlannerInput) => ({ input: { ...input }, result: movedResult() }));
  vi.mocked(extractRoster).mockReset();
  vi.mocked(extractPosting).mockReset();
  vi.mocked(importIcs).mockReset();
  vi.mocked(explainStream).mockReset().mockResolvedValue({ text: 'Your prep moved to Saturday.', source: 'llm' });
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('/import', () => {
  it('lists the five imports, explains an unknown one, and has a no-plan state', async () => {
    renderAt('/import');
    expect(await screen.findByRole('link', { name: /Course outline/ })).toHaveAttribute('href', '/import/syllabus');
    expect(screen.getByRole('link', { name: /Roster photo/ })).toHaveAttribute('href', '/import/roster');
    expect(screen.getByRole('link', { name: /Job posting/ })).toHaveAttribute('href', '/import/posting');
    expect(screen.getByRole('link', { name: /D2L calendar/ })).toHaveAttribute('href', '/import/d2l');
    expect(screen.getByRole('link', { name: /^Email/ })).toHaveAttribute('href', '/import/email');
    expect(screen.getByRole('link', { name: /Lessons from D2L/ })).toHaveAttribute('href', '/import/lessons');
    expect(screen.getByText(/Juggle reads only the email you paste\. Nothing else from your inbox\./)).toBeInTheDocument();
    cleanup();

    renderAt('/import/syllabus');
    expect(await screen.findByRole('heading', { level: 1, name: 'Course outline' })).toBeInTheDocument();
    cleanup();

    renderAt('/import/banana');
    expect(await screen.findByText("That import doesn't exist")).toBeInTheDocument();
    cleanup();

    renderAt('/import/roster', null);
    expect(await screen.findByText('No plan yet')).toBeInTheDocument();
  });
});

describe('/import/roster', () => {
  async function cropPhoto() {
    const file = new File(['x'], 'roster.png', { type: 'image/png' });
    fireEvent.change(await screen.findByLabelText('Roster photo'), { target: { files: [file] } });
    const img = screen.getByAltText('Your roster photo');
    Object.defineProperty(img, 'naturalWidth', { value: 1000 });
    Object.defineProperty(img, 'naturalHeight', { value: 500 });
    fireEvent.load(img);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect() {}, drawImage } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,QUJD');
  }
  const drawImage = vi.fn();

  it('crops with the keyboard and numbers, shows what is sent, and sends only the crop', async () => {
    vi.mocked(extractRoster).mockResolvedValue({
      shifts: [
        { date: '2026-10-22', start: '17:00', end: '22:00', confidence: 0.97 },
        { date: '2026-10-24', start: '22:00', end: '02:00', confidence: 0.55 },
      ],
      warnings: ['Saturday is smudged'],
    });
    renderAt('/import/roster');
    await cropPhoto();
    fireEvent.keyDown(screen.getByRole('button', { name: /Crop area/ }), { key: 'ArrowDown' });
    expect(screen.getByLabelText('From top %')).toHaveValue(41);
    fireEvent.keyDown(screen.getByRole('button', { name: /bottom right corner/ }), { key: 'ArrowUp', shiftKey: true });
    expect(screen.getByLabelText('Height %')).toHaveValue(15);
    type('Width %', '50');
    // Dragging works in photo pixels.
    const area = screen.getByRole('button', { name: /Crop area/ });
    fireEvent.pointerDown(area, { pointerId: 1, clientX: 0, clientY: 0, button: 0 });
    fireEvent.pointerMove(area, { pointerId: 1, clientX: 100, clientY: 0 });
    fireEvent.pointerUp(area, { pointerId: 1 });
    await click('Use this crop');
    expect(drawImage.mock.calls[0].slice(1, 5)).toEqual([100, 205, 500, 75]);
    expect(screen.getByAltText('Your cropped roster row')).toHaveAttribute('src', 'data:image/jpeg;base64,QUJD');
    expect(screen.getByText('This is exactly what Juggle sends')).toBeInTheDocument();
    expect(extractRoster).not.toHaveBeenCalled();

    type('Your name on the roster', ' Priya S. ');
    await click('Read my shifts');
    expect(vi.mocked(extractRoster).mock.calls[0][0]).toEqual({ imageBase64: 'QUJD', mimeType: 'image/jpeg', rosterName: 'Priya S.', weekStart: '2026-10-19' });

    expect(screen.getByRole('heading', { name: 'Check what Juggle read' })).toBeInTheDocument();
    expect(screen.getByText('Saturday is smudged')).toBeInTheDocument();
    expect(screen.getByText(/55% sure/)).toBeInTheDocument();
    expect(screen.getByText(/Overnight: ends the next day/)).toBeInTheDocument();
    expect(engine.rebalance).not.toHaveBeenCalled();

    const inputBefore = app.current?.state?.input;
    await click('Confirm shifts');
    expect(engine.rebalance.mock.calls[0][2]).toMatchObject({
      type: 'confirm_week_shifts',
      weekStart: '2026-10-19',
      shifts: [
        { jobLabel: 'Cafe', confirmed: true, start: '2026-10-22T23:00:00Z', end: '2026-10-23T04:00:00Z' },
        { start: '2026-10-25T04:00:00Z', end: '2026-10-25T08:00:00Z' },
      ],
    });
    expect(await screen.findByText('Your plan changed')).toBeInTheDocument();
    expect(screen.getByText(/FNCE 341 midterm prep · Thu 2 pm → Sat 9 am/)).toBeInTheDocument();
    expect(await screen.findByText('Your prep moved to Saturday.')).toBeInTheDocument();

    await click('Undo');
    expect(app.current?.state?.input).toBe(inputBefore);
    expect(screen.getByText(/Back to your previous plan/)).toBeInTheDocument();
    await click('Confirm shifts');
    await click('Accept');
    expect(app.current?.state?.lastRebalance).toBeNull();
    expect(screen.getByText('Your roster is in the plan')).toBeInTheDocument();
  });

  it('opens on ?week=, and falls back to typing when reading fails', async () => {
    vi.mocked(extractRoster).mockRejectedValue(new ApiError('nope', { code: 'not_found', status: 404, endpoint: '/api/ai/roster' }));
    renderAt('/import/roster?week=2026-11-18');
    await cropPhoto();
    expect(screen.getByLabelText('Week')).toHaveValue('2026-11-16');
    await click('Read my shifts');
    expect(screen.getByText('Crop the photo to your row, then choose Use this crop.')).toBeInTheDocument();
    await click('Use this crop');
    type('Your name on the roster', 'Priya');
    await click('Read my shifts');
    expect(await screen.findByText("Reading rosters isn't switched on yet")).toBeInTheDocument();
    await click('Type it in');
    expect(screen.getByRole('heading', { name: 'Type in your shifts' })).toBeInTheDocument();
    // The usual week is filled in.
    expect(screen.getByRole('group', { name: 'Shift 2' })).toBeInTheDocument();
    fireEvent.change(within(screen.getByRole('group', { name: 'Shift 1' })).getByLabelText('Starts'), { target: { value: '' } });
    await click('Confirm shifts');
    expect(screen.getByText('Enter a start time.')).toBeInTheDocument();
    expect(engine.rebalance).not.toHaveBeenCalled();
  });

  it('keeps the rows when replanning fails, and refuses files that are not photos', async () => {
    engine.rebalance.mockImplementation(() => {
      throw new Error('not implemented: rebalance');
    });
    renderAt('/import/roster');
    fireEvent.change(await screen.findByLabelText('Roster photo'), { target: { files: [new File(['x'], 'a.heic', { type: 'image/heic' })] } });
    expect(screen.getByText(/Choose a PNG or JPEG photo/)).toBeInTheDocument();
    await click('Type it in instead');
    await click('Confirm shifts');
    expect(screen.getByText("Your plan hasn't changed")).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Shift 1' })).toBeInTheDocument();
  });
});

describe('/import/posting', () => {
  const POSTING = 'ATB Financial is hiring a summer analyst. Applications are reviewed on a rolling basis.';

  it('reads a posting once, confirms, plans it, and undoes exactly', async () => {
    let finish: (v: Awaited<ReturnType<typeof extractPosting>>) => void = () => {};
    vi.mocked(extractPosting).mockReturnValue(new Promise((r) => (finish = r)));
    renderAt('/import/posting');
    fireEvent.change(await screen.findByLabelText('Posting text'), { target: { value: POSTING } });
    const read = screen.getByRole('button', { name: 'Read posting' });
    fireEvent.click(read);
    fireEvent.click(read);
    expect(extractPosting).toHaveBeenCalledTimes(1);
    await act(async () => finish({ company: 'ATB Financial', role: 'Summer analyst', deadline: null, hours: 2.5, warnings: [] }));

    expect(await screen.findByText('No deadline found')).toBeInTheDocument();
    expect(screen.getByLabelText('Deadline')).toHaveValue('2026-11-10');
    expect(app.current?.state?.input.applications).toEqual([]);

    const before = app.current!.state!;
    await click('Confirm & add');
    const added = app.current!.state!.input.applications;
    expect(added).toMatchObject([{ company: 'ATB Financial', role: 'Summer analyst', source: 'paste', stage: 'researching', hours: 2.5 }]);
    expect(app.current!.state!.schedule!.blocks.some((b) => b.taskId === `app:${added[0].id}`)).toBe(true);
    expect(screen.getByText(/2 h planned/)).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'What changed' })).getByText(/^Added: ATB Financial application/)).toBeInTheDocument();

    await click('Undo');
    expect(app.current!.state!.input).toBe(before.input);
    expect(app.current!.state!.schedule).toBe(before.schedule);
    expect(screen.getByLabelText('Company')).toHaveValue('ATB Financial');
  });

  it('reads a posting pasted on Applications, keeps its summary, and plans it by the chosen day', async () => {
    vi.mocked(extractPosting).mockResolvedValue({
      company: 'ATB Financial',
      role: 'Summer analyst',
      deadline: '2026-11-21T06:59:00Z',
      hours: 2.5,
      warnings: [],
      summary: 'Summer 2027 analyst role in Calgary.',
      materials: ['Resume', 'Cover letter'],
    });
    renderAt({ pathname: '/import/posting', state: { postingText: POSTING } });
    expect(await screen.findByText('When do you want to apply?')).toBeInTheDocument();
    expect(vi.mocked(extractPosting).mock.calls[0][0]).toEqual({ text: POSTING });
    expect(screen.getByLabelText('Apply by')).toHaveValue('2026-10-22'); // in 2 days
    expect(screen.getByLabelText('What the job is (optional)')).toHaveValue('Summer 2027 analyst role in Calgary.');
    expect(screen.getByLabelText('What to send (optional)')).toHaveValue('Resume, Cover letter');

    await click('Today');
    expect(screen.getByLabelText('Apply by')).toHaveValue('2026-10-20');
    type('Apply by', '2026-10-01');
    await click('Confirm & add');
    expect(screen.getByText('Pick today or a later day.')).toBeInTheDocument();
    expect(app.current?.state?.input.applications).toEqual([]);

    await click('In a week');
    await click('Confirm & add');
    expect(app.current!.state!.input.applications).toMatchObject([
      { company: 'ATB Financial', applyBy: '2026-10-27', summary: 'Summer 2027 analyst role in Calgary.', materials: ['Resume', 'Cover letter'] },
    ]);
    expect(screen.getByText(/Aiming to apply by/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to applications' })).toHaveAttribute('href', '/pipeline');
  });

  it('checks links, and has a typed path that works when reading fails', async () => {
    vi.mocked(extractPosting).mockRejectedValue(new ApiError('That page needs a sign-in.', { code: 'bad_request', status: 400, endpoint: '/api/ai/posting' }));
    renderAt('/import/posting');
    await screen.findByLabelText('Posting text');
    await click('Use a link');
    type('Posting link', 'javascript:alert(1)');
    await click('Read posting');
    expect(extractPosting).not.toHaveBeenCalled();
    type('Posting link', 'jobs.example.com/1');
    await click('Read posting');
    expect(vi.mocked(extractPosting).mock.calls[0][0]).toEqual({ url: 'https://jobs.example.com/1' });
    expect(await screen.findByText(/That page needs a sign-in/)).toBeInTheDocument();
    await click('Type it in');
    expect(screen.getByLabelText('Posting link (optional)')).toHaveValue('https://jobs.example.com/1');
    await click('Confirm & add');
    expect(screen.getByText('Add the company.')).toBeInTheDocument();
    expect(app.current?.state?.input.applications).toEqual([]);
  });

  it('aborts the request when the screen closes', async () => {
    vi.mocked(extractPosting).mockReturnValue(new Promise(() => {}));
    const { unmount } = renderAt('/import/posting');
    fireEvent.change(await screen.findByLabelText('Posting text'), { target: { value: POSTING } });
    await click('Read posting');
    const signal = vi.mocked(extractPosting).mock.calls[0][1]?.signal;
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });

  it('saves nothing when the plan cannot be rebuilt', async () => {
    renderAt('/import/posting');
    await screen.findByLabelText('Posting text');
    engine.buildPlanSchedule.mockImplementation(() => {
      throw new Error('not implemented: buildScheduleSimple');
    });
    await click('Type it in instead');
    type('Company', 'RBC');
    type('Role', 'Intern');
    await click(/No deadline/);
    await click('Confirm & add');
    expect(screen.getByText("Your plan hasn't changed")).toBeInTheDocument();
    expect(app.current?.state?.input.applications).toEqual([]);
    expect(screen.getByLabelText('Company')).toHaveValue('RBC');
  });

  it('waits for a pending change, so Undo stays exact', async () => {
    renderAt('/import/posting');
    await screen.findByLabelText('Posting text');
    act(() => {
      app.current!.applyRebalance({ type: 'remove_event', eventId: 'e1' });
    });
    expect(screen.getByText('A change is waiting for you')).toBeInTheDocument();
    await click('Type it in instead');
    expect(screen.getByRole('button', { name: 'Confirm & add' })).toBeDisabled();
  });
});

describe('/import/d2l', () => {
  const EVENTS = [
    { uid: '1', title: 'FNCE 341 - Quiz 2', start: '2026-11-06T06:59:00Z', end: '2026-11-06T06:59:00Z' },
    { uid: '2', title: 'Campus food fair', start: '2026-11-01T18:00:00Z', end: '2026-11-01T19:00:00Z' },
  ];

  it('imports, shows what did not match, needs confirmation, and undoes', async () => {
    vi.mocked(importIcs).mockResolvedValue(EVENTS);
    renderAt('/import/d2l');
    fireEvent.change(await screen.findByLabelText('D2L calendar link'), { target: { value: 'webcal://d2l.example.ca/feed' } });
    await click('Read calendar');
    expect(vi.mocked(importIcs).mock.calls[0][0]).toBe('https://d2l.example.ca/feed');
    expect(await screen.findByText('1 of 2 events matched a course')).toBeInTheDocument();
    expect(screen.getByText("1 event didn't match a course and isn't listed below")).toBeInTheDocument();
    expect(screen.getByText('Fill in the weight from your syllabus.')).toBeInTheDocument();
    expect(app.current?.state?.input.courses[0].deliverables).toEqual([]);

    type('Weight %', '15');
    expect(screen.queryByText('Fill in the weight from your syllabus.')).not.toBeInTheDocument();
    const before = app.current!.state!;
    await click('Confirm & add 1 item');
    expect(app.current!.state!.input.courses[0].deliverables).toMatchObject([{ id: 'd2l:1', title: 'Quiz 2', type: 'quiz', weightPct: 15, due: '2026-11-06T06:59:00Z' }]);
    expect(screen.getByText('1 graded item added')).toBeInTheDocument();
    await click('Undo');
    expect(app.current!.state!.input).toBe(before.input);
  });

  it('lets the student untick rows, and offers a manual path on failure', async () => {
    vi.mocked(importIcs).mockRejectedValue(new ApiError('x', { code: 'network', endpoint: '/api/integrations/ics-import' }));
    renderAt('/import/d2l');
    fireEvent.change(await screen.findByLabelText('D2L calendar link'), { target: { value: 'http://insecure.example.ca' } });
    await click('Read calendar');
    expect(importIcs).not.toHaveBeenCalled();
    type('D2L calendar link', 'https://d2l.example.ca/feed');
    await click('Read calendar');
    expect(await screen.findByText("Juggle couldn't open that calendar")).toBeInTheDocument();
    await click('Type items in');
    fireEvent.click(screen.getByRole('checkbox', { name: /Add to my plan/ }));
    expect(screen.getByRole('button', { name: 'Confirm & add' })).toBeDisabled();
    expect(screen.getByText('Tick at least one item to add.')).toBeInTheDocument();
  });

  it('opens a calendar file on the device', async () => {
    renderAt('/import/d2l');
    const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:9\r\nSUMMARY:FNCE 341 Midterm\r\nDTSTART:20261110T010000Z\r\nDTEND:20261110T030000Z\r\nEND:VEVENT\r\nEND:VCALENDAR';
    const file = new File([ics], 'd2l.ics', { type: 'text/calendar' });
    file.text = async () => ics;
    fireEvent.change(await screen.findByLabelText('Or open a calendar file'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByText('1 of 1 event matched a course')).toBeInTheDocument());
    expect(importIcs).not.toHaveBeenCalled();
  });

  it('sends students without courses to setup', async () => {
    renderAt('/import/d2l', { ...testInput(), courses: [] });
    expect(await screen.findByText('No courses yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add courses' })).toHaveAttribute('href', '/start');
  });
});

describe('/import/lessons', () => {
  const snapshot = {
    version: 1 as const,
    host: 'd2l.example.ca',
    readAt: '2026-10-20T15:00:00.000Z',
    api: { lp: '1.47', le: '1.82' },
    courses: [{ orgUnitId: 101, code: 'X', name: 'FNCE 341 L01 - (Fall 2026) - Corporate Finance', start: null, end: null }],
    items: [],
    files: [
      { orgUnitId: 101, topicId: 1, title: 'Lecture 3 slides', module: 'Week 3', available: '2026-09-21T06:00:00Z', modified: null },
      { orgUnitId: 101, topicId: 7, title: 'Lecture 7: Options', module: 'Week 7', available: '2026-10-19T06:00:00Z', modified: null },
      { orgUnitId: 101, topicId: 8, title: 'Lecture 8: Futures', module: 'Week 8', available: '2026-10-26T06:00:00Z', modified: null },
    ],
    skipped: [],
  };
  const slides = Array.from({ length: 30 }, (_, i) => `Slide ${i}
Call options, put options and put-call parity C = S - K`);

  beforeEach(() => {
    vi.mocked(getExtensionStatus).mockReset().mockResolvedValue({ version: '0.2.0', snapshot, error: null, reading: false, triedAt: null });
    vi.mocked(getCourseFile).mockReset().mockImplementation(async (_ou: number, topicId: number) =>
      topicId === 8 ? { ok: false, error: 'too-big' } : { ok: true, bytes: new Uint8Array([37, 80, 68, 70]) },
    );
    vi.mocked(pdfText).mockReset().mockResolvedValue({ pages: slides, totalPages: 30 });
    vi.mocked(lessonNotes).mockReset();
  });

  it('lists D2L PDFs by course, ticks the new ones, reads them and adds lessons to the plan', async () => {
    renderAt('/import/lessons');
    expect(await screen.findByRole('region', { name: 'FNCE 341' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Lecture 3 slides/ })).not.toBeChecked(); // its week is over
    expect(screen.getByRole('checkbox', { name: /Lecture 7: Options/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Lecture 8: Futures/ })).toBeChecked();

    await click('Read 2 lessons');
    expect(await screen.findByText('Check your lessons')).toBeInTheDocument();
    expect(screen.getByText('Over 25 MB, so Juggle skipped it.')).toBeInTheDocument();
    expect(screen.getByText(/to study · 30 slides/)).toBeInTheDocument();
    expect(lessonNotes).not.toHaveBeenCalled(); // demo plan: nothing goes to the AI
    expect(app.current?.state?.input.lessons ?? []).toEqual([]);

    await click('Add 1 lesson to my plan');
    expect(app.current!.state!.input.lessons).toMatchObject([{ id: 'd2l:101:7', courseId: expect.any(String), title: 'Lecture 7: Options', week: '2026-10-19', kind: 'slides', status: 'planned' }]);
    expect(screen.getByText('1 lesson added')).toBeInTheDocument();
  });

  it('without the extension, explains it and still reads a PDF from this computer', async () => {
    vi.mocked(getExtensionStatus).mockResolvedValue(null);
    renderAt('/import/lessons');
    expect(await screen.findByRole('link', { name: 'Download Juggle for D2L' })).toBeInTheDocument();
    const pdf = new File([new Uint8Array([37, 80, 68, 70])], 'Week 9 reading.pdf', { type: 'application/pdf' });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Or open a PDF from this computer'), { target: { files: [pdf] } });
    });
    expect(await screen.findByText('Week 9 reading')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Add 1 lesson to my plan' })).toBeInTheDocument();
  });

  it('asks for an update when the extension is too old to read lessons', async () => {
    vi.mocked(getExtensionStatus).mockResolvedValue({ version: '0.1.0', snapshot: { ...snapshot, files: undefined }, error: null, reading: false, triedAt: null });
    renderAt('/import/lessons');
    expect(await screen.findByText('Update the extension to read lessons')).toBeInTheDocument();
  });
});
