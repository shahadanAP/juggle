import type { ComponentType } from 'react';
import { AssistantCard } from './AssistantCard';
import { BuddyCard } from './BuddyCard';
import { CalendarCard } from './CalendarCard';
import { CohortCard } from './CohortCard';
import { EmailCard } from './EmailCard';
import { GoogleCard } from './GoogleCard';
import { RemindersCard } from './RemindersCard';
import { RhythmCard } from './RhythmCard';

export interface SettingsSection {
  /** Anchor for "On this page". */
  id: string;
  label: string;
  group: 'planning' | 'calendars' | 'sharing';
  Component: ComponentType;
}

/** Settings cards, in display order (rendered between Account and Your data), grouped under a heading. */
export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: 'daily-rhythm', label: 'My daily rhythm', group: 'planning', Component: RhythmCard },
  { id: 'reminders', label: 'Reminders and alarms', group: 'calendars', Component: RemindersCard },
  { id: 'emails', label: 'Emails', group: 'calendars', Component: EmailCard },
  { id: 'calendar-feed', label: 'Calendar feed', group: 'calendars', Component: CalendarCard },
  { id: 'google-calendar', label: 'Google Calendar', group: 'calendars', Component: GoogleCard },
  { id: 'share', label: 'Share my weekly %', group: 'sharing', Component: BuddyCard },
  { id: 'career-centre', label: 'Career centre', group: 'sharing', Component: CohortCard },
  { id: 'assistant', label: 'AI assistant', group: 'sharing', Component: AssistantCard },
];

export const SETTINGS_GROUPS: { id: SettingsSection['group']; title: string; lead: string }[] = [
  { id: 'planning', title: 'Planning', lead: 'The life around your study, which your plan keeps clear.' },
  { id: 'calendars', title: 'Reminders and calendars', lead: 'Hear about your plan, and see it where you already look.' },
  { id: 'sharing', title: 'Sharing', lead: 'Let a friend, your career centre or an assistant see a little of your plan.' },
];
