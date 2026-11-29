import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));

import { renderWithPlan, testInput, testSchedule } from '../../week/__tests__/weekFixture';
import { AccountButton, AccountSection } from '../AccountMenu';
import { NavLinks } from '../NavLinks';

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe('Sidebar', () => {
  it('shows the Plan, Recruiting and work, Progress, and Account groups', async () => {
    renderWithPlan(<NavLinks variant="sidebar" />, testInput(), testSchedule(), '/');
    expect(await screen.findByRole('link', { name: 'Today' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Plan' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Recruiting and work' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Progress' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Account' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'What if' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
  });

  it('shows the complete destination list in the menu', async () => {
    renderWithPlan(<NavLinks variant="menu" />, testInput(), testSchedule(), '/');
    await screen.findByRole('link', { name: /^Courses/ });
    for (const name of [/^Settings/, /^Pricing/, /^Privacy/, /^Today/]) expect(screen.getByRole('link', { name })).toBeInTheDocument();
  });

  it('leaves out what the phone tab bar already shows', async () => {
    renderWithPlan(<NavLinks variant="menu" skipTabs />, testInput(), testSchedule(), '/');
    await screen.findByRole('link', { name: /^Courses/ });
    expect(screen.queryByRole('link', { name: /^Home/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Today/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Applications/ })).not.toBeInTheDocument();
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
