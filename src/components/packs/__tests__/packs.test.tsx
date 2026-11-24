import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlannerInput, RecruitingPack } from '../../../types';

const engine = vi.hoisted(() => ({ recruitingPacks: vi.fn(), applyPack: vi.fn() }));
vi.mock('../../../lib/engine', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../../lib/engine')>()), ...engine }));

import { addApplicationRows, blankApplication, createDraft, draftToInput } from '../../onboarding/model';
import { testInput } from '../../week/__tests__/weekFixture';
import { PackPicker } from '../PackPicker';

const PACK: RecruitingPack = {
  id: 'p1',
  title: 'Calgary finance',
  items: [
    { company: 'ATB', role: 'Analyst', deadline: '2030-12-05T06:59:00Z', sourceUrl: 'https://www.atb.example.com/careers' },
    { company: 'Bad Link Co', role: 'Intern', deadline: '2020-12-05T06:59:00Z', sourceUrl: 'javascript:alert(1)' },
  ],
};

function fakeApply(input: PlannerInput): PlannerInput {
  const have = new Set(input.applications.map((a) => a.company));
  return {
    ...input,
    applications: [
      ...input.applications,
      ...PACK.items
        .filter((i) => !have.has(i.company))
        .map((i, n) => ({ id: `pack:${n}`, company: i.company, role: i.role, deadline: i.deadline, hours: 2.5, stage: 'researching' as const, source: 'pack' as const, url: i.sourceUrl })),
    ],
  };
}

function Harness({ spy = () => {} }: { spy?: (n: PlannerInput) => void }) {
  const [input, setInput] = useState(testInput());
  return (
    <PackPicker
      input={input}
      onApply={(next) => {
        spy(next);
        setInput(next);
      }}
    />
  );
}

beforeEach(() => {
  engine.recruitingPacks.mockReset().mockReturnValue([PACK]);
  engine.applyPack.mockReset().mockImplementation(fakeApply);
});

afterEach(cleanup);

describe('PackPicker', () => {
  it('lists items with sources, links only web addresses, and adds once', async () => {
    const spy = vi.fn();
    render(<Harness spy={spy} />);
    const link = await screen.findByRole('link', { name: /Source: atb.example.com/ });
    expect(link).toHaveAttribute('href', 'https://www.atb.example.com/careers');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByText('No source link')).toBeInTheDocument();
    expect(screen.getByText(/This date has passed/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add pack: Calgary finance' }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Added 2 applications from "Calgary finance".')).toBeInTheDocument();
    expect(screen.getByText('Added')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add pack/ })).not.toBeInTheDocument();
    expect(screen.getAllByText(/In your plan/)).toHaveLength(2);
  });

  it('has empty, unavailable and failed states', async () => {
    engine.recruitingPacks.mockReturnValue([]);
    const { unmount } = render(<Harness />);
    expect(await screen.findByText(/No recruiting packs yet/)).toBeInTheDocument();
    unmount();

    engine.recruitingPacks.mockImplementation(() => {
      throw new Error('not implemented: recruitingPacks');
    });
    const second = render(<Harness />);
    expect(await screen.findByText("Recruiting packs aren't available right now")).toBeInTheDocument();
    engine.recruitingPacks.mockReturnValue([PACK]);
    fireEvent.click(screen.getByRole('button', { name: 'Load packs again' }));
    expect(screen.getByText('Calgary finance')).toBeInTheDocument();

    engine.applyPack.mockImplementation(() => {
      throw new Error('boom');
    });
    fireEvent.click(screen.getByRole('button', { name: /Add pack/ }));
    expect(screen.getByRole('alert')).toHaveTextContent("couldn't be added");
    second.unmount();
  });
});

describe('packs in the onboarding draft', () => {
  it('become rows without duplicates and keep their source and time', () => {
    const typed = { ...blankApplication(), company: ' atb ', role: 'Analyst', deadline: '2026-12-01' };
    const apps = fakeApply(testInput()).applications;
    const rows = addApplicationRows([typed], apps, 'America/Edmonton');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ company: 'Bad Link Co', deadline: '2020-12-04', time: '23:59', source: 'pack' });
    expect(addApplicationRows(rows, apps, 'America/Edmonton')).toHaveLength(2);
    const input = draftToInput({ ...createDraft(), applications: rows });
    expect(input.applications.map((a) => a.source)).toEqual(['manual', 'pack']);
    expect(input.applications[1].deadline).toBe('2020-12-05T06:59:00Z');
  });
});
