import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { explainStream, extractSyllabus } from '../../../lib/api';
import { OPEN } from '../../../logic/credits';
import { __setEntitlement } from '../../../lib/entitlement';
import { LockedJot } from '../LockedJot';
import { PaidOnly } from '../PaidOnly';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
afterEach(() => {
  cleanup();
  __setEntitlement({ plan: 'free' }, 'loading');
});

describe('what a free account can’t use', () => {
  it('shows a paid screen only with a plan', () => {
    const page = (
      <MemoryRouter>
        <PaidOnly title="Study style" text="How much to study.">
          <p>the study screen</p>
        </PaidOnly>
      </MemoryRouter>
    );
    __setEntitlement({ plan: 'free' });
    render(page);
    expect(screen.queryByText('the study screen')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/pricing');
    cleanup();
    __setEntitlement({ plan: 'starter', credits: 240 });
    render(page);
    expect(screen.getByText('the study screen')).toBeInTheDocument();
  });

  it('Jot says it comes with a plan, with no chat box and no microphone', () => {
    render(
      <MemoryRouter>
        <LockedJot className="" />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Meet Jot' }));
    expect(screen.getByRole('dialog', { name: 'I come with a paid plan' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /voice/i })).not.toBeInTheDocument();
  });

  it('opens everything while OPEN', () => {
    OPEN.everyone = true;
    try {
      __setEntitlement({ plan: 'free' });
      render(
        <MemoryRouter>
          <PaidOnly title="Study style" text="x">
            <p>the study screen</p>
          </PaidOnly>
        </MemoryRouter>,
      );
      expect(screen.getByText('the study screen')).toBeInTheDocument();
    } finally {
      OPEN.everyone = false;
    }
  });

  it('sends no AI request', async () => {
    __setEntitlement({ plan: 'free' });
    const fetchImpl = vi.fn();
    await expect(extractSyllabus({ text: 'x' } as never, { fetchImpl })).rejects.toMatchObject({ code: 'payment', status: 402 });
    const r = await explainStream({ change: { type: 'add_event', event: { id: 'e', title: 't', start: '2026-10-21T20:00:00Z', end: '2026-10-21T21:00:00Z' } }, diff: { moved: [], added: [], removed: [], protectedTouched: false }, goals: [] } as never, () => {}, undefined, { fetchImpl });
    expect(r.source).toBe('template');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
