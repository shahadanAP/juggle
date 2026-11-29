import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../lib/appState', () => ({ useApp: vi.fn() }));
vi.mock('../../lib/api', async (importActual) => ({
  ...(await importActual<typeof import('../../lib/api')>()),
  recordUpgradeIntent: vi.fn(),
  startCheckout: vi.fn(),
  getCohortStats: vi.fn(),
  getBuddyView: vi.fn(),
}));
vi.mock('../../components/settings/links', async (importActual) => ({
  ...(await importActual<typeof import('../../components/settings/links')>()),
  leaveTo: vi.fn(),
}));

import { leaveTo } from '../../components/settings/links';
import { Markdown } from '../../components/privacy/Markdown';
import { safeHref, splitTitle } from '../../components/privacy/markdownText';
import * as api from '../../lib/api';
import { newUserState } from '../../lib/appReducer';
import { useApp } from '../../lib/appState';
import { priyaPreviewInput } from '../../lib/__preview__/fixture';
import type { UserState } from '../../types';
import { Buddy } from '../Buddy';
import { Cohort } from '../Cohort';
import { Pricing } from '../Pricing';
import { Privacy } from '../Privacy';

const m = vi.mocked(api);
let state: UserState | null;
const updateState = vi.fn((fn: (s: UserState) => UserState) => {
  if (state) state = fn(state);
});

function setApp(mode: 'anonymous' | 'demo' | 'signedIn') {
  vi.mocked(useApp).mockImplementation(
    () => ({ ready: true, mode, user: mode === 'signedIn' ? { id: 'u1' } : null, state, updateState, exitDemo: vi.fn() }) as never,
  );
}

function go(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/cohort/:id" element={<Cohort />} />
        <Route path="/buddy/:token" element={<Buddy />} />
        <Route path="/privacy" element={<Privacy />} />
      </Routes>
    </MemoryRouter>,
  );
}

const err = (code: api.ApiErrorCode, status = 400) => new api.ApiError('Plain message.', { code, status, endpoint: 'e' });

