import type { Profile, ProtectedBlock, Weekday } from '../../types';
import { Button, Card, Icon, Toggle } from '../ui';
import { CellInput, CellSelect, IconButton, IssueNotes } from './cells';
import { issuesAt, issuesWithin, sortBySeverity, splitIssues } from './issues';
import { WEEKDAYS, blankProtected, dayLabel, durationHours, formatHHMM, newKey } from './model';
import { StepPart } from './StepPart';
import type { StepProps } from './types';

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
  const wantsFamilyTime = draft.goals.some((g) => g.type === 'personal') && blocks.length === 0;

  return (
    <div className="space-y-6">
      <IssueNotes issues={otherProfile} />

      <StepPart index={0} part={part}>
        <Card title="Sleep" headingLevel={3} description="Juggle never plans anything while you sleep.">
          <div className="grid grid-cols-2 gap-3 sm:max-w-md">
            <CellInput label="Bedtime" type="time" value={p.sleepStart} onChange={(e) => setProfile({ sleepStart: e.target.value })} error={sleepStart.error} />
            <CellInput label="Wake up" type="time" value={p.sleepEnd} onChange={(e) => setProfile({ sleepEnd: e.target.value })} error={sleepEnd.error} />
          </div>
          {sleepHours > 0 ? <p className="nums mt-2 text-sm text-ink-soft">About {sleepHours} h of sleep a night.</p> : null}
          <IssueNotes issues={[...sleepStart.notes, ...sleepEnd.notes]} className="mt-2" />
        </Card>
      </StepPart>

      <StepPart index={1} part={part}>
        <Card title="When you like to study" headingLevel={3} description="Study blocks stay inside this window when there's room.">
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
      </StepPart>

      <StepPart index={2} part={part}>
        <Card
          title={
            <span className="inline-flex items-center gap-2">
              <Icon name="lock" size={18} className="shrink-0 text-ink-soft" />
              Protected time
            </span>
          }
          headingLevel={3}
          description="Time that's yours: family, faith, sport, rest. Juggle never moves it or plans over it."
        >
          <IssueNotes issues={sortBySeverity(issuesAt(issues, 'protectedBlocks'))} className="mb-3" />
          {wantsFamilyTime ? (
            <div className="mb-3 flex flex-wrap items-center gap-3 rounded-control bg-paper-sunk px-4 py-2 text-sm text-ink-soft">
              <span>You picked a personal goal. Protect the time for it here.</span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setBlocks((bs) => [...bs, { id: newKey('protected'), label: 'Sunday family time', day: 'SUN', start: '14:00', end: '18:00' }])}
              >
                Add Sunday family time
              </Button>
            </div>
          ) : null}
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
          <Button variant="secondary" size="sm" className="mt-3" icon={<Icon name="plus" size={16} />} onClick={() => setBlocks((bs) => [...bs, blankProtected()])}>
            Add protected time
          </Button>
        </Card>
      </StepPart>

      <StepPart index={3} part={part}>
        <Card tone="quiet">
          <Toggle
            label="I'm an international student (24 h work limit)"
            description="Juggle warns you when a week has more than 24 h of off-campus work during classes. This is a planning aid, not legal advice."
            checked={p.intlWorkCap}
            onChange={(intlWorkCap) => setProfile({ intlWorkCap })}
          />
          <IssueNotes issues={issuesAt(issues, 'profile.intlWorkCap')} className="mt-2" />
        </Card>
      </StepPart>
    </div>
  );
}
