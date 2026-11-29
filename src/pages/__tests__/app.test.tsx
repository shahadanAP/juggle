import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// A build without Supabase: sign-in is off, the demo still works.
vi.mock('../../lib/supabase', () => ({ supabase: null }));

import App from '../../App';

// jsdom has no layout, so scrolling is a no-op here.
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

describe('App (no Supabase)', () => {
  it('shows the landing page, explains sign-in is unavailable, and runs the demo in memory', async () => {
    window.history.pushState({}, '', '/');
    render(<App />);

    expect(await screen.findByRole('heading', { level: 1, name: /overloaded weeks/ })).toBeInTheDocument();
    expect(screen.getByText(/Sign-in isn.t available in this build/)).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();

    // The hero and the closing band both offer the demo; use the first one.
    fireEvent.click(screen.getAllByRole('button', { name: 'Try the demo' })[0]);

    expect(await screen.findByText('Demo data.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: /^Today, / })).toBeInTheDocument();
    const navs = screen.getAllByRole('navigation', { name: 'Main' });
    expect(within(navs[0]).getByRole('link', { name: 'Calendar' })).toBeInTheDocument();
    expect(within(navs[1]).getByRole('link', { name: 'Today' })).toBeInTheDocument();
    // The sidebar keeps the student's design: all destinations grouped by purpose.
    expect(within(navs[0]).getByRole('link', { name: 'Weekly review' })).toBeInTheDocument();
    // Settings, Pricing and Privacy live behind the account button, not in the sidebar list.
    expect(within(navs[0]).queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
    // The radar has its own screen.
    fireEvent.click(within(navs[0]).getByRole('link', { name: /Radar/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your semester, week by week' })).toBeInTheDocument();

    fireEvent.click(within(navs[0]).getByRole('link', { name: 'Home' }));

    // The sidebar (desktop) and the demo note (phones) both offer it.
    fireEvent.click(screen.getAllByRole('button', { name: 'Exit demo' })[0]);
    expect(await screen.findByRole('heading', { level: 1, name: /overloaded weeks/ })).toBeInTheDocument();
  });

  it('settings without a plan explains there is nothing to export', async () => {
    window.history.pushState({}, '', '/settings');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled();
    expect(screen.getByText(/Nothing to export yet/)).toBeInTheDocument();
  });
});
