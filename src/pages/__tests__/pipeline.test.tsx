import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../lib/engine', () => ({
  engineReady: () => Promise.resolve(),
  reportPreviewUse: vi.fn(),
  isNotImplemented: (err: unknown) => err instanceof Error && err.message.startsWith('not implemented'),
  buildPlanSchedule: vi.fn(),
  rebalance: vi.fn(),
  moveStage: vi.fn(),
  followUpsDue: vi.fn(),
}));
vi.mock('../../lib/api', () => ({ draftMessage: vi.fn(), explainStream: vi.fn() }));
vi.mock('../../components/packs/PackPicker', () => ({
  PackPicker: ({ input, onApply }: { input: PlannerInput; onApply: (n: PlannerInput) => void }) => (
    <button
      type="button"
      onClick={() =>
        onApply({
          ...input,
          applications: [
            ...input.applications,
            { id: 'pack1', company: 'KPMG', role: 'Audit co-op', deadline: '2026-11-20T06:59:00Z', hours: 2, stage: 'researching', source: 'pack' },
          ],
        })
      }
    >
      Add pack
    </button>
  ),
}));

import { draftMessage } from '../../lib/api';
import { buildPlanSchedule, followUpsDue, moveStage, rebalance } from '../../lib/engine';
import { localToUtcIso } from '../../lib/format';
import type { ApplicationTask, PlanBlock, PlannerInput, ScheduleResult } from '../../types';
import { TZ, movedResult, testInput } from '../../components/week/__tests__/weekFixture';
import { Pipeline } from '../Pipeline';
import { app, renderPage } from './planHarness';

const build = vi.mocked(buildPlanSchedule);
const move = vi.mocked(moveStage);
const due = vi.mocked(followUpsDue);
const draft = vi.mocked(draftMessage);

const APPS: ApplicationTask[] = [
  { id: 'atb', company: 'ATB', role: 'Analyst', deadline: '2026-11-01T05:59:00Z', hours: 2, stage: 'researching', url: 'https://example.com/job' },
  { id: 'bad', company: 'Shady', role: 'Intern', deadline: '2026-11-02T06:59:00Z', hours: 2, stage: 'researching', url: 'javascript:alert(1)' },
  { id: 'rbc', company: 'RBC', role: 'Summer analyst', deadline: '2026-10-05T05:59:00Z', hours: 2, stage: 'applied', submittedAt: '2026-10-05T18:00:00Z' },
  { id: 'td', company: 'TD', role: 'Markets & risk', deadline: '2026-10-05T05:59:00Z', hours: 2, stage: 'interview', submittedAt: '2026-10-01T18:00:00Z' },
];

function block(id: string, taskId: string, start: string, extra: Partial<PlanBlock> = {}): PlanBlock {
  const end = new Date(Date.parse(start) + 3_600_000).toISOString().replace('.000', '');
  return { id, taskId, title: id, kind: 'application', start, end, pinned: false, done: false, ...extra };
}

const schedule = (): ScheduleResult => ({
  blocks: [
    block('app:atb#0', 'app:atb', '2026-10-19T15:00:00Z', { done: true }),
    block('app:atb#1', 'app:atb', '2026-10-23T15:00:00Z'),
    block('app:atb#2', 'app:atb', '2026-10-24T15:00:00Z', { pinned: true }),
    block('prep:x#1', 'prep:x', '2026-10-25T15:00:00Z', { kind: 'study' }),
  ],
  unplaced: [],
  options: [],
});

