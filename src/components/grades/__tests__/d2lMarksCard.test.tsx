import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { D2lSnapshot, PlannerInput } from '../../../types';

const h = vi.hoisted(() => ({ mode: 'signedIn', update: (_fn: unknown) => {} }));
vi.mock('../../../lib/appState', () => ({ useApp: () => ({ mode: h.mode, user: { id: 'u1' }, updateInput: h.update }) }));
vi.mock('../../../lib/store', () => ({ track: vi.fn() }));
vi.mock('../../../lib/d2l/extension', async (original) => ({
  ...(await original<typeof import('../../../lib/d2l/extension')>()),
  getExtensionStatus: vi.fn(),
  askExtensionToRead: vi.fn(),
  setExtensionMarks: vi.fn(),
}));

import { askExtensionToRead, getExtensionStatus, setExtensionMarks, type ExtensionStatus } from '../../../lib/d2l/extension';
import { testInput } from '../../week/__tests__/weekFixture';
import { resetExtensionStatusForTests } from '../../imports/useD2lExtension';
import { D2lMarks } from '../D2lMarks';

const base = testInput();
const course = {
  ...base.courses[0],
  id: 'c1',
  code: 'FNCE 341',
  deliverables: [{ id: 'q1', courseId: 'c1', title: 'Quiz 1', type: 'quiz' as const, due: '2026-10-01T05:59:00Z', weightPct: 10, status: 'scheduled' as const }],
};
const SNAP: D2lSnapshot = {
  version: 1,
  host: 'd2l.example.ca',
  readAt: new Date().toISOString(),
  api: { lp: '1', le: '1' },
  courses: [{ orgUnitId: 101, code: 'X', name: 'FNCE 341 L01 - (Fall 2026) - Corporate Finance', start: null, end: null }],
  items: [],
  grades: [
    { orgUnitId: 101, gradeObjectId: 1, name: 'Quiz 1', pointsNumerator: 8, pointsDenominator: 10, weight: null },
    { orgUnitId: 101, gradeObjectId: 2, name: 'Mystery', pointsNumerator: 5, pointsDenominator: 10, weight: null },
  ],
  skipped: [],
};
const status = (extra: Partial<ExtensionStatus> = {}): ExtensionStatus => ({ version: '0.4.0', snapshot: SNAP, error: null, reading: false, triedAt: null, marks: true, ...extra });
let latest: PlannerInput;

function Host() {
  const [input, setInput] = useState<PlannerInput>({ ...base, courses: [course], grades: [] });
  h.update = (fn) => setInput(fn as (i: PlannerInput) => PlannerInput);
  latest = input;
  return <D2lMarks input={input} paused={false} />;
}

beforeEach(() => {
  h.mode = 'signedIn';
  localStorage.clear();
  resetExtensionStatusForTests();
  vi.mocked(getExtensionStatus).mockReset();
  vi.mocked(setExtensionMarks).mockReset();
  vi.mocked(askExtensionToRead).mockReset();
});
afterEach(cleanup);

describe('marks from D2L on Courses', () => {
  it('shows nothing in the demo', async () => {
    h.mode = 'demo';
    vi.mocked(getExtensionStatus).mockResolvedValue(status());
    const { container } = render(<Host />);
    await waitFor(() => expect(getExtensionStatus).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('asks an older extension to be updated', async () => {
    vi.mocked(getExtensionStatus).mockResolvedValue(status({ version: '0.3.0', marks: undefined }));
    render(<Host />);
    expect(await screen.findByRole('link', { name: 'Download the update' })).toHaveAttribute('href', '/downloads/juggle-for-d2l.zip');
  });

  it('is off until turned on, then reads and opens the check', async () => {
    const off = status({ marks: false, snapshot: { ...SNAP, readAt: '2026-11-01T00:00:00Z', grades: undefined } });
    vi.mocked(getExtensionStatus).mockResolvedValueOnce(off).mockResolvedValueOnce({ ...off, marks: true }).mockResolvedValue(status());
    vi.mocked(setExtensionMarks).mockResolvedValue(true);
    vi.mocked(askExtensionToRead).mockResolvedValue(true);
    render(<Host />);
    expect(setExtensionMarks).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on and read' }));
    expect(await screen.findByText('Quiz 1', { selector: 'span' }, { timeout: 5000 })).toBeInTheDocument();
    expect(setExtensionMarks).toHaveBeenCalledWith(true);
    expect(askExtensionToRead).toHaveBeenCalledTimes(1);
    expect(latest.grades).toEqual([]);
  });

  it('saves only what is ticked, can be undone, and doesn’t offer the rest as new again', async () => {
    vi.mocked(getExtensionStatus).mockResolvedValue(status());
    render(<Host />);
    expect(await screen.findByText(/^2 new marks from D2L/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.getByRole('checkbox', { name: /Quiz 1/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Mystery/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 mark' }));
    expect(latest.grades).toEqual([{ deliverableId: 'q1', scorePct: 80 }]);
    expect(screen.getByText('Saved 1 mark from D2L.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(latest.grades).toEqual([]);
    expect(screen.getByText(/^1 new mark from D2L/)).toBeInTheDocument(); // the one undone, not "Mystery"
  });
});
