import { DESTINATIONS, GROUP_ORDER, type Destination } from '../../lib/nav';

/** What Jot says about each section: what it's for, then one thing to try. */
export const TOUR_TEXT: Record<string, { say: string; tip: string }> = {
  '/': { say: "This is your home base. It shows what's due and how the weeks ahead look.", tip: "Start here when you want to know where you stand." },
  '/today': { say: "Just today: your classes, your study time, what's due and what comes next.", tip: 'Open it in the morning, then check in at night so your plan stays true.' },
  '/rescue': { say: "Fallen behind? This puts your deadlines on a calendar and works out what still fits.", tip: 'Add a shift or an event and I’ll find room around it.' },
  '/week': { say: 'Your whole life in one calendar: classes, shifts, study time and deadlines, by day, week, month or year.', tip: 'When plans change, use “Something came up” and I’ll replan around it.' },
  '/radar': { say: 'I look across the whole term and flag the weeks that are too full.', tip: "Check it early, so you can spread the work out before a busy week hits." },
  '/deadlines': { say: 'Every assignment, quiz and exam from all your courses, in one place.', tip: 'See them week by week, as a mind map, or exams only.' },
  '/meet': { say: 'Group project? Share only your free hours and find a time everyone can meet.', tip: 'Your classes and shifts stay private.' },
  '/import': { say: 'Bring things in without typing: a course outline, a photo of your work roster, a job posting, or D2L.', tip: 'New outline or new roster? Drop it here.' },
  '/what-if': { say: 'Thinking about adding a course? Try it here and see what it does to your weeks.', tip: 'Nothing is saved, so play around.' },
  '/review': { say: 'Once a week, tick off what you really did.', tip: 'I learn how long things take you, so your plan fits you better.' },
  '/lessons': { say: 'How hard each lecture is, and the steps to learn it.', tip: 'Add your lectures and their hours join your weekly study time.' },
  '/study': { say: 'Choose how you like to study, and your plan is arranged to match.', tip: 'You can change it any time, and undo it too.' },
  '/pipeline': { say: 'Your internship and job applications on one board, from the idea to the offer.', tip: 'I plan time for each application around your coursework.' },
  '/courses': { say: 'Each course with your marks, your average so far and what you need on the rest.', tip: 'Open a course to set a target grade, or bring your marks in from D2L.' },
  '/progress': { say: 'How your weeks, your term and your goals are going.', tip: 'Come back here to see how far you’ve come.' },
};

export interface TourStop extends Pick<Destination, 'to' | 'label' | 'tabLabel' | 'icon'> {
  say: string;
  tip: string;
}

/** The sections in the order the menu lists them. One that has nothing to say isn't a stop. */
export const TOUR_STOPS: TourStop[] = GROUP_ORDER.flatMap((g) => DESTINATIONS.filter((d) => d.group === g && g !== 'account'))
  .filter((d) => Object.hasOwn(TOUR_TEXT, d.to))
  .map((d) => ({ to: d.to, label: d.label, tabLabel: d.tabLabel, icon: d.icon, ...TOUR_TEXT[d.to] }));
