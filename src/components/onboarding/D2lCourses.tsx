import { useId, useState } from 'react';
import type { LocalScope } from '../../lib/localData';
import type { Course } from '../../types';
import { coursesFromCalendar, type FoundCourses } from '../imports/d2lCourses';
import { D2lSource } from '../imports/D2lSource';
import { plural } from '../imports/rows';
import { Banner, Button, Card, Icon } from '../ui';
import { ConnectHelp } from '../tutorials/ConnectHelp';
import { CheckRow } from './cells';
import type { CourseDraft, TermDraft } from './model';

/**
 * "Set up from D2L": the calendar names every course and its due dates, so one paste (or one file)
 * adds them all. The student ticks the courses; weights aren't in a calendar and start at 0.
 */
export function D2lCourses({
  term,
  tz,
  signedIn,
  scope,
  have,
  onAdd,
  onBack,
}: {
  term: TermDraft;
  tz: string;
  /** Signed in with an account: the calendar link is offered, and can be remembered. */
  signedIn: boolean;
  scope: LocalScope;
  /** Courses already saved, which aren't offered again. */
  have: Course[];
  onAdd: (drafts: CourseDraft[]) => void;
  onBack: () => void;
}) {
  const ids = useId();
  const [found, setFound] = useState<FoundCourses | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  /** D2L already read by the extension: its courses show at once. Only the first time, so "Choose another calendar" stays put. */
  const [autoRead, setAutoRead] = useState(true);
  const chosen = found ? found.drafts.filter((d) => !off.has(d.code)) : [];

  return (
    <Card
      title="Set up from D2L"
      headingLevel={3}
      description="Your calendar lists every course and its due dates, so they come in together. You check them before anything is saved."
    >
      <div className="space-y-4">
        {found ? (
          found.courses.length === 0 ? (
            <Banner tone="info" title="No courses with due dates this term">
              Check that the calendar is the one for all your courses, or add them from a syllabus instead.
            </Banner>
          ) : (
            <>
              <p className="text-sm text-ink-soft">
                <span className="nums font-semibold text-ink">{plural(found.courses.length, 'course')}</span> with due dates this term. Untick any that aren&apos;t yours.
              </p>
              <ul className="divide-y divide-line rounded-control border border-line bg-paper">
                {found.drafts.map((d, i) => (
                  <li key={d.key} className="px-3 py-0.5">
                    <CheckRow
                      checked={!off.has(d.code)}
                      onChange={(on) =>
                        setOff((cur) => {
                          const next = new Set(cur);
                          if (on) next.delete(d.code);
                          else next.add(d.code);
                          return next;
                        })
                      }
                      label={
                        <span className="flex flex-col py-1.5" id={`${ids}-${i}`}>
                          <span className="flex flex-wrap items-center gap-x-2">
                            <span className="rounded-md bg-brand-50 px-2 py-0.5 text-sm font-semibold text-brand-800">{d.code}</span>
                            <span className="font-normal text-ink-soft">{d.name}</span>
                          </span>
                          <span className="nums text-xs font-normal text-ink-muted">{plural(found.courses[i].due, 'due date')}</span>
                        </span>
                      }
                    />
                  </li>
                ))}
              </ul>
            </>
          )
        ) : (
          <D2lSource
            courses={[]}
            tz={tz}
            linkAvailable={signedIn}
            signedIn={signedIn}
            rememberScope={signedIn ? scope : null}
            autoRead={autoRead}
            onEvents={(_source, events) => {
              setAutoRead(false);
              setOff(new Set());
              setFound(coursesFromCalendar(events, term, tz, have));
            }}
            howTo={
              signedIn ? (
                <p>
                  In D2L, open <span className="font-medium text-ink">Calendar</span>, choose <span className="font-medium text-ink">Subscribe</span>, pick All Calendars and copy the link.
                </p>
              ) : (
                <p>
                  In D2L, open <span className="font-medium text-ink">Calendar</span>, choose <span className="font-medium text-ink">Subscribe</span> and copy the link. Open that link in your browser to
                  download the .ics file, then pick it here.
                </p>
              )
            }
            linkOffNote={signedIn ? undefined : 'Pasting the link instead works once you sign in.'}
            manual="You can add your courses from a syllabus instead."
            fileLabel={signedIn ? 'Or open a calendar file' : 'D2L calendar file (.ics)'}
            fileHint="Read on this device. Nothing is added until you confirm."
            trackProps={{ where: 'onboarding-courses' }}
            readVariant="primary"
            onRead={() => {}}
          />
        )}
        {found ? <ConnectHelp /> : null}
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          {found && found.courses.length > 0 ? (
            <Button onClick={() => onAdd(chosen)} disabled={chosen.length === 0} icon={<Icon name="plus" size={18} />}>
              {chosen.length > 0 ? `Add ${plural(chosen.length, 'course')}` : 'Add courses'}
            </Button>
          ) : null}
          {found ? (
            <Button variant="ghost" onClick={() => setFound(null)}>
              Choose another calendar
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onBack} icon={<Icon name="arrow-left" size={16} />}>
            Other ways to add courses
          </Button>
        </div>
      </div>
    </Card>
  );
}
