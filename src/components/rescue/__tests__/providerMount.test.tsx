// The rescue provider wraps every screen. Creating a plan (setup's "Build my plan") must not remount
// the open screen: it used to, which threw setup away mid-finish and showed a blank setup again.
import { act, render, screen } from '@testing-library/react';
import { useEffect, useRef } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppProvider, useApp } from '../../../lib/appState';
import { priyaPreviewInput } from '../../../lib/__preview__/fixture';
import { RescueProvider, useRescue } from '../RescueProvider';

vi.mock('../../../lib/supabase', () => ({ supabase: null }));
vi.mock('../../../lib/store', () => ({
  loadState: vi.fn(async () => null),
  saveState: vi.fn(async () => {}),
  deleteMyData: vi.fn(async () => {}),
  exportMyData: vi.fn(),
  setTrackingEnabled: vi.fn(),
  track: vi.fn(async () => {}),
}));

let mounts = 0;
let create: (() => void) | null = null;

function Probe() {
  const { ready, hasPlan, createPlan } = useApp();
  const rescue = useRescue();
  const counted = useRef(false);
  useEffect(() => {
    if (!counted.current) {
      counted.current = true;
      mounts++;
    }
  }, []);
  create = () => createPlan(priyaPreviewInput(), null);
  return <p>{ready ? (hasPlan ? `plan ${rescue === null ? 'idle' : 'live'}` : 'no plan') : 'loading'}</p>;
}

describe('RescueProvider', () => {
  it('keeps the open screen mounted when a plan is created', async () => {
    mounts = 0;
    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/start']}>
          <RescueProvider>
            <Probe />
          </RescueProvider>
        </MemoryRouter>
      </AppProvider>,
    );
    await screen.findByText('no plan');
    expect(mounts).toBe(1);

    act(() => create?.());

    await screen.findByText(/^plan/);
    expect(mounts).toBe(1);
  });
});