beforeEach(() => {
  state = newUserState(priyaPreviewInput());
  setApp('signedIn');
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('/pricing', () => {
  it('records intent once and stays on the pilot by default', async () => {
    m.recordUpgradeIntent.mockResolvedValueOnce({ upgradeIntentAt: '2026-11-23T10:00:00Z' });
    go('/pricing');
    const button = screen.getByRole('button', { name: "Tell us you'd pay for Pro" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByText(/your interest is recorded/)).toBeInTheDocument();
    expect(m.recordUpgradeIntent).toHaveBeenCalledTimes(1);
    expect(state?.upgradeIntentAt).toBe('2026-11-23T10:00:00Z');
    expect(m.startCheckout).not.toHaveBeenCalled();
    expect(screen.getByText('Test payments only')).toBeInTheDocument();
  });

  it('goes to Stripe only when the response says so, and only to checkout.stripe.com', async () => {
    m.recordUpgradeIntent.mockResolvedValue({ upgradeIntentAt: '2026-11-23T10:00:00Z', pilotUnlock: false });
    m.startCheckout.mockResolvedValueOnce({ url: 'https://evil.test/' });
    go('/pricing');
    fireEvent.click(screen.getByRole('radio', { name: 'CA$5.99 a month' }));
    fireEvent.click(screen.getByRole('button', { name: "Tell us you'd pay for Pro" }));
    expect(await screen.findByRole('alert')).toHaveTextContent("didn't open it");
    expect(leaveTo).not.toHaveBeenCalled();
    expect(m.startCheckout.mock.calls[0][0]).toBe('monthly');
    m.startCheckout.mockResolvedValueOnce({ url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test_1'));
  });

  it('does not record anything when the call fails', async () => {
    m.recordUpgradeIntent.mockRejectedValueOnce(err('server', 500));
    go('/pricing');
    fireEvent.click(screen.getByRole('button', { name: "Tell us you'd pay for Pro" }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(state?.upgradeIntentAt).toBeNull();
  });

  it.each(['anonymous', 'demo'] as const)('%s: explains and records nothing', (mode) => {
    setApp(mode);
    go('/pricing');
    expect(screen.queryByRole('button', { name: /Upgrade/ })).not.toBeInTheDocument();
    expect(screen.getByText(mode === 'demo' ? /off in the demo/ : /Sign in to tell us you'd pay for it later/)).toBeInTheDocument();
    expect(m.recordUpgradeIntent).not.toHaveBeenCalled();
  });
});

describe('/cohort/:id', () => {
  it('shows totals for 10 or more', async () => {
    m.getCohortStats.mockResolvedValueOnce({ cohortId: 'c1', members: 14, onTrackPct: 71.4, crunchWeeks: ['2026-11-23'] });
    go('/cohort/c1');
    expect(await screen.findByText('14')).toBeInTheDocument();
    expect(screen.getByText('71%')).toBeInTheDocument();
    expect(screen.getByText('Nov 23 – 29')).toBeInTheDocument();
  });

  it.each([
    { cohortId: 'c1', members: 7, onTrackPct: 43, crunchWeeks: ['2026-11-23'] },
    { cohortId: 'c1', members: 12, onTrackPct: null, crunchWeeks: ['2026-11-23'] },
  ])('never shows other numbers below the threshold (%o)', async (body) => {
    m.getCohortStats.mockResolvedValueOnce(body);
    const { container } = go('/cohort/c1');
    expect(await screen.findByText('Not enough students yet (need 10)')).toBeInTheDocument();
    expect((container.textContent ?? '').replace('need 10', '')).not.toMatch(/\d/);
  });

  it('forbidden and not found', async () => {
    m.getCohortStats.mockRejectedValueOnce(err('forbidden', 403));
    go('/cohort/c1');
    expect(await screen.findByText("This group isn't yours")).toBeInTheDocument();
    cleanup();
    m.getCohortStats.mockRejectedValueOnce(err('not_found', 404));
    go('/cohort/c1');
    expect(await screen.findByText('Group not found')).toBeInTheDocument();
  });

  it.each(['anonymous', 'demo'] as const)('%s: loads nothing', (mode) => {
    setApp(mode);
    go('/cohort/c1');
    expect(m.getCohortStats).not.toHaveBeenCalled();
  });
});

describe('/buddy/:token', () => {
  it('shows only name, week and percent, with no account', async () => {
    setApp('anonymous');
    m.getBuddyView.mockResolvedValueOnce({
      displayName: 'Priya',
      weekStart: '2026-11-23',
      completionPct: 62.4,
      email: 'private@example.com',
      courses: ['FNCE 341'],
    } as never);
    const { container } = go('/buddy/tok');
    expect(await screen.findByRole('heading', { name: 'Priya' })).toBeInTheDocument();
    expect(container.textContent).toContain('Nov 23 – 29');
    expect(container.textContent).toContain('62%');
    expect(container.textContent).not.toMatch(/private|FNCE/);
  });

  it('explains a revoked link, and aborts on unmount', async () => {
    m.getBuddyView.mockRejectedValueOnce(err('not_found', 404));
    const view = go('/buddy/tok');
    expect(await screen.findByText("This link isn't active")).toBeInTheDocument();
    view.unmount();
    expect(m.getBuddyView.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it('retries after an error', async () => {
    m.getBuddyView.mockRejectedValue(err('network'));
    go('/buddy/tok');
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(m.getBuddyView).toHaveBeenCalledTimes(2));
  });
});

describe('/privacy', () => {
  it('has one h1 and real content', () => {
    go('/privacy');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(document.body.textContent).toMatch(/store/i);
  });

  it('renders markdown safely', () => {
    const { container } = render(
      <MemoryRouter>
        <Markdown
          source={
            '## What **we** store\n\nHello <img src=x onerror=alert(1)> and `code`.\n\n- one\n  more\n- [bad](javascript:alert(1))\n- [good](https://x.test/a) and [in](/settings)\n\n1. first\n2. second\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n> quote\n\n---\n'
          }
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'What we store' })).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByRole('link', { name: 'bad' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'good' })).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: 'in' })).toHaveAttribute('href', '/settings');
    expect(screen.getByText('one more')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'B' })).toBeInTheDocument();
    expect(container.querySelector('ol')?.children).toHaveLength(2);
  });

  it('splits the title and allows only safe links', () => {
    expect(splitTitle('<!-- note -->\n# Privacy at Juggle\n\nText')).toEqual({ title: 'Privacy at Juggle', body: 'Text' });
    for (const bad of ['javascript:1', 'data:text/html,x', '//evil.test', '/\\evil', 'http://x.test']) expect(safeHref(bad)).toBeNull();
    expect(safeHref('mailto:a@b.ca')).toBe('mailto:a@b.ca');
  });
});
