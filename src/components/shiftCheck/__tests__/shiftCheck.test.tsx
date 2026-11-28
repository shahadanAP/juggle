import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/api')>()),
  extractEmail: vi.fn(),
  draftMessage: vi.fn(),
  explainStream: vi.fn(() => new Promise(() => {})),
}));

import { draftMessage, extractEmail } from '../../../lib/api';
import { buildPlanSchedule } from '../../../lib/engine';
import { ShiftCheck } from '../../../pages/ShiftCheck';
import { app, renderWithPlan, testInput } from '../../week/__tests__/weekFixture';

// Mon Oct 19, 2026, 8 am in Denver (week 7 of the fixture).
const NOW = '2026-10-19T14:00:00Z';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  vi.mocked(draftMessage).mockRejectedValue(new Error('offline'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

function open() {
  const input = testInput();
  renderWithPlan(<ShiftCheck />, input, buildPlanSchedule(input, { from: NOW }), '/shift-check');
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const shifts = () => app.current?.state?.input.shifts ?? [];

describe('Shift check', () => {
  it('reads a pasted text, gives a verdict, takes the shift and undoes it', async () => {
    vi.mocked(extractEmail).mockResolvedValue({
      items: [
        // Fri Oct 23, 6–10 pm local.
        { kind: 'shift', title: 'Cafe shift', courseCode: null, deliverableType: null, start: '2026-10-24T00:00:00Z', end: '2026-10-24T04:00:00Z', allDay: false, confidence: 0.95, quote: 'Fri 6-10' },
      ],
      warnings: [],
    });
    open();
    fireEvent.change(await screen.findByLabelText('Their message'), { target: { value: 'hey can you cover Fri 6-10?' } });
    press('Read it');
    expect(await screen.findByText('Check what was read')).toBeInTheDocument();
    expect(screen.getByLabelText('Date')).toHaveValue('2026-10-23');
    expect(screen.getByLabelText('Start')).toHaveValue('18:00');
    expect(vi.mocked(extractEmail).mock.calls[0][0]).toMatchObject({ text: 'hey can you cover Fri 6-10?', timezone: 'America/Denver' });

    press('Check this shift');
    const verdict = await screen.findByRole('heading', { level: 2, name: /^(Yes|Yes, but|Risky):/ });
    expect(verdict).toBeInTheDocument();
    expect(screen.getByText('Week of Oct 19 – 25')).toBeInTheDocument();
    const before = shifts().length;

    press('Take it');
    expect(await screen.findByText("It's in your plan")).toBeInTheDocument();
    expect(shifts()).toHaveLength(before + 1);
    expect(shifts().at(-1)).toMatchObject({ jobLabel: 'Cafe', start: '2026-10-24T00:00:00Z', end: '2026-10-24T04:00:00Z', confirmed: false });
    // The reply says yes; offline, it is the template.
    await waitFor(() => expect(screen.getByLabelText('Your reply')).toHaveValue('Hi, yes, I can work Fri, Oct 23, 6 – 10 pm. See you then!'));

    press('Undo');
    expect(shifts()).toHaveLength(before);
    expect(screen.getByRole('button', { name: 'Check this shift' })).toBeInTheDocument();
  });

  it('says No over a class, offers no Take it, and drafts a no', async () => {
    open();
    await screen.findByLabelText('Their message');
    set('Date', '2026-10-19');
    set('Start', '10:30');
    set('End', '14:00');
    press('Check this shift');
    expect(await screen.findByRole('heading', { level: 2, name: 'No:' })).toBeInTheDocument();
    expect(screen.getByText('It overlaps your FNCE 341 class (10 – 11:15 am).')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Take it' })).not.toBeInTheDocument();

    press('Say no');
    await waitFor(() =>
      expect(screen.getByLabelText('Your reply')).toHaveValue("Hi, thanks for asking. I can't make Mon, Oct 19, 10:30 am – 2 pm, sorry. Let me know if another time comes up."),
    );
    expect(vi.mocked(draftMessage).mock.calls[0][0]).toMatchObject({ kind: 'shift_reply', context: { answer: 'no' } });
  });

  it('offers other times that week and drafts them into the reply', async () => {
    open();
    await screen.findByLabelText('Their message');
    set('Date', '2026-10-19');
    set('Start', '10:30');
    set('End', '14:00');
    press('Check this shift');
    await screen.findByRole('heading', { level: 2, name: 'No:' });
    press('Offer another time');
    expect(await screen.findByText('Times that week that fit')).toBeInTheDocument();
    await waitFor(() =>
      expect((screen.getByLabelText('Your reply') as HTMLTextAreaElement).value).toMatch(
        /^Hi, thanks for asking\. I can't make Mon, Oct 19, 10:30 am – 2 pm, but I could work .+ instead\. Would one of those work\?$/,
      ),
    );
  });

  it('says when a message has no shift in it, and keeps the manual form', async () => {
    vi.mocked(extractEmail).mockResolvedValue({ items: [], warnings: [] });
    open();
    fireEvent.change(await screen.findByLabelText('Their message'), { target: { value: 'thanks for today!' } });
    press('Read it');
    expect(await screen.findByText('No shift found in that message')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check this shift' })).toBeInTheDocument();
  });
});
