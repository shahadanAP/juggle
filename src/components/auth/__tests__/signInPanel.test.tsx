import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/appState', () => ({ useApp: () => ({ authAvailable: true }) }));
vi.mock('../../../lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/auth')>()),
  signInWithPassword: vi.fn(async () => ({ ok: false, message: "That email and password don't match. Check them, or create an account." })),
  signUpWithPassword: vi.fn(async () => ({ ok: true })),
  confirmEmail: vi.fn(async () => ({ ok: true })),
  resendCode: vi.fn(async () => ({ ok: true })),
}));

import { confirmEmail, newEmailProblem, resendCode, signInWithPassword, signUpWithPassword } from '../../../lib/auth';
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

  it('asks for the emailed code, refuses a wrong one, and can send another', async () => {
    vi.mocked(signUpWithPassword).mockResolvedValueOnce({ ok: true, needsConfirm: true });
    vi.mocked(confirmEmail).mockResolvedValueOnce({ ok: false, message: "That code isn't right or has expired. Check it, or send a new one." });
    render(<SignInPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
    fill('Email', 'sam@ucalgary.ca');
    fill('Password', 'long-enough-1');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('heading', { name: 'Confirm your email' })).toBeInTheDocument();
    fill('Code', '123 456');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(confirmEmail).toHaveBeenCalledWith('sam@ucalgary.ca', '123456'));
    expect(await screen.findByText(/That code isn't right/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(await screen.findByText('New code sent.')).toBeInTheDocument();
    expect(resendCode).toHaveBeenCalledWith('sam@ucalgary.ca');
    fireEvent.click(screen.getByRole('button', { name: 'Use a different email' }));
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
  });

  it('brings someone who never confirmed back to the code', async () => {
    vi.mocked(signInWithPassword).mockResolvedValueOnce({ ok: false, message: 'Confirm your email first.', needsConfirm: true });
    render(<SignInPanel />);
    fill('Email', 'sam@ucalgary.ca');
    fill('Password', 'long-enough-1');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByLabelText('Code')).toBeInTheDocument();
  });

  it('refuses addresses that can only bounce', () => {
    for (const e of ['a@example.com', 'a@test.com', 'a@x.test', 'a@b.invalid', 'a@mail.example.org']) expect(newEmailProblem(e)).toMatch(/email you can open/);
    for (const e of ['a@ucalgary.ca', 'a@gmail.com', 'a@contest.com', 'a@latest.com']) expect(newEmailProblem(e)).toBeNull();
  });

  it("hides Google until it's set up", () => {
    render(<SignInPanel />);
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
  });
});
