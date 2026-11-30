import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DateTime } from 'luxon';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Course, ExtractedSyllabus } from '../../../types';

const app = vi.hoisted(() => ({
  mode: 'anonymous' as 'anonymous' | 'demo' | 'signedIn',
  user: null as { id: string } | null,
  ready: true,
  stateLoading: false,
  loadError: null as string | null,
  hasPlan: false,
  authAvailable: false,
  createPlan: vi.fn(),
  exitDemo: vi.fn(),
  reloadState: vi.fn(),
}));

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/appState', () => ({ useApp: () => app }));
vi.mock('../../../lib/store', () => ({ track: vi.fn(async () => {}) }));
vi.mock('../../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/api')>()),
  extractSyllabus: vi.fn(),
  importIcs: vi.fn(),
}));
// No extension unless a test says so: \`ext.status\` is what it last read.
const ext = vi.hoisted(() => ({ status: null as null | import('../../../lib/d2l/extension').ExtensionStatus }));
vi.mock('../../../lib/d2l/extension', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/d2l/extension')>()),
  getExtensionStatus: vi.fn(async () => ext.status),
  askExtensionToRead: vi.fn(async () => ext.status !== null),
  // Outlines download as a (fake) PDF; what's in them comes from the extractSyllabus mock.
  getCourseFile: vi.fn(async () => ({ ok: true, bytes: new Uint8Array([37, 80, 68, 70, 45]) })),
}));
vi.mock('../../../lib/engine', async () => {
  const m = await import('../../../lib/__preview__/mocks');
  const ics = await import('../../../playbooks/icsImport');
  return {
    goalTemplates: m.goalTemplates,
    defaultProfile: m.defaultProfile,
    emptyPlannerInput: m.emptyPlannerInput,
    applyPlaybooks: m.applyPlaybooks,
    validateInput: m.validateInput,
    buildPlanSchedule: vi.fn(() => ({ blocks: [], unplaced: [], options: [] })),
    // The real D2L calendar reading, so matching by course code is tested end to end.
    parseICS: ics.parseICS,
    deliverablesFromCalendar: ics.deliverablesFromCalendar,
    engineReady: () => Promise.resolve(),
    isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  };
});

import { ApiError, extractSyllabus, importIcs } from '../../../lib/api';
import { courseFromExtraction } from '../../../lib/fromExtraction';
import { track } from '../../../lib/store';
import { d2lConnected } from '../../../lib/connectD2l';
import { Start } from '../../../pages/Start';
import { resetExtensionStatusForTests } from '../../imports/useD2lExtension';
import { DRAFT_KEY, createDraft, type Draft } from '../model';

const TZ = 'America/Edmonton';
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

const GPA_GOAL = { id: 'goal:gpa', type: 'academic' as const, title: '3.7+ GPA this term', target: '3.7 GPA', priority: 1 as const, endDate: '2026-12-18' };

function seedDraft(patch: Partial<Draft>) {
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...createDraft(), goals: [GPA_GOAL], step: 1, visited: 1, ...patch }));
}

function savedDraft(): Draft {
  return JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}') as Draft;
}

function renderStart() {
  return render(
    <MemoryRouter initialEntries={['/start']}>
      <Routes>
        <Route path="/start" element={<Start />} />
      </Routes>
    </MemoryRouter>,
  );
}

function stepHeading() {
  return screen.getByRole('heading', { level: 2, name: /^Your|^Life/ });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function syllabus(code: string, name: string): ExtractedSyllabus {
  return {
    course_code: code,
    course_name: name,
    credits: 3,
    class_meetings: [],
    deliverables: [
      { title: 'Midterm', type: 'midterm', due: '2026-10-21T18:00:00Z', weight_pct: 40, confidence: 0.95 },
      { title: 'Final exam', type: 'final', due: '2026-12-12T18:00:00Z', weight_pct: 60, confidence: 0.95 },
    ],
    weights_sum_pct: 100,
    warnings: [],
  };
}

function pdf(name: string, size?: number): File {
  const file = new File(['%PDF-1.4 outline'], name, { type: 'application/pdf' });
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size });
  return file;
}

/** Lets pending promises and effects settle. */
const flush = () => act(async () => {
  await new Promise((r) => setTimeout(r, 10));
});

