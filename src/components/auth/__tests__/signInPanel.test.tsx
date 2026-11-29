import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/appState', () => ({ useApp: () => ({ authAvailable: true }) }));
vi.mock('../../../lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/auth')>()),
  signInWithPassword: vi.fn(async () => ({ ok: false, message: "That email and password don't match. Check them, or create an account." })),
  signUpWithPassword: vi.fn(async () => ({ ok: true })),
}));

import { signInWithPassword, signUpWithPassword } from '../../../lib/auth';
import { SignInPanel } from '../SignInPanel';

afterEach(cleanup);

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('SignInPanel', () => {
  it('signs in with email and password, and shows why when it fails', async () => {
    render(<SignInPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter an email address like name@ucalgary.ca.')).toBeInTheDocument();
    expect(signInWithPassword).not.toHaveBeenCalled();

    fill('Email', 'priya@ucalgary.ca');
    fill('Password', 'whatever-1');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(signInWithPassword).toHaveBeenCalledWith('priya@ucalgary.ca', 'whatever-1'));
    expect(await screen.findByRole('alert')).toHaveTextContent("don't match");
  });

  it('creates an account, asking for 8 characters first', async () => {
    render(<SignInPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
    fill('Email', 'sam@ucalgary.ca');
    fill('Password', 'short');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Use at least 8 characters.')).toBeInTheDocument();
    expect(signUpWithPassword).not.toHaveBeenCalled();

    fill('Password', 'long-enough-1');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(signUpWithPassword).toHaveBeenCalledWith('sam@ucalgary.ca', 'long-enough-1'));
  });

  it("hides Google until it's set up", () => {
    render(<SignInPanel />);
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
  });
});
