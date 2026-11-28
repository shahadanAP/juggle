import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/appState', () => ({ useApp: vi.fn() }));
vi.mock('../../../lib/engine', () => ({ toICS: vi.fn() }));
vi.mock('../../../lib/api', async (importActual) => {
  const actual = await importActual<typeof import('../../../lib/api')>();
  return {
    ...actual,
    createCalendarToken: vi.fn(),
    googleStart: vi.fn(),
    googleSync: vi.fn(),
    googleDisconnect: vi.fn(),
    createCohort: vi.fn(),
    joinCohort: vi.fn(),
    leaveCohort: vi.fn(),
    shareWithBuddy: vi.fn(),
    revokeBuddy: vi.fn(),
    createMcpToken: vi.fn(),
    revokeMcpToken: vi.fn(),
  };
});
vi.mock('../links', async (importActual) => ({
  ...(await importActual<typeof import('../links')>()),
  leaveTo: vi.fn(),
  downloadText: vi.fn(),
}));

import * as api from '../../../lib/api';
import { newUserState } from '../../../lib/appReducer';
import { useApp } from '../../../lib/appState';
import { toICS } from '../../../lib/engine';
import { exportLocal } from '../../../lib/localData';
import { priyaPreviewInput } from '../../../lib/__preview__/fixture';
import { Settings } from '../../../pages/Settings';
import type { UserState } from '../../../types';
import { cancelGoogleSync, isGoogleConnected, setGoogleConnected } from '../googleSync';
import { allowedRedirect, downloadText, leaveTo } from '../links';

const m = vi.mocked(api);
const ApiError = api.ApiError;

let app: Record<string, unknown>;
let state: UserState;

function setApp(mode: 'anonymous' | 'demo' | 'signedIn', extra: Record<string, unknown> = {}) {
  app = {
    ready: true,
    mode,
    user: mode === 'signedIn' ? { id: 'u1', email: 'p@example.com' } : null,
    state,
    stateLoading: false,
    saveStatus: 'saved',
    signOut: vi.fn(),
    exitDemo: vi.fn(),
    exportData: vi.fn(),
    deleteData: vi.fn(async () => {}),
    updateInput: vi.fn((fn: (i: UserState['input']) => UserState['input']) => {
      state = { ...state, input: fn(state.input) };
      app.state = state;
    }),
    ...extra,
  };
  vi.mocked(useApp).mockImplementation(() => app as never);
}

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

function ui(path = '/settings') {
  return (
    <MemoryRouter initialEntries={[path]}>
      <Settings />
      <Where />
    </MemoryRouter>
  );
}

const card = (title: string) => screen.getByRole('heading', { level: 2, name: title }).closest('section') as HTMLElement;
const click = (el: HTMLElement) => fireEvent.click(el);

