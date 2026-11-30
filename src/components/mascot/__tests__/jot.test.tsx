import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JotLauncher } from '../JotLauncher';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('Jot in the corner', () => {
  it('introduces itself once, and opens the chat', () => {
    const onOpen = vi.fn();
    render(<JotLauncher label="Open chat" onOpen={onOpen} />);
    expect(screen.getByText("Hi, I'm Jot!")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Say hi' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    cleanup();
    render(<JotLauncher label="Open chat" onOpen={onOpen} nudge="Something taking your time?" />);
    expect(screen.queryByText("Hi, I'm Jot!")).not.toBeInTheDocument();
    expect(screen.getByText('Something taking your time?')).toBeInTheDocument();
  });

  it('gets out of the way when the student does something else', () => {
    render(<JotLauncher label="Open chat" onOpen={vi.fn()} />);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByText("Hi, I'm Jot!")).not.toBeInTheDocument();
  });

  it('can be told hello is enough without opening the chat', () => {
    const onOpen = vi.fn();
    render(<JotLauncher label="Open chat" onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: "Close Jot's hello" }));
    expect(screen.queryByText("Hi, I'm Jot!")).not.toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Open chat' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
