import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));

import { renderWithPlan, testInput, testSchedule } from '../../week/__tests__/weekFixture';
import { AccountButton, AccountSection } from '../AccountMenu';
import { NavLinks } from '../NavLinks';

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe('Sidebar', () => {
  it('shows five main places and folds the rest under More, remembering the choice', async () => {
    renderWithPlan(<NavLinks variant="sidebar" />, testInput(), testSchedule(), '/');
    const main = await screen.findByRole('list', { name: 'Main' });
    expect([...main.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['Home', 'This week', 'Crunch Radar', 'Applications', 'Grades']);
    expect(screen.queryByRole('link', { name: 'What if' })).not.toBeInTheDocument();
    const more = screen.getByRole('button', { name: 'More' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(screen.getByRole('link', { name: 'What if' })).toBeInTheDocument();
    expect(localStorage.getItem('juggle:nav-more')).toBe('open');
  });

  it('opens More by itself on one of its screens', async () => {
    renderWithPlan(<NavLinks variant="sidebar" />, testInput(), testSchedule(), '/review');
    expect(await screen.findByRole('link', { name: 'Weekly review' })).toHaveAttribute('aria-current', 'page');
  });

  it('never lists the account pages or Today', async () => {
    renderWithPlan(<NavLinks variant="menu" />, testInput(), testSchedule(), '/');
    await screen.findByRole('link', { name: /^Grades/ });
    for (const name of [/^Settings/, /^Pricing/, /^Privacy/, /^Today/]) expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
  });

  it('leaves out what the phone tab bar already shows', async () => {
    renderWithPlan(<NavLinks variant="menu" skipTabs />, testInput(), testSchedule(), '/');
    await screen.findByRole('link', { name: /^Grades/ });
    expect(screen.queryByRole('link', { name: /^Home/ })).not.toBeInTheDocument();
  });
});

describe('Account menu', () => {
  it('opens from the account to Settings, Pricing and Privacy, and closes on Escape', async () => {
    renderWithPlan(<AccountButton />, testInput(), testSchedule(), '/');
    const button = await screen.findByRole('button', { name: /account menu/ });
    expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    for (const name of ['Settings', 'Pricing', 'Privacy']) expect(screen.getByRole('link', { name })).toBeInTheDocument();
    // Not signed in here: nothing to sign out of.
    expect(screen.getAllByText('Not signed in').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Sign out|Exit demo/ })).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('opens in place in the phone menu', async () => {
    const onPick = vi.fn();
    renderWithPlan(<AccountSection onPick={onPick} />, testInput(), testSchedule(), '/');
    fireEvent.click(await screen.findByRole('button', { expanded: false }));
    fireEvent.click(screen.getByRole('link', { name: 'Privacy' }));
    expect(onPick).toHaveBeenCalled();
  });
});