beforeEach(() => {
  // Setup fills in the coming term from today's date; these tests are written for early Fall 2026.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-09-10T16:00:00Z'));
  localStorage.clear();
  sessionStorage.clear();
  // These tests are about setup itself: the signed-in student here has put off connecting D2L.
  sessionStorage.setItem('juggle:connectD2lSkipped:user-1', '1');
  sessionStorage.setItem('juggle:connectD2lSkipped:u1', '1');
  app.mode = 'anonymous';
  app.user = null;
  ext.status = null;
  resetExtensionStatusForTests();
  vi.mocked(track).mockClear();
  vi.mocked(extractSyllabus).mockReset();
  vi.mocked(importIcs).mockReset();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe('several syllabi at once', () => {
  it('reads them one after another, shows progress, keeps going after a failure, and confirms each one', async () => {
    const reads = [deferred<ExtractedSyllabus>(), deferred<ExtractedSyllabus>(), deferred<ExtractedSyllabus>(), deferred<ExtractedSyllabus>()];
    let call = 0;
    vi.mocked(extractSyllabus).mockImplementation(() => reads[call++].promise);
    seedDraft({});
    renderStart();
    expect(stepHeading()).toHaveTextContent('Your courses and due dates');
    fireEvent.click(screen.getByRole('button', { name: /Upload syllabi/ })); // the first question: how to add courses

    fireEvent.change(screen.getByLabelText('Syllabus PDFs'), {
      target: { files: [pdf('ACCT 217.pdf'), pdf('Huge.pdf', 4 * 1024 * 1024), pdf('Broken.pdf'), pdf('FNCE 341.pdf')] },
    });
    const chosen = screen.getByRole('list', { name: 'Chosen files' });
    expect(within(chosen).getAllByRole('listitem')).toHaveLength(4);
    expect(within(chosen).getByText(/That PDF is 4\.0 MB\. Juggle can read files up to 3 MB/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Read 3 syllabi' }));
    await waitFor(() => expect(extractSyllabus).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Reading 1 of 3: ACCT 217.pdf')).toBeInTheDocument();
    expect(vi.mocked(extractSyllabus).mock.calls[0][0]).toMatchObject({ fileBase64: expect.any(String), termHint: expect.stringMatching(/^Fall 2026/) });
    // The file that's too big shows its own reason and is never sent.
    expect(screen.getByText('That file is too big')).toBeInTheDocument();

    // Never in parallel: the next file waits for this one.
    await flush();
    expect(extractSyllabus).toHaveBeenCalledTimes(1);

    await act(async () => reads[0].resolve(syllabus('ACCT 217', 'Financial Accounting')));
    expect(await screen.findByRole('heading', { name: 'Check what Juggle read' })).toBeInTheDocument();
    expect(screen.getByLabelText('Course code')).toHaveValue('ACCT 217');
    expect(screen.getByText('From ACCT 217.pdf')).toBeInTheDocument();
    await waitFor(() => expect(extractSyllabus).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Reading 2 of 3: Broken.pdf')).toBeInTheDocument();

    // One failure (the demo AI limit) shows its own message and doesn't stop the rest.
    await act(async () =>
      reads[1].reject(new ApiError("You've reached the limit for now. Try again later.", { code: 'rate_limited', status: 429, endpoint: '/api/ai/syllabus' })),
    );
    await waitFor(() => expect(extractSyllabus).toHaveBeenCalledTimes(3));
    expect(screen.getByText('Reading 3 of 3: FNCE 341.pdf')).toBeInTheDocument();
    expect(screen.getByText("Juggle couldn't read that syllabus")).toBeInTheDocument();
    expect(screen.getByText("You've reached the limit for now. Try again later. You can also add the course by hand.")).toBeInTheDocument();

    // The third result waits behind the course being checked; the open table isn't replaced.
    await act(async () => reads[2].resolve(syllabus('FNCE 341', 'Corporate Finance')));
    expect(await screen.findByText('From ACCT 217.pdf · 1 more to check after this one')).toBeInTheDocument();
    expect(screen.getByLabelText('Course code')).toHaveValue('ACCT 217');
    expect(screen.getByText('Read. Opens after the one you are checking')).toBeInTheDocument();
    expect(screen.getByText("2 of 4 syllabi read. 2 couldn't be read.")).toBeInTheDocument();
    expect(screen.getByText(/No courses yet/)).toBeInTheDocument(); // nothing saved until confirmed

    // Leaving the step is blocked while read courses are waiting to be checked.
    fireEvent.click(screen.getByRole('button', { name: 'Next: Work' }));
    expect(stepHeading()).toHaveTextContent('Your courses and due dates');
    expect(screen.getByText(/Check the 2 courses Juggle read/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm & save/ }));
    expect(screen.getByText('ACCT 217 is saved with 2 graded items. The next syllabus is open below.')).toBeInTheDocument();
    expect(screen.getByLabelText('Course code')).toHaveValue('FNCE 341');
    expect(screen.getByText('Saved as ACCT 217')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm & save/ }));
    expect(screen.getByText('FNCE 341 is saved with 2 graded items.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Check what Juggle read' })).not.toBeInTheDocument();
    expect(savedDraft().courses.map((c) => c.code)).toEqual(['ACCT 217', 'FNCE 341']);
    expect(savedDraft().editing).toBeNull();
    expect(track).toHaveBeenCalledWith('syllabus_extracted', { ok: true, source: 'pdf' });
    expect(track).toHaveBeenCalledWith('syllabus_extracted', { ok: false, source: 'pdf' });

    // The failed one can be read again, and its result still goes through the table.
    fireEvent.click(screen.getByRole('button', { name: 'Try Broken.pdf again' }));
    await waitFor(() => expect(extractSyllabus).toHaveBeenCalledTimes(4));
    await act(async () => reads[3].resolve(syllabus('MGST 391', 'Leadership')));
    expect(await screen.findByRole('heading', { name: 'Check what Juggle read' })).toBeInTheDocument();
    expect(screen.getByLabelText('Course code')).toHaveValue('MGST 391');
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByText('Discarded')).toBeInTheDocument();
    expect(savedDraft().courses).toHaveLength(2);
  });

  it('keeps a read course waiting for the table through a refresh', async () => {
    seedDraft({});
    const { unmount } = renderStart();
    fireEvent.click(screen.getByRole('button', { name: /Upload syllabi/ })); // the first question: how to add courses
    vi.mocked(extractSyllabus).mockResolvedValueOnce(syllabus('ACCT 217', 'Financial Accounting')).mockResolvedValueOnce(syllabus('FNCE 341', 'Corporate Finance'));
    fireEvent.change(screen.getByLabelText('Syllabus PDFs'), { target: { files: [pdf('a.pdf'), pdf('b.pdf')] } });
    fireEvent.click(screen.getByRole('button', { name: 'Read 2 syllabi' }));
    expect(await screen.findByText('2 of 2 syllabi read.')).toBeInTheDocument();
    unmount();

    renderStart();
    expect(screen.getByLabelText('Course code')).toHaveValue('ACCT 217');
    expect(screen.getByText('1 more to check after this one')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByLabelText('Course code')).toHaveValue('FNCE 341');
  });
});

describe('D2L due dates during setup', () => {
  // A course read from its syllabus: the midterm is already there.
  const ACCT: Course = courseFromExtraction({
    course_code: 'ACCT 217',
    course_name: 'Financial Accounting',
    credits: 3,
    class_meetings: [],
    deliverables: [
      { title: 'Midterm', type: 'midterm', due: '2026-10-21T18:00:00Z', weight_pct: 40, confidence: 1 },
      { title: 'Final exam', type: 'final', due: '2026-12-12T18:00:00Z', weight_pct: 60, confidence: 1 },
    ],
    weights_sum_pct: 100,
    warnings: [],
  });
  const QUIZ_DUE = DateTime.fromObject({ year: 2026, month: 11, day: 5, hour: 23, minute: 59 }, { zone: TZ });
  const ICS = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:mid',
    'SUMMARY:ACCT 217 Midterm Exam - Due',
    'DTSTART:20261021T200000Z',
    'DTEND:20261021T200000Z',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:quiz2',
    'SUMMARY:ACCT217 - Quiz 2',
    `DTSTART:${QUIZ_DUE.toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'")}`,
    `DTEND:${QUIZ_DUE.toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'")}`,
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:fair',
    'SUMMARY:Campus food fair',
    'DTSTART:20261101T180000Z',
    'DTEND:20261101T190000Z',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  function icsFile(): File {
    const file = new File([ICS], 'calendar.ics', { type: 'text/calendar' });
    file.text = async () => ICS;
    return file;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-10T16:00:00Z'));
  });

  it('is offered once a course exists', () => {
    seedDraft({});
    renderStart();
    expect(screen.queryByRole('heading', { name: 'Pull due dates from D2L' })).not.toBeInTheDocument();
  });

  it('reads a calendar file on the device, groups rows by course, leaves duplicates unticked and adds the ticked ones at 0%', async () => {
    seedDraft({ courses: [ACCT] });
    renderStart();
    expect(screen.getByRole('heading', { name: 'Pull due dates from D2L' })).toBeInTheDocument();
    // Signed out: the link needs an account, so only the file is offered.
    expect(screen.queryByLabelText('D2L calendar link')).not.toBeInTheDocument();
    expect(screen.getByText('Pasting the link instead works once you sign in.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('D2L calendar file (.ics)'), { target: { files: [icsFile()] } });
    expect(await screen.findByText('2 of 3 events')).toBeInTheDocument();
    expect(importIcs).not.toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('d2l_imported', { source: 'file', events: 3, matched: 2, where: 'onboarding' });

    const group = screen.getByRole('region', { name: /ACCT 217/ });
    expect(within(group).getByText('1 of 2 ticked')).toBeInTheDocument();
    const quiz = within(group).getByRole('checkbox', { name: /Quiz 2/ });
    expect(quiz).toBeChecked();
    expect(quiz).toHaveAccessibleName(new RegExp(`${QUIZ_DUE.toFormat('ccc, LLL d', { locale: 'en-US' })} · 11:59 pm`));
    // Same course, same local day, similar title as the syllabus midterm: unticked, with a note.
    expect(within(group).getByRole('checkbox', { name: /Midterm Exam/ })).not.toBeChecked();
    expect(within(group).getByText('Already in this course as "Midterm".')).toBeInTheDocument();
    const none = screen.getByRole('region', { name: /Not matched to a course/ });
    expect(within(none).getByText('Campus food fair')).toBeInTheDocument();

    // Nothing can be added while a course is open in the table.
    fireEvent.click(screen.getByRole('button', { name: 'Edit ACCT 217' }));
    expect(screen.getByRole('button', { name: 'Add 1 due date' })).toBeDisabled();
    expect(screen.getByText("Confirm or discard the course you're checking above first.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel changes' }));

    fireEvent.click(screen.getByRole('button', { name: 'Add 1 due date' }));
    expect(screen.getByText('Added 1 due date to ACCT 217.')).toBeInTheDocument();
    expect(screen.getByText(/3 graded items/)).toBeInTheDocument();
    expect(screen.getByText('1 item has no weight yet. Tap Edit to fill in weights from the outline.')).toBeInTheDocument();
    const course = savedDraft().courses[0];
    expect(course.deliverables).toHaveLength(3);
    expect(course.deliverables[2]).toEqual({
      id: 'd2l:quiz2',
      courseId: ACCT.id,
      title: 'Quiz 2',
      type: 'quiz',
      due: QUIZ_DUE.toUTC().toISO({ suppressMilliseconds: true }),
      weightPct: 0,
      status: 'scheduled',
    });

    // The confirm table points at the missing weight too.
    fireEvent.click(screen.getByRole('button', { name: 'Edit ACCT 217' }));
    expect(screen.getByText(/1 item is at 0%/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel changes' }));

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(savedDraft().courses[0].deliverables).toHaveLength(2);
  });

  it('offers the calendar link when signed in', async () => {
    app.mode = 'signedIn';
    app.user = { id: 'user-1' };
    vi.mocked(importIcs).mockResolvedValue([
      { uid: 'quiz2', title: 'ACCT 217 - Quiz 2', start: '2026-11-06T06:59:00Z', end: '2026-11-06T06:59:00Z' },
      { uid: 'fair', title: 'Campus food fair', start: '2026-11-01T18:00:00Z', end: '2026-11-01T19:00:00Z' },
    ]);
    seedDraft({ courses: [ACCT] });
    renderStart();
    expect(screen.queryByText('Pasting the link instead works once you sign in.')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Or open a calendar file')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('D2L calendar link'), { target: { value: 'webcal://d2l.example.ca/feed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Read calendar' }));
    expect(await screen.findByText('1 of 2 events')).toBeInTheDocument();
    expect(vi.mocked(importIcs).mock.calls[0][0]).toBe('https://d2l.example.ca/feed');

    fireEvent.click(screen.getByRole('button', { name: 'Add 1 due date' }));
    expect(savedDraft().courses[0].deliverables.map((d) => [d.title, d.weightPct])).toEqual([
      ['Midterm', 40],
      ['Final exam', 60],
      ['Quiz 2', 0],
    ]);
  });

  it('explains a calendar link that fails, with the file as the way out', async () => {
    app.mode = 'signedIn';
    app.user = { id: 'user-1' };
    vi.mocked(importIcs).mockRejectedValue(new ApiError("Can't reach Juggle's server. Check your connection and try again.", { code: 'network', endpoint: '/api/integrations/ics-import' }));
    seedDraft({ courses: [ACCT] });
    renderStart();
    fireEvent.change(screen.getByLabelText('D2L calendar link'), { target: { value: 'https://d2l.example.ca/feed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Read calendar' }));
    expect(await screen.findByText("Juggle couldn't open that calendar")).toBeInTheDocument();
    expect(screen.getByText(/You can open the calendar file instead/)).toBeInTheDocument();
    expect(savedDraft().courses[0].deliverables).toHaveLength(2);
  });
});

describe('Set up from D2L', () => {
  const event = (uid: string, title: string, location: string, end: string) =>
    ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${title}`, `LOCATION:${location}`, `DTSTART:${end}`, `DTEND:${end}`, 'END:VEVENT'].join('\r\n');
  // D2L-shaped: the course is in the location, titles end in " - Due", and one course is last term's.
  const ICS = [
    'BEGIN:VCALENDAR',
    event('q1', 'Quiz 1 - Due', 'ABCD 511 L01 - (Fall 2026) - Project Work', '20261016T223000Z'),
    event('q1a', 'Quiz 1 - Available', 'ABCD 511 L01 - (Fall 2026) - Project Work', '20261009T150000Z'),
    event('a1', 'Assignment 1 - Due', 'ABCD 511 L01 - (Fall 2026) - Project Work', '20261030T055900Z'),
    event('h1', 'Homework 1 - Due', 'WXYZ 399.07 F26 – The Command Line', '20261023T055900Z'),
    event('old', 'Essay - Due', 'OLDC 101 L01 - (Winter 2026) - Last term', '20260410T055900Z'),
    'END:VCALENDAR',
  ].join('\r\n');
  const icsFile = () => {
    const file = new File([ICS], 'calendar.ics', { type: 'text/calendar' });
    file.text = async () => ICS;
    return file;
  };

  it('asks how to add courses first, then makes the ticked ones from a calendar file', async () => {
    seedDraft({});
    renderStart();
    expect(screen.getByRole('heading', { name: 'How do you want to add your courses?' })).toBeInTheDocument();
    expect(screen.queryByText('Saved courses')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Set up from D2L/ }));
    fireEvent.change(screen.getByLabelText('D2L calendar file (.ics)'), { target: { files: [icsFile()] } });
    expect(await screen.findByText('2 courses')).toBeInTheDocument();
    expect(screen.queryByText('OLDC 101')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /ABCD 511.*Project Work.*2 due dates/ })).toBeChecked();

    fireEvent.click(screen.getByRole('checkbox', { name: /WXYZ 399.07/ })); // not mine
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 course' }));
    expect(screen.getByText(/Added 1 course with 2 due dates/)).toBeInTheDocument();

    const [course] = savedDraft().courses;
    expect(savedDraft().courses).toHaveLength(1);
    expect(course).toMatchObject({ code: 'ABCD 511', name: 'Project Work', credits: 3 });
    expect(course.deliverables.map((d) => [d.title, d.type, d.weightPct])).toEqual([
      ['Quiz 1', 'quiz', 0],
      ['Assignment 1', 'assignment', 0],
    ]);
    // Weights aren't in a calendar: the course asks for them.
    expect(screen.getByText('2 items have no weight yet. Tap Edit to fill in weights from the outline.')).toBeInTheDocument();
  });

  it('offers the link when signed in, and can go back to the other ways', async () => {
    app.mode = 'signedIn';
    app.user = { id: 'u1' };
    // The endpoint sends the location too; the shared type doesn't list it.
    const events = [{ uid: 'a1', title: 'Assignment 1 - Due', start: '2026-10-30T05:59:00Z', end: '2026-10-30T05:59:00Z', location: 'ABCD 511 L01 - (Fall 2026) - Project Work' }];
    vi.mocked(importIcs).mockResolvedValue(events);
    seedDraft({});
    renderStart();
    fireEvent.click(await screen.findByRole('button', { name: /D2L calendar link/ }));
    fireEvent.change(screen.getByLabelText('D2L calendar link'), { target: { value: 'https://d2l.example.ca/feed.ics?token=x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Read calendar' }));
    expect(await screen.findByText('1 course')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Other ways to add courses' }));
    expect(screen.getByRole('heading', { name: 'How do you want to add your courses?' })).toBeInTheDocument();
  });
});

describe('Connect D2L in setup', () => {
  const snapshot = (): import('../../../types').D2lSnapshot => ({
    version: 1,
    host: 'd2l.example.ca',
    readAt: '2026-09-10T15:00:00Z',
    api: { lp: '1.0', le: '1.0' },
    courses: [
      { orgUnitId: 1, code: 'ABCD511_F2026', name: 'ABCD 511 L01 - (Fall 2026) - Project Work', start: '2026-09-02T06:00:00Z', end: '2026-12-20T06:00:00Z' },
      // Nothing due yet, but it's this term's: it still comes in.
      { orgUnitId: 2, code: 'WXYZ399_F2026', name: 'WXYZ 399 L01 - (Fall 2026) - The Command Line', start: '2026-09-02T06:00:00Z', end: '2026-12-20T06:00:00Z' },
      // Last term's course isn't this term's.
      { orgUnitId: 3, code: 'OLDC101_W2026', name: 'OLDC 101 L01 - (Winter 2026) - Last term', start: '2026-01-05T06:00:00Z', end: '2026-04-30T06:00:00Z' },
    ],
    items: [
      { orgUnitId: 1, source: 'dropbox', id: 'dropbox:1', title: 'Assignment 1', due: '2026-10-30T05:59:00Z' },
      { orgUnitId: 1, source: 'quiz', id: 'quiz:2', title: 'Quiz 1', due: '2026-10-16T22:30:00Z' },
      { orgUnitId: 3, source: 'dropbox', id: 'dropbox:3', title: 'Essay', due: '2026-04-10T05:59:00Z' },
    ],
    // ABCD 511 has its outline in Content; WXYZ 399 has only slides.
    files: [
      { orgUnitId: 1, topicId: 11, title: 'Week 1 slides', module: 'Lectures', available: null, modified: null },
      { orgUnitId: 1, topicId: 12, title: 'ABCD 511 Course Outline', module: 'Course Information', available: null, modified: null },
      { orgUnitId: 2, topicId: 21, title: 'Lecture 1', module: 'Lectures', available: null, modified: null },
    ],
    skipped: [],
  });

  it('asks a new student to connect D2L first, with the video and download, and can be skipped until the next sign-in', async () => {
    app.mode = 'signedIn';
    app.user = { id: 'user-new' };
    const first = renderStart();
    expect(await screen.findByText('First, connect D2L')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download Juggle for D2L' })).toHaveAttribute('href', '/downloads/juggle-for-d2l.zip');
    expect(screen.getByLabelText('Connect Juggle to D2L (1 min)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Skip, I'll fill it in by hand/ }));
    expect(screen.queryByText('First, connect D2L')).not.toBeInTheDocument();
    expect(stepHeading()).toHaveTextContent('Your term and goals');
    expect(track).toHaveBeenCalledWith('get_started_done', { connected: false });
    first.unmount();

    // Skipped: Courses opens on the other ways, with Connect D2L one tap back.
    seedDraft({});
    renderStart();
    expect(screen.queryByText('First, connect D2L')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How do you want to add your courses?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Connect D2L' }));
    expect(screen.getByRole('heading', { name: 'Connect D2L' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add courses another way' }));
    expect(screen.getByRole('heading', { name: 'How do you want to add your courses?' })).toBeInTheDocument();
  });

  it('never asks anonymous setup to connect', () => {
    seedDraft({});
    renderStart();
    expect(screen.queryByRole('heading', { name: 'Connect D2L' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How do you want to add your courses?' })).toBeInTheDocument();
  });

  it('brings in the term and courses, reads the outlines for class times and weights, and asks what it cannot know', async () => {
    app.mode = 'signedIn';
    app.user = { id: 'user-3' };
    // ABCD 511's outline: two lectures (D2L says L01) and two tutorials (D2L can't say).
    vi.mocked(extractSyllabus).mockResolvedValue({
      ...syllabus('ABCD 511', 'Project Work'),
      class_meetings: [
        { day: 'MON', start: '09:00', end: '10:15', recurrence: 'weekly', kind: 'lecture', section: 'L01' },
        { day: 'WED', start: '09:00', end: '10:15', recurrence: 'weekly', kind: 'lecture', section: 'L01' },
        { day: 'TUE', start: '14:00', end: '15:15', recurrence: 'weekly', kind: 'lecture', section: 'L02' },
        { day: 'FRI', start: '10:00', end: '10:50', recurrence: 'weekly', kind: 'tutorial', section: 'T01' },
        { day: 'FRI', start: '12:00', end: '12:50', recurrence: 'weekly', kind: 'tutorial', section: 'T02' },
      ],
      deliverables: [
        { title: 'Assignment 1', type: 'assignment', due: '2026-10-30T05:59:00Z', weight_pct: 20, confidence: 0.95 },
        { title: 'Final exam', type: 'final', due: null, status: 'TBA', weight_pct: 40, confidence: 0.95 },
      ],
    });
    ext.status = { version: '0.3.0', snapshot: snapshot(), error: null, reading: false, triedAt: null };
    renderStart();
    await waitFor(() => expect(savedDraft().courses).toHaveLength(2), { timeout: 4000 });
    expect(savedDraft().courses.map((c) => c.code)).toEqual(['ABCD 511', 'WXYZ 399']);
    expect(savedDraft().term.start).toBe('2026-08-31'); // Fall 2026, from D2L's course dates
    expect(d2lConnected('user-3')).toBe(true);
    expect(screen.getByText('2 courses and 2 due dates')).toBeInTheDocument();

    // Only ABCD 511 had an outline to read.
    expect(await screen.findByText(/2 need a quick answer about class times/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(extractSyllabus).toHaveBeenCalledTimes(1);
    const abcd = () => savedDraft().courses[0];
    expect(abcd().deliverables.map((d) => [d.title, d.weightPct])).toEqual(
      expect.arrayContaining([
        ['Assignment 1', 20],
        ['Final exam', 40],
      ]),
    );
    expect(screen.getByText('Step 1 of 5')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
    expect(stepHeading()).toHaveTextContent('Your courses and due dates');
    expect(screen.getByText('Which tutorial are you in?')).toBeInTheDocument();
    expect(screen.queryByText('Which lecture are you in?')).not.toBeInTheDocument(); // D2L said L01
    fireEvent.click(screen.getByRole('button', { name: /^T02/ }));
    expect(abcd().classMeetings.map((m) => `${m.day} ${m.start}`)).toEqual(['MON 09:00', 'WED 09:00', 'FRI 12:00']);
    expect(screen.getByText('No course outline found in D2L. Upload the outline, or type the class times.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    // Nothing left to ask: Courses leaves the steps again.
    fireEvent.click(screen.getAllByRole('button', { name: /Goals/ })[0]);
    expect(screen.getByText('Step 1 of 4')).toBeInTheDocument();
    expect(screen.getByText(/with class times and weights/)).toBeInTheDocument();
  });

  it('carries on into setup by itself once D2L is read, with the term and courses filled in', async () => {
    app.mode = 'signedIn';
    app.user = { id: 'user-4' };
    renderStart();
    expect(await screen.findByText('First, connect D2L')).toBeInTheDocument();
    // The student adds the extension and opens D2L, then checks again.
    ext.status = { version: '0.3.0', snapshot: snapshot(), error: null, reading: false, triedAt: null };
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(savedDraft().courses.map((c) => c.code)).toEqual(['ABCD 511', 'WXYZ 399']), { timeout: 4000 });
    expect(screen.queryByText('First, connect D2L')).not.toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('get_started_done', { connected: true });
    expect(screen.getByText(/from D2L/)).toBeInTheDocument();
    expect(savedDraft().term.start).toBe('2026-08-31');
  });

  it('notices a D2L read done in another tab by itself, without "Check again"', async () => {
    app.mode = 'signedIn';
    app.user = { id: 'user-5' };
    renderStart();
    expect(await screen.findByText('First, connect D2L')).toBeInTheDocument();
    // The student reads D2L in its own tab; nothing is pressed here.
    ext.status = { version: '0.3.0', snapshot: snapshot(), error: null, reading: false, triedAt: null };
    await waitFor(() => expect(screen.queryByText('First, connect D2L')).not.toBeInTheDocument(), { timeout: 4000 });
    // Setup opens with the courses already in, from its very first screen.
    expect(savedDraft().courses.map((c) => c.code)).toEqual(['ABCD 511', 'WXYZ 399']);
    expect(screen.getByText(/from D2L/)).toBeInTheDocument();
  });
});
