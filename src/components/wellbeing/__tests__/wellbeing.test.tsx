import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { raiseWellbeing } from '../../../lib/wellbeing';
import { WellbeingHost } from '../WellbeingHost';

afterEach(cleanup);

const tick = () => act(async () => new Promise<void>((r) => setTimeout(r, 5)));

function open() {
  render(
    <>
      <button type="button">Opener</button>
      <WellbeingHost />
    </>,
  );
  screen.getByRole('button', { name: 'Opener' }).focus();
  act(() => raiseWellbeing());
}

describe('WellbeingHost', () => {
  it('opens once, lists real resources, and returns focus on Escape', async () => {
    open();
    act(() => raiseWellbeing());
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('heading', { name: 'Support is here if you want it' })).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Call 9-8-8' })).toHaveAttribute('href', 'tel:988');
    expect(screen.getByRole('link', { name: 'Text 9-8-8' })).toHaveAttribute('href', 'sms:988');
    expect(screen.getByRole('link', { name: 'Call 403-266-4357' })).toHaveAttribute('href', 'tel:+14032664357');
    expect(screen.getByRole('link', { name: 'Call 403-210-9355' })).toHaveAttribute('href', 'tel:+14032109355');
    expect(screen.getByRole('link', { name: 'Call 911' })).toHaveAttribute('href', 'tel:911');
    expect(dialog.textContent).not.toContain('!');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await tick();
    expect(screen.getByRole('button', { name: 'Opener' })).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });

  it('keeps Tab inside', () => {
    open();
    const last = screen.getByRole('button', { name: 'Back to Juggle' });
    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Close' }), { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
  });

  it('can open again for a later signal after it was closed', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Juggle' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => raiseWellbeing());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