const input = (apps = APPS): PlannerInput => ({ ...testInput(), applications: structuredClone(apps) });
const ids = () => app.current?.state?.schedule?.blocks.map((b) => b.id);
const stored = (id: string) => app.current?.state?.input.applications.find((a) => a.id === id);
const stageSelect = (name: RegExp) => screen.getByRole('combobox', { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-20T16:00:00Z'));
  build.mockImplementation((_i, opts) => ({ blocks: opts.locked ?? [], unplaced: [], options: [] }));
  move.mockImplementation((a, stage, now) => ({ ...a, stage, ...(stage === 'applied' ? { submittedAt: now } : {}) }));
  due.mockImplementation((apps) => apps.filter((a) => a.id === 'rbc' && !/follow/i.test(a.notes ?? '')));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('Pipeline board', () => {
  it('shows every stage, safe links only, badges and interview links', async () => {
    renderPage(<Pipeline />, '/pipeline', input(), schedule());
    expect(await screen.findByRole('heading', { level: 1, name: 'Your applications' })).toBeInTheDocument();
    for (const s of ['Researching', 'Applied', 'Interview', 'Offer', 'Rejected']) {
      expect(screen.getByRole('region', { name: new RegExp(s) })).toBeInTheDocument();
    }
    const link = screen.getByRole('link', { name: /Posting for ATB/ });
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.queryByRole('link', { name: /Posting for Shady/ })).not.toBeInTheDocument();
    expect(screen.getAllByText('Follow-up due')).toHaveLength(1);
    expect(screen.getByRole('link', { name: /Practise interview for TD/ })).toHaveAttribute(
      'href',
      '/interview?role=Markets+%26+risk&company=TD',
    );
    expect(screen.getByRole('link', { name: 'Add from a posting' })).toHaveAttribute('href', '/import/posting');
  });

  it('moves a card with "Move to", frees only its future hours, and undoes exactly', async () => {
    const before = schedule();
    renderPage(<Pipeline />, '/pipeline', input(), before);
    await screen.findByRole('heading', { level: 1 });
    fireEvent.change(stageSelect(/ATB, Analyst/), { target: { value: 'applied' } });

    expect(stored('atb')).toMatchObject({ stage: 'applied', submittedAt: '2026-10-20T16:00:00Z' });
    expect(build.mock.calls[0][1].locked?.map((b) => b.id)).toEqual(['app:atb#0', 'prep:x#1']);
    expect(ids()).toEqual(['app:atb#0', 'prep:x#1']);
    expect(screen.getByText(/Moved ATB, Analyst to Applied\. Freed 2 h in your plan\./)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Undo:/ }));
    expect(stored('atb')).toMatchObject({ stage: 'researching' });
    expect(app.current?.state?.schedule).toEqual(before);
  });

  it('does not rebuild when the move frees nothing (applied → offer)', async () => {
    renderPage(<Pipeline />, '/pipeline', input(), schedule());
    await screen.findByRole('heading', { level: 1 });
    const offer = screen.getByRole('region', { name: /Offer/ });
    expect(offer.querySelector('.celebrate-piece')).toBeNull();
    fireEvent.change(stageSelect(/RBC/), { target: { value: 'offer' } });
    expect(stored('rbc')?.stage).toBe('offer');
    expect(build).not.toHaveBeenCalled();
    // Reaching Offer is an earned moment: the Offer header plays a short, decorative burst.
    expect(offer.querySelector('[aria-hidden="true"] .celebrate-piece')).not.toBeNull();
  });

  it('back to Researching clears the sent date; straight to Interview counts as sent', async () => {
    renderPage(<Pipeline />, '/pipeline', input(), schedule());
    await screen.findByRole('heading', { level: 1 });
    fireEvent.change(stageSelect(/RBC/), { target: { value: 'researching' } });
    expect(stored('rbc')?.submittedAt).toBeNull();
    fireEvent.change(stageSelect(/ATB/), { target: { value: 'interview' } });
    expect(stored('atb')).toMatchObject({ stage: 'interview', submittedAt: '2026-10-20T16:00:00Z' });
  });

  it('keeps the board and drops freed blocks when planning is unavailable', async () => {
    build.mockImplementation(() => {
      throw new Error('not implemented: buildSchedule');
    });
    renderPage(<Pipeline />, '/pipeline', input(), schedule());
    await screen.findByRole('heading', { level: 1 });
    fireEvent.change(stageSelect(/ATB/), { target: { value: 'applied' } });
    expect(ids()).toEqual(['app:atb#0', 'prep:x#1']);
    fireEvent.click(screen.getByRole('button', { name: 'Add pack' }));
    expect(screen.getByText(/couldn't replan your study time/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Replan now' })).toBeInTheDocument();
  });

  it('shows a calm message when moveStage is not available', async () => {
    move.mockImplementation(() => {
      throw new Error('not implemented: moveStage');
    });
    due.mockImplementation(() => {
      throw new Error('not implemented: followUpsDue');
    });
    renderPage(<Pipeline />, '/pipeline', input(), schedule());
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByText(/Follow-up reminders aren't available/)).toBeInTheDocument();
    fireEvent.change(stageSelect(/ATB/), { target: { value: 'applied' } });
    expect(screen.getByText(/isn't available in this version yet/)).toBeInTheDocument();
    expect(stored('atb')?.stage).toBe('researching');
  });

  it('drags a card by its handle onto a stage with touch; Escape cancels', async () => {
    const { container } = renderPage(<Pipeline />, '/pipeline', input(), schedule());
    await screen.findByRole('heading', { level: 1 });
    const target = container.querySelector('section[data-drop-stage="rejected"]');
    document.elementFromPoint = () => target;
    const card = container.querySelector('[data-app-card="atb"]') as HTMLElement;
    const handle = card.querySelector('[data-drag-handle]') as HTMLElement;
    const at = (x: number, y: number) => ({ pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y });

    // Touching the card itself (not the handle) never starts a drag, so the page can scroll.
    fireEvent.pointerDown(card, at(10, 10));
    fireEvent.pointerMove(window, at(10, 80));
    fireEvent.pointerUp(window, at(10, 80));
    expect(stored('atb')?.stage).toBe('researching');

    fireEvent.pointerDown(handle, at(10, 10));
    fireEvent.pointerMove(window, at(10, 80));
    expect(screen.getByText('Move to Rejected')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.pointerUp(window, at(10, 80));
    expect(stored('atb')?.stage).toBe('researching');

    fireEvent.pointerDown(handle, at(10, 10));
    fireEvent.pointerMove(window, at(10, 80));
    fireEvent.pointerUp(window, at(10, 80));
    expect(stored('atb')?.stage).toBe('rejected');
    Reflect.deleteProperty(document, 'elementFromPoint');
  });

  it('adds, edits and deletes an application, each undoable', async () => {
    renderPage(<Pipeline />, '/pipeline', input([]), schedule());
    expect(await screen.findByText('No applications yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add application' }));
    let dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add application' }));
    expect(within(dialog).getByText('Add the company name.')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Company'), { target: { value: 'Suncor' } });
    fireEvent.change(within(dialog).getByLabelText('Role'), { target: { value: 'Finance intern' } });
    fireEvent.change(within(dialog).getByLabelText('Deadline'), { target: { value: '2026-11-05' } });
    fireEvent.change(within(dialog).getByLabelText(/Posting link/), { target: { value: 'ftp://x' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add application' }));
    expect(within(dialog).getByText(/starts with https/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/Posting link/), { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add application' }));
    // 23:59 in the student's zone, whatever its offset is.
    expect(app.current?.state?.input.applications[0]).toMatchObject({ company: 'Suncor', stage: 'researching', deadline: localToUtcIso('2026-11-05', '23:59', TZ) });

    fireEvent.click(screen.getByRole('button', { name: 'Edit Suncor, Finance intern' }));
    dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Company'), { target: { value: 'Suncor Energy' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(app.current?.state?.input.applications[0].company).toBe('Suncor Energy');

    fireEvent.click(screen.getByRole('button', { name: /^Edit Suncor Energy/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(app.current?.state?.input.applications).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^Undo:/ }));
    expect(app.current?.state?.input.applications[0].company).toBe('Suncor Energy');
  });

  it('drafts a follow-up, falls back to the template, and marks it as followed up', async () => {
    draft.mockRejectedValue(new Error('down'));
    renderPage(<Pipeline />, '/pipeline', input(), schedule());
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(screen.getByRole('button', { name: /Draft follow-up for RBC/ }));
    const dialog = screen.getByRole('dialog');
    const area = (await within(dialog).findByLabelText('Message')) as HTMLTextAreaElement;
    expect(area.value).toContain('Summer analyst at RBC on Oct 5');
    expect(within(dialog).getByText(/standard template/)).toBeInTheDocument();
    expect(draft.mock.calls[0][0]).toEqual({
      kind: 'application_follow_up',
      context: { company: 'RBC', role: 'Summer analyst', appliedOn: 'Oct 5, 2026' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as followed up' }));
    expect(stored('rbc')?.notes).toBe('Followed up Oct 20, 2026 (follow-up sent)');
    expect(screen.queryByText('Follow-up due')).not.toBeInTheDocument();
  });

  it('cancels a draft when the sheet closes', async () => {
    let signal: AbortSignal | undefined;
    draft.mockImplementation((_req, opts) => {
      signal = opts?.signal;
      return new Promise(() => {});
    });
    renderPage(<Pipeline />, '/pipeline', input(), schedule());
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(screen.getByRole('button', { name: /Draft follow-up for RBC/ }));
    expect(screen.getByText('Writing a draft…')).toBeInTheDocument();
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(signal?.aborted).toBe(true));
  });

  it('saves a recruiting pack and replans in one step', async () => {
    renderPage(<Pipeline />, '/pipeline', input(), schedule());
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Add pack' }));
    expect(stored('pack1')).toBeTruthy();
    expect(build).toHaveBeenCalledOnce();
    expect(screen.getByText(/Added 1 application from a pack/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Undo:/ }));
    expect(stored('pack1')).toBeUndefined();
  });

  it('pauses editing while a plan change waits for Accept or Undo', async () => {
    vi.mocked(rebalance).mockImplementation((i) => ({ input: structuredClone(i), result: movedResult() }));
    renderPage(<Pipeline />, '/pipeline', input(), schedule());
    await screen.findByRole('heading', { level: 1 });
    act(() => {
      app.current?.applyRebalance({ type: 'remove_event', eventId: 'e1' });
    });
    expect(screen.getByText('A plan change is waiting for you')).toBeInTheDocument();
    expect(stageSelect(/ATB/)).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Accept it' }));
    expect(stageSelect(/ATB/)).toBeEnabled();
  });

  it('starts fresh when the demo replaces the plan, so a draft never lands in the wrong plan', async () => {
    renderPage(<Pipeline />, '/pipeline', input(), schedule());
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Add application' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await act(async () => {
      await app.current?.startDemo();
    });
    expect(app.current?.mode).toBe('demo');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('explains when there is no plan yet', async () => {
    renderPage(<Pipeline />, '/pipeline', null);
    expect(await screen.findByText('No plan yet')).toBeInTheDocument();
  });
});
