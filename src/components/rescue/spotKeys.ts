// Names for the things on screen the chat can point at, set as `data-spot` on them (several, space
// separated). The chat's AI names them ("deadline:<id>", "week:2026-12-07") and spotlight.ts lights
// them up, so it shows exactly the week, deadline or course instead of guessing at words.
export const spotKey = (kind: 'deadline' | 'app' | 'week' | 'day' | 'course' | 'added' | 'event' | 'work' | 'kind', id: string) => `${kind}:${id.replace(/\s+/g, '-')}`;

/** The data-spot value for an element: the keys that apply, space separated. */
export const spots = (...keys: (string | false | null | undefined)[]) => keys.filter(Boolean).join(' ') || undefined;

/** A due chip's key (`d:<id>` for coursework, `a:`/`b:` for applications). */
export const dueSpot = (key: string) => (key.startsWith('d:') ? spotKey('deadline', key.slice(2)) : spotKey('app', key.slice(2)));
