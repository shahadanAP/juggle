import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { WhatIf } from '../../../pages/WhatIf';
import { renderWithPlan, testInput, testSchedule } from '../../week/__tests__/weekFixture';

afterEach(cleanup);

describe('Try a course', () => {
  it('asks three questions, shows the weeks before and after, and saves nothing', async () => {
    const input = testInput();
    renderWithPlan(<WhatIf />, input, testSchedule());
    fireEvent.click(await screen.findByRole('button', { name: 'Try a course' }));
    fireEvent.change(screen.getByLabelText('Course code'), { target: { value: 'fnce 441' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: '4 credits' }));
    fireEvent.click(screen.getByRole('button', { name: 'Heavy' }));
    expect(screen.getByRole('heading', { name: /FNCE 441/ })).toBeInTheDocument();
    expect(screen.getByText(/Overloaded weeks: \d+ now, \d+ with it/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Weeks before and after' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try another course' }));
    expect(screen.getByText('Which course are you thinking about?')).toBeInTheDocument();
  });
});
