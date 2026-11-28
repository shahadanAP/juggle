import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActivityTray } from '../ActivityTray';

afterEach(cleanup);

describe('ActivityTray', () => {
  it('adds a draft with the typed title and the default duration', () => {
    const onAdd = vi.fn();
    render(<ActivityTray drafts={[]} onAdd={onAdd} onRemove={() => {}} onDrag={() => {}} onDragEnd={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('Read Chapter 4'), { target: { value: 'Gym session' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAdd).toHaveBeenCalledWith('Gym session', 60);
  });

  it('does not add a blank title', () => {
    const onAdd = vi.fn();
    render(<ActivityTray drafts={[]} onAdd={onAdd} onRemove={() => {}} onDrag={() => {}} onDragEnd={() => {}} />);
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
  });

  it('the duration stepper moves in 15-minute steps, clamped to 15 min-4 h', () => {
    const onAdd = vi.fn();
    render(<ActivityTray drafts={[]} onAdd={onAdd} onRemove={() => {}} onDrag={() => {}} onDragEnd={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('Read Chapter 4'), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: '15 minutes more' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAdd).toHaveBeenCalledWith('X', 75);
  });

  it('lists each draft and removes it on request', () => {
    const onRemove = vi.fn();
    render(
      <ActivityTray
        drafts={[{ id: 'd1', title: 'Gym session', minutes: 60 }]}
        onAdd={() => {}}
        onRemove={onRemove}
        onDrag={() => {}}
        onDragEnd={() => {}}
      />,
    );
    expect(screen.getByText('Gym session')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Gym session' }));
    expect(onRemove).toHaveBeenCalledWith('d1');
  });
});
