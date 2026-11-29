import { useState } from 'react';
import { STUDY_WINDOWS } from '../../logic/habits';
import type { HHMM, Profile, ProtectedBlock, Weekday } from '../../types';
import { ChoiceCard } from '../flow/ChoiceCard';
import { Button, Card, Icon } from '../ui';
import { CellInput, CellSelect, IconButton, IssueNotes } from './cells';
import { issuesAt, issuesWithin, sortBySeverity, splitIssues } from './issues';
import { WEEKDAYS, blankProtected, dayLabel, durationHours, formatHHMM, newKey } from './model';
import { StepPart } from './StepPart';
import type { StepProps } from './types';

const SLEEP: { id: string; title: string; detail: string; start: HHMM; end: HHMM; icon: 'bell' | 'home' | 'sparkle' }[] = [
  { id: 'early', title: 'Early bird', detail: '10 pm to 6 am', start: '22:00', end: '06:00', icon: 'bell' },
  { id: 'typical', title: 'Typical', detail: '11 pm to 7 am', start: '23:00', end: '07:00', icon: 'home' },
  { id: 'late', title: 'Night owl', detail: '1 am to 9 am', start: '01:00', end: '09:00', icon: 'sparkle' },
];
const STUDY: { id: keyof typeof STUDY_WINDOWS; title: string; detail: string; icon: 'bell' | 'calendar' | 'sparkle' | 'check-circle' }[] = [
  { id: 'morning', title: 'Mornings', detail: '7 am to 3 pm', icon: 'bell' },
  { id: 'day', title: 'Daytime', detail: '9 am to 6 pm', icon: 'calendar' },
  { id: 'evening', title: 'Afternoons and evenings', detail: '12 pm to 11 pm', icon: 'sparkle' },
  { id: 'any', title: 'Any time', detail: '8 am to 10 pm', icon: 'check-circle' },
];
/** One-tap protected time. Tapping again takes it away. */
const PROTECTED: { label: string; day: Weekday; start: HHMM; end: HHMM; detail: string }[] = [
  { label: 'Sunday family time', day: 'SUN', start: '14:00', end: '18:00', detail: 'Sundays, 2 pm to 6 pm' },
  { label: 'Faith or community time', day: 'SUN', start: '10:00', end: '12:00', detail: 'Sundays, 10 am to 12 pm' },
];
const PROFILE_FIELDS = ['sleepStart', 'sleepEnd', 'preferredStudyStart', 'preferredStudyEnd', 'intlWorkCap'];
const BLOCK_GRID = 'lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_2.75rem]';

