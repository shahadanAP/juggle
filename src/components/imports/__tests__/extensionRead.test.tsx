import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Course, D2lSnapshot } from '../../../types';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/store', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../../lib/store')>()), track: vi.fn(async () => {}) }));
vi.mock('../../../lib/d2l/extension', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/d2l/extension')>()),
  getExtensionStatus: vi.fn(),
  askExtensionToRead: vi.fn(),
}));

import { askExtensionToRead, getExtensionStatus } from '../../../lib/d2l/extension';
import { D2lSource } from '../D2lSource';
import { ago } from '../d2lSnapshot';
import { resetExtensionStatusForTests } from '../useD2lExtension';

const course: Course = { id: 'c1', code: 'ABCD 511', name: 'Example', credits: 3, difficulty: 'normal', targetBand: 'B', classMeetings: [], deliverables: [] };
const SNAP: D2lSnapshot = {
  version: 1,
  host: 'd2l.example.ca',
  readAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  api: { lp: '1.47', le: '1.82' },
  courses: [{ orgUnitId: 101, code: 'X101', name: 'ABCD 511 L01 - (Fall 2026) - Example', start: null, end: null }],
  items: [
    { orgUnitId: 101, source: 'dropbox', id: 'dropbox:7', title: 'Assignment 1', due: '2027-01-14T06:59:00.000Z' },
    { orgUnitId: 101, source: 'quiz', id: 'quiz:3', title: 'Quiz 2', due: '2027-01-20T23:00:00.000Z' },
  ],
  skipped: [{ route: 'quizzes/101', status: 403 }],
};
const UA = navigator.userAgent;

function show() {
  const onRead = vi.fn();
  render(
    <D2lSource
      courses={[course]}
      tz="America/Edmonton"
      linkAvailable
      signedIn
      howTo="Where to find it"
      manual="Or type them in."
      fileLabel="Or open a file"
      fileHint="A .ics file"
      onRead={onRead}
    />,
  );
  return onRead;
}
function setUserAgent(ua: string) {
  Object.defineProperty(window.navigator, 'userAgent', { value: ua, configurable: true });
}

beforeEach(() => {
  resetExtensionStatusForTests();
  vi.mocked(getExtensionStatus).mockReset();
  vi.mocked(askExtensionToRead).mockReset();
});
afterEach(() => {
  cleanup();
  setUserAgent(UA);
});

