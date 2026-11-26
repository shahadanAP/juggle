import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { Banner, Button, ErrorState, LoadingState, ProgressSteps, Select, StatusBadge, TextInput, Toggle } from '..';

describe('StatusBadge', () => {
  it('always shows a word with the colour', () => {
    render(
      <>
        <StatusBadge status="green" />
        <StatusBadge status="amber" />
        <StatusBadge status="red" />
      </>,
    );
    expect(screen.getByText('On track')).toBeInTheDocument();
    expect(screen.getByText('Tight')).toBeInTheDocument();
    expect(screen.getByText('Overloaded')).toBeInTheDocument();
    const red = screen.getByText('Overloaded').closest('[data-status]')!;
    expect(red).toHaveAttribute('data-status', 'red');
    expect(red.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('Button', () => {
  it('disables and marks busy while loading', () => {
    const onClick = vi.fn();
    render(
      <Button loading loadingText="Saving…" onClick={onClick}>
        Save
      </Button>,
    );
    const btn = screen.getByRole('button', { name: 'Saving…' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn).toHaveAttribute('type', 'button');
  });
});

describe('form fields', () => {
  it('TextInput links label, hint and error', () => {
    render(<TextInput label="Weight (%)" hint="0 to 100" error="Weights add up to 85%." defaultValue="30" />);
    const input = screen.getByLabelText('Weight (%)');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('0 to 100 Weights add up to 85%.');
  });

  it('Select renders labelled options', () => {
    render(<Select label="Difficulty" options={[{ value: 'easy', label: 'Easy' }, { value: 'hard', label: 'Hard' }]} defaultValue="hard" />);
    expect(screen.getByLabelText('Difficulty')).toHaveValue('hard');
  });

  it('Toggle is a labelled switch', () => {
    const onChange = vi.fn();
    render(<Toggle label="International student" description="Planning aid, not legal advice." checked={false} onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: /International student/ });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('states and progress', () => {
  it('LoadingState announces, ErrorState offers retry, Banner error is an alert', () => {
    const retry = vi.fn();
    render(
      <MemoryRouter>
        <LoadingState label="Loading your week…" />
        <ErrorState message="Network down" onRetry={retry} />
        <Banner tone="error">Couldn&apos;t save.</Banner>
      </MemoryRouter>,
    );
    expect(screen.getByText('Loading your week…')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
    expect(screen.getAllByRole('alert')).toHaveLength(2);
  });

  it('ProgressSteps shows the current step', () => {
    render(<ProgressSteps steps={['Goals', 'Courses', 'Work', 'Life', 'Recruiting']} current={1} />);
    expect(screen.getByText('Step 2 of 5')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
  });
});
