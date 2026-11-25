import type { ComponentType } from 'react';
import { AssistantCard } from './AssistantCard';
import { BuddyCard } from './BuddyCard';
import { CalendarCard } from './CalendarCard';
import { CohortCard } from './CohortCard';
import { EmailCard } from './EmailCard';
import { GoogleCard } from './GoogleCard';

/** Settings cards, in display order (rendered between Account and Your data). */
export const SETTINGS_SECTIONS: ComponentType[] = [EmailCard, CalendarCard, GoogleCard, BuddyCard, CohortCard, AssistantCard];
