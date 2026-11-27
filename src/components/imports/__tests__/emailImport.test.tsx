import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DateTime } from 'luxon';
import { useEffect, useRef } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtractedEmailItem, PlanBlock, PlannerInput, ScheduleResult } from '../../../types';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/store', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../../lib/store')>()), track: vi.fn(async () => {}) }));
vi.mock('../../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/api')>()),
  extractEmail: vi.fn(),
  explainStream: vi.fn(),
}));
const engine = vi.hoisted(() => ({ buildPlanSchedule: vi.fn(), rebalance: vi.fn() }));
vi.mock('../../../lib/engine', () => ({
  ...engine,
  deliverablesFromCalendar: () => [],
  engineReady: () => Promise.resolve(),
  reportPreviewUse: () => {},
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
}));

import { ApiError, explainStream, extractEmail } from '../../../lib/api';
import { AppProvider, useApp, type AppContextValue } from '../../../lib/appState';
import { ImportHub } from '../../../pages/ImportHub';
import { testInput, testSchedule } from '../../week/__tests__/weekFixture';
import { PRIVACY_LINE, SAMPLE_EMAIL } from '../emailModel';

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

const TZ = 'America/Denver'; // the fixture's zone
const at = (local: string): string => DateTime.fromISO(local, { zone: TZ }).toUTC().toISO({ suppressMilliseconds: true }) ?? 'invalid';

const app: { current: AppContextValue | null } = { current: null };
function Seed({ input }: { input: PlannerInput }) {
  const ctx = useApp();
  const seeded = useRef(false);
  useEffect(() => {
    app.current = ctx;
    if (ctx.ready && !seeded.current) {
      seeded.current = true;
      ctx.createPlan(input, testSchedule());
    }
  }, [ctx, input]);
  if (!ctx.state) return <p>Seeding…</p>;
  return (
    <Routes>
      <Route path="/import/:kind" element={<ImportHub />} />
      <Route path="*" element={<p>Other page</p>} />
    </Routes>
  );
}

function renderEmail(input: PlannerInput = testInput()) {
  return render(
    <AppProvider>
      <MemoryRouter initialEntries={['/import/email']}>
        <Seed input={input} />
      </MemoryRouter>
    </AppProvider>,
  );
}

/** One prep block per graded item, so "planned" and the diff can be asserted. */
function fakeBuild(input: PlannerInput, o: { locked?: PlanBlock[] }): ScheduleResult {
  const base = testSchedule();
  const extra = input.courses.flatMap((c) =>
    c.deliverables.map(
      (d): PlanBlock => ({ id: `prep:${d.id}#1`, taskId: `prep:${d.id}`, title: `${d.title} prep`, kind: 'study', start: '2026-10-24T15:00:00Z', end: '2026-10-24T17:00:00Z', pinned: false, done: false }),
    ),
  );
  return { ...base, blocks: [...base.blocks.filter((b) => !o.locked?.some((l) => l.id === b.id)), ...(o.locked ?? []), ...extra] };
}

const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

