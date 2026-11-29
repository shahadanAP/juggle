import { useState } from 'react';
import { alarmCalendar } from '../../logic/alarms';
import { useApp } from '../../lib/appState';
import { todayIso } from '../../lib/format';
import { AnswerButtons } from '../flow/AnswerButtons';
import { readPrefs, writePrefs, type ReminderPrefs } from '../reminders/prefs';
import { Banner, Button, Card, Icon, Toggle } from '../ui';
import { tzOf } from '../week/weekModel';
import { downloadText } from './links';
import { SectionTitle } from './shared';

const EARLY = [
  { value: 10, label: '10 min' },
  { value: 30, label: '30 min' },
  { value: 60, label: '1 hour' },
] as const;

/** Reminders: alarms in a calendar file (they fire even when Juggle is closed) and alerts while it is open. */
export function RemindersCard() {
  const { state } = useApp();
  const [prefs, setPrefs] = useState<ReminderPrefs>(readPrefs);
  const [note, setNote] = useState('');
  const supported = typeof Notification !== 'undefined';
  const change = (next: ReminderPrefs) => {
    setPrefs(next);
    writePrefs(next);
  };
  const { leads } = prefs;
  const dayBefore = leads.dueMin.includes(1440);
  const hourBefore = leads.dueMin.includes(60);
  const setDue = (day: boolean, hour: boolean) => change({ ...prefs, leads: { ...leads, dueMin: [...(day ? [1440] : []), ...(hour ? [60] : [])] } });

  async function turnOn(on: boolean) {
    if (!on) return change({ ...prefs, browser: false });
    const answer = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    change({ ...prefs, browser: answer === 'granted' });
    setNote(answer === 'granted' ? '' : 'Alerts are blocked for this site. Allow them in your browser’s site settings, then try again.');
  }

  return (
    <Card
      title={
        <SectionTitle icon="bell" tone="rose">
          Reminders and alarms
        </SectionTitle>
      }
      description="Get an alert before classes, study sessions and deadlines."
    >
      <div className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-ink">Before classes</legend>
          <AnswerButtons compact label="Before a class" options={EARLY} value={leads.classMin as 10 | 30 | 60} onAnswer={(classMin) => change({ ...prefs, leads: { ...leads, classMin } })} />
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-ink">Before study sessions</legend>
          <AnswerButtons compact label="Before a study session" options={EARLY} value={leads.studyMin as 10 | 30 | 60} onAnswer={(studyMin) => change({ ...prefs, leads: { ...leads, studyMin } })} />
        </fieldset>
        <div>
          <Toggle label="A day before a deadline" checked={dayBefore} onChange={(v) => setDue(v, hourBefore)} />
          <Toggle label="An hour before a deadline" checked={hourBefore} onChange={(v) => setDue(dayBefore, v)} />
        </div>

        <div className="border-t border-line pt-5">
          <h3 className="font-medium text-ink">On your phone or computer calendar</h3>
          <p className="text-sm text-ink-soft">Download the next four weeks with these alarms. Open the file to add it to your calendar app, which then alerts you even when Juggle is closed.</p>
          <Button
            className="mt-3"
            variant="secondary"
            disabled={!state}
            icon={<Icon name="download" size={18} />}
            onClick={() => {
              if (!state) return;
              downloadText('juggle-alarms.ics', alarmCalendar(state.input, state.schedule, todayIso(tzOf(state.input)), leads), 'text/calendar;charset=utf-8');
              setNote('Downloaded juggle-alarms.ics. Opening it adds a copy; delete the old one first if you download again.');
            }}
          >
            Download calendar with alarms
          </Button>
        </div>

        <div className="border-t border-line pt-5">
          {supported ? (
            <Toggle label="Alerts in this browser" description="Only while Juggle is open. Installing it to your home screen helps on phones." checked={prefs.browser} onChange={(v) => void turnOn(v)} />
          ) : (
            <Banner tone="info" title="Browser alerts aren’t available here">Use the calendar file above instead.</Banner>
          )}
        </div>
        {note ? <p role="status" className="text-sm text-ink-soft">{note}</p> : null}
      </div>
    </Card>
  );
}