describe('Read from D2L (the Chrome extension)', () => {
  it('without the extension, only desktop Chrome gets one quiet line about it', async () => {
    vi.mocked(getExtensionStatus).mockResolvedValue(null);
    show();
    await waitFor(() => expect(getExtensionStatus).toHaveBeenCalled());
    expect(screen.queryByText(/Juggle extension/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Read calendar' })).toBeInTheDocument();
    cleanup();

    setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36');
    show();
    expect(await screen.findByRole('link', { name: 'Download Juggle for D2L' }, { timeout: 5000 })).toHaveAttribute('href', '/downloads/juggle-for-d2l.zip');
    expect(screen.queryByRole('button', { name: 'Read from D2L' })).not.toBeInTheDocument();
  });

  it('installed but never read: offers to open D2L', async () => {
    vi.mocked(getExtensionStatus).mockResolvedValue({ version: '0.1.0', snapshot: null, error: null, reading: false, triedAt: null });
    show();
    expect(await screen.findByRole('button', { name: 'Open D2L and read' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText(/Open D2L once, signed in/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Read from D2L' })).not.toBeInTheDocument();
  });

  it('says why when D2L asked to sign in', async () => {
    vi.mocked(getExtensionStatus).mockResolvedValue({ version: '0.1.0', snapshot: null, error: 'signed-out', reading: false, triedAt: null });
    show();
    expect(await screen.findByText(/Sign in to D2L in this browser/, {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('read: shows when, what was skipped, and puts the due dates in the check table', async () => {
    vi.mocked(getExtensionStatus).mockResolvedValue({ version: '0.1.0', snapshot: SNAP, error: null, reading: false, triedAt: null });
    const onRead = show();
    expect(await screen.findByText('Last read 2 h ago · 1 course, 2 due dates.', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText(/didn.t let Juggle read some quizzes/)).toBeInTheDocument();
    // The link's button steps back so there's one main button.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Read calendar' }).className).not.toBe(screen.getByRole('button', { name: 'Read from D2L' }).className));

    fireEvent.click(screen.getByRole('button', { name: 'Read from D2L' }));
    expect(onRead).toHaveBeenCalledTimes(1);
    const [source, read] = onRead.mock.calls[0];
    expect(source).toBe('extension');
    expect(read.rows.map((r: { title: string; courseId: string }) => [r.title, r.courseId])).toEqual([
      ['Assignment 1', 'c1'],
      ['Quiz 2', 'c1'],
    ]);
  });

  it('"Read again now" waits for the fresh read, then opens it', async () => {
    const fresh = { ...SNAP, readAt: new Date().toISOString() };
    vi.mocked(getExtensionStatus)
      .mockResolvedValueOnce({ version: '0.1.0', snapshot: SNAP, error: null, reading: false, triedAt: null })
      .mockResolvedValueOnce({ version: '0.1.0', snapshot: SNAP, error: null, reading: true, triedAt: null })
      .mockResolvedValue({ version: '0.1.0', snapshot: fresh, error: null, reading: false, triedAt: null });
    vi.mocked(askExtensionToRead).mockResolvedValue(true);
    const onRead = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Read again now' }, { timeout: 5000 }));
    expect(await screen.findByText(/Reading D2L in another tab/, {}, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => expect(onRead).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(askExtensionToRead).toHaveBeenCalledTimes(1);
  });

  it('stops waiting as soon as a fresh read fails, and says why', async () => {
    vi.mocked(getExtensionStatus)
      .mockResolvedValueOnce({ version: '0.1.0', snapshot: SNAP, error: null, reading: false, triedAt: null })
      .mockResolvedValue({ version: '0.1.0', snapshot: SNAP, error: 'signed-out', reading: false, triedAt: Date.now() + 60_000 });
    vi.mocked(askExtensionToRead).mockResolvedValue(true);
    const onRead = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Read again now' }, { timeout: 5000 }));
    expect(await screen.findByText(/Sign in to D2L in this browser/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByText(/didn't finish in time/)).not.toBeInTheDocument();
    expect(onRead).not.toHaveBeenCalled();
  });

  it('assignments already handed in on D2L start unticked, with a note', async () => {
    const handed = { ...SNAP, items: SNAP.items.map((i) => (i.id === 'dropbox:7' ? { ...i, submittedAt: '2027-01-10T20:00:00.000Z' } : i)) };
    vi.mocked(getExtensionStatus).mockResolvedValue({ version: '0.2.1', snapshot: handed, error: null, reading: false, triedAt: null });
    const onRead = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Read from D2L' }, { timeout: 5000 }));
    const rows = onRead.mock.calls[0][1].rows as { title: string; include: boolean; note: string | null }[];
    expect(rows.find((r) => r.title === 'Assignment 1')).toMatchObject({ include: false, note: 'Already handed in on D2L.' });
    expect(rows.find((r) => r.title === 'Quiz 2')).toMatchObject({ include: true });
  });

  it('a read with nothing due says so instead of an empty table', async () => {
    vi.mocked(getExtensionStatus).mockResolvedValue({ version: '0.1.0', snapshot: { ...SNAP, items: [], skipped: [] }, error: null, reading: false, triedAt: null });
    const onRead = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Read from D2L' }, { timeout: 5000 }));
    expect(screen.getByText('D2L had no due dates for your courses')).toBeInTheDocument();
    expect(onRead).not.toHaveBeenCalled();
  });
});

describe('ago', () => {
  it('reads like a person would say it', () => {
    const now = Date.parse('2026-11-28T18:00:00Z');
    expect(ago('2026-11-28T17:59:50Z', now)).toBe('just now');
    expect(ago('2026-11-28T17:15:00Z', now)).toBe('45 min ago');
    expect(ago('2026-11-28T15:00:00Z', now)).toBe('3 h ago');
    expect(ago('2026-11-27T12:00:00Z', now)).toBe('1 day ago');
    expect(ago('2026-11-25T18:00:00Z', now)).toBe('3 days ago');
  });
});