const ITEMS: ExtractedEmailItem[] = [
  { kind: 'shift', title: 'Cover shift', courseCode: null, deliverableType: null, start: at('2026-10-22T17:00'), end: at('2026-10-22T21:00'), allDay: false, confidence: 0.95, quote: 'Could you cover Thursday 5 to 9?' },
  { kind: 'deadline', title: 'Quiz 3', courseCode: 'FNCE 341', deliverableType: 'quiz', start: at('2026-10-29T23:59'), end: null, allDay: true, confidence: 0.9, quote: 'the FNCE 341 quiz has moved to next Thursday' },
  { kind: 'event', title: 'Team meeting', courseCode: null, deliverableType: null, start: at('2026-10-23T09:00'), end: at('2026-10-23T10:00'), allDay: false, confidence: 0.5, quote: 'maybe a meeting Friday' },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T16:00:00Z'));
  engine.buildPlanSchedule.mockReset().mockImplementation(fakeBuild);
  vi.mocked(extractEmail).mockReset();
  vi.mocked(explainStream).mockReset().mockImplementation(async (_req, onText) => {
    onText('You added a shift and a quiz. Juggle planned quiz prep on Saturday. Your protected time was untouched.');
    return { text: 'You added a shift and a quiz. Juggle planned quiz prep on Saturday. Your protected time was untouched.', source: 'llm' };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('/import/email', () => {
  it('reads the sample, confirms the table, applies one explained change, and undoes exactly', async () => {
    vi.mocked(extractEmail).mockResolvedValue({ items: ITEMS, warnings: [] });
    renderEmail();
    expect(await screen.findByText(PRIVACY_LINE)).toBeInTheDocument();
    await click('Use a sample email');
    expect(screen.getByLabelText('Email text')).toHaveValue(SAMPLE_EMAIL);
    await click('Read email');
    expect(vi.mocked(extractEmail).mock.calls[0][0]).toEqual({
      text: SAMPLE_EMAIL,
      sentAt: '2026-10-20T16:00:00Z',
      timezone: TZ,
      courses: [{ code: 'FNCE 341', name: 'Corporate Finance' }],
    });

    // The table: text kind labels, quotes, and the unsure row left unticked with a note.
    expect(await screen.findByText('Check what Juggle found')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Dates from the email' });
    for (const kind of ['Shift', 'Deadline', 'Event']) expect(within(list).getByText(kind, { selector: 'span' })).toBeInTheDocument();
    expect(within(list).getByText(/the FNCE 341 quiz has moved to next Thursday/)).toBeInTheDocument();
    expect(within(list).getByText(/Juggle wasn't sure it read this one right/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Team meeting/ })).not.toBeChecked();
    expect(screen.getByLabelText('Course')).toHaveValue('c1');
    expect(app.current!.state!.input.shifts).toHaveLength(1);

    const before = app.current!.state!;
    await click('Confirm & add 2 items');
    const after = app.current!.state!;
    expect(after.input.shifts.at(-1)).toMatchObject({ jobLabel: 'Cafe', start: at('2026-10-22T17:00'), end: at('2026-10-22T21:00'), confirmed: false });
    expect(after.input.courses[0].deliverables).toMatchObject([{ title: 'Quiz 3', type: 'quiz', weightPct: 0, status: 'scheduled', due: at('2026-10-29T23:59') }]);
    expect(after.input.oneOffEvents).toEqual(before.input.oneOffEvents);
    expect(after.schedule!.blocks.some((b) => b.taskId.startsWith('prep:email:'))).toBe(true);

    // One change: the summary, the AI explanation, exactly what changed, and Undo.
    expect(screen.getByText('2 changes from the email are in your plan')).toBeInTheDocument();
    expect(screen.getByText('Shift: Cover shift, Thu, Oct 22, 5 – 9 pm')).toBeInTheDocument();
    expect(await screen.findByText(/Juggle planned quiz prep on Saturday/)).toBeInTheDocument();
    expect(vi.mocked(explainStream).mock.calls[0][0].change).toMatchObject({ type: 'add_event', event: { title: '2 items from an email: Cover shift and FNCE 341 Quiz 3' } });
    expect(within(screen.getByRole('list', { name: 'What changed' })).getByText(/^Added: Quiz 3 prep/)).toBeInTheDocument();

    await click('Undo');
    expect(app.current!.state!.input).toBe(before.input);
    expect(app.current!.state!.schedule).toBe(before.schedule);
    expect(screen.getByText(/Removed, and your plan is back to how it was/)).toBeInTheDocument();
    expect(screen.getByText('Check what Juggle found')).toBeInTheDocument();
  });

  it('needs a course for an unmatched deadline, and reads dates from a saved .eml', async () => {
    vi.mocked(extractEmail).mockResolvedValue({ items: [{ ...ITEMS[1], courseCode: null }], warnings: ['One date in the email couldn’t be read.'] });
    renderEmail();
    const eml = 'From: Prof. Lee <lee@uni.example>\r\nSubject: Quiz moved\r\nDate: Mon, 19 Oct 2026 08:00:00 -0600\r\n\r\nThe quiz moved to next Thursday.';
    const file = new File([eml], 'quiz.eml', { type: 'message/rfc822' });
    file.text = async () => eml;
    fireEvent.change(await screen.findByLabelText('Or open a saved email'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByLabelText('Email text')).toHaveValue('Subject: Quiz moved\nFrom: Prof. Lee\n\nThe quiz moved to next Thursday.'));
    expect(screen.getByText(/from quiz\.eml\. Dates like "next Tuesday" count from that day/)).toBeInTheDocument();
    await click('Read email');
    expect(vi.mocked(extractEmail).mock.calls[0][0].sentAt).toBe('2026-10-19T14:00:00Z');

    expect(await screen.findByText('Notes from the reader')).toBeInTheDocument();
    await click('Confirm & add 1 item');
    expect(screen.getByText('Pick the course this is for.')).toBeInTheDocument();
    expect(app.current!.state!.input.courses[0].deliverables).toEqual([]);
    fireEvent.change(screen.getByLabelText('Course'), { target: { value: 'c1' } });
    await click('Confirm & add 1 item');
    expect(app.current!.state!.input.courses[0].deliverables).toHaveLength(1);
    expect(screen.getByText('1 change from the email is in your plan')).toBeInTheDocument();
    expect(vi.mocked(explainStream).mock.calls[0][0].change.type).toBe('edit_deliverable');
  });

  it('offers Try again and the manual path when reading fails, and says when nothing was found', async () => {
    vi.mocked(extractEmail).mockRejectedValueOnce(new ApiError('Reading that email took too long.', { code: 'server', status: 504, endpoint: '/api/ai/email' }));
    renderEmail();
    await screen.findByLabelText('Email text');
    await click('Read email');
    expect(screen.getByText('Paste the email first, including the part with the dates or times.')).toBeInTheDocument();
    expect(extractEmail).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Email text'), { target: { value: 'Hi Priya, thanks for covering last week. See you soon!' } });
    await click('Read email');
    expect(await screen.findByText("Juggle couldn't read that email")).toBeInTheDocument();
    const banner = screen.getByText("Juggle couldn't read that email").closest('[role="status"]') as HTMLElement;
    expect(within(banner).getByRole('link', { name: 'Add it by hand' })).toHaveAttribute('href', '/week?add=1');

    vi.mocked(extractEmail).mockResolvedValueOnce({ items: [], warnings: [] });
    await click('Try again');
    expect(await screen.findByText("Juggle didn't find any dates in that email")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add it by hand' })).toHaveAttribute('href', '/week?add=1');
    await click('Try another email');
    expect(screen.getByLabelText('Email text')).toHaveValue('Hi Priya, thanks for covering last week. See you soon!');
  });
});
