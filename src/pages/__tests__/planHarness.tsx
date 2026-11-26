/**
 * Test-only: renders a page with the real AppProvider and a seeded plan.
 * Tests mock src/lib/supabase, src/lib/engine and src/lib/api themselves.
 */
import { render } from '@testing-library/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider, useApp, type AppContextValue } from '../../lib/appState';
import type { PlannerInput, ScheduleResult } from '../../types';

/** Holds the latest useApp() value for assertions. */
export const app: { current: AppContextValue | null } = { current: null };

function Seed({ input, schedule, children }: { input: PlannerInput | null; schedule: ScheduleResult | null; children: ReactNode }) {
  const ctx = useApp();
  app.current = ctx;
  const seeded = useRef(false);
  useEffect(() => {
    if (ctx.ready && !seeded.current && input) {
      seeded.current = true;
      ctx.createPlan(input, schedule);
    }
  }, [ctx, input, schedule]);
  if (!ctx.ready || (input && !ctx.state)) return <p>Seeding…</p>;
  return children;
}

export function renderPage(page: ReactNode, path: string, input: PlannerInput | null, schedule: ScheduleResult | null = null) {
  app.current = null;
  return render(
    <AppProvider>
      <MemoryRouter initialEntries={[path]}>
        <Seed input={input} schedule={schedule}>
          {page}
        </Seed>
      </MemoryRouter>
    </AppProvider>,
  );
}
