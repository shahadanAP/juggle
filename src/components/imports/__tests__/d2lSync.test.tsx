import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Course } from '../../../types';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/store', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../../lib/store')>()), track: vi.fn(async () => {}) }));
vi.mock('../../../lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../../lib/api')>()), importIcs: vi.fn() }));

import { ApiError, importIcs } from '../../../lib/api';
import { exportLocal } from '../../../lib/localData';
import { D2lSource } from '../D2lSource';

const LINK = 'https://d2l.example.ca/calendar/feed.ics?token=abc123';
const course: Course = { id: 'c1', code: 'ABCD 511', name: 'Example', credits: 3, difficulty: 'normal', targetBand: 'B', classMeetings: [], deliverables: [] };
const EVENTS = [{ uid: 'e1', title: 'Quiz 1 - Due', start: '2026-12-01T20:00:00Z', end: '2026-12-01T20:00:00Z', location: 'ABCD 511 L01 - Example' }];

function show(scope: string | null) {
  const onRead = vi.fn();
  const view = render(
    <D2lSource
      courses={[course]}
      tz="America/Edmonton"
      linkAvailable
      signedIn={scope !== null}
      rememberScope={scope}
      howTo="Where to find it"
      manual="Or type them in."
      fileLabel="Or open a file"
      fileHint="A .ics file"
      onRead={onRead}
    />,
  );
  return { onRead, ...view };
}
const link = () => screen.getByLabelText('D2L calendar link');

beforeEach(() => {
  localStorage.clear();
  vi.mocked(importIcs).mockReset();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('Sync D2L', () => {
  it('keeps nothing unless asked, and only offers it to a signed-in account', async () => {
    vi.mocked(importIcs).mockResolvedValue(EVENTS);
    const signedOut = show(null);
    expect(screen.queryByRole('switch', { name: /Remember this link/ })).not.toBeInTheDocument();
    signedOut.unmount();

    const { onRead } = show('u1');
    fireEvent.change(link(), { target: { value: LINK } });
    fireEvent.click(screen.getByRole('button', { name: 'Read calendar' }));
    await waitFor(() => expect(onRead).toHaveBeenCalledTimes(1));
    expect(localStorage.length).toBe(0);
  });

  it('remembers a link that worked, then syncs in one tap and can forget it', async () => {
    vi.mocked(importIcs).mockResolvedValue(EVENTS);
    const first = show('u1');
    fireEvent.change(link(), { target: { value: LINK } });
    fireEvent.click(screen.getByRole('switch', { name: /Remember this link/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Read calendar' }));
    await waitFor(() => expect(first.onRead).toHaveBeenCalledTimes(1));
    expect(localStorage.getItem('juggle:u1:secret:d2lFeedUrl')).toBe(JSON.stringify(LINK));
    first.unmount();

    // Another visit: no field to fill, just Sync.
    const { onRead } = show('u1');
    expect(screen.queryByLabelText('D2L calendar link')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sync D2L' }));
    await waitFor(() => expect(onRead).toHaveBeenCalledTimes(1));
    expect(vi.mocked(importIcs).mock.calls[1][0]).toBe(LINK);
    expect(onRead.mock.calls[0][1].rows).toHaveLength(1); // it is read as a table to check, never saved

    fireEvent.click(screen.getByRole('button', { name: 'Forget my link' }));
    expect(link()).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
  });

  it("doesn't remember a link that failed, keeps it per account and out of the export", async () => {
    vi.mocked(importIcs).mockRejectedValueOnce(new ApiError('x', { code: 'network', endpoint: '/api/integrations/ics-import' }));
    show('u1');
    fireEvent.change(link(), { target: { value: LINK } });
    fireEvent.click(screen.getByRole('switch', { name: /Remember this link/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Read calendar' }));
    expect(await screen.findByText("Juggle couldn't open that calendar")).toBeInTheDocument();
    expect(localStorage.length).toBe(0);

    localStorage.setItem('juggle:u1:secret:d2lFeedUrl', JSON.stringify(LINK));
    expect(exportLocal('u1')).toEqual({});
    cleanup();
    show('u2');
    expect(screen.queryByRole('button', { name: 'Sync D2L' })).not.toBeInTheDocument();
    expect(link()).toBeInTheDocument();
  });
});
