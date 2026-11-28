import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RemindersCard } from '../RemindersCard';
import { AppProvider } from '../../../lib/appState';
import { readPrefs } from '../../reminders/prefs';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const ui = () => (
  <AppProvider>
    <RemindersCard />
  </AppProvider>
);

describe('Reminders card', () => {
  it('remembers how early to remind, on this device', () => {
    render(ui());
    fireEvent.click(within(screen.getByRole('group', { name: 'Before a class' })).getByRole('button', { name: '1 hour' }));
    expect(readPrefs().leads.classMin).toBe(60);
    fireEvent.click(screen.getByRole('switch', { name: 'A day before a deadline' }));
    expect(readPrefs().leads.dueMin).toEqual([60]);
  });

  it('turns browser alerts on only when the browser allows them', async () => {
    const request = vi.fn().mockResolvedValue('denied');
    vi.stubGlobal('Notification', Object.assign(vi.fn(), { permission: 'default', requestPermission: request }));
    render(ui());
    fireEvent.click(screen.getByRole('switch', { name: 'Alerts in this browser' }));
    expect(await screen.findByText(/blocked for this site/)).toBeInTheDocument();
    expect(readPrefs().browser).toBe(false);
    vi.unstubAllGlobals();
  });
});
