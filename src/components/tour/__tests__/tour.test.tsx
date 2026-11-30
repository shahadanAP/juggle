import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DESTINATIONS } from '../../../lib/nav';
import { JotTour } from '../JotTour';
import { TOUR_STOPS, TOUR_TEXT } from '../tourStops';
import { beginTour, endTour, startTour, tourStep } from '../tourStore';

const app: { mode: string; user: { id: string; created_at?: string }; hasPlan: boolean } = { mode: 'signedIn', user: { id: 'u1' }, hasPlan: true };
vi.mock('../../../lib/appState', () => ({ useApp: () => app }));

const Where = () => <p data-testid="path">{useLocation().pathname}</p>;
const show = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <JotTour />
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  endTour('other');
  app.hasPlan = true;
  app.user = { id: 'u1' };
});
afterEach(cleanup);

describe("Jot's tour", () => {
  it('has something to say about every section', () => {
    expect(TOUR_STOPS.map((s) => s.to).sort()).toEqual(DESTINATIONS.filter((d) => d.group !== 'account').map((d) => d.to).sort());
    expect(Object.keys(TOUR_TEXT)).toHaveLength(TOUR_STOPS.length);
  });

  it('waits until setup is done, then introduces Jot', () => {
    show();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => beginTour('u1'));
    expect(screen.getByRole('dialog', { name: "Hi, I'm Jot!" })).toBeInTheDocument();
  });

  it('goes through every section and ends with Jot', () => {
    startTour('u1');
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Show me around' }));
    for (const [i, stop] of TOUR_STOPS.entries()) {
      // Home is already open; the others are opened by the student.
      if (i > 0) {
        expect(screen.getByRole('dialog', { name: `Click ${stop.label}` })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: `Open ${stop.label}` }));
      }
      expect(screen.getByText(stop.say)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: i === TOUR_STOPS.length - 1 ? 'Finish' : 'Next' }));
    }
    expect(screen.getByTestId('path')).toHaveTextContent('/');
    fireEvent.click(screen.getByRole('button', { name: 'Start using Juggle' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('can be skipped, with the button or Escape, and stays skipped', () => {
    startTour('u1');
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Skip the tour' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => beginTour('u1'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => startTour('u1'));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('starts for a new account that never had it, once, and leaves older accounts alone', () => {
    app.user = { id: 'u1', created_at: '2026-01-01T00:00:00Z' };
    show();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    cleanup();
    app.user = { id: 'u3', created_at: new Date().toISOString() };
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Skip the tour' }));
    cleanup();
    show();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('goes back a section', () => {
    startTour('u1');
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Show me around' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText(TOUR_TEXT['/'].say)).toBeInTheDocument();
  });

  it('carries on after a reload, for that account only', () => {
    startTour('u1');
    expect(tourStep('u2')).toBeNull();
    expect(tourStep('u1')).toBe(-1);
    app.hasPlan = false;
    show();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
