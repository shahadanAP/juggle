/** The how-to videos the app plays (made with Remotion in video/, rendered into public/tutorials). */
export interface Tutorial {
  src: string;
  poster: string;
  title: string;
  /** The steps the video shows, as text. */
  steps: string[];
}

export const CONNECT_D2L: Tutorial = {
  src: '/tutorials/connect-d2l.mp4',
  poster: '/tutorials/connect-d2l.jpg',
  title: 'Connect Juggle to D2L (1 min)',
  steps: [
    'Download Juggle for D2L and unzip it.',
    'In Chrome, open chrome://extensions and turn on Developer mode.',
    'Choose Load unpacked and pick the juggle-for-d2l folder. Pin it to the toolbar.',
    'Open D2L and sign in. The extension reads your courses, due dates and lecture PDFs.',
    'Back in Juggle, choose Read from D2L and check what came in.',
  ],
};

export const WEEKLY: Tutorial = {
  src: '/tutorials/weekly.mp4',
  poster: '/tutorials/weekly.jpg',
  title: 'Your week with Juggle (1 min)',
  steps: [
    'Open D2L like you normally do. The extension quietly reads anything new.',
    'Home tells you what changed: assignments you handed in, and new due dates.',
    'Add new lectures from Lessons from D2L: each gets a difficulty, study time and a plan.',
    'Check in at the end of the day, including your classes. Missed one? Juggle plans catch-up time.',
  ],
};
