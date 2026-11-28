import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useApp } from '../../../lib/appState';
import { renderWithPlan, testInput } from '../../week/__tests__/weekFixture';
import { MeetScreen } from '../MeetScreen';
import type { ReactNode } from 'react';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Screen(): ReactNode {
  const { state } = useApp();
  return state ? <MeetScreen state={state} /> : null;
}

describe('Find a time to meet', () => {
  it('adds a teammate who does not use Juggle by tapping their free hours, and lists the shared times', async () => {
    vi.setSystemTime(new Date('2026-10-20T15:00:00Z'));
    renderWithPlan(<Screen />, testInput(), null);
    fireEvent.click(await screen.findByRole('button', { name: /Find a time for the group/ }));
    expect(screen.queryByLabelText(/code/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Enter their free times' }));
    fireEvent.change(screen.getByLabelText('Their name'), { target: { value: 'Jo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add them' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Tap at least one hour');
    // free all of Friday 10 am to 1 pm
    for (const hour of ['10 am', '11 am', '12 pm']) fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Friday \\d+, ${hour}: not free$`) }));
    fireEvent.click(screen.getByRole('button', { name: 'Add them' }));
    expect(screen.getByRole('list', { name: 'People in the group' })).toHaveTextContent('Jo');
    expect(screen.getByRole('list', { name: 'Times that work' })).toHaveTextContent(/Friday/);
    expect(screen.getByRole('button', { name: 'Download times as PDF' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Jo' }));
    expect(screen.getByText('Add at least one teammate')).toBeInTheDocument();
  });

  it('refuses a PDF that Juggle did not make, and offers the PDF to share', async () => {
    renderWithPlan(<Screen />, testInput(), null);
    fireEvent.click(await screen.findByRole('button', { name: /Find a time for the group/ }));
    const file = new File([new Uint8Array([37, 80, 68, 70])], 'x.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'arrayBuffer', { value: () => Promise.resolve(new Uint8Array([37, 80, 68, 70]).buffer) });
    fireEvent.change(screen.getByLabelText('Upload a Juggle PDF'), { target: { files: [file] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('wasn’t made by Juggle');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: /Share my free times/ }));
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy code' })).not.toBeInTheDocument();
  });
});