beforeEach(() => {
  localStorage.clear();
  cancelGoogleSync();
  state = newUserState(priyaPreviewInput(), { blocks: [], unplaced: [], options: [] });
  setApp('signedIn');
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('signed-out and demo', () => {
  it.each(['anonymous', 'demo'] as const)('explains and calls nothing (%s)', (mode) => {
    setApp(mode);
    render(ui());
    for (const t of ['Google Calendar', 'Share my weekly %', 'Career centre', 'Connect your AI assistant']) {
      expect(within(card(t)).getByText(/account/)).toBeInTheDocument();
      expect(within(card(t)).queryByRole('button')).not.toBeInTheDocument();
    }
    expect(within(card('Calendar feed')).queryByRole('button', { name: 'Create link' })).not.toBeInTheDocument();
    for (const fn of [m.createCalendarToken, m.googleStart, m.googleSync, m.shareWithBuddy, m.createMcpToken, m.joinCohort]) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it('downloads the .ics in the demo', () => {
    setApp('demo');
    vi.mocked(toICS).mockReturnValue('BEGIN:VCALENDAR');
    render(ui());
    click(screen.getByRole('button', { name: 'Download .ics' }));
    expect(downloadText).toHaveBeenCalledWith('juggle-plan.ics', 'BEGIN:VCALENDAR', expect.stringContaining('text/calendar'));
  });

  it('shows a calm message when toICS is not available', () => {
    vi.mocked(toICS).mockImplementation(() => {
      throw new Error('not implemented: toICS');
    });
    render(ui());
    click(screen.getByRole('button', { name: 'Download .ics' }));
    expect(screen.getByRole('alert')).toHaveTextContent("can't be made right now");
  });
});

describe('emails', () => {
  it('disables the kinds while the master switch is off, keeping their values', () => {
    state.input.profile.notifications = { email: false, crunch: true, deadlines: true, weeklyReview: false };
    const view = render(ui());
    const c = within(card('Emails'));
    expect(c.getByText(/At most one email a day/)).toBeInTheDocument();
    const weeks = c.getByRole('switch', { name: 'Overloaded weeks' });
    expect(weeks).toBeDisabled();
    expect(weeks).toBeChecked();
    expect(c.getByText(/to change these/)).toBeInTheDocument();
    click(c.getByRole('switch', { name: 'Email me' }));
    view.rerender(ui());
    expect(state.input.profile.notifications).toEqual({ email: true, crunch: true, deadlines: true, weeklyReview: false });
    expect(within(card('Emails')).getByRole('switch', { name: 'Overloaded weeks' })).toBeEnabled();
  });
});

describe('calendar feed', () => {
  it('creates a link, keeps it as a secret, masks it, and warns before regenerating', async () => {
    m.createCalendarToken.mockResolvedValueOnce({ token: 't1', url: 'https://juggle.test/api/integrations/calendar/t1' });
    render(ui());
    const create = screen.getByRole('button', { name: 'Create link' });
    click(create);
    click(create);
    const field = await screen.findByLabelText('Calendar link');
    expect(m.createCalendarToken).toHaveBeenCalledTimes(1);
    expect(field).not.toHaveValue('https://juggle.test/api/integrations/calendar/t1');
    click(screen.getByRole('button', { name: 'Show Calendar link' }));
    expect(field).toHaveValue('https://juggle.test/api/integrations/calendar/t1');
    expect(JSON.stringify(exportLocal('u1'))).not.toContain('t1');

    click(screen.getByRole('button', { name: 'Regenerate link' }));
    expect(screen.getByText(/old link stops working/)).toBeInTheDocument();
    expect(m.createCalendarToken).toHaveBeenCalledTimes(1);
    m.createCalendarToken.mockRejectedValueOnce(new ApiError('x', { code: 'not_found', endpoint: 'e' }));
    click(screen.getByRole('button', { name: 'Make a new link' }));
    expect(await within(card('Calendar feed')).findByRole('alert')).toHaveTextContent("isn't available right now");
    expect(screen.getByLabelText('Calendar link')).toHaveValue('https://juggle.test/api/integrations/calendar/t1');
  });
});

describe('Google Calendar', () => {
  it('only redirects to https accounts.google.com', async () => {
    m.googleStart.mockResolvedValueOnce({ url: 'https://accounts.google.com.evil.test/o' });
    render(ui());
    click(screen.getByRole('button', { name: 'Connect Google Calendar' }));
    expect(await within(card('Google Calendar')).findByRole('alert')).toHaveTextContent("didn't open it");
    expect(leaveTo).not.toHaveBeenCalled();
    m.googleStart.mockResolvedValueOnce({ url: 'https://accounts.google.com/o/oauth2?x=1' });
    click(screen.getByRole('button', { name: 'Connect Google Calendar' }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2?x=1'));
  });

  it('rejects other schemes, hosts, ports and credentials', () => {
    for (const bad of ['http://accounts.google.com/', 'javascript:alert(1)', 'https://accounts.google.com:8443/', 'https://a@accounts.google.com/', '//accounts.google.com', 5]) {
      expect(allowedRedirect(bad, 'accounts.google.com')).toBeNull();
    }
  });

  it('remembers ?google=connected and strips the param', async () => {
    render(ui('/settings?google=connected'));
    expect(await screen.findByText('Connected on this device')).toBeInTheDocument();
    expect(screen.getByText(/is connected\. Use Sync now/)).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/settings$/);
    expect(isGoogleConnected('u1')).toBe(true);
  });

  it('syncs with counts and marks the device connected', async () => {
    m.googleSync.mockResolvedValueOnce({ upserted: 1, deleted: 2 });
    render(ui());
    click(screen.getByRole('button', { name: 'Sync now' }));
    expect(await screen.findByText(/Synced. 1 event added or updated, 2 removed/)).toBeInTheDocument();
    expect(isGoogleConnected('u1')).toBe(true);
  });

  it('keeps the connection when the Juggle session expired (401)', async () => {
    setGoogleConnected('u1', true);
    m.googleSync.mockRejectedValueOnce(new ApiError('x', { code: 'unauthorized', status: 401, endpoint: 'e' }));
    render(ui());
    click(screen.getByRole('button', { name: 'Sync now' }));
    expect(await screen.findByText(/Sign in to Juggle again/)).toBeInTheDocument();
    expect(isGoogleConnected('u1')).toBe(true);
  });

  it('clears the connection when Google access is gone (403) and says so calmly; waits for saves', async () => {
    setGoogleConnected('u1', true);
    m.googleSync.mockRejectedValueOnce(new ApiError('x', { code: 'forbidden', status: 403, endpoint: 'e' }));
    const view = render(ui());
    click(screen.getByRole('button', { name: 'Sync now' }));
    expect(await screen.findByText(/needs connecting again/)).toBeInTheDocument();
    expect(isGoogleConnected('u1')).toBe(false);
    setApp('signedIn', { saveStatus: 'saving' });
    view.rerender(ui());
    expect(screen.getByRole('button', { name: 'Sync now' })).toBeDisabled();
  });

  it('disconnects; a failed disconnect stays connected', async () => {
    setGoogleConnected('u1', true);
    render(ui());
    m.googleDisconnect.mockRejectedValueOnce(new ApiError('x', { code: 'not_found', endpoint: 'e' }));
    click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText(/couldn't be disconnected/)).toBeInTheDocument();
    expect(isGoogleConnected('u1')).toBe(true);
    m.googleDisconnect.mockResolvedValueOnce({ ok: true });
    click(screen.getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(isGoogleConnected('u1')).toBe(false));
  });
});

describe('buddy', () => {
  it('shares, shows a link to the public page, and stops sharing', async () => {
    m.shareWithBuddy.mockResolvedValueOnce({ token: 'tok', url: 'https://elsewhere.test/x' });
    render(ui());
    click(screen.getByRole('button', { name: 'Create buddy link' }));
    expect(screen.getByText('Enter the name your buddy will see.')).toBeInTheDocument();
    expect(m.shareWithBuddy).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Name to show'), { target: { value: ' Priya ' } });
    click(screen.getByRole('button', { name: 'Create buddy link' }));
    expect(await screen.findByLabelText('Buddy link')).toHaveValue(`${window.location.origin}/buddy/tok`);
    expect(m.shareWithBuddy).toHaveBeenCalledWith('Priya');
    click(screen.getByRole('button', { name: 'Stop sharing' }));
    m.revokeBuddy.mockResolvedValueOnce(undefined);
    click(screen.getByRole('button', { name: 'Stop sharing' }));
    expect(await screen.findByText(/Sharing is off/)).toBeInTheDocument();
    expect(m.revokeBuddy).toHaveBeenCalledWith('tok');
    expect(screen.queryByLabelText('Buddy link')).not.toBeInTheDocument();
  });
});

describe('career centre', () => {
  it('needs the opt-in tick, joins, and leaves', async () => {
    render(ui());
    fireEvent.change(screen.getByLabelText('Group code'), { target: { value: 'HAS1' } });
    click(screen.getByRole('button', { name: 'Join group' }));
    expect(screen.getByText('Tick the box to agree before joining.')).toBeInTheDocument();
    expect(m.joinCohort).not.toHaveBeenCalled();
    click(screen.getByRole('checkbox', { name: /I agree to be counted/ }));
    m.joinCohort.mockResolvedValueOnce({ cohortId: 'c1', name: 'Haskayne' });
    click(screen.getByRole('button', { name: 'Join group' }));
    const leave = await screen.findByRole('button', { name: 'Leave Haskayne' });
    m.leaveCohort.mockResolvedValueOnce({ ok: true });
    click(leave);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Leave Haskayne' })).not.toBeInTheDocument());
    expect(m.leaveCohort).toHaveBeenCalledWith('c1');
  });

  it('creates a group with a code and dashboard link', async () => {
    m.createCohort.mockResolvedValueOnce({ id: 'c/9', joinCode: 'ABC123' });
    render(ui());
    fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Fall 2026' } });
    click(screen.getByRole('button', { name: 'Create group' }));
    expect(await screen.findByLabelText('Join code for Fall 2026')).toHaveValue('ABC123');
    expect(screen.getByRole('link', { name: 'Open dashboard' })).toHaveAttribute('href', '/cohort/c%2F9');
  });
});

describe('AI assistant', () => {
  it('masks the token, never stores it, and clears it on sign-out', async () => {
    m.createMcpToken.mockResolvedValueOnce({ token: 'mcp-secret', url: 'https://juggle.test/api/integrations/mcp' });
    const view = render(ui());
    click(screen.getByRole('button', { name: 'Create token' }));
    const field = await screen.findByLabelText('Personal token');
    expect(field).not.toHaveValue('mcp-secret');
    click(screen.getByRole('button', { name: 'Show Personal token' }));
    expect(field).toHaveValue('mcp-secret');
    expect(JSON.stringify({ ...localStorage })).not.toContain('mcp-secret');
    setApp('anonymous', { state: null });
    view.rerender(ui());
    expect(screen.queryByLabelText('Personal token')).not.toBeInTheDocument();
    setApp('signedIn');
    view.rerender(ui());
    expect(screen.queryByLabelText('Personal token')).not.toBeInTheDocument();
  });

  it('a late response after sign-out shows nothing', async () => {
    let resolve: (v: { token: string; url: string }) => void = () => {};
    m.createMcpToken.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const view = render(ui());
    click(screen.getByRole('button', { name: 'Create token' }));
    setApp('anonymous', { state: null });
    view.rerender(ui());
    await act(async () => resolve({ token: 'late-secret-token', url: '' }));
    expect(document.body.innerHTML).not.toContain('late-secret-token');
  });

  it('revokes, and says so when it may still work', async () => {
    render(ui());
    click(screen.getByRole('button', { name: 'Revoke token' }));
    m.revokeMcpToken.mockRejectedValueOnce(new ApiError('x', { code: 'not_found', endpoint: 'e' }));
    click(screen.getByRole('button', { name: 'Turn off token' }));
    expect(await screen.findByText(/may still work/)).toBeInTheDocument();
    m.revokeMcpToken.mockResolvedValueOnce(undefined);
    click(screen.getByRole('button', { name: 'Turn off token' }));
    expect(await screen.findByText(/The token is off/)).toBeInTheDocument();
  });
});

describe('delete my data', () => {
  it('names what is still on before deleting', () => {
    setGoogleConnected('u1', true);
    render(ui());
    click(screen.getByRole('button', { name: 'Delete my data' }));
    expect(screen.getByText(/Still on:/).parentElement).toHaveTextContent('Google Calendar');
  });
});
