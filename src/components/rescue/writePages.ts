// Where the chat may propose changes in place. Kept apart so the rest of the chat loads on its own.

/** Other screens hand changes to Rescue. */
export const WRITE_PAGE = '/rescue';
export const canWriteOn = (path?: string) => !path || path === WRITE_PAGE || path === '/week';
