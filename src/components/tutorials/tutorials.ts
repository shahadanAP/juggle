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
    'Click Download Juggle for D2L. The zip lands in your Downloads folder.',
    'In File Explorer, right-click juggle-for-d2l.zip, choose Extract All…, then Extract.',
    'In Chrome, click ⋮ (top right), then Extensions, then Manage Extensions. Or type chrome://extensions in the address bar.',
    'Turn on Developer mode, the switch at the top right of that page.',
    'Click Load unpacked (top left), open Downloads, pick the juggle-for-d2l folder (not the zip) and press Select Folder.',
    'Click the puzzle piece next to the address bar, then the pin beside Juggle for D2L.',
    'Open D2L and sign in. Your courses and due dates come into Juggle on their own.',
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
