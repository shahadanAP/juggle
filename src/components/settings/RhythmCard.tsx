import { useState } from 'react';
import { replan } from '../../logic/rebalance';
import { outingsIn } from '../../logic/outings';
import { rulesOf } from '../../logic/rules';
import { useApp } from '../../lib/appState';
import { formatHours, nowIso, todayIso, weekStartOf } from '../../lib/format';
import { studyRules } from '../../lib/studyPrefs';
import type { PlannerInput, Profile, ScheduleResult } from '../../types';
import { Banner, Button, Card, TextInput } from '../ui';
import { SectionTitle } from './shared';

type Key = 'commuteH' | 'livingTimeH' | 'socialReserveH';

const FIELDS: { key: Key; label: string; hint: (input: PlannerInput) => string }[] = [
  {
    key: 'commuteH',
    label: 'Travel, hours a week',
    hint: (input) => {
      const { tripMs } = outingsIn(input, weekStartOf(todayIso(input.profile.timezone), input.profile.timezone), rulesOf(input));
      return tripMs > 0 ? `About ${Math.round(tripMs / 60_000)} minutes each trip this week.` : 'No travel is planned around your day.';
    },
  },
  { key: 'livingTimeH', label: 'Meals, chores and getting ready, hours a week', hint: (input) => `About ${formatHours(Math.round((input.profile.livingTimeH / 7) * 2) / 2)} a day.` },
  { key: 'socialReserveH', label: 'Free time, hours a week', hint: () => 'Kept clear of study. Suggestions may use up to half, only if you apply one.' },
];

/** The life around study: what the planner keeps clear, from the student's own hours. */
export function RhythmCard() {
  const { state, updateInput, setSchedule } = useApp();
  const [before, setBefore] = useState<{ schedule: ScheduleResult; after: ScheduleResult } | null>(null);
  const input = state?.input;
  const schedule = state?.schedule ?? null;
  const set = (key: Key, value: number) => updateInput((i) => ({ ...i, profile: { ...i.profile, [key]: value } satisfies Profile }));

  return (
    <Card title={<SectionTitle icon="heart" tone="brand">My daily rhythm</SectionTitle>} description="Juggle never plans study over your travel, meals, rest or free time.">
      {!input ? (
        <p className="text-sm text-ink-muted">Build a plan or try the demo first.</p>
      ) : (
        <div className="space-y-4">
          {FIELDS.map((f) => (
            <TextInput
              key={f.key}
              type="number"
              inputMode="decimal"
              min={0}
              max={80}
              step={0.5}
              label={f.label}
              hint={f.hint(input)}
              value={String(input.profile[f.key])}
              onChange={(e) => set(f.key, Math.min(80, Math.max(0, Number(e.target.value) || 0)))}
              containerClassName="max-w-sm"
            />
          ))}
          {schedule ? (
            <Button
              variant="secondary"
              onClick={() => {
                const after = replan(input, schedule, nowIso(), studyRules());
                setBefore({ schedule, after });
                setSchedule(after);
              }}
            >
              Replan with these hours
            </Button>
          ) : null}
          {before && schedule === before.after ? (
            <Banner
              tone="success"
              title="Your plan is updated."
              action={
                <Button size="sm" variant="secondary" onClick={() => setSchedule(before.schedule)}>
                  Undo
                </Button>
              }
            />
          ) : null}
        </div>
      )}
    </Card>
  );
}