/** Step 4: sleep, preferred study hours, protected time (lock icon) and the international-student work limit. */
export function LifeStep({ draft, update, issues, part }: StepProps) {
  const p = draft.profile;
  const setProfile = (patch: Partial<Profile>) => update((d) => ({ ...d, profile: { ...d.profile, ...patch } }));
  const blocks = draft.protectedBlocks;
  const setBlocks = (fn: (b: ProtectedBlock[]) => ProtectedBlock[]) => update((d) => ({ ...d, protectedBlocks: fn(d.protectedBlocks) }));
  const setBlock = (i: number, patch: Partial<ProtectedBlock>) => setBlocks((bs) => bs.map((b, j) => (j === i ? { ...b, ...patch } : b)));

  const at = (field: string) => splitIssues(issuesAt(issues, `profile.${field}`));
  const sleepStart = at('sleepStart');
  const sleepEnd = at('sleepEnd');
  const studyStart = at('preferredStudyStart');
  const studyEnd = at('preferredStudyEnd');
  const otherProfile = sortBySeverity(issuesWithin(issues, 'profile', PROFILE_FIELDS.map((f) => `profile.${f}`)));
  const sleepHours = Math.round(durationHours(p.sleepStart, p.sleepEnd) * 10) / 10;
  const sleepPreset = SLEEP.find((x) => x.start === p.sleepStart && x.end === p.sleepEnd);
  const studyPreset = STUDY.find((x) => STUDY_WINDOWS[x.id][0] === p.preferredStudyStart && STUDY_WINDOWS[x.id][1] === p.preferredStudyEnd);
  // Exact times are one tap away, and open by themselves when the times aren't one of the cards.
  const [exactSleep, setExactSleep] = useState(false);
  const [exactStudy, setExactStudy] = useState(false);
  const showSleepFields = exactSleep || !sleepPreset || !!sleepStart.error || !!sleepEnd.error;
  const showStudyFields = exactStudy || !studyPreset || !!studyStart.error || !!studyEnd.error;
  const hasBlock = (label: string) => blocks.some((b) => b.label === label);
  const togglePreset = (x: (typeof PROTECTED)[number]) =>
    setBlocks((bs) => (bs.some((b) => b.label === x.label) ? bs.filter((b) => b.label !== x.label) : [...bs, { id: newKey('protected'), label: x.label, day: x.day, start: x.start, end: x.end }]));

  return (
    <div className="space-y-6">
      <IssueNotes issues={otherProfile} />

      <StepPart index={0} part={part}>
        <section aria-labelledby="life-sleep" className="space-y-3">
          <h3 id="life-sleep" className="font-display text-xl leading-snug font-extrabold tracking-tight text-ink sm:text-2xl">
            When do you sleep?
          </h3>
          <p className="-mt-2 text-sm text-ink-soft">Juggle never plans anything while you sleep.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {SLEEP.map((x) => (
              <ChoiceCard
                key={x.id}
                icon={x.icon}
                title={x.title}
                description={x.detail}
                selected={sleepPreset?.id === x.id && !exactSleep}
                onClick={() => {
                  setExactSleep(false);
                  setProfile({ sleepStart: x.start, sleepEnd: x.end });
                }}
              />
            ))}
          </div>
          {showSleepFields ? (
            <Card tone="quiet">
              <div className="grid grid-cols-2 gap-3 sm:max-w-md">
                <CellInput label="Bedtime" type="time" value={p.sleepStart} onChange={(e) => setProfile({ sleepStart: e.target.value })} error={sleepStart.error} />
                <CellInput label="Wake up" type="time" value={p.sleepEnd} onChange={(e) => setProfile({ sleepEnd: e.target.value })} error={sleepEnd.error} />
              </div>
              {sleepHours > 0 ? <p className="nums mt-2 text-sm text-ink-soft">About {sleepHours} h of sleep a night.</p> : null}
              <IssueNotes issues={[...sleepStart.notes, ...sleepEnd.notes]} className="mt-2" />
            </Card>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setExactSleep(true)}>
              Pick exact times
            </Button>
          )}
        </section>
      </StepPart>

      <StepPart index={1} part={part}>
        <section aria-labelledby="life-study" className="space-y-3">
          <h3 id="life-study" className="font-display text-xl leading-snug font-extrabold tracking-tight text-ink sm:text-2xl">
            When do you study best?
          </h3>
          <p className="-mt-2 text-sm text-ink-soft">Study blocks stay inside this window when there&apos;s room.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {STUDY.map((x) => (
              <ChoiceCard
                key={x.id}
                icon={x.icon}
                title={x.title}
                description={x.detail}
                selected={studyPreset?.id === x.id && !exactStudy}
                onClick={() => {
                  setExactStudy(false);
                  setProfile({ preferredStudyStart: STUDY_WINDOWS[x.id][0], preferredStudyEnd: STUDY_WINDOWS[x.id][1] });
                }}
              />
            ))}
          </div>
          {showStudyFields ? (
            <Card tone="quiet">
              <div className="grid grid-cols-2 gap-3 sm:max-w-md">
                <CellInput
                  label="Earliest"
                  type="time"
                  value={p.preferredStudyStart}
                  onChange={(e) => setProfile({ preferredStudyStart: e.target.value })}
                  error={studyStart.error}
                  notes={studyStart.notes}
                />
                <CellInput
                  label="Latest"
                  type="time"
                  value={p.preferredStudyEnd}
                  onChange={(e) => setProfile({ preferredStudyEnd: e.target.value })}
                  error={studyEnd.error}
                  notes={studyEnd.notes}
                />
              </div>
            </Card>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setExactStudy(true)}>
              Pick exact times
            </Button>
          )}
        </section>
      </StepPart>

      <StepPart index={2} part={part}>
        <section aria-labelledby="life-protected" className="space-y-3">
          <h3 id="life-protected" className="flex items-center gap-2 font-display text-xl leading-snug font-extrabold tracking-tight text-ink sm:text-2xl">
            <Icon name="lock" size={18} className="shrink-0 text-ink-soft" />
            Is there time Juggle should leave alone?
          </h3>
          <p className="-mt-2 text-sm text-ink-soft">Juggle never plans over it. Skip if there&apos;s none.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {PROTECTED.map((x) => (
              <ChoiceCard key={x.label} icon="lock" title={x.label} description={x.detail} selected={hasBlock(x.label)} onClick={() => togglePreset(x)} />
            ))}
            <ChoiceCard icon="plus" title="Something else" description="Name it and pick the day and time." onClick={() => setBlocks((bs) => [...bs, blankProtected()])} />
          </div>
          <IssueNotes issues={sortBySeverity(issuesAt(issues, 'protectedBlocks'))} />
        <div>
          {blocks.length > 0 ? (
            <div aria-hidden="true" className={`hidden gap-3 px-3 text-xs font-medium text-ink-muted lg:grid ${BLOCK_GRID}`}>
              <span>What</span>
              <span>Day</span>
              <span>Starts</span>
              <span>Ends</span>
              <span />
            </div>
          ) : null}
          <ul className="mt-2 space-y-2">
            {blocks.map((b, i) => {
              const prefix = `protectedBlocks[${i}]`;
              const label = splitIssues(issuesAt(issues, `${prefix}.label`));
              const start = splitIssues(issuesAt(issues, `${prefix}.start`));
              const end = splitIssues(issuesAt(issues, `${prefix}.end`));
              const rest = sortBySeverity(issuesWithin(issues, prefix, [`${prefix}.label`, `${prefix}.start`, `${prefix}.end`]));
              return (
                <li key={b.id} className="rounded-control border border-line bg-paper p-3">
                  <p className="mb-3 flex flex-wrap items-center gap-x-2 text-sm font-medium text-ink lg:hidden">
                    <Icon name="lock" size={16} className="shrink-0 text-ink-soft" />
                    {b.label.trim() || 'New protected time'}
                    <span className="font-normal text-ink-soft">
                      {' '}
                      · {dayLabel(b.day)} {formatHHMM(b.start)} – {formatHHMM(b.end)}
                    </span>
                  </p>
                  <div className={`grid grid-cols-2 gap-3 lg:items-start ${BLOCK_GRID}`}>
                    <CellInput
                      compact
                      className="col-span-2 lg:col-span-1"
                      label="What"
                      placeholder="Sunday family time"
                      value={b.label}
                      onChange={(e) => setBlock(i, { label: e.target.value })}
                      error={label.error}
                      notes={label.notes}
                    />
                    <CellSelect
                      compact
                      className="col-span-2 lg:col-span-1"
                      label="Day"
                      value={b.day}
                      options={WEEKDAYS.map((d) => ({ value: d.value, label: d.label }))}
                      onChange={(v) => setBlock(i, { day: v as Weekday })}
                    />
                    <CellInput compact label="Starts" type="time" value={b.start} onChange={(e) => setBlock(i, { start: e.target.value })} error={start.error} notes={start.notes} />
                    <CellInput compact label="Ends" type="time" value={b.end} onChange={(e) => setBlock(i, { end: e.target.value })} error={end.error} notes={end.notes} />
                    <div className="col-span-2 flex justify-end lg:col-span-1">
                      <IconButton label={`Remove ${b.label.trim() || 'protected time'}`} tone="danger" onClick={() => setBlocks((bs) => bs.filter((_, j) => j !== i))}>
                        <Icon name="trash" size={18} />
                      </IconButton>
                    </div>
                  </div>
                  <IssueNotes issues={rest} className="mt-2" />
                </li>
              );
            })}
          </ul>
        </div>
        </section>
      </StepPart>

      <StepPart index={3} part={part}>
        <section aria-labelledby="life-intl" className="space-y-3">
          <h3 id="life-intl" className="font-display text-xl leading-snug font-extrabold tracking-tight text-ink sm:text-2xl">
            Are you an international student?
          </h3>
          <p className="-mt-2 text-sm text-ink-soft">Juggle warns you when a week has more than 24 h of off-campus work during classes. It&apos;s a planning aid, not legal advice.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <ChoiceCard icon="users" title="Yes" description="Warn me about the 24 h work limit." selected={p.intlWorkCap} onClick={() => setProfile({ intlWorkCap: true })} />
            <ChoiceCard icon="check-circle" title="No" description="No work limit to watch." selected={!p.intlWorkCap} onClick={() => setProfile({ intlWorkCap: false })} />
          </div>
          <IssueNotes issues={issuesAt(issues, 'profile.intlWorkCap')} />
        </section>
      </StepPart>
    </div>
  );
}
